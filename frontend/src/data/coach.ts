// The coach when there is no backend: plans from the record, and closes the day with the
// local model when one is running. Without one, the reply still comes from his real numbers.
import { planPrompt, planSchema, readPlan } from "../../../shared/dayplan.ts";
import { memoryBlock, retrieve } from "../../../shared/memory.ts";
import { keepPromises, unbacked, withoutSentences } from "../../../shared/mind.ts";
import { buildPlan, debriefFacts, debriefPrompt, type DebriefReply } from "../../../shared/plan.ts";
import type { Answer, DayState, Plan } from "../../../shared/schema.ts";
import { aiStatus, askJson } from "../ai/bridge.ts";

/** The day as the AI would play it. Falls back to the written-in plan whenever that fails. */
export async function writePlan(day: DayState, date: string, now?: string): Promise<Plan> {
  const plain = buildPlan(day, date, now);
  const status = await aiStatus().catch(() => null);
  // Only a capable model: a small one writes a worse day than the template does.
  if (!status?.claude && !status?.cloudReady) return plain;
  try {
    const raw = await askJson(
      [{ role: "system", content: planPrompt(day, date, now) }, { role: "user", content: now ? "Plan the rest of my day." : "Plan my day." }],
      planSchema, AbortSignal.timeout(90_000), "cloud", true,
    );
    return readPlan(raw, date, now) ?? plain;
  } catch {
    return plain;
  }
}

export async function writeDebrief(day: DayState, answers: Answer[]): Promise<DebriefReply> {
  const plain = debriefFacts(day, answers);
  const status = await aiStatus().catch(() => null);
  if (!status?.ready) return plain;
  const said = answers.map((a) => a.answer);
  const memory = memoryBlock(day.memory, retrieve(day.memory, said.join(" "), day.date, 6), day.date);
  try {
    const raw = await askJson(
      [{ role: "system", content: debriefPrompt(day, answers, memory) }, { role: "user", content: "Close my day." }],
      { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] }, AbortSignal.timeout(60_000), status.claude ? "cloud" : "local", true,
    );
    let text = keepPromises(String((JSON.parse(raw) as { reply?: string }).reply ?? ""), [], []);
    const invented = unbacked(text, [plain.response, memory], said);
    if (invented.length) text = withoutSentences(text, invented);
    return text.length > 60 ? { ...plain, response: text.slice(0, 4000) } : plain;
  } catch {
    return plain;
  }
}
