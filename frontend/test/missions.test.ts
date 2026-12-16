import { describe, expect, it } from "vitest";
import { allKinds, kindOf } from "../../shared/kinds.ts";
import { buildDay } from "../../shared/logic.ts";
import { openState, practical, readQuest, withQuest, writeQuest } from "../../shared/missions.ts";
import type { Place } from "../../shared/places.ts";
import { ledgerSchema, placeTypes, type Goal, type Item } from "../../shared/schema.ts";

const today = "2026-12-16";
const moment = { now: new Date(2026, 11, 16, 14, 0), from: { lat: 39.9812, lon: -75.1554 } };
const place = (name: string, type: Place["type"], detail = "", n = 0): Place => ({ id: String(n), name, type, detail, lat: 39.98 + n / 1e4, lon: -75.15 });
const day = (...items: Item[]) => buildDay(today, items, {});

describe("what a place really is", () => {
  it.each<[string, Place["type"], string, string]>([
    ["Iglesia de Dios Pentecostal", "worship", "", "pentecostal"],
    ["Saint Bridget Roman Catholic Church", "worship", "christian", "catholic"],
    ["Falls of Schuylkill Baptist Church", "worship", "christian", "baptist"],
    ["Masjid Al-Hashar", "worship", "muslim", "mosque"],
    ["Debre Selam Ethiopian Orthodox Tewahedo Church", "worship", "christian", "orthodox"],
    ["Some Fellowship", "worship", "christian", "church"],
    ["Geasey Field Running Track", "park", "park", "track"],
    ["East River Park", "park", "park", "water"],
    ["Vaux Garden", "park", "garden", "garden"],
    ["Etting Square", "park", "park", "square"],
    ["32nd and York Basketball Court", "courts", "basketball", "basketball"],
    ["Abyssinia Ethiopian Restaurant", "food", "restaurant", "african"],
    ["Apollo's Pizza", "food", "restaurant", "pizza"],
    ["The Slave", "gallery", "artwork", "artwork"],
  ])("%s", (name, type, detail, id) => expect(kindOf(place(name, type, detail)).id).toBe(id));
  it("believes the record over the name", () => {
    expect(kindOf(place("New Hope", "worship", "christian"), "pentecostal").id).toBe("pentecostal");
    for (const t of placeTypes) expect(kindOf(place("X", t)).acts.length).toBeGreaterThan(0);
  });
});

describe("a quest for every place", () => {
  it("never repeats across 300 churches, courts and parks", () => {
    let d = day();
    const seen = new Set<string>(), activities = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const [type, name] = ([["worship", `Church ${i}`], ["courts", `Court ${i}`], ["park", `Square ${i}`]] as const)[i % 3]!;
      const q = writeQuest(place(name, type, type === "courts" ? "basketball" : "", i), d, moment);
      expect(seen.has(q.title.toLowerCase()), q.title).toBe(false);
      expect(activities.has(q.activity), q.activity).toBe(false);
      seen.add(q.title.toLowerCase());
      activities.add(q.activity);
      d = { ...d, ledger: withQuest(d.ledger, q) };
    }
    expect(ledgerSchema.parse(d.ledger).quests).toHaveLength(300);
  });
  it("gives a Pentecostal church and a Catholic church different things to do, and a track and a lake too", () => {
    const write = (p: Place) => writeQuest(p, day(), moment);
    expect(write(place("Deliverance Pentecostal", "worship")).why).not.toBe(write(place("St. Hugh Catholic Church", "worship", "", 1)).why);
    expect(write(place("Running Track", "park", "", 2)).activity).not.toBe(write(place("Lake Park", "park", "", 3)).activity);
  });
  it("is the same quest when he comes back to the same place", () => {
    const p = place("Etting Square", "park");
    const q = writeQuest(p, day(), moment);
    expect(writeQuest(p, { ...day(), ledger: withQuest(day().ledger, q) }, moment)).toEqual(q);
  });
  it("talks about his real goals and battery, and never about demo ones", () => {
    const goal: Goal = { kind: "goal", id: "g", title: "Bench 185", detail: "", area: "body", due: "2027-03-01", done: false };
    const gym = place("Iron Gym", "gym");
    expect(writeQuest(gym, day(goal), moment).why).toContain("Bench 185");
    expect(writeQuest(gym, day({ ...goal, demo: true }), moment).why).not.toContain("Bench 185");
    expect(writeQuest(gym, day({ kind: "health", date: today, energy: 1 }), moment).title).toBe("Just do the warm-up");
  });
  it("only has short, whole text", () => {
    for (const k of allKinds) for (const [title, activity, first] of k.acts) {
      expect(title.length, title).toBeLessThan(50);
      expect(activity, title).toMatch(/[.!?]$/);
      expect(first.length, first).toBeLessThan(70);
    }
    const acts = allKinds.flatMap((k) => k.acts.map((a) => a[1]));
    expect(new Set(acts).size).toBe(acts.length);
  });
});

