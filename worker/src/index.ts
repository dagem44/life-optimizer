// The server between the app and Claude. It exists so the API key never reaches a browser:
// the app sends a passcode, this checks it, counts the call, and passes it on with the key.
// It also holds the account itself, so a phone and a laptop are one life (see life.ts).
// Nothing anyone writes is ever logged.
import { Life, soundKey } from "./life.ts";
import { itemKey } from "../../shared/logic.ts";
import { findsPrompt, readFinds } from "../../shared/finds.ts";
import { nightPrompt, nightSchema, picture, readNight, readWeek, week, weekPrompt, weekSchema, worthReviewing, worthThinking, type Answer } from "../../shared/night.ts";
import type { Item, Memory, Mission, NightNote, Section, World } from "../../shared/schema.ts";
import { TOOLS } from "../../shared/tools.ts";
import { gather, stale, type Gathered } from "./events.ts";
import { tell, type Listener } from "./push.ts";
import { holder, issue } from "./tickets.ts";
export { Life };

export interface Env {
  ANTHROPIC_API_KEY: string;
  /** Public by design: the browser needs it to subscribe. Absent means no notifications. */
  VAPID_PUBLIC?: string;
  VAPID_PRIVATE?: string;
  PUSH_CONTACT?: string;
  PASSCODE: string;
  ALLOWED_ORIGINS: string;
  CHAT_MODEL: string;
  DEEP_MODEL: string;
  DAILY_CALLS: string;
  DAILY_DEEP_CALLS: string;
  USAGE: Namespace;
  LIFE: Namespace;
  /** Only for testing against a stand-in. */
  API_URL?: string;
}

const MAX_CHARS = 60_000;
const MIN_PASSCODE = 16;

interface Stub { fetch(url: string, init?: RequestInit): Promise<Response> }
interface Namespace { idFromName(name: string): unknown; get(id: unknown): Stub }

/** A turn is either plain words or, once tools are in play, Claude's own content blocks. */
type Said = string | { type: string }[];
interface Message { role: "system" | "user" | "assistant"; content: Said }
interface Ask { messages: Message[]; format?: unknown; stream: boolean; deep: boolean; tools: boolean }

/** Blocks are passed back and forth untouched, so only their shape is checked. */
const soundSaid = (said: unknown): said is Said =>
  typeof said === "string"
    ? said.trim().length > 0
    : Array.isArray(said) && said.length > 0 && said.length <= 40 &&
      said.every((b) => b && typeof b === "object" && typeof (b as { type?: unknown }).type === "string");

const sizeOf = (said: Said) => (typeof said === "string" ? said.length : JSON.stringify(said).length);

/** Checks what the app sent. Null when it isn't a conversation. */
export function readAsk(body: unknown): Ask | null {
  const b = body as Partial<Ask> | null;
  if (!b || !Array.isArray(b.messages) || !b.messages.length || b.messages.length > 80) return null;
  let size = b.format ? JSON.stringify(b.format).length : 0;
  for (const m of b.messages) {
    if (!m || !["system", "user", "assistant"].includes(m.role) || !soundSaid(m.content)) return null;
    size += sizeOf(m.content);
  }
  if (size > MAX_CHARS || b.messages.at(-1)!.role !== "user") return null;
  return { messages: b.messages, format: b.format, stream: b.stream === true, deep: b.deep === true, tools: b.tools === true };
}

/** Claude wants every object closed, and doesn't take list lengths. The app checks lengths itself. */
export function cleanSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(cleanSchema);
  if (!schema || typeof schema !== "object") return schema;
  const s = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(s)) {
    if (key === "properties") out[key] = Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, cleanSchema(v)]));
    else if (key !== "maxItems" || typeof value !== "number") out[key] = cleanSchema(value);
  }
  if (s.type === "object") out.additionalProperties = false;
  return out;
}

