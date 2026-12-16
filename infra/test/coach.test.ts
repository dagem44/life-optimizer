import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoItems } from "../../shared/demo.ts";
import { itemKey } from "../../shared/logic.ts";
import type { Debrief, Item, Plan } from "../../shared/schema.ts";

const parse = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@anthropic-ai/bedrock-sdk", () => ({
  AnthropicBedrockMantle: class {
    messages = { parse };
  },
}));
vi.mock("../lambda/db.ts", () => ({
  loadDayItems: async () => [...store.values()],
  getItem: async (_user: string, key: string) => store.get(key) ?? null,
  putItem: async (_user: string, item: Item) => void store.set(itemKey(item), item),
}));

const { buildContext, handler, toPlan } = await import("../lambda/coach.ts");

const date = "2026-12-16";
const job = { user: "u1", mode: "debrief" as const, date, planDate: "2026-12-17" };
const quest = (time: string) => ({ time, title: "Do it", detail: "Like this", area: "body" as const });
const reply = (over = {}) => ({
  stop_reason: "end_turn",
  usage: {},
  parsed_output: {
    debrief: { response: "Good day.", adjustments: ["Earlier lunch"] },
    plan: { focus: "Sleep", quests: [quest("22:00"), quest("06:30")] },
  },
  ...over,
});

beforeEach(() => {
  parse.mockReset();
  store.clear();
  for (const item of demoItems(date)) store.set(itemKey(item), item);
  const debrief: Debrief = {
    kind: "debrief", date, status: "pending", answers: [{ question: "Training?", answer: "Skipped it" }],
  };
  store.set(itemKey(debrief), debrief);
});

describe("coach", () => {
  it("saves the reply and tomorrow's plan, unread", async () => {
    parse.mockResolvedValue(reply());
    await handler(job);
    const debrief = store.get(`DEBRIEF#${date}`) as Debrief;
    const plan = store.get("PLAN#2026-12-17") as Plan;
    expect(debrief).toMatchObject({ status: "ready", response: "Good day.", adjustments: ["Earlier lunch"] });
    expect(debrief.acknowledgedAt).toBeUndefined();
    expect(plan.quests.map((q) => q.time)).toEqual(["06:30", "22:00"]);
    expect(plan.acknowledgedAt).toBeUndefined();
  });

  it.each([
    ["a refusal", () => parse.mockResolvedValue(reply({ stop_reason: "refusal", parsed_output: null }))],
    ["a cut-off reply", () => parse.mockResolvedValue(reply({ stop_reason: "max_tokens", parsed_output: null }))],
    ["a network error", () => parse.mockRejectedValue(new Error("boom"))],
  ])("marks the debrief failed and keeps his answers after %s", async (_name, arrange) => {
    arrange();
    await handler(job);
    expect(store.get(`DEBRIEF#${date}`)).toMatchObject({
      status: "failed",
      answers: [{ question: "Training?", answer: "Skipped it" }],
    });
  });

  it("uses the prompt stored on the profile when there is one", async () => {
    parse.mockResolvedValue(reply());
    store.set("PROFILE", { ...(store.get("PROFILE") as object), coachPrompt: "Be brief." });
    await handler(job);
    expect(parse.mock.calls[0]![0].system).toBe("Be brief.");
  });

  it("sends the day, the goals and his answers, but never photos", () => {
    const profile = store.get("PROFILE") as Extract<Item, { kind: "profile" }>;
    store.set("PROFILE", { ...profile, photos: { current: "photos/u1/current-1.jpg" } });
    const context = buildContext(job, [...store.values()] as Item[]);
    expect(context).toContain("Skipped it");
    expect(context).toContain("Finish the Gospel of John");
    expect(JSON.parse(context).foodTotalsByDay.at(-1)).toMatchObject({ date, mealsLogged: 3, sugar: 33 });
    expect(context).not.toContain("photos/");
  });

  it("drops quests with impossible times and rejects an empty plan", () => {
    const plan = toPlan(date, { focus: "", quests: [quest("7:05"), quest("25:00"), quest("noon")] });
    expect(plan.quests.map((q) => q.time)).toEqual(["07:05"]);
    expect(() => toPlan(date, { focus: "", quests: [quest("noon")] })).toThrow();
  });
});
