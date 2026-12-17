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
  /** His own server is connected, so Cloud is Claude. See worker/. */
  claude?: boolean;
  /** Nothing runs on this device, so Claude answers everything. */
  onlyClaude?: boolean;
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

// ---------- Claude, through his own server ----------

/** Built into the site when set, so only the passcode has to be typed. */
export const SERVER_URL: string = import.meta.env.VITE_AI_URL ?? "";
const SERVER_KEY = "life-optimizer:claude";
interface Server { url: string; passcode: string }
const server = (): Server | null => {
  try { return JSON.parse(localStorage.getItem(SERVER_KEY) ?? "null"); } catch { return null; }
};
const askServer = (s: Server, path: string, init: RequestInit = {}) =>
  fetch(`${s.url}/${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${s.passcode}` } });

async function checkServer(s: Server): Promise<{ model: string }> {
  const res = await askServer(s, "check", { signal: AbortSignal.timeout(8000) }).catch(() => { throw new Error("That server didn't answer. Check the address"); });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; model?: string; message?: string };
  if (!res.ok || !data.ok) throw new Error(data.message ?? "That address isn't a Life Optimizer server");
  return { model: data.model ?? "Claude" };
}
export async function connectClaude(address: string, passcode: string): Promise<void> {
  const url = new URL(address.trim());
  // The passcode travels with every message, so it only goes over a private connection.
  if (url.protocol !== "https:" && url.hostname !== "localhost") throw new Error("The address has to start with https://");
  const s = { url: url.href.replace(/\/+$/, ""), passcode: passcode.trim() };
  await checkServer(s);
  localStorage.setItem(SERVER_KEY, JSON.stringify(s));
}
export const disconnectClaude = () => localStorage.removeItem(SERVER_KEY);

/** Whether there's a server to keep the account on at all. */
export const serverReady = (): boolean => server() !== null;

/**
 * Asks his own server for something other than a conversation, saying which account.
 * Throws with words worth showing him, because sync failures are worth knowing about.
 */
export async function serverCall(path: string, init: RequestInit, who: string, wait: number): Promise<Response> {
  const s = server();
  if (!s) throw new Error("No server is connected");
  const res = await fetch(`${s.url}/${path}`, {
    ...init,
    headers: { "content-type": "application/json", authorization: `Bearer ${s.passcode}`, "x-life": who },
    signal: AbortSignal.timeout(wait),
  });
  if (!res.ok) {
    const said = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(said.message ?? `The server said no (${res.status})`);
  }
  return res;
}

const serverFor = (tier: Tier): Server | null => (tier === "cloud" ? server() : null);
/** Which brain writes something he didn't pick a brain for, like a quest. */
export const tierFor = (s: AiStatus, local: "fast" | "smart"): Tier => (s.onlyClaude ? "cloud" : local);

export async function aiStatus(): Promise<AiStatus | null> {
  const s = server();
  const [local, claude] = await Promise.all([localStatus(), s ? checkServer(s).catch(() => null) : null]);
  if (!claude) return local;
  return { ...(local ?? { running: false, model: "", smartModel: "", search: "basic" as const }), ready: true, cloudReady: true, cloudModel: claude.model, claude: true, onlyClaude: !local?.ready };
}

async function localStatus(): Promise<AiStatus | null> {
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
/** Looking things up goes through the Mac, so the published site can't yet. */
export const canSearch = () => import.meta.env.DEV && !direct();
export const searchWeb = (query: string) => call<{ from: string; results: Source[] }>("search", { query });
export const readPage = (url: string) => call<{ title: string; text: string }>("read", { url });
export const findVideos = (query: string) => call<{ available: boolean; results: { title: string; url: string }[] }>("videos", { query });

export interface NearbyEvent { title: string; url: string; venue: string; address: string; startsAt: string; endsAt: string; about: string; lat: number; lon: number }
/**
 * What's on near campus. His own server gathers this daily, so the live site has it;
 * before there was a server this only ever worked on his Mac.
 */
export async function campusEvents(): Promise<NearbyEvent[]> {
  const s = server();
  if (s) {
    const found = await askServer(s, "events", { signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? (r.json() as Promise<{ events: NearbyEvent[] }>) : null))
      .catch(() => null);
    if (found?.events?.length) return found.events;
  }
  if (import.meta.env.DEV) return call<{ events: NearbyEvent[] }>("events").then((r) => r.events).catch(() => []);
  return [];
}

/** Loads the model into memory so the first reply doesn't wait for it. */
export const wakeModel = () => chatRequest({ messages: [], model: "fast" }).catch(() => undefined);

/** `deep` asks for the stronger model, where there is one. */
function chatRequest(body: { messages: ModelMessage[]; format?: unknown; stream?: boolean; model: Tier; deep?: boolean }, signal?: AbortSignal): Promise<Response> {
  const s = serverFor(body.model);
  if (s) return askServer(s, "chat", { method: "POST", signal, body: JSON.stringify({ messages: body.messages, format: body.format, stream: body.stream === true, deep: body.deep === true }) });
  const model = direct();
  if (!model) return fetch("/ai/chat", { method: "POST", headers, body: JSON.stringify(body), signal });
  return fetch(`${DIRECT}/api/chat`, {
    method: "POST", signal,
    body: JSON.stringify({ ...body, model, stream: body.stream === true, think: false, options: { num_ctx: 6144, num_predict: body.format ? 700 : 260, temperature: body.format ? 0.1 : 0.7 } }),
  });
}

/** Structured answer: the schema limits what the model can write. */
export async function askJson(messages: ModelMessage[], format: unknown, signal?: AbortSignal, model: Tier = "smart", deep = false): Promise<string> {
  const res = await chatRequest({ messages, format, model, deep }, signal);
  if (!res.ok) throw new Error("The AI didn't answer");
  const data = (await res.json()) as { message?: { content: string }; choices?: { message?: { content?: string } }[]; content?: { type: string; text?: string }[] };
  // Ollama, OpenAI-style services and Claude each put the words somewhere else.
  return data.message?.content ?? data.choices?.[0]?.message?.content ?? data.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
}

export async function streamReply(messages: ModelMessage[], onText: (soFar: string) => void, signal: AbortSignal, model: Tier = "fast", deep = false): Promise<string> {
  const res = await chatRequest({ messages, stream: true, model, deep }, signal);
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
      const data = JSON.parse(part) as { message?: { content?: unknown }; error?: string | object; choices?: { delta?: { content?: string } }[]; delta?: { type?: string; text?: string } };
      if (data.error) throw new Error(typeof data.error === "string" ? data.error : "The AI stopped partway. Try again");
      // Ollama, OpenAI-style services and Claude, in that order.
      const ollama = typeof data.message?.content === "string" ? data.message.content : undefined;
      const delta = ollama ?? data.choices?.[0]?.delta?.content ?? (data.delta?.type === "text_delta" ? data.delta.text : undefined) ?? "";
      text += delta;
      onText(text.trimStart());
    }
    if (done) return text.trim();
  }
}
