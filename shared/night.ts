// What the world does while he's asleep.
//
// Until now his map only changed when he opened the app and talked. A map that waits to
// be visited is a list; a map that has moved by morning is a place. So once a night the
// server reads the day he had, retires what he's plainly never going to do, and puts up
// a few things that fit who he is now.
//
// Nothing here is destructive. Retiring means the drawer, which he can pull back from,
// and anything he pinned or named himself is left alone.
import type { Item, Memory, Mission, Plan, PlaceType, Section } from "./schema.ts";
import { placeTypes } from "./schema.ts";
import { slug } from "./world.ts";

/** At most this many go to the drawer in one night, so a bad night can't empty his map. */
export const MOST_RETIRED = 4;
/** And at most this many appear, so he never wakes to a wall. */
export const MOST_NEW = 3;
/** Below this, there's nothing worth paying a model to think about. */
const QUIET = 2;
/** One theme may come and one may go in a night. A map he can't recognise is no map. */
export const MOST_THEMES = 1;
/** Always there, whatever changes: somewhere to wander is never off the point. */
export const KEEP_THEMES = new Set(["explore"]);
/** He should never open the map to three things. */
const FEWEST_THEMES = 5;

export interface Night {
  date: string;
  identity: string;
  notes: Memory["core"];
  rules: string[];
  sections: Pick<Section, "id" | "name" | "intent">[];
  open: Pick<Mission, "id" | "title" | "section" | "touched" | "pinned">[];
  finished: string[];
  refused: string[];
}

/** Everything the night needs to know, and nothing else, so the call stays small. */
export function picture(items: Item[], date: string): Night {
  const of = <T extends Item["kind"]>(kind: T) => items.filter((i): i is Extract<Item, { kind: T }> => i.kind === kind);
  const memory = of("memory")[0];
  const profile = of("profile")[0];
  const plans = of("plan") as Plan[];
  const recent = plans.filter((p) => within(p.date, date, 7));
  return {
    date,
    identity: profile?.identity ?? "",
    notes: memory?.core ?? { about: "", people: "", now: "", style: "", avoid: "" },
    rules: of("rule").map((r) => r.text).slice(0, 12),
    sections: of("section").map((s) => ({ id: s.id, name: s.name, intent: s.intent })),
    open: of("mission")
      .filter((m) => m.state === "open")
      .map((m) => ({ id: m.id, title: m.title, section: m.section, touched: m.touched, pinned: m.pinned }))
      .slice(0, 40),
    finished: [
      ...recent.flatMap((p) => p.quests.filter((q) => q.done && q.doneAt).map((q) => q.title)),
      ...of("mission").filter((m) => m.state === "done").slice(-10).map((m) => m.title),
    ].slice(0, 25),
    refused: of("mission").filter((m) => m.state === "never").slice(-10).map((m) => m.title),
  };
}

const within = (then: string, now: string, days: number) =>
  (Date.parse(now) - Date.parse(then)) / 86_400_000 <= days && then <= now;

/** Whether tonight is worth a model call at all. */
export const worthThinking = (n: Night): boolean =>
  n.open.length >= QUIET || n.finished.length > 0 || Boolean(n.notes.about || n.identity);

export function nightPrompt(n: Night): string {
  const days = (touched: string) => Math.max(0, Math.round((Date.parse(n.date) - Date.parse(touched)) / 86_400_000));
  return [
    "You look after one person's map overnight. They are asleep. In the morning it should feel like somewhere that moved while they were gone, not a list that sat still.",
    n.identity ? `Who they said they're becoming: ${n.identity}` : "",
    n.notes.about ? `Who they are: ${n.notes.about}` : "",
    n.notes.now ? `What's going on: ${n.notes.now}` : "",
    n.notes.avoid ? `What they've turned down, and why: ${n.notes.avoid}` : "",
    n.rules.length ? `What they've told you to do differently:\n${n.rules.map((r) => `- ${r}`).join("\n")}` : "",
    `The parts of their map, and what each is for:\n${n.sections.map((s) => `- ${s.id} (${s.name})${s.intent ? `: ${s.intent}` : ""}`).join("\n")}`,
    n.open.length ? `On the map now:\n${n.open.map((m) => `- ${m.id} | ${m.title} | ${m.section} | untouched ${days(m.touched)} days${m.pinned ? " | PINNED" : ""}`).join("\n")}` : "Nothing on the map yet.",
    n.finished.length ? `Finished lately: ${n.finished.join("; ")}` : "Nothing finished lately.",
    n.refused.length ? `Already said no to: ${n.refused.join("; ")}` : "",
    "",
    "Two jobs.",
    `retire: things they are plainly never going to do, up to ${MOST_RETIRED}. Going stale is not enough on its own; something untouched for three weeks that still fits who they are can stay. Retire what no longer matches them, what they've refused the like of before, and anything the map has too many of. Never a pinned one. They go to a drawer they can pull back from, so this is tidying, not deletion.`,
    `add: up to ${MOST_NEW} new things, each one small enough to do in an afternoon in their own city. Free or cheap. Start with a verb, under eight words. Build on what they finished rather than repeating it. Nothing they've turned down, and nothing resembling it. If the honest answer is that nothing new is needed tonight, add none: an empty list is a good answer and a padded one wastes their morning.`,
    "",
    `The parts of the map themselves can change too, but rarely. Most nights, leave them: retire_theme and add_theme empty is the right answer. Retire one only when it has gone quiet and no longer matches who they are now, and add one only when something has clearly become a real part of their life and has nowhere to live. One of each at most, never both about the same thing, and never "explore".`,
    "Never invent a place. Name the kind of place in `wants` and the map finds a real one.",
    "No travel, nothing that costs real money, nothing that asks them to buy something.",
  ].filter(Boolean).join("\n");
}

