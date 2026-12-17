import { describe, expect, it } from "vitest";
import { becoming } from "../../shared/becoming.ts";
import { addDays, blankProfile, buildDay } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";

const today = "2026-12-17";
const ago = (n: number) => addDays(today, -n);
const me = (over: object = {}): Item => ({ ...blankProfile(today), name: "Riley", identity: "I am someone who finishes things", identityDate: "2027-06-15", demoFields: [], ...over });
const read = (items: Item[]) => becoming(buildDay(today, items, {}));
const sign = (items: Item[], label: string) => read(items)!.signs.find((s) => s.label === label)!;

describe("the year, looked at honestly", () => {
  it("says nothing at all until he's written who he wants to be", () => {
    expect(read([])).toBeNull();
    expect(read([me({ identity: "   " })])).toBeNull();
    expect(read([me({ demoFields: ["identity"] })])).toBeNull();
  });

  it("counts the days in and the days left from the date he set", () => {
    const r = read([me()])!;
    expect(r.daysLeft).toBe(180);
    expect(r.daysIn).toBe(185);
    expect(r.statement).toBe("I am someone who finishes things");
  });

  it("admits when it knows nothing rather than guessing", () => {
    const r = read([me()])!;
    expect(r.known).toBe(0);
    expect(r.verdict).toContain("isn't enough on record");
    expect(r.signs.every((s) => s.way === "unknown")).toBe(true);
  });

  it("refuses to call standing still progress", () => {
    const flat: Item[] = [me(), { kind: "person", id: "a", name: "SQ", intro: "", closeness: "medium", goingOn: [], time: [{ date: ago(3), hours: 2 }, { date: ago(17), hours: 2 }] }];
    const r = read(flat)!;
    expect(sign(flat, "Time with people").way).toBe("flat");
    expect(r.toward).toBe(0);
    expect(r.verdict).toContain("holding level");
    expect(r.verdict).not.toMatch(/great|well done|keep|proud/i);
  });

  it("says plainly when more is sliding than moving", () => {
    const sliding: Item[] = [
      me({ weightTarget: 180 }),
      { kind: "goal", id: "g1", title: "A", detail: "", area: "work", due: today, done: false },
      { kind: "goal", id: "g2", title: "B", detail: "", area: "work", due: today, done: false },
      { kind: "goal", id: "g3", title: "C", detail: "", area: "work", due: today, done: false },
      { kind: "weight", date: ago(20), lb: 185 },
      { kind: "weight", date: ago(1), lb: 190 },
      { kind: "person", id: "a", name: "SQ", intro: "", closeness: "medium", goingOn: [], time: [{ date: ago(20), hours: 9 }, { date: ago(2), hours: 1 }] },
    ];
    const r = read(sliding)!;
    expect(sign(sliding, "Weight").note).toContain("further");
    expect(sign(sliding, "Weight").way).toBe("away");
    expect(sign(sliding, "Goals finished").way).toBe("away");
    expect(sign(sliding, "Time with people").note).toContain("Down 8 hours");
    expect(r.verdict).toContain("More is sliding");
  });

  it("gives him the win when the record actually shows one", () => {
    const moving: Item[] = [
      me({ weightTarget: 180 }),
      { kind: "goal", id: "g1", title: "A", detail: "", area: "work", due: today, done: true },
      { kind: "weight", date: ago(20), lb: 195 },
      { kind: "weight", date: ago(1), lb: 188 },
      { kind: "person", id: "a", name: "SQ", intro: "", closeness: "medium", goingOn: [], time: [{ date: ago(2), hours: 6 }] },
    ];
    expect(sign(moving, "Weight").note).toBe("7 lb closer than a fortnight ago");
    expect(sign(moving, "Goals finished").value).toBe("1 of 1");
    expect(read(moving)!.toward).toBeGreaterThanOrEqual(3);
  });

  it("leaves weight without a direction when he never set a target", () => {
    const s = sign([me(), { kind: "weight", date: ago(1), lb: 188 }], "Weight");
    expect(s.way).toBe("unknown");
    expect(s.note).toContain("no direction");
  });

  it("ignores the made-up starter data", () => {
    const demo: Item[] = [me(), { kind: "goal", id: "d", title: "Demo", detail: "", area: "work", due: today, done: true, demo: true }];
    expect(sign(demo, "Goals finished").value).toBe("–");
  });

  it("treats showing up as information, never as a streak to break", () => {
    const quiet = sign([me()], "Days you showed up");
    expect(quiet.value).toBe("0 of 14");
    expect(quiet.way).toBe("unknown");
    expect(quiet.note).not.toMatch(/streak|broke|failed|barely/i);
    // Being away can never be held against him, however long the gap.
    expect(read([me()])!.signs.some((s) => s.way === "away")).toBe(false);
  });
});
