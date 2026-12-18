import { beforeEach, describe, expect, it, vi } from "vitest";
import { blankProfile, itemKey } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";
import { connectClaude } from "../src/ai/bridge.ts";
import { makeLocalStore } from "../src/data/local.ts";
import { synced } from "../src/data/sync.ts";

const today = "2026-12-17";
const HOST = "https://life.example";
const ACCOUNT = "riley";

/** One server, however many devices talk to it. */
function makeServer() {
  const held = new Map<string, { item: unknown; at: number }>();
  let down = false;
  const calls: string[] = [];
  const handle = async (url: string, o: { method?: string; body?: string } = {}) => {
    const path = url.slice(HOST.length);
    calls.push(`${o.method ?? "GET"} ${path.split("?")[0]}`);
    if (down) throw new Error("network");
    const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
    if (path.startsWith("/check")) return json({ ok: true, model: "claude-haiku-5-5" });
    // Every real request now carries a ticket for one account, collected once from the
    // passcode. The ticket names the account, so no caller can ask for someone else's.
    if (path === "/enrol") return json({ ticket: `ticket-for-${JSON.parse(o.body!).who}` });
    if (path.startsWith("/items?")) {
      const since = Number(new URL(url).searchParams.get("since")) || 0;
      const items = [...held.values()].filter((k) => k.at > since).map((k) => k.item);
      return json({ items, at: Math.max(since, ...[...held.values()].map((k) => k.at), 0) });
    }
    if (path === "/items") {
      const at = held.size + 1;
      const sent = JSON.parse(o.body!).items as { key: string; item: unknown }[];
      const refused: string[] = [];
      for (const { key, item } of sent) {
        if (JSON.stringify(item).length > 120_000) { refused.push(key); continue; }
        held.set(key, { item, at });
      }
      return json({ at, refused });
    }
    if (path === "/forget") {
      for (const key of JSON.parse(o.body!).keys as string[]) held.delete(key);
      return json({ at: held.size + 1 });
    }
    return json({ message: "no" });
  };
  return { held, calls, handle, stop: () => { down = true; }, start: () => { down = false; } };
}

/** A device is its own browser storage, nothing more. */
function makeDevice() {
  const kept = new Map<string, string>();
  return {
    kept,
    use: () => vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    }),
  };
}

describe("one account on two devices", () => {
  let server: ReturnType<typeof makeServer>;
  let mac: ReturnType<typeof makeDevice>;
  let phone: ReturnType<typeof makeDevice>;

  beforeEach(async () => {
    server = makeServer();
    mac = makeDevice();
    phone = makeDevice();
    vi.stubGlobal("fetch", server.handle);
  });

  const storeOn = async (device: ReturnType<typeof makeDevice>, connect = true) => {
    device.use();
    if (connect) await connectClaude(HOST, "a-long-enough-passcode");
    return synced(makeLocalStore(ACCOUNT), ACCOUNT);
  };

  it("hands the phone what the Mac saved", async () => {
    const onMac = await storeOn(mac);
    await onMac.loadDay(today);
    await onMac.save({ kind: "goal", id: "g1", title: "Land a job", detail: "", area: "work", due: "2026-12-30", done: false });
    await vi.waitFor(() => expect(server.held.has("GOAL#g1")).toBe(true));

    const onPhone = await storeOn(phone);
    await onPhone.loadDay(today);
    expect(onPhone.everything!().some((i) => i.kind === "goal" && i.title === "Land a job")).toBe(true);
  });

  it("keeps the photos already on this device when the account has none", async () => {
    const onMac = await storeOn(mac);
    await onMac.loadDay(today);
    await onMac.save({ ...blankProfile(today), name: "Riley" });
    await vi.waitFor(() => expect(server.held.has("PROFILE")).toBe(true));

    const onPhone = await storeOn(phone);
    await onPhone.loadDay(today);
    await onPhone.save({ ...blankProfile(today), name: "Riley", photos: { current: "data:image/png;base64,MINE" } });
    await onPhone.refresh!();

    const profile = onPhone.everything!().find((i) => i.kind === "profile");
    expect(profile?.kind === "profile" && profile.photos?.current).toBe("data:image/png;base64,MINE");
  });

  it("still works when the server is unreachable", async () => {
    const onMac = await storeOn(mac);
    server.stop();
    await expect(onMac.loadDay(today)).resolves.toBeTruthy();
    await expect(onMac.save({ kind: "weight", date: today, lb: 188 })).resolves.toBeUndefined();
    expect(onMac.everything!().some((i) => i.kind === "weight")).toBe(true);
  });

  it("catches up once the server is back", async () => {
    const onMac = await storeOn(mac);
    server.stop();
    await onMac.loadDay(today);
    server.start();
    await onMac.refresh!();
    await onMac.save({ kind: "weight", date: today, lb: 188 });
    await vi.waitFor(() => expect(server.held.has(itemKey({ kind: "weight", date: today, lb: 188 } as Item))).toBe(true));
  });

  it("asks the account for nothing when no server is connected", async () => {
    const alone = await storeOn(mac, false);
    await alone.loadDay(today);
    await alone.save({ kind: "weight", date: today, lb: 188 });
    expect(server.calls).toEqual([]);
  });

  it("forgets on the account too, not just here", async () => {
    const onMac = await storeOn(mac);
    await onMac.loadDay(today);
    await onMac.save({ kind: "goal", id: "g9", title: "Drop this", detail: "", area: "work", due: "2026-12-30", done: false });
    await vi.waitFor(() => expect(server.held.has("GOAL#g9")).toBe(true));
    await onMac.remove("GOAL#g9");
    await vi.waitFor(() => expect(server.held.has("GOAL#g9")).toBe(false));
  });

  it("gives up on an item the server won't take rather than offering it forever", async () => {
    const onMac = await storeOn(mac);
    await onMac.loadDay(today);
    await onMac.save({ ...blankProfile(today), name: "Riley", photos: { current: `data:image/png;base64,${"x".repeat(200_000)}` } });
    await vi.waitFor(() => expect(mac.kept.get(`life-optimizer:${ACCOUNT}:tooBig`)).toContain("PROFILE"));
    const before = server.calls.filter((c) => c === "POST /items").length;
    await onMac.save({ ...blankProfile(today), name: "Riley", photos: { current: `data:image/png;base64,${"x".repeat(200_000)}` } });
    await new Promise((r) => setTimeout(r, 20));
    expect(server.calls.filter((c) => c === "POST /items").length).toBe(before);
  });
});
