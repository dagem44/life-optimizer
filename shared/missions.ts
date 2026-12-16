// One quest for each place, written for this person at this moment, and never the same twice.
// The rules below always have an answer. When a model is connected it writes a better one, and
// this file checks that answer before it is used.
import { kindOf, type Kind, type Tag } from "./kinds.ts";
import { totals } from "./logic.ts";
import { factLine, overlap, toYou } from "./memory.ts";
import { metres, type Place } from "./places.ts";
import type { DayState, Ledger, PlaceQuest } from "./schema.ts";
import { matters, topicWords } from "./world.ts";

export interface Moment { now: Date; from: { lat: number; lon: number } }

// ---------- Is it open? ----------

const dayNames = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const clock = (min: number) => {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

/** Reads the common shapes of OpenStreetMap hours. Null when it can't be sure, which is never shown as "closed". */
export function openState(hours: string | undefined, now: Date): { open: boolean; label: string } | null {
  if (!hours) return null;
  if (/^24\/7$/.test(hours.trim())) return { open: true, label: "Open all day" };
  const week: [number, number][][] = Array.from({ length: 7 }, () => []);
  for (const rule of hours.split(";").map((r) => r.trim()).filter(Boolean)) {
    if (/^(PH|SH)\b/.test(rule)) continue;
    const m = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)+)?\s*(off|closed|(?:\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*,?\s*)+)$/i.exec(rule);
    if (!m) return null;
    const days = new Set<number>();
    if (!m[1]) for (let d = 0; d < 7; d++) days.add(d);
    for (const part of m[1]?.split(",").map((p) => p.trim()).filter(Boolean) ?? []) {
      const [a, b] = part.split("-").map((d) => dayNames.indexOf(d.trim()));
      for (let d = a!; ; d = (d + 1) % 7) { days.add(d); if (d === (b ?? a)) break; }
    }
    const spans = /off|closed/i.test(m[2]!) ? [] : [...m[2]!.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].map((t): [number, number] => {
      const start = Number(t[1]) * 60 + Number(t[2]), end = Number(t[3]) * 60 + Number(t[4]);
      return [start, end <= start ? end + 1440 : end];
    });
    for (const d of days) week[d] = spans;
  }
  const today = now.getDay(), at = now.getHours() * 60 + now.getMinutes();
  const here = week[today]!.find(([a, b]) => at >= a && at < b) ?? week[(today + 6) % 7]!.map(([a, b]): [number, number] => [a - 1440, b - 1440]).find(([a, b]) => at >= a && at < b);
  if (here) return { open: true, label: `Open until ${clock(here[1])}` };
  const later = week[today]!.filter(([a]) => a > at).sort((a, b) => a[0] - b[0])[0];
  if (later) return { open: false, label: `Opens at ${clock(later[0])}` };
  for (let i = 1; i <= 7; i++) {
    const next = [...week[(today + i) % 7]!].sort((a, b) => a[0] - b[0])[0];
    if (next) return { open: false, label: `Opens ${i === 1 ? "tomorrow" : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][(today + i) % 7]} at ${clock(next[0])}` };
  }
  return { open: false, label: "Closed" };
}

// ---------- The person, right now ----------

export function walkMinutes(m: number) { return Math.max(1, Math.round((m * 1.25) / 80)); }

