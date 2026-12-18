// The data model. The API validates every write against these schemas, and the
// frontend imports the types only (so zod never ships to the browser).
import { z } from "zod";
// One list of each, kept where the browser can read it without downloading zod.
import { coreBlocks, placeTypes } from "./lists.ts";
export { coreBlocks, placeTypes };

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const text = (max: number) => z.string().max(max);
const amount = z.number().min(0).max(20_000);
const demo = z.boolean().optional();

/** Coach-written records are filled in by a background job, so they carry its state. */
const jobStatus = z.enum(["pending", "ready", "failed"]);

export const areas = ["body", "mind", "faith", "work", "people"] as const;
export const areaSchema = z.enum(areas);

export const profileSchema = z.object({
  kind: z.literal("profile"),
  name: text(80),
  /** Answer to "what type of person do I want to be in one year?" */
  identity: text(4000),
  identityDate: date,
  values: z.array(text(120)).max(12),
  calorieTarget: amount,
  sugarTarget: amount,
  proteinTarget: amount,
  weightTarget: amount,
  bodyFatTarget: z.number().min(0).max(70),
  targetPhysique: text(2000),
  /** S3 keys when deployed, data URLs in local mode. */
  photos: z.object({ current: z.string().optional(), target: z.string().optional() }),
  /** Overrides the default coach prompt, so it can evolve without a deploy. */
  coachPrompt: text(20_000).optional(),
  /** Parts still holding placeholder values. Saving a part takes it off the list. */
  demoFields: z.array(z.enum(["identity", "targets"])),
});

export const goalSchema = z.object({
  kind: z.literal("goal"),
  id,
  title: text(200),
  detail: text(2000),
  area: areaSchema,
  due: date,
  done: z.boolean(),
  demo,
});

export const questSchema = z.object({
  id,
  time,
  title: text(200),
  detail: text(1000),
  area: areaSchema,
  done: z.boolean(),
  doneAt: z.string().optional(),
  /** What to do in the first two minutes. */
  firstStep: text(200).optional(),
  /** Why this one, today, in his own life. Written by the model that planned the day. */
  why: text(300).optional(),
  minutes: z.number().min(1).max(600).optional(),
});

export const planSchema = z.object({
  kind: z.literal("plan"),
  date,
  status: jobStatus,
  focus: text(500),
  quests: z.array(questSchema).max(30),
  /** Set only when he presses "I've read this". Never assume a plan was seen. */
  acknowledgedAt: z.string().optional(),
  requestedAt: z.string().optional(),
  error: text(500).optional(),
  demo,
});

export const foodSchema = z.object({
  kind: z.literal("food"),
  id,
  date,
  time,
  name: text(200),
  brand: text(200).optional(),
  barcode: text(32).optional(),
  grams: amount.optional(),
  calories: amount,
  sugar: amount,
  protein: amount,
  carbs: amount.optional(),
  fat: amount.optional(),
  demo,
});

export const weightSchema = z.object({
  kind: z.literal("weight"),
  date,
  lb: z.number().min(40).max(1000),
  bodyFatPct: z.number().min(2).max(70).optional(),
  demo,
});

export const debriefSchema = z.object({
  kind: z.literal("debrief"),
  date,
  status: jobStatus,
  answers: z.array(z.object({ question: text(300), answer: text(4000) })).max(12),
  response: text(8000).optional(),
  adjustments: z.array(text(500)).max(8).optional(),
  acknowledgedAt: z.string().optional(),
  requestedAt: z.string().optional(),
  error: text(500).optional(),
  demo,
});

/** His response to the day's Mentality card. The card itself is in shared/readings.ts. */
export const reflectionSchema = z.object({
  kind: z.literal("reflection"),
  date,
  readingId: text(64),
  acknowledgedAt: z.string().optional(),
  text: text(4000),
  demo,
});

/** The kinds of place a section can show and a mission can ask for. See shared/places.ts. */
export const placeTypeSchema = z.enum(placeTypes);

const point = { lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) };

/** Something the AI believes about him, with the words that made it think so. */
export const insightSchema = z.object({
  kind: z.literal("insight"),
  id,
  topic: text(60),
  statement: text(300),
  section: id,
  /** Part of who he is, or something he values. */
  identity: z.boolean(),
  /** He said he wants to do it. */
  wish: z.boolean(),
  evidence: z.array(z.object({ date, quote: text(500), strong: z.boolean() })).min(1).max(20),
  verdict: z.enum(["right", "wrong"]).optional(),
  lastTalked: date.optional(),
});

