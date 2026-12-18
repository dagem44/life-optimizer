// Run this once, yourself, on the machine that has the passcode:
//
//   node sim/connect.mjs
//
// It opens the app in a browser window. Sign in, go to Settings, and connect Claude the
// way you normally do. Nothing here types your passcode, reads it aloud, or prints it.
// When the connection goes green, this saves it to sim/.connection.json, which is
// gitignored, and closes.
//
// After that anyone can run the AI half of the simulation with
//
//   node sim/run.mjs 5 14 --ai
//
// without being asked for the passcode or ever seeing it.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const SITE = process.env.SIM_SITE ?? "http://localhost:5173";
const OUT = "sim/.connection.json";

const browser = await chromium.launch({ channel: "chrome", headless: false });
const page = await (await browser.newContext()).newPage();
await page.goto(SITE, { waitUntil: "networkidle" });

console.log(`\nSign in, open Settings, and connect Claude. Waiting…\n(Nothing here types or prints your passcode.)\n`);

// Poll until the signed-in account has a connection saved. Never logs the value.
const found = await page.waitForFunction(() => {
  const raw = localStorage.getItem("life-optimizer:session");
  if (!raw) return false;
  let session;
  try { session = JSON.parse(raw); } catch { return false; }
  const who = session && session !== "guest" ? session.id : "guest";
  const conn = localStorage.getItem(`life-optimizer:${who}:claude`);
  if (!conn) return false;
  try { return JSON.parse(conn).url ? conn : false; } catch { return false; }
}, null, { timeout: 10 * 60_000, polling: 1000 }).then((h) => h.jsonValue());

writeFileSync(OUT, found, { mode: 0o600 });
const { url } = JSON.parse(found);
console.log(`Saved to ${OUT} (readable only by you, and gitignored).`);
console.log(`Server: ${url}`);
console.log(`The passcode is in that file and nowhere else. Delete the file when you're done.\n`);
await browser.close();
