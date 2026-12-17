// The bridge between the app and the outside world while it runs on this Mac: the
// local model (Ollama) and the internet. Only exists in the dev server, only answers
// the app itself, and never reaches private network addresses for a web page.
import { lookup as dnsLookup } from "node:dns";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { join } from "node:path";
import { totalmem } from "node:os";
import type { Plugin } from "vite";
import { findStarter } from "./starter.ts";
import { parseEventPage, parseEventList, type CampusEvent } from "../../shared/events.ts";

const OLLAMA = "http://127.0.0.1:11434";
const AGENT = "life-optimizer-local/1.0";

/** Read from .env.local (see .env.example), so a key there is enough. */
export const settings = (env: Record<string, string | undefined>) => ({
  fast: env.LIFE_MODEL_FAST || "huihui_ai/gemma-4-abliterated:E2b-qat",
  /** Answers while the one above isn't downloaded. */
  spare: "huihui_ai/qwen3.5-abliterated:4B",
  smart: env.LIFE_MODEL_SMART || "huihui_ai/gemma-4-abliterated:12b",
  // Any OpenAI-compatible service. DeepSeek is the cheap default. Nothing is sent without a key.
  cloudUrl: env.LIFE_CLOUD_URL || "https://api.deepseek.com/v1/chat/completions",
  cloudModel: env.LIFE_CLOUD_MODEL || "deepseek-chat",
  cloudKey: env.LIFE_CLOUD_KEY || "",
});
type Settings = ReturnType<typeof settings>;

interface Installed { name: string; size: number }
const installedModels = () =>
  fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2500) }).then((r) => r.json() as Promise<{ models: Installed[] }>).then((t) => t.models, () => null);

const has = (models: Installed[] | null, name: string) => Boolean(models?.some((m) => m.name.toLowerCase() === name.toLowerCase()));
export const fastModel = (s: Pick<Settings, "fast" | "spare">, models: Installed[] | null) => (!has(models, s.fast) && has(models, s.spare) ? s.spare : s.fast);

/** The bigger model only when it is installed and fits in memory next to everything else. Otherwise the fast one thinks twice. */
export function smartModel(s: Pick<Settings, "fast" | "spare" | "smart">, models: Installed[] | null, memory: number): string {
  const big = models?.find((m) => m.name.toLowerCase() === s.smart.toLowerCase());
  return big && big.size * 1.2 < memory * 0.7 ? s.smart : fastModel(s, models);
}

// ---------- Reading public pages ----------

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
// Only global unicast is public; everything else in IPv6 is local, mapped or reserved.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
blocked.addSubnet("2001::", 32, "ipv6");

export const isPublicAddress = (ip: string): boolean =>
  isIP(ip) === 4 ? !blocked.check(ip, "ipv4") : isIP(ip) === 6 ? globalV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6") : false;

function getPublic(url: URL): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(url.protocol) || url.username || (url.port && url.port !== "443" && url.port !== "80")) {
      return reject(new Error("That address can't be opened"));
    }
    if (isIP(host) && !isPublicAddress(host)) return reject(new Error("That address is private"));
    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = send(url, {
      headers: { "user-agent": AGENT, accept: "text/html,text/plain,application/json" },
      signal: AbortSignal.timeout(15_000),
      // Checked at connection time, so a name can't point somewhere else a moment later.
      lookup: (name, options, done) =>
        dnsLookup(name, { ...options, all: true }, (error, found) => {
          if (error) return done(error, "", 4);
          const list = found.filter((a) => isPublicAddress(a.address));
          if (!list.length) return done(new Error("That address is private"), "", 4);
          if (options.all) (done as unknown as (e: null, a: typeof list) => void)(null, list);
          else done(null, list[0]!.address, list[0]!.family);
        }),
    }, resolve);
    req.on("error", reject);
    req.end();
  });
}

