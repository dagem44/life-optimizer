// Carrying out what the AI asked to do. Every one of these is a real write to his own
// records, so this is the file that decides how much damage a confused model can do.
//
// The rules it follows: match what he already has rather than making near-duplicates,
// refuse quietly and say so rather than pretending something worked, and never throw,
// because a failed tool should cost him a sentence and not the conversation.
import { AREAS } from "../../../shared/dayplan.ts";
import { addDays } from "../../../shared/logic.ts";
import type { ToolCall } from "../../../shared/mind.ts";
import { blockNames } from "../../../shared/memory.ts";
import { allSections } from "../../../shared/world.ts";
import { coreBlocks } from "../../../shared/lists.ts";
import type { Area, DayState, Item, Plan } from "../../../shared/schema.ts";

export interface Done { id: string; name: string; result: string; changed: boolean; item?: Item; gone?: Item }

/**
 * Shows one write in the copy of the day this message is working from, so a second tool in
 * the same breath sees what the first one did instead of overwriting it.
 */
export function withItem(day: DayState, item: Item, gone = false): DayState {
  const swap = <T extends { id: string }>(list: T[], one: T) =>
    gone ? list.filter((x) => x.id !== one.id) : list.some((x) => x.id === one.id) ? list.map((x) => (x.id === one.id ? one : x)) : [...list, one];
  switch (item.kind) {
    case "goal": return { ...day, goals: swap(day.goals, item) };
    case "person": return { ...day, people: swap(day.people, item) };
    case "rule": return { ...day, rules: swap(day.rules, item) };
    case "memory": return { ...day, memory: item };
    case "section": return { ...day, sections: swap(day.sections, item) };
    case "plan": return { ...day, plan: item };
    case "weight": return { ...day, weights: [...day.weights.filter((w) => w.date !== item.date), item] };
    default: return day;
  }
}

const tidy = (t: unknown, max: number): string => (typeof t === "string" ? t.trim().slice(0, max) : "");
const same = (a: string, b: string) => {
  const [x, y] = [a.toLowerCase().trim(), b.toLowerCase().trim()];
  return x === y || (x.length > 3 && y.includes(x)) || (y.length > 3 && x.includes(y));
};
const isDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

