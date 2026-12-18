// Puts a crowd of made-up people through the real app for a simulated month, each in
// their own browser with their own clock, timezone and habits, and writes down every
// place one of them gets stuck, confused, or reaches for something that isn't there.
//
//   node sim/run.mjs                 3 people, 30 days  (quick)
//   node sim/run.mjs 100 30          100 people, 30 days
//   node sim/run.mjs 100 30 8        ...eight browsers at a time
//
// It drives the real browser, so what it finds is what a person would find. It does not
// test the AI: there is no key here, so every AI path falls back, which is also exactly
// what someone sees before they set one up.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { makePeople } from "./people.mjs";

const args = process.argv.slice(2).filter((a) => a !== "--ai");
const COUNT = Number(args[0]) || 3;
const DAYS = Number(args[1]) || 30;
const AT_ONCE = Number(args[2]) || 6;

/**
 * With --ai, every simulated life talks to the real Claude, using the connection you
 * saved yourself with `node sim/connect.mjs`. Nobody running this is asked for the
 * passcode or ever sees it: it is read from the gitignored file and put straight into
 * each browser. This costs real money, so it is off unless asked for and capped.
 */
const WANTS_AI = process.argv.includes("--ai");
const MOST_AI_LIVES = Number(process.env.SIM_AI_LIVES) || 5;
let connection = null;
if (WANTS_AI) {
  try {
    connection = readFileSync("sim/.connection.json", "utf8").trim();
    JSON.parse(connection);
  } catch {
    console.error("\nNo saved connection. On the machine with the passcode, run:\n  node sim/connect.mjs\n");
    process.exit(1);
  }
  if (COUNT > MOST_AI_LIVES) {
    console.log(`\nAI is on for the first ${MOST_AI_LIVES} of ${COUNT}; the rest run without it.`);
    console.log(`Raise it with SIM_AI_LIVES=n if you mean to spend more.\n`);
  }
}
const SITE = process.env.SIM_SITE ?? "http://localhost:5173";
const PASS = "a-long-enough-password";
const DAY = 86_400_000;

const found = new Map();
/** Days this harness skewed past the app's own clock. Not faults. */
let offBy = 0;
/** One line per distinct fault, with a count and the first person it happened to. */
const note = (who, when, what) => {
  const seen = found.get(what);
  if (seen) seen.times++;
  else found.set(what, { times: 1, who, when });
};

/** Hands this browser the saved connection, under whoever just signed in. */
async function lendClaude(page) {
  await page.evaluate((conn) => {
    const raw = localStorage.getItem("life-optimizer:session");
    const session = raw ? JSON.parse(raw) : null;
    const who = session && session !== "guest" ? session.id : "guest";
    localStorage.setItem(`life-optimizer:${who}:claude`, conn);
  }, connection);
  await page.reload({ waitUntil: "networkidle" });
}

