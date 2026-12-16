import { describe, expect, it } from "vitest";
import { basicNotice, basicReply } from "../../shared/basic.ts";
import { away, comebacks, ember, firstStep, lights, signal, sortCapture, sunset, tide, until } from "../../shared/lights.ts";
import { addDays, buildDay } from "../../shared/logic.ts";
import { namesIn } from "../../shared/memory.ts";
import { keepPromises } from "../../shared/mind.ts";
import { buildPlan, debriefFacts } from "../../shared/plan.ts";
import { planSchema, type Goal, type Item, type Person } from "../../shared/schema.ts";

const today = "2026-12-16";
const day = (...items: Item[]) => buildDay(today, items, {});
const meal = (date: string, over = {}): Item => ({ kind: "food", id: date, date, time: "08:00", name: "Eggs", calories: 200, sugar: 1, protein: 18, ...over });

describe("the lights", () => {
  it("never punish a gap, and reward coming back", () => {
    const steady = day(meal(addDays(today, -1)), meal(addDays(today, -2)));
    const returned = day(meal(today), meal(addDays(today, -9)));
    expect(comebacks(returned.activeDays)).toBe(1);
    expect(ember(returned).level!).toBeGreaterThan(0);
    expect(ember(day()).word).toBe("Banked");
    expect(away(steady)).toBeNull();
    expect(away(day(meal(addDays(today, -5))))).toBe(5);
    expect(away(day())).toBeNull();
    for (const l of lights(day())) expect(`${l.meaning} ${l.parts.join(" ")} ${l.next}`).not.toMatch(/fail(?:ed)? you|lost|behind|should have|streak broke/i);
  });
  it("say when they don't know instead of guessing", () => {
    expect(tide(day()).level).toBeNull();
    expect(tide(day({ kind: "health", date: today, energy: 1 })).word).toBe("Low");
    expect(tide(day({ kind: "health", date: today, sleepHours: 8 })).level).toBe(1);
  });
  it("start every day on autopilot, and ignore demo data", () => {
    expect(signal(day()).word).toBe("Autopilot");
    expect(signal(day(meal(today, { demo: true }))).word).toBe("Autopilot");
    expect(signal(day(meal(today))).word).toBe("Waking up");
  });
});

describe("starting and time", () => {
  it("always has a first step, and says how long is left", () => {
    expect(firstStep({ title: "Upper body session", detail: "" })).toContain("shoes");
    expect(firstStep({ title: "Zzz", detail: "" })).toContain("thirty seconds");
    expect(until("14:00", "14:40")).toBe("in 40 min");
    expect(until("23:30", "01:00")).toBe("in 1 hr 30 min");
  });
  it("knows sunset to within a few minutes", () => {
    const when = new Date("2026-12-16T17:00:00Z");
    const utc = (sunset(39.95, -75.16, when)! + when.getTimezoneOffset()) % 1440;
    expect(Math.abs(utc - (21 * 60 + 37))).toBeLessThan(6);
  });
});

describe("fast capture", () => {
  it.each<[string, object]>([
    ["182.4 lb", { kind: "weight", lb: 182.4 }],
    ["weighed in at 181", { kind: "weight", lb: 181 }],
    ["ate a chicken burrito", { kind: "food", query: "chicken burrito" }],
    ["helped SQ pack today", { kind: "person" }],
    ["remember to email the recruiter", { kind: "task", title: "Email the recruiter", area: "work" }],
    ["call mom", { kind: "task", title: "Call mom", area: "people" }],
    ["had a weird dream", { kind: "thought" }],
    ["what if I built a game about time", { kind: "thought" }],
  ])("%s", (text, want) => expect(sortCapture(text, namesIn(text))).toMatchObject(want));
});

describe("the plan and debrief without a model", () => {
  const goal = (over: Partial<Goal>): Goal => ({ kind: "goal", id: "g", title: "Land a job offer", detail: "", area: "work", due: "2027-05-01", done: false, ...over });
  it("plans around real goals, at a size he can finish", () => {
    const plan = buildPlan(day(goal({})), addDays(today, 1));
    expect(planSchema.parse(plan)).toEqual(plan);
    expect(plan.quests.length).toBeLessThanOrEqual(8);
    expect(plan.quests.some((q) => q.title.includes("Land a job offer"))).toBe(true);
    expect(plan.demo).toBeUndefined();
    expect(plan.quests.every((q) => q.firstStep)).toBe(true);
    expect(buildPlan(day(), today, "18:00").quests.every((q) => q.time > "18:00")).toBe(true);
  });
  it("answers from the record, in his words", () => {
    const { response, adjustments } = debriefFacts(day(meal(today)), [{ question: "What went well today, and what got in the way?", answer: "I finally called my mom" }]);
    expect(response).toContain("I finally called my mom");
    expect(response).toContain("200 calories");
    expect(adjustments.length).toBeGreaterThan(0);
  });
});

describe("the brain with no model", () => {
  const ask = (text: string, d = day(), history: { role: "me" | "ai"; text: string }[] = [], who: string[] = []) => basicReply(text, d, history, who);
  it("passes the SQ test", () => {
    expect(ask("spent the day with SQ, helped him pack", day(), [], ["SQ"])).toBe("You only help someone pack when you'd show up for them. Who's SQ to you?");
    const sq: Person = { kind: "person", id: "sq", name: "SQ", time: [], goingOn: [], closeness: "deep" };
    expect(ask("he's my cousin", day(sq), [{ role: "ai", text: "Who's SQ to you?" }])).toMatch(/^Got it, your cousin\./);
    expect(ask("SQ called", day({ ...sq, intro: "cousin" }))).not.toMatch(/who/i);
  });
  it("asks one question, and doesn't repeat itself", () => {
    const history: { role: "me" | "ai"; text: string }[] = [];
    for (const said of ["I'm so stressed", "still stressed honestly", "stressed about school too", "ok"]) {
      const r = ask(said, day(), history);
      expect(r.split("?").length - 1, r).toBe(1);
      expect(history.some((h) => h.text === r), r).toBe(false);
      history.push({ role: "me", text: said }, { role: "ai", text: r });
    }
  });
  it("notices plain wants, and nothing in small talk", () => {
    expect(basicNotice("I really want to try boxing this year").noticed[0]).toMatchObject({ wish: true, place: "gym", section: "body", strong: true });
    expect(basicNotice("lol ok see you").noticed).toEqual([]);
    expect(basicNotice("spent the day with SQ, helped him pack").people[0]).toMatchObject({ name: "SQ", hours: 6, closeness: "deep" });
  });
});

describe("promises kept whatever the model says", () => {
  it("asks about the stranger, and never about someone it knows", () => {
    expect(keepPromises("That's real. How do you feel now? 😊", ["SQ"], [])).toBe("That's real. Who's SQ to you?");
    expect(keepPromises("Good day. So who is SQ?", ["SQ"], [])).toBe("Good day. So who is SQ?");
    expect(keepPromises("He trusts you. Who's SQ again?", [], ["SQ"])).toBe("He trusts you.");
  });
});
