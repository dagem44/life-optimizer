import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holder, issue } from "../src/tickets.ts";
import worker, { cleanSchema, nights, readAsk, rounds, toClaude, Usage, weeks, type Env } from "../src/index.ts";
import { Life } from "../src/life.ts";

const PASS = "a-long-enough-passcode", SITE = "https://dagem44.github.io";
/** Stands in for Cloudflare's per-object storage, including the bulk put and prefix list. */
const makeStorage = () => {
  const kept = new Map<string, unknown>();
  return {
    get: async <T,>(k: string) => kept.get(k) as T | undefined,
    put: async (k: string | Record<string, unknown>, v?: unknown) => {
      if (typeof k === "string") kept.set(k, v);
      else for (const [key, value] of Object.entries(k)) kept.set(key, value);
    },
    delete: async (k: string) => kept.delete(k),
    list: async <T,>(o?: { prefix?: string }) => new Map([...kept].filter(([k]) => k.startsWith(o?.prefix ?? "")) as [string, T][]),
  };
};
const makeEnv = (more: Partial<Env> = {}): Env => {
  const usage = new Usage({ storage: makeStorage() });
  const lives = new Map<string, Life>();
  return {
    ANTHROPIC_API_KEY: "secret-key", PASSCODE: PASS, ALLOWED_ORIGINS: `${SITE}, http://localhost:5173`, CHAT_MODEL: "small", DEEP_MODEL: "big",
    DAILY_CALLS: "3", DAILY_DEEP_CALLS: "1", USAGE: { idFromName: () => 1, get: () => usage },
    LIFE: {
      idFromName: (n: string) => n,
      get: (n: unknown) => {
        const key = String(n);
        if (!lives.has(key)) lives.set(key, new Life({ storage: makeStorage() }));
        return lives.get(key)!;
      },
    },
    ...more,
  };
};
// Every real request carries a ticket for one account now. The passcode only asks
// whether the server is alive and hands tickets out.
const TICKET = await issue("riley", PASS);
const ask = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://w.dev/chat", { method: "POST", headers: { origin: SITE, authorization: `Bearer ${TICKET}`, ...headers }, body: JSON.stringify(body) });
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