async function live(browser, person, n) {
  const context = await browser.newContext({ timezoneId: person.zone, locale: "en-GB" });
  const page = await context.newPage();
  page.on("pageerror", (e) => note(person.name, "—", `the page threw: ${e.message.slice(0, 80)}`));
  // The clock starts on a Monday at the hour this person tends to open it.
  const start = Date.parse("2027-01-04T00:00:00Z") + person.hour * 3600_000;
  await page.clock.install({ time: new Date(start) });
  await page.clock.resume();

  try {
    await page.goto(SITE, { waitUntil: "networkidle", timeout: 30_000 });
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("Name", { exact: true }).fill(person.name);
    await page.getByLabel("Email").fill(`${person.id}@example.com`);
    await page.getByLabel("Password", { exact: true }).fill(PASS);
    await page.getByLabel("Confirm password").fill(PASS);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForTimeout(2000);
    if (!(await page.locator("h1").first().isVisible().catch(() => false))) {
      note(person.name, 0, `couldn't get past sign up with the name "${person.name}"`);
    }
    const first = page.getByRole("button", { name: person.answersFirst ? "That's it" : "Not yet" });
    if (person.answersFirst) {
      const box = page.locator("#becoming");
      if (await box.isVisible().catch(() => false)) await box.fill("Someone who finishes what he starts");
    }
    if (await first.isVisible().catch(() => false)) await first.click();
    await page.waitForTimeout(400);
    if (connection && n < MOST_AI_LIVES) await lendClaude(page);

    let opened = 0;
    let finished = 0;
    for (let d = 0; d < DAYS; d++) {
      if (!person.opens(d)) continue;
      opened++;
      await page.clock.setSystemTime(new Date(start + d * DAY));
      // The app reads the date when it starts up. Moving the clock under a page that is
      // already running leaves the two disagreeing, which looks exactly like a bug in
      // the app and is not one. Give it a clean start on the new day.
      await page.goto(`${SITE}/#/room`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(400);

      // A new day has to be asked for. Do what a person does: clear whatever the app
      // puts in front of you first, then look for the way in.
      let asked = false;
      let already = false;
      for (const where of ["#/room", "#/today"]) {
        await page.goto(`${SITE}/${where}`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(700);
        // Coming back after a gap, it says hello before it says anything else. Clearing
        // that takes you somewhere else, so come back and look for the way in afterwards
        // rather than giving up. Reporting an empty day because the harness wandered off
        // is how a test invents a bug that isn't there.
        const hello = page.getByRole("button", { name: "Show me one thing" });
        if (await hello.isVisible().catch(() => false)) {
          await hello.click();
          await page.waitForTimeout(600);
          await page.goto(`${SITE}/${where}`, { waitUntil: "domcontentloaded" });
          await page.waitForTimeout(700);
        }
        const plan = page.getByRole("button", { name: /Plan my day|Plan today|Make a plan/i }).first();
        if (await plan.isVisible().catch(() => false)) {
          await plan.click();
          await page.waitForTimeout(2500);
          asked = true;
          break;
        }
        // A day already under way has no plan button, and shouldn't.
        if (await page.locator(".quests li, .now-card").first().isVisible().catch(() => false)) already = true;
      }
      if (!asked && !already) note(person.name, d, "wanted a plan for the day and found no way to ask for one");

      await page.goto(`${SITE}/#/today`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(700);
      const boxes = page.locator('.quests input[type="checkbox"]');
      await boxes.first().waitFor({ timeout: 8000 }).catch(() => {});
      const count = await boxes.count();
      if (!count) {
        // Only a fault if the day on screen is the day we just planned for. Faking a
        // 24-hour jump across the four o'clock boundary in someone else's timezone can
        // leave the plan on yesterday and the page on today, which is this harness's
        // doing and not the app's.
        const mismatch = await page.evaluate(() => {
          const k = Object.keys(localStorage).find((x) => x.endsWith(":items") && !x.includes(":demo"));
          const items = k ? JSON.parse(localStorage.getItem(k) ?? "{}") : {};
          const dates = Object.keys(items).filter((x) => x.startsWith("PLAN#")).map((x) => x.slice(5)).sort();
          const shown = document.querySelector("main h1")?.textContent ?? "";
          const latest = dates.at(-1);
          if (!latest) return false;
          const asShown = new Date(`${latest}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
          return shown.trim() !== asShown;
        });
        if (mismatch) offBy++;
        else note(person.name, d, "opened the day and there was nothing on it");
      }
      for (let q = 0; q < count; q++) {
        if (Math.random() > person.finishes) continue;
        await boxes.nth(q).check().catch(() => {});
        finished++;
        await page.waitForTimeout(100);
      }

      // Whatever they'd type. Includes the things meant to break it.
      const say = person.says[d % (person.says.length || 1)];
      if (say !== undefined && person.says.length) {
        await page.keyboard.press("/").catch(() => {});
        await page.waitForTimeout(500);
        const field = page.getByLabel("Say something");
        if (await field.isVisible().catch(() => false)) {
          await field.fill(say.slice(0, 5000)).catch(() => {});
          await page.getByRole("button", { name: "Send" }).click().catch(() => {});
          await page.waitForTimeout(900);
          const shown = await page.locator("body").innerText().catch(() => "");
          if (/undefined|\[object Object\]|NaN/.test(shown)) note(person.name, d, "the screen showed undefined, NaN or [object Object]");
          await page.keyboard.press("Escape").catch(() => {});
        }
      }

      if (person.debriefs && d % 3 === 0) {
        await page.goto(`${SITE}/#/debrief`, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(600);
        if (!(await page.locator("main").innerText().catch(() => "")).trim()) note(person.name, d, "the debrief page was blank");
      }
    }

    await page.goto(`${SITE}/#/you`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const you = await page.locator("main").innerText().catch(() => "");
    if (finished && !/thing[s]? finished/.test(you)) note(person.name, DAYS, "finished things but the You page doesn't say so");
    if (/undefined|\[object Object\]|NaN/.test(you)) note(person.name, DAYS, "the You page showed undefined, NaN or [object Object]");

    const size = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.endsWith(":items") && !k.includes(":demo"));
      const items = key ? Object.values(JSON.parse(localStorage.getItem(key) ?? "{}")) : [];
      return { bytes: (key && localStorage.getItem(key) || "").length, plans: items.filter((i) => i.kind === "plan").length, open: items.filter((i) => i.kind === "mission" && i.state === "open").length };
    });
    if (size.open > 25) note(person.name, DAYS, "more than 25 missions still open on the map, which is a wall");
    if (size.bytes > 2_000_000) note(person.name, DAYS, "their account is over 2 MB after a month");
    await context.close();
    return { n, who: person.name, about: person.about, opened, finished, ...size, ok: true };
  } catch (e) {
    note(person.name, "—", `the run fell over: ${String(e.message).slice(0, 80)}`);
    await context.close().catch(() => {});
    return { n, who: person.name, about: person.about, opened: 0, finished: 0, bytes: 0, plans: 0, open: 0, ok: false };
  }
}

const crowd = makePeople(COUNT);
const browser = await chromium.launch({ channel: "chrome" });
const rows = [];
let next = 0;
const started = Date.now();
await Promise.all(Array.from({ length: Math.min(AT_ONCE, COUNT) }, async () => {
  for (let i = next++; i < crowd.length; i = next++) {
    rows.push(await live(browser, crowd[i], i));
    if (rows.length % 10 === 0) process.stdout.write(`  ...${rows.length}/${COUNT} after ${Math.round((Date.now() - started) / 1000)}s\n`);
  }
}));
await browser.close();

rows.sort((a, b) => a.n - b.n);
const fell = rows.filter((r) => !r.ok);
console.log(`\n${COUNT} people, ${DAYS} days, ${AT_ONCE} at a time, ${Math.round((Date.now() - started) / 1000)}s`);
console.log(connection ? `Talking to the real Claude: the first ${Math.min(MOST_AI_LIVES, COUNT)}.\n` : `No AI: every AI path fell back, which is what someone sees before they connect one.\n`);
console.log(`Got through it: ${rows.length - fell.length}. Fell over: ${fell.length}.`);
console.log(`Busiest: ${Math.max(...rows.map((r) => r.bytes)) / 1024 | 0} KB. Most left open on a map: ${Math.max(...rows.map((r) => r.open))}.`);
if (offBy) console.log(`(${offBy} day${offBy === 1 ? "" : "s"} skipped: this harness's fake clock had drifted past the app's date.)`);
if (!found.size) console.log("\nNothing went wrong.");
else {
  console.log(`\nWhat went wrong, commonest first:\n`);
  for (const [what, { times, who, when }] of [...found].sort((a, b) => b[1].times - a[1].times)) {
    console.log(`- ${what}\n    ${times} time${times === 1 ? "" : "s"}, first ${who} on day ${when}`);
  }
}