export function toClaude(ask: Ask, model: string) {
  // Claude takes its instructions apart from the conversation, and a conversation that opens with the person.
  const system = ask.messages.filter((m) => m.role === "system" && typeof m.content === "string").map((m) => m.content as string).join("\n\n");
  const talk = ask.messages.filter((m) => m.role !== "system");
  if (talk[0]!.role === "assistant") talk.unshift({ role: "user", content: "(opens the app)" });
  return {
    model, stream: ask.stream,
    // Room for thinking as well as the answer: both count.
    max_tokens: ask.deep ? 6000 : 3000,
    ...(system ? { system } : {}),
    messages: talk,
    // The definitions live here, not in the app: a browser may ask for tools, never
    // describe them. That keeps what Claude is offered to what this server will honour.
    ...(ask.tools ? { tools: TOOLS } : {}),
    output_config: { effort: ask.deep ? "medium" : "low", ...(ask.format ? { format: { type: "json_schema", schema: cleanSchema(ask.format) } } : {}) },
  };
}

/** Compares without giving away how much of a guess was right. */
async function samePasscode(given: string, real: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([hash(given), hash(real)]);
  let different = 0;
  for (let i = 0; i < a.length; i++) different |= a[i]! ^ b[i]!;
  return different === 0;
}

const whatWentWrong = (status: number): [number, string] =>
  status === 401 || status === 403 ? [502, "Claude didn't accept the server's key. Set ANTHROPIC_API_KEY again"]
    : status === 429 || status === 529 ? [503, "Claude is busy or the account hit its limit. Try again in a minute"]
      : [502, "Claude couldn't answer that. If it keeps happening, check the account has credit"];

export default {
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    // Nudges first: a slow events fetch must never cost him his morning.
    // Nudges first, then the night, then the events: each must not delay the one before.
    ctx.waitUntil(rounds(env).then(() => nights(env)).then(() => weeks(env)).then(() => finds(env)).then(() => refreshEvents(env)));
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("origin") ?? "";
    const allowed = env.ALLOWED_ORIGINS.split(",").map((o) => o.trim()).includes(origin);
    const headers: Record<string, string> = {
      vary: "origin", "cache-control": "no-store",
      ...(allowed ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type, x-life", "access-control-allow-methods": "GET, POST" } : {}),
    };
    const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { ...headers, "content-type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers });
    if (!allowed) return json(403, { message: "This server only answers the Life Optimizer app" });
    if (!env.ANTHROPIC_API_KEY || (env.PASSCODE ?? "").length < MIN_PASSCODE) {
      return json(500, { message: `The server isn't finished. It needs ANTHROPIC_API_KEY, and a PASSCODE of at least ${MIN_PASSCODE} characters` });
    }
    const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    const path = new URL(request.url).pathname;

    // Two ways in. The passcode says "I am allowed to use this server at all" and can do
    // nothing but ask if it is alive and collect a ticket. A ticket says "I am this one
    // account", and everything that touches someone's life needs one. A header saying
    // which account to open is no longer trusted, because anyone could write one.
    const bearer = await holder(given, env.PASSCODE);
    const byPasscode = bearer ? false : await samePasscode(given, env.PASSCODE);
    if (!bearer && !byPasscode) return json(401, { message: "That passcode isn't right" });

    if (path === "/enrol" && request.method === "POST") {
      if (!byPasscode) return json(403, { message: "A ticket can't ask for another ticket" });
      let asked: unknown = null;
      try { asked = (JSON.parse(await request.text()) as { who?: unknown }).who; } catch { /* not JSON */ }
      const name = soundKey(asked);
      if (!name) return json(400, { message: "That request didn't say which account it's for" });
      return json(200, { ticket: await issue(name, env.PASSCODE) });
    }

    if (path === "/check" && request.method === "GET") {
      return json(200, { ok: true, model: env.CHAT_MODEL, deepModel: env.DEEP_MODEL, keeps: true, push: pushReady(env) ? env.VAPID_PUBLIC : null });
    }

    // The same for everyone, so it needs no account: what's on near campus.
    if (path === "/events" && request.method === "GET") {
      const had = (await (await roster(env).fetch("https://life/events")).json()) as Gathered;
      return json(200, { events: had.events, at: had.at });
    }

    // The account's own store. The ticket says whose it is; nothing else gets a say.
    if (path === "/items" || path === "/forget" || path === "/listen") {
      const who = bearer;
      if (!who) return json(403, { message: "This needs an account ticket. Reconnect to the server to get one." });
      const life = env.LIFE.get(env.LIFE.idFromName(who));
      // A device that wants telling puts its account on the roster, which is the only
      // way the nightly job knows the account exists.
      // Anyone whose account is on the server joins the roster, so the night can find
      // them. Before, only someone who had turned on notifications was ever visited.
      if (path === "/listen" || (path === "/items" && request.method === "POST")) {
        await roster(env).fetch("https://life/joined", { method: "POST", body: JSON.stringify({ who }) });
      }
      const inner = path === "/items" ? (request.method === "GET" ? "/pull" : "/push") : path;
      const since = new URL(request.url).searchParams.get("since") ?? "0";
      const answer = await life.fetch(`https://life${inner}?since=${encodeURIComponent(since)}`, {
        method: request.method === "GET" ? "GET" : "POST",
        ...(request.method === "GET" ? {} : { body: await request.text() }),
      });
      return new Response(answer.body, { status: answer.status, headers: { ...headers, "content-type": "application/json" } });
    }

    if (path !== "/chat" || request.method !== "POST") return json(404, { message: "No such route" });
    // Talking to Claude spends his money, so it is account work too.
    if (!bearer) return json(403, { message: "This needs an account ticket. Reconnect to the server to get one." });

    const raw = await request.text();
    let ask: Ask | null = null;
    try { ask = raw.length <= MAX_CHARS * 2 ? readAsk(JSON.parse(raw)) : null; } catch { /* not JSON */ }
    if (!ask) return json(400, { message: "That message couldn't be read, or it's too long" });

    const counter = env.USAGE.get(env.USAGE.idFromName("everyone"));
    const limits = new URLSearchParams({ all: env.DAILY_CALLS, deep: env.DAILY_DEEP_CALLS, want: ask.deep ? "deep" : "chat" });
    const { use } = (await (await counter.fetch(`https://usage/?${limits}`)).json()) as { use: "deep" | "chat" | "none" };
    if (use === "none") return json(429, { message: "That's all the AI messages for today. It starts again at midnight UTC" });

    const call = { ...ask, deep: use === "deep" };
    let answer: Response;
    try {
      answer = await fetch(env.API_URL ?? "https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(toClaude(call, call.deep ? env.DEEP_MODEL : env.CHAT_MODEL)),
        signal: request.signal,
      });
    } catch {
      return json(502, { message: "Claude couldn't be reached. Try again" });
    }
    if (!answer.ok) {
      const type = await answer.json().then((d) => (d as { error?: { type?: string } }).error?.type, () => undefined);
      console.error("Claude answered", answer.status, type);
      const [status, message] = whatWentWrong(answer.status);
      return json(status, { message });
    }
    return new Response(answer.body, { headers: { ...headers, "content-type": answer.headers.get("content-type") ?? "application/json" } });
  },
};

