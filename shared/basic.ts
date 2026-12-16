// A small brain with no model behind it. It answers when no AI can be reached: on the
// hosted site, on the phone, or when Ollama is off. It follows rules, says so, and still
// remembers people, judges closeness from what they did, and grows missions from his words.
import { activityOf, closenessOf, introOf, namesIn, retrieve } from "./memory.ts";
import type { NoticedPerson } from "./mind.ts";
import type { DayState, PlaceType } from "./schema.ts";
import type { Noticed } from "./world.ts";

const pick = <T>(list: readonly T[], seed: string, not: string[] = []): T => {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  for (let i = 0; i < list.length; i++) {
    const x = list[(h + i) % list.length]!;
    if (!not.some((n) => n.includes(String(x)))) return x;
  }
  return list[h % list.length]!;
};

const moods: [RegExp, string[], string[]][] = [
  [/\b(stressed|overwhelm\w*|anxious|anxiety|panick\w*|too much|behind on)\b/i,
    ["That's a lot sitting on you at once.", "Sounds like everything is asking for you at the same time."],
    ["If only one of those things got handled today, which one would let you breathe?", "What's the smallest piece of it you could finish in five minutes?"]],
  [/\b(tired|exhausted|drained|no energy|burn(?:ed|t) out|didn'?t sleep)\b/i,
    ["Running on empty changes how everything looks.", "Tired makes every problem look bigger than it is."],
    ["Is it sleep, or is something else wearing you down?", "What would rest look like tonight, for real?"]],
  [/\b(sad|lonely|alone|hurt|heartbroken|miss (?:him|her|them|my|home)|depressed|down lately)\b/i,
    ["I'm glad you said that out loud.", "That's heavy, and it makes sense that it's on you."],
    ["When did it start feeling like this?", "Who in your life knows you're carrying it?"]],
  [/\b(angry|mad|pissed|annoyed|frustrated|disrespect\w*|unfair)\b/i,
    ["That would get under my skin too, if I had any.", "Something you care about got stepped on there."],
    ["What did they cross, exactly?", "What did you want to say that you didn't?"]],
  [/\b(happy|proud|excited|grateful|blessed|thankful|finally|won|passed|got the|nailed|best day)\b/i,
    ["That's a real one. Let it land for a second.", "Good. You don't say that often, so I'm writing it down."],
    ["What did you do that made it happen?", "Who do you want to tell first?"]],
  [/\b(god|church|pray\w*|faith|bible|jesus|worship|scripture|sermon)\b/i,
    ["You went straight to what's under everything else.", "That part of you shows up a lot."],
    ["What has God felt like lately, close or quiet?", "What do you wish you understood better about it?"]],
  [/\b(job|interview|resume|applied|applications?|recruiter|internship|career|offer)\b/i,
    ["The hunt tests patience more than skill.", "Every one of those is a door you knocked on."],
    ["Which of those would you take tomorrow if they called?", "What's the one application that scares you a little?"]],
  [/\b(gym|workout|lift\w*|bench|squat|run|ran|cardio|weight|sore)\b/i,
    ["You showed up for your body.", "That's a rep for the person you're building."],
    ["How did it feel compared to last week?", "What part of it do you still avoid?"]],
  [/\b(money|broke|rent|bills?|debt|saving|paycheck)\b/i,
    ["Money is loud when it's tight.", "That one sits in the back of everything."],
    ["What number would let you stop thinking about it?", "What's the next bill that worries you?"]],
  [/\b(scroll\w*|tiktok|procrastinat\w*|wasted|lazy|distracted|focus|adhd|can'?t start)\b/i,
    ["Starting is the hard part. Doing it is usually easier.", "That isn't laziness. It's a start button that sticks."],
    ["What's the first thirty seconds of the thing you're avoiding?", "What were you supposed to be doing when it grabbed you?"]],
];
const open = [
  "What part of that is still on your mind?", "What made today the day that came up?", "What would you want to be different next time?", "What does that say about what matters to you right now?",
  "Who else was part of that?", "What did you notice about yourself in it?", "If that happened again tomorrow, would you want it to?",
];

const did = (text: string) => {
  const a = activityOf(text);
  if (/pack|mov/i.test(a)) return "You only help someone pack when you'd show up for them.";
  if (/hospital|funeral|cried|prayed/i.test(text)) return "People don't let just anyone in for that.";
  if (/ate|lunch|dinner|coffee|cook/i.test(text)) return "Food with someone counts for more than it looks.";
  if (/played|gym|worked out|hoop|ball/i.test(text)) return "Moving with someone is its own kind of talking.";
  return "";
};

export function basicReply(said: string, day: DayState, history: { role: "me" | "ai"; text: string }[], strangers: string[]): string {
  const mine = history.filter((m) => m.role === "ai").map((m) => m.text);
  const names = namesIn(said);
  const about = did(said);
  if (strangers.length) {
    const name = strangers[0]!;
    return `${about || (closenessOf(said) === "light" ? "New name to me." : "Time with someone is never nothing.")} Who's ${name} to you?`;
  }
  const last = mine.at(-1) ?? "";
  const asked = day.people.find((p) => new RegExp(`who(?:'|’)?s? (?:is )?${p.name}`, "i").test(last));
  const intro = asked && introOf(said, asked.name, true);
  if (asked && intro) {
    const shared = day.memory.facts.find((f) => f.subject === asked.name && f.predicate === "did with user");
    return `Got it, your ${intro}. I'll remember that${shared ? `, and that you ${shared.object.replace(/\b(him|her|them)\b/, asked.name)}` : ""}. ${pick([`What's ${asked.name} like when nobody's watching?`, `What do you two talk about when it gets real?`, `How long has ${asked.name} been in your corner?`], said, mine)}`;
  }
  const known = names.map((n) => day.people.find((p) => p.name.toLowerCase() === n.toLowerCase())).find((p) => p?.intro || p?.goingOn.length);
  if (known) {
    const news = known.goingOn.at(-1)?.text;
    return `${about || `${known.name} again. ${known.closeness === "deep" ? "That's one of your close ones." : "They keep coming up."}`} ${news ? `Last I heard: ${news.replace(/[.]+$/, "")}. How is that going?` : pick([`How was ${known.name} doing?`, `What did you two get into that you'll remember?`], said, mine)}`;
  }
  if (/^\s*(?:hi|hey|hello|yo|sup|good (?:morning|evening))\b.{0,20}$/i.test(said)) return pick(["Hey. What's the one thing on your mind right now?", "I'm here. What happened today that you'd tell a friend?"], `${said}${mine.length}`, mine);
  if (/\?\s*$/.test(said)) return "I can't look that up right now, because no AI model is connected and I won't guess. What made you wonder about it?";
  const mood = moods.find(([re]) => re.test(said));
  const back = retrieve(day.memory, said, day.date, 1).find((f) => f.predicate !== "did with user" && f.subject === "user" && f.date < day.date);
  const echo = back ? ` It reminds me you ${back.predicate} ${back.object}.` : "";
  const fresh = (list: readonly string[]) => list.filter((x) => !mine.some((m) => m.includes(x)));
  // Out of things to say about this mood: go wider instead of saying the same thing again.
  if (mood && fresh(mood[2]).length) return `${pick(fresh(mood[1]).length ? mood[1] : ["I'm still with you on this."], said, mine)}${echo} ${pick(mood[2], said, mine)}`;
  return `${about || pick(["I hear you.", "Okay, I'm with you.", "Noted, and not just as data."], said, mine)}${echo} ${pick(open, said + mine.length, mine)}`;
}

// ---------- Noticing ----------

const wantsPlace: [RegExp, PlaceType, string, string][] = [
  [/\b(church|worship|pray(?:ed|er|ing|s)?|faith|god|mass|bible)\b/i, "worship", "values", "Sit in on a service you've never tried"],
  [/\b(gym|lift|workout|box(?:ing)?|fitness|stronger|muscle|shape)\b/i, "gym", "body", "Walk in and ask for a trial session"],
  [/\b(basketball|hoop|tennis|soccer|pickleball)\b/i, "courts", "body", "Show up at an open court"],
  [/\b(climb\w*)\b/i, "climbing", "body", "Try one beginner wall"],
  [/\b(swim\w*)\b/i, "pool", "body", "Get in the water once"],
  [/\b(read\w*|books?|study|learn)\b/i, "library", "mind", "Find a seat and read ten pages"],
  [/\b(art|paint\w*|draw\w*|photograph\w*)\b/i, "gallery", "explore", "See one piece up close"],
  [/\b(museum|history)\b/i, "museum", "mind", "Pick one room and learn it"],
  [/\b(music|concert|guitar|piano|sing\w*)\b/i, "music", "explore", "Hear someone play live"],
  [/\b(nature|outside|walk\w*|peace|quiet|fresh air|hik\w*)\b/i, "park", "recharge", "Walk somewhere green without headphones"],
  [/\b(cook\w*|food|cuisine|restaurant)\b/i, "food", "people", "Try a dish you can't pronounce"],
  [/\b(job|career|business|startup|money|network\w*)\b/i, "work", "come-up", "Work from a room full of builders"],
  [/\b(thrift\w*|clothes|style|fashion)\b/i, "thrift", "come-up", "Hunt for one good piece"],
  [/\b(volunteer\w*|community|give back|serve|friends)\b/i, "community", "people", "Ask what they need this week"],
  [/\b(movie|film)\b/i, "cinema", "explore", "See something you know nothing about"],
];

/**
 * "What should I do?" has a real answer here: the app already plans his day. It says the one next
 * thing, with its first move. Null when he's asking about something else.
 */
export function nextMove(said: string, day: DayState): string | null {
  const ask = /^(?:(?:so|ok|okay|and|then|but|idk),? )*(?:what (?:should|do|can) i (?:even )?(?:do|start with|work on)|what(?:'|’)?s next|what now|where do i start)(?: (?:first|next|now|then|today|tonight|tomorrow|this morning|right now))*[\s?.!]*$/i;
  if (!ask.test(said.trim())) return null;
  const tomorrow = /tomorrow/i.test(said);
  const quest = tomorrow
    ? day.nextPlan?.quests.find((q) => !q.done) ?? day.plan?.quests.find((q) => !/breakfast|lunch|dinner|lights out|sleep/i.test(q.title))
    : day.plan?.quests.find((q) => !q.done);
  const goal = day.goals.find((g) => !g.done);
  const lower = (t: string) => t.replace(/[.\s]+$/, "");
  if (quest) return `${tomorrow ? "Tomorrow, one thing first" : "One thing"}: ${lower(quest.title)}.${quest.firstStep ? ` Start with this: ${lower(quest.firstStep)}.` : ""} What could get in the way of that?`;
  if (goal) return `${tomorrow ? "Tomorrow" : "Right now"}, give “${goal.title}” ten minutes. Open whatever it lives in and look at it, nothing more. What could get in the way of that?`;
  return "Nothing's planned yet, so pick it by feel: the thing you've been putting off the longest. What is it?";
}

/** One true observation about what he said, if there's a good one he hasn't heard yet. */
export function observe(said: string, heard: string[]): string {
  const about = did(said) || pick(moods.find(([re]) => re.test(said))?.[1] ?? [""], said, heard);
  return heard.some((h) => about && h.includes(about)) ? "" : about;
}

/** Where plain words belong, when they name something clear. */
export function sectionOf(said: string): { topic: string; section: string } | null {
  const hit = wantsPlace.find(([re]) => re.test(said));
  if (!hit) return null;
  const word = hit[1] === "worship" ? "faith" : hit[0].exec(said)![0].toLowerCase();
  return { topic: word[0]!.toUpperCase() + word.slice(1), section: hit[2] };
}

/** Wants, beliefs and worries said in plain words. No model, so it only takes the clear ones. */
export function basicNotice(said: string): { noticed: Noticed[]; people: NoticedPerson[] } {
  const noticed: Noticed[] = [];
  for (const sentence of said.split(/(?<=[.!?])\s+|\n+/)) {
    const wish = /\b(?:i (?:really |just |kinda |still )*(?:want|wanna|need|would love|'d love|wish i could|plan) (?:to )?|i'?m trying to |i should (?:really )?(?:try|start|get) )(.{4,90})/i.exec(sentence);
    const belief = /\b(?:i (?:really |truly |strongly )*(?:believe|value|stand for|care about|love)\b|(?:my faith|god) (?:is|matters)|matters? (?:to me|most)|i'?m (?:an? )?(?:christian|orthodox|catholic|muslim))(.{0,90})/i.exec(sentence);
    const worry = /\b(?:i'?m (?:scared|afraid|worried|nervous|anxious)|i fear)\b(.{0,90})/i.exec(sentence);
    const hit = wish ?? belief ?? worry;
    if (!hit) continue;
    const rest = (hit[1] ?? "").replace(/[.!?]+$/, "").trim();
    const place = wantsPlace.find(([re]) => re.test(sentence));
    const topic = (place?.[0].exec(sentence)?.[0] ?? rest.split(/\s+/).slice(0, 3).join(" ")).toLowerCase();
    if (topic.length < 3) continue;
    const you = sentence.replace(/\bI'?m\b/gi, "you're").replace(/\bI\b/g, "you").replace(/\bi\b/g, "you").replace(/\bmy\b/gi, "your").replace(/\bme\b/gi, "you").replace(/[.!?]+$/, "").trim();
    noticed.push({
      quote: sentence.trim(), topic: topic[0]!.toUpperCase() + topic.slice(1), statement: `${you[0]!.toUpperCase()}${you.slice(1)}.`.slice(0, 300),
      section: place?.[2] ?? "story", identity: Boolean(belief), wish: Boolean(wish), strong: /\b(really|truly|so bad|always|never|hate|love|need)\b/i.test(sentence),
      title: place ? place[3] : "", reason: place ? "You said it out loud, so here is somewhere to do it." : "", place: place?.[1] ?? null,
    });
    if (noticed.length === 3) break;
  }
  const hours = Number(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i.exec(said)?.[1] ?? 0) || (/\b(?:spent|all) (?:the |my )?(?:whole |entire )?day\b/i.test(said) ? 6 : 0);
  const people = namesIn(said).map((name): NoticedPerson => ({ name, hours: Math.min(24, hours), goingOn: "", activity: activityOf(said), closeness: closenessOf(said) }));
  return { noticed, people };
}
