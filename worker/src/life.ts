// One of these holds one person's life: every item they've saved, and the devices
// that have asked to be told things. It exists so a phone and a laptop are the same
// account rather than two separate lives, and so a cleared browser isn't a wiped year.
//
// Photos stay on the device that took them. They're too big for this, and the whole
// point of the server is to be small enough to be free.

/** As much of one item as this will hold. Cloudflare's own ceiling is 128 KiB. */
const MOST_PER_ITEM = 120_000;
/** Enough for years of days. Past this, the oldest go rather than the newest failing. */
const MOST_ITEMS = 5_000;

export interface Kept { item: unknown; at: number }

interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options?: { prefix?: string }): Promise<Map<string, T>>;
}

const ITEM = "i:";
const DEVICE = "d:";
/** Accounts, kept only in the one object the nightly job knows the name of. */
const WHO = "w:";
/** What each device has already been told, so nobody is nudged twice for one morning. */
const TOLD = "t:";

/** A key the app chose for an item, kept recognisable but harmless as a storage key. */
export const soundKey = (key: unknown): string | null =>
  typeof key === "string" && key.length > 0 && key.length <= 200 && !/[\u0000-\u001f]/.test(key) ? key : null;

export class Life {
  private storage: Storage;
  constructor(state: { storage: Storage }) { this.storage = state.storage; }

  /** Everything written since a moment, or everything when that moment is 0. */
  private async since(at: number) {
    const all = await this.storage.list<Kept>({ prefix: ITEM });
    const items: unknown[] = [];
    let latest = at;
    for (const kept of all.values()) {
      if (kept.at <= at) continue;
      items.push(kept.item);
      latest = Math.max(latest, kept.at);
    }
    return { items, at: latest, held: all.size };
  }

  /** Last write wins, by this server's clock, so two devices never deadlock over a day. */
  private async keep(entries: [string, unknown][]) {
    const at = Date.now();
    const write: Record<string, Kept> = {};
    const refused: string[] = [];
    for (const [key, item] of entries) {
      const safe = soundKey(key);
      if (!safe) { refused.push(String(key).slice(0, 60)); continue; }
      if (JSON.stringify(item).length > MOST_PER_ITEM) { refused.push(safe); continue; }
      write[ITEM + safe] = { item, at };
    }
    if (Object.keys(write).length) await this.storage.put(write);
    return { at, refused };
  }

  /** Oldest first, so a runaway day can't cost someone their profile. */
  private async trim() {
    const all = await this.storage.list<Kept>({ prefix: ITEM });
    if (all.size <= MOST_ITEMS) return;
    const order = [...all.entries()].sort((a, b) => a[1].at - b[1].at);
    for (const [key] of order.slice(0, all.size - MOST_ITEMS)) await this.storage.delete(key);
  }