interface Storage { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> }

/** Counts today's calls. One copy exists, so two calls at once can't both take the last one. */
export class Usage {
  private storage: Storage;
  constructor(state: { storage: Storage }) { this.storage = state.storage; }

  async fetch(request: Request | string): Promise<Response> {
    const q = new URL(typeof request === "string" ? request : request.url).searchParams;
    const day = new Date().toISOString().slice(0, 10);
    const saved = await this.storage.get<{ day: string; all: number; deep: number }>("today");
    const today = saved?.day === day ? saved : { day, all: 0, deep: 0 };
    // A limit that isn't a number allows nothing, rather than everything.
    const room = (used: number, limit: string | null) => used < (Number(limit) || 0);
    if (!room(today.all, q.get("all"))) return Response.json({ use: "none" });
    const use = q.get("want") === "deep" && room(today.deep, q.get("deep")) ? "deep" : "chat";
    await this.storage.put("today", { day, all: today.all + 1, deep: today.deep + (use === "deep" ? 1 : 0) });
    return Response.json({ use });
  }
}

// ---------- Reaching out ----------

const ROSTER = "~everyone";
const roster = (env: Env) => env.LIFE.get(env.LIFE.idFromName(ROSTER));
const pushReady = (env: Env): boolean => Boolean(env.VAPID_PUBLIC && env.VAPID_PRIVATE && env.PUSH_CONTACT);

interface Due { to: Listener; say: unknown; mark: string; at: string }

/**
 * Runs every hour and says nothing almost every time. A device is told at the hour it
 * asked for, in its own timezone, and only when there's something real to say.
 */
