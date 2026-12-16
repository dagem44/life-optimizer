// Memory used to live under its own key, shared by every account on the device. It is now an
// ordinary saved item (kind "memory"), so it belongs to one account and moves with its data.
// This reads what the older version left behind.
import { blankMemory } from "../../../shared/logic.ts";
import type { Memory, MemoryFact } from "../../../shared/schema.ts";

export function readOldMemory(ns: string): Memory | null {
  try {
    const old = JSON.parse(localStorage.getItem(`${ns}:memory`) ?? "null") as { facts?: MemoryFact[] } | null;
    const facts = (old?.facts ?? []).filter((f) => f.id && f.subject && f.predicate && f.object && !/^unknown/.test(f.object)).slice(0, 300);
    return facts.length ? { ...blankMemory, facts } : null;
  } catch {
    return null;
  }
}
