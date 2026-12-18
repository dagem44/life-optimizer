// What the AI remembers, and how. Two ideas from the research, kept small:
//   Mem0  - every message is read for facts; each one is added, updates an older one,
//           or refreshes it. Before a reply, only the facts that matter are looked up.
//   Letta - four short notes stay in front of the AI at all times, and it rewrites them itself.
// Nothing in here calls a model, so every rule can be tested. Model output is treated
// as a suggestion: a fact or edit that his own words don't support is thrown away.
import { blankMemory } from "./logic.ts";
import { coreBlocks, type CoreBlock } from "./lists.ts";
import type { Memory, MemoryFact, Person } from "./schema.ts";

export type { Memory, MemoryFact } from "./schema.ts";

const DAY = 86_400_000;
const MAX_FACTS = 300;

const STOP = new Set(
  "a an the and or but so of to in on at for with from by about as is are was were be been am do did does done have has had i im ive me my mine you your he him his she her they them their we us our it its this that these those there here then than just really very much more some any not no yes ok okay got get go going went today yesterday tomorrow day week time thing things stuff lot kind like".split(" "),
);
const tokens = (s: string) => s.toLowerCase().replace(/[’']/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w);
const keywords = (s: string) => [...new Set(tokens(s).filter((w) => !STOP.has(w)).map(stem))];

/** How much two phrases say the same thing, 0 to 1. */
export function overlap(a: string, b: string): number {
  const [x, y] = [keywords(a), keywords(b)];
  if (!x.length || !y.length) return a.trim().toLowerCase() === b.trim().toLowerCase() ? 1 : 0;
  return x.filter((w) => y.includes(w)).length / Math.min(x.length, y.length);
}

// ---------- People ----------

const NOT_PEOPLE = new Set(
  ("today tomorrow yesterday everyone everybody someone somebody nobody people life dinner lunch breakfast practice he she they we you it my his her their the a an and but so then also maybe honestly i im ive id ill tv ai cs gpa nyc usa us pa nj ny dc la uk ok lol omg asap hw pm am nba nfl ufc mma pr pt ceo cto hr it ui ux api aws gym bible psalm church temple god jesus christ lord holy spirit christian catholic orthodox " +
    "pentecostal muslim jewish ethiopian eritrean american african english amharic spanish philly philadelphia target walmart costco starbucks wawa chipotle amazon google apple linkedin github instagram tiktok youtube netflix uber " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december christmas thanksgiving easter new years septa class work school").split(" "),
);
const NAME = "\\p{Lu}[\\p{L}'’-]*\\p{L}|\\p{Lu}{2,4}";
const BEFORE = "with|helped|help|helping|saw|met|see|seeing|called|call|texted|text|told|tell|miss|missed|visited|asked|hugged|thanked|forgave|heard from|me and|prayed for|pray for|named";
// "Dinner was good" starts like "Maya was good", so a plain "was" only counts after initials.
const AFTER = "said|told|asked|came|and i|and me|helped|thinks|wants|called|texted|gave|moved|invited|picked|stopped";

/** Names of people in a message, as he wrote them. Cautious: it would rather miss one than invent one. */
export function namesIn(text: string): string[] {
  const found = new Map<string, string>();
  const add = (raw: string | undefined) => {
    const name = raw?.replace(/['’]s$/, "").trim();
    if (!name || NOT_PEOPLE.has(name.toLowerCase()) || name.length > 30) return;
    if (!found.has(name.toLowerCase())) found.set(name.toLowerCase(), name);
  };
  // "with Maya", "helped SQ pack", "my cousin Abel". Case matters for the name, not for the words around it.
  const cue = (words: string) => words.split("|").map((w) => w.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)).join("|");
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}])(?:${cue(BEFORE)})\\s+(${NAME})(?![\\p{L}])`, "gu"))) add(m[1]);
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}])(?:${cue(Object.keys(RELATIONS).join("|"))})\\s*,?\\s+(${NAME})(?![\\p{L}])`, "gu"))) add(m[1]);
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}])(${NAME})(?:['’]s\\s+(?:my|going|coming|been)|\\s+is\\s+my|,?\\s+(?:${AFTER}))(?![\\p{L}])`, "gu"))) add(m[1]);
  for (const m of text.matchAll(/(?<![\p{L}])(\p{Lu}{2,3})\s+(?:is|was|has|had|got|just)(?![\p{L}])/gu)) add(m[1]);
  // "with Maya and Abel", "with Maya, Abel and SQ"
  for (const m of text.matchAll(new RegExp(`(?:${NAME})((?:\\s*,\\s*(?:${NAME}))*)\\s+and\\s+(${NAME})(?![\\p{L}])`, "gu"))) {
    if ([...found.values()].some((n) => m[0].includes(n))) {
      add(m[2]);
      for (const n of m[1]?.split(",") ?? []) if (n.trim()) add(n.trim());
    }
  }
  // Initials typed in lower case: "chilled with sq". Only letters no word is made of.
  for (const m of text.matchAll(/\b(?:with|helped|saw|met|called|texted|told)\s+([b-df-hj-np-tv-z]{2,3})\b/g)) if (!/^(my|tv|pm|pt|hr|cs|gf|bf)$/.test(m[1]!)) add(m[1]!.toUpperCase());
  return [...found.values()].slice(0, 5);
}

const RELATIONS: Record<string, Person["closeness"]> = {
  mom: "deep", mother: "deep", dad: "deep", father: "deep", brother: "deep", sister: "deep", wife: "deep", husband: "deep", girlfriend: "deep", boyfriend: "deep", fiancee: "deep", "best friend": "deep",
  cousin: "medium", uncle: "medium", aunt: "medium", grandma: "deep", grandpa: "deep", friend: "medium", roommate: "medium", pastor: "medium", mentor: "medium", homie: "medium", teammate: "medium",
  classmate: "light", coworker: "light", neighbor: "light", professor: "light", boss: "light", recruiter: "light", manager: "light", coach: "light",
};
const RELATION = Object.keys(RELATIONS).sort((a, b) => b.length - a.length).join("|");

const tidy = (s: string) => s.split(/\s*(?:,|;| and| but)\s*(?=(?:he|she|they|we|i|who|it)\b)/i)[0]!.replace(/^(?:just|basically|like|oh|yeah|well|so|he|she|they)\s+/i, "").replace(/^(?:my|an?|the|one of my)\s+/i, "").replace(/[\s,.!]+$/, "").trim().slice(0, 160);

/**
 * Who he says someone is: "SQ is my cousin from Atlanta" gives "cousin from Atlanta".
 * `asked` means the AI just asked who they are, so "my cousin from Atlanta" alone is an answer.
 */
export function introOf(text: string, name: string, asked = false): string | null {
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const direct =
    new RegExp(`(?<![\\p{L}])${n}(?:['’]s| is| was|,)\\s+((?:just |basically )?(?:(?:my|one of my|an?|the)\\s+)[^.!?\\n,;]{2,120})`, "iu").exec(text)?.[1] ??
    (() => {
      const m = new RegExp(`(?:my|our)\\s+((?:[\\p{L}]+\\s+){0,2}(?:${RELATION}))\\s*,?\\s+${n}(?![\\p{L}])`, "iu").exec(text);
      return m?.[1];
    })();
  if (direct) return tidy(direct);
  if (!asked) return null;
  const answer =
    /(?:^|\b)(?:he|she|they)(?:['’]s|['’]re| is| are| was)\s+([^.!?\n;]{2,140})/i.exec(text)?.[1] ??
    new RegExp(`(?:^|[,.]\\s*)((?:just |basically |oh )?(?:my|an?|one of my)\\s+[^.!?\\n;]{2,140})`, "i").exec(text)?.[1] ??
    (new RegExp(`\\b(?:${RELATION}|from (?:church|school|work|class|home|high school|college))\\b`, "i").test(text) && text.length < 160 ? text.split(/[.!?\n]/)[0] : undefined);
  return answer ? tidy(answer) || null : null;
}

const DEEP = /\b(?:pack(?:ed|ing)?|mov(?:e|ed|ing) (?:in|out|apartments?|house|stuff|boxes|him|her|them)|unpack(?:ed|ing)?|hospital|funeral|cried|crying|opened up|vent(?:ed|ing)?|confess(?:ed)?|pray(?:ed|ing)? (?:with|together|for)|picked (?:him|her|them|me) up|airport|lent|lend|borrow(?:ed)?|paid for|took care of|stayed (?:up|over)|sick|broke(?:n)? down|jump(?:ed)? (?:his|her|the) car|deep (?:talk|conversation)|talked for hours|trust(?:ed|s)?|been there for|life advice)\b/i;
const MEDIUM = /\b(?:ate|eat|lunch|dinner|breakfast|coffee|hung out|hanging out|chill(?:ed|ing)?|played|movie|film|gym|worked out|studied|study|party|drove|walk(?:ed)?|ball|hoop(?:ed|s)?|church|facetime[d]?|call(?:ed)?|spent|day with|game|cook(?:ed)?|shop(?:ped|ping)?)\b/i;

/** How close an activity says they are. What people do together says more than how long they did it. */
export function closenessOf(text: string): NonNullable<Person["closeness"]> {
  return DEEP.test(text) ? "deep" : MEDIUM.test(text) ? "medium" : "light";
}
export const closenessOfIntro = (intro: string): Person["closeness"] => {
  const hit = new RegExp(`\\b(${RELATION})\\b`, "i").exec(intro)?.[1]?.toLowerCase();
  return hit ? RELATIONS[hit] : undefined;
};

/** What is happening in someone's life: "he's moving to Atlanta friday". */
export function newsOf(text: string, name: string): string {
  const n = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(?:\\b(?:he|she|they)|(?<![\\p{L}])${n})(?:['’]s|['’]re| is| are)\\s+((?:moving|leaving|getting|starting|going through|having|expecting|graduating|applying|interviewing|looking for|in the hospital|sick|engaged|pregnant|coming|about to|trying)\\b[^.!?\\n;]{0,100})`, "iu").exec(text)
    ?? new RegExp(`(?:\\b(?:he|she|they)|(?<![\\p{L}])${n})\\s+(has an? (?:interview|exam|surgery|baby|test|game|show)\\b[^.!?\\n;]{0,80}|(?:just )?(?:got|lost|started|quit|broke up|graduated|passed|failed)\\b[^.!?\\n;]{0,80})`, "iu").exec(text);
  return m ? m[1]!.replace(/[\s,]+$/, "").trim() : "";
}

/** "helped him pack" out of "spent the day with SQ, helped him pack". */
export function activityOf(text: string): string {
  const m = /\b((?:helped|help|picked|drove|took|lent|played|watched|ate|got|had|studied|worked out|cooked|prayed|walked|talked|moved|visited|went)\b[^,.!?\n;]{2,70})/i.exec(text);
  return m ? m[1]!.trim() : "";
}

export const asksWho = (text: string, name: string) =>
  new RegExp(`\\bwho(?:['’]s| is| are|['’]re)?\\b[^.!?]*(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])|(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])[^.!?]*\\bwho\\b`, "iu").test(text) && text.includes("?");

/** Names in this message the AI can't place and has never asked about. At most one is asked about at a time. */
export function strangers(text: string, people: Person[], memory: Memory): string[] {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return namesIn(text).filter((name) => {
    if (introOf(text, name)) return false;
    if (memory.asked.some((a) => same(a, name))) return false;
    if (people.some((p) => same(p.name, name) && p.intro)) return false;
    return !memory.facts.some((f) => same(f.subject, name) && f.predicate === "is" && f.confidence >= 0.6);
  });
}

// ---------- Facts: add, update, refresh ----------

// One answer at a time: a new one replaces the old one. Everything else can pile up.
const SINGLE = /^(?:is|is called|lives? in|works? (?:at|as|for)|studies|studies at|goes to|age is|is from|relationship with|feels about)$/i;

export function mergeFacts(existing: MemoryFact[], incoming: MemoryFact[], today: string): MemoryFact[] {
  const result = [...existing];
  for (const f of incoming) {
    const same = (e: MemoryFact) => e.subject.toLowerCase() === f.subject.toLowerCase();
    const kin = (e: MemoryFact) => same(e) && e.predicate.toLowerCase() === f.predicate.toLowerCase();
    const repeat = result.findIndex((e) => kin(e) && overlap(e.object, f.object) >= 0.8);
    const single = SINGLE.test(f.predicate) ? result.findIndex(kin) : -1;
    const at = repeat !== -1 ? repeat : single;
    if (at === -1) {
      result.push({ ...f, timesReferenced: 1, lastSeen: today });
      continue;
    }
    const old = result[at]!;
    const repeated = repeat !== -1;
    // A vague guess never overwrites something he told it plainly. Otherwise, the newest word wins.
    if (!repeated && f.confidence < 0.6 && old.confidence >= 0.6) continue;
    const fuller = repeated && f.object.length <= old.object.length ? old.object : f.object;
    result[at] = {
      ...old,
      object: fuller,
      confidence: repeated ? Math.min(1, Math.max(old.confidence, f.confidence) + 0.1) : f.confidence,
      source: repeated ? old.source : f.source,
      lastSeen: today,
      timesReferenced: old.timesReferenced + 1,
      ...(!repeated && !/^unknown/.test(old.object) ? { was: [...(old.was ?? []), old.object].slice(-5) } : {}),
    };
  }
  // When full, what is least sure, least used and longest unseen goes first.
  const worth = (f: MemoryFact) => f.confidence + Math.min(5, f.timesReferenced) * 0.3 + (f.kind === "person" ? 1 : 0) - Math.max(0, (Date.parse(today) - Date.parse(f.lastSeen)) / DAY) / 90;
  return result.length <= MAX_FACTS ? result : result.sort((a, b) => worth(b) - worth(a)).slice(0, MAX_FACTS);
}

/** The few facts worth having in mind for this message. Whoever he names always comes first. */
export function retrieve(memory: Memory, query: string, today: string, limit = 10): MemoryFact[] {
  const q = keywords(query);
  const raw = new Set(tokens(query));
  const rare = new Map<string, number>();
  const docs = memory.facts.map((f) => keywords(`${f.subject} ${f.predicate} ${f.object}`));
  for (const d of docs) for (const w of d) rare.set(w, (rare.get(w) ?? 0) + 1);
  return memory.facts
    .map((f, i) => {
      const named = tokens(f.subject).length > 0 && tokens(f.subject).every((w) => raw.has(w)) && !/^(user|you|he|me|i)$/i.test(f.subject);
      const match = q.filter((w) => docs[i]!.includes(w)).reduce((n, w) => n + Math.log(1 + memory.facts.length / rare.get(w)!), 0);
      const age = Math.max(0, (Date.parse(today) - Date.parse(f.lastSeen)) / DAY);
      return { f, score: (named ? 8 : 0) + match * 2 + Math.exp(-age / 45) * f.confidence + Math.min(5, f.timesReferenced) * 0.1 };
    })
    .filter((x) => x.score > 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.f);
}

const ago = (date: string, today: string) => {
  const d = Math.round((Date.parse(today) - Date.parse(date)) / DAY);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 14 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} weeks ago` : `${Math.round(d / 30)} months ago`;
};
export const factLine = (f: MemoryFact) =>
  f.predicate === "did with user" ? `With ${f.subject}: ${f.object}` : `${f.subject} ${f.predicate} ${f.object}${f.was?.length ? ` (before that: ${f.was.at(-1)})` : ""}`;

