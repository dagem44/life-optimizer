// What he has actually finished.
//
// He asked where he could see this and the answer was nowhere: the app knew every quest
// he'd ticked and every place he'd been, and showed him none of it. A game with no record
// of what you did is a to-do list with better lighting.
//
// It counts what happened and nothing else. No streaks, because a streak turns one missed
// day into a reason to stop; no percentages, because 40% done is a worse sentence than
// "eleven things".
import type { DayState } from "./schema.ts";
import { progress } from "./world.ts";

export interface Record_ {
  level: number;
  xp: number;
  next: number;
  /** Days he planned and finished at least one thing. Not a streak: a count. */
  showedUp: number;
  quests: number;
  thisWeek: number;
  goals: { title: string; area: string }[];
  went: { title: string; place: string; date: string }[];
  since: string | null;
}

const within = (then: string, now: string, days: number) =>
  (Date.parse(now) - Date.parse(then)) / 86_400_000 < days && then <= now;

export function record(day: DayState): Record_ {
  const { level, xp, next } = progress(day.missions, day.plans);
  const finished = day.plans.flatMap((p) => p.quests.filter((q) => q.done && q.doneAt).map(() => p.date));
  return {
    level, xp, next,
    showedUp: new Set(finished).size,
    quests: finished.length,
    thisWeek: finished.filter((d) => within(d, day.date, 7)).length,
    goals: day.goals.filter((g) => g.done).map((g) => ({ title: g.title, area: g.area })),
    went: day.missions
      .filter((m) => m.state === "done")
      .slice(-12)
      .reverse()
      .map((m) => ({ title: m.title, place: m.place?.name ?? "", date: m.touched })),
    since: [...day.plans].sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? null,
  };
}

/** True when there's nothing yet, so the page can say so instead of showing five zeroes. */
export const blank = (r: Record_) => !r.quests && !r.goals.length && !r.went.length;
