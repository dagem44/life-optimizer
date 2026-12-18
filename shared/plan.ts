// Plans a day and answers a debrief from what is really on record, with no model needed.
// When a model is connected it writes the debrief's words; the plan's shape stays here.
import { daysBetween, totals } from "./logic.ts";
import { firstStep } from "./lights.ts";
import type { Answer, Area, DayState, Plan, Quest } from "./schema.ts";
import { orbit } from "./world.ts";

const at = (time: string, area: Area, title: string, detail: string, minutes: number, first?: string): Quest => {
  const q = { id: `q${time.replace(":", "")}`, time, area, title: title.slice(0, 200), detail: detail.slice(0, 1000), done: false, minutes };
  return { ...q, firstStep: (first ?? firstStep(q)).slice(0, 200) };
};
const rotate = <T>(list: T[], date: string, shift = 0) => list[(Math.abs(daysBetween("2026-01-01", date)) + shift) % list.length]!;

const moves: [string, string][] = [
  ["Upper body: push and pull", "Three sets each of a push and a pull. Stop two reps before failure."],
  ["Walk 20 minutes outside", "No destination. Daylight counts double."],
  ["Lower body: squat and hinge", "Three sets of a squat and three of a hinge. Slow on the way down."],
  ["Stretch what's tight for 10 minutes", "Hips, shoulders, hamstrings. Breathe out longer than you breathe in."],
  ["Short and hard: 12 minutes", "One minute on, one minute off. Any movement that gets you breathing."],
];
const minds: [string, string][] = [
  ["Read ten pages", "Any book. Stop at ten even if it's good, so you want to come back."],
  ["Watch one lecture, write 3 ideas", "Pick by curiosity. One is enough."],
  ["Write one page by hand", "Nobody reads it. Start with what's loudest."],
];

/** At most eight things. Goals first, then what keeps him standing. */
export function buildPlan(day: DayState, date: string, now?: string): Plan {
  const p = day.profile;
  const goals = day.goals.filter((g) => !g.done).sort((a, b) => a.due.localeCompare(b.due));
  const [main, second] = [goals[0], goals.find((g, i) => i > 0 && g.area !== goals[0]?.area)];
  const faith = p?.values.some((v) => /faith|god|christ/i.test(v)) || goals.some((g) => g.area === "faith") || day.insights.some((i) => i.section === "values" && /god|church|faith|christ/i.test(i.statement));
  const person = [...day.people].sort((a, b) => orbit(b, date) - orbit(a, date) || a.name.localeCompare(b.name)).find((x) => x.closeness !== "light") ?? day.people[0];
  const mission = day.missions.find((m) => m.state === "open" && m.plannedFor === date);
  const missed = date > day.date ? day.plan?.quests.find((q) => !q.done && goals.some((g) => q.title.includes(g.title.slice(0, 30)))) : undefined;
  const goalTitle = (g: (typeof goals)[number], min: number) => `${min} minutes on: ${g.title}`;
  const [move, mind] = [rotate(moves, date), rotate(minds, date, 1)];
  const all: (Quest | null)[] = [
    at("07:30", "body", p?.proteinTarget ? "Water, light, breakfast" : "Water, light, and up", `A full glass, and two minutes by a window before your phone.${p?.proteinTarget ? ` Then about ${Math.round(p.proteinTarget / 4)} g of protein.` : ""}`, 15, "Put both feet on the floor."),
    at("08:00", faith ? "faith" : "mind", faith ? "Read today's card, then pray" : "Read today's card", "It's in Reading. Write one sentence back if something lands.", 10),
    main ? at("10:00", main.area, goalTitle(main, missed ? 10 : 25), missed ? "It slipped last time, so it's smaller now. Ten minutes and you're done." : main.detail || "Choose the smallest piece you could finish. Phone in another room.", missed ? 10 : 25) : at("10:00", "work", "25 minutes on the thing you keep avoiding", "You know which one. Phone in another room.", 25),
    mission ? at("13:00", "mind", mission.title, mission.place ? `At ${mission.place.name}. It's on your map.` : mission.reason, mission.minutes ?? 45, mission.firstStep)
      : second ? at("14:30", second.area, goalTitle(second, 20), second.detail || "One small finished piece beats a big started one.", 20) : at("14:30", "mind", mind[0], mind[1], 20),
    at("17:30", "body", move[0], move[1], 25),
    at("19:30", "people", person ? `Reach out to ${person.name}` : "Reach out to one person", person?.goingOn.at(-1) ? `Ask about this: ${person.goingOn.at(-1)!.text}` : "One honest line counts. You don't need a reason.", 5),
    at("21:30", "mind", "Debrief with me", "Four minutes. Tomorrow gets built from it.", 4),
    at("23:00", "body", "Lights out", "Plug your phone in across the room.", 5),
  ];
  // Planned in the middle of the day, only what's still ahead counts. Nothing starts out late.
  const ahead = all.filter((q): q is Quest => q !== null && (!now || q.time > now));
  // Except at the end of one. Opening this at eleven at night used to hand back an empty
  // day, or a single line telling him to go to bed: the worst possible first impression
  // from something that promises to plan his day. What's left of a night is still a
  // night, so the short things get re-timed to now and the rest waits for tomorrow.
  const quests = !now || ahead.length >= 3 ? ahead : tonight(all, now);
  const usesDemo = goals.slice(0, 2).some((g) => g.demo);
  return {
    kind: "plan", date, status: "ready", quests,
    focus: main ? `If only one thing happens, make it this: ${main.title}.` : "If only one thing happens, make it the thing you keep avoiding.",
    ...(usesDemo ? { demo: true } : {}),
  };
}

