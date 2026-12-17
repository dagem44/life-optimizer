import { describe, expect, it } from "vitest";
import { gather, stale } from "../src/events.ts";
import { localNow, whatToSay } from "../src/life.ts";
import { base64url as b64, sealFor, signedAs, tell, type Listener } from "../src/push.ts";

const utf8 = new TextEncoder();
const join = (...p: Uint8Array[]) => {
  const all = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of p) { all.set(x, at); at += x.length; }
  return all;
};
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) => {
  const key = await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource }, key, bytes * 8));
};

/** A browser, standing in for one: its own keys, and the receiving half of RFC 8291. */
async function makeBrowser() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const listener: Listener = { endpoint: "https://push.example/abc", keys: { p256dh: b64.out(point), auth: b64.out(secret) } };

  const open = async (body: Uint8Array): Promise<string> => {
    const salt = body.slice(0, 16);
    const keyLength = body[20]!;
    const sendersPoint = body.slice(21, 21 + keyLength);
    const sealed = body.slice(21 + keyLength);
    const shared = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "ECDH", public: await crypto.subtle.importKey("raw", sendersPoint as BufferSource, { name: "ECDH", namedCurve: "P-256" }, false, []) },
      pair.privateKey, 256,
    ));
    const root = await hkdf(secret, shared, join(utf8.encode("WebPush: info\0"), point, sendersPoint), 32);
    const cek = await hkdf(salt, root, utf8.encode("Content-Encoding: aes128gcm\0"), 16);
    const nonce = await hkdf(salt, root, utf8.encode("Content-Encoding: nonce\0"), 12);
    const aes = await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["decrypt"]);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce as BufferSource }, aes, sealed as BufferSource));
    return new TextDecoder().decode(plain.slice(0, -1));
  };
  return { listener, open };
}

/** A signing pair in the shape the Worker's secrets hold it. */
async function makeKeys() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { public: b64.out(point), private: jwk.d!, who: "mailto:nobody@example.com", verify: pair.publicKey };
}

describe("telling a browser that isn't open", () => {
  it("writes something only that one device can read", async () => {
    const browser = await makeBrowser();
    const said = await browser.open(await sealFor(browser.listener, JSON.stringify({ title: "Morning", body: "Write the cover letter" })));
    expect(JSON.parse(said)).toEqual({ title: "Morning", body: "Write the cover letter" });
  });

  it("is different every time, so two mornings never share a key", async () => {
    const browser = await makeBrowser();
    const once = await sealFor(browser.listener, "same words");
    const twice = await sealFor(browser.listener, "same words");
    expect(b64.out(once.slice(0, 16))).not.toBe(b64.out(twice.slice(0, 16)));
    expect(await browser.open(twice)).toBe("same words");
  });

  it("another device's keys can't open it", async () => {
    const mine = await makeBrowser();
    const theirs = await makeBrowser();
    await expect(theirs.open(await sealFor(mine.listener, "private"))).rejects.toThrow();
  });

  it("signs for the push service that will carry it, and no other", async () => {
    const keys = await makeKeys();
    const token = await signedAs("https://push.example/abc", keys.public, keys.private, keys.who);
    const [head, body, signature] = token.split(".");
    expect(JSON.parse(new TextDecoder().decode(b64.in(head!)))).toEqual({ typ: "JWT", alg: "ES256" });
    const claim = JSON.parse(new TextDecoder().decode(b64.in(body!))) as { aud: string; exp: number; sub: string };
    expect(claim.aud).toBe("https://push.example");
    expect(claim.sub).toBe(keys.who);
    expect(claim.exp).toBeGreaterThan(Date.now() / 1000);
    const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, keys.verify, b64.in(signature!) as BufferSource, utf8.encode(`${head}.${body}`));
    expect(good).toBe(true);
  });

  it("says when a browser has thrown the subscription away", async () => {
    const browser = await makeBrowser();
    const keys = await makeKeys();
    const seen: { headers: Record<string, string> }[] = [];
    globalThis.fetch = (async (_u: string, o: { headers: Record<string, string> }) => {
      seen.push({ headers: o.headers });
      return new Response(null, { status: 410 });
    }) as typeof fetch;
    const told = await tell(browser.listener, { body: "gone" }, keys);
    expect(told).toEqual({ ok: false, gone: true, status: 410 });
    expect(seen[0]!.headers["content-encoding"]).toBe("aes128gcm");
    expect(seen[0]!.headers.authorization).toContain(`k=${keys.public}`);
  });
});