  /** Cloudflare calls a stub either way, with a Request or with an address and options. */
  async fetch(input: Request | string, init?: RequestInit): Promise<Response> {
    const request = typeof input === "string" ? new Request(input, init) : input;
    const url = new URL(request.url);
    const body = request.method === "POST" ? ((await request.json().catch(() => null)) as Record<string, unknown> | null) : null;

    if (url.pathname === "/pull") {
      const at = Number(url.searchParams.get("since")) || 0;
      const { items, at: now, held } = await this.since(at);
      return Response.json({ items, at: now, held });
    }

    if (url.pathname === "/push") {
      // Where he is, so the nightly job runs at his small hours rather than the server's.
      if (typeof body?.zone === "string" && body.zone.length < 64) await this.storage.put("zone", body.zone);
      const sent = body?.items;
      if (!Array.isArray(sent)) return Response.json({ message: "Nothing to save" }, { status: 400 });
      const { at, refused } = await this.keep(sent.map((e) => {
        const pair = e as { key?: unknown; item?: unknown };
        return [pair.key as string, pair.item];
      }));
      await this.trim();
      return Response.json({ at, refused });
    }

    if (url.pathname === "/forget") {
      const keys = Array.isArray(body?.keys) ? body.keys : [];
      for (const key of keys) { const safe = soundKey(key); if (safe) await this.storage.delete(ITEM + safe); }
      return Response.json({ at: Date.now() });
    }

    // A device that wants to be told things. Keyed so re-registering replaces rather than piles up.
    if (url.pathname === "/listen") {
      const device = soundKey(body?.id);
      if (!device) return Response.json({ message: "That device has no name" }, { status: 400 });
      if (body?.stop) { await this.storage.delete(DEVICE + device); return Response.json({ ok: true, listening: false }); }
      await this.storage.put(DEVICE + device, { at: Date.now(), ...(body ?? {}) });
      return Response.json({ ok: true, listening: true });
    }

    if (url.pathname === "/devices") {
      const all = await this.storage.list<Record<string, unknown>>({ prefix: DEVICE });
      return Response.json({ devices: [...all.values()] });
    }

    // The roster. Only the object named for it holds this, so the nightly job has
    // somewhere to start from without a database.
    if (url.pathname === "/joined") {
      const who = soundKey(body?.who);
      if (who) await this.storage.put(WHO + who, Date.now());
      return Response.json({ ok: true });
    }
    // Campus events: one copy, shared, because they're the same for everyone.
    if (url.pathname === "/events") {
      if (request.method === "GET") return Response.json((await this.storage.get("shelf:events")) ?? { at: 0, events: [] });
      await this.storage.put("shelf:events", { at: Date.now(), events: Array.isArray(body?.events) ? body.events : [] });
      return Response.json({ ok: true });
    }

    // Whether the night has already run here today, and everything it would need.
    if (url.pathname === "/night") {
      const now = Number(url.searchParams.get("now")) || Date.now();
      const hour = Number(url.searchParams.get("hour") ?? 3);
      const when = localNow(await this.storage.get<string>("zone"), now);
      if (!when || when.hour !== hour) return Response.json({ due: false });
      if ((await this.storage.get<string>("thought")) === when.date) return Response.json({ due: false });
      const all = await this.storage.list<Kept>({ prefix: ITEM });
      return Response.json({ due: true, date: when.date, items: [...all.values()].map((k) => k.item) });
    }
    // One morning a week, what's actually on near him.
    if (url.pathname === "/looking") {
      const now = Number(url.searchParams.get("now")) || Date.now();
      const hour = Number(url.searchParams.get("hour") ?? 7);
      const when = localNow(await this.storage.get<string>("zone"), now);
      if (!when || when.hour !== hour) return Response.json({ due: false });
      const last = await this.storage.get<string>("looked");
      // Weekly, not daily: searching the web costs more than thinking does.
      if (last && (Date.parse(when.date) - Date.parse(last)) / 86_400_000 < 7) return Response.json({ due: false });
      const all = await this.storage.list<Kept>({ prefix: ITEM });
      return Response.json({ due: true, date: when.date, items: [...all.values()].map((k) => k.item) });
    }
    if (url.pathname === "/looked") {
      if (typeof body?.date === "string") await this.storage.put("looked", body.date);
      return Response.json({ ok: true });
    }

    // Sunday evening, while he's out living it rather than reading about it.
    if (url.pathname === "/sunday") {
      const now = Number(url.searchParams.get("now")) || Date.now();
      const hour = Number(url.searchParams.get("hour") ?? 18);
      const zone = await this.storage.get<string>("zone");
      const when = localNow(zone, now);
      if (!when || when.hour !== hour || !isSunday(when.date)) return Response.json({ due: false });
      if ((await this.storage.get<string>("reviewed")) === when.date) return Response.json({ due: false });
      const all = await this.storage.list<Kept>({ prefix: ITEM });
      return Response.json({ due: true, date: when.date, items: [...all.values()].map((k) => k.item) });
    }
    if (url.pathname === "/reviewed") {
      if (typeof body?.date === "string") await this.storage.put("reviewed", body.date);
      return Response.json({ ok: true });
    }

    // Written only once the night has finished, so a failure is retried next hour.
    if (url.pathname === "/thought") {
      if (typeof body?.date === "string") await this.storage.put("thought", body.date);
      return Response.json({ ok: true });
    }

    if (url.pathname === "/everyone") {
      const all = await this.storage.list<number>({ prefix: WHO });
      return Response.json({ everyone: [...all.keys()].map((k) => k.slice(WHO.length)) });
    }

    // What this account's devices should hear right now, if anything.
    if (url.pathname === "/due") {
      const now = Number(url.searchParams.get("now")) || Date.now();
      const devices = await this.storage.list<Device>({ prefix: DEVICE });
      const items = await this.storage.list<Kept>({ prefix: ITEM });
      const due: Due[] = [];
      for (const [key, device] of devices) {
        if (!device?.endpoint || !device.keys) continue;
        const when = localNow(device.zone, now);
        if (!when) continue;
        const kind = device.morning != null && when.hour === device.morning ? "morning"
          : device.evening != null && when.hour === device.evening ? "evening"
          : null;
        if (!kind) continue;
        const mark = `${TOLD}${key.slice(DEVICE.length)}:${kind}:${when.date}`;
        if (await this.storage.get(mark)) continue;
        const say = whatToSay(kind, when.date, items);
        if (say) due.push({ to: { endpoint: device.endpoint, keys: device.keys }, say, mark, at: key });
      }
      return Response.json({ due });
    }

    // Written only once the push actually went out, so a failed send is retried next hour.
    if (url.pathname === "/told") {
      for (const mark of (Array.isArray(body?.marks) ? body.marks : []) as string[]) {
        if (mark.startsWith(TOLD)) await this.storage.put(mark, Date.now());
      }
      for (const at of (Array.isArray(body?.gone) ? body.gone : []) as string[]) {
        if (at.startsWith(DEVICE)) await this.storage.delete(at);
      }
      return Response.json({ ok: true });
    }

    return Response.json({ message: "No such route" }, { status: 404 });
  }
}