export const nightSchema = {
  type: "object",
  properties: {
    retire: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, why: { type: "string", maxLength: 140 } },
        required: ["id", "why"],
        additionalProperties: false,
      },
    },
    add: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", maxLength: 80 },
          reason: { type: "string", maxLength: 300 },
          section: { type: "string" },
          wants: { type: "string" },
        },
        required: ["title", "reason", "section", "wants"],
        additionalProperties: false,
      },
    },
    retire_theme: { type: "array", items: { type: "string" }, description: "Ids of parts of the map to put away. Usually empty." },
    add_theme: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string", maxLength: 24 },
          intent: { type: "string", maxLength: 140 },
          shows: { type: "array", items: { type: "string" } },
        },
        required: ["name", "intent", "shows"],
        additionalProperties: false,
      },
      description: "A new part of the map. Usually empty.",
    },
  },
  required: ["retire", "add", "retire_theme", "add_theme"],
  additionalProperties: false,
} as const;

export interface Answer {
  retire?: { id?: unknown; why?: unknown }[];
  add?: Record<string, unknown>[];
  retire_theme?: unknown[];
  add_theme?: Record<string, unknown>[];
}

/**
 * Turns what the model said into things to save. Everything is checked here rather than
 * trusted: this runs with nobody watching, on his real map, so a confused answer has to
 * cost him nothing. Anything that doesn't check out is dropped in silence.
 */
export function readNight(answer: Answer, n: Night, missions: Mission[], today: string, visible: Section[] = []): { items: Item[]; retired: number; added: number } {
  const items: Item[] = [];
  const open = new Map(missions.filter((m) => m.state === "open").map((m) => [m.id, m]));
  const sections = new Set(n.sections.map((s) => s.id));
  const kinds = new Set<string>(placeTypes);

  for (const one of (answer.retire ?? []).slice(0, MOST_RETIRED * 2)) {
    if (items.length >= MOST_RETIRED) break;
    const m = typeof one?.id === "string" ? open.get(one.id) : undefined;
    // What he pinned is his. The night doesn't get a vote on it.
    if (!m || m.pinned) continue;
    open.delete(m.id);
    items.push({ ...m, state: "drawer", touched: today });
  }
  const retired = items.length;

  const already = new Set(missions.map((m) => m.title.trim().toLowerCase()));
  for (const one of (answer.add ?? []).slice(0, MOST_NEW * 2)) {
    if (items.length - retired >= MOST_NEW) break;
    const title = text(one.title, 80);
    const reason = text(one.reason, 300);
    const section = text(one.section, 40);
    const wants = text(one.wants, 40).toLowerCase();
    if (!title || !reason || !sections.has(section)) continue;
    if (already.has(title.toLowerCase())) continue;
    already.add(title.toLowerCase());
    items.push({
      kind: "mission",
      id: `night-${today}-${items.length}`,
      title, reason, section,
      ...(kinds.has(wants) ? { wants: wants as PlaceType } : {}),
      state: "open", pinned: false, created: today, touched: today,
    });
  }
  const added = items.length - retired;
  items.push(...themes(answer, sections, visible));
  return { items, retired, added };
}

/**
 * The parts of the map itself. These move slowly on purpose: a map whose own headings
 * change every week is one he has to relearn instead of read.
 */
