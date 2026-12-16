// The four lights in the Room, and the small helps built for a brain that loses track of time.
// Nothing here can be lost, broken or owed. A gap dims a light. It never resets one.
import { addDays, daysBetween, totals } from "./logic.ts";
import type { Area, DayState, Quest } from "./schema.ts";
import { earnsLight } from "./world.ts";

export interface Light {
  id: "lamp" | "tide" | "ember" | "signal";
  name: string;
  color: string;
  /** 0 to 1. Null means it hasn't been told enough to say. */
  level: number | null;
  word: string;
  meaning: string;
  parts: string[];
  /** One small thing that would brighten it now. */
  next: string;
  go: "talk" | "world" | "food" | "battery" | "quest" | "mentality";
}

const plural = (n: number, one: string, many = `${one}s`) => `${Math.round(n * 10) / 10} ${n === 1 ? one : many}`;

export function lamp(day: DayState): Light {
  const recent = (d?: string) => d !== undefined && daysBetween(d, day.date) < 7 && d <= day.date;
  const hours = day.people.flatMap((p) => p.time).filter((t) => recent(t.date)).reduce((n, t) => n + t.hours, 0);
  const visits = day.missions.filter((m) => m.state === "done" && earnsLight(m) && recent(m.doneAt)).length;
  const prayed = (day.plan?.quests ?? []).filter((q) => q.done && q.doneAt && (q.area === "faith" || q.area === "people")).length;
  const read = day.reflection?.acknowledgedAt ? 1 : 0;
  const level = Math.min(1, hours / 10 + visits / 3 + (prayed + read) * 0.12);
  const drifting = [...day.people].sort((a, b) => (a.time.at(-1)?.date ?? "").localeCompare(b.time.at(-1)?.date ?? ""))[0];
  return {
    id: "lamp", name: "Lamp", color: "#ffc766", level,
    word: level > 0.6 ? "Bright" : level > 0.25 ? "Lit" : level > 0 ? "Glowing" : "Low",
    meaning: "Faith and people. It fills with time you give to God and to the people you love, over the last seven days. It never earns points, because it isn't a score.",
    parts: [
      hours ? `${plural(hours, "hour")} with people this week` : "No time with people logged this week",
      visits ? `${plural(visits, "faith or people mission")} done` : "",
      read ? "Today's reading is done" : "Today's reading is waiting",
    ].filter(Boolean),
    next: !read ? "Read today's card. Two minutes." : drifting ? `Text ${drifting.name} one honest line.` : "Tell me who you saw today.",
    go: read ? "talk" : "mentality",
  };
}

export function tide(day: DayState): Light {
  const h = day.health.find((x) => x.date === day.date);
  const sleep = h?.sleepHours;
  const eaten = totals(day.foods.filter((f) => !f.demo));
  const said = h?.energy;
  const level = said ? [0.2, 0.6, 1][said - 1]! : sleep !== undefined ? Math.min(1, Math.max(0.1, (sleep - 3.5) / 4.5)) : null;
  return {
    id: "tide", name: "Tide", color: "#63c7ff", level,
    word: level === null ? "Unknown" : level > 0.75 ? "High" : level > 0.4 ? "Steady" : "Low",
    meaning: "Your energy right now. When it's low, I ask for less and offer smaller steps. Low tide is information, not failure.",
    parts: [
      said ? `You said your battery is ${["low", "okay", "full"][said - 1]}` : "You haven't told me how your battery is today",
      sleep !== undefined ? `${plural(sleep, "hour")} of sleep` : "",
      h?.steps !== undefined ? `${h.steps.toLocaleString("en-US")} steps` : "",
      eaten.protein ? `${Math.round(eaten.protein)} g of protein so far` : "",
    ].filter(Boolean),
    next: said ? "Drink a glass of water, then look at the one next thing." : "Tap how your battery is.",
    go: said ? "quest" : "battery",
  };
}

/** How many times he came back after two or more days away, in the last month. */
export function comebacks(activeDays: string[]): number {
  return activeDays.filter((d, i) => i > 0 && daysBetween(activeDays[i - 1]!, d) > 2).length;
}

