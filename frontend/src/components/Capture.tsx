// One line, out of his head before it's gone. The app decides where it goes and says where.
import { useState, type FormEvent } from "react";
import { firstStep, sortCapture } from "../../../shared/lights.ts";
import { mergeFacts, namesIn, plainFacts } from "../../../shared/memory.ts";
import { basicNotice } from "../../../shared/basic.ts";
import type { Item, Plan, Quest } from "../../../shared/schema.ts";
import { useDay } from "../data/DayContext.tsx";
import { clockNow, minutesIntoDay } from "../lib/dates.ts";
import { useShell } from "../shell.tsx";
import { Sheet } from "./Sheet.tsx";

export function Capture({ go, onClose }: { go: (page: string) => void; onClose: () => void }) {
  const { day, save, remove } = useDay();
  const { say } = useShell();
  const [text, setText] = useState("");
  const names = namesIn(text);
  const sorted = text.trim() ? sortCapture(text, names) : null;
  const where = !sorted ? "Weight, food, a person, a to-do or a thought. I'll sort it."
    : sorted.kind === "weight" ? `Weigh-in: ${sorted.lb} lb` : sorted.kind === "food" ? `Food: look up “${sorted.query}”`
    : sorted.kind === "person" ? `People: ${names.join(", ")}` : sorted.kind === "task" ? "To-do: goes on today's list" : "Thought: I'll remember it";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!sorted) return;
    onClose();
    const memo = (extra: Item[], undo: () => void, message: string) => { for (const i of extra) void save(i); say(message, undo); };
    const newId = () => crypto.randomUUID();
    if (sorted.kind === "weight") {
      const old = day.weights.find((w) => w.date === day.date);
      const item = { kind: "weight" as const, date: day.date, lb: sorted.lb };
      return memo([item], () => void (old ? save(old) : remove(item)), `Weight logged: ${sorted.lb} lb.`);
    }
    if (sorted.kind === "food") return go(`food/${encodeURIComponent(sorted.query)}`);
    if (sorted.kind === "person") {
      const plain = plainFacts(sorted.text, undefined, day.people, day.date, newId);
      const hours = new Map(basicNotice(sorted.text).people.map((p) => [p.name, p.hours]));
      const people = plain.people.concat(day.people.filter((p) => names.some((n) => n.toLowerCase() === p.name.toLowerCase()) && !plain.people.some((x) => x.id === p.id)))
        .map((p) => { const h = hours.get(p.name) ?? 0; return h ? { ...p, time: [...p.time, { date: day.date, hours: h }].slice(-400) } : p; });
      return memo([{ ...day.memory, facts: mergeFacts(day.memory.facts, plain.facts, day.date) }, ...people], () => {
        void save(day.memory);
        for (const p of people) { const old = day.people.find((x) => x.id === p.id); void (old ? save(old) : remove(p)); }
      }, `Kept with ${names.join(" and ")}.`);
    }
    if (sorted.kind === "task") {
      const now = clockNow();
      const quest: Quest = { id: `c${Date.now().toString(36)}`, time: now, title: sorted.title, detail: "You put this here yourself.", area: sorted.area, done: false, minutes: 10, firstStep: firstStep({ title: sorted.title, detail: "" }) };
      const old = day.plan;
      const plan: Plan = old?.status === "ready"
        ? { ...old, quests: [...old.quests, quest].sort((a, b) => minutesIntoDay(a.time) - minutesIntoDay(b.time)).slice(0, 30) }
        : { kind: "plan", date: day.date, status: "ready", focus: "Whatever you put here, one at a time.", quests: [quest], acknowledgedAt: new Date().toISOString() };
      return memo([plan], () => void (old ? save(old) : remove(plan)), "On today's list.");
    }
    const fact = { id: newId(), kind: "event" as const, subject: "user", predicate: "noted", object: sorted.text.slice(0, 300), confidence: 0.95, source: sorted.text.slice(0, 300), date: day.date, lastSeen: day.date, timesReferenced: 1 };
    memo([{ ...day.memory, facts: mergeFacts(day.memory.facts, [fact], day.date) }], () => void save(day.memory), "Out of your head, and safe in mine.");
  }

  return (
    <Sheet title="Get it out of your head" className="capture" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="sr-only" htmlFor="capture">Anything</label>
        <input id="capture" data-first value={text} maxLength={500} autoFocus autoComplete="off" placeholder="helped SQ pack, 182 lb, email the recruiter…" onChange={(e) => setText(e.target.value)} />
        <div className="row between">
          <p className="muted" role="status">{where}</p>
          <button className="primary" disabled={!sorted}>Keep</button>
        </div>
      </form>
    </Sheet>
  );
}