/** Refreshes the shared events, but only when the copy on the shelf has gone off. */
export async function refreshEvents(env: Env, now = Date.now()): Promise<number> {
  const shelf = roster(env);
  const had = (await (await shelf.fetch("https://life/events")).json()) as Gathered;
  if (!stale(had, now)) return 0;
  const events = await gather().catch(() => []);
  // An empty gather means the source moved or went down. Keeping yesterday's beats
  // showing him an empty map and calling that the truth.
  if (!events.length) return 0;
  await shelf.fetch("https://life/events", { method: "POST", body: JSON.stringify({ events }) });
  return events.length;
}

export async function rounds(env: Env, now = Date.now()): Promise<{ sent: number; dropped: number }> {
  if (!pushReady(env)) return { sent: 0, dropped: 0 };
  const keys = { public: env.VAPID_PUBLIC!, private: env.VAPID_PRIVATE!, who: env.PUSH_CONTACT! };
  const { everyone } = (await (await roster(env).fetch("https://life/everyone")).json()) as { everyone: string[] };

  let sent = 0;
  let dropped = 0;
  for (const who of everyone) {
    const life = env.LIFE.get(env.LIFE.idFromName(who));
    const { due } = (await (await life.fetch(`https://life/due?now=${now}`)).json()) as { due: Due[] };
    if (!due.length) continue;
    const marks: string[] = [];
    const gone: string[] = [];
    for (const one of due) {
      // One slow push service must not cost the rest of the roster its morning.
      const told = await tell(one.to, one.say, keys).catch(() => ({ ok: false, gone: false, status: 0 }));
      if (told.ok) { marks.push(one.mark); sent++; }
      else if (told.gone) { gone.push(one.at); dropped++; }
    }
    if (marks.length || gone.length) {
      await life.fetch("https://life/told", { method: "POST", body: JSON.stringify({ marks, gone }) });
    }
  }
  return { sent, dropped };
}

// ---------- The night ----------