const tagsOf = (day: DayState, now: Date): Map<Tag, number> => {
  const want = new Map<Tag, number>();
  const add = (t: Tag, n: number) => want.set(t, (want.get(t) ?? 0) + n);
  const areaTags = { body: "body", mind: "learn", faith: "faith", work: "money", people: "social" } as const;
  for (const g of day.goals.filter((g) => !g.done && !g.demo).slice(0, 5)) add(areaTags[g.area], 1);
  const text = [...day.insights.filter(matters).map((i) => `${i.topic} ${i.statement}`), day.profile?.values.join(" ") ?? "", day.memory.core.about, day.memory.core.now].join(" ").toLowerCase();
  if (/faith|god|church|christ|pray/.test(text)) add("faith", 1);
  if (/lonel|friend|people|family|communit/.test(text)) add("social", 1.5);
  if (/job|money|career|work|interview/.test(text)) add("money", 1);
  if (/anxi|stress|overwhelm|tired|burn/.test(text)) add("calm", 1.5);
  const today = day.health.at(-1);
  const low = today?.date === day.date && (today.energy === 1 || (today.energy === undefined && (today.sleepHours ?? 8) < 6));
  if (low) { add("low", 3); add("calm", 1.5); add("brave", -2); add("body", -1); }
  else if (today?.date === day.date && today.energy === 3) { add("brave", 2); add("body", 1); }
  const hour = now.getHours();
  if (hour >= 21 || hour < 6) add("low", 1);
  if (day.world.stretch === 2) add("brave", 2);
  if (day.world.stretch === 0) { add("brave", -2); add("low", 1); }
  return want;
};

const lower = (t: string) => t[0]!.toLowerCase() + t.slice(1);
/** The one reason this place fits him. Only says what is actually on record. */
function personalReason(kind: Kind, place: Place, day: DayState, act: Tag[]): { text: string; own: string | null } {
  const mine = (text: string) => ({ text, own: text });
  const plain = (text: string) => ({ text, own: null });
  const terms = new Set(topicWords(`${kind.label} ${kind.id} ${place.name} ${kind.area === "faith" ? "church faith worship god pray prayed prayer bible" : ""} ${kind.area === "body" ? "body gym train strong lift lifting run running weight" : ""} ${kind.area === "work" ? "money job jobs career applications applying interview" : ""}`));
  const belief = day.insights.filter((i) => i.verdict !== "wrong").find((i) => topicWords(`${i.topic} ${i.statement}`).some((w) => terms.has(w)));
  if (belief) return mine(`You said “${belief.evidence.at(-1)!.quote.slice(0, 110).replace(/[.!?]+$/, "")}.”`);
  // His own words come before anything general. A person's news only fits something done with people.
  const told = [...day.memory.facts].reverse().find((f) => f.subject === "user" && f.confidence >= 0.6 && !/^unknown/.test(f.object) && topicWords(`${f.predicate} ${f.object}`).some((w) => terms.has(w)));
  if (told) return mine(`You told me ${toYou(factLine({ ...told, was: undefined })).replace(/^You/, "you").slice(0, 140)}.`);
  const news = act.includes("social") ? day.people.find((p) => p.closeness === "deep" && p.goingOn.length) : undefined;
  if (news) return mine(`${news.name} has a lot going on: ${lower(news.goingOn.at(-1)!.text).slice(0, 90).replace(/[.!?]+$/, "")}. Bring them.`);
  const goal = day.goals.find((g) => !g.done && !g.demo && g.area === kind.area);
  const today = day.health.at(-1)?.date === day.date ? day.health.at(-1) : undefined;
  if (today?.energy === 1 && act.includes("low")) return plain("You said your battery is low today, and this one asks very little of you.");
  if (goal) {
    const ways = [`It moves “${goal.title}” forward without feeling like homework.`, `“${goal.title}” needs reps, and this is one.`, `You wrote down “${goal.title}”. This is what that looks like on a normal day.`, `It's a side door into “${goal.title}”.`, `Somebody who has already done “${goal.title}” goes to places like this.`, `“${goal.title}” gets easier once you've been in the room.`];
    return mine(ways[hash(placeKey(place)) % ways.length]!);
  }
  const eaten = totals(day.foods.filter((f) => !f.demo));
  const limit = day.profile?.sugarTarget ?? 0;
  if (kind.area === "body" && limit > 0 && eaten.sugar > limit) return plain("You're over your sugar limit today, and moving is the best answer to that.");
  if (kind.area === "body" && today?.steps !== undefined && today.steps < 3000) return plain(`You're at ${today.steps.toLocaleString("en-US")} steps so far today.`);
  const person = act.includes("social") && [...day.people].sort((a, b) => Number(b.closeness === "deep") - Number(a.closeness === "deep"))[0];
  if (person) return plain(`It would be a good one to bring ${person.name} to.`);
  const value = day.profile && !day.profile.demoFields.includes("identity") ? day.profile.values.find((v) => topicWords(v).some((w) => terms.has(w))) : undefined;
  if (value) return plain(`${value} is on your list of values.`);
  if (day.world.visits.some((v) => v.name === place.name)) return plain("You've been here before, so try it a different way.");
  const name = shortName(place.name);
  const open = [
    `You've probably passed ${name} on autopilot. This time you're choosing it.`, `Nobody assigned you ${name}. That's the point.`, `The version of you a year from now has a story about a place like this.`,
    `It's close enough that the only thing in the way is starting.`, `You haven't told me much yet, and ${name} is a good way to find out what you like.`, `An hour from now you could be someone who has been to ${name}.`,
    `Most people will walk past ${name} today. You get to walk in.`, `It costs you one decision. The rest is just walking.`, `You won't know if ${name} is yours until you've stood in it.`, `New places are how you catch yourself being awake.`,
  ];
  return plain(open[hash(placeKey(place)) % open.length]!);
}

