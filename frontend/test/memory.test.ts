import { describe, expect, it } from "vitest";
import { nextMove } from "../../shared/basic.ts";
import { demoItems } from "../../shared/demo.ts";
import { addDays, blankMemory, buildDay } from "../../shared/logic.ts";
import {
  recall,
  applyEdits, asksWho, closenessOf, forgetPerson, introOf, memoryBlock, mergeFacts, namesIn, plainFacts, readExtraction, retrieve, strangers, withAsked, type MemoryFact,
} from "../../shared/memory.ts";
import { unparroted } from "../../shared/mind.ts";
import { memorySchema, type Person } from "../../shared/schema.ts";

const today = "2026-12-16";
let n = 0;
const id = () => `f${n++}`;
const fact = (over: Partial<MemoryFact>): MemoryFact => ({
  id: id(), kind: "person", subject: "SQ", predicate: "is", object: "cousin", confidence: 0.95, source: "", date: today, lastSeen: today, timesReferenced: 1, ...over,
});
const SAID = "spent the day with SQ, helped him pack";

describe("the SQ test", () => {
  it("sees a stranger the moment he is named, and asks once", () => {
    expect(strangers(SAID, [], blankMemory)).toEqual(["SQ"]);
    expect(strangers(SAID, [], withAsked(blankMemory, ["SQ"]))).toEqual([]);
  });
  it("judges closeness from what they did, not the hours", () => {
    const { people, facts } = plainFacts(SAID, undefined, [], today, id);
    expect(people[0]).toMatchObject({ name: "SQ", closeness: "deep" });
    expect(facts).toMatchObject([{ subject: "SQ", predicate: "did with user", object: "helped him pack" }]);
    expect(closenessOf("ran into Sam")).toBe("light");
  });
  it("separates who he is from what's going on with him", () => {
    const first = plainFacts(SAID, undefined, [], today, id).people;
    const { people } = plainFacts("he's my cousin, he's moving to Atlanta friday", "Who's SQ to you?", first, today, id);
    expect(people[0]).toMatchObject({ intro: "cousin", goingOn: [{ text: "Moving to Atlanta friday" }] });
  });
  it("understands the answer, keeps it, and never asks again", () => {
    const first = plainFacts(SAID, undefined, [], today, id).people;
    const { people, facts } = plainFacts("he's my cousin from Atlanta", "That's real trust. Who's SQ to you?", first, today, id);
    expect(people[0]).toMatchObject({ name: "SQ", intro: "cousin from Atlanta", closeness: "deep" });
    const memory = { ...blankMemory, facts: mergeFacts([], facts, today) };
    expect(strangers("SQ called me", people, memory)).toEqual([]);
    expect(strangers("SQ called me", [], memory)).toEqual([]);
    expect(retrieve(memory, "SQ just called", addDays(today, 90))[0]!.object).toBe("cousin from Atlanta");
  });
});

describe("finding people", () => {
  it.each<[string, string[]]>([
    ["hung out with Maya and Abel", ["Maya", "Abel"]],
    ["my cousin Abel called", ["Abel"]],
    ["chilled with sq", ["SQ"]],
    ["Maya's going through a lot", ["Maya"]],
    ["With God all things are possible, and I got a CS degree from Temple", []],
    ["I went to Target with my friends on Friday", []],
    ["Today was good. Tomorrow is better", []],
    ["I love Ethiopian food", []],
    ["studied with my mom", []],
    ["Dinner was great and Practice was long", []],
    ["SQ was tired", ["SQ"]],
    ["Me and Jordan talked", ["Jordan"]],
    ["I'm thankful for my Pastor and the Bible study", []],
  ])("%s", (text, names) => expect(namesIn(text)).toEqual(names));
  it("reads introductions however they are said", () => {
    expect(introOf("SQ is my roommate", "SQ")).toBe("roommate");
    expect(introOf("saw my best friend Maya", "Maya")).toBe("best friend");
    expect(introOf("just a friend from church", "SQ", true)).toBe("friend from church");
    expect(introOf("SQ is tired", "SQ")).toBeNull();
    expect(asksWho("Who's SQ?", "SQ")).toBe(true);
    expect(asksWho("How is SQ doing?", "SQ")).toBe(false);
  });
});

