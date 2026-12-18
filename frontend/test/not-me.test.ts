import { describe, expect, it } from "vitest";
import { blankMemory } from "../../shared/logic.ts";
import type { Memory, Mission, Section } from "../../shared/schema.ts";
import { defaultSections, learnFromNo, starterMissions } from "../../shared/world.ts";

const today = "2026-12-17";
const mission = (more: Partial<Mission> = {}): Mission => ({
  ...starterMissions(today)[0]!,
  title: "Go to a service at Grace Baptist",
  section: "values",
  wants: "worship",
  place: { name: "Grace Baptist", lat: 39.98, lon: -75.15, type: "worship" },
  ...more,
});
const sections = () => defaultSections.map((s) => ({ ...s, avoid: [...s.avoid] }));

describe("what it takes from him saying no", () => {
  it("drops the mission whatever he says", () => {
    const { items } = learnFromNo(mission(), "", sections(), blankMemory);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "mission", state: "never", pinned: false });
  });

  it("pushes that sort of place down in that part of the map", () => {
    const { items, said } = learnFromNo(mission(), "not my kind of place", sections(), blankMemory);
    const section = items.find((i) => i.kind === "section") as Section;
    expect(section.id).toBe("values");
    expect(section.avoid).toContain("worship");
    expect(said).toContain("Values");
  });

  it("keeps his reason in the note it carries into every conversation", () => {
    const { items } = learnFromNo(mission(), "I'm Orthodox, not Protestant", sections(), blankMemory);
    const memory = items.find((i) => i.kind === "memory") as Memory;
    expect(memory.core.avoid).toContain("I'm Orthodox, not Protestant");
    expect(memory.core.avoid).toContain("grace baptist");
  });

  it("doesn't write the same reason twice", () => {
    const first = learnFromNo(mission(), "I don't drink", sections(), blankMemory);
    const memory = first.items.find((i) => i.kind === "memory") as Memory;
    const again = learnFromNo(mission({ id: "m2" }), "I don't drink", sections(), memory);
    expect(again.items.some((i) => i.kind === "memory")).toBe(false);
  });

  it("won't let the note grow without end", () => {
    let memory: Memory = blankMemory;
    for (let n = 0; n < 40; n++) {
      const out = learnFromNo(mission({ id: `m${n}`, title: `Thing number ${n}` }), `reason number ${n}`, sections(), memory);
      memory = (out.items.find((i) => i.kind === "memory") as Memory) ?? memory;
    }
    expect(memory.core.avoid.length).toBeLessThanOrEqual(600);
    // The newest refusal survives; the oldest is the one that goes.
    expect(memory.core.avoid).toContain("reason number 39");
  });

  it("stops adding to a part of the map that has heard enough", () => {
    const full = sections().map((s) => (s.id === "values" ? { ...s, avoid: ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"] } : s));
    const { items } = learnFromNo(mission(), "not my kind of place", full, blankMemory);
    expect(items.some((i) => i.kind === "section")).toBe(false);
  });

  it("tells him what it actually took from that, not just that it heard", () => {
    const { said } = learnFromNo(mission(), "not my kind of place", sections(), blankMemory);
    expect(said).toContain("remember why");
    expect(learnFromNo(mission(), "", sections(), blankMemory).said).toBe("Got it, that's not you.");
  });
});