// ---------- Never the same twice ----------

// Added when a kind's own ideas are all taken. Each one changes what the visit is about.
const twists = [
  "Go alone and tell nobody until after.", "Take someone who'd never pick this.", "Leave your phone in your pocket the whole time.", "Get there by a street you've never walked.",
  "Learn one person's name while you're there.", "Find the oldest thing in the place.", "Stay five minutes past when you want to leave.", "Notice who keeps the place running, and thank them.",
  "Leave it a little better than you found it.", "Go at the hour you think it'll be emptiest.", "Pick up one fact you can tell someone tonight.", "Ask one question you don't know the answer to.",
  "Say yes to the first harmless thing someone offers.", "Write three words about it before you leave.", "Find the best seat and claim it for ten minutes.", "Listen for the sound you'd miss if it stopped.",
  "Compare it with the last place you went.", "Imagine you're seeing it for the last time.", "Take one photo, and only one.", "Spend the first two minutes just standing still.",
  "Look for the detail nobody else is looking at.", "Guess its story first, then check.", "Walk in like you belong there, because you do.", "Come back with one thing you'd change about it.",
];
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
/** "Saint Bridget Roman Catholic Church" is a lot to say twice. */
export const shortName = (name: string) => name.replace(/\s*\([^)]*\)/g, "").split(/\s+[-–|]\s+/)[0]!.slice(0, 44).trim();
export const placeKey = (p: Pick<Place, "name" | "lat" | "lon">) => `${p.name.slice(0, 50)}@${p.lat.toFixed(4)},${p.lon.toFixed(4)}`.slice(0, 80);

export interface Facts { hours?: string; hint?: string }

/** Picks and words a quest from the rules. `taken` is every quest already given to some other place. */
export function writeQuest(place: Place, day: DayState, moment: Moment, facts: Facts = {}): PlaceQuest {
  const key = placeKey(place);
  const others = day.ledger.quests.filter((q) => q.place !== key);
  const taken = new Set(others.map((q) => q.key));
  const titles = new Set(others.map((q) => q.title.toLowerCase()));
  const kind = kindOf(place, facts.hint);
  const want = tagsOf(day, moment.now);
  const h = hash(key);
  const ranked = kind.acts
    .map((act, i) => ({ act, i, score: act[3].reduce((n, t) => n + (want.get(t) ?? 0), 0) + ((h >>> (i * 3)) % 8) / 4 }))
    .sort((a, b) => b.score - a.score);
  let choice: { act: Kind["acts"][number]; key: string; twist: string } | undefined;
  for (let round = 0; round <= twists.length && !choice; round++) {
    for (const { act, i } of ranked) {
      const t = round === 0 ? -1 : (h + round) % twists.length;
      const id = `${kind.id}.${i}.${t}`;
      if (!taken.has(id)) { choice = { act, key: id, twist: t < 0 ? "" : ` ${twists[t]}` }; break; }
    }
  }
  const name = shortName(place.name);
  const { act, key: id, twist } = choice ?? { act: ranked[0]!.act, key: `${kind.id}.${key}`.slice(0, 80), twist: ` Find the one thing only ${name} has.` };
  const bare = act[0];
  const title = titles.has(bare.toLowerCase()) || twist ? `${bare} at ${name}` : bare;
  return {
    place: key, key: id, title: title.slice(0, 120),
    why: `${kind.offers} ${personalReason(kind, place, day, act[3]).text}`.slice(0, 400),
    activity: `${act[1]}${twist}`.slice(0, 400), firstStep: act[2].slice(0, 200),
    minutes: kind.minutes, cost: kind.cost, by: "rules", date: day.date,
  };
}

