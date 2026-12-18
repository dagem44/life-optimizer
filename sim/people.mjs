// Who we put through the app.
//
// Not "a lazy user" and "a good user": that framing only ever proves the app rewards
// diligence. These are three honest shapes of a life, and the app has to be worth
// opening for all of them. The one who disappears for nine days and comes back is the
// one most apps quietly punish, which is why she's here.
export const people = [
  {
    id: "steady",
    name: "Sam",
    about: "Opens it most mornings, does two or three things, answers at night.",
    opens: () => true,
    finishes: 0.6,
    debriefs: true,
  },
  {
    id: "patchy",
    name: "Nadia",
    about: "Disappears for a week at a time, comes back meaning it.",
    // Away for stretches, then a few days running.
    opens: (day) => day % 9 < 2,
    finishes: 0.3,
    debriefs: false,
  },
  {
    id: "keen",
    name: "Theo",
    about: "Opens it five times a day and finishes everything, for about a fortnight.",
    opens: (day) => day < 16,
    finishes: 1,
    debriefs: true,
  },
];
