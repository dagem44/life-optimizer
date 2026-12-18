import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectClaude, disconnectClaude, serverReady } from "../src/ai/bridge.ts";
import { mineKey, readMine, writeMine } from "../src/data/mine.ts";

/** One browser, two people signing in and out of it. */
const browser = () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  return kept;
};
const signIn = (id: string) =>
  localStorage.setItem("life-optimizer:session", JSON.stringify({ id, username: id, email: `${id}@example.com` }));

describe("two people on one browser", () => {
  let kept: Map<string, string>;
  beforeEach(() => { kept = browser(); vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ ok: true, model: "claude-haiku-5-5" }), { headers: { "content-type": "application/json" } })); });

  it("doesn't hand the second person the first one's Claude server", async () => {
    signIn("ada");
    await connectClaude("https://ada.example", "ada-passcode-long-enough");
    expect(serverReady()).toBe(true);

    signIn("bob");
    // Bob gets nothing: not the address, and above all not Ada's passcode, which spends
    // Ada's credit.
    expect(serverReady()).toBe(false);
    // Ada's passcode is still on this machine, under her own name, and should be: she
    // shouldn't have to type it again. What matters is that nothing Bob's session reads
    // can reach it. This is accounts not reading each other through the app, which is a
    // different and weaker thing than the data being safe from someone with the laptop
    // and devtools. Nothing here is encrypted at rest, and his items never were either.
    expect([...kept].filter(([k]) => k.startsWith("life-optimizer:bob:")).map(([, v]) => v).join()).not.toContain("ada-passcode");

    signIn("ada");
    expect(serverReady()).toBe(true);
  });

  it("keeps half-written debriefs apart", () => {
    signIn("ada");
    localStorage.setItem(mineKey("debrief-draft:2026-12-18"), JSON.stringify([{ q: "How was it?", answer: "Rough, honestly" }]));
    signIn("bob");
    expect(localStorage.getItem(mineKey("debrief-draft:2026-12-18"))).toBeNull();
  });

  it("keeps one person's settings off another's screen", () => {
    signIn("ada");
    writeMine("nudges", JSON.stringify({ morning: 6, evening: 21 }));
    writeMine("health", "on");
    signIn("bob");
    expect(readMine("nudges", "life-optimizer:nudges")).toBeNull();
    expect(readMine("health", "life-optimizer:health")).toBeNull();
  });

  it("carries his own connection over from before accounts were kept apart", () => {
    // What he has on disk today, under the old shared name.
    localStorage.setItem("life-optimizer:claude", JSON.stringify({ url: "https://his.workers.dev", passcode: "his-own-passcode" }));
    signIn("dagem");
    expect(serverReady()).toBe(true);
    // Moved, not copied: the next person to sign in does not inherit it.
    expect(localStorage.getItem("life-optimizer:claude")).toBeNull();
    signIn("someone-else");
    expect(serverReady()).toBe(false);
  });

  it("forgets only the signed-in person's connection", async () => {
    signIn("ada");
    await connectClaude("https://ada.example", "ada-passcode-long-enough");
    signIn("bob");
    await connectClaude("https://bob.example", "bob-passcode-long-enough");
    disconnectClaude();
    expect(serverReady()).toBe(false);
    signIn("ada");
    expect(serverReady()).toBe(true);
  });
});