describe("one account, every device", () => {
  const env = makeEnv();
  const call = async (method: string, path: string, body?: unknown, who = "riley") =>
    worker.fetch(new Request(`https://w.dev${path}`, {
      method, headers: { origin: SITE, authorization: `Bearer ${await issue(who, PASS)}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), env);
  const save = (items: { key: string; item: unknown }[], who?: string) => call("POST", "/items", { items }, who);

  it("hands a second device everything the first one saved", async () => {
    await save([{ key: "PROFILE", item: { kind: "profile", name: "Riley" } }, { key: "GOAL#1", item: { kind: "goal", title: "Apply" } }]);
    const { items, at } = (await (await call("GET", "/items?since=0")).json()) as { items: { kind: string }[]; at: number };
    expect(items.map((i) => i.kind).sort()).toEqual(["goal", "profile"]);
    expect(at).toBeGreaterThan(0);
  });

  it("sends only what changed since the device last looked", async () => {
    const first = (await (await call("GET", "/items?since=0")).json()) as { at: number };
    await new Promise((r) => setTimeout(r, 2));
    await save([{ key: "GOAL#2", item: { kind: "goal", title: "Gym" } }]);
    const next = (await (await call("GET", `/items?since=${first.at}`)).json()) as { items: { title: string }[] };
    expect(next.items).toEqual([{ kind: "goal", title: "Gym" }]);
  });

  it("keeps the newest version of a day, not both", async () => {
    await save([{ key: "WEIGHT#2026-12-17", item: { lb: 188 } }]);
    await save([{ key: "WEIGHT#2026-12-17", item: { lb: 187 } }]);
    const { items } = (await (await call("GET", "/items?since=0")).json()) as { items: { lb?: number }[] };
    expect(items.filter((i) => i.lb)).toEqual([{ lb: 187 }]);
  });

  it("never mixes two accounts together", async () => {
    await save([{ key: "PROFILE", item: { kind: "profile", name: "Ada" } }], "ada");
    const mine = (await (await call("GET", "/items?since=0")).json()) as { items: { name?: string }[] };
    expect(mine.items.find((i) => i.name)).toEqual({ kind: "profile", name: "Riley" });
  });

  it("says which items it refused instead of dropping them in silence", async () => {
    const res = await save([{ key: "PHOTO", item: { data: "x".repeat(200_000) } }, { key: "GOAL#3", item: { kind: "goal" } }]);
    expect((await res.json()).refused).toEqual(["PHOTO"]);
    const { items } = (await (await call("GET", "/items?since=0")).json()) as { items: { kind?: string }[] };
    expect(items.some((i) => i.kind === "goal")).toBe(true);
  });

  it("forgets what he asks it to forget", async () => {
    await call("POST", "/forget", { keys: ["GOAL#1"] });
    const { items } = (await (await call("GET", "/items?since=0")).json()) as { items: { title?: string }[] };
    expect(items.some((i) => i.title === "Apply")).toBe(false);
  });

  it("won't open an account for the passcode alone", async () => {
    // This is the whole point of tickets: the passcode used to be enough, and the account
    // was whatever the caller wrote in a header.
    const res = await worker.fetch(new Request("https://w.dev/items?since=0", { headers: { origin: SITE, authorization: `Bearer ${PASS}` } }), env);
    expect(res.status).toBe(403);
  });

  it("ignores a header claiming to be someone else", async () => {
    await save([{ key: "GOAL#a", item: { kind: "goal", title: "Riley's own" } }], "riley");
    const res = await worker.fetch(new Request("https://w.dev/items?since=0", {
      headers: { origin: SITE, authorization: `Bearer ${await issue("sam", PASS)}`, "x-life": "riley" },
    }), env);
    const { items } = (await res.json()) as { items: { title?: string }[] };
    expect(items.some((i) => i.title === "Riley's own"), "Sam's ticket must not open Riley's life").toBe(false);
  });

  it("hands out a ticket for the passcode, and refuses to hand one to a ticket", async () => {
    const got = await worker.fetch(new Request("https://w.dev/enrol", {
      method: "POST", headers: { origin: SITE, authorization: `Bearer ${PASS}` }, body: JSON.stringify({ who: "newcomer" }),
    }), env);
    expect(got.status).toBe(200);
    const { ticket } = (await got.json()) as { ticket: string };
    expect(await holder(ticket, PASS)).toBe("newcomer");
    expect(await holder(ticket, "a-different-passcode-entirely")).toBe(null);

    const again = await worker.fetch(new Request("https://w.dev/enrol", {
      method: "POST", headers: { origin: SITE, authorization: `Bearer ${ticket}` }, body: JSON.stringify({ who: "someone-else" }),
    }), env);
    expect(again.status).toBe(403);
  });

  it("still wants the passcode", async () => {
    const res = await worker.fetch(new Request("https://w.dev/items?since=0", { headers: { origin: SITE, authorization: "Bearer no" } }), env);
    expect(res.status).toBe(401);
  });
});

describe("the hourly rounds", () => {
  const device = { id: "phone", endpoint: "https://push.example/phone", keys: { p256dh: "", auth: "" }, zone: "America/New_York", morning: 7, evening: 21 };
  const morningInPhilly = Date.parse("2026-12-17T12:30:00Z"); // 07:30 there
  const plan = { kind: "plan", focus: "Ship it", quests: [{ time: "09:00", title: "Call the recruiter", firstStep: "Find the number", done: false }] };

  const withKeys = async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const sign = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"])) as CryptoKeyPair;
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const point = new Uint8Array(await crypto.subtle.exportKey("raw", sign.publicKey));
    const out = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return {
      env: makeEnv({
        VAPID_PUBLIC: out(point),
        VAPID_PRIVATE: (await crypto.subtle.exportKey("jwk", sign.privateKey)).d!,
        PUSH_CONTACT: "mailto:nobody@example.com",
      }),
      keys: { p256dh: out(raw), auth: out(crypto.getRandomValues(new Uint8Array(16))) },
    };
  };
  const setUp = async (answer: () => Response) => {
    const { env, keys } = await withKeys();
    const pushes: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string) => { pushes.push(String(u)); return answer(); }) as typeof fetch;
    const send = async (path: string, body: unknown) =>
      worker.fetch(new Request(`https://w.dev${path}`, { method: "POST", headers: { origin: SITE, authorization: `Bearer ${await issue("riley", PASS)}` }, body: JSON.stringify(body) }), env);
    await send("/items", { items: [{ key: "PLAN#2026-12-17", item: plan }] });
    await send("/listen", { ...device, keys });
    return { env, pushes, restore: () => { globalThis.fetch = real; } };
  };

  it("tells the phone its first quest at the hour it asked for, and not again", async () => {
    const { env, pushes, restore } = await setUp(() => new Response(null, { status: 201 }));
    expect(await rounds(env, morningInPhilly)).toEqual({ sent: 1, dropped: 0 });
    expect(pushes).toEqual(["https://push.example/phone"]);
    expect(await rounds(env, morningInPhilly + 60_000)).toEqual({ sent: 0, dropped: 0 });
    restore();
  });

  it("says nothing at an hour nobody asked for", async () => {
    const { env, pushes, restore } = await setUp(() => new Response(null, { status: 201 }));
    expect(await rounds(env, Date.parse("2026-12-17T18:30:00Z"))).toEqual({ sent: 0, dropped: 0 });
    expect(pushes).toEqual([]);
    restore();
  });

  it("tries again next hour when the push service was down", async () => {
    const { env, restore } = await setUp(() => new Response(null, { status: 500 }));
    expect(await rounds(env, morningInPhilly)).toEqual({ sent: 0, dropped: 0 });
    restore();
    const { env: env2, restore: restore2 } = await setUp(() => new Response(null, { status: 201 }));
    expect(await rounds(env2, morningInPhilly)).toEqual({ sent: 1, dropped: 0 });
    restore2();
  });

  it("forgets a phone that threw the subscription away", async () => {
    const { env, restore } = await setUp(() => new Response(null, { status: 410 }));
    expect(await rounds(env, morningInPhilly)).toEqual({ sent: 0, dropped: 1 });
    expect(await rounds(env, morningInPhilly)).toEqual({ sent: 0, dropped: 0 });
    restore();
  });

  it("does nothing at all until he's set up a signing pair", async () => {
    expect(await rounds(makeEnv(), morningInPhilly)).toEqual({ sent: 0, dropped: 0 });
  });
});

describe("passing tools through", () => {
  const turn = (messages: unknown[], tools = true) => readAsk({ messages, stream: true, tools });

  it("takes a conversation that carries Claude's own blocks", () => {
    const ask = turn([
      { role: "user", content: "188 this morning" },
      { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "log_weight", input: { lb: 188 } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "Recorded 188 lb for today." }] },
    ]);
    expect(ask?.tools).toBe(true);
    expect(ask?.messages).toHaveLength(3);
  });

  it("turns away blocks that aren't blocks", () => {
    expect(turn([{ role: "user", content: [{ id: "no type here" }] }])).toBeNull();
    expect(turn([{ role: "user", content: [] }])).toBeNull();
    expect(turn([{ role: "user", content: "   " }])).toBeNull();
  });

  it("counts block content against the same size limit as words", () => {
    expect(turn([{ role: "user", content: [{ type: "tool_result", content: "x".repeat(70_000) }] }])).toBeNull();
  });

  it("sends its own tool definitions, never any the app describes", () => {
    const ask = readAsk({ messages: [{ role: "user", content: "add a goal" }], tools: true, stream: false })!;
    const call = toClaude(ask, "claude-haiku-5-5") as { tools?: { name: string }[] };
    expect(call.tools?.map((t) => t.name)).toContain("save_goal");
    const sneaky = readAsk({ messages: [{ role: "user", content: "hi" }], tools: [{ name: "wire_money" }], stream: false })!;
    expect((toClaude(sneaky, "claude-haiku-5-5") as { tools?: unknown }).tools).toBeUndefined();
  });

  it("offers no tools when the app didn't ask for them", () => {
    const ask = readAsk({ messages: [{ role: "user", content: "hey" }], stream: false })!;
    expect((toClaude(ask, "claude-haiku-5-5") as { tools?: unknown }).tools).toBeUndefined();
  });
});

describe("the night", () => {
  const nightInPhilly = Date.parse("2026-12-18T08:30:00Z"); // 03:30 there
  const setUp = async (answer: unknown, calls: string[] = []) => {
    const env = makeEnv();
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string) => {
      calls.push(String(u));
      return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }] }), { headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const send = async (body: unknown) =>
      worker.fetch(new Request("https://w.dev/items", { method: "POST", headers: { origin: SITE, authorization: `Bearer ${await issue("riley", PASS)}` }, body: JSON.stringify(body) }), env);
    await send({
      zone: "America/New_York",
      items: [
        { key: "PROFILE", item: { kind: "profile", date: "2026-12-17", name: "Riley", identity: "Someone who finishes things", photos: {} } },
        { key: "SECTION#mind", item: { kind: "section", id: "mind", name: "Mind", icon: "mind", color: "#63c7ff", shows: ["library"], hidden: false, order: 5, prefer: [], avoid: [], intent: "Learning" } },
        { key: "MISSION#stale", item: { kind: "mission", id: "stale", title: "An old thing", reason: "x", section: "mind", state: "open", pinned: false, created: "2026-11-01", touched: "2026-11-01" } },
      ],
    });
    return { env, calls, restore: () => { globalThis.fetch = real; } };
  };
  const held = async (env: Env) => {
    const res = await worker.fetch(new Request("https://w.dev/items?since=0", { headers: { origin: SITE, authorization: `Bearer ${await issue("riley", PASS)}` } }), env);
    return (await res.json()) as { items: { kind: string; id?: string; state?: string; title?: string }[] };
  };

  it("retires the stale one and puts something up, in his small hours", async () => {
    const { env, calls, restore } = await setUp({
      retire: [{ id: "stale", why: "He was never going to" }],
      add: [{ title: "Sit in the reading room", reason: "You think better there", section: "mind", wants: "library" }],
    });
    expect(await nights(env, nightInPhilly)).toEqual({ visited: 1, changed: 2 });
    expect(calls.some((u) => u.includes("/v1/messages"))).toBe(true);

    const { items } = await held(env);
    expect(items.find((i) => i.id === "stale")).toMatchObject({ state: "drawer" });
    expect(items.some((i) => i.title === "Sit in the reading room")).toBe(true);
    restore();
  });

  it("leaves a note of what it did, so the morning can say so", async () => {
    const { env, restore } = await setUp({
      retire: [{ id: "stale", why: "He was never going to" }],
      add: [{ title: "Sit in the reading room", reason: "You think better there", section: "mind", wants: "library" }],
    });
    await nights(env, nightInPhilly);
    const { items } = await held(env);
    // The AI is the player in this game and it moves while he sleeps. A map that has
    // quietly changed overnight with nothing to say so hides the whole idea.
    const note = items.find((i) => (i as { kind?: string }).kind === "night") as { put: string[]; took: string[] } | undefined;
    expect(note, "the night should write down what it changed").toBeTruthy();
    expect(note!.put).toContain("Sit in the reading room");
    expect(note!.took.length + note!.put.length).toBeGreaterThan(0);
    restore();
  });

  it("stays out of his map at every other hour", async () => {
    const { env, calls, restore } = await setUp({ retire: [], add: [] });
    expect(await nights(env, Date.parse("2026-12-18T20:00:00Z"))).toEqual({ visited: 0, changed: 0 });
    expect(calls.some((u) => u.includes("/v1/messages"))).toBe(false);
    restore();
  });

  it("thinks once a night, not once an hour", async () => {
    const { env, restore } = await setUp({ retire: [{ id: "stale", why: "x" }], add: [] });
    expect((await nights(env, nightInPhilly)).visited).toBe(1);
    expect((await nights(env, nightInPhilly + 60_000)).visited).toBe(0);
    restore();
  });

  it("leaves his map exactly as it was when the model says nothing", async () => {
    const { env, restore } = await setUp({ retire: [], add: [] });
    expect((await nights(env, nightInPhilly)).changed).toBe(0);
    expect((await held(env)).items.find((i) => i.id === "stale")).toMatchObject({ state: "open" });
    restore();
  });

  it("doesn't visit an account it has never heard from", async () => {
    expect(await nights(makeEnv(), nightInPhilly)).toEqual({ visited: 0, changed: 0 });
  });
});

