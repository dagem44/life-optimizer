import { describe, expect, it } from "vitest";
import { blank, record } from "../../shared/done.ts";
import { buildDay } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";
import { starterMissions } from "../../shared/world.ts";

const today = "2026-12-17";
const plan = (date: string, done: number, undone = 0, letGo = 0): Item => ({
  kind: "plan", date, status: "ready", focus: "",
  quests: [
    ...Array.from({ length: done }, (_, n) => ({ id: `d${n}`, time: "09:00", title: `Did ${n}`, detail: "", area: "work" as const, done: true, doneAt: "then" })),
    ...Array.from({ length: undone }, (_, n) => ({ id: `u${n}`, time: "10:00", title: `Didn't ${n}`, detail: "", area: "work" as const, done: false })),
    ...Array.from({ length: letGo }, (_, n) => ({ id: `l${n}`, time: "11:00", title: `Let go ${n}`, detail: "", area: "work" as const, done: true })),
  ],
});
const made = (items: Item[]) => record(buildDay(today, items, {}));

describe("the record of what he's done", () => {
  it("says nothing happened rather than showing five zeroes", () => {
    expect(blank(made([]))).toBe(true);
    expect(blank(made([plan(today, 1)]))).toBe(false);
  });

  it("counts things finished and the days he showed up, separately", () => {
    const r = made([plan("2026-12-15", 3), plan("2026-12-16", 0, 2), plan(today, 1)]);
    expect(r.quests).toBe(4);
    // Two days had something finished. The empty one isn't a failure, it just isn't a day he showed up.
    expect(r.showedUp).toBe(2);
  });

  it("doesn't count letting go as doing", () => {
    expect(made([plan(today, 1, 0, 3)]).quests).toBe(1);
  });

  it("knows what happened this week without punishing the weeks before", () => {
    const r = made([plan("2026-11-01", 5), plan(today, 2)]);
    expect(r.quests).toBe(7);
    expect(r.thisWeek).toBe(2);
  });

  it("lists the goals he closed and the places he actually went", () => {
    const r = made([
      { kind: "goal", id: "g1", title: "Land a job", detail: "", area: "work", due: "2027-05-01", done: true },
      { kind: "goal", id: "g2", title: "Still going", detail: "", area: "body", due: "2027-05-01", done: false },
      { ...starterMissions(today)[0]!, id: "m1", title: "Read at the library", state: "done", touched: today, place: { name: "Paley Library", lat: 39.98, lon: -75.15 } },
    ]);
    expect(r.goals).toEqual([{ title: "Land a job", area: "work" }]);
    expect(r.went).toEqual([{ title: "Read at the library", place: "Paley Library", date: today }]);
  });

  it("keeps no streak, because one missed day shouldn't read as failure", () => {
    const r = made([plan("2026-12-10", 1), plan("2026-12-17", 1)]);
    expect(r).not.toHaveProperty("streak");
    expect(r.showedUp).toBe(2);
  });
});
