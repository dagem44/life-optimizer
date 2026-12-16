import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { itemKey } from "../../shared/logic.ts";
import type { DayState, Item } from "../../shared/schema.ts";

const store = vi.hoisted(() => new Map<string, unknown>());
const invoke = vi.hoisted(() => vi.fn());

vi.hoisted(() => {
  process.env.PHOTO_BUCKET = "bucket";
  process.env.AWS_REGION = "us-east-1";
  process.env.AWS_ACCESS_KEY_ID = "test";
  process.env.AWS_SECRET_ACCESS_KEY = "test";
});
vi.mock("@aws-sdk/client-lambda", () => ({
  LambdaClient: class {
    send = invoke;
  },
  InvokeCommand: class {
    constructor(readonly input: unknown) {}
  },
}));
vi.mock("../lambda/db.ts", () => ({
  allItems: async () => [...store.values()],
  loadDayItems: async () => [...store.values()],
  getItem: async (_u: string, key: string) => store.get(key) ?? null,
  putItem: async (_u: string, item: Item) => void store.set(itemKey(item), item),
  deleteItem: async (_u: string, key: string) => void store.delete(key),
  writeMany: async (_u: string, puts: Item[], deletes: string[] = []) => {
    for (const key of deletes) store.delete(key);
    for (const item of puts) store.set(itemKey(item), item);
  },
}));

const { handler } = await import("../lambda/api.ts");
const date = "2026-12-16";

async function call(method: string, path: string, body?: unknown, query?: Record<string, string>) {
  const result = await handler({
    rawPath: path,
    body: body === undefined ? undefined : JSON.stringify(body),
    queryStringParameters: query,
    requestContext: { http: { method }, authorizer: { jwt: { claims: { sub: "u1" } } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer);
  return { status: result.statusCode!, body: JSON.parse(result.body!) };
}

beforeEach(() => {
  store.clear();
  invoke.mockReset();
});

describe("api", () => {
  it("loads demo data, then clears it without touching his own entries", async () => {
    const own = { kind: "weight", date, lb: 181.2 };
    expect((await call("PUT", "/items", own)).status).toBe(200);
    await call("POST", "/demo", { date });
    const day: DayState = (await call("GET", "/day", undefined, { date })).body;
    expect(day.plan?.quests.length).toBeGreaterThan(5);
    expect(day.unreadDebrief?.date).toBe("2026-12-15");
    expect(day.weights.at(-1)).toEqual(own);

    await call("DELETE", "/demo", undefined, { date });
    expect([...store.values()]).toEqual([own]);
  });

  it("saves and returns what the living world adds, and deletes only what he can remove", async () => {
    const records: Item[] = [
      { kind: "insight", id: "faith", topic: "Faith", statement: "Your faith is central.", section: "values", identity: true, wish: false, evidence: [{ date, quote: "my faith is a huge part of who I am", strong: true }] },
      { kind: "mission", id: "m1", title: "Go on Sunday", reason: "You miss it.", section: "values", state: "open", pinned: false, created: date, touched: date },
      { kind: "person", id: "maya", name: "Maya", time: [{ date, hours: 3 }], goingOn: [] },
      { kind: "talk", date, messages: [{ role: "me", text: "hey" }] },
      { kind: "world", base: { label: "Temple", lat: 39.98, lon: -75.15 }, stretch: 0, visits: [], videos: [] },
    ];
    for (const r of records) expect((await call("PUT", "/items", r)).status).toBe(200);
    expect((await call("PUT", "/items", { ...records[1], url: "javascript:alert(1)" })).status).toBe(400);
    const day: DayState = (await call("GET", "/day", undefined, { date })).body;
    expect([day.insights, day.missions, day.people].map((x) => x.length)).toEqual([1, 1, 1]);
    expect(day.world.base?.label).toBe("Temple");
    expect(day.talk?.messages).toHaveLength(1);
    expect((await call("DELETE", "/items", undefined, { key: itemKey(records[0]!) })).status).toBe(200);
    expect((await call("GET", "/day", undefined, { date })).body.insights).toHaveLength(0);
  });

  it("keeps a saved identity statement when demo data is cleared", async () => {
    await call("POST", "/demo", { date });
    const profile = store.get("PROFILE") as Extract<Item, { kind: "profile" }>;
    await call("PUT", "/items", { ...profile, identity: "Mine", demoFields: ["targets"] });
    await call("DELETE", "/demo", undefined, { date });
    expect(store.get("PROFILE")).toMatchObject({ identity: "Mine", weightTarget: 0, demoFields: [] });
  });

  it("starts the coach once per debrief, even on a double tap", async () => {
    const request = { date, answers: [{ question: "Training?", answer: "Yes" }] };
    expect((await call("POST", "/debrief", request)).body.status).toBe("pending");
    await call("POST", "/debrief", request);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(JSON.parse(invoke.mock.calls[0]![0].input.Payload.toString())).toEqual({
      user: "u1", mode: "debrief", date, planDate: "2026-12-17",
    });
  });

  it("never signs a photo outside the user's own folder", async () => {
    await call("POST", "/demo", { date });
    const profile = store.get("PROFILE") as object;
    store.set("PROFILE", { ...profile, photos: { current: "photos/u2/x.jpg", target: "photos/u1/y.jpg" } });
    const { photoUrls } = (await call("GET", "/day", undefined, { date })).body as DayState;
    expect(photoUrls.current).toBeUndefined();
    expect(photoUrls.target).toContain("photos/u1/y.jpg");
  });

  it.each([
    ["bad item", "PUT", "/items", { kind: "weight", date, lb: "heavy" }, undefined, 400],
    ["bad date", "GET", "/day", undefined, { date: "today" }, 400],
    ["protected key", "DELETE", "/items", undefined, { key: "PROFILE" }, 400],
    ["unknown route", "GET", "/nope", undefined, undefined, 404],
  ])("rejects a %s", async (_n, method, path, body, query, status) => {
    expect((await call(method, path, body, query)).status).toBe(status);
  });
});