describe("Sunday evening", () => {
  // 2026-12-20 is a Sunday. 23:30 UTC is 18:30 in Philadelphia.
  const sundayEvening = Date.parse("2026-12-20T23:30:00Z");
  const setUp = async (answer: unknown) => {
    const env = makeEnv();
    const real = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (_u: string, o: { body?: string }) => {
      asked.push(JSON.parse(o.body!).system as string);
      return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }] }), { headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    await worker.fetch(new Request("https://w.dev/items", {
      method: "POST", headers: { origin: SITE, authorization: `Bearer ${await issue("riley", PASS)}` },
      body: JSON.stringify({ zone: "America/New_York", items: [
        { key: "PLAN#2026-12-16", item: { kind: "plan", date: "2026-12-16", status: "ready", focus: "", quests: [
          { id: "q1", time: "09:00", title: "Write the cover letter", detail: "", area: "work", done: true, doneAt: "then" },
          { id: "q2", time: "18:00", title: "Gym", detail: "", area: "body", done: false },
        ] } },
      ] }),
    }), env);
    return { env, asked, restore: () => { globalThis.fetch = real; } };
  };

  it("writes the letter on Sunday evening, once", async () => {
    const { env, asked, restore } = await setUp({ said: "x".repeat(120), next: ["Protect your mornings"] });
    expect(await weeks(env, sundayEvening)).toEqual({ written: 1 });
    expect(asked[0]).toContain("It's Sunday evening");
    expect(await weeks(env, sundayEvening + 60_000)).toEqual({ written: 0 });

    const res = await worker.fetch(new Request("https://w.dev/items?since=0", { headers: { origin: SITE, authorization: `Bearer ${await issue("riley", PASS)}` } }), env);
    const { items } = (await res.json()) as { items: { kind: string; next?: string[] }[] };
    expect(items.find((i) => i.kind === "review")).toMatchObject({ next: ["Protect your mornings"], read: false });
    restore();
  });

  it("says nothing on a Monday", async () => {
    const { env, restore } = await setUp({ said: "x".repeat(120), next: [] });
    expect(await weeks(env, Date.parse("2026-12-21T23:30:00Z"))).toEqual({ written: 0 });
    restore();
  });

  it("says nothing at the wrong hour of a Sunday", async () => {
    const { env, restore } = await setUp({ said: "x".repeat(120), next: [] });
    expect(await weeks(env, Date.parse("2026-12-20T14:00:00Z"))).toEqual({ written: 0 });
    restore();
  });
});
