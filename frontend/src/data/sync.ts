// Makes one account one life instead of one life per browser.
//
// The browser stays the thing the app reads from, so it still works on a train with no
// signal. The server is the copy that outlives a cleared browser and that his other
// devices read. Whichever wrote last wins, by the server's clock, because two devices
// arguing about whose clock is right is worse than losing the older of two edits.
//
// Photos never leave the device that took them: they're too big for a free server, and
// an incoming profile without them must not wipe the ones already here.
import { itemKey } from "../../../shared/logic.ts";
import type { Item } from "../../../shared/schema.ts";
import { serverCall, serverReady } from "../ai/bridge.ts";
import { applyFromServer, everythingIn } from "./local.ts";
import type { Store } from "./store.ts";

const WAIT = 8000;

const markKey = (accountId: string) => `life-optimizer:${accountId}:syncedAt`;
const readMark = (accountId: string) => Number(localStorage.getItem(markKey(accountId))) || 0;
const writeMark = (accountId: string, at: number) => localStorage.setItem(markKey(accountId), String(at));

interface Pulled { items: Item[]; at: number }
interface Pushed { at: number; refused: string[] }

/** Items the server won't take, so the app stops offering them every single save. */
const refusedKey = (accountId: string) => `life-optimizer:${accountId}:tooBig`;
const refusedSet = (accountId: string): Set<string> => {
  try { return new Set(JSON.parse(localStorage.getItem(refusedKey(accountId)) ?? "[]") as string[]); } catch { return new Set(); }
};

export interface SyncState {
  /** When the server was last agreed with, or 0 when these devices have never met. */
  at: number;
  /** Set while a pull or push is in flight, for anything that wants to say so. */
  busy: boolean;
  /** The last thing that went wrong, in words he could act on. */
  trouble?: string;
}

export const syncState: SyncState = { at: 0, busy: false };

async function pull(accountId: string): Promise<number> {
  const since = readMark(accountId);
  const res = await serverCall(`items?since=${since}`, { method: "GET" }, accountId, WAIT);
  const data = (await res.json()) as Pulled;
  if (Array.isArray(data.items) && data.items.length) applyFromServer(accountId, data.items);
  if (data.at) writeMark(accountId, data.at);
  return data.at ?? since;
}

async function push(accountId: string, items: Item[]): Promise<void> {
  const skip = refusedSet(accountId);
  const sending = items
    // The practice day is scenery. It belongs to this browser, not to his life.
    .filter((item) => !(item as { demo?: boolean }).demo)
    .map((item) => ({ key: itemKey(item), item }))
    .filter((e) => !skip.has(e.key));
  if (!sending.length) return;
  const res = await serverCall("items", { method: "POST", body: JSON.stringify({ items: sending, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }, accountId, WAIT);
  const data = (await res.json()) as Pushed;
  if (data.refused?.length) {
    for (const key of data.refused) skip.add(key);
    localStorage.setItem(refusedKey(accountId), JSON.stringify([...skip]));
  }
  // The mark deliberately stays where it is. Moving it forward here would skip past
  // whatever another device wrote before us, and that device's day would vanish.
}

/** Runs the work, records what went wrong in words, and never lets a sync break the app. */
async function tryTo(what: string, job: () => Promise<unknown>): Promise<boolean> {
  syncState.busy = true;
  try {
    await job();
    delete syncState.trouble;
    return true;
  } catch (e) {
    syncState.trouble = e instanceof DOMException && e.name === "TimeoutError"
      ? `The server took too long to ${what}. Working from this device for now.`
      : `Couldn't ${what}. Working from this device for now.`;
    return false;
  } finally {
    syncState.busy = false;
  }
}

/**
 * Wraps a local store so every change also reaches the account. When no server is
 * connected, or it can't be reached, this is exactly the local store and nothing is lost.
 */
export function synced(store: Store, accountId: string): Store {
  let caughtUp: Promise<void> | null = null;

  /** The first load of a session reconciles. Later ones only check for news. */
  const catchUp = () => {
    caughtUp ??= (async () => {
      if (!serverReady()) return;
      // A device that has never synced sends what it already has, so nothing is lost
      // the first time an old browser meets a fresh account.
      if (readMark(accountId) === 0) await tryTo("save your account", () => push(accountId, everythingIn(accountId)));
      await tryTo("reach your account", () => pull(accountId));
      syncState.at = readMark(accountId);
    })();
    return caughtUp;
  };

  const send = (items: Item[]) => {
    if (!serverReady()) return;
    void tryTo("save that", () => push(accountId, items)).then(() => { syncState.at = readMark(accountId); });
  };

  return {
    ...store,
    async loadDay(date) {
      await catchUp();
      return store.loadDay(date);
    },
    async save(item) {
      await store.save(item);
      send([item]);
    },
    async remove(key) {
      await store.remove(key);
      if (serverReady()) void tryTo("remove that everywhere", () => serverCall("forget", { method: "POST", body: JSON.stringify({ keys: [key] }) }, accountId, WAIT));
    },
    async startDebrief(date, answers) {
      await store.startDebrief(date, answers);
      send(everythingIn(accountId).filter((i) => i.kind === "debrief" || i.kind === "plan"));
    },
    async makePlan(date) {
      await store.makePlan(date);
      send(everythingIn(accountId).filter((i) => i.kind === "plan"));
    },
    /** Pull now, for a button that says so. Returns whether it worked. */
    async refresh() {
      caughtUp = null;
      await catchUp();
      return !syncState.trouble;
    },
  };
}