/** The line of plain facts under a quest: how far, how long, what it costs, whether it's open. */
export function practical(place: Place, q: Pick<PlaceQuest, "minutes" | "cost">, moment: Moment, facts: Facts = {}): string[] {
  const far = metres(place, moment.from);
  const kind = kindOf(place, facts.hint);
  const open = openState(facts.hours, moment.now);
  const walk = walkMinutes(far);
  return [
    walk <= 45 ? `${walk} min walk` : `${(far / 1609).toFixed(1)} mi away`,
    `About ${q.minutes >= 90 ? `${Math.round(q.minutes / 30) / 2} hours` : `${q.minutes} min`} there`,
    q.cost,
    open ? open.label : kind.usually ? `Usually ${kind.usually}` : "",
  ].filter(Boolean);
}

/** Writes a place's quest down. One it replaces was already seen, so it's retired rather than freed for another place. */
export function withQuest(ledger: Ledger, q: PlaceQuest): Ledger {
  const old = ledger.quests.find((x) => x.place === q.place);
  const retired = old && old.title !== q.title ? [{ ...old, place: `${old.place.slice(0, 50)}#${old.key}`.slice(0, 80) }] : [];
  return { ...ledger, quests: [...ledger.quests.filter((x) => x.place !== q.place && x.place !== retired[0]?.place), ...retired, q].slice(-400) };
}

// ---------- The model's version ----------

export const questSchemaJson = {
  type: "object",
  properties: { idea: { type: "integer" }, why: { type: "string" }, twist: { type: "string" } },
  required: ["idea", "why", "twist"],
};

/** The ideas for this kind of place that no other place has used yet. */
function openIdeas(kind: Kind, draft: PlaceQuest, ledger: Ledger) {
  const taken = new Set(ledger.quests.filter((q) => q.place !== draft.place).map((q) => q.key));
  const mine = Number(draft.key.split(".")[1]);
  return kind.acts.map((act, i) => ({ act, i })).filter(({ i }) => i === mine || !taken.has(`${kind.id}.${i}.-1`));
}

const actOf = (kind: Kind, draft: PlaceQuest) => kind.acts[Number(draft.key.split(".")[1])] ?? kind.acts[0]!;
/** The one true thing about him that belongs at this place, if there is one. Small models pick the wrong one, so rules do. */
export function anchor(place: Place, draft: PlaceQuest, day: DayState, hint?: string): string | null {
  const kind = kindOf(place, hint);
  return personalReason(kind, place, day, actOf(kind, draft)[3]).own;
}

export function questPrompt(place: Place, draft: PlaceQuest, day: DayState, moment: Moment, facts: Facts, truth: string): string {
  const kind = kindOf(place, facts.hint);
  const others = day.ledger.quests.filter((q) => q.place !== draft.place && q.by === "ai").slice(-4).map((q) => q.why);
  return `You text a friend one reason to go somewhere, and one detail that makes it theirs.

The place: ${place.name}, a ${kind.label.toLowerCase()}. ${kind.offers}
It is ${moment.now.toLocaleString("en-US", { weekday: "long", hour: "numeric" })}.
The one true thing to use: ${truth}

Ideas for this place:
${openIdeas(kind, draft, day.ledger).map(({ act, i }) => `${i}: ${act[0]}. ${act[1]}`).join("\n")}

- idea: the number of the idea that suits that true thing best.
- why: two short sentences, under 28 words in all. First say the true thing back to them. Then say plainly what it has to do with going here. Like a text from a friend, not a coach.
- twist: one command under 14 words that ties the idea to that true thing. An action somebody could film: say, write, ask, bring, count, text, carry.
Never invent events, times, prices, people or facts. If it's about faith, never try to change what they believe.${others.length ? `\nAlready said for other places, so say something different: ${others.join(" | ")}` : ""}

Example, if the true thing were "Maya has an interview Friday": {"idea":1,"why":"Maya has that interview Friday. Bring her here the night before and get her out of her head.","twist":"Make her practice one answer out loud."}`;
}

