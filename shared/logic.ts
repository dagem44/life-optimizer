// Small pure helpers shared by the browser and the server.
import type { DayState, Debrief, Food, Goal, Health, Insight, Item, Ledger, Memory, Mission, NightNote, Person, Plan, Profile, Reflection, Review, Rule, Section, Talk, Weight, World } from "./schema.ts";

/** Calendar arithmetic on YYYY-MM-DD strings, independent of time zone. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export interface Totals {
  calories: number;
  sugar: number;
  protein: number;
}

export function totals(foods: Pick<Food, "calories" | "sugar" | "protein">[]): Totals {
  const sum = (key: keyof Totals) => Math.round(foods.reduce((n, f) => n + f[key], 0) * 10) / 10;
  return { calories: Math.round(sum("calories")), sugar: sum("sugar"), protein: sum("protein") };
}

/** Sort key of an item inside the user's partition. Also the key in local mode. */
export function itemKey(item: Item): string {
  switch (item.kind) {
    case "profile":
      return "PROFILE";
    case "goal":
      return `GOAL#${item.id}`;
    case "food":
      return `FOOD#${item.date}#${item.id}`;
    case "plan":
      return `PLAN#${item.date}`;
    case "weight":
      return `WEIGHT#${item.date}`;
    case "debrief":
      return `DEBRIEF#${item.date}`;
    case "reflection":
      return `REFLECTION#${item.date}`;
    case "talk":
      return `TALK#${item.date}`;
    case "insight":
      return `INSIGHT#${item.id}`;
    case "mission":
      return `MISSION#${item.id}`;
    case "night":
      return `NIGHT#${item.date}`;
    case "section":
      return `SECTION#${item.id}`;
    case "person":
      return `PERSON#${item.id}`;
    case "rule":
      return `RULE#${item.id}`;
    case "review":
      return `REVIEW#${item.date}`;
    case "world":
      return "WORLD";
    case "memory":
      return "MEMORY";
    case "health":
      return `HEALTH#${item.date}`;
    case "ledger":
      return "LEDGER";
  }
}

export const blankMemory: Memory = { kind: "memory", facts: [], core: { about: "", people: "", now: "", style: "", avoid: "" }, asked: [], updatedAt: "" };
export const blankLedger: Ledger = { kind: "ledger", quests: [] };

/** The days he did something himself. Demo records don't count, and neither does just opening the app. */
export function daysActive(items: Item[], today: string, window = 30): string[] {
  const days = new Set<string>();
  for (const i of items) {
    if (isDemo(i) && i.kind !== "plan") continue;
    if (i.kind === "food" || i.kind === "weight" || i.kind === "reflection" || i.kind === "debrief") days.add(i.date);
    if (i.kind === "talk" && i.messages.some((m) => m.role === "me")) days.add(i.date);
    if (i.kind === "plan" && i.quests.some((q) => q.done && q.doneAt)) days.add(i.date);
    if (i.kind === "mission" && i.doneAt) days.add(i.doneAt);
    if (i.kind === "person") for (const t of i.time) days.add(t.date);
  }
  return [...days].filter((d) => d <= today && d > addDays(today, -window)).sort();
}

function lately(foods: Food[]): Food[] {
  const seen = new Map<string, Food>();
  for (const f of [...foods].sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))) {
    const key = f.name.toLowerCase();
    if (!seen.has(key)) seen.set(key, f);
  }
  return [...seen.values()].slice(0, 12);
}

export const blankWorld: World = { kind: "world", stretch: 1, visits: [] };

export function blankProfile(today: string): Profile {
  return {
    kind: "profile",
    name: "",
    identity: "",
    identityDate: addDays(today, 365),
    values: [],
    calorieTarget: 0,
    sugarTarget: 0,
    proteinTarget: 0,
    weightTarget: 0,
    bodyFatTarget: 0,
    targetPhysique: "",
    photos: {},
    demoFields: [],
  };
}

