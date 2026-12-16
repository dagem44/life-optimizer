// Daily Mentality cards: one passage, one real study, and the question where they
// meet. Scripture is KJV (public domain). Hand-written on purpose: an AI asked for
// papers can invent them, so add cards here after checking the source yourself.
export interface Reading {
  id: string;
  title: string;
  passage: { ref: string; text: string };
  faith: string;
  study: { finding: string; citation: string; url: string };
  connection: string;
  question: string;
}

export const readings: Reading[] = [
  {
    id: "stillness",
    title: "Your brain never goes quiet. Who gets the silence?",
    passage: { ref: "Psalm 46:10", text: "Be still, and know that I am God." },
    faith: "The psalm is set in the middle of earthquakes and war. The stillness comes first, before anything is fixed.",
    study: {
      finding:
        "When people lie in a scanner doing nothing, a set of brain regions stays busy and then quiets down when a task starts. Researchers called it the brain's default mode. Later work tied it to memory, imagining the future and thinking about yourself.",
      citation: "Raichle et al., 2001, PNAS: A default mode of brain function",
      url: "https://doi.org/10.1073/pnas.98.2.676",
    },
    connection:
      "Left alone, the mind doesn't rest; it wanders, often back to you. The psalm doesn't ask for an empty mind. It gives the quiet mind somewhere to look.",
    question: "When it's quiet, where does your mind go first? What does that tell you about what you trust?",
  },
  {
    id: "habits",
    title: "Faithful in little, for about 66 days",
    passage: { ref: "Luke 16:10", text: "He that is faithful in that which is least is faithful also in much." },
    faith: "Jesus treats the small thing as the real test, not as practice for it.",
    study: {
      finding:
        "Researchers followed 96 people building one small daily habit. Reaching near-automatic took a median of 66 days, with a huge spread from 18 to 254. Missing a single day made no meaningful difference.",
      citation: "Lally et al., 2010, European Journal of Social Psychology: How are habits formed",
      url: "https://doi.org/10.1002/ejsp.674",
    },
    connection: "Both say the same surprising thing: the size of the act matters less than returning to it. And both leave room for the day you fail.",
    question: "What is one small thing you'd be embarrassed to call a goal, but that would change you if you did it for 66 days?",
  },
  {
    id: "heavens",
    title: "A sound that travelled over a billion years",
    passage: { ref: "Psalm 19:1", text: "The heavens declare the glory of God; and the firmament sheweth his handywork." },
    faith: "David says the sky is already speaking. The question is whether anyone is listening.",
    study: {
      finding:
        "In 2015 two detectors felt space itself stretch by far less than the width of a proton. It came from two black holes that merged more than a billion light-years away. The signal lasted about a fifth of a second.",
      citation: "Abbott et al. (LIGO and Virgo), 2016, Physical Review Letters: Observation of gravitational waves from a binary black hole merger",
      url: "https://doi.org/10.1103/PhysRevLett.116.061102",
    },
    connection: "That wave was on its way to us before there were people to notice it. It took a century of patient work to be able to hear it.",
    question: "What might God have been saying to you for a long time that you haven't built the patience to hear?",
  },
  {
    id: "temple",
    title: "Training your body changes your mind",
    passage: { ref: "1 Corinthians 6:19", text: "Know ye not that your body is the temple of the Holy Ghost which is in you?" },
    faith: "Paul doesn't treat the body as a shell for the soul. He calls it a place where God lives.",
    study: {
      finding:
        "In a one-year trial, 120 older adults either walked three days a week or stretched. The walkers' hippocampus, a region central to memory, grew by about 2%. In the stretching group it shrank slightly.",
      citation: "Erickson et al., 2011, PNAS: Exercise training increases size of hippocampus and improves memory",
      url: "https://doi.org/10.1073/pnas.1015950108",
    },
    connection: "The study was in older adults, so don't stretch it too far. But it points the same way Paul does: how you treat your body isn't separate from who you become.",
    question: "If you trained today as care for something holy, rather than to fix something you dislike, what would you do differently?",
  },
  {
    id: "renewing",
    title: "What you practice, your brain makes room for",
    passage: { ref: "Romans 12:2", text: "Be ye transformed by the renewing of your mind." },
    faith: "Renewing is written as something ongoing. You are being shaped either way; Paul asks by what.",
    study: {
      finding:
        "London taxi drivers spend years memorizing the city's streets. Scans showed the back part of their hippocampus was larger than in other people, and larger still in those who had driven longer.",
      citation: "Maguire et al., 2000, PNAS: Navigation-related structural change in the hippocampi of taxi drivers",
      url: "https://doi.org/10.1073/pnas.070039597",
    },
    connection: "Repeated attention seems to leave a physical mark. Years of a city map did that. So might years of prayer, or years of scrolling.",
    question: "What did you rehearse most this week? Would you choose to have it built into you?",
  },
  {
    id: "rest",
    title: "Rest is when the work gets cleaned up",
    passage: { ref: "Mark 2:27", text: "The sabbath was made for man, and not man for the sabbath." },
    faith: "Jesus calls rest a gift made for you, not a test you pass.",
    study: {
      finding:
        "In mice, the space between brain cells grew by about 60% during sleep, letting fluid wash out waste that builds up while awake. How closely this matches human sleep is still being studied.",
      citation: "Xie et al., 2013, Science: Sleep drives metabolite clearance from the adult brain",
      url: "https://doi.org/10.1126/science.1241224",
    },
    connection: "Stopping can look like falling behind. Here it looks like the part of the day that makes the next one possible.",
    question: "What are you afraid would happen if you fully stopped for one day?",
  },
  {
    id: "gratitude",
    title: "Counting blessings, tested",
    passage: { ref: "1 Thessalonians 5:18", text: "In every thing give thanks." },
    faith: "Paul says in everything, not for everything. He had been beaten and jailed, and he still wrote it.",
    study: {
      finding:
        "People who wrote down things they were grateful for each week rated their lives better than people who wrote down hassles. They also reported exercising more.",
      citation: "Emmons and McCullough, 2003, Journal of Personality and Social Psychology: Counting blessings versus burdens",
      url: "https://doi.org/10.1037/0022-3514.84.2.377",
    },
    connection: "The week was roughly the same for both groups. What they were asked to notice in it was different.",
    question: "Name three specific things from the last 24 hours. Which one did you almost miss?",
  },
];

/** Same card all day, a new one tomorrow. */
export function readingFor(date: string): Reading {
  const day = Math.floor(Date.parse(`${date}T12:00:00Z`) / 86_400_000);
  return readings[day % readings.length]!;
}
