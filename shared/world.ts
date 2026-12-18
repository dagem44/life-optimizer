// The rules of the living map: what earns a place on it, how things leave it, and
// what tonight's conversation is about. No AI in here, so all of it can be tested.
import { addDays, daysBetween } from "./logic.ts";
import { metres, type Place } from "./places.ts";
import type { Insight, Item, Memory, Mission, Person, PlaceType, Plan, Section, World } from "./schema.ts";

export const FADE_DAYS = 30;
export const DRAWER_DAYS = 60;
export const MAP_LIMIT = 12;
export const PIN_LIMIT = 3;
export const NEW_PER_DAY = 3;
export const ON_MAP_STRENGTH = 3;
const TOPIC_REST_DAYS = 7;

const section = (id: string, name: string, icon: string, color: string, order: number, shows: PlaceType[], intent: string): Section =>
  ({ kind: "section", id, name, icon, color, shows, order, hidden: false, prefer: [], avoid: [], intent });

export const defaultSections: Section[] = [
  section("story", "Storyline", "story", "#ffb347", 0, ["campus", "library", "community", "work"],
    "The main thread of his life right now, and the next move in it."),
  // Not banks. A bank is where money sits; this is about bringing some in.
  section("money", "Money", "money", "#8fe36b", 1, ["work", "market", "thrift", "maker", "community"],
    "Ways to actually bring money in: work, selling, a skill, people who hire."),
  section("values", "Values", "values", "#ffd9a0", 2, ["worship", "community"],
    "What he holds to, and where he practises it rather than thinks about it."),
  section("people", "People", "people", "#ff7d9c", 3, ["cafe", "food", "community"],
    "Being with the people he cares about, or meeting ones he doesn't know yet."),
  section("body", "Body", "body", "#ff6f4d", 4, ["gym", "courts", "climbing", "pool"],
    "Moving. Training, playing, anything that asks something of his body."),
  section("mind", "Mind", "mind", "#63c7ff", 5, ["library", "books", "museum", "maker"],
    "Learning something properly, or making something with his hands."),
  section("come-up", "Come Up", "come-up", "#4fe0c6", 6, ["work", "market", "thrift", "maker", "campus"],
    "The side thing. Building an edge that pays later, not today."),
  section("recharge", "Recharge", "recharge", "#b48eff", 7, ["park", "pool", "climbing", "view"],
    "Rest that actually restores him, as opposed to collapsing."),
  section("explore", "Explore", "explore", "#d59bff", 8, ["gallery", "theatre", "music", "cinema", "view"],
    "Somewhere he has never been, for no reason but that."),
];

/** The standard sections with his changes applied, plus the ones he added. */
export function allSections(saved: Section[]): Section[] {
  const mine = new Map(saved.map((s) => [s.id, s]));
  const base = defaultSections.map((s) => mine.get(s.id) ?? s);
  const added = saved.filter((s) => !defaultSections.some((d) => d.id === s.id));
  return [...base, ...added].sort((a, b) => a.order - b.order);
}

/** Time given to faith and people lights the room. It never earns points. */
const LIGHT_SECTIONS = new Set(["values", "people"]);
export const earnsLight = (m: Pick<Mission, "section">) => LIGHT_SECTIONS.has(m.section);

/** A day's quest is smaller than going somewhere new, and counts for less. */
export const QUEST_XP = 20;
export const MISSION_XP = 60;
const PER_LEVEL = 180;

/**
 * It only ever goes up. Missing a day, letting something go, or not opening the app for a
 * fortnight costs nothing: losing points on a bad week is what makes people quit these
 * apps, and the week you'd lose them is the week you most need a reason to come back.
 *
 * Letting a quest go on purpose earns nothing, but it takes nothing either. It's a choice,
 * not a failure.
 */
