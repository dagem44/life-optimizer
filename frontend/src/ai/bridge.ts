// The browser's side of frontend/server/ai.ts.
import type { ModelMessage, Source, ToolBlock, ToolCall, TurnMessage } from "../../../shared/mind.ts";
import { forgetMine, readMine, whoAmI, writeMine } from "../data/mine.ts";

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
  /** Kept because the dev server still reports it. There is one local model, and this is it. */
  smartModel: string;
  cloudModel: string;
  search: "full" | "basic";
  /** His own server is connected, so Cloud is Claude. See worker/. */
  claude?: boolean;
  /** Nothing runs on this device, so Claude answers everything. */
  onlyClaude?: boolean;
}
/** How much thinking goes into a reply. "basic" has no model at all, see shared/basic.ts. */
/** "local" is the model on his own machine. Fast and Smart were two names for it. */
export type Tier = "basic" | "local" | "cloud";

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
/** His own server and passcode. The one key here that must never cross accounts. */
const SERVER = "claude";
/**
 * The ticket is what every real request carries. The passcode only asks whether the
 * server is alive and collects the ticket, so a stolen ticket is one account rather
 * than the whole server.
 */
interface Server { url: string; passcode: string; ticket?: string }
const server = (): Server | null => {
  try { return JSON.parse(readMine(SERVER, "life-optimizer:claude") ?? "null"); } catch { return null; }
};
/** Only /check and /enrol take the passcode. */
const askWithPasscode = (s: Server, path: string, init: RequestInit = {}) =>
  fetch(`${s.url}/${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${s.passcode}` } });

/**
 * The ticket for whoever is signed in, collected the first time it's needed. An older
 * connection that predates tickets has none saved, so it quietly collects one rather
 * than making him type the passcode again.
 */
async function ticketFor(s: Server): Promise<string | null> {
  if (s.ticket) return s.ticket;
  const res = await askWithPasscode(s, "enrol", {
    method: "POST", body: JSON.stringify({ who: whoAmI() }), signal: AbortSignal.timeout(10_000),
  });
  // A server deployed before tickets existed has no such route. The passcode still works
  // there, so the app keeps running whichever order he updates the two halves in.
  if (res.status === 404) return null;
  const data = (await res.json().catch(() => ({}))) as { ticket?: string; message?: string };
  if (!res.ok || !data.ticket) throw new Error(data.message ?? "The server wouldn't give this account a ticket");
  writeMine(SERVER, JSON.stringify({ ...s, ticket: data.ticket }));
  return data.ticket;
}

async function askServer(s: Server, path: string, init: RequestInit = {}): Promise<Response> {
  const ticket = await ticketFor(s);
  // x-life goes along only for an older server, which decides the account from it. A
  // server that understands tickets ignores the header entirely.
  const go = (t: string | null) => fetch(`${s.url}/${path}`, {
    ...init,
    headers: { "content-type": "application/json", authorization: `Bearer ${t ?? s.passcode}`, ...(t ? {} : { "x-life": whoAmI() }) },
  });
  const res = await go(ticket);
  // A ticket stops working when he rotates the passcode on the server. Collect a fresh
  // one once rather than telling him to reconnect.
  if (res.status !== 401 && res.status !== 403 || !ticket) return res;
  writeMine(SERVER, JSON.stringify({ ...s, ticket: undefined }));
  const again = await ticketFor({ ...s, ticket: undefined }).catch(() => null);
  return again ? go(again) : res;
}

async function checkServer(s: Server): Promise<{ model: string }> {
  const res = await askWithPasscode(s, "check", { signal: AbortSignal.timeout(8000) }).catch(() => { throw new Error("That server didn't answer. Check the address"); });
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
  writeMine(SERVER, JSON.stringify(s));
}
export const disconnectClaude = () => forgetMine(SERVER);

/** Whether there's a server to keep the account on at all. */
export const serverReady = (): boolean => server() !== null;

/**
 * Asks his own server for something other than a conversation. Which account it is comes
 * from the ticket now, not from a header the caller fills in, so there is no longer a
 * caller that can name someone else's account.
 * Throws with words worth showing him, because sync failures are worth knowing about.
 */
export async function serverCall(path: string, init: RequestInit, wait: number): Promise<Response> {
  const s = server();
  if (!s) throw new Error("No server is connected");
  const res = await askServer(s, path, { ...init, signal: AbortSignal.timeout(wait) });
  if (!res.ok) {
    const said = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(said.message ?? `The server said no (${res.status})`);
  }
  return res;
}

const serverFor = (tier: Tier): Server | null => (tier === "cloud" ? server() : null);
/** Which brain writes something he didn't pick a brain for, like a quest. */
export const tierFor = (s: AiStatus): Tier => (s.onlyClaude ? "cloud" : "local");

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
export const wakeModel = () => chatRequest({ messages: [], model: "local" }).catch(() => undefined);

