// Puts a few made-up people through the real app for a simulated month, a day at a time,
// and writes down every place one of them gets stuck, confused, or reaches for something
// that isn't there.
//
// It drives the actual browser with the clock moved forward, so what it finds is what a
// person would find. It does not test the AI: there is no key here, so every AI path
// falls back, which is also exactly what a new person sees before they set one up.
//
//   node sim/run.mjs [days]
import { chromium } from "@playwright/test";
import { people } from "./people.mjs";

const DAYS = Number(process.argv[2]) || 30;
const SITE = process.env.SIM_SITE ?? "http://localhost:5173";
const START = Date.parse("2027-01-04T08:30:00");
const PASS = "a-long-enough-password";
const day = 86_400_000;

const found = [];
const note = (who, when, what) => {
  const line = `${who} · day ${when} · ${what}`;
  if (!found.some((f) => f.endsWith(what))) found.push(line);
};

async function live(browser, person) {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => note(person.name, "—", `the page threw: ${e.message.slice(0, 90)}`));
  // install() alone freezes every timer, which stops the app loading at all. resume()
  // puts the clock back in motion with its hands moved: dates are fake, time still passes.
  await page.clock.install({ time: new Date(START) });
  await page.clock.resume();
  await page.goto(SITE, { waitUntil: "networkidle" });

  // Day one: getting in.
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Name", { exact: true }).fill(person.name);
  await page.getByLabel("Email").fill(`${person.id}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByLabel("Confirm password").fill(PASS);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForTimeout(1200);
  const first = page.getByRole("button", { name: "Not yet" });
  if (await first.isVisible().catch(() => false)) await first.click();

  let opened = 0;
  let finished = 0;
  for (let n = 0; n < DAYS; n++) {
    if (!person.opens(n)) continue;
    opened++;
    await page.clock.setSystemTime(new Date(START + n * day));
    await page.goto(`${SITE}/#/room`, { waitUntil: "domcontentloaded" });
    // A fresh load each day, the way opening the app in the morning is. The app has to
    // mount and read its store before anything it shows means anything.
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(600);

    // A new day has to be asked for. Look where a person would: the room first, then
    // the day itself. If neither offers it, that is the finding.
    let asked = false;
    for (const where of ["#/room", "#/today"]) {
      await page.goto(`${SITE}/${where}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(700);
      const plan = page.getByRole("button", { name: /Plan my day|Plan today|Make a plan/i }).first();
      if (await plan.isVisible().catch(() => false)) {
        await plan.click();
        await page.waitForTimeout(2500);
        asked = true;
        break;
      }
    }
    if (!asked) note(person.name, n, "wanted a plan for the day and found no button offering one");
    await page.goto(`${SITE}/#/today`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    const boxes = page.locator('.quests input[type="checkbox"]');
    await boxes.first().waitFor({ timeout: 8000 }).catch(() => {});
    const count = await boxes.count();
    if (process.env.SIM_LOUD && n < 2) {
      console.log(`  [${person.name} day ${n}] url=${page.url().slice(-18)} keys=${(await page.evaluate(() => Object.keys(localStorage).length))} boxes=${count} head=${(await page.locator("main").innerText().catch(() => "(none)")).replace(/\n/g, " ").slice(0, 70)}`);
    }
    if (!count) note(person.name, n, "opened the day and there was nothing on it, with no way to ask for one");
    for (let q = 0; q < count; q++) {
      if (Math.random() > person.finishes) continue;
      await boxes.nth(q).check().catch(() => {});
      finished++;
      await page.waitForTimeout(120);
    }

    if (person.debriefs && n % 2 === 0) {
      await page.goto(`${SITE}/#/debrief`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(700);
      const text = await page.locator("main").innerText().catch(() => "");
      if (/^\s*$/.test(text)) note(person.name, n, "the debrief page was blank");
    }
  }

  // After a month: can he see what happened, and is anything out of hand?
  await page.goto(`${SITE}/#/you`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(900);
  const you = await page.locator("main").innerText();
  if (finished && !/thing[s]? finished/.test(you)) note(person.name, DAYS, "finished things but the You page doesn't say so");

  const size = await page.evaluate(() => {
    // The practice day lives under its own key; his real life is the other one.
    const key = Object.keys(localStorage).find((k) => k.endsWith(":items") && !k.includes(":demo"));
    const items = key ? Object.values(JSON.parse(localStorage.getItem(key) ?? "{}")) : [];
    const count = (kind) => items.filter((i) => i.kind === kind).length;
    return { bytes: (localStorage.getItem(key) ?? "").length, plans: count("plan"), missions: count("mission"), open: items.filter((i) => i.kind === "mission" && i.state === "open").length };
  });
  if (size.open > 25) note(person.name, DAYS, `${size.open} missions still open on the map, which is a wall`);
  if (size.bytes > 2_000_000) note(person.name, DAYS, `their account is ${Math.round(size.bytes / 1024)} KB after a month`);

  await page.close();
  return { who: person.name, about: person.about, opened, finished, ...size };
}

const browser = await chromium.launch({ channel: "chrome" });
const rows = [];
for (const person of people) rows.push(await live(browser, person));
await browser.close();

console.log(`\n${DAYS} days, ${people.length} people\n`);
for (const r of rows) {
  console.log(`${r.who}: opened ${r.opened}, finished ${r.finished}, ${r.plans} days planned, ${r.open}/${r.missions} missions open, ${Math.round(r.bytes / 1024)} KB`);
}
console.log(found.length ? `\nWhat went wrong:\n${found.map((f) => `- ${f}`).join("\n")}` : "\nNothing went wrong.");