export function progress(missions: Mission[], plans: Plan[] = []) {
  const went = missions.filter((m) => m.state === "done" && !earnsLight(m)).length;
  const finished = plans.reduce((n, p) => n + p.quests.filter((q) => q.done && q.doneAt).length, 0);
  const xp = went * MISSION_XP + finished * QUEST_XP;
  return { xp, level: Math.floor(xp / PER_LEVEL) + 1, next: (xp % PER_LEVEL) / PER_LEVEL };
}

/** What to tell him when something lands, so finishing is felt and not just recorded. */
export function gained(before: { xp: number; level: number }, after: { xp: number; level: number }): string {
  const xp = after.xp - before.xp;
  if (xp <= 0) return "";
  return after.level > before.level ? `+${xp}. Level ${after.level}.` : `+${xp}`;
}

/** 0 to 1: how bright the lamp is, from the last week of faith and people. */
export function lampLight(missions: Mission[], people: Person[], today: string): number {
  const recent = (date?: string) => date !== undefined && daysBetween(date, today) < 7;
  const hours = people.flatMap((p) => p.time).filter((t) => recent(t.date)).reduce((n, t) => n + t.hours, 0);
  const visits = missions.filter((m) => m.state === "done" && earnsLight(m) && recent(m.doneAt)).length;
  return Math.min(1, hours / 10 + visits / 3);
}

// ---------- What the AI notices ----------

export interface Noticed {
  topic: string;
  statement: string;
  quote: string;
  section: string;
  identity: boolean;
  strong: boolean;
  wish: boolean;
  title: string;
  reason: string;
  place: PlaceType | null;
  look?: string;
}

const STOP = new Set("a an the my your his her our their of and or to in on for with about is are i you me it this that being".split(" "));
const words = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
const stem = (w: string) => (w.length > 4 ? w.replace(/(ies)$/, "y").replace(/(ches|shes|xes)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, "$1") : w);
export const topicWords = (s: string) => [...new Set(words(s).filter((w) => !STOP.has(w)).map(stem))];
export const slug = (s: string) => topicWords(s).join("-").slice(0, 48).replace(/[^a-z0-9_-]/g, "").replace(/^-+|-+$/g, "");

/** Same subject said another way: "churches", "Church" and "my church" are one topic. */
export function sameTopic(a: string, b: string): boolean {
  const [x, y] = [topicWords(a), topicWords(b)];
  if (!x.length || !y.length) return false;
  const shared = x.filter((w) => y.includes(w)).length;
  return shared / Math.min(x.length, y.length) >= 0.6;
}

/** His own sentence behind a claimed quote, or null if he never said anything like it. */
export function realQuote(claimed: string, said: string[]): string | null {
  const target = words(claimed);
  if (target.length < 2) return null;
  let best: [number, string] = [0, ""];
  for (const sentence of said.flatMap((t) => t.split(/(?<=[.!?])\s+|\n+/))) {
    const have = new Set(words(sentence));
    const share = target.filter((w) => have.has(w)).length / target.length;
    if (share > best[0]) best = [share, sentence.trim()];
  }
  return best[0] >= 0.6 ? best[1].slice(0, 500) : null;
}

export function strength(i: Insight): number {
  const days = new Set(i.evidence.map((e) => e.date)).size;
  return Math.min(3, days) + (i.identity || i.wish ? 2 : 0) + (i.evidence.some((e) => e.strong) ? 1 : 0);
}
export const matters = (i: Insight) => i.verdict !== "wrong" && (i.verdict === "right" || strength(i) >= ON_MAP_STRENGTH);

