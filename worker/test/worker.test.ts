import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { cleanSchema, readAsk, toClaude, Usage, type Env } from "../src/index.ts";

const PASS = "a-long-enough-passcode", SITE = "https://dagem44.github.io";
const makeEnv = (more: Partial<Env> = {}): Env => {
  const kept = new Map<string, unknown>();
  const usage = new Usage({ storage: { get: async <T,>(k: string) => kept.get(k) as T | undefined, put: async (k, v) => void kept.set(k, v) } });
  return {
    ANTHROPIC_API_KEY: "secret-key", PASSCODE: PASS, ALLOWED_ORIGINS: `${SITE}, http://localhost:5173`, CHAT_MODEL: "small", DEEP_MODEL: "big",
    DAILY_CALLS: "3", DAILY_DEEP_CALLS: "1", USAGE: { idFromName: () => 1, get: () => usage }, ...more,
  };
};
const ask = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://w.dev/chat", { method: "POST", headers: { origin: SITE, authorization: `Bearer ${PASS}`, ...headers }, body: JSON.stringify(body) });
const hello = { messages: [{ role: "system", content: "Be kind" }, { role: "user", content: "hi" }] };

let sent: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
let answer = () => Response.json({ content: [{ type: "text", text: "hey" }] });
beforeEach(() => {
  sent = [];
  answer = () => Response.json({ content: [{ type: "text", text: "hey" }] });
  vi.stubGlobal("fetch", async (_: string, o: { headers: Record<string, string>; body: string }) => (sent.push({ headers: o.headers, body: JSON.parse(o.body) }), answer()));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe("who may use it", () => {
  it("turns away a wrong passcode, a missing one and another website", async () => {
    const env = makeEnv();
    expect((await worker.fetch(ask(hello, { authorization: "Bearer nope" }), env)).status).toBe(401);
    expect((await worker.fetch(ask(hello, { authorization: "" }), env)).status).toBe(401);
    const other = await worker.fetch(ask(hello, { origin: "https://evil.example" }), env);
    expect(other.status).toBe(403);
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
    expect(sent).toEqual([]);
  });
  it("won't run with a short passcode", async () => {
    expect((await worker.fetch(ask(hello, { authorization: "Bearer short" }), makeEnv({ PASSCODE: "short" }))).status).toBe(500);
  });
  it("never sends the key back", async () => {
    const res = await worker.fetch(ask(hello), makeEnv());
    expect(sent[0]!.headers["x-api-key"]).toBe("secret-key");
    expect(`${await res.text()}${JSON.stringify([...res.headers])}`).not.toContain("secret-key");
  });
});

describe("what it costs", () => {
  it("stops at the daily limit", async () => {
    const env = makeEnv();
    const got = [];
    for (let i = 0; i < 4; i++) got.push((await worker.fetch(ask(hello), env)).status);
    expect(got).toEqual([200, 200, 200, 429]);
    expect(sent).toHaveLength(3);
  });
  it("uses the deeper model until its own limit, then the everyday one", async () => {
    const env = makeEnv();
    for (let i = 0; i < 2; i++) await worker.fetch(ask({ ...hello, deep: true }), env);
    expect(sent.map((s) => s.body.model)).toEqual(["big", "small"]);
  });
  it("allows nothing when a limit is broken", async () => {
    expect((await worker.fetch(ask(hello), makeEnv({ DAILY_CALLS: "lots" }))).status).toBe(429);
  });
  it("refuses something huge before it's counted", async () => {
    expect((await worker.fetch(ask({ messages: [{ role: "user", content: "x".repeat(70_000) }] }), makeEnv())).status).toBe(400);
    expect(sent).toEqual([]);
  });
});

describe("what Claude gets", () => {
  it("splits instructions from the conversation, which starts with the person", () => {
    const body = toClaude(readAsk({ messages: [{ role: "system", content: "S" }, { role: "assistant", content: "Tonight?" }, { role: "user", content: "ok" }] })!, "m");
    expect(body.system).toBe("S");
    expect(body.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });
  it("closes every object and drops list lengths, but not a field called maxItems", () => {
    expect(cleanSchema({ type: "object", properties: { maxItems: { type: "string" }, list: { type: "array", maxItems: 3, items: { type: "object", properties: {} } } } })).toEqual({
      type: "object", additionalProperties: false,
      properties: { maxItems: { type: "string" }, list: { type: "array", items: { type: "object", properties: {}, additionalProperties: false } } },
    });
  });
  it("explains a failure without repeating what Claude said", async () => {
    answer = () => Response.json({ error: { type: "authentication_error", message: "inner detail" } }, { status: 401 });
    const res = await worker.fetch(ask(hello), makeEnv());
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).toContain("ANTHROPIC_API_KEY");
    expect(text).not.toContain("inner detail");
  });
});