describe("deciding whether to say anything at all", () => {
  const items = (entries: [string, unknown][]) => new Map(entries.map(([k, item]) => [`i:${k}`, { item, at: 1 }]));
  const plan = {
    kind: "plan", focus: "Ship the thing",
    quests: [
      { time: "09:00", title: "Write the cover letter", firstStep: "Open the posting", done: true },
      { time: "11:00", title: "Call the recruiter", firstStep: "Find the number", done: false },
    ],
  };

  it("says the next real thing, not that an app exists", () => {
    const say = whatToSay("morning", "2026-12-17", items([["PLAN#2026-12-17", plan]]));
    expect(say?.body).toBe("11:00 · Call the recruiter. Start with: Find the number");
    expect(say?.title).toBe("Today: Ship the thing");
  });

  it("stays quiet when there's no plan to speak of", () => {
    expect(whatToSay("morning", "2026-12-17", items([]))).toBeNull();
    expect(whatToSay("evening", "2026-12-17", items([]))).toBeNull();
  });

  it("stays quiet in the morning once everything is done", () => {
    const finished = { ...plan, quests: plan.quests.map((q) => ({ ...q, done: true })) };
    expect(whatToSay("morning", "2026-12-17", items([["PLAN#2026-12-17", finished]]))).toBeNull();
  });

  it("asks about the evening, but never twice", () => {
    const asked = whatToSay("evening", "2026-12-17", items([["PLAN#2026-12-17", plan]]));
    expect(asked?.body).toContain("1 of 2 done");
    const answered = items([["PLAN#2026-12-17", plan], ["DEBRIEF#2026-12-17", { kind: "debrief", date: "2026-12-17" }]]);
    expect(whatToSay("evening", "2026-12-17", answered)).toBeNull();
  });

  it("uses the hour where the device is, not where the server is", () => {
    // 15:30 UTC is late morning in Philadelphia and the small hours in Sydney.
    const at = Date.parse("2026-12-17T15:30:00Z");
    expect(localNow("America/New_York", at)).toEqual({ date: "2026-12-17", hour: 10 });
    expect(localNow("Australia/Sydney", at)).toEqual({ date: "2026-12-18", hour: 2 });
    expect(localNow("Nowhere/Invented", at)).toBeNull();
    expect(localNow(undefined, at)).toBeNull();
  });

  it("reads midnight as hour zero", () => {
    expect(localNow("UTC", Date.parse("2026-12-17T00:15:00Z"))?.hour).toBe(0);
  });
});

describe("the campus events on the shelf", () => {
  it("keeps yesterday's rather than showing an empty map", () => {
    const had = { at: Date.parse("2026-12-16T06:00:00Z"), events: [] };
    expect(stale(had, Date.parse("2026-12-17T06:00:00Z"))).toBe(true);
    expect(stale(had, Date.parse("2026-12-16T12:00:00Z"))).toBe(false);
    expect(stale(null, Date.now())).toBe(true);
  });

  it("asks the source for a list, then each event, then where it is", async () => {
    const asked: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string) => {
      const url = String(u);
      asked.push(url);
      if (url.endsWith("/events")) return new Response('<a href="/events/2026-12-18/open-mic"></a>');
      if (url.includes("nominatim")) return new Response(JSON.stringify([{ lat: "39.98", lon: "-75.15" }]));
      return new Response(`<html><title>Open mic | Temple Now</title>
        <div class="page__calendar-event__recur-date"><time>December 18, 2026 7:00 pm // 9:00 pm</time></div>
        <div class="page__calendar-event__location">Student Center // 1755 N 13th St // Philadelphia, PA<span>See Map</span></div>
        </html>`);
    }) as typeof fetch;
    const found = await gather();
    globalThis.fetch = real;
    expect(asked[0]).toBe("https://now.temple.edu/events");
    expect(asked[1]).toBe("https://now.temple.edu/events/2026-12-18/open-mic");
    expect(asked[2]).toContain("nominatim");
    expect(found).toEqual([expect.objectContaining({
      title: "Open mic",
      url: "https://now.temple.edu/events/2026-12-18/open-mic",
      venue: "Student Center",
      address: "1755 N 13th St, Philadelphia, PA",
      lat: 39.98, lon: -75.15,
    })]);
  }, 15_000);
});