/** Adds one thing it noticed to what it already believes. Null when there is nothing real to add. */
export function learn(known: Insight[], n: Noticed, said: string[], today: string, sections: Section[]): Insight | null {
  const quote = realQuote(n.quote, said);
  const id = slug(n.topic);
  if (!quote || !id) return null;
  const now = { date: today, quote, strong: n.strong };
  const old = known.find((i) => i.id === id) ?? known.find((i) => sameTopic(i.topic, n.topic));
  if (!old) {
    return {
      kind: "insight", id, topic: n.topic.trim().slice(0, 60), statement: n.statement.trim().slice(0, 300),
      section: sections.some((s) => s.id === n.section) ? n.section : "explore",
      identity: n.identity, wish: n.wish, evidence: [now],
    };
  }
  if (old.evidence.some((e) => e.date === today && e.quote === quote)) return null;
  return {
    ...old,
    identity: old.identity || n.identity,
    wish: old.wish || n.wish,
    evidence: [...old.evidence, now].slice(-20),
  };
}

/** Puts a mission on the map for a belief that matters, unless it already has one or he said no. */
export function growMission(i: Insight, n: Noticed, missions: Mission[], today: string): Mission | null {
  if (!matters(i) || !n.title.trim()) return null;
  const mine = missions.filter((m) => m.insightId === i.id);
  if (mine.some((m) => m.state === "open" || m.state === "drawer" || m.state === "never")) return null;
  if (mine.some((m) => sameTopic(m.title, n.title))) return null;
  if (missions.filter((m) => m.created === today && m.insightId).length >= NEW_PER_DAY) return null;
  return {
    kind: "mission",
    id: `${i.id}-${today.replaceAll("-", "")}-${mine.length}`.slice(0, 64),
    title: n.title.trim().slice(0, 120),
    reason: n.reason.trim().slice(0, 400),
    section: i.section,
    quote: i.evidence.at(-1)!.quote,
    insightId: i.id,
    ...(n.place ? { wants: n.place } : {}),
    ...(n.place && n.look ? { look: n.look } : {}),
    state: "open", pinned: false, created: today, touched: today,
  };
}

// ---------- Life on the map ----------

export type Stage = "waiting" | "on" | "fading" | "drawer" | "ended" | "done" | "gone";

export function stage(m: Mission, today: string, now = new Date()): Stage {
  if (m.state === "done") return "done";
  if (m.state === "never") return "gone";
  if (m.endsAt && Date.parse(m.endsAt) < now.getTime()) return "ended";
  if (m.state === "drawer") {
    // "Not now" means ask again in a month, once.
    const away = daysBetween(m.touched, today);
    return away >= FADE_DAYS && away < DRAWER_DAYS && m.place ? "on" : "drawer";
  }
  if (!m.pinned && !(m.plannedFor && m.plannedFor >= today)) {
    // A plan whose day has passed starts its 30 days from that day.
    const since = m.plannedFor && m.plannedFor > m.touched ? m.plannedFor : m.touched;
    const quiet = daysBetween(since, today);
    if (quiet >= DRAWER_DAYS) return "drawer";
    if (quiet >= FADE_DAYS) return m.place ? "fading" : "waiting";
  }
  return m.place ? "on" : "waiting";
}

/** What the map shows: at most MAP_LIMIT, best first. Everything past that counts as in the drawer. */
export function onMap(missions: Mission[], today: string, base: { lat: number; lon: number }, now = new Date()) {
  const score = (m: Mission) =>
    (m.pinned ? 100 : 0) + (m.plannedFor && m.plannedFor >= today ? 50 : 0) +
    (m.starter ? 0 : 3) + Math.max(0, 3 - daysBetween(m.touched, today) / 10) +
    Math.max(0, 3 - metres(m.place!, base) / 3000);
  const live = missions
    .map((m) => ({ m, stage: stage(m, today, now) }))
    .filter((x) => x.stage === "on" || x.stage === "fading")
    .sort((a, b) => score(b.m) - score(a.m));
  return { shown: live.slice(0, MAP_LIMIT), crowdedOut: live.slice(MAP_LIMIT).map((x) => x.m) };
}

export const NEAR_METRES = 8000;

