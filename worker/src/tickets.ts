// A ticket proves the holder owns one account, and only that account.
//
// Before this there was one passcode for the whole server, and every request named its
// own account in a header, which the server took at its word. So anyone holding the
// passcode could read any account on the server by naming it, and any account's
// credentials were the whole server's credentials.
//
// A ticket carries the account inside it and is signed with the server's passcode, so
// the server stores nothing and looks nothing up: a ticket proves itself. The passcode
// now only does two things, ask whether the server is alive and hand out tickets.
//
// Rotating the passcode voids every ticket, which is the revocation story.

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const unb64 = (text: string): Uint8Array<ArrayBuffer> => {
  const plain = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = plain + "=".repeat((4 - (plain.length % 4)) % 4);
  const bytes = new Uint8Array(new ArrayBuffer(atob(padded).length));
  const raw = atob(padded);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
};

const keyFor = (secret: string) =>
  crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

/** A ticket for one account, good until the passcode changes. */
export async function issue(who: string, secret: string): Promise<string> {
  const body = `${b64(enc.encode(who))}.${Date.now().toString(36)}`;
  const signed = await crypto.subtle.sign("HMAC", await keyFor(secret), enc.encode(body));
  return `${body}.${b64(signed)}`;
}

/** The account a ticket belongs to, or null if this server didn't sign it. */
export async function holder(ticket: string, secret: string): Promise<string | null> {
  const parts = ticket.split(".");
  if (parts.length !== 3) return null;
  const [who, when, signature] = parts as [string, string, string];
  try {
    const ok = await crypto.subtle.verify("HMAC", await keyFor(secret), unb64(signature), enc.encode(`${who}.${when}`));
    if (!ok) return null;
    const name = dec.decode(unb64(who));
    return name.length > 0 && name.length <= 200 && !/[\u0000-\u001f]/.test(name) ? name : null;
  } catch {
    return null; // Malformed base64, or anything else a stranger might send.
  }
}