async function fetchText(address: string, limit = 2_000_000): Promise<string> {
  let url = new URL(address);
  for (let hop = 0; hop < 5; hop++) {
    const res = await getPublic(url);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.resume();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (status !== 200) {
      res.resume();
      throw new Error(`The page answered ${status}`);
    }
    if (!/text\/|json|xml/.test(res.headers["content-type"] ?? "")) {
      res.destroy();
      throw new Error("That isn't a page I can read");
    }
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of res) {
      size += (chunk as Buffer).length;
      if (size > limit) break;
      parts.push(chunk as Buffer);
    }
    return Buffer.concat(parts).toString("utf8");
  }
  throw new Error("That page redirects too many times");
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: ", ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…" };
export const pageText = (html: string) =>
  html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.replace(/^#x?/i, ""), /^#x/i.test(e) ? 16 : 10) || 32)) : entities[e.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();

// ---------- Searching ----------

interface Found { title: string; url: string; text: string }
let keylessPausedUntil = 0;

async function tavily(query: string, key: string | undefined, extra: Record<string, unknown> = {}): Promise<Found[] | null> {
  if (!key && Date.now() < keylessPausedUntil) return null;
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : { "x-tavily-access-mode": "keyless" }) },
    body: JSON.stringify({ query, max_results: 4, ...extra }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 429) keylessPausedUntil = Date.now() + Math.max(60, Number(res.headers.get("retry-after")) || 60) * 1000;
  if (!res.ok) return null;
  const data = (await res.json()) as { results?: { title: string; url: string; content: string }[] };
  return (data.results ?? []).filter((r) => r.url.startsWith("https://")).map((r) => ({ title: r.title, url: r.url, text: r.content }));
}

async function wikipedia(query: string, limit: number): Promise<Found[]> {
  const params = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrsearch: query, gsrlimit: String(limit),
    prop: "extracts|info", exintro: "1", explaintext: "1", exchars: "1000", inprop: "url",
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) return [];
  const data = (await res.json()) as { query?: { pages: Record<string, { title: string; fullurl: string; extract?: string; index: number }> } };
  return Object.values(data.query?.pages ?? {})
    .sort((a, b) => a.index - b.index)
    .filter((p) => p.extract)
    .map((p) => ({ title: p.title, url: p.fullurl, text: p.extract! }));
}

async function search(query: string, key?: string) {
  const web = await tavily(query, key).catch(() => null);
  if (web?.length) return { from: "web", results: web };
  // Extra words pull Wikipedia off course, so a name in the query is also searched by itself.
  const name = query.match(/\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)*/u)?.[0];
  const [named, wide] = await Promise.all([name && name !== query ? wikipedia(name, 1).catch(() => []) : [], wikipedia(query, 3).catch(() => [])]);
  return { from: "wikipedia", results: [...named, ...wide.filter((w) => w.url !== named[0]?.url)].slice(0, 3) };
}

/** Real videos only: each one is confirmed with the site it comes from. */
async function videos(query: string, key?: string) {
  const found = await tavily(`${query} video`, key, { max_results: 8, include_domains: ["youtube.com", "tiktok.com", "instagram.com"] }).catch(() => null);
  if (!found) return { available: false, results: [] };
  const checked = await Promise.all(found.map(async (v) => {
    if (/youtube\.com\/(watch|shorts)/.test(v.url)) {
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(v.url)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
      return res?.ok ? { title: ((await res.json()) as { title: string }).title, url: v.url } : null;
    }
    return /tiktok\.com\/@[^/]+\/video\/\d+|instagram\.com\/reel\//.test(v.url) ? { title: v.title, url: v.url } : null;
  }));
  return { available: true, results: checked.filter((v) => v !== null) };
}

// ---------- Campus events ----------

