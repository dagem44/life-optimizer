import { describe, expect, it } from "vitest";
import { blankProfile, buildDay } from "../../shared/logic.ts";
import { buildPlan } from "../../shared/plan.ts";

const today = "2026-12-17";
const day = buildDay(today, [{ ...blankProfile(today), name: "Riley" }], {});
const at = (now: string) => buildPlan(day, today, now).quests;

describe("opening it at any hour", () => {
  it("gives a full day to someone who opens it in the morning", () => {
    expect(at("06:00").length).toBeGreaterThanOrEqual(7);
    expect(at("06:00")[0]!.time).toBe("07:30");
  });

  it("never hands back an empty day, however late it is", () => {
    // Before this, 23:30 returned nothing at all and 22:00 returned one line telling him
    // to go to bed: the worst possible first impression from something that promises to
    // plan his day.
    for (const hour of ["20:00", "22:00", "23:30"]) {
      expect(at(hour).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("offers an evening nothing that belongs to a morning", () => {
    const late = at("23:30").map((q) => q.title);
    expect(late.some((t) => /water, light/i.test(t))).toBe(false);
    expect(late.some((t) => /debrief/i.test(t))).toBe(true);
  });

  it("offers nothing late at night that takes real work", () => {
    for (const q of at("23:30")) expect(q.minutes ?? 0).toBeLessThanOrEqual(20);
  });

  it("leaves the middle of the day alone", () => {
    // Plenty still ahead, so these are the real times, not re-timed from now.
    expect(at("13:00").map((q) => q.time)).toEqual(["14:30", "17:30", "19:30", "21:30", "23:00"]);
  });

  it("schedules the late ones from now, in order, without overlapping", () => {
    const times = at("22:00").map((q) => q.time);
    expect(times[0]! > "22:00").toBe(true);
    expect([...times].sort()).toEqual(times);
  });
});
