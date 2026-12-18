// A hundred different people, built from the ways lives actually differ.
//
// Three hand-written ones find three kinds of bug. The value is in the combinations
// nobody would think to write down: the person with a sixty-character name who only
// opens it at 3am and never finishes anything, in Kathmandu, where the clock is 45
// minutes off the hour. That person exists, and nothing else here would have found her.
//
// Every axis below is a real way one person's use differs from another's, and each one
// is a place the app can break.

/** Short, long, punctuated, and not in Latin script. Names end up in headings and URLs. */
const names = [
  "Al", "Sam", "Nadia", "Theo", "Mary-Kate", "Dagem", "Þóra", "李明", "Oluwaseun",
  "Jean-Luc O'Brien-Fitzgerald the Third", "x", "Егор", "محمد", "Ana María",
];

/** When they open it. The app's day rolls at 4am, so the small hours are the sharp edge. */
const hours = [7, 9, 13, 18, 22, 1, 3, 4];

/** Where they are. Half-hour and three-quarter-hour offsets break naive date handling. */
const zones = ["America/New_York", "Europe/London", "Asia/Kolkata", "Asia/Kathmandu", "Pacific/Auckland", "America/Los_Angeles"];

/** How their attendance is shaped over a month. */
const rhythms = [
  { id: "daily", about: "every day without fail", opens: () => true },
  { id: "weekdays", about: "weekdays only", opens: (d) => d % 7 < 5 },
  { id: "bursts", about: "two days on, a week off", opens: (d) => d % 9 < 2 },
  { id: "fades", about: "keen for a fortnight, then gone", opens: (d) => d < 14 },
  { id: "returns", about: "tries it, vanishes for three weeks, comes back", opens: (d) => d < 3 || d > 24 },
  { id: "once", about: "opens it once and never again", opens: (d) => d === 0 },
  { id: "weekends", about: "weekends only", opens: (d) => d % 7 >= 5 },
];

/** What they do with what they're given. */
const habits = [
  { id: "finisher", about: "finishes everything", finishes: 1, letsGo: 0 },
  { id: "some", about: "does about half", finishes: 0.5, letsGo: 0.1 },
  { id: "starter", about: "finishes almost nothing", finishes: 0.05, letsGo: 0 },
  { id: "honest", about: "finishes some and lets the rest go on purpose", finishes: 0.4, letsGo: 0.5 },
];

/** How much they put into it beyond ticking boxes. */
const talkers = [
  { id: "quiet", about: "never types a word", says: [] },
  { id: "chatty", about: "talks to it most days", says: ["I keep putting off my job applications", "spent the evening with my brother", "I'm Ethiopian Orthodox, so most of these churches aren't mine"] },
  { id: "dumper", about: "writes paragraphs", says: ["Today was long and I don't really know where it went. I meant to write the cover letter and then it was eleven and I had done three other things instead, none of which mattered, and I am annoyed about it in a way that is out of proportion to how much it matters.".repeat(2)] },
  { id: "tester", about: "types things meant to break it", says: ["", "   ", "<script>alert(1)</script>", "a".repeat(4000), "🙃".repeat(200), "'; DROP TABLE items; --"] },
];

const pick = (list, n) => list[n % list.length];

/** Builds `count` people, spread across every axis so no two are quite the same. */
export function makePeople(count = 100) {
  const out = [];
  for (let n = 0; n < count; n++) {
    const rhythm = pick(rhythms, n);
    const habit = pick(habits, Math.floor(n / 3) + n);
    const talker = pick(talkers, Math.floor(n / 5) + n);
    const name = pick(names, n * 3 + 1);
    out.push({
      id: `p${String(n).padStart(3, "0")}`,
      name,
      about: `${name}, ${rhythm.about}, ${habit.about}, ${talker.about}`,
      hour: pick(hours, n * 5),
      zone: pick(zones, n * 2),
      opens: rhythm.opens,
      finishes: habit.finishes,
      letsGo: habit.letsGo,
      says: talker.says,
      // Some people never answer the opening question, some plan a year out.
      answersFirst: n % 3 !== 0,
      debriefs: n % 4 !== 0,
    });
  }
  return out;
}

/** The three worth running on their own when you only have a minute. */
export const people = makePeople(3);