const verbs: Record<string, string> = { is: "are", was: "were", has: "have", does: "do", goes: "go" };
/** "user keeps putting it off" is how it's filed. "You keep putting it off" is how it's said. */
export const toYou = (line: string) =>
  line.replace(/^user (\w+)/, (_, v: string) => `You ${verbs[v] ?? v.replace(/(ch|sh|ss|x)es$/, "$1").replace(/([^s])s$/, "$1")}`).replace(/\buser\b/g, "you");

/**
 * "What do you know about SQ?", "who is SQ?", "what do you remember about me?", "what's my sister's name?"
 * A question about memory is answered from memory, word for word. A model would dress it up or miss it.
 * Null when the message is about something else.
 */
export function recall(said: string, memory: Memory, people: Person[]): string | null {
  const text = said.replace(/’/g, "'").trim();
  if (text.length > 120) return null;
  const about = /\b(?:what|anything|everything) (?:else )?(?:do|did|can|have) you (?:know|remember|got|tell me|learned?)(?: \w+)? (?:about|on) (.{1,60}?)[?.!]*$|^(?:do you )?(?:remember|know) (?:who )?(.{1,40}?)(?: is)?\?+$|^who(?:'s| is) (.{1,40}?)(?: again| to me)?[?.!]*$/i.exec(text);
  const who = about?.slice(1).find(Boolean)?.toLowerCase();
  const list = (parts: string[]) => parts.map((p) => p.replace(/[\s.]+$/, "")).join(". ");
  if (who && /^(?:me|myself)$/.test(who)) {
    const facts = memory.facts.filter((f) => f.subject === "user" && f.confidence >= 0.6 && !/^unknown/.test(f.object)).sort((a, b) => b.timesReferenced - a.timesReferenced || b.lastSeen.localeCompare(a.lastSeen)).slice(0, 4);
    const names = people.filter((p) => p.closeness !== "light").slice(0, 3).map((p) => p.name);
    if (!facts.length && !names.length) return "Not much yet. What's the first thing you'd want me to know?";
    return `${list([...facts.map((f) => toYou(factLine(f))), ...(names.length ? [`Your people: ${names.join(", ")}`] : [])])}. What did I get wrong?`;
  }
  const known = who && people.find((p) => who === p.name.toLowerCase() || who.startsWith(`${p.name.toLowerCase()} `));
  if (known) {
    const facts = memory.facts.filter((f) => f.subject.toLowerCase() === known.name.toLowerCase());
    const together = facts.filter((f) => f.predicate === "did with user").at(-1)?.object, news = known.goingOn.at(-1)?.text;
    const parts = [
      known.intro ? `${known.name} is ${/^(?:my|your|an?|the|one of|from)\b/i.test(known.intro) ? known.intro.replace(/^(one of )?my\b/i, "$1your") : `your ${known.intro}`}` : "",
      news ? `Last I heard: ${news[0]!.toLowerCase()}${news.slice(1)}` : "",
      together ? `You ${together}` : "",
    ].filter(Boolean);
    return parts.length ? `${list(parts)}. What else should I know?` : `Only the name so far. Who's ${known.name} to you?`;
  }
  // A name he never gave is a hole in memory, and saying so beats guessing.
  const missing = /^(?:do you (?:know|remember) )?what(?:'s| is| was) my (\w+)(?:'s|s')? name\b/i.exec(text)?.[1]?.toLowerCase();
  if (missing) {
    const found = people.find((p) => p.intro?.toLowerCase().split(/\W+/).includes(missing));
    return found ? `${found.name}.` : `You haven't told me your ${missing}'s name. What is it?`;
  }
  return null;
}

export const coreBlocksText = (memory: Memory): string => {
  const notes = coreBlocks.filter((b) => memory.core[b].trim()).map((b) => `${blockNames[b]}: ${memory.core[b]}`);
  return notes.length ? `Your own notes about them, which you wrote:\n${notes.join("\n")}` : "";
};
/** The memory part of the prompt: the notes it always keeps, then what this message brings back. */
export function memoryBlock(memory: Memory, facts: MemoryFact[], today: string): string {
  const lines = facts.filter((f) => !/^unknown/.test(f.object)).map((f) => `- ${factLine(f)} (${ago(f.lastSeen, today)}${f.confidence < 0.6 ? ", not sure" : ""})`);
  return [
    coreBlocksText(memory),
    lines.length ? `What this brings back from earlier conversations:\n${lines.join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

// ---------- The notes it keeps and rewrites itself ----------

/** How the AI refers to its own notes, in the third person, because it is writing about him. */
export const blockNames: Record<CoreBlock, string> = {
  about: "Who they are", people: "Their people", now: "What's going on now", style: "How they like to be talked to",
  avoid: "What they've turned down, and why",
};
/**
 * The same notes, labelled for the page where he reads them. The AI writes its notes about
 * him in the third person, because in its own prompt "you" is the AI. So these labels stay
 * neutral: a possessive would put the label and the note it sits above in different voices.
 */
export const yourBlockNames: Record<CoreBlock, string> = {
  about: "Who you are", people: "People", now: "Right now", style: "How to talk",
  avoid: "Turned down",
};
const BLOCK_MAX = 420;

export interface Edit { block: CoreBlock; action: "add" | "replace" | "remove"; old?: string; text?: string }

/** Applies the AI's edits to its own notes. Every new line has to rest on something he actually said. */
export function applyEdits(memory: Memory, edits: Edit[], said: string): Memory {
  const core = { ...memory.core };
  for (const e of edits.slice(0, 4)) {
    if (!coreBlocks.includes(e.block)) continue;
    const lines = core[e.block].split(/(?<=[.!?])\s+/).filter(Boolean);
    const at = e.old ? lines.findIndex((l) => overlap(l, e.old!) >= 0.6) : -1;
    const next = (e.text ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
    if (e.action === "remove") {
      // It may only drop a line he just talked about.
      if (at !== -1 && overlap(lines[at]!, said) >= 0.3) lines.splice(at, 1);
    } else {
      if (next.length < 6 || overlap(next, said) < 0.4) continue;
      const sentence = /[.!?]$/.test(next) ? next : `${next}.`;
      const twin = lines.findIndex((l) => overlap(l, sentence) >= 0.75);
      if (e.action === "replace" && at !== -1) lines[at] = sentence;
      else if (twin !== -1) lines[twin] = sentence;
      else lines.push(sentence);
    }
    while (lines.join(" ").length > BLOCK_MAX && lines.length > 1) lines.shift();
    core[e.block] = lines.join(" ").slice(0, 600);
  }
  return { ...memory, core };
}

// ---------- Reading a message ----------

export const extractMemoryPrompt = (memory: Memory) => `You keep the long-term memory of an app that gets to know one person. Read their message and return JSON: {"facts": [...], "edits": [...]}.

facts: things worth remembering for months. Only what they plainly said. Never guess. At most 4. An empty list is a good answer.
- subject: "user", or the name of the person it is about.
- predicate: a short verb phrase. For who someone is, use "is". For something done together, use "did with user". Other examples: "wants", "likes", "fears", "believes", "works at", "lives in", "usually".
- object: the rest, in a few words.
- confidence: 0.9 if said plainly, 0.5 if vague.

edits: changes to your own notes about them, only when this message changes the picture. At most 2, usually none.
- block: "about" (who they are), "people" (who matters to them), "now" (what is going on these weeks), "style" (how they like to be talked to).
- action: "add", "replace" (give the old line) or "remove" (give the old line).
Your notes now:
${coreBlocks.map((b) => `${b}: ${memory.core[b] || "(empty)"}`).join("\n")}

Example message: "SQ is my cousin, he moves to Atlanta friday. honestly I hate when people sugarcoat stuff"
Example answer: {"facts":[{"kind":"person","subject":"SQ","predicate":"is","object":"cousin","confidence":0.95,"source":"SQ is my cousin"},{"kind":"event","subject":"SQ","predicate":"moves to","object":"Atlanta on Friday","confidence":0.9,"source":"he moves to Atlanta friday"},{"kind":"preference","subject":"user","predicate":"hates","object":"when people sugarcoat things","confidence":0.9,"source":"I hate when people sugarcoat stuff"}],"edits":[{"block":"style","action":"add","old":"","text":"Hates when people sugarcoat things."}]}`;

const factKinds = ["person", "preference", "goal", "habit", "event", "belief", "relationship"] as const;
export const extractMemorySchema = {
  type: "object",
  properties: {
    facts: {
      type: "array", maxItems: 4,
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: factKinds }, subject: { type: "string" }, predicate: { type: "string" },
          object: { type: "string" }, confidence: { type: "number" }, source: { type: "string" },
        },
        required: ["kind", "subject", "predicate", "object", "confidence", "source"],
      },
    },
    edits: {
      type: "array", maxItems: 2,
      items: {
        type: "object",
        properties: { block: { type: "string", enum: coreBlocks }, action: { type: "string", enum: ["add", "replace", "remove"] }, old: { type: "string" }, text: { type: "string" } },
        required: ["block", "action", "old", "text"],
      },
    },
  },
  required: ["facts", "edits"],
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Reads the model's answer without trusting it. */
export function readExtraction(raw: string, said: string, today: string, newId: () => string): { facts: MemoryFact[]; edits: Edit[] } {
  let data: { facts?: unknown; edits?: unknown };
  try { data = JSON.parse(raw); } catch { return { facts: [], edits: [] }; }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);
  const lower = said.toLowerCase();
  const facts = list(data.facts)
    .map((f): MemoryFact => {
      const subject = str(f.subject, 60);
      return {
        id: newId(),
        kind: factKinds.includes(f.kind as MemoryFact["kind"]) ? (f.kind as MemoryFact["kind"]) : "event",
        subject: /^(user|the user|i|me|you|they|he)$/i.test(subject) ? "user" : subject,
        predicate: str(f.predicate, 60).toLowerCase(), object: str(f.object, 300),
        confidence: Math.min(1, Math.max(0, Number(f.confidence) || 0.5)),
        source: str(f.source, 300) || said.slice(0, 300),
        date: today, lastSeen: today, timesReferenced: 1,
      };
    })
    .filter((f) => f.subject && f.predicate && f.object && !/^unknown/i.test(f.object))
    // Somebody he didn't name, or something he didn't say, is the model's imagination.
    .filter((f) => f.subject === "user" || lower.includes(f.subject.toLowerCase()))
    .filter((f) => overlap(f.object, said) >= 0.5);
  const edits = list(data.edits).map((e) => ({ block: e.block as CoreBlock, action: e.action as Edit["action"], old: str(e.old, 200), text: str(e.text, 200) }));
  return { facts, edits };
}

/**
 * What can be known for certain from the words alone, with no model: who was named, who he says
 * they are, and what they did together. Runs on every message, so a person is never missed.
 */
export function plainFacts(said: string, lastQuestion: string | undefined, people: Person[], today: string, newId: () => string): { facts: MemoryFact[]; people: Person[] } {
  const facts: MemoryFact[] = [];
  const changed: Person[] = [];
  const make = (kind: MemoryFact["kind"], subject: string, predicate: string, object: string): MemoryFact =>
    ({ id: newId(), kind, subject, predicate, object: object.slice(0, 300), confidence: 0.95, source: said.slice(0, 300), date: today, lastSeen: today, timesReferenced: 1 });
  const named = namesIn(said);
  const asked = lastQuestion ? people.filter((p) => asksWho(lastQuestion, p.name)).map((p) => p.name) : [];
  const order = { light: 0, medium: 1, deep: 2 } as const;
  for (const name of [...new Set([...named, ...asked])]) {
    const old = people.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const intro = introOf(said, name, asked.includes(name) && !named.some((n) => n !== name));
    const did = named.includes(name) ? activityOf(said) : "";
    const closeness = [old?.closeness, named.includes(name) ? closenessOf(said) : undefined, intro ? closenessOfIntro(intro) : undefined]
      .filter((c): c is NonNullable<typeof c> => Boolean(c)).sort((a, b) => order[b] - order[a])[0] ?? "light";
    const id = old?.id ?? (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "person");
    const news = newsOf(said, name);
    const fresh = news && !old?.goingOn.some((g) => overlap(g.text, news) >= 0.6);
    if (intro) facts.push(make("person", old?.name ?? name, "is", intro));
    if (fresh) facts.push(make("event", old?.name ?? name, "is going through", news));
    if (did) facts.push(make("relationship", old?.name ?? name, "did with user", did));
    if (!old || intro || fresh || closeness !== old.closeness) {
      const base: Person = old ?? { kind: "person", id, name, time: [], goingOn: [] };
      changed.push({ ...base, closeness, goingOn: fresh ? [...base.goingOn, { date: today, text: news[0]!.toUpperCase() + news.slice(1) }].slice(-40) : base.goingOn, ...(intro ? { intro: intro.slice(0, 300) } : {}) });
    }
  }
  return { facts, people: changed };
}

export const withAsked = (memory: Memory, names: string[]): Memory =>
  ({ ...memory, asked: [...new Set([...memory.asked, ...names])].slice(-200) });
export const forgetFact = (memory: Memory, id: string): Memory => ({ ...memory, facts: memory.facts.filter((f) => f.id !== id) });
/** Forgets a person everywhere: facts, notes that mention them, and that it ever asked. */
export function forgetPerson(memory: Memory, name: string): Memory {
  const has = new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu");
  const core = Object.fromEntries(coreBlocks.map((b) => [b, memory.core[b].split(/(?<=[.!?])\s+/).filter((l) => !has.test(l)).join(" ")])) as Memory["core"];
  return { ...memory, core, asked: memory.asked.filter((a) => a.toLowerCase() !== name.toLowerCase()), facts: memory.facts.filter((f) => !has.test(f.subject) && !has.test(f.object)) };
}
export { blankMemory };