export function ember(day: DayState): Light {
  const week = day.activeDays.filter((d) => d > addDays(day.date, -7));
  const back = comebacks(day.activeDays);
  const level = Math.min(1, week.length / 5 + back * 0.1);
  return {
    id: "ember", name: "Ember", color: "#ff8f5a", level,
    word: level > 0.7 ? "Hot" : level > 0.3 ? "Warm" : week.length ? "Catching" : "Banked",
    meaning: "Momentum. It isn't a streak, so it can't break. Days away only bank the coals, and coming back counts extra.",
    parts: [
      week.length ? `You showed up on ${week.length} of the last 7 days` : "Quiet week so far, and that's allowed",
      back ? `You came back ${back === 1 ? "once" : `${back} times`} this month. That's the skill.` : "",
    ].filter(Boolean),
    next: week.includes(day.date) ? "You already showed up today. Anything else is extra." : "Do any one thing. Even the smallest counts as today.",
    go: "quest",
  };
}

export function signal(day: DayState): Light {
  const quests = (day.plan?.quests ?? []).filter((q) => q.done && q.doneAt).length;
  const went = day.missions.filter((m) => m.doneAt === day.date).length;
  const spoke = day.talk?.messages.some((m) => m.role === "me") ? 1 : 0;
  const logged = day.foods.some((f) => !f.demo) ? 1 : 0;
  const thought = day.reflection?.text ? 1 : 0;
  const choices = quests + went * 2 + spoke + logged + thought;
  const level = Math.min(1, choices / 6);
  return {
    id: "signal", name: "Signal", color: "#5ff0d0", level,
    word: level >= 1 ? "Player one" : level > 0.45 ? "Playing" : level > 0 ? "Waking up" : "Autopilot",
    meaning: "Player or background character. It counts what you chose on purpose today, against what just happened to you. Autopilot is where everyone starts each morning.",
    parts: [
      quests ? `${plural(quests, "quest")} you finished` : "", went ? `${plural(went, "place")} you went on purpose` : "", spoke ? "You talked it through" : "",
      logged ? "You noticed what you ate" : "", thought ? "You wrote an answer to today's question" : "", choices ? "" : "Nothing chosen yet today",
    ].filter(Boolean),
    next: "Choose one thing in the next ten minutes, and do it because you chose it.",
    go: "world",
  };
}
export const lights = (day: DayState): Light[] => [lamp(day), tide(day), ember(day), signal(day)];

// ---------- Coming back ----------

/** Days since he last did anything here, when that's long enough to deserve a soft landing. */
export function away(day: DayState): number | null {
  const last = day.activeDays.at(-1);
  if (!last || last === day.date) return null;
  const gap = daysBetween(last, day.date);
  return gap >= 2 ? gap : null;
}

// ---------- Starting ----------

const starts: [RegExp, string][] = [
  [/water|get up|wake/i, "Put both feet on the floor."],
  [/weigh/i, "Walk to the scale."],
  [/pray|read today|scripture|gospel|bible|card/i, "Open it and read one line."],
  [/breakfast|protein|lunch|dinner|eat\b|cook|meal/i, "Open the fridge and take one thing out."],
  [/lift|session|bench|squat|gym|train|push-?ups?|upper|lower|legs/i, "Put your shoes on. Only that."],
  [/walk|run\b|steps|outside/i, "Stand up and find your shoes."],
  [/call|text|reach out|someone|check on/i, "Open their name and type \"hey\"."],
  [/apply|application|job|r[eé]sum[eé]|interview|recruiter/i, "Open the listing and read only the title."],
  [/lecture|video|watch/i, "Open it and press play for one minute."],
  [/read|book|chapter|pages/i, "Open to your page and read one sentence."],
  [/lights out|bed|sleep/i, "Plug your phone in across the room."],
  [/debrief|reflect/i, "Say one word about how today went."],
  [/clean|laundry|dishes|room/i, "Pick up one thing."],
  [/write|project|code|build|study|task|homework|work/i, "Open the file and write one bad line."],
];
/** The first thirty seconds of something. Small enough that not doing it is more work. */
export const firstStep = (q: Pick<Quest, "title" | "detail" | "firstStep">) =>
  q.firstStep ?? starts.find(([re]) => re.test(q.title))?.[1] ?? starts.find(([re]) => re.test(q.detail))?.[1] ?? "Do the first thirty seconds. Then decide.";

/** A quest cut down to what a low day can carry. */
export const tiny = (q: Quest): Quest => ({ ...q, title: firstStep(q).replace(/\.$/, ""), detail: `That's the whole quest right now. It counts as “${q.title}.”` });

// ---------- Time you can feel ----------

