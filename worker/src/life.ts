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

    return Response.json({ message: "No such route" }, { status: 404 });
  }
}
