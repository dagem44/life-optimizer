import { describe, expect, it } from "vitest";
import { addDays, blankWorld } from "../../shared/logic.ts";
import { toPlace, type Place } from "../../shared/places.ts";
import { itemSchema, type Insight, type Mission } from "../../shared/schema.ts";
import {
  allSections, defaultSections, findPlace, growMission, learn, matters, onMap, orbit, progress, realQuote,
  sameTopic, stage, starterMissions, strength, tonightTopic, type Noticed,
} from "../../shared/world.ts";

const today = "2026-12-16";
const base = { lat: 39.9812, lon: -75.1554 };
const said = ["honestly I think most churches are too comfortable. I keep wondering how other people worship"];
const noticed: Noticed = {
  topic: "Other churches", statement: "You wonder how other people worship.", quote: "I keep wondering how other people worship",
  section: "values", identity: false, strong: false, wish: false, title: "Visit a church unlike yours", reason: "To see it for yourself.", place: "worship",
};
const mission = (over: Partial<Mission> = {}): Mission => ({
  kind: "mission", id: "m1", title: "Go", reason: "", section: "mind", state: "open", pinned: false, created: today, touched: today,
  place: { name: "Library", ...base }, ...over,
});

describe("noticing", () => {
  it("keeps only words he really said, in his own spelling", () => {
    expect(realQuote("i keep wondering how OTHER people worship!", said)).toBe("I keep wondering how other people worship");
    expect(realQuote("I want to become a monk in Greece", said)).toBeNull();
    expect(learn([], { ...noticed, quote: "I hate my job so much" }, said, today, defaultSections)).toBeNull();
  });

  it("treats different wording as one topic", () => {
    expect(sameTopic("Other churches", "my church")).toBe(true);
    expect(sameTopic("church", "motorcycles")).toBe(false);
    const first = learn([], noticed, said, today, defaultSections)!;
    const second = learn([first], { ...noticed, topic: "church" }, said, addDays(today, 1), defaultSections)!;
    expect(second.id).toBe(first.id);
    expect(second.evidence).toHaveLength(2);
    expect(learn([second], noticed, said, addDays(today, 1), defaultSections)).toBeNull();
  });

  it("waits for repetition, or for something that is part of him", () => {
    let i = learn([], noticed, said, today, defaultSections)!;
    expect(strength(i)).toBe(1);
    expect(growMission(i, noticed, [], today)).toBeNull();
    i = learn([i], noticed, said, addDays(today, 1), defaultSections)!;
    i = learn([i], noticed, said, addDays(today, 2), defaultSections)!;
    expect(matters(i)).toBe(true);
    const core = learn([], { ...noticed, identity: true }, said, today, defaultSections)!;
    const grown = growMission(core, noticed, [], today)!;
    expect(grown).toMatchObject({ quote: "I keep wondering how other people worship", wants: "worship", section: "values" });
    expect(itemSchema.parse(grown)).toEqual(grown);
  });

  it("does not repeat itself, flood the map, or argue with a no", () => {
    const core = learn([], { ...noticed, identity: true }, said, today, defaultSections)!;
    const grown = growMission(core, noticed, [], today)!;
    expect(growMission(core, noticed, [grown], today)).toBeNull();
    expect(growMission(core, noticed, [{ ...grown, state: "never" }], today)).toBeNull();
    expect(growMission({ ...core, verdict: "wrong" }, noticed, [], today)).toBeNull();
    const three = [1, 2, 3].map((n) => mission({ id: `x${n}`, insightId: `other${n}` }));
    expect(growMission(core, noticed, three, today)).toBeNull();
  });
});