const EVENTS = "https://now.temple.edu";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function campusEvents(cacheDir: string): Promise<CampusEvent[]> {
  const file = join(cacheDir, "campus-events.json");
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as { at: number; events: CampusEvent[] };
    if (Date.now() - saved.at < 12 * 3600_000) return saved.events;
  } catch { /* nothing saved yet */ }
  const events: CampusEvent[] = [];
  const places = new Map<string, { lat: number; lon: number } | null>();
  for (const path of parseEventList(await fetchText(`${EVENTS}/events`)).slice(0, 16)) {
    const event = parseEventPage(await fetchText(EVENTS + path).catch(() => ""), EVENTS + path);
    if (!event) continue;
    if (!places.has(event.address)) {
      // OpenStreetMap's address search asks for one request a second at most.
      await wait(1100);
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: event.address, format: "jsonv2", limit: "1" })}`, { headers: { "user-agent": AGENT } }).catch(() => null);
      const hit = res?.ok ? ((await res.json()) as { lat: string; lon: string }[])[0] : undefined;
      places.set(event.address, hit ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null);
    }
    const at = places.get(event.address);
    if (at) events.push({ ...event, ...at });
  }
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify({ at: Date.now(), events }));
  return events;
}

// ---------- The bridge itself ----------

async function bodyOf(req: IncomingMessage): Promise<Record<string, unknown>> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 400_000) throw new Error("That message is too long");
    parts.push(chunk as Buffer);
  }
  return parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {};
}

/** Only this app, on this Mac. Other websites can't set the header, and can't fake the host. */
export function isOwnApp(headers: IncomingMessage["headers"]): boolean {
  const host = headers.host ?? "";
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const sameOrigin = !headers.origin || new URL(headers.origin).host === host;
  return local && sameOrigin && headers["x-life-optimizer"] === "1";
}

async function chat(body: Record<string, unknown>, res: ServerResponse, s: Settings) {
  const stop = new AbortController();
  res.on("close", () => stop.abort());
  const tier = String(body.model ?? "fast");
  let reply: Response;
  if (tier === "cloud") {
    if (!s.cloudKey) {
      res.statusCode = 503;
      res.setHeader("content-type", "application/json");
      return void res.end(JSON.stringify({ message: "The cloud brain needs a key. Add LIFE_CLOUD_KEY to frontend/.env.local" }));
    }
    reply = await fetch(s.cloudUrl, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${s.cloudKey}` },
      body: JSON.stringify({
        model: s.cloudModel, messages: body.messages, stream: body.stream === true,
        max_tokens: body.format ? 1200 : 500, temperature: body.format ? 0.1 : 0.7,
        // These services take "any JSON", not a schema, so the schema goes in the conversation.
        ...(body.format ? { response_format: { type: "json_object" }, messages: [...(body.messages as object[]), { role: "system", content: `Answer with one JSON object matching this schema: ${JSON.stringify(body.format)}` }] } : {}),
      }),
      signal: stop.signal,
    });
  } else {
    const models = await installedModels();
    const model = tier === "smart" ? smartModel(s, models, totalmem()) : fastModel(s, models);
    reply = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      body: JSON.stringify({
        model, think: false, keep_alive: "15m",
        messages: body.messages, format: body.format, stream: body.stream === true,
        // The same context size for every call: changing it makes Ollama load the model again.
        options: { num_ctx: 6144, num_predict: body.format ? 800 : 260, temperature: body.format ? 0.1 : 0.7, repeat_penalty: 1.1 },
      }),
      signal: stop.signal,
    });
  }
  res.statusCode = reply.status;
  res.setHeader("content-type", reply.headers.get("content-type") ?? "application/json");
  if (reply.body) for await (const chunk of reply.body) res.write(chunk);
  res.end();
}

export function aiBridge(env: Record<string, string>): Plugin {
  const key = env.TAVILY_API_KEY || undefined;
  const s = settings(env);
  return {
    name: "life-optimizer-ai",
    apply: "serve",
    configureServer(server) {
      const cacheDir = join(server.config.cacheDir, "life-optimizer");
      server.middlewares.use("/ai", async (req, res) => {
        const json = (status: number, data: unknown) => {
          res.statusCode = status;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(data));
        };
        if (!isOwnApp(req.headers)) return json(403, { message: "Not allowed" });
        try {
          const path = (req.url ?? "").split("?")[0];
          if (path === "/status") {
            const models = await installedModels();
            return json(200, {
              ready: has(models, fastModel(s, models)),
              cloudReady: Boolean(s.cloudKey),
              running: Boolean(models),
              model: fastModel(s, models),
              smartModel: smartModel(s, models, totalmem()),
              cloudModel: s.cloudModel,
              search: key ? "full" : "basic",
            });
          }
          if (path === "/events") return json(200, { events: await campusEvents(cacheDir) });
          const body = await bodyOf(req);
          if (path === "/chat") return await chat(body, res, s);
          if (path === "/starter") return json(200, { file: await findStarter(server.config.root, String(body.who ?? "").slice(0, 200)) });
          if (path === "/search") return json(200, await search(String(body.query).slice(0, 200), key));
          if (path === "/videos") return json(200, await videos(String(body.query).slice(0, 200), key));
          if (path === "/read") {
            const html = await fetchText(String(body.url));
            const title = pageText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? String(body.url));
            return json(200, { title: title.slice(0, 200), text: pageText(html).slice(0, 4000) });
          }
          json(404, { message: "No such route" });
        } catch (error) {
          if (res.headersSent) return void res.end();
          json(502, { message: error instanceof Error ? error.message : "That didn't work" });
        }
      });
    },
  };
}
