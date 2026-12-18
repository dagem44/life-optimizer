import { describe, expect, it, vi } from "vitest";
import { blankProfile, buildDay } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";
import { useTool, withItem } from "../src/ai/hands.ts";

const today = "2026-12-17";
const base: Item[] = [
  { ...blankProfile(today), name: "Riley" },
  { kind: "goal", id: "g1", title: "Land a solutions engineer role", detail: "", area: "work", due: "2027-05-01", done: false },
  { kind: "person", id: "p1", name: "SQ", time: [], goingOn: [] },
  { kind: "plan", date: today, status: "ready", focus: "Ship it", quests: [
    { id: "q1", time: "09:00", title: "Write the cover letter", detail: "", area: "work", done: false },
    { id: "q2", time: "18:00", title: "Gym", detail: "", area: "body", done: false },
  ] },
];
const dayOf = (items = base) => buildDay(today, items, {});

/** Records what the app was asked to write, the way the store would receive it. */
const store = (works = true) => {
  const saved: Item[] = [];
  const gone: Item[] = [];
  return { saved, gone, save: vi.fn(async (i: Item) => (works ? (saved.push(i), true) : false)), remove: vi.fn(async (i: Item) => (works ? (gone.push(i), true) : false)) };
};
const run = (name: string, input: Record<string, unknown>, day = dayOf(), s = store()) =>
  useTool({ id: "t1", name, input }, day, s.save, s.remove).then((done) => ({ done, s }));

describe("what the AI can actually do", () => {
  it("saves a goal he asked for", async () => {
    const { done, s } = await run("save_goal", { title: "Run a half marathon", detail: "In under two hours", area: "body", due: "2027-04-10" });
    expect(done.changed).toBe(true);
    expect(s.saved[0]).toMatchObject({ kind: "goal", title: "Run a half marathon", area: "body", due: "2027-04-10", done: false });
    expect(done.result).toContain("Run a half marathon");
  });

  it("won't make a second copy of a goal he already has", async () => {
    const { done, s } = await run("save_goal", { title: "land a solutions engineer role", detail: "", area: "work", due: "2027-05-01" });
    expect(done.changed).toBe(false);
    expect(s.save).not.toHaveBeenCalled();
    expect(done.result).toContain("already has");
  });

  it("falls back to a sane area and date rather than writing nonsense", async () => {
    const { s } = await run("save_goal", { title: "Learn French", detail: "", area: "money", due: "whenever" });
    expect(s.saved[0]).toMatchObject({ area: "mind", due: "2027-01-16" });
  });

  it("ticks off a quest on today's plan, and lets one go", async () => {
    const { s } = await run("finish_quest", { title: "write the cover letter", let_go: false });
    expect((s.saved[0] as { quests: { title: string; done: boolean }[] }).quests[0]).toMatchObject({ title: "Write the cover letter", done: true });
    expect((s.saved[0] as { quests: { doneAt?: string }[] }).quests[0]!.doneAt).toBeTruthy();
    const { s: s2 } = await run("finish_quest", { title: "Gym", let_go: true });
    // Let go is the app's own shape: done, but with no time it happened.
    const dropped = (s2.saved[0] as { quests: { done: boolean; doneAt?: string }[] }).quests[1]!;
    expect(dropped).toMatchObject({ done: true });
    expect(dropped.doneAt).toBeUndefined();
  });

  it("says it found nothing rather than inventing a match", async () => {
    const { done, s } = await run("finish_quest", { title: "Something he never planned", let_go: false });
    expect(s.save).not.toHaveBeenCalled();
    expect(done.result).toContain("Nothing on today's plan");
  });

  it("records a weight, and refuses one that isn't one", async () => {
    const { s } = await run("log_weight", { lb: 187.46 });
    expect(s.saved[0]).toMatchObject({ kind: "weight", date: today, lb: 187.5 });
    const { done, s: s2 } = await run("log_weight", { lb: 9 });
    expect(s2.save).not.toHaveBeenCalled();
    expect(done.changed).toBe(false);
  });

  it("learns who someone is instead of asking twice", async () => {
    const { done, s } = await run("remember_person", { name: "SQ", intro: "my cousin who lives in Atlanta" });
    expect(s.saved[0]).toMatchObject({ kind: "person", id: "p1", name: "SQ", intro: "my cousin who lives in Atlanta" });
    expect(done.result).toContain("Don't ask again");
  });

  it("saves a standing rule, and won't save the same one twice", async () => {
    const { done, s } = await run("set_rule", { rule: "Stop asking me a question every time" });
    expect(s.saved[0]).toMatchObject({ kind: "rule", text: "Stop asking me a question every time", made: today });
    expect(done.result).toContain("top of every message");

    const withRule = dayOf([...base, s.saved[0]!]);
    const again = await run("set_rule", { rule: "stop asking me a question every time" }, withRule);
    expect(again.s.save).not.toHaveBeenCalled();
  });

  it("drops a rule he's finished with", async () => {
    const rule: Item = { kind: "rule", id: "r1", text: "Keep plans shorter", made: today };
    const { done, s } = await run("drop_rule", { rule: "keep plans shorter" }, dayOf([...base, rule]));
    expect(s.gone[0]).toMatchObject({ id: "r1" });
    expect(done.gone).toMatchObject({ id: "r1" });
  });

  it("never claims a write that didn't land", async () => {
    const broken = store(false);
    const { done } = await run("log_weight", { lb: 188 }, dayOf(), broken);
    expect(done.changed).toBe(false);
    expect(done.result).toContain("didn't save");
  });

  it("shrugs off a tool it doesn't have", async () => {
    const { done, s } = await run("launch_the_rockets", { when: "now" });
    expect(s.save).not.toHaveBeenCalled();
    expect(done.result).toContain("no such tool");
  });

  it("shows one write to the next tool in the same breath", () => {
    const day = dayOf();
    const added: Item = { kind: "goal", id: "g2", title: "Gym three times a week", detail: "", area: "body", due: "2027-01-01", done: false };
    const after = withItem(day, added);
    expect(after.goals.map((g) => g.id)).toEqual(["g1", "g2"]);
    const edited = withItem(after, { ...added, done: true });
    expect(edited.goals.find((g) => g.id === "g2")?.done).toBe(true);
    expect(withItem(edited, added, true).goals.map((g) => g.id)).toEqual(["g1"]);
  });
});

