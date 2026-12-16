// The AI call. Takes one day's data plus goals; writes the debrief reply and the
// next plan back to DynamoDB, where the app is polling for them.
import { AnthropicBedrockMantle } from "@anthropic-ai/bedrock-sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { addDays, buildDay, totals } from "../../shared/logic.ts";
import { areaSchema, planSchema, type Item, type Plan } from "../../shared/schema.ts";
import { readingFor } from "../../shared/readings.ts";
import { getItem, loadDayItems, putItem } from "./db.ts";
import { DEFAULT_COACH_PROMPT } from "./prompt.ts";

export interface CoachJob {
  user: string;
  mode: "debrief" | "plan";
  /** The day being reviewed. */
  date: string;
  /** The day being planned. */
  planDate: string;
}

const planOutput = z.object({
  focus: z.string().describe("One or two sentences: what matters most that day and why"),
  quests: z.array(
    z.object({
      time: z.string().describe("24-hour local time, HH:MM"),
      title: z.string().describe("The action, under 60 characters"),
      detail: z.string().describe("Exactly how to do it, one or two sentences"),
      area: areaSchema,
    }),
  ),
});
const outputs = {
  plan: z.object({ plan: planOutput }),
  debrief: z.object({
    debrief: z.object({
      response: z.string().describe("The reply he reads tonight"),
      adjustments: z.array(z.string()).describe("Up to 5 changes made to tomorrow because of today"),
    }),
    plan: planOutput,
  }),
};
type CoachOutput = z.infer<typeof outputs.plan> & Partial<Pick<z.infer<typeof outputs.debrief>, "debrief">>;

const HISTORY_DAYS = 7;

/** The facts the model sees. Photos and their storage keys are deliberately left out. */
export function buildContext(job: CoachJob, items: Item[]): string {
  const day = buildDay(job.date, items, {});
  const { photos: _photos, coachPrompt: _prompt, kind: _kind, ...profile } = day.profile ?? {
    photos: undefined, coachPrompt: undefined, kind: undefined,
  };
  const history = Array.from({ length: HISTORY_DAYS }, (_, i) => addDays(job.date, i + 1 - HISTORY_DAYS)).map((date) => {
    const foods = items.filter((i) => i.kind === "food" && i.date === date) as Extract<Item, { kind: "food" }>[];
    return { date, mealsLogged: foods.length, ...totals(foods) };
  });
  return JSON.stringify({
    reviewing: job.date,
    planning: job.planDate,
    profile,
    goals: day.goals,
    todaysPlan: job.mode === "debrief" ? day.plan : undefined,
    todaysFood: day.foods,
    foodTotalsByDay: history,
    weighIns: day.weights.slice(-14),
    readingReflection: day.reflection && {
      reading: readingFor(job.date).title,
      confirmedRead: Boolean(day.reflection.acknowledgedAt),
      text: day.reflection.text,
    },
    debriefAnswers: job.mode === "debrief" ? day.debrief?.answers : undefined,
    recentDebriefs: items
      .filter((i) => i.kind === "debrief" && i.date < job.date && i.status === "ready")
      .slice(-3),
    readingForPlannedDay: readingFor(job.planDate).title,
  });
}

/** Checks the model's plan before it is stored: valid times, in order, unique ids. */
export function toPlan(date: string, output: z.infer<typeof planOutput>): Plan {
  const quests = output.quests
    .map((q) => ({ ...q, time: q.time.padStart(5, "0") }))
    .filter((q) => /^([01]\d|2[0-3]):[0-5]\d$/.test(q.time))
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, 30)
    .map((q, i) => ({
      ...q,
      id: `q${i}-${q.time.replace(":", "")}`,
      title: q.title.slice(0, 200),
      detail: q.detail.slice(0, 1000),
      done: false,
    }));
  if (quests.length === 0) throw new Error("The coach returned a plan with no usable quests");
  return planSchema.parse({ kind: "plan", date, status: "ready", focus: output.focus.slice(0, 500), quests });
}

let client: AnthropicBedrockMantle | undefined;

export async function askCoach(job: CoachJob, items: Item[]): Promise<CoachOutput> {
  client ??= new AnthropicBedrockMantle({
    awsRegion: process.env.AWS_REGION ?? "us-east-1",
    // Two attempts have to fit inside the Lambda's 4-minute limit.
    timeout: 110_000,
    maxRetries: 1,
  });
  const profile = items.find((i) => i.kind === "profile");
  const task =
    job.mode === "debrief"
      ? `Write tonight's debrief for ${job.date} and the plan for ${job.planDate}.`
      : `There was no debrief last night. Write the plan for today, ${job.planDate}.`;

  const message = await client.messages.parse({
    model: process.env.MODEL_ID ?? "anthropic.claude-opus-5-5",
    max_tokens: 16_000,
    system: profile?.coachPrompt || DEFAULT_COACH_PROMPT,
    thinking: { type: "adaptive" },
    output_config: {
      effort: "medium",
      format: zodOutputFormat(job.mode === "debrief" ? outputs.debrief : outputs.plan),
    },
    messages: [{ role: "user", content: `<data>\n${buildContext(job, items)}\n</data>\n\n${task}` }],
  });
  console.log(JSON.stringify({ mode: job.mode, stop: message.stop_reason, usage: message.usage }));

  if (message.stop_reason === "refusal") throw new Error("The model declined to answer this one");
  if (message.stop_reason === "max_tokens") throw new Error("The reply was cut off before it finished");
  if (!message.parsed_output) throw new Error("The reply did not match the expected format");
  return message.parsed_output as CoachOutput;
}

export async function handler(job: CoachJob): Promise<void> {
  try {
    const items = await loadDayItems(job.user, job.date, HISTORY_DAYS);
    const output = await askCoach(job, items);
    await putItem(job.user, toPlan(job.planDate, output.plan));

    if (job.mode === "debrief") {
      if (!output.debrief) throw new Error("The reply had no debrief in it");
      const current = await getItem(job.user, `DEBRIEF#${job.date}`);
      if (current?.kind !== "debrief") throw new Error("The debrief record disappeared");
      // Written last: once this says ready, the new plan is already saved.
      await putItem(job.user, {
        ...current,
        status: "ready",
        response: output.debrief.response.slice(0, 8000),
        adjustments: output.debrief.adjustments.slice(0, 5).map((a) => a.slice(0, 500)),
      });
    }
  } catch (error) {
    console.error("Coach failed", job.mode, job.date, error);
    const key = job.mode === "debrief" ? `DEBRIEF#${job.date}` : `PLAN#${job.planDate}`;
    const current = await getItem(job.user, key);
    if (current?.kind === "debrief" || current?.kind === "plan") {
      await putItem(job.user, {
        ...current,
        status: "failed",
        error: "The coach couldn't finish. Your answers are saved, so you can try again.",
      });
    }
  }
}