const toMin = (t: string) => { const [h = 0, m = 0] = t.split(":").map(Number); return h * 60 + m; };
export function until(now: string, then: string): string {
  const d = (toMin(then) - toMin(now) + 1440) % 1440;
  if (d < 1) return "now";
  if (d < 60) return `in ${d} min`;
  const h = Math.floor(d / 60), m = d % 60;
  return m < 8 ? `in ${h} hr` : `in ${h} hr ${m} min`;
}
/** Minutes turned into something he knows the size of. */
export const feels = (min: number) =>
  min <= 3 ? "one song" : min <= 12 ? "a shower" : min <= 25 ? "one sitcom episode" : min <= 50 ? "one class" : min <= 100 ? "a movie without the ending" : "a long movie";

/** Sunset for a place and date, as local clock minutes. Good to a few minutes, which is all a glance needs. */
export function sunset(lat: number, lon: number, now: Date): number | null {
  const rad = Math.PI / 180;
  const start = new Date(now.getFullYear(), 0, 0);
  const n = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  const g = ((2 * Math.PI) / 365) * (n - 1 + 0.75);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const cos = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cos < -1 || cos > 1) return null;
  const utc = 720 - 4 * (lon - Math.acos(cos) / rad) - eq;
  return (((utc - now.getTimezoneOffset()) % 1440) + 1440) % 1440;
}
export function daylight(lat: number, lon: number, now: Date): string | null {
  const set = sunset(lat, lon, now);
  const at = now.getHours() * 60 + now.getMinutes();
  if (set === null || at < 300 || at >= set) return null;
  const left = Math.round(set - at);
  return left > 600 ? null : left >= 60 ? `${Math.floor(left / 60)} hr ${left % 60} min of daylight left` : `${left} min of daylight left`;
}

// ---------- Getting it out of his head ----------

export type Captured =
  | { kind: "weight"; lb: number }
  | { kind: "food"; query: string }
  | { kind: "person"; text: string }
  | { kind: "task"; title: string; area: Area }
  | { kind: "thought"; text: string };

const areaOf = (t: string): Area =>
  /\b(gym|lift|run|walk|workout|train|doctor|dentist|sleep|stretch)\b/i.test(t) ? "body" : /\b(pray|church|bible|fast(?:ing)?|psalm)\b/i.test(t) ? "faith"
    : /\b(call|text|visit|mom|dad|friend|birthday|meet)\b/i.test(t) ? "people" : /\b(read|study|watch|learn|journal)\b/i.test(t) ? "mind" : "work";

/** Sorts one line so he doesn't have to. `names` are the people in it, from namesIn(). */
export function sortCapture(raw: string, names: string[]): Captured {
  const text = raw.trim().replace(/\s+/g, " ").slice(0, 500);
  const weight = /^(?:i )?(?:weigh(?:ed|s)?(?: in)?(?: at)?\s*)?(\d{2,3}(?:\.\d)?)\s*(lbs?|pounds|kg)$/i.exec(text) ?? /\bweigh(?:ed|s)?(?: in)?(?: at)?\s+(\d{2,3}(?:\.\d)?)\s*(lbs?|pounds|kg)?/i.exec(text);
  if (weight) {
    const n = Number(weight[1]);
    const lb = /kg/i.test(weight[2] ?? "") ? Math.round(n * 22.046) / 10 : n;
    if (lb >= 40 && lb <= 1000) return { kind: "weight", lb };
  }
  const food = /^(?:i )?(?:just )?(?:ate|eating|drank|drinking|had|snacked on)\s+(?:a |an |some |the |my )?(.{2,80})$/i.exec(text);
  if (food && !names.length && !/\b(?:talk|fight|call|dream|day|meeting|class|interview|thought|time)\b/i.test(food[1]!)) return { kind: "food", query: food[1]!.replace(/[.!]+$/, "") };
  if (names.length && /\b(?:with|helped|saw|met|called|talked|visited|hung|spent|and i|cooked|played)\b/i.test(text)) return { kind: "person", text };
  const task = /^(?:todo:?|to do:?|remember to|remind me to|i (?:need|have|gotta|got) (?:to )?|need to|gotta|don'?t forget (?:to )?)\s*(.{3,160})$/i.exec(text)
    ?? /^((?:call|text|email|buy|finish|submit|apply|send|clean|pay|book|schedule|fix|pick up|return|print|study|read|write|wash|order|renew|cancel)\b.{2,160})$/i.exec(text);
  if (task) {
    const title = task[1]!.replace(/[.!]+$/, "").trim();
    return { kind: "task", title: title[0]!.toUpperCase() + title.slice(1), area: areaOf(title) };
  }
  return { kind: "thought", text };
}
