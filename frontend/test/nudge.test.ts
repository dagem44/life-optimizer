import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectClaude, disconnectClaude } from "../src/ai/bridge.ts";
import { standing, startNudges, stopNudges } from "../src/data/nudge.ts";

const HOST = "https://life.example";
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

describe("letting the app reach out", () => {
  let asked: { path: string; body: Record<string, unknown> | null }[];
  let subscribed: { applicationServerKey?: BufferSource; userVisibleOnly?: boolean } | null;
  let existing: object | null;
  let unsubscribed: boolean;
  let pushKey: string | null;

  beforeEach(async () => {
    asked = []; subscribed = null; existing = null; unsubscribed = false; pushKey = KEY;
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
    vi.stubGlobal("fetch", async (url: string, o: { body?: string } = {}) => {
      const path = String(url).slice(HOST.length + 1);
      asked.push({ path, body: o.body ? JSON.parse(o.body) : null });
      if (path === "enrol") return new Response(JSON.stringify({ ticket: "a-ticket" }), { status: 200, headers: { "content-type": "application/json" } });
      const data = path.startsWith("check") ? { ok: true, model: "claude-haiku-5-5", push: pushKey } : { ok: true };
      return new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
    });
    const manager = {
      getSubscription: async () => existing,
      subscribe: async (o: typeof subscribed) => {
        subscribed = o;
        existing = { toJSON: () => ({ endpoint: "https://push.example/me", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => (unsubscribed = true) };
        return existing;
      },
    };
    const registration = { pushManager: manager, scope: "/" };
    vi.stubGlobal("navigator", {
      serviceWorker: { register: async () => registration, getRegistration: async () => registration, ready: Promise.resolve(registration) },
      userAgent: "Mozilla/5.0 Chrome", platform: "MacIntel", maxTouchPoints: 0,
    });
    vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }), PushManager: class {}, Notification: {} });
    await connectClaude(HOST, "a-long-enough-passcode");
  });

  it("asks for nothing until Claude is connected", async () => {
    // The key is the signed-in person's now, so ask the app to forget rather than guess it.
    disconnectClaude();
    expect(await standing()).toMatchObject({ can: false, why: "no-server" });
  });

  it("says plainly when the server has no signing keys yet", async () => {
    pushKey = null;
    const state = await standing();
    expect(state).toMatchObject({ can: false, why: "no-keys" });
    expect(state.can === false && state.said).toContain("keys.mjs");
  });

  it("tells his account the endpoint, the hours and which timezone he's in", async () => {
    await startNudges({ morning: 7, evening: 21 });
    const listen = asked.find((a) => a.path === "listen")!;
    expect(listen.body).toMatchObject({ endpoint: "https://push.example/me", morning: 7, evening: 21, keys: { p256dh: "p", auth: "a" } });
    expect(typeof listen.body!.zone).toBe("string");
    expect(subscribed?.userVisibleOnly).toBe(true);
  });

  it("subscribes with the key the server gave it, not one of its own", async () => {
    await startNudges({ morning: 7, evening: 21 });
    expect(new Uint8Array(subscribed!.applicationServerKey as ArrayBuffer).length).toBe(65);
  });

  it("remembers the hours he chose", async () => {
    await startNudges({ morning: 6, evening: null });
    expect(await standing()).toMatchObject({ can: true, on: true, hours: { morning: 6, evening: null } });
  });

  it("unsubscribes here and tells the server to stop pushing", async () => {
    await startNudges({ morning: 7, evening: 21 });
    asked.length = 0;
    await stopNudges();
    expect(unsubscribed).toBe(true);
    expect(asked.find((a) => a.path === "listen")?.body).toMatchObject({ stop: true });
  });

  it("explains the Home Screen step on an iPhone instead of just failing", async () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", platform: "iPhone", maxTouchPoints: 5 });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const state = await standing();
    expect(state).toMatchObject({ can: false, why: "needs-home-screen" });
    expect(state.can === false && state.said).toContain("Add to Home Screen");
  });

  it("says so when the browser has been told no, rather than asking again", async () => {
    vi.stubGlobal("Notification", { permission: "denied", requestPermission: async () => "denied" });
    expect(await standing()).toMatchObject({ can: false, why: "blocked" });
  });
});