function themes(answer: Answer, known: Set<string>, visible: Section[]): Item[] {
  const out: Item[] = [];
  for (const id of (answer.retire_theme ?? []).slice(0, 4)) {
    if (out.length >= MOST_THEMES) break;
    const section = typeof id === "string" ? visible.find((s) => s.id === id) : undefined;
    // Somewhere to wander is never off the point, and a map of three things is no map.
    if (!section || KEEP_THEMES.has(section.id) || visible.length - out.length <= FEWEST_THEMES) continue;
    out.push({ ...section, hidden: true });
  }
  const names = new Set(visible.map((s) => s.name.trim().toLowerCase()));
  let fresh = 0;
  for (const one of (answer.add_theme ?? []).slice(0, 4)) {
    if (fresh >= MOST_THEMES) break;
    const name = text(one.name, 24);
    const intent = text(one.intent, 140);
    const shows = (Array.isArray(one.shows) ? one.shows : [])
      .map((t) => text(t, 20).toLowerCase())
      .filter((t): t is PlaceType => (placeTypes as readonly string[]).includes(t))
      .slice(0, 8);
    const id = slug(name);
    if (!name || !intent || !shows.length || !id || known.has(id) || names.has(name.toLowerCase())) continue;
    known.add(id);
    fresh++;
    out.push({
      kind: "section", id, name, intent, shows,
      icon: "all", color: "#7fb2ff", hidden: false,
      order: Math.max(0, ...visible.map((s) => s.order)) + 1,
      prefer: [], avoid: [],
    });
  }
  return out;
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

// ---------- Sunday ----------

/** Seven days of his, as plainly as it can be put. */
export interface Week {
  date: string;
  identity: string;
  notes: Memory["core"];
  rules: string[];
  days: { date: string; finished: string[]; missed: string[]; letGo: string[] }[];
  went: string[];
  weight: { first?: number; last?: number };
}

export function week(items: Item[], sunday: string): Week {
  const of = <T extends Item["kind"]>(kind: T) => items.filter((i): i is Extract<Item, { kind: T }> => i.kind === kind);
  const memory = of("memory")[0];
  const days = (of("plan") as Plan[])
    .filter((p) => within(p.date, sunday, 7))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => ({
      date: p.date,
      finished: p.quests.filter((q) => q.done && q.doneAt).map((q) => q.title),
      // Let go on purpose is a choice he made, and is counted apart from simply not doing it.
      letGo: p.quests.filter((q) => q.done && !q.doneAt).map((q) => q.title),
      missed: p.quests.filter((q) => !q.done).map((q) => q.title),
    }));
  const weights = of("weight").filter((w) => within(w.date, sunday, 7)).sort((a, b) => a.date.localeCompare(b.date));
  return {
    date: sunday,
    identity: of("profile")[0]?.identity ?? "",
    notes: memory?.core ?? { about: "", people: "", now: "", style: "", avoid: "" },
    rules: of("rule").map((r) => r.text).slice(0, 12),
    days,
    went: of("mission").filter((m) => m.state === "done" && within(m.touched, sunday, 7)).map((m) => m.title),
    weight: { first: weights[0]?.lb, last: weights.at(-1)?.lb },
  };
}

/** A week he wasn't in is not a week worth reviewing. */
export const worthReviewing = (w: Week): boolean =>
  w.days.some((d) => d.finished.length || d.missed.length) || w.went.length > 0;

export function weekPrompt(w: Week): string {
  const done = w.days.reduce((n, d) => n + d.finished.length, 0);
  const asked = w.days.reduce((n, d) => n + d.finished.length + d.missed.length + d.letGo.length, 0);
  return [
    "It's Sunday evening. You're writing to one person about the week they just had. You know them; you've been with them all week.",
    w.identity ? `Who they said they're becoming: ${w.identity}` : "",
    w.notes.about ? `Who they are: ${w.notes.about}` : "",
    w.notes.now ? `What's going on: ${w.notes.now}` : "",
    w.rules.length ? `What they've told you about how to talk to them:\n${w.rules.map((r) => `- ${r}`).join("\n")}` : "",
    "",
    `Their week, day by day:\n${w.days.map((d) => `- ${d.date}: did ${d.finished.join(", ") || "nothing"}${d.missed.length ? ` | didn't get to ${d.missed.join(", ")}` : ""}${d.letGo.length ? ` | let go on purpose: ${d.letGo.join(", ")}` : ""}`).join("\n") || "- nothing planned"}`,
    w.went.length ? `Places they actually went: ${w.went.join("; ")}` : "",
    w.weight.first !== undefined && w.weight.last !== undefined ? `Weight: ${w.weight.first} to ${w.weight.last} lb` : "",
    `In all: ${done} of ${asked} things done.`,
    "",
    "said: four or five sentences, straight to them. Tell them how the week actually went, including when the answer is badly. Name the specific thing that worked and the specific thing that didn't; a week summed up as \"some ups and downs\" is worth nothing to them. Don't congratulate them for showing up, and don't soften a bad week into a good one. Equally, don't scold: they already know. What you're for is seeing the pattern they can't see from inside it.",
    "Letting something go on purpose is a decision, not a failure. Count it as one.",
    `next: up to three things to aim at this coming week, each under twelve words, built on what this week actually showed. Fewer is better. If one thing matters more than the rest, say only that one.`,
  ].filter(Boolean).join("\n");
}

export const weekSchema = {
  type: "object",
  properties: {
    said: { type: "string", maxLength: 900 },
    next: { type: "array", items: { type: "string", maxLength: 120 } },
  },
  required: ["said", "next"],
  additionalProperties: false,
} as const;

/** Checked the same way as the night's, and for the same reason. */
export function readWeek(answer: { said?: unknown; next?: unknown }, sunday: string): Item | null {
  const said = text(answer.said, 900);
  if (said.length < 40) return null;
  const next = (Array.isArray(answer.next) ? answer.next : []).map((t) => text(t, 120)).filter(Boolean).slice(0, 3);
  return { kind: "review", date: sunday, said, next, read: false };
}
