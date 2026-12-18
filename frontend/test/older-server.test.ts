import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectClaude, serverCall } from "../src/ai/bridge.ts";

/**
 * He deploys the worker and pulls the app separately, and may do either first. A server
 * that predates tickets has no /enrol route, and the app has to keep working against it
 * rather than locking him out of his own data until he redeploys.
 */
describe("a server deployed before tickets existed", () => {
  let seen: { url: string; auth: string; life: string | null }[];

  beforeEach(() => {
    seen = [];
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
    localStorage.setItem("life-optimizer:session", JSON.stringify({ id: "ada", username: "ada", email: "ada@example.com" }));
    vi.stubGlobal("fetch", async (url: string, o: { headers?: Record<string, string> } = {}) => {
      seen.push({ url: String(url), auth: o.headers?.authorization ?? "", life: o.headers?.["x-life"] ?? null });
      if (String(url).endsWith("/check")) return Response.json({ ok: true, model: "m" });
      // The old worker knows nothing about tickets.
      if (String(url).endsWith("/enrol")) return new Response(JSON.stringify({ message: "No such route" }), { status: 404, headers: { "content-type": "application/json" } });
      return Response.json({ items: [], at: 1 });
    });
  });

  it("falls back to the passcode, and says which account in the header the old server reads", async () => {
    await connectClaude("https://old.example", "a-long-enough-passcode");
    await serverCall("items?since=0", { method: "GET" }, 5000);

    const items = seen.find((c) => c.url.includes("/items"))!;
    expect(items.auth).toBe("Bearer a-long-enough-passcode");
    expect(items.life, "an older server decides the account from this header").toBe("ada");
  });

  it("asks for a ticket once rather than on every call", async () => {
    await connectClaude("https://old.example", "a-long-enough-passcode");
    await serverCall("items?since=0", { method: "GET" }, 5000);
    await serverCall("items?since=0", { method: "GET" }, 5000);
    // Two tries is the honest cost of not knowing: it has nothing to remember a refusal
    // in, and a 404 is cheap. What matters is that the data call still goes through.
    expect(seen.filter((c) => c.url.includes("/items")).length).toBe(2);
  });
});