describe("facts over time", () => {
  it("keeps every thing they did together", () => {
    const did = (object: string) => fact({ kind: "relationship", predicate: "did with user", object });
    expect(mergeFacts([did("helped him pack")], [did("played basketball")], today)).toHaveLength(2);
    // The same thing said again is one memory, in its fuller wording.
    expect(mergeFacts([did("helped him pack")], [did("helped him pack boxes")], today).map((f) => f.object)).toEqual(["helped him pack boxes"]);
  });
  it("lets the newest word win, and remembers what it was", () => {
    const [f] = mergeFacts([fact({ predicate: "lives in", object: "Philadelphia" })], [fact({ predicate: "lives in", object: "Atlanta", confidence: 0.9 })], addDays(today, 3));
    expect(f).toMatchObject({ object: "Atlanta", was: ["Philadelphia"] });
  });
  it("never lets a guess replace what he said plainly", () => {
    expect(mergeFacts([fact({})], [fact({ object: "coworker maybe", confidence: 0.4 })], today)[0]!.object).toBe("cousin");
  });
  it("finds two-letter names and ignores the rest", () => {
    const facts = [fact({}), ...Array.from({ length: 40 }, (_, i) => fact({ subject: "user", predicate: "likes", object: `thing number ${i}`, confidence: 0.5, lastSeen: "2026-06-01" }))];
    expect(retrieve({ ...blankMemory, facts }, "SQ is leaving", today)[0]!.subject).toBe("SQ");
    expect(retrieve({ ...blankMemory, facts }, "nothing related", today).length).toBeLessThan(5);
  });
});

describe("notes it rewrites itself", () => {
  const said = "honestly I hate when people sugarcoat stuff, and I'm job hunting now";
  it("adds what he said and refuses what he didn't", () => {
    const m = applyEdits(blankMemory, [
      { block: "style", action: "add", text: "Hates when people sugarcoat things" },
      { block: "about", action: "add", text: "Grew up rich in Paris and plays polo" },
    ], said);
    expect(m.core.style).toBe("Hates when people sugarcoat things.");
    expect(m.core.about).toBe("");
    expect(memoryBlock(m, [], today)).toContain("sugarcoat");
  });
  it("replaces a line when things change, and stays short", () => {
    let m = applyEdits(blankMemory, [{ block: "now", action: "add", text: "Job hunting now" }], said);
    m = applyEdits(m, [{ block: "now", action: "replace", old: "Job hunting now", text: "Got the job at a bank" }], "I got the job at the bank!! no more job hunting");
    expect(m.core.now).toBe("Got the job at a bank.");
    for (let i = 0; i < 30; i++) m = applyEdits(m, [{ block: "now", action: "add", text: `Started project ${"abcdefghijklmnopqrstuvwxyzabcd"[i]}${i}x` }], `Started project ${"abcdefghijklmnopqrstuvwxyzabcd"[i]}${i}x`);
    expect(m.core.now.length).toBeLessThanOrEqual(600);
    expect(memorySchema.parse(m)).toEqual(m);
  });
});

