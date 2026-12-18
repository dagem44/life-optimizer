// Furnishes an account and photographs every screen at both sizes, so a layout fault is
// something you can see rather than something you argue about.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const SITE = process.env.SIM_SITE ?? "http://localhost:4173";
const OUT = process.env.OUT ?? "sim/shots";
const PASS = "a-long-enough-password";
const back = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
const sizes = { laptop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const found = [];

for (const [size, viewport] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => found.push(`${size}: page error ${e.message}`));
  await page.goto(SITE, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Dagem");
  await page.getByLabel("Email").fill(`look-${size}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(PASS);
  await page.getByLabel("Confirm password").fill(PASS);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForTimeout(1500);
  const skip = page.getByRole("button", { name: "Not yet" });
  if (await skip.isVisible().catch(() => false)) await skip.click();

  const key = await page.evaluate(() => Object.keys(localStorage).find((k) => k.endsWith(":items") && !k.includes(":demo")));
  if (!key) { found.push(`${size}: no items key, account never created`); continue; }
  await page.evaluate(([key, days]) => {
    const items = JSON.parse(localStorage.getItem(key) ?? "{}");
    const area = ["body", "mind", "work", "people", "faith"];
    items.PROFILE = { ...items.PROFILE, name: "Dagem", identity: "Someone who finishes what he starts, and is there for the people who are there for him" };
    items["GOAL#g1"] = { kind: "goal", id: "g1", title: "Land a solutions engineer role at a company whose product I would use myself", detail: "Five real applications a week", area: "work", due: days[0], done: false };
    for (let d = 1; d <= 26; d++) {
      const date = days[d + 2];
      const how = d % 5 === 0 ? 0 : d % 3 === 0 ? 1 : 3;
      items[`PLAN#${date}`] = { kind: "plan", date, status: "ready", focus: "Ship the thing", quests: Array.from({ length: 4 }, (_, q) => ({
        id: `q${d}${q}`, time: `${String(8 + q * 3).padStart(2, "0")}:00`,
        title: ["Write one cover letter", "Upper body: push and pull", "Read ten pages of something hard", "Call someone you have been meaning to call"][q],
        detail: "", area: area[q % 5], minutes: 25, done: q < how, ...(q < how ? { doneAt: `${date}T12:00:00Z` } : {}),
      })) };
    }
    items[`NIGHT#${days[1]}`] = { kind: "night", date: days[1],
      took: ["Sit in the reading room at Paley", "Walk the Wissahickon before dark"],
      put: ["Find the free hour at the Barnes", "Coffee with someone from the CS lab"] };
    items[`REVIEW#${days[3]}`] = { kind: "review", date: days[3], read: false, next: ["Protect the first hour", "One real conversation about the job hunt", "Say no to one thing"], said: "You did the writing three days running and then stopped the moment finals hit, which is the same shape as last month. The gym held, which is new. The thing you keep not doing is the one that would actually move the job hunt: talking to a person rather than a form." };
    localStorage.setItem(key, JSON.stringify(items));
  }, [key, Array.from({ length: 40 }, (_, n) => back(n))]);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  for (const route of ["room", "world", "day", "you", "mentality", "settings", "goals", "reading"]) {
    await page.evaluate((r) => void (location.hash = `#/${r}`), route);
    await page.waitForTimeout(route === "room" || route === "world" ? 2200 : 900);
    await page.screenshot({ path: `${OUT}/${size}-${route}.png` });
    const landed = await page.evaluate(() => {
      const stage = [...document.querySelectorAll(".stage")].find((s) => !s.hidden);
      return (stage ?? document.querySelector("main"))?.querySelector("h1")?.textContent ?? "?";
    });
    if (route === "reading" && landed === "Room") found.push(`${size}: #/reading landed on the Room`);
    if (route === "reading") found.push(`${size}: #/reading shows "${landed}"`);
    // Anything sticking out past the right edge, or hidden under the dock.
    const bad = await page.evaluate(() => {
      const dock = document.querySelector(".dock")?.getBoundingClientRect();
      const out = [];
      for (const el of document.querySelectorAll("main *, .room > *, .world > *")) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (r.right > innerWidth + 1) out.push(`${el.className || el.tagName} out right by ${Math.round(r.right - innerWidth)}px`);
        if (r.left < -1) out.push(`${el.className || el.tagName} out left by ${Math.round(-r.left)}px`);
        if (dock && r.top < dock.bottom && r.bottom > dock.top && r.left < dock.right && r.right > dock.left && !el.closest(".dock")) out.push(`${el.className || el.tagName} under the dock`);
      }
      return [...new Set(out)];
    });
    for (const b of bad) found.push(`${size} ${route}: ${b}`);
  }

  await page.evaluate(() => void (location.hash = "#/you"));
  await page.waitForTimeout(900);
  const tally = await page.evaluate(() => [...document.querySelectorAll(".tally li")].map((l) => l.textContent).join(" | ") || document.body.innerText.match(/Nothing finished yet/)?.[0] || "no tally");
  const level = await page.evaluate(() => { location.hash = "#/room"; return 0; });
  await page.waitForTimeout(1500);
  const roomLevel = await page.evaluate(() => document.querySelector(".level")?.getAttribute("aria-label") ?? "?");
  found.push(`${size}: You page tally = ${tally}`);
  found.push(`${size}: Room says ${roomLevel}`);
  await ctx.close();
}
await browser.close();
console.log(found.join("\n"));
