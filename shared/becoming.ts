// Am I actually becoming that person? Answered from the record, never from encouragement.
// A year is too long to feel, so this is the only place the app looks at the whole arc.
// Where nothing was logged it says so. Flat is a real answer, and so is "you've gone backwards".
import { addDays, daysBetween } from "./logic.ts";
import type { DayState } from "./schema.ts";
import { hoursSince } from "./world.ts";

export type Way = "toward" | "away" | "flat" | "unknown";

export interface Sign {
  label: string;
  /** What it is now, in his units. */
  value: string;
  /** How it moved, or why there's nothing to say. */
  note: string;
  way: Way;
}

export interface Becoming {
  statement: string;
  /** Days since he wrote it, and days left until the date he set. */
  daysIn: number;
  daysLeft: number;
  signs: Sign[];
  /** How many signs are moving the right way, out of the ones that know anything. */
  toward: number;
  known: number;
  /** The honest one-liner. Never praise when nothing moved. */
  verdict: string;
}

const round = (n: number) => Math.round(n * 10) / 10;
const span = (n: number, one: string) => `${round(n)} ${round(n) === 1 ? one : `${one}s`}`;

/** Compares the last fortnight with the one before it. Fortnights, because a week is mostly noise. */
function shift(now: number, before: number, unit: string): { note: string; way: Way } {
  if (now === 0 && before === 0) return { note: `Nothing logged either fortnight`, way: "unknown" };
  const change = round(now - before);
  if (change === 0) return { note: "The same as the fortnight before", way: "flat" };
  return { note: `${change > 0 ? "Up" : "Down"} ${span(Math.abs(change), unit)} on the fortnight before`, way: change > 0 ? "toward" : "away" };
}

export function becoming(day: DayState): Becoming | null {
  const p = day.profile;
  if (!p || !p.identity.trim() || p.demoFields.includes("identity")) return null;

  const start = p.identityDate ? addDays(p.identityDate, -365) : day.date;
  const daysIn = Math.max(0, daysBetween(start, day.date));
  const daysLeft = Math.max(0, daysBetween(day.date, p.identityDate));

  const signs: Sign[] = [];

  // Quests are the unit of the day and the thing he actually does, so this is the sign
  // with the most behind it. It was missing entirely, which meant a month of finished
  // days could sit in the record while this page said nothing had moved.
  const quests = (days: number, back = 0) => day.plans
    .flatMap((p) => p.quests)
    .filter((q) => q.done && q.doneAt
      && q.doneAt.slice(0, 10) > addDays(day.date, -days - back)
      && q.doneAt.slice(0, 10) <= addDays(day.date, -back)).length;
  const questsNow = quests(14);
  signs.push({ label: "Quests finished", value: `${questsNow}`, ...shift(questsNow, quests(14, 14), "quest") });

  // Goals are the only thing he writes down as a promise to himself.
  const done = day.goals.filter((g) => g.done && !g.demo).length;
  const all = day.goals.filter((g) => !g.demo).length;
  signs.push(all === 0
    ? { label: "Goals finished", value: "–", note: "No goals set yet, so there's nothing to finish", way: "unknown" }
    : { label: "Goals finished", value: `${done} of ${all}`, note: done ? `${all - done} still open` : "None closed out yet", way: done ? "toward" : all > 2 ? "away" : "flat" });

  // Weight only counts against a target he set himself.
  const weights = day.weights.filter((w) => !w.demo);
  const last = weights.at(-1);
  const first = weights.find((w) => w !== last && daysBetween(w.date, last?.date ?? day.date) >= 14);
  if (p.weightTarget && last) {
    const gap = Math.abs(last.lb - p.weightTarget);
    const moved = first ? round(Math.abs(first.lb - p.weightTarget) - gap) : 0;
    signs.push({
      label: "Weight", value: `${last.lb} lb`,
      note: !first ? `${round(gap)} lb from target, and nothing to compare it with yet`
        : moved > 0 ? `${round(moved)} lb closer than a fortnight ago` : moved < 0 ? `${round(-moved)} lb further than a fortnight ago` : "Level with a fortnight ago",
      way: !first ? "unknown" : moved > 0 ? "toward" : moved < 0 ? "away" : "flat",
    });
  } else if (last) {
    signs.push({ label: "Weight", value: `${last.lb} lb`, note: "No target set, so there's no direction to this", way: "unknown" });
  } else {
    signs.push({ label: "Weight", value: "–", note: "Never logged", way: "unknown" });
  }

  // Time with people, because the Lamp says this is what he says he cares about.
  const hours = (days: number, back = 0) => day.people
    .reduce((n, x) => n + hoursSince(x, addDays(day.date, -back), days), 0);
  const peopleNow = hours(14);
  signs.push({ label: "Time with people", value: span(peopleNow, "hour"), ...shift(peopleNow, hours(14, 14), "hour") });

  // Missions are the only thing that gets him out of the room.
  const doneIn = (days: number, back = 0) => day.missions.filter((m) => m.state === "done" && m.doneAt
    && m.doneAt.slice(0, 10) > addDays(day.date, -days - back) && m.doneAt.slice(0, 10) <= addDays(day.date, -back)).length;
  const outNow = doneIn(14);
  signs.push({ label: "Places you went", value: `${outNow}`, ...shift(outNow, doneIn(14, 14), "place") });

  // Showing up at all. This one can never count against him: a gap here dims nothing,
  // and telling someone their absence is "moving away" is the guilt this app refuses to use.
  const showed = day.activeDays.filter((d) => d > addDays(day.date, -14)).length;
  signs.push({
    label: "Days you showed up", value: `${showed} of 14`,
    note: showed === 0 ? "Nothing logged yet" : showed >= 12 ? "Nearly every day" : showed >= 7 ? "About half the days" : `${showed === 1 ? "One day" : "A few days"}, which is more than none`,
    way: showed >= 7 ? "toward" : showed === 0 ? "unknown" : "flat",
  });

  const known = signs.filter((s) => s.way !== "unknown").length;
  const toward = signs.filter((s) => s.way === "toward").length;
  const away = signs.filter((s) => s.way === "away").length;

  const verdict = known === 0
    ? "There isn't enough on record yet to say. Log a few days and this will have something to tell you."
    : toward === 0 && away === 0 ? "Everything measurable is holding level. Not worse, not closer."
      : away > toward ? `More is sliding than moving: ${away} of ${known} went the wrong way this fortnight. That's worth looking at, not worth a speech.`
        : toward >= known ? "Everything that can be measured moved the right way this fortnight."
          : `${toward} of ${known} moved the right way this fortnight.`;

  return { statement: p.identity.trim(), daysIn, daysLeft, signs, toward, known, verdict };
}
