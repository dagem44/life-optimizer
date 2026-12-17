// Makes the one pair of keys that lets your server send you notifications.
// Run it once:  node worker/keys.mjs
//
// The public one goes in wrangler.jsonc, where anyone may read it. The private one goes
// into `wrangler secret put VAPID_PRIVATE` and nowhere else, ever.
import { webcrypto as crypto } from "node:crypto";

const out = (bytes) => Buffer.from(bytes).toString("base64url");
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const point = await crypto.subtle.exportKey("raw", pair.publicKey);
const secret = await crypto.subtle.exportKey("jwk", pair.privateKey);

console.log(`
VAPID_PUBLIC   ${out(point)}
VAPID_PRIVATE  ${secret.d}

Put VAPID_PUBLIC in worker/wrangler.jsonc under "vars", and PUSH_CONTACT to your own
mailto: address while you're there. Then:

  npx wrangler secret put VAPID_PRIVATE     (paste the private one, press enter)
  npx wrangler deploy

Keep the private one out of the repo, out of chat, and out of screenshots. If it leaks,
run this again and replace both.
`);
