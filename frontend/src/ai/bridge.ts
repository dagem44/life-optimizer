// The browser's side of frontend/server/ai.ts.
import type { ModelMessage, Source } from "../../../shared/mind.ts";

const headers = { "content-type": "application/json", "x-life-optimizer": "1" };

async function call<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/ai/${path}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, signal });
  if (!res.headers.get("content-type")?.includes("json")) throw new Error("The AI isn't connected here");
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? data.error ?? "The AI didn't answer");
  return data as T;
}

export interface AiStatus {
  ready: boolean;
  cloudReady: boolean;
  running: boolean;
  model: string;
  /** What Smart really runs on. The same model as Fast when this computer can't hold a bigger one. */
  smartModel: string;
  cloudModel: string;
  search: "full" | "basic";
}
/** How much thinking goes into a reply. "basic" has no model at all, see shared/basic.ts. */
export type Tier = "basic" | "fast" | "smart" | "cloud";

/**
 * On the hosted site there is no bridge. If he asks for it, the page talks to Ollama on the
 * computer it is open on. Ollama only allows that after he sets OLLAMA_ORIGINS himself.
 */
const DIRECT = "http://localhost:11434";
const DIRECT_KEY = "life-optimizer:direct-model";
const direct = () => localStorage.getItem(DIRECT_KEY);

export async function connectDirect(): Promise<AiStatus> {
  const res = await fetch(`${DIRECT}/api/tags`, { signal: AbortSignal.timeout(8000) });
  const { models } = (await res.json()) as { models: { name: string; size: number }[] };
  const best = [...models].filter((m) => !/embed/.test(m.name)).sort((a, b) => b.size - a.size)[0];
  if (!best) throw new Error("Ollama is running, but it has no model yet");
  localStorage.setItem(DIRECT_KEY, best.name);
  return directStatus(best.name);
}
export const disconnectDirect = () => localStorage.removeItem(DIRECT_KEY);
const directStatus = (model: string): AiStatus => ({ ready: true, cloudReady: false, running: true, model, smartModel: model, cloudModel: "", search: "basic" });

export async function aiStatus(): Promise<AiStatus | null> {
  const model = direct();
  if (model) {
    const up = await fetch(`${DIRECT}/api/tags`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
    if (up) return directStatus(model);
  }
  return import.meta.env.DEV ? call<AiStatus>("status").catch(() => null) : null;
}
/** An account file kept on this Mac, outside the repo. Null everywhere else. See frontend/server/starter.ts. */
export const findStarter = (who: string): Promise<unknown> =>
  import.meta.env.DEV ? call<{ file: unknown }>("starter", { who: who.trim().toLowerCase() }).then((r) => r.file, () => null) : Promise.resolve(null);
export const searchWeb = (query: string) => call<{ from: string; results: Source[] }>("search", { query });
export const readPage = (url: string) => call<{ title: string; text: string }>("read", { url });
export const findVideos = (query: string) => call<{ available: boolean; results: { title: string; url: string }[] }>("videos", { query });

export interface NearbyEvent { title: string; url: string; venue: string; address: string; startsAt: string; endsAt: string; about: string; lat: number; lon: number }
export const campusEvents = () => (import.meta.env.DEV ? call<{ events: NearbyEvent[] }>("events").then((r) => r.events) : Promise.resolve([]));

/** Loads the model into memory so the first reply doesn't wait for it. */
export const wakeModel = () => chatRequest({ messages: [], model: "fast" }).catch(() => undefined);

function chatRequest(body: { messages: ModelMessage[]; format?: unknown; stream?: boolean; model: Tier }, signal?: AbortSignal): Promise<Response> {
  const model = direct();
  if (!model) return fetch("/ai/chat", { method: "POST", headers, body: JSON.stringify(body), signal });
  return fetch(`${DIRECT}/api/chat`, {
    method: "POST", signal,
    body: JSON.stringify({ ...body, model, stream: body.stream === true, think: false, options: { num_ctx: 6144, num_predict: body.format ? 700 : 260, temperature: body.format ? 0.1 : 0.7 } }),
  });
}

/** Structured answer: the schema limits what the model can write. */
export async function askJson(messages: ModelMessage[], format: unknown, signal?: AbortSignal, model: Tier = "smart"): Promise<string> {
  const res = await chatRequest({ messages, format, model }, signal);
  if (!res.ok) throw new Error("The AI didn't answer");
  const data = (await res.json()) as { message?: { content: string }; choices?: { message?: { content?: string } }[] };
  return data.message?.content ?? data.choices?.[0]?.message?.content ?? "";
}

export async function streamReply(messages: ModelMessage[], onText: (soFar: string) => void, signal: AbortSignal, model: Tier = "fast"): Promise<string> {
  const res = await chatRequest({ messages, stream: true, model }, signal);
  if (!res.ok || !res.body) {
    const why = await res.json().then((d: { message?: string }) => d.message, () => undefined);
    throw new Error(why ?? "The AI didn't answer. Is Ollama running?");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    rest += value ?? "";
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop()!;
    for (const line of lines) {
      // Cloud replies arrive as "data: {...}" lines, Ollama's as plain JSON lines.
      const part = line.trim().replace(/^data:\s*/, "");
      if (!part || part === "[DONE]" || part[0] !== "{") continue;
      const data = JSON.parse(part) as { message?: { content?: string }; error?: string; choices?: { delta?: { content?: string } }[] };
      if (data.error) throw new Error(data.error);
      // Handle both Ollama format and OpenAI-compatible streaming format (cloud)
      const delta = data.message?.content ?? data.choices?.[0]?.delta?.content ?? "";
      text += delta;
      onText(text.trimStart());
    }
    if (done) return text.trim();
  }
}