/** What is left of an item once demo data is cleared: itself, a trimmed profile, or nothing. */
export function withoutDemo(item: Item, today: string): Item | null {
  if (item.kind !== "profile") return isDemo(item) ? null : item;
  if (item.demoFields.length === 0) return item;
  const blank = blankProfile(today);
  const hasOwnData = item.demoFields.length < 2 || item.photos.current || item.photos.target;
  if (!hasOwnData) return null;
  const next: Profile = { ...item, demoFields: [] };
  if (item.demoFields.includes("identity")) {
    next.identity = blank.identity;
    next.identityDate = blank.identityDate;
    next.values = blank.values;
  }
  if (item.demoFields.includes("targets")) {
    next.calorieTarget = blank.calorieTarget;
    next.sugarTarget = blank.sugarTarget;
    next.proteinTarget = blank.proteinTarget;
    next.weightTarget = blank.weightTarget;
    next.bodyFatTarget = blank.bodyFatTarget;
    next.targetPhysique = blank.targetPhysique;
  }
  return next;
}

export function isDemo(item: Item): boolean {
  return item.kind === "profile" ? item.demoFields.length > 0 : "demo" in item && item.demo === true;
}

/** Longer than the coach Lambda can run. A job still pending after this has died. */
export const COACH_STALE_MS = 5 * 60_000;

/** Job state with dead jobs reported as failed, so the app never waits forever. */
export function jobState(job: { status: Plan["status"]; requestedAt?: string }, now = Date.now()): Plan["status"] {
  if (job.status !== "pending") return job.status;
  const started = job.requestedAt ? Date.parse(job.requestedAt) : 0;
  return now - started > COACH_STALE_MS ? "failed" : "pending";
}

export const WEIGHT_WINDOW_DAYS = 90;
/** How far back an unread debrief reply keeps being shown. */
export const UNREAD_WINDOW_DAYS = 7;

/** Builds one day's view from items. Callers may pass more items than needed. */
export function buildDay(date: string, items: Item[], photoUrls: DayState["photoUrls"]): DayState {
  const plans = items.filter((i): i is Plan => i.kind === "plan");
  const debriefs = items.filter((i): i is Debrief => i.kind === "debrief");
  return {
    date,
    profile: items.find((i): i is Profile => i.kind === "profile") ?? null,
    goals: items.filter((i): i is Goal => i.kind === "goal").sort((a, b) => a.due.localeCompare(b.due)),
    plan: plans.find((p) => p.date === date) ?? null,
    plans,
    nextPlan: plans.find((p) => p.date === addDays(date, 1)) ?? null,
    foods: items
      .filter((i): i is Food => i.kind === "food" && i.date === date)
      .sort((a, b) => a.time.localeCompare(b.time)),
    weights: items
      .filter((i): i is Weight => i.kind === "weight" && i.date <= date && i.date >= addDays(date, -WEIGHT_WINDOW_DAYS))
      .sort((a, b) => a.date.localeCompare(b.date)),
    debrief: debriefs.find((d) => d.date === date) ?? null,
    reflection: items.find((i): i is Reflection => i.kind === "reflection" && i.date === date) ?? null,
    unreadDebrief:
      debriefs
        .filter(
          (d) =>
            d.date < date &&
            d.date >= addDays(date, -UNREAD_WINDOW_DAYS) &&
            d.status === "ready" &&
            !d.acknowledgedAt,
        )
        .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null,
    photoUrls,
    insights: items.filter((i): i is Insight => i.kind === "insight"),
    rules: items.filter((i): i is Rule => i.kind === "rule").sort((a, b) => a.made.localeCompare(b.made)),
    reviews: items.filter((i): i is Review => i.kind === "review").sort((a, b) => a.date.localeCompare(b.date)),
    nights: items.filter((i): i is NightNote => i.kind === "night").sort((a, b) => a.date.localeCompare(b.date)),
    missions: items.filter((i): i is Mission => i.kind === "mission"),
    sections: items.filter((i): i is Section => i.kind === "section"),
    people: items.filter((i): i is Person => i.kind === "person"),
    talk: items.find((i): i is Talk => i.kind === "talk" && i.date === date) ?? null,
    world: items.find((i): i is World => i.kind === "world") ?? blankWorld,
    memory: items.find((i): i is Memory => i.kind === "memory") ?? blankMemory,
    ledger: items.find((i): i is Ledger => i.kind === "ledger") ?? blankLedger,
    health: items
      .filter((i): i is Health => i.kind === "health" && i.date <= date && i.date > addDays(date, -14))
      .sort((a, b) => a.date.localeCompare(b.date)),
    recentFoods: lately(items.filter((i): i is Food => i.kind === "food" && !i.demo && i.date <= date && i.date > addDays(date, -30))),
    activeDays: daysActive(items, date),
  };
}