describe("life on the map", () => {
  it("fades at 30 days and moves to the drawer at 60", () => {
    const m = mission();
    expect(stage(m, addDays(today, 29))).toBe("on");
    expect(stage(m, addDays(today, 30))).toBe("fading");
    expect(stage(m, addDays(today, 60))).toBe("drawer");
    expect(stage({ ...m, pinned: true }, addDays(today, 90))).toBe("on");
    expect(stage({ ...m, plannedFor: addDays(today, 70) }, addDays(today, 65))).toBe("on");
    expect(stage({ ...m, plannedFor: addDays(today, 10) }, addDays(today, 39))).toBe("on");
  });

  it("drops events once they are over, even pinned ones", () => {
    const m = mission({ pinned: true, endsAt: "2026-12-16T17:00:00-05:00" });
    expect(stage(m, today, new Date("2026-12-16T23:00:00Z"))).toBe("ended");
  });

  it("shows 12 at most, and pinned ones first", () => {
    const many = Array.from({ length: 15 }, (_, i) => mission({ id: `m${i}`, touched: addDays(today, -i), pinned: i === 14 }));
    const { shown, crowdedOut } = onMap(many, today, base);
    expect(shown).toHaveLength(12);
    expect(shown[0]!.m.id).toBe("m14");
    expect(crowdedOut).toHaveLength(3);
  });

  it("only ever uses real places of the right kind, and waits when there are none", () => {
    const places: Place[] = [
      { id: "1", name: "Far Church", type: "worship", lat: 41, lon: -75, detail: "christian" },
      { id: "2", name: "Near Church", type: "worship", lat: 39.985, lon: -75.15, detail: "christian" },
      { id: "3", name: "Gym", type: "gym", lat: 39.981, lon: -75.155, detail: "" },
    ];
    const m = mission({ place: undefined, wants: "worship" });
    expect(findPlace(m, places, [], blankWorld, base)?.name).toBe("Near Church");
    expect(findPlace(m, places, [mission({ id: "o", place: { name: "Near Church", ...base } })], blankWorld, base)).toBeNull();
    // Someone who named their church is never sent to whichever one is closest.
    expect(findPlace({ ...m, look: "Ethiopian Orthodox church" }, places, [], blankWorld, base)).toBeNull();
    expect(stage(m, today)).toBe("waiting");
  });

  it("reads the map's own labels", () => {
    expect(toPlace(1, { name: "Mother Bethel", class: "place_of_worship", subclass: "christian" }, 1, 2)?.type).toBe("worship");
    expect(toPlace(1, { class: "cafe", subclass: "cafe" }, 1, 2)).toBeNull();
    expect(toPlace(1, { name: "Lot 4", class: "parking", subclass: "parking" }, 1, 2)).toBeNull();
  });

  it("never claims a starter came from his words, and gives faith and people no points", () => {
    for (const m of starterMissions(today)) expect(m.quote).toBeUndefined();
    expect(progress([mission({ state: "done", section: "values" })]).xp).toBe(0);
    expect(progress([mission({ state: "done", section: "body" })]).xp).toBe(60);
  });
});

describe("sections", () => {
  it("applies his changes and keeps the ones he added", () => {
    const money = { ...defaultSections[1]!, hidden: true };
    const mine = { ...defaultSections[0]!, id: "skate", name: "Skate", order: 9 };
    const all = allSections([money, mine]);
    expect(all).toHaveLength(defaultSections.length + 1);
    expect(all.find((s) => s.id === "money")!.hidden).toBe(true);
    expect(all.at(-1)!.id).toBe("skate");
  });
});

describe("tonight's topic", () => {
  const belief = (over: Partial<Insight>): Insight => ({
    kind: "insight", id: "faith", topic: "Faith", statement: "", section: "values", identity: true, wish: false,
    evidence: [{ date: today, quote: "I want it to be real.", strong: true }], ...over,
  });
  it("asks about what matters most, and rests a topic for a week", () => {
    const small = belief({ id: "coffee", topic: "Coffee", identity: false, wish: true });
    expect(tonightTopic([small, belief({})], today).insightId).toBe("faith");
    expect(tonightTopic([small, belief({ lastTalked: addDays(today, -2) })], today).insightId).toBe("coffee");
    expect(tonightTopic([belief({ verdict: "wrong" })], today).insightId).toBeUndefined();
  });
  it("still has something to ask on the first night", () => {
    expect(tonightTopic([], today).opener).toMatch(/\?$/);
  });
});

describe("people", () => {
  it("drift out when there is no recent time together", () => {
    const p = { kind: "person" as const, id: "a", name: "A", goingOn: [], time: [{ date: today, hours: 8 }] };
    expect(orbit(p, today)).toBeLessThan(orbit(p, addDays(today, 14)));
    expect(orbit(p, addDays(today, 40))).toBe(1);
  });
});
