import { describe, expect, it } from "vitest";
import type { Place } from "../../shared/places.ts";
import type { Section } from "../../shared/schema.ts";
import { blankWorld } from "../../shared/logic.ts";
import { defaultSections, findPlace, starterMissions, suits } from "../../shared/world.ts";

const at = (name: string, detail: string, lat: number): Place => ({ id: name, name, type: "worship", lat, lon: -75.15, detail });
const values = (prefer: string[] = [], avoid: string[] = []): Section => ({ ...defaultSections.find((s) => s.id === "values")!, prefer, avoid });

describe("whether a place is his kind of place", () => {
  it("counts a match in the name or in the map's own label", () => {
    expect(suits(at("St Mary Ethiopian Orthodox", "christian", 39.98), values(["orthodox"]))).toBe(1);
    expect(suits(at("St Mary", "ethiopian_orthodox", 39.98), values(["ethiopian"]))).toBe(1);
    expect(suits(at("Grace Baptist", "christian", 39.98), values(["orthodox"]))).toBe(0);
    expect(suits(at("Grace Baptist", "christian", 39.98), values(["orthodox"], ["baptist"]))).toBe(-1);
  });

  it("ignores words too short to mean anything", () => {
    expect(suits(at("Grace Baptist", "christian", 39.98), values(["a", "  "]))).toBe(0);
  });

  it("says nothing either way about a part he's never tuned", () => {
    expect(suits(at("Grace Baptist", "christian", 39.98), values())).toBe(0);
    expect(suits(at("Grace Baptist", "christian", 39.98), undefined)).toBe(0);
  });

  it("puts his own tradition first without hiding the rest", () => {
    const base = { lat: 39.98, lon: -75.15 };
    const places = [at("Grace Baptist", "christian", 39.9801), at("Debre Selam Ethiopian Orthodox", "christian", 39.985)];
    // Built from a real one, so this test can't drift from the shape the app uses.
    const mission = { ...starterMissions("2026-12-17")[0]!, section: "values", wants: "worship" as const };
    // Stretch 0 means "the nearest one", so distance alone decides when nothing else does.
    const world = { ...blankWorld, stretch: 0 as const };

    // Nearest wins when nothing is known about him.
    expect(findPlace(mission, places, [], world, base, [values()])?.name).toBe("Grace Baptist");
    // Once he's said it, his own comes first even though it's further away.
    expect(findPlace(mission, places, [], world, base, [values(["orthodox"])])?.name).toBe("Debre Selam Ethiopian Orthodox");
    // And the other is still reachable rather than erased.
    expect(findPlace(mission, [places[0]!], [], world, base, [values(["orthodox"])])?.name).toBe("Grace Baptist");
  });
});

describe("what each part of the map is for", () => {
  it("says it in the section itself, so nothing has to guess from the name", () => {
    const money = defaultSections.find((s) => s.id === "money")!;
    expect(money.intent).toMatch(/bring money in/i);
    // A bank is where money sits. It was the whole reason this part was useless.
    expect(money.shows).not.toContain("bank");
    expect(money.shows).toContain("work");
    for (const s of defaultSections) expect(s.intent.length).toBeGreaterThan(20);
  });

  it("gives the storyline more than the campus to work with", () => {
    const story = defaultSections.find((s) => s.id === "story")!;
    expect(story.shows.length).toBeGreaterThan(1);
  });
});
