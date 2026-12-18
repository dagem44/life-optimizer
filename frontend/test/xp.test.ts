import { describe, expect, it } from "vitest";
import type { Mission, Plan } from "../../shared/schema.ts";
import { gained, MISSION_XP, progress, QUEST_XP, starterMissions } from "../../shared/world.ts";

const done = (section: string): Mission => ({ ...starterMissions("2026-12-17")[0]!, id: `m-${section}-${Math.random()}`, section, state: "done" });
const plan = (date: string, quests: { done?: boolean; doneAt?: string }[]): Plan => ({
  kind: "plan", date, status: "ready", focus: "",
  quests: quests.map((q, n) => ({ id: `q${n}`, time: "09:00", title: `Thing ${n}`, detail: "", area: "work", done: false, ...q })),
});

describe("what finishing things is worth", () => {
  it("counts a day's quests, not only trips across town", () => {
    const quests = plan("2026-12-17", [{ done: true, doneAt: "now" }, { done: true, doneAt: "now" }, {}]);
    expect(progress([], [quests]).xp).toBe(2 * QUEST_XP);
    expect(progress([done("work")], [quests]).xp).toBe(MISSION_XP + 2 * QUEST_XP);
  });

  it("keeps counting what he finished on other days", () => {
    const week = ["2026-12-14", "2026-12-15", "2026-12-16"].map((d) => plan(d, [{ done: true, doneAt: "now" }]));
    expect(progress([], week).xp).toBe(3 * QUEST_XP);
  });

  it("gives nothing for letting one go, and takes nothing either", () => {
    const letGo = plan("2026-12-17", [{ done: true }, { done: true, doneAt: "now" }]);
    expect(progress([], [letGo]).xp).toBe(QUEST_XP);
  });

  it("never falls, whatever he does or doesn't do", () => {
    const first = progress([done("work")], [plan("2026-12-16", [{ done: true, doneAt: "now" }])]);
    // A fortnight of nothing: no finished quests added, and no penalty for the gap.
    const later = progress([done("work")], [plan("2026-12-16", [{ done: true, doneAt: "now" }]), plan("2026-12-30", [{}, {}, {}])]);
    expect(later.xp).toBe(first.xp);
    expect(later.level).toBeGreaterThanOrEqual(first.level);
  });

  it("faith and people still light the room instead of scoring", () => {
    expect(progress([done("values"), done("people")]).xp).toBe(0);
  });

  it("says what landed, and says it louder when a level does", () => {
    expect(gained({ xp: 0, level: 1 }, { xp: 20, level: 1 })).toBe("+20");
    expect(gained({ xp: 160, level: 1 }, { xp: 180, level: 2 })).toBe("+20. Level 2.");
    expect(gained({ xp: 20, level: 1 }, { xp: 20, level: 1 })).toBe("");
  });
});
