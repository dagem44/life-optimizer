// Local demo mode: everything is kept in this browser's localStorage.
// Each account gets its own namespace so multiple users stay isolated.
import { demoItems } from "../../../shared/demo.ts";
import { addDays, blankProfile, buildDay, itemKey, withoutDemo } from "../../../shared/logic.ts";
import type { Item } from "../../../shared/schema.ts";
import { appToday, clockNow } from "../lib/dates.ts";
import { writeDebrief, writePlan } from "./coach.ts";
import { readOldMemory } from "./memStore.ts";
import type { Store } from "./store.ts";

/** Namespace for a given account id, or the guest namespace. */
export function nsKey(accountId?: string) {
  return accountId ? `life-optimizer:${accountId}` : "life-optimizer";
}

function itemsKey(ns: string) { return `${ns}:items`; }
function demoKey(ns: string) { return `${ns}:demo`; }

type Items = Record<string, Item>;

function read(ns: string): Items {
  const raw = localStorage.getItem(itemsKey(ns));
  if (!raw) return {};
  try {
    const found = JSON.parse(raw) as Items;
    if (!found || typeof found !== "object" || Array.isArray(found)) throw new Error("Not a set of items");
    return Object.fromEntries(Object.entries(found).filter(([, i]) => i && typeof i.kind === "string"));
  } catch {
    // Damaged data must not lock him out. The damaged copy is set aside, never thrown away.
    localStorage.setItem(`${itemsKey(ns)}:damaged`, raw);
    localStorage.setItem(itemsKey(ns), "{}");
    return {};
  }
}
function write(ns: string, items: Items) {
  try {
    localStorage.setItem(itemsKey(ns), JSON.stringify(items));
  } catch {
    throw new Error("This browser's storage is full, so that wasn't saved");
  }
}
const put = (ns: string, ...added: Item[]) =>
  write(ns, { ...read(ns), ...Object.fromEntries(added.map((i) => [itemKey(i), i])) });

function seed(ns: string, date: string) {
  const demo = Object.fromEntries(demoItems(date).map((i) => [itemKey(i), i]));
  write(ns, { ...demo, ...read(ns) });
  localStorage.setItem(demoKey(ns), "on");
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Could not read that photo"));
    reader.readAsDataURL(blob);
  });

export const hasData = (accountId: string) => localStorage.getItem(itemsKey(nsKey(accountId))) !== null;

/** Puts a whole saved life into an account. What is already there and newer in the file wins. */
export function fillAccount(accountId: string | undefined, items: Item[]) {
  const ns = nsKey(accountId);
  put(ns, ...items);
  localStorage.setItem(demoKey(ns), "off");
}

/** A new account starts with his name and nothing made up. */
export function startAccount(accountId: string, name: string) {
  fillAccount(accountId, [{ ...blankProfile(appToday()), name }]);
}

/** Build a local store for a specific account (or the guest namespace). */
export function makeLocalStore(accountId?: string): Store {
  const ns = nsKey(accountId);
  return {
    mode: "local",
    async loadDay(date) {
      const demo = localStorage.getItem(demoKey(ns));
      if (demo === null || (demo === "on" && !read(ns)[`PLAN#${date}`])) seed(ns, date);
      const items = read(ns);
      const old = items.MEMORY ? null : readOldMemory(ns);
      if (old) put(ns, (items.MEMORY = old));
      const profile = items.PROFILE;
      return buildDay(date, Object.values(items), profile?.kind === "profile" ? profile.photos : {});
    },
    async save(item) { put(ns, item); },
    async remove(key) {
      const { [key]: _removed, ...rest } = read(ns);
      write(ns, rest);
    },
    async startDebrief(date, answers) {
      const day = await this.loadDay(date);
      const reply = await writeDebrief(day, answers);
      put(ns, { kind: "debrief", date, status: "ready", answers, ...reply });
      put(ns, await writePlan(day, addDays(date, 1)));
    },
    async makePlan(date) {
      const day = await this.loadDay(date);
      put(ns, await writePlan(day, date, date === appToday() ? clockNow() : undefined));
    },
    everything: () => Object.values(read(ns)),
    uploadPhoto: (_slot, photo) => toDataUrl(photo),
    async loadDemo(date) { seed(ns, date); },
    async clearDemo(date) {
      const kept = Object.values(read(ns)).map((i) => withoutDemo(i, date)).filter((i) => i !== null);
      write(ns, Object.fromEntries(kept.map((i) => [itemKey(i), i])));
      localStorage.setItem(demoKey(ns), "off");
    },
  };
}

/** Everything this browser holds for an account, for handing to the server. */
export const everythingIn = (accountId?: string): Item[] => Object.values(read(nsKey(accountId)));

/**
 * Takes what another device saved. Photos are left out of what travels, so an incoming
 * profile must keep the ones already on this device rather than blanking them.
 */
export function applyFromServer(accountId: string | undefined, items: Item[]): void {
  const ns = nsKey(accountId);
  const here = read(ns);
  for (const item of items) {
    if (!item || typeof item !== "object" || typeof (item as { kind?: unknown }).kind !== "string") continue;
    const key = itemKey(item);
    const mine = here[key];
    if (item.kind === "profile" && mine?.kind === "profile" && mine.photos && !hasPhotos(item)) {
      here[key] = { ...item, photos: mine.photos };
      continue;
    }
    here[key] = item;
  }
  write(ns, here);
}

const hasPhotos = (item: Item): boolean =>
  item.kind === "profile" && Boolean(item.photos && Object.values(item.photos).some(Boolean));

/** Backwards-compatible guest store (uses old key prefix). */
export const localStore = makeLocalStore();