describe("reading the model's facts", () => {
  it("drops invented people, invented details and broken output", () => {
    const raw = JSON.stringify({ facts: [
      { kind: "person", subject: "SQ", predicate: "is", object: "cousin", confidence: 0.95, source: "SQ is my cousin" },
      { kind: "person", subject: "Bob", predicate: "is", object: "cousin", confidence: 0.9, source: "" },
      { kind: "event", subject: "user", predicate: "won", object: "an Olympic medal", confidence: 0.9, source: "" },
    ], edits: [] });
    expect(readExtraction(raw, "SQ is my cousin", today, id).facts.map((f) => f.object)).toEqual(["cousin"]);
    expect(readExtraction("{nope", "x", today, id)).toEqual({ facts: [], edits: [] });
  });
  it("forgets a person completely when told to", () => {
    const person: Person = { kind: "person", id: "sq", name: "SQ", time: [], goingOn: [] };
    const m = forgetPerson({ ...withAsked(blankMemory, ["SQ"]), facts: [fact({}), fact({ subject: "user", predicate: "misses", object: "SQ a lot" })], core: { ...blankMemory.core, people: "SQ is his cousin. Maya is a friend." } }, person.name);
    expect(m).toMatchObject({ facts: [], asked: [], core: { people: "Maya is a friend." } });
  });
});

describe("asked what it remembers", () => {
  const people = [{ kind: "person" as const, id: "sq", name: "SQ", time: [], goingOn: [{ date: "2026-12-16", text: "Moving to Atlanta on Friday" }], closeness: "deep" as const, intro: "cousin" }];
  const fact = (subject: string, predicate: string, object: string) => ({ id: object, kind: "event" as const, subject, predicate, object, confidence: 0.9, source: "", date: "2026-12-16", lastSeen: "2026-12-16", timesReferenced: 1 });
  const memory = { ...blankMemory, facts: [fact("SQ", "did with user", "helped SQ pack"), fact("user", "wants", "a job by May")] };
  it("says back what it was told, and nothing else", () => {
    for (const q of ["what do you know about SQ?", "who's SQ again?", "Who is SQ", "do you remember SQ?", "what do you remember about sq"])
      expect(recall(q, memory, people)).toBe("SQ is your cousin. Last I heard: moving to Atlanta on Friday. You helped SQ pack. What else should I know?");
    expect(recall("what do you know about me?", memory, people)).toBe("You want a job by May. Your people: SQ. What did I get wrong?");
    expect(recall("what's my cousin's name?", memory, people)).toBe("SQ.");
  });
  it("admits a gap, and stays out of everything else", () => {
    expect(recall("what's my sister's name?", memory, people)).toBe("You haven't told me your sister's name. What is it?");
    for (const q of ["who is Marcus Aurelius?", "what do you know about black holes?", "I don't know what to do about SQ", "remember to call mom"]) expect(recall(q, memory, people)).toBeNull();
  });
});

describe("parrot openers", () => {
  it("are swapped for an observation, or dropped", () => {
    expect(unparroted("You said you helped SQ pack. Who's SQ to you?", "helped SQ pack", "You only help someone pack when you'd show up for them.")).toBe("You only help someone pack when you'd show up for them. Who's SQ to you?");
    expect(unparroted("Rest can feel heavy. What now?", "x", "Rest is a rep too.")).toBe("Rest is a rep too. What now?");
    expect(unparroted("That sounds hard. What now?", "x", "")).toBe("What now?");
    expect(unparroted("That sounds hard.", "x", "")).toBe("That sounds hard.");
    expect(unparroted("Mid is honest. Was it the message?", "church was mid", "Nope.")).toBe("Mid is honest. Was it the message?");
  });
});

describe("what should I do", () => {
  const day = buildDay("2026-12-16", demoItems("2026-12-16"), {});
  it("is answered from the real plan", () => {
    const next = day.plan!.quests.find((q) => !q.done)!;
    for (const q of ["what should I do?", "ok what now", "what's next"]) expect(nextMove(q, day)).toContain(next.title.replace(/\.$/, ""));
    expect(nextMove("what should I do tomorrow then", day)).toMatch(/^Tomorrow, one thing first/);
  });
  it("stays out of real questions, and says nothing it doesn't know", () => {
    expect(nextMove("what should I do about my dad", day)).toBeNull();
    expect(nextMove("what should I do", buildDay("2026-12-16", [], {}))).toMatch(/^Nothing's planned yet/);
  });
});