const HOLLOW = /\byou need\b|\bjourney\b|\bpurpose\b|\bforge[ds]?\b|\bwisdom\b|\bembrace\b|\bhorizon\b|\bstrength\b|\bempower|\bgrowth\b|\binner\b|\breflect(?:s|ion)?\b|\bremind(?:s|er)\b|\bperfect\b|\baligns?\b|\bfoster|\bmeaningful\b|\bpowerful\b|\bfind peace\b|\bcourage now\b|\bthis place\b|\bsince you value\b|\byou value\b|\blets? you\b|\bwhich (?:helps|fits|builds|is why)\b|\bbuilds?\b|\bfocus\b|\bintention|\bjust like\b|\bright now\b|\bconnect(?:s|ion)? (?:to|with) (?:your|the)\b/i;

/** Uses the model's match only if it is whole, honest and says something. Otherwise the rules' quest stands. */
export function readQuest(raw: string, place: Place, draft: PlaceQuest, ledger: Ledger, hint: string | undefined, backing: string, truth = ""): PlaceQuest | null {
  let d: Record<string, unknown>;
  try { d = JSON.parse(raw); } catch { return null; }
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "").trim().slice(0, max) : "");
  const kind = kindOf(place, hint);
  const why = text(d.why, 240), twist = text(d.twist, 160);
  // Small models say one number and describe another. What it described is what it meant.
  const ideas = openIdeas(kind, draft, ledger);
  const meant = (act: Kind["acts"][number]) => overlap(act[0], `${why} ${twist}`);
  const said = ideas.find(({ i }) => i === d.idea);
  const best = [...ideas].sort((a, b) => meant(b.act) - meant(a.act))[0];
  const idea = said && best && meant(best.act) > meant(said.act) + 0.3 ? best : said;
  if (!idea || why.length < 20 || twist.length < 8) return null;
  const all = `${why} ${twist}`;
  // It has to be about the true thing it was handed, and it has no life of its own to talk about.
  if ((truth && overlap(truth, why) < 0.3) || /\bI(?:'m|'ve| )(?!t\b)/.test(why.replace(/“[^”]*”/g, ""))) return null;
  if (HOLLOW.test(all) || /\b(?:as an ai|i can'?t|undefined)\b/i.test(all)) return null;
  // Numbers and names it wasn't given are made up.
  const known = backing.toLowerCase();
  for (const n of all.match(/\d+/g) ?? []) if (!known.includes(n)) return null;
  for (const n of all.match(/(?<=[a-z,] )\p{Lu}[\p{L}]+/gu) ?? []) if (!known.includes(n.toLowerCase())) return null;
  // Nothing already said for another place, and nothing that only repeats the idea.
  if (ledger.quests.some((o) => o.place !== draft.place && overlap(o.why, why) > 0.6)) return null;
  const name = shortName(place.name);
  const bare = idea.act[0];
  const titles = new Set(ledger.quests.filter((q) => q.place !== draft.place).map((q) => q.title.toLowerCase()));
  const extra = overlap(twist, idea.act[1]) > 0.7 ? "" : ` ${twist.replace(/[.!?]*$/, ".")}`;
  return {
    ...draft, key: `${kind.id}.${idea.i}.-1`, title: (titles.has(bare.toLowerCase()) ? `${bare} at ${name}` : bare).slice(0, 120),
    why, activity: `${idea.act[1]}${extra}`.slice(0, 400), firstStep: idea.act[2].slice(0, 200), by: "ai",
  };
}