/** Does one thing the AI asked for. The result is written for the AI to read, not him. */
export async function useTool(call: ToolCall, day: DayState, save: (item: Item) => Promise<boolean>, remove: (item: Item) => Promise<boolean>): Promise<Done> {
  const said = (result: string, changed = false, item?: Item): Done => ({ id: call.id, name: call.name, result, changed, ...(item ? { item } : {}) });
  const put = async (item: Item, result: string) => (await save(item) ? said(result, true, item) : said("That didn't save. Tell him so, and don't claim it worked."));
  const i = call.input;

  try {
    switch (call.name) {
      case "save_goal": {
        const title = tidy(i.title, 200);
        if (!title) return said("No title, so nothing was saved.");
        const already = day.goals.find((g) => !g.done && same(g.title, title));
        if (already) return said(`He already has that goal: "${already.title}". Nothing added.`);
        const area = (AREAS as string[]).includes(String(i.area)) ? (i.area as Area) : "mind";
        const due = isDate(i.due) ? i.due : addDays(day.date, 30);
        return put({ kind: "goal", id: crypto.randomUUID(), title, detail: tidy(i.detail, 2000), area, due, done: false }, `Saved the goal "${title}", due ${due}.`);
      }

      case "finish_goal": {
        const goal = day.goals.find((g) => !g.done && same(g.title, tidy(i.title, 200)));
        if (!goal) return said("He has no open goal matching that. Ask which one he means.");
        return put({ ...goal, done: true }, `Marked "${goal.title}" done.`);
      }

      case "finish_quest": {
        const plan: Plan | null = day.plan;
        const title = tidy(i.title, 200);
        const at = plan?.quests.findIndex((q) => !q.done && same(q.title, title)) ?? -1;
        if (!plan || at < 0) return said("Nothing on today's plan matches that. Ask which one he means.");
        const quest = plan.quests[at]!;
        const quests = [...plan.quests];
        // The app's own convention: finished carries the time it happened, let go doesn't.
        const { doneAt: _was, ...rest } = quest;
        quests[at] = i.let_go === true ? { ...rest, done: true } : { ...rest, done: true, doneAt: new Date().toISOString() };
        return put({ ...plan, quests }, i.let_go === true ? `Let go of "${quest.title}".` : `Ticked off "${quest.title}".`);
      }

      case "log_weight": {
        const lb = typeof i.lb === "number" && Number.isFinite(i.lb) ? Math.round(i.lb * 10) / 10 : null;
        if (lb === null || lb < 40 || lb > 1000) return said("That isn't a weight in pounds, so nothing was recorded.");
        return put({ kind: "weight", date: day.date, lb }, `Recorded ${lb} lb for today.`);
      }

      case "remember_person": {
        const name = tidy(i.name, 60);
        const intro = tidy(i.intro, 300);
        if (!name || !intro) return said("A name and one line about them are both needed. Nothing saved.");
        const already = day.people.find((p) => same(p.name, name));
        const person = already
          ? { ...already, intro }
          : { kind: "person" as const, id: crypto.randomUUID(), name, time: [], goingOn: [], intro };
        return put(person, `${already ? "Updated" : "Saved"} who ${name} is. Don't ask again.`);
      }

      case "set_rule": {
        const text = tidy(i.rule, 300);
        if (!text) return said("Nothing to save.");
        const already = day.rules.find((r) => same(r.text, text));
        if (already) return said(`He already told you that: "${already.text}". It's already in force.`);
        return put({ kind: "rule", id: crypto.randomUUID(), text, made: day.date }, `Saved: "${text}". It now goes at the top of every message, so follow it from here on.`);
      }

      case "tune_map": {
        const want = tidy(i.section, 40);
        const sections = allSections(day.sections);
        const section = sections.find((s) => same(s.name, want) || same(s.id, want));
        if (!section) return said(`There's no "${want}" on his map. The parts are: ${sections.map((s) => s.name).join(", ")}.`);
        const words = (from: unknown) => (Array.isArray(from) ? from : []).map((w) => tidy(w, 40)).filter(Boolean).slice(0, 8);
        const prefer = words(i.prefer);
        const avoid = words(i.avoid);
        const intent = tidy(i.intent, 140) || section.intent;
        if (!prefer.length && !avoid.length && intent === section.intent) return said("Nothing to lean toward or away from, so nothing changed.");
        const tuned = { ...section, prefer, avoid, intent };
        if (!(await save(tuned))) return said("That didn't save. Tell him so, and don't claim it worked.");

        // Knowing something is no use if the map keeps yesterday's answer. Places already
        // chosen for this part are let go so they're picked again, now knowing him. What
        // he pinned, finished or named himself is his, and stays.
        const redo = day.missions.filter((m) => m.section === section.id && m.state === "open" && m.place && !m.pinned && !m.look);
        let moved = 0;
        for (const m of redo) {
          const { place: _old, ...rest } = m;
          if (await save(rest)) moved++;
        }
        const leaning = `${section.name} now leans toward ${prefer.join(", ") || "nothing in particular"}${avoid.length ? ` and away from ${avoid.join(", ")}` : ""}${intent !== section.intent ? `, and it's for: ${intent}` : ""}.`;
        return said(
          `${leaning} ${moved ? `${moved} ${moved === 1 ? "place" : "places"} already on that part of his map ${moved === 1 ? "was" : "were"} let go and will be chosen again knowing this.` : "Nothing was on that part of his map yet."} It still shows a few he didn't ask for, so he isn't boxed in.`,
          true,
          tuned,
        );
      }

      case "remember_note": {
        const block = String(i.block) as (typeof coreBlocks)[number];
        if (!(coreBlocks as readonly string[]).includes(block)) return said("There's no note by that name.");
        const note = tidy(i.note, 600);
        if (!note) return said("An empty note would throw away what's already there. Nothing changed.");
        if (same(day.memory.core[block], note)) return said("That note already says this.");
        return put({ ...day.memory, core: { ...day.memory.core, [block]: note }, updatedAt: new Date().toISOString() }, `Rewrote your "${blockNames[block]}" note.`);
      }

      case "drop_rule": {
        const rule = day.rules.find((r) => same(r.text, tidy(i.rule, 300)));
        if (!rule) return said("He has no standing rule matching that.");
        return (await remove(rule)) ? { id: call.id, name: call.name, result: `Dropped "${rule.text}".`, changed: true, gone: rule } : said("That didn't save. Tell him so.");
      }

      default:
        return said("There's no such tool. Answer him without it.");
    }
  } catch {
    return said("That didn't work. Tell him plainly rather than claiming it did.");
  }
}
