// Sending a notification to a browser that isn't open. Web Push demands that the body is
// encrypted for that one device (RFC 8291) and that the request is signed (RFC 8292), so
// neither this server nor Google's nor Apple's can read what it's carrying.
//
// Written out by hand because the libraries for this assume Node, and this has to be a
// Worker to be free.

const b64 = {
  /** base64url, which is what every part of Web Push speaks. */
  out: (bytes: ArrayBuffer | Uint8Array): string => {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let s = "";
    for (const b of raw) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  in: (text: string): Uint8Array => {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  },
};
export const base64url = b64;

const utf8 = new TextEncoder();
const join = (...parts: Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
};

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]);
  const out = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource }, key, bytes * 8);
  return new Uint8Array(out);
}

/** The subject line of a Web Push request: proof this server is who it claims to be. */
export async function signedAs(endpoint: string, publicKey: string, privateKey: string, who: string): Promise<string> {
  const point = b64.in(publicKey);
  const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: b64.out(point.slice(1, 33)), y: b64.out(point.slice(33, 65)), d: privateKey, ext: true };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64.out(utf8.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64.out(utf8.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: who,
  })));
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8.encode(`${head}.${body}`));
  return `${head}.${body}.${b64.out(signature)}`;
}

export interface Listener { endpoint: string; keys: { p256dh: string; auth: string } }

/** Locks the message to one device, so only that browser can read it. */
export async function sealFor(listener: Listener, text: string): Promise<Uint8Array> {
  const theirs = b64.in(listener.keys.p256dh);
  const secret = b64.in(listener.keys.auth);
  const mine = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const minePoint = new Uint8Array(await crypto.subtle.exportKey("raw", mine.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: await crypto.subtle.importKey("raw", theirs as BufferSource, { name: "ECDH", namedCurve: "P-256" }, false, []) },
    mine.privateKey,
    256,
  ));

  const root = await hkdf(secret, shared, join(utf8.encode("WebPush: info\0"), theirs, minePoint), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, root, utf8.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, root, utf8.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["encrypt"]);
  // The 0x02 says this is the last record. Everything here fits in one.
  const sealed = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as BufferSource },
    aes,
    join(utf8.encode(text), new Uint8Array([2])) as BufferSource,
  ));

  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, 4096);
  return join(salt, size, new Uint8Array([minePoint.length]), minePoint, sealed);
}

export interface Told { ok: boolean; gone: boolean; status: number }

/**
 * Tells one device one thing. `gone` means the browser threw the subscription away and
 * this server should stop keeping it, which is the only failure worth acting on.
 */
export async function tell(listener: Listener, say: unknown, keys: { public: string; private: string; who: string }): Promise<Told> {
  const body = await sealFor(listener, JSON.stringify(say));
  const res = await fetch(listener.endpoint, {
    method: "POST",
    headers: {
      authorization: `vapid t=${await signedAs(listener.endpoint, keys.public, keys.private, keys.who)}, k=${keys.public}`,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: "86400",
      urgency: "normal",
    },
    body: body as BodyInit,
  });
  return { ok: res.ok, gone: res.status === 404 || res.status === 410, status: res.status };
}
