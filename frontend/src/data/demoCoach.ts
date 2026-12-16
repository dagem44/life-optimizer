// Stands in for the AI in local demo mode. Fixed rules, no model: it only shows
// the shape of a real reply. The real one is infra/lambda/coach.ts.
import { demoQuests } from "../../../shared/demo.ts";
import { totals } from "../../../shared/logic.ts";
import type { DayState, Debrief, Plan } from "../../../shared/schema.ts";

export function demoPlan(date: string, focus: string): Plan {
  return {
    kind: "plan",
    date,
    status: "ready",
    focus,
    quests: demoQuests().map((q) => ({ ...q, done: false })),
    demo: true,
  };
}

export function demoDebrief(day: DayState): Pick<Debrief, "response" | "adjustments"> & { focus: string } {
  const eaten = totals(day.foods);
  const quests = day.plan?.quests ?? [];
  const done = quests.filter((q) => q.done).length;
  const missed = quests.find((q) => !q.done && q.area !== "people");
  const limit = day.profile?.sugarTarget ?? 0;
  const overSugar = limit > 0 && eaten.sugar > limit;

  const lines = [
    "This is a canned demo reply. The real coach answers once the app is connected to AWS.",
    quests.length ? `You finished ${done} of ${quests.length} quests.` : "There was no plan today, so there's nothing to score.",
    day.foods.length
      ? `You logged ${eaten.calories.toLocaleString("en-US")} calories, ${eaten.sugar} g of sugar and ${eaten.protein} g of protein.`
      : "You didn't log any food, so I can't judge the day's eating.",
    overSugar
      ? `That puts sugar ${Math.round(eaten.sugar - limit)} g over your limit.`
      : limit > 0 && day.foods.length
        ? `Sugar stayed inside your ${limit} g limit.`
        : "",
  ];
  const adjustments = [
    overSugar ? "First food of the day is protein, with no sweet drink" : "Food plan stays the same",
    missed ? `"${missed.title}" comes back tomorrow` : "Training load goes up slightly",
  ];
  return {
    response: lines.filter(Boolean).join(" "),
    adjustments,
    focus: overSugar ? "Keep sugar under your limit by lunch." : "Repeat what worked today, starting with the first hour.",
  };
}
