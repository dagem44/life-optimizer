import { beforeEach, describe, expect, it, vi } from "vitest";
import { blankProfile, buildDay } from "../../shared/logic.ts";
import type { Item } from "../../shared/schema.ts";
import { connectClaude } from "../src/ai/bridge.ts";
import { reply } from "../src/ai/mind.ts";

const today = "2026-12-17";
const HOST = "https://life.example";
const items: Item[] = [
  { ...blankProfile(today), name: "Riley", identity: "I am someone who finishes things" },
  { kind: "goal", id: "g1", title: "Land a job", detail: "", area: "work", due: "2027-05-01", done: false },
];
const day = () => buildDay(today, items, {});

/** Claude's streaming shape: text deltas, and tool arguments as fragments of JSON. */
const sse = (parts: object[]) => parts.map((p) => `data: ${JSON.stringify(p)}\n\n`).join("");
const says = (text: string) => [
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  ...[...text.matchAll(/.{1,8}/gs)].map((m) => ({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: m[0] } })),
  { type: "content_block_stop", index: 0 },
];
const uses = (id: string, name: string, input: object, index = 1) => [
  { type: "content_block_start", index, content_block: { type: "tool_use", id, name, input: {} } },
  // Split mid-token on purpose: the parser must only parse once the block closes.
  ...[...JSON.stringify(input).matchAll(/.{1,5}/gs)].map((m) => ({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: m[0] } })),
  { type: "content_block_stop", index },
];

describe("acting, seeing what happened, and carrying on", () => {
  let sent: { tools?: boolean; messages: { role: string; content: unknown }[] }[];
  let answers: string[];
  let saved: Item[];
  const hands = {
    save: async (i: Item) => (saved.push(i), true),
    remove: async () => true,
  };
  const talk = (text: string) => [{ role: "me" as const, text }];
  const nothing = { search: () => {}, text: () => {} };

  beforeEach(async () => {
    sent = []; answers = []; saved = [];
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
    vi.stubGlobal("fetch", async (url: string, o: { body?: string } = {}) => {
      const path = String(url).slice(HOST.length + 1);
      if (path.startsWith("check")) return new Response(JSON.stringify({ ok: true, model: "claude-haiku-5-5" }), { headers: { "content-type": "application/json" } });
      // The ticket for this account, collected once before anything real is asked.
      if (path === "enrol") return new Response(JSON.stringify({ ticket: "a-ticket" }), { headers: { "content-type": "application/json" } });
      sent.push(JSON.parse(o.body!));
      return new Response(answers.shift() ?? sse(says("...")), { headers: { "content-type": "text/event-stream" } });
    });
    await connectClaude(HOST, "a-long-enough-passcode");
  });

  it("writes the goal, sees it worked, then tells him", async () => {
    answers = [
      sse([...says("On it."), ...uses("t1", "save_goal", { title: "Run a half marathon", detail: "", area: "body", due: "2027-04-10" })]),
      sse(says("Added it, due April 10th.")),
    ];
    const out = await reply(day(), talk("add a goal to run a half marathon by April"), undefined, nothing, new AbortController().signal, "cloud", hands);

    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ kind: "goal", title: "Run a half marathon", area: "body" });
    expect(out.message.text).toBe("On it.\n\nAdded it, due April 10th.");
  });

  it("hands the result back so the second turn knows what happened", async () => {
    answers = [sse(uses("t1", "log_weight", { lb: 187.5 })), sse(says("Got it."))];
    await reply(day(), talk("187.5 this morning"), undefined, nothing, new AbortController().signal, "cloud", hands);

    const second = sent[1]!.messages;
    const result = second.at(-1) as { role: string; content: { type: string; tool_use_id: string; content: string }[] };
    expect(result.role).toBe("user");
    expect(result.content[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1" });
    expect(result.content[0]!.content).toContain("187.5 lb");
    expect((second.at(-2) as { content: { type: string }[] }).content.some((b) => b.type === "tool_use")).toBe(true);
  });

  it("tells it plainly when a tool found nothing, instead of letting it claim success", async () => {
    answers = [sse(uses("t1", "finish_goal", { title: "a goal he has never had" })), sse(says("You don't have that one. Which did you mean?"))];
    await reply(day(), talk("I finished the thing"), undefined, nothing, new AbortController().signal, "cloud", hands);

    const result = sent[1]!.messages.at(-1) as { content: { content: string }[] };
    expect(result.content[0]!.content).toContain("no open goal matching");
    expect(saved).toHaveLength(0);
  });

  it("asks the server for tools, and never ships its own definitions", async () => {
    answers = [sse(says("Hey."))];
    await reply(day(), talk("hey"), undefined, nothing, new AbortController().signal, "cloud", hands);
    expect(sent[0]!.tools).toBe(true);
    expect(JSON.stringify(sent[0]).includes("input_schema")).toBe(false);
  });

  it("gets no hands at all when there are none to give", async () => {
    answers = [sse(says("Hey."))];
    await reply(day(), talk("hey"), undefined, nothing, new AbortController().signal, "cloud");
    expect(sent[0]!.tools).toBe(false);
  });

  it("stops reaching for tools and answers, rather than spending his credit in a loop", async () => {
    answers = Array.from({ length: 12 }, () => sse(uses("t1", "log_weight", { lb: 188 })));
    answers[answers.length - 1] = sse(says("Recorded."));
    const out = await reply(day(), talk("188"), undefined, nothing, new AbortController().signal, "cloud", hands);
    expect(sent.length).toBeLessThanOrEqual(6);
    expect(out.message.text.length).toBeGreaterThan(0);
  });

  it("keeps the words it already said on screen while it acts", async () => {
    answers = [sse([...says("Let me log that."), ...uses("t1", "log_weight", { lb: 190 })]), sse(says("Done."))];
    const shown: string[] = [];
    await reply(day(), talk("190"), undefined, { search: () => {}, text: (s) => shown.push(s) }, new AbortController().signal, "cloud", hands);
    expect(shown.at(-1)).toBe("Let me log that.\n\nDone.");
  });
});
