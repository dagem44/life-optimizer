import { describe, expect, it } from "vitest";
import { blankProfile } from "../../shared/logic.ts";
import { nightPrompt, picture, readNight, worthThinking, type Answer, type Night } from "../../shared/night.ts";
import type { Item, Mission } from "../../shared/schema.ts";

const today = "2026-12-17";
const mission = (id: string, more: Partial<Mission> = {}): Mission => ({
  kind: "mission", id, title: `Thing ${id}`, reason: "Because", section: "mind",
  state: "open", pinned: false, created: "2026-12-01", touched: "2026-12-01", ...more,
});
const items: Item[] = [
  { ...blankProfile(today), name: "Dagem", identity: "Someone who finishes things" },
  { kind: "memory", facts: [], core: { about: "CS senior", people: "", now: "Job hunting", style: "", avoid: "No bars, doesn't drink" }, asked: [], updatedAt: "" },
  { kind: "rule", id: "r1", text: "Stop asking a question every time", made: today },
  { kind: "section", id: "mind", name: "Mind", icon: "mind", color: "#63c7ff", shows: ["library"], hidden: false, order: 5, prefer: [], avoid: [], intent: "Learning something properly" },
  mission("keep"), mission("stale", { touched: "2026-11-01" }), mission("pinned-one", { pinned: true }),
  mission("gone", { state: "done", title: "Read ten pages" }), mission("refused", { state: "never", title: "Go to a bar" }),
  { kind: "plan", date: "2026-12-16", status: "ready", focus: "", quests: [
    { id: "q1", time: "09:00", title: "Write the cover letter", detail: "", area: "work", done: true, doneAt: "then" },
    { id: "q2", time: "18:00", title: "Gym", detail: "", area: "body", done: false },
  ] },
];
const night = () => picture(items, today);

describe("what the night is told", () => {
  it("brings who he is, what he's doing, and what he's refused", () => {
    const n = night();
    expect(n.identity).toBe("Someone who finishes things");
    expect(n.notes.avoid).toContain("doesn't drink");
    expect(n.rules).toEqual(["Stop asking a question every time"]);
    expect(n.sections[0]).toMatchObject({ id: "mind", intent: "Learning something properly" });
  });

  it("brings only what's actually on the map, and what he finished", () => {
    const n = night();
    expect(n.open.map((m) => m.id).sort()).toEqual(["keep", "pinned-one", "stale"]);
    expect(n.finished).toContain("Write the cover letter");
    expect(n.finished).toContain("Read ten pages");
    expect(n.finished).not.toContain("Gym");
    expect(n.refused).toContain("Go to a bar");
  });

  it("doesn't pay a model to think about an empty life", () => {
    const empty: Night = { date: today, identity: "", notes: { about: "", people: "", now: "", style: "", avoid: "" }, rules: [], sections: [], open: [], finished: [], refused: [] };
    expect(worthThinking(empty)).toBe(false);
    expect(worthThinking(night())).toBe(true);
  });

  it("tells it what he turned down, so it doesn't offer the like of it again", () => {
    const said = nightPrompt(night());
    expect(said).toContain("Go to a bar");
    expect(said).toContain("doesn't drink");
    expect(said).toContain("an empty list is a good answer");
  });
});

describe("what it's allowed to do with the answer", () => {
  const n = night();
  const missions = items.filter((i): i is Mission => i.kind === "mission");
  const read = (a: Answer) => readNight(a, n, missions, today);

  it("retires to a drawer he can pull back from, never deletes", () => {
    const { items: out, retired } = read({ retire: [{ id: "stale", why: "cold" }], add: [] });
    expect(retired).toBe(1);
    expect(out[0]).toMatchObject({ id: "stale", kind: "mission", state: "drawer" });
  });

  it("will not touch what he pinned", () => {
    expect(read({ retire: [{ id: "pinned-one", why: "cold" }], add: [] }).retired).toBe(0);
  });

  it("ignores ids that aren't his, or aren't on the map", () => {
    expect(read({ retire: [{ id: "gone", why: "x" }, { id: "made-up", why: "x" }, { id: 7 as unknown as string, why: "x" }], add: [] }).retired).toBe(0);
  });

  it("can't empty his map in one night", () => {
    const many = Array.from({ length: 10 }, (_, i) => mission(`m${i}`));
    const { retired } = readNight({ retire: many.map((m) => ({ id: m.id, why: "cold" })), add: [] }, n, many, today);
    expect(retired).toBe(4);
  });

  it("adds what checks out and drops what doesn't", () => {
    const { items: out, added } = read({ retire: [], add: [
      { title: "Sit in the reading room for an hour", reason: "You said you think better there", section: "mind", wants: "library" },
      { title: "No such part of the map", reason: "x", section: "invented", wants: "library" },
      { title: "", reason: "x", section: "mind", wants: "library" },
      { title: "Thing keep", reason: "Already on his map", section: "mind", wants: "library" },
    ] });
    expect(added).toBe(1);
    expect(out[0]).toMatchObject({ kind: "mission", section: "mind", wants: "library", state: "open", pinned: false });
  });

  it("drops a made-up kind of place rather than saving a broken mission", () => {
    const { items: out } = read({ retire: [], add: [{ title: "Go to the moon", reason: "x", section: "mind", wants: "spaceport" }] });
    expect(out[0]).not.toHaveProperty("wants");
  });

  it("never wakes him to a wall", () => {
    const { added } = read({ retire: [], add: Array.from({ length: 9 }, (_, i) => ({ title: `New thing ${i}`, reason: "x", section: "mind", wants: "library" })) });
    expect(added).toBe(3);
  });

  it("an empty answer changes nothing", () => {
    expect(read({ retire: [], add: [] }).items).toHaveLength(0);
    expect(read({}).items).toHaveLength(0);
  });
});
