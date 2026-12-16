// Placeholder data so the app has something to show on first open. None of it
// is real: every record carries demo: true (the profile lists demoFields), and the app labels it.
import { addDays } from "./logic.ts";
import type { Area, Food, Goal, Item, Quest, Weight } from "./schema.ts";

const quest = (time: string, area: Area, title: string, detail: string, done = false): Quest => ({
  id: `q${time.replace(":", "")}`,
  time,
  area,
  title,
  detail,
  done,
});

export function demoQuests(): Quest[] {
  return [
    quest("06:30", "body", "Get up and drink 16 oz of water", "Feet on the floor before you touch your phone.", true),
    quest("06:40", "body", "Weigh in and log it", "Before food, after the bathroom. Same conditions every day.", true),
    quest("06:50", "faith", "Read today's card, then pray for 10 minutes", "It's on the Mentality page. Write one sentence back."),
    quest("07:30", "body", "Eat breakfast: 35 g of protein", "Greek yogurt, eggs or a shake. Scan whatever you use."),
    quest("09:00", "work", "90 minutes on your hardest task", "Phone in another room. Choose the task before you sit down."),
    quest("12:30", "body", "Lunch, then a 15-minute walk", "Leave the sweet drink out. That's most of today's sugar room."),
    quest("17:30", "body", "Upper body session: 55 minutes", "Bench, row, overhead press, pull-ups. 3 sets each. Add 5 lb to bench if all 3 sets were clean last time."),
    quest("19:30", "mind", "Watch one lecture and write down 3 ideas", "Search: \"how memory works lecture\". Stop after one."),
    quest("20:30", "people", "Call someone you haven't spoken to this week", "Ten minutes counts."),
    quest("21:30", "mind", "Debrief with the coach", "It takes about 4 minutes and builds tomorrow's plan."),
    quest("22:30", "body", "Lights out", "Eight hours before tomorrow's 6:30 start."),
  ];
}

export function demoItems(today: string): Item[] {
  const goal = (id: string, days: number, area: Area, title: string, detail: string, done = false): Goal => ({
    kind: "goal", id, title, detail, area, due: addDays(today, days), done, demo: true,
  });
  const food = (id: string, time: string, name: string, n: [number, number, number, number, number]): Food => ({
    kind: "food", id, date: today, time, name,
    calories: n[0], sugar: n[1], protein: n[2], carbs: n[3], fat: n[4], demo: true,
  });

  // Six weeks of weigh-ins drifting from about 189 lb to 184 lb, with daily noise and gaps.
  const noise = [0.6, -0.4, 0.9, 0.1, -0.7, 0.4, -0.2, 0.8, -0.5, 0.2];
  const weights: Weight[] = [];
  for (let ago = 42; ago >= 1; ago--) {
    if (ago % 6 === 4) continue;
    weights.push({
      kind: "weight",
      date: addDays(today, -ago),
      lb: Math.round((184 + (ago / 42) * 5 + noise[ago % noise.length]!) * 10) / 10,
      ...(ago % 7 === 1 ? { bodyFatPct: Math.round((19 + (ago / 42) * 1.5) * 10) / 10 } : {}),
      demo: true,
    });
  }

  return [
    {
      kind: "profile",
      name: "",
      identity:
        "Example: I am someone who keeps their word. I'm strong and rested, I read every day, and I finish the work I start without being chased.",
      identityDate: addDays(today, 365),
      values: ["Faith", "Discipline", "Growth"],
      calorieTarget: 2300,
      sugarTarget: 40,
      proteinTarget: 170,
      weightTarget: 174,
      bodyFatTarget: 13,
      targetPhysique: "Example: lean and athletic, with visible abs, broader shoulders and a stronger back.",
      photos: {},
      demoFields: ["identity", "targets"],
    },
    goal("demo-g1", 14, "body", "Log every meal for 14 days in a row", "No judging the food yet. Get an honest picture first."),
    goal("demo-g2", 45, "faith", "Finish the Gospel of John", "One chapter every other day, with one sentence written about each."),
    goal("demo-g3", 90, "body", "Reach 179 lb and bench 185 lb for 5", "Four sessions a week, 170 g of protein a day."),
    goal("demo-g4", 180, "mind", "Read 8 books and explain each one to a friend", "If you can't explain it, it doesn't count."),
    goal("demo-g5", 270, "work", "Ship one project that strangers use", "Small is fine. Finished matters."),
    goal("demo-g6", 365, "body", "Reach 174 lb at about 13% body fat", "Take the photo in the same light as the first one."),
    {
      kind: "plan",
      date: today,
      status: "ready",
      focus: "Win the morning, then protect your sugar budget at lunch. Everything else today is easier if those two land.",
      quests: demoQuests(),
      demo: true,
    },
    ...weights,
    food("demo-f1", "07:35", "Greek yogurt with berries and honey", [310, 24, 28, 38, 6]),
    food("demo-f2", "10:15", "Cold brew, splash of milk", [35, 3, 2, 3, 1]),
    food("demo-f3", "12:40", "Chicken burrito bowl", [720, 6, 48, 74, 24]),
    {
      kind: "debrief",
      date: addDays(today, -1),
      status: "ready",
      answers: [
        { question: "How did training go?", answer: "Example answer: did the legs session but cut the last two sets." },
        { question: "What got in the way today?", answer: "Example answer: stayed up too late, so the morning was slow." },
      ],
      response:
        "Example reply: you trained on a bad night's sleep, and that counts. But the late night cost you the morning, and the morning is where most of your plan sits. I'm moving lights out 30 minutes earlier and leaving training volume where it is until your sleep is steady.",
      adjustments: ["Lights out moves to 10:30 PM", "Protein moves earlier: 35 g at breakfast"],
      demo: true,
    },
  ];
}
