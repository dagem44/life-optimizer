import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDay } from "../../shared/logic.ts";
import { lifeBlock, recentTalk } from "../../shared/life.ts";
import { blankProfile } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";
import { aiStatus, connectClaude } from "../src/ai/bridge.ts";
import { remember, reply } from "../src/ai/mind.ts";

const today = "2026-12-16";
const items: Item[] = [
  { ...blankProfile(today), name: "Riley", identity: "I am someone who finishes things", values: ["Faith"], weightTarget: 180, photos: { current: "data:image/png;base64,PHOTO" } },
  { kind: "goal", id: "g1", title: "Land a job", detail: "", area: "work", due: "2026-12-30", done: false },
  { kind: "goal", id: "g2", title: "Made-up goal", detail: "", area: "work", due: "2026-12-30", done: false, demo: true },
  { kind: "weight", date: today, lb: 187.5 },
  { kind: "person", id: "sq", name: "SQ", intro: "friend from church", time: [{ date: today, hours: 6 }], goingOn: [{ date: today, text: "Leaving Friday" }] },
];
const day = buildDay(today, items, {});

describe("what Claude knows before it answers", () => {
  it("has his goals, numbers and people, and nothing made up or private", () => {
    const life = lifeBlock(day, "hey");
    for (const part of ["finishes things", "Land a job", "due in 14 days", "187.5", "Target 180", "SQ, friend from church", "Leaving Friday"]) expect(life).toContain(part);
    expect(life).not.toContain("Made-up goal");
    expect(life).not.toContain("PHOTO");
  });
  it("keeps the newest talk when there's too much", () => {
    const long = Array.from({ length: 20 }, (_, i) => ({ role: "me" as const, text: `${i} ${"x".repeat(3990)}` }));
    const kept = recentTalk(long);
    expect(kept.length).toBeLessThan(8);
    expect(kept.at(-1)!.content.startsWith("19 ")).toBe(true);
  });
});

describe("talking through his own server", () => {
  let calls: { url: string; auth: string; body: { messages: { role: string; content: string }[]; format?: object; deep: boolean } | null }[] = [];
  beforeEach(() => {
    calls = [];
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    vi.stubGlobal("fetch", async (url: string, o: { headers?: Record<string, string>; body?: string } = {}) => {
      if (!String(url).startsWith("https://mine.example/")) throw new Error("offline");
      const body = o.body ? JSON.parse(o.body) : null;
      calls.push({ url, auth: o.headers?.authorization ?? "", body });
      if (url.endsWith("/check")) return Response.json({ ok: true, model: "m" });
      if (url.endsWith("/enrol")) return Response.json({ ticket: "a-ticket" });
      if (body.format) return Response.json({ content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify({ facts: [{ kind: "preference", subject: "user", predicate: "hates", object: "mornings", confidence: 0.9, source: "I hate mornings" }], edits: [], noticed: [], people: [] }) }] });
      const lines = [{ type: "message_start", message: { content: [] } }, { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "secret thought" } }, { type: "content_block_delta", delta: { type: "text_delta", text: "Two things: " } }, { type: "content_block_delta", delta: { type: "text_delta", text: "sleep, then apply." } }];
      return new Response(lines.map((l) => `event: ${l.type}\ndata: ${JSON.stringify(l)}\n\n`).join(""));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("answers in one call that carries his life, and remembers in one more", async () => {
    await connectClaude("https://mine.example/", "a-long-enough-passcode");
    expect(await aiStatus()).toMatchObject({ ready: true, claude: true, onlyClaude: true });
    calls = [];
    const shown: string[] = [];
    const said = "how am i doing on my goals? I hate mornings";
    const a = await reply(day, [{ role: "me", text: said }], undefined, { search: () => undefined, text: (t) => shown.push(t) }, new AbortController().signal, "cloud");
    expect(a.message.text).toBe("Two things: sleep, then apply.");
    expect(shown.join()).not.toContain("secret thought");
    const grown = await remember(day, said, undefined, [], "cloud");
    const chats = calls.filter((c) => c.url.endsWith("/chat"));
    expect(chats.filter((c) => !JSON.stringify(c.body).includes("needs_facts"))).toHaveLength(2);
    expect(chats.find((c) => !c.body!.format)!.body!.messages[0]!.content).toContain("Land a job");
    // The passcode collects a ticket and is then done. Talking carries the ticket, so a
    // leaked chat request exposes one account rather than the whole server.
    expect(chats[0]!.auth).toBe("Bearer a-ticket");
    expect(chats.every((c) => !c.auth.includes("a-long-enough-passcode")), "the passcode must not ride along on chats").toBe(true);
    expect(JSON.stringify(grown.items)).toContain("mornings");
  });
  it("won't send a passcode over an open connection", async () => {
    await expect(connectClaude("http://mine.example", "a-long-enough-passcode")).rejects.toThrow("https");
    expect(calls).toEqual([]);
  });
});