/** One call to Claude, no streaming, for the jobs nobody is watching. */
async function think(env: Env, system: string, say: string, schema: unknown, deep = true): Promise<unknown | null> {
  const res = await fetch(env.API_URL ?? "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: deep ? env.DEEP_MODEL : env.CHAT_MODEL,
      max_tokens: 2000,
      system,
      messages: [{ role: "user", content: say }],
      output_config: { effort: deep ? "medium" : "low", format: { type: "json_schema", schema: cleanSchema(schema) } },
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { content?: { type?: string; text?: string }[] } | null;
  const text = body?.content?.find((c) => c.type === "text")?.text;
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * Runs in his small hours, wherever he is. Most nights it changes two or three things and
 * costs a fraction of a cent. It is deliberately quiet: a map that has moved a little by
 * morning is the point, a map he doesn't recognise is not.
 */
export async function nights(env: Env, now = Date.now(), hour = 3): Promise<{ visited: number; changed: number }> {
  const { everyone } = (await (await roster(env).fetch("https://life/everyone")).json()) as { everyone: string[] };
  let visited = 0;
  let changed = 0;
  for (const who of everyone) {
    const life = env.LIFE.get(env.LIFE.idFromName(who));
    const due = (await (await life.fetch(`https://life/night?now=${now}&hour=${hour}`)).json()) as { due: boolean; date?: string; items?: Item[] };
    if (!due.due || !due.date) continue;
    visited++;
    // Marked before the thinking, not after: a model that fails must not be retried in a
    // loop at his expense, and tomorrow night comes round soon enough.
    await life.fetch("https://life/thought", { method: "POST", body: JSON.stringify({ date: due.date }) });

    const items = due.items ?? [];
    const night = picture(items, due.date);
    if (!worthThinking(night)) continue;
    const answer = await think(env, nightPrompt(night), "Change the map for tomorrow.", nightSchema);
    if (!answer) continue;
    const missions = items.filter((i): i is Mission => (i as { kind?: string }).kind === "mission");
    const visible = items.filter((i): i is Section => (i as { kind?: string }).kind === "section" && !(i as Section).hidden);
    const { items: write } = readNight(answer as Answer, night, missions, due.date, visible);
    if (!write.length) continue;
    // Leave a note of what was done. The AI is the player in this game and it moves while
    // he sleeps; a map that has quietly changed overnight with nothing to say so is the
    // one part of the idea the app never showed him.
    const touched = write.filter((i): i is Mission => (i as { kind?: string }).kind === "mission");
    const note: NightNote = {
      kind: "night", date: due.date,
      put: touched.filter((m) => m.state === "open").slice(0, 4).map((m) => m.title),
      took: touched.filter((m) => m.state !== "open").slice(0, 4).map((m) => m.title),
    };
    await life.fetch("https://life/push", {
      method: "POST",
      body: JSON.stringify({ items: [...write, note].map((item) => ({ key: itemKey(item), item })) }),
    });
    changed += write.length;
  }
  return { visited, changed };
}

/**
 * Sunday evening. One honest look back at the week, and up to three things to aim at.
 * Written while he's out living it, so it's waiting rather than interrupting.
 */
export async function weeks(env: Env, now = Date.now(), hour = 18): Promise<{ written: number }> {
  const { everyone } = (await (await roster(env).fetch("https://life/everyone")).json()) as { everyone: string[] };
  let written = 0;
  for (const who of everyone) {
    const life = env.LIFE.get(env.LIFE.idFromName(who));
    const due = (await (await life.fetch(`https://life/sunday?now=${now}&hour=${hour}`)).json()) as { due: boolean; date?: string; items?: Item[] };
    if (!due.due || !due.date) continue;
    await life.fetch("https://life/reviewed", { method: "POST", body: JSON.stringify({ date: due.date }) });

    const theirs = week(due.items ?? [], due.date);
    if (!worthReviewing(theirs)) continue;
    const answer = await think(env, weekPrompt(theirs), "How did their week go?", weekSchema);
    const review = answer ? readWeek(answer as { said?: unknown; next?: unknown }, due.date) : null;
    if (!review) continue;
    await life.fetch("https://life/push", { method: "POST", body: JSON.stringify({ items: [{ key: itemKey(review), item: review }] }) });
    written++;
  }
  return { written };
}

/**
 * Once a week, what's actually on near him. This is the only place the server searches
 * the web, and it costs a little more than an ordinary call, so it runs on one morning
 * rather than every night. It stays off entirely until web search is turned on in his
 * Console: without that the call fails and nothing is written, which is the right
 * outcome for a feature nobody has asked to pay for.
 */
export async function finds(env: Env, now = Date.now(), hour = 7): Promise<{ found: number }> {
  const { everyone } = (await (await roster(env).fetch("https://life/everyone")).json()) as { everyone: string[] };
  let found = 0;
  for (const who of everyone) {
    const life = env.LIFE.get(env.LIFE.idFromName(who));
    const due = (await (await life.fetch(`https://life/looking?now=${now}&hour=${hour}`)).json()) as { due: boolean; date?: string; items?: Item[] };
    if (!due.due || !due.date) continue;
    await life.fetch("https://life/looked", { method: "POST", body: JSON.stringify({ date: due.date }) });

    const items = due.items ?? [];
    const world = items.find((i): i is World => (i as { kind?: string }).kind === "world");
    const where = world?.base?.label;
    // Without somewhere to look, a search would invent a city for him.
    if (!where) continue;
    const memory = items.find((i): i is Memory => (i as { kind?: string }).kind === "memory");
    const looking = {
      date: due.date, where,
      notes: memory?.core ?? { about: "", people: "", now: "", style: "", avoid: "" },
      sections: items.filter((i): i is Section => (i as { kind?: string }).kind === "section" && !(i as Section).hidden)
        .map((s) => ({ id: s.id, name: s.name, intent: s.intent })),
      already: items.filter((i): i is Mission => (i as { kind?: string }).kind === "mission").map((m) => m.title).slice(0, 40),
    };
    const said = await search(env, findsPrompt(looking));
    if (!said) continue;
    const write = readFinds(said, looking, due.date);
    if (!write.length) continue;
    await life.fetch("https://life/push", { method: "POST", body: JSON.stringify({ items: write.map((item) => ({ key: itemKey(item), item })) }) });
    found += write.length;
  }
  return { found };
}

/** One call with the web behind it. Returns the words, or nothing if it didn't work. */
async function search(env: Env, say: string): Promise<string | null> {
  const res = await fetch(env.API_URL ?? "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: env.DEEP_MODEL,
      max_tokens: 3000,
      messages: [{ role: "user", content: say }],
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }],
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { content?: { type?: string; text?: string }[] } | null;
  return body?.content?.filter((c) => c.type === "text").map((c) => c.text).join("\n") || null;
}