export const missionSchema = z.object({
  kind: z.literal("mission"),
  id,
  title: text(120),
  reason: text(400),
  section: id,
  /** His own words that it grew from. Starter missions have none. */
  quote: text(500).optional(),
  insightId: id.optional(),
  starter: z.boolean().optional(),
  wants: placeTypeSchema.optional(),
  /** The particular kind he named, such as "Ethiopian Orthodox church". Looked up by name. */
  look: text(80).optional(),
  /** Always a real place from the map or a published event. The AI never writes one. */
  place: z.object({ name: text(200), ...point, type: placeTypeSchema.optional(), osm: text(20).optional(), address: text(300).optional() }).optional(),
  startsAt: text(40).optional(),
  endsAt: text(40).optional(),
  url: z.string().regex(/^https:\/\//).max(500).optional(),
  state: z.enum(["open", "done", "drawer", "never"]),
  pinned: z.boolean(),
  created: date,
  /** Last sign of life. Fading counts from here. */
  touched: date,
  plannedFor: date.optional(),
  doneAt: date.optional(),
  note: text(500).optional(),
  /** Written for this exact place. See shared/missions.ts. */
  firstStep: text(200).optional(),
  activity: text(400).optional(),
  minutes: z.number().min(1).max(600).optional(),
  cost: text(40).optional(),
});

export const sectionSchema = z.object({
  kind: z.literal("section"),
  id,
  name: text(24),
  icon: text(24),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  shows: z.array(placeTypeSchema).max(placeTypes.length),
  hidden: z.boolean(),
  order: z.number(),
  /**
   * Words that make a place more or less his. A section of worship places is the same
   * search for everyone; these are what make it his search. Defaulted, so sections saved
   * before they existed still load.
   */
  prefer: z.array(text(40)).max(8).default([]),
  avoid: z.array(text(40)).max(8).default([]),
  /**
   * What this part of his map is actually for, in a sentence. Without it the AI has only
   * the name to go on, so "Money" fetched banks: a place to store money, not a way to
   * make any. Defaulted, so sections saved before it still load.
   */
  intent: text(140).default(""),
});

export const personSchema = z.object({
  kind: z.literal("person"),
  id,
  name: text(60),
  time: z.array(z.object({ date, hours: z.number().min(0).max(24) })).max(400),
  goingOn: z.array(z.object({ date, text: text(300) })).max(40),
  /** How close they feel: "light" (mentioned), "medium" (hangout), "deep" (trust signal). */
  closeness: z.enum(["light", "medium", "deep"]).optional(),
  /** The last introduction the AI received: "SQ is my cousin who lives in Atlanta". */
  intro: text(300).optional(),
});

/**
 * A standing instruction he gave in his own words: "stop asking me a question every time".
 * It goes at the top of every message after, which is the only way a change of manner
 * sticks instead of fading once the chat scrolls past it.
 */
export const ruleSchema = z.object({
  kind: z.literal("rule"),
  id,
  text: text(300),
  made: date,
});

/**
 * What it made of his week, written on a Sunday evening while he's out living it.
 * Honest rather than kind: a week that went badly should read like one.
 */
export const reviewSchema = z.object({
  kind: z.literal("review"),
  /** The Sunday it was written. One per week. */
  date,
  said: text(900),
  next: z.array(text(120)).max(3),
  read: z.boolean().default(false),
});

export const talkSchema = z.object({
  kind: z.literal("talk"),
  date,
  insightId: id.optional(),
  topic: text(60).optional(),
  messages: z.array(z.object({
    role: z.enum(["me", "ai"]),
    text: text(4000),
    sources: z.array(z.object({ title: text(300), url: text(1000) })).max(6).optional(),
    searched: text(300).optional(),
  })).max(120),
});

export const worldSchema = z.object({
  kind: z.literal("world"),
  base: z.object({ label: text(200), ...point }).optional(),
  /** How far from his normal life suggestions may go: comfort, stretch, wild. */
  stretch: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  visits: z.array(z.object({ name: text(200), ...point, date })).max(1000),
});

/** One thing the AI remembers, in subject-predicate-object form. See shared/memory.ts. */
export const factSchema = z.object({
  id,
  kind: z.enum(["person", "preference", "goal", "habit", "event", "belief", "relationship"]),
  subject: text(60),
  predicate: text(60),
  object: text(300),
  confidence: z.number().min(0).max(1),
  /** His own words it came from. */
  source: text(300),
  date,
  lastSeen: date,
  timesReferenced: z.number(),
  /** What this replaced, newest last, so a change of mind stays visible. */
  was: z.array(text(300)).max(5).optional(),
});


export const memorySchema = z.object({
  kind: z.literal("memory"),
  facts: z.array(factSchema).max(300),
  /** Short notes the AI keeps in front of itself at all times, and rewrites itself. */
  // Defaulted, not required: memory saved before "avoid" existed must still load.
  core: z.object({ about: text(600), people: text(600), now: text(600), style: text(600), avoid: text(600).default("") }),
  /** Names it has already asked about. It never asks twice. */
  asked: z.array(text(60)).max(200),
  updatedAt: text(40),
});

/** One day from Apple Health, sent by the iPhone app. Anything missing was not recorded. */
export const healthSchema = z.object({
  kind: z.literal("health"),
  date,
  steps: z.number().min(0).max(200_000).optional(),
  sleepHours: z.number().min(0).max(24).optional(),
  restingHeartRate: z.number().min(20).max(250).optional(),
  heartRate: z.number().min(20).max(250).optional(),
  activeCalories: z.number().min(0).max(20_000).optional(),
  /** His own one-tap answer to "how's your battery?" 1 is low, 3 is full. */
  energy: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  workouts: z.array(z.object({ type: text(60), minutes: z.number().min(0).max(1440) })).max(20).optional(),
  syncedAt: text(40).optional(),
});

/** The quest written for each place, so no two places ever share one. */
export const ledgerSchema = z.object({
  kind: z.literal("ledger"),
  quests: z.array(z.object({
    place: text(80),
    key: text(80),
    title: text(120),
    why: text(400),
    activity: text(400),
    firstStep: text(200),
    minutes: z.number().min(1).max(600),
    cost: text(40),
    by: z.enum(["rules", "ai"]),
    date,
  })).max(400),
});

/**
 * What the AI did to his map while he was asleep. The whole app is a game played the
 * wrong way round, with the AI as the player and him as the character, and until now its
 * moves were invisible: it retired things, put new ones up, and he woke to a map that
 * had quietly changed with nothing to say so.
 */
export const nightNoteSchema = z.object({
  kind: z.literal("night"),
  date,
  /** In its own words, short enough to read standing up. */
  put: z.array(text(120)).max(4).default([]),
  took: z.array(text(120)).max(4).default([]),
});
export type NightNote = z.infer<typeof nightNoteSchema>;

export const itemSchema = z.discriminatedUnion("kind", [
  nightNoteSchema,
  profileSchema,
  goalSchema,
  planSchema,
  foodSchema,
  weightSchema,
  debriefSchema,
  reflectionSchema,
  insightSchema,
  missionSchema,
  sectionSchema,
  personSchema,
  reviewSchema,
  ruleSchema,
  talkSchema,
  worldSchema,
  memorySchema,
  healthSchema,
  ledgerSchema,
]);

export type Area = z.infer<typeof areaSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Goal = z.infer<typeof goalSchema>;
export type Quest = z.infer<typeof questSchema>;
export type Plan = z.infer<typeof planSchema>;
export type Food = z.infer<typeof foodSchema>;
export type Weight = z.infer<typeof weightSchema>;
export type Debrief = z.infer<typeof debriefSchema>;
export type Reflection = z.infer<typeof reflectionSchema>;
export type { PlaceType } from "./lists.ts";
export type Insight = z.infer<typeof insightSchema>;
export type Mission = z.infer<typeof missionSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Person = z.infer<typeof personSchema>;
export type Review = z.infer<typeof reviewSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type Talk = z.infer<typeof talkSchema>;
export type World = z.infer<typeof worldSchema>;
export type MemoryFact = z.infer<typeof factSchema>;
export type Memory = z.infer<typeof memorySchema>;
export type { CoreBlock } from "./lists.ts";
export type Health = z.infer<typeof healthSchema>;
export type Ledger = z.infer<typeof ledgerSchema>;
export type PlaceQuest = Ledger["quests"][number];
export type Item = z.infer<typeof itemSchema>;
export type Answer = Debrief["answers"][number];
export type PhotoSlot = "current" | "target";

/** Everything the app needs to draw one day. */
export interface DayState {
  date: string;
  profile: Profile | null;
  goals: Goal[];
  plan: Plan | null;
  /** Every day he has planned, so what he finished keeps counting after today. */
  plans: Plan[];
  nextPlan: Plan | null;
  foods: Food[];
  /** Last 90 days, oldest first. */
  weights: Weight[];
  debrief: Debrief | null;
  reflection: Reflection | null;
  /** The latest earlier debrief reply he has not confirmed reading. */
  unreadDebrief: Debrief | null;
  photoUrls: Partial<Record<PhotoSlot, string>>;
  insights: Insight[];
  missions: Mission[];
  /** Only the sections he changed or added. See allSections() in shared/world.ts. */
  sections: Section[];
  people: Person[];
  /** What he has told the AI to do differently, oldest first. */
  rules: Rule[];
  /** Sunday write-ups, newest last. */
  reviews: Review[];
  /** What the AI did to his map while he slept, newest last. */
  nights: NightNote[];
  talk: Talk | null;
  world: World;
  memory: Memory;
  ledger: Ledger;
  /** Last 14 days, oldest first. */
  health: Health[];
  /** What he has eaten in the last month, newest first, one entry per food. */
  recentFoods: Food[];
  /** Days in the last month on which he did something here, oldest first. */
  activeDays: string[];
}