describe("the notes it keeps on him", () => {
  it("rewrites one of its own notes", async () => {
    const { done, s } = await run("remember_note", { block: "avoid", note: "Ethiopian Orthodox. Doesn't want generic Protestant churches on the map." });
    expect(s.saved[0]).toMatchObject({ kind: "memory", core: expect.objectContaining({ avoid: "Ethiopian Orthodox. Doesn't want generic Protestant churches on the map." }) });
    expect(done.result).toContain("turned down");
  });

  it("leaves the other notes alone", async () => {
    const memory: Item = { kind: "memory", facts: [], core: { about: "Senior at Temple", people: "", now: "", style: "", avoid: "" }, asked: [], updatedAt: "" };
    const { s } = await run("remember_note", { block: "now", note: "Job hunting for solutions engineer roles." }, dayOf([...base, memory]));
    expect((s.saved[0] as { core: Record<string, string> }).core).toMatchObject({ about: "Senior at Temple", now: "Job hunting for solutions engineer roles." });
  });

  it("won't let an empty note wipe what's there", async () => {
    const { done, s } = await run("remember_note", { block: "about", note: "   " });
    expect(s.save).not.toHaveBeenCalled();
    expect(done.result).toContain("throw away");
  });

  it("turns away a note block that doesn't exist", async () => {
    const { done, s } = await run("remember_note", { block: "secrets", note: "something" });
    expect(s.save).not.toHaveBeenCalled();
    expect(done.changed).toBe(false);
  });
});

describe("reshaping a part of the map", () => {
  it("leans a part of his map toward what's actually his", async () => {
    const { done, s } = await run("tune_map", { section: "Values", prefer: ["orthodox", "ethiopian"], avoid: [] });
    expect(s.saved[0]).toMatchObject({ kind: "section", id: "values", prefer: ["orthodox", "ethiopian"], avoid: [] });
    expect(done.result).toContain("orthodox");
    // It must not promise to hide the rest, because it doesn't.
    expect(done.result).toContain("still shows");
  });

  it("knows the part by the name he'd actually say", async () => {
    const { s } = await run("tune_map", { section: "come up", prefer: ["market"], avoid: ["bank"] });
    expect(s.saved[0]).toMatchObject({ id: "come-up", prefer: ["market"], avoid: ["bank"] });
  });

  it("lists the parts rather than guessing when he names one that isn't there", async () => {
    const { done, s } = await run("tune_map", { section: "Dating", prefer: ["bar"], avoid: [] });
    expect(s.save).not.toHaveBeenCalled();
    expect(done.result).toContain("Storyline");
  });

  it("won't blank a part's preferences by accident", async () => {
    const { done, s } = await run("tune_map", { section: "Values", prefer: [], avoid: [] });
    expect(s.save).not.toHaveBeenCalled();
    expect(done.changed).toBe(false);
  });
});

describe("what happens to the places already on his map", () => {
  const somewhere = { name: "Grace Baptist", lat: 39.98, lon: -75.15 };
  const mission = (id: string, more: Record<string, unknown> = {}): Item => ({
    kind: "mission", id, title: `Go to a service (${id})`, reason: "He said he goes", section: "values",
    wants: "worship", place: somewhere, state: "open", pinned: false, created: today, touched: today, ...more,
  } as Item);

  it("lets go of what it chose before, so the map changes now and not next week", async () => {
    const day = dayOf([...base, mission("m1"), mission("m2")]);
    const { done, s } = await run("tune_map", { section: "Values", prefer: ["orthodox"], avoid: [] }, day);
    const freed = s.saved.filter((i) => i.kind === "mission");
    expect(freed).toHaveLength(2);
    expect(freed.every((m) => !("place" in m))).toBe(true);
    expect(done.result).toContain("2 places");
  });

  it("leaves alone what he pinned, finished, or named himself", async () => {
    const day = dayOf([...base,
      mission("pinned", { pinned: true }),
      mission("done", { state: "done" }),
      mission("his-own", { look: "Debre Selam Ethiopian Orthodox" }),
      mission("other-part", { section: "body", wants: "gym" }),
    ]);
    const { done, s } = await run("tune_map", { section: "Values", prefer: ["orthodox"], avoid: [] }, day);
    expect(s.saved.filter((i) => i.kind === "mission")).toHaveLength(0);
    expect(done.result).toContain("Nothing was on that part");
  });

  it("saves the preference even when there's nothing on the map to move", async () => {
    const { done, s } = await run("tune_map", { section: "Values", prefer: ["orthodox"], avoid: [] });
    expect(s.saved[0]).toMatchObject({ kind: "section", prefer: ["orthodox"] });
    expect(done.changed).toBe(true);
  });
});
