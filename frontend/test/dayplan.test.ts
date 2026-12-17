import { describe, expect, it } from "vitest";
import { planPrompt, readPlan } from "../../shared/dayplan.ts";
import { blankProfile, buildDay } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";

const today = "2026-12-17";
const good = {
  focus: "Make it the application.",
  quests: [
    { time: "09:30", title: "Eat before you open anything", detail: "Eggs.", why: "You skipped breakfast three days running.", area: "body", minutes: 20, firstStep: "Turn the burner on" },
    { time: "10:30", title: "Send the application", detail: "Lead with Java.", why: "It closes Dec 31.", area: "work", minutes: 45, firstStep: "Open the draft" },
    { time: "16:00", title: "Help SQ pack", detail: "Boxes.", why: "He leaves Friday.", area: "people", minutes: 45, firstStep: "Text him" },
  ],
};
const plan = (over: object = {}, now?: string) => readPlan(JSON.stringify({ ...good, ...over }), today, now);

describe("the day the AI writes", () => {
  it("keeps a sound plan, with the reason on every quest", () => {
    const p = plan()!;
    expect(p.quests.map((q) => q.time)).toEqual(["09:30", "10:30", "16:00"]);
    expect(p.quests[0]!.why).toBe("You skipped breakfast three days running.");
    expect(p.focus).toBe("Make it the application.");
    expect(p.status).toBe("ready");
  });

  it("drops anything already past, and keeps the rest", () => {
    expect(plan({ quests: [...good.quests, { ...good.quests[0], time: "23:00", title: "Lights out" }] }, "10:00")!.quests.map((q) => q.title))
      .toEqual(["Send the application", "Help SQ pack", "Lights out"]);
  });

  it("sorts by time and throws out repeats", () => {
    const p = plan({ quests: [
      good.quests[2], good.quests[0],
      { ...good.quests[1], time: "09:30" },
      { ...good.quests[0], title: "EAT BEFORE YOU OPEN ANYTHING", time: "11:00" },
      good.quests[1], { ...good.quests[2], time: "20:00", title: "Lights out" },
    ] })!;
    expect(p.quests.map((q) => q.time)).toEqual(["09:30", "10:30", "16:00", "20:00"]);
    expect(p.quests.map((q) => q.title)).toEqual(["Eat before you open anything", "Send the application", "Help SQ pack", "Lights out"]);
  });

  it("gives up rather than hand him a broken day", () => {
    expect(readPlan("not json", today)).toBeNull();
    expect(plan({ quests: [] })).toBeNull();
    expect(plan({ quests: good.quests.slice(0, 2) })).toBeNull();
    expect(plan({ quests: good.quests.map((q) => ({ ...q, time: "half nine" })) })).toBeNull();
    expect(plan({}, "23:30")).toBeNull();
  });

  it("repairs what it can instead of failing", () => {
    const p = plan({ quests: good.quests.map((q) => ({ ...q, area: "nonsense", minutes: "soon", firstStep: "", why: "" })) })!;
    expect(p.quests.every((q) => q.area === "mind" && q.minutes === 20 && q.firstStep!.length > 0 && q.why === undefined)).toBe(true);
  });

  it("caps a runaway answer at seven", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...good.quests[0], time: `${String(i + 4).padStart(2, "0")}:00`, title: `Thing ${i}` }));
    expect(plan({ quests: many })!.quests).toHaveLength(7);
  });
});

describe("what the planner is told", () => {
  const items: Item[] = [
    { ...blankProfile(today), name: "Riley", identity: "I am someone who finishes things", weightTarget: 180 },
    { kind: "goal", id: "g1", title: "Send the application", detail: "", area: "work", due: "2026-12-31", done: false },
    { kind: "goal", id: "g2", title: "Made-up goal", detail: "", area: "work", due: "2026-12-20", done: false, demo: true },
    { kind: "health", date: today, energy: 1 },
  ];

  it("carries his real life and leaves out the demo data", () => {
    const text = planPrompt(buildDay(today, items, {}), today, "08:00");
    expect(text).toContain("Send the application");
    expect(text).toContain("finishes things");
    expect(text).not.toContain("Made-up goal");
    expect(text).toContain("after 08:00");
  });

  it("asks for less when his battery is low", () => {
    expect(planPrompt(buildDay(today, items, {}), today)).toContain("Four quests at most");
    expect(planPrompt(buildDay(today, items.slice(0, 3), {}), today)).toContain("Pace it normally");
  });

  it("tells it what happened to the last plan", () => {
    const withPlan: Item[] = [...items, {
      kind: "plan", date: "2026-12-16", status: "ready", focus: "x", quests: [
        { id: "a", time: "10:00", title: "Apply", detail: "", area: "work", done: true, doneAt: "2026-12-16T10:30:00Z" },
        { id: "b", time: "18:00", title: "Gym", detail: "", area: "body", done: false },
      ],
    }];
    const text = planPrompt(buildDay("2026-12-16", withPlan, {}), today);
    expect(text).toContain("The plan before this one (2026-12-16): 1 of 2 finished");
    expect(text).toContain("Finished: Apply");
    expect(text).toContain("Never touched: Gym");
  });
});