/** Gives a waiting mission a real place: close by, the right kind, and not one already used or visited. */
/**
 * How well a place matches what he's said he wants from this part of the map. A search
 * for "worship" returns the same places for everyone; this is what makes it his.
 * Preferred places come first and avoided ones come last, but nothing is excluded: he
 * asked for a couple of unfamiliar ones, and an empty map helps no one.
 */
export function suits(place: Place, section: Pick<Section, "prefer" | "avoid"> | undefined): number {
  if (!section) return 0;
  const text = `${place.name} ${place.detail}`.toLowerCase();
  const has = (words: string[]) => words.some((w) => w.trim().length > 2 && text.includes(w.trim().toLowerCase()));
  return (has(section.prefer ?? []) ? 1 : 0) - (has(section.avoid ?? []) ? 1 : 0);
}

export function findPlace(m: Mission, places: Place[], missions: Mission[], world: World, base: { lat: number; lon: number }, sections: Section[] = []): Place | null {
  const kind = m.wants;
  // Someone who named their church is never sent to a different one.
  if (!kind || (kind === "worship" && m.look)) return null;
  const used = new Set(missions.filter((x) => x.id !== m.id).map((x) => x.place?.name));
  const been = new Set(world.visits.map((v) => v.name));
  // Stretch asks for somewhere a little further than the nearest one.
  const ideal = [0, 900, 2500][world.stretch]!;
  const mine = sections.find((s) => s.id === m.section);
  return places
    .filter((p) => p.type === kind && !used.has(p.name) && !been.has(p.name) && metres(p, base) <= NEAR_METRES)
    .sort((a, b) =>
      suits(b, mine) - suits(a, mine) ||
      Math.abs(metres(a, base) - ideal) - Math.abs(metres(b, base) - ideal))[0] ?? null;
}

const starterTitles: [string, PlaceType, string][] = [
  ["mind", "library", "Find a quiet hour here"],
  ["body", "courts", "Get moving at this court"],
  ["come-up", "market", "Scout one market or thrift spot"],
  ["recharge", "park", "Get outside and breathe"],
  ["explore", "gallery", "See one piece of art up close"],
  ["people", "cafe", "Bring someone here for coffee"],
];
/** A few real places to begin with. They say they are starters, and never claim to come from his words. */
export function starterMissions(today: string): Mission[] {
  return starterTitles.map(([sectionId, wants, title]) => ({
    kind: "mission", id: `starter-${sectionId}`, title, section: sectionId, wants, starter: true,
    reason: "A starter near you. Once we talk, missions will come from you instead.",
    state: "open", pinned: false, created: today, touched: today,
  }));
}

// ---------- Tonight's conversation ----------

export interface Topic {
  insightId?: string;
  topic: string;
  why: string;
  opener: string;
}

const seeds: [string, string][] = [
  ["what you believe", "What's something you believe that most people around you don't?"],
  ["where you come from", "What did the home you grew up in teach you that you still carry?"],
  ["money", "When you picture having enough money, what does a normal Tuesday look like?"],
  ["the people close to you", "Who knows the real you right now, and who do you wish did?"],
  ["what you'd do for free", "What could you talk about for an hour without getting bored?"],
  ["fear", "What are you putting off because it scares you a little?"],
  ["a good life", "If this year went really well, what would be different by the end of it?"],
];