/** `deep` asks for the stronger model, where there is one. */
function chatRequest(body: { messages: TurnMessage[]; format?: unknown; stream?: boolean; model: Tier; deep?: boolean; tools?: boolean }, signal?: AbortSignal): Promise<Response> {
  const s = serverFor(body.model);
  if (s) return askServer(s, "chat", { method: "POST", signal, body: JSON.stringify({ messages: body.messages, format: body.format, stream: body.stream === true, deep: body.deep === true, tools: body.tools === true }) });
  const model = direct();
  if (!model) return fetch("/ai/chat", { method: "POST", headers, body: JSON.stringify(body), signal });
  return fetch(`${DIRECT}/api/chat`, {
    method: "POST", signal,
    body: JSON.stringify({ ...body, model, stream: body.stream === true, think: false, options: { num_ctx: 6144, num_predict: body.format ? 700 : 260, temperature: body.format ? 0.1 : 0.7 } }),
  });
}

/** Structured answer: the schema limits what the model can write. */
export async function askJson(messages: ModelMessage[], format: unknown, signal?: AbortSignal, model: Tier = "local", deep = false): Promise<string> {
  const res = await chatRequest({ messages, format, model, deep }, signal);
  if (!res.ok) throw new Error("The AI didn't answer");
  const data = (await res.json()) as { message?: { content: string }; choices?: { message?: { content?: string } }[]; content?: { type: string; text?: string }[] };
  // Ollama, OpenAI-style services and Claude each put the words somewhere else.
  return data.message?.content ?? data.choices?.[0]?.message?.content ?? data.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
}

export async function streamReply(messages: ModelMessage[], onText: (soFar: string) => void, signal: AbortSignal, model: Tier = "local", deep = false): Promise<string> {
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

/**
 * One turn of a conversation that may use tools. Words still arrive as they're written,
 * so he watches it think; anything it wants to *do* is collected and handed back for the
 * app to carry out. Only Claude does this; the small local models get no tools.
 */
export async function streamTurn(
  messages: TurnMessage[],
  onText: (soFar: string) => void,
  signal: AbortSignal,
  deep = false,
): Promise<{ text: string; calls: ToolCall[]; blocks: ToolBlock[] }> {
  const res = await chatRequest({ messages, stream: true, model: "cloud", deep, tools: true }, signal);
  if (!res.ok || !res.body) {
    const why = await res.json().then((d: { message?: string }) => d.message, () => undefined);
    throw new Error(why ?? "The AI didn't answer");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  let text = "";
  // Claude sends each block's content as deltas, so a tool's arguments arrive as fragments
  // of JSON that are only valid once the block closes.
  const building = new Map<number, { id: string; name: string; json: string }>();
  const calls: ToolCall[] = [];
  const blocks: ToolBlock[] = [];

  const close = (at: number) => {
    const made = building.get(at);
    if (!made) return;
    building.delete(at);
    let input: Record<string, unknown> = {};
    try { input = made.json.trim() ? (JSON.parse(made.json) as Record<string, unknown>) : {}; } catch { return; }
    calls.push({ id: made.id, name: made.name, input });
    blocks.push({ type: "tool_use", id: made.id, name: made.name, input });
  };

  for (;;) {
    const { value, done } = await reader.read();
    rest += value ?? "";
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop()!;
    for (const line of lines) {
      const part = line.trim().replace(/^data:\s*/, "");
      if (!part || part === "[DONE]" || part[0] !== "{") continue;
      const data = JSON.parse(part) as {
        type?: string; index?: number; error?: string | object;
        content_block?: { type?: string; id?: string; name?: string };
        delta?: { type?: string; text?: string; partial_json?: string };
      };
      if (data.error) throw new Error(typeof data.error === "string" ? data.error : "The AI stopped partway. Try again");
      const at = data.index ?? 0;
      if (data.type === "content_block_start" && data.content_block?.type === "tool_use") {
        building.set(at, { id: data.content_block.id ?? "", name: data.content_block.name ?? "", json: "" });
      } else if (data.delta?.type === "input_json_delta") {
        const made = building.get(at);
        if (made) made.json += data.delta.partial_json ?? "";
      } else if (data.type === "content_block_stop") {
        close(at);
      } else if (data.delta?.type === "text_delta") {
        text += data.delta.text ?? "";
        onText(text.trimStart());
      }
    }
    if (done) break;
  }
  for (const at of [...building.keys()]) close(at);
  if (text.trim()) blocks.unshift({ type: "text", text: text.trim() });
  return { text: text.trim(), calls, blocks };
}