export interface DebriefReply { response: string; adjustments: string[] }

/** What a debrief can honestly say from the numbers and his answers. */
export function debriefFacts(day: DayState, answers: Answer[]): DebriefReply {
  const real = day.foods.filter((f) => !f.demo);
  const eaten = totals(real);
  const quests = day.plan?.quests ?? [];
  const done = quests.filter((q) => q.done);
  const missed = quests.find((q) => !q.done && q.area !== "people");
  const p = day.profile;
  const over = p?.sugarTarget ? eaten.sugar - p.sugarTarget : 0;
  const said = answers.filter((a) => a.answer !== "(skipped)");
  const well = said.find((a) => /went well|got in the way/i.test(a.question))?.answer;
  const lines = [
    quests.length ? (done.length ? `You finished ${done.length} of ${quests.length}, and “${done[0]!.title}” was one of them.` : "Nothing got ticked today, and you still showed up to look at it. That's the part most people skip.") : "There was no plan today, so there's nothing to grade.",
    real.length ? `You logged ${eaten.calories.toLocaleString("en-US")} calories, ${eaten.sugar} g of sugar and ${eaten.protein} g of protein.` : "No food logged, so I won't guess how you ate.",
    over > 0 ? `Sugar went ${Math.round(over)} g past your limit.` : p?.sugarTarget && real.length ? "Sugar stayed inside your limit." : "",
    well ? `You told me: “${well.slice(0, 160).replace(/[.!?]+$/, "")}.” I'm keeping that.` : "",
    "Tomorrow starts clean.",
  ];
  return {
    response: lines.filter(Boolean).join(" "),
    adjustments: [
      missed ? `“${missed.title}” comes back smaller` : quests.length ? "Same shape tomorrow, since it worked" : "Tomorrow has a short plan, at most eight things",
      over > 0 ? "Protein first in the morning, no sweet drink before lunch" : "",
      said.some((a) => /tomorrow/i.test(a.question) && a.answer.length > 3) ? `Planned around: ${said.find((a) => /tomorrow/i.test(a.question))!.answer.slice(0, 140)}` : "",
    ].filter(Boolean),
  };
}

export function debriefPrompt(day: DayState, answers: Answer[], memory: string): string {
  const base = debriefFacts(day, answers);
  return `You are the light, the AI in this person's life app, closing the day with them. Talk straight to them like a coach who watched the whole day and is on their side. 70 to 120 words, plain and warm, no lists, no emoji.
What is on record: ${base.response}
Goals: ${day.goals.filter((g) => !g.done && !g.demo).slice(0, 4).map((g) => g.title).join("; ") || "none set"}.
${memory}
Their answers tonight:
${answers.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join("\n")}
Name one thing that went right, using their own words. Name the one thing that would have changed the day most, without shame. Use only numbers written above. Never say a streak was broken. End with one sentence about tomorrow.`;
}

/** How long until the day rolls over, in minutes. The day ends at 4am, not midnight. */
const leftTonight = (now: string) => {
  const [h = 0, m = 0] = now.split(":").map(Number);
  return (28 - h) * 60 - m;
};

/**
 * What's worth doing with the end of an evening. Short things only: nobody is starting
 * twenty-five minutes of hard work at midnight, and offering it is how an app teaches
 * someone to ignore it.
 */
function tonight(all: (Quest | null)[], now: string): Quest[] {
  const left = leftTonight(now);
  // Short, and something that belongs to an evening. "Water, light, and up" is a fine
  // quest at half seven and an absurd one at half eleven, and an app that suggests it
  // teaches him it isn't paying attention.
  const short = all.filter((q): q is Quest => q !== null && (q.minutes ?? 30) <= 20 && q.time >= "14:00");
  const [h = 0, m = 0] = now.split(":").map(Number);
  let at = h * 60 + m + 10;
  const out: Quest[] = [];
  for (const q of short) {
    if (out.length >= 3 || (q.minutes ?? 10) + 10 > left) break;
    const when = at % 1440;
    out.push({ ...q, time: `${String(Math.floor(when / 60)).padStart(2, "0")}:${String(when % 60).padStart(2, "0")}` });
    at += (q.minutes ?? 10) + 15;
  }
  return out;
}