interface Device { endpoint?: string; keys?: { p256dh: string; auth: string }; zone?: string; morning?: number | null; evening?: number | null }
interface Due { to: { endpoint: string; keys: { p256dh: string; auth: string } }; say: { title: string; body: string; tag: string }; mark: string; at: string }

/** The date and hour where the device is, not where Cloudflare happens to be. */
export function localNow(zone: string | undefined, now: number): { date: string; hour: number } | null {
  if (!zone) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false })
      .formatToParts(new Date(now));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const hour = Number(get("hour"));
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: hour === 24 ? 0 : hour };
  } catch { return null; }
}

interface Quest { time?: string; title?: string; firstStep?: string; done?: boolean; letGo?: boolean }
interface Plan { kind?: string; focus?: string; quests?: Quest[] }

/**
 * The whole point of the notification. A nudge that says "open the app" is noise; one
 * that says the next actual thing is the app doing its job. Nothing to say means silence.
 */
export function whatToSay(kind: "morning" | "evening", date: string, items: Map<string, Kept>): Due["say"] | null {
  const find = (want: string) => {
    for (const [key, kept] of items) if (key.endsWith(want)) return kept.item as Record<string, unknown>;
    return null;
  };
  const plan = find(`PLAN#${date}`) as Plan | null;
  const quests = plan?.quests ?? [];

  if (kind === "morning") {
    const next = quests.find((q) => !q.done && !q.letGo);
    if (!next?.title) return null;
    const at = next.time ? `${next.time} · ` : "";
    return { title: plan?.focus ? `Today: ${plan.focus}` : "Today", body: `${at}${next.title}${next.firstStep ? `. Start with: ${next.firstStep}` : ""}`, tag: `morning-${date}` };
  }

  // Evening. Nothing to ask about if he never had a day, and nothing to nag about if he already answered.
  if (find(`DEBRIEF#${date}`)) return null;
  if (!quests.length) return null;
  const done = quests.filter((q) => q.done).length;
  return { title: "How did today go?", body: `${done} of ${quests.length} done. Two minutes and tomorrow gets written.`, tag: `evening-${date}` };
}

/** Read off the date itself, so it stays the Sunday where he is. */
export const isSunday = (date: string): boolean => new Date(`${date}T12:00:00Z`).getUTCDay() === 0;
