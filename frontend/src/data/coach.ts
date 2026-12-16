// The coach when there is no backend: plans from the record, and closes the day with the
// local model when one is running. Without one, the reply still comes from his real numbers.
import { memoryBlock, retrieve } from "../../../shared/memory.ts";
import { keepPromises, unbacked, withoutSentences } from "../../../shared/mind.ts";
import { debriefFacts, debriefPrompt, type DebriefReply } from "../../../shared/plan.ts";
import type { Answer, DayState } from "../../../shared/schema.ts";
import { aiStatus, askJson } from "../ai/bridge.ts";

export async function writeDebrief(day: DayState, answers: Answer[]): Promise<DebriefReply> {
  const plain = debriefFacts(day, answers);
  const status = await aiStatus().catch(() => null);
  if (!status?.ready) return plain;
  const said = answers.map((a) => a.answer);
  const memory = memoryBlock(day.memory, retrieve(day.memory, said.join(" "), day.date, 6), day.date);
  try {
    const raw = await askJson(
      [{ role: "system", content: debriefPrompt(day, answers, memory) }, { role: "user", content: "Close my day." }],
      { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] }, AbortSignal.timeout(60_000), status.claude ? "cloud" : "smart", true,
    );
    let text = keepPromises(String((JSON.parse(raw) as { reply?: string }).reply ?? ""), [], []);
    const invented = unbacked(text, [plain.response, memory], said);
    if (invented.length) text = withoutSentences(text, invented);
    return text.length > 60 ? { ...plain, response: text.slice(0, 4000) } : plain;
  } catch {
    return plain;
  }
}