describe("hours", () => {
  it.each<[string, boolean, string]>([
    ["24/7", true, "Open all day"],
    ["Mo-Fr 09:00-17:00", true, "Open until 5 PM"],
    ["Mo,Tu 10:00-16:00; Th 12:00-20:30", false, "Opens tomorrow at 12 PM"],
    ["We 18:00-21:00", false, "Opens at 6 PM"],
    ["Mo-Su 16:00-02:00; PH off", false, "Opens at 4 PM"],
    ["Mo-Fr 09:00-17:00; We off", false, "Opens tomorrow at 9 AM"],
  ])("%s", (hours, open, label) => expect(openState(hours, moment.now)).toEqual({ open, label }));
  it("says nothing when it can't be sure", () => {
    expect(openState("by appointment", moment.now)).toBeNull();
    expect(openState("sunrise-sunset", moment.now)).toBeNull();
    expect(practical(place("St. Hugh Catholic Church", "worship"), { minutes: 45, cost: "Free" }, moment).join(" ")).toContain("Usually");
  });
});

describe("the model's version", () => {
  const park = place("Etting Square", "park");
  const d = day();
  const draft = writeQuest(park, d, moment);
  const good = { idea: Number(draft.key.split(".")[1]), why: "You said the Gospel of John is next, and a bench is an easy place to open it.", twist: "Read one page out loud before you stand up." };
  const read = (x: unknown, ledger = d.ledger) => readQuest(typeof x === "string" ? x : JSON.stringify(x), park, draft, ledger, undefined, "gospel of john");
  it("keeps the idea it picked and adds what is his", () => {
    const q = read(good)!;
    expect(q).toMatchObject({ by: "ai", why: good.why, place: draft.place });
    expect(q.activity).toContain("Read one page out loud");
    expect(q.key).toBe(draft.key);
  });
  it("is thrown away when it invents, preaches, repeats or breaks", () => {
    expect(read({ ...good, twist: "Join the 7:30 prayer walk that meets here." })).toBeNull();
    expect(read({ ...good, why: "You need courage to face your journey, and this bench has it." })).toBeNull();
    expect(read({ ...good, why: "You could bring Marcus here before he leaves for school." })).toBeNull();
    expect(read({ ...good, idea: 99 })).toBeNull();
    expect(read("{")).toBeNull();
    expect(read(good, withQuest(d.ledger, { ...draft, place: "other", why: good.why }))).toBeNull();
  });
});

describe("what he told it", () => {
  it("comes back at the place it belongs", () => {
    const base = day();
    const fact = { id: "f", kind: "habit" as const, subject: "user", predicate: "keeps", object: "putting off job applications", confidence: 0.9, source: "x", date: today, lastSeen: today, timesReferenced: 1 };
    const q = writeQuest(place("Indy Hall", "work"), { ...base, memory: { ...base.memory, facts: [fact] } }, moment);
    expect(q.why).toContain("You told me you keep putting off job applications.");
  });
});