/** What it most wants to understand: matters a lot, not confirmed yet, not talked about this week. */
export function tonightTopic(insights: Insight[], today: string): Topic {
  const rested = insights.filter((i) => i.verdict !== "wrong" && !(i.lastTalked && daysBetween(i.lastTalked, today) < TOPIC_REST_DAYS));
  // Who he is comes before what he'd like to try, and guesses before things he has confirmed.
  const pull = (i: Insight) => strength(i) + (i.identity ? 2 : 0) + (i.verdict ? 0 : 1);
  const pick = rested
    .filter((i) => strength(i) >= 2)
    .sort((a, b) => pull(b) - pull(a) || a.id.localeCompare(b.id))[0];
  if (pick) {
    const days = new Set(pick.evidence.map((e) => e.date)).size;
    const quote = pick.evidence.at(-1)!.quote.replace(/[.!?]+$/, "");
    const why = days > 1 ? `You've brought it up on ${days} days.` : "It sounded like it matters to you.";
    return {
      insightId: pick.id, topic: pick.topic, why,
      opener: `Tonight I want to talk about ${pick.topic.toLowerCase()}. ${why} You said: “${quote}.” What's underneath that for you?`,
    };
  }
  const [topic, question] = seeds[Math.abs(daysBetween("2026-01-01", today)) % seeds.length]!;
  return { topic, why: "I'm still getting to know you.", opener: `Tonight I want to talk about ${topic}. ${question}` };
}

// ---------- People ----------

export function hoursSince(p: Person, today: string, days: number): number {
  return p.time.filter((t) => t.date > addDays(today, -days) && t.date <= today).reduce((n, t) => n + t.hours, 0);
}

/** 0 is right beside him, 1 is drifting at the edge. From time together in the last four weeks. */
export function orbit(p: Person, today: string): number {
  const weighted = p.time.reduce((n, t) => {
    const ago = daysBetween(t.date, today);
    return ago >= 0 && ago < 28 ? n + t.hours * (1 - ago / 28) : n;
  }, 0);
  // Closeness from activity type adds a permanent bonus so a single deep event
  // (helping someone pack, emergency support) counts even without many hours.
  const closenessBonus = p.closeness === "deep" ? 2 : p.closeness === "medium" ? 0.5 : 0;
  return Math.max(0, 1 - (weighted + closenessBonus) / 10);
}

/**
 * What to take from him saying a suggestion isn't him.
 *
 * Until now "Not me" dropped the one mission and learned nothing, so the next suggestion
 * of the same kind came straight back and he had to say it again. A refusal is the
 * cheapest, clearest thing he ever tells the app, and it was being thrown away.
 *
 * Returns the things to save. Pure, so what it concludes can be checked without a browser.
 */
export function learnFromNo(
  mission: Mission,
  reason: string,
  sections: Section[],
  memory: Memory,
): { items: Item[]; said: string } {
  const items: Item[] = [{ ...mission, state: "never", pinned: false }];
  const why = reason.trim().slice(0, 140);
  if (!why) return { items, said: "Got it, that's not you." };

  const learned: string[] = [];
  // "Not my kind of place" is about the place, so it belongs to that part of the map,
  // where it will push the same sort of place down next time.
  const section = sections.find((s) => s.id === mission.section);
  const word = placeWord(mission);
  if (section && word && !section.avoid.includes(word) && section.avoid.length < 8) {
    items.push({ ...section, avoid: [...section.avoid, word] });
    learned.push(`fewer ${word} in ${section.name}`);
  }

  // His own words go in the note it carries into every conversation, so a refusal
  // reaches the chat too and not only the map.
  const line = `Turned down ${mission.title.toLowerCase()}: ${why}`;
  const before = memory.core.avoid.trim();
  if (!before.toLowerCase().includes(why.toLowerCase())) {
    const next = (before ? `${before} ${line}.` : `${line}.`).slice(-600).replace(/^\S*\s/, (m) => (before.length > 540 ? "" : m));
    items.push({ ...memory, core: { ...memory.core, avoid: next.trim() }, updatedAt: new Date().toISOString() });
    learned.push("I'll remember why");
  }
  return { items, said: learned.length ? `Got it. ${learned.join(", and ")}.` : "Got it, that's not you." };
}

/** The word worth avoiding, from what the map itself called the place. */
function placeWord(mission: Mission): string | null {
  const detail = (mission.place?.type ?? mission.wants ?? "").trim().toLowerCase();
  return detail && detail.length > 2 ? detail : null;
}
