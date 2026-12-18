// Fills an account with a month of a life, so someone reviewing how the app looks is
// looking at a lived-in one. Most layout bugs only appear with real content: a long
// goal title, eleven people, a note that runs to four lines, a day with nothing on it.
//
//   node sim/furnish.mjs            then open the link it prints
import { chromium } from "@playwright/test";

const SITE = process.env.SIM_SITE ?? "http://localhost:5173";
const PASS = "a-long-enough-password";
const back = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const browser = await chromium.launch({ channel: "chrome", headless: false });
const page = await (await browser.newContext()).newPage();
await page.goto(SITE, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Create account" }).click();
await page.getByLabel("Name", { exact: true }).fill("Dagem");
await page.getByLabel("Email").fill("lived-in@example.com");
await page.getByLabel("Password", { exact: true }).fill(PASS);
await page.getByLabel("Confirm password").fill(PASS);
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForTimeout(2000);
const skip = page.getByRole("button", { name: "Not yet" });
if (await skip.isVisible().catch(() => false)) await skip.click();

const key = await page.evaluate(() => Object.keys(localStorage).find((k) => k.endsWith(":items") && !k.includes(":demo")));
await page.evaluate(([key, days]) => {
  const items = JSON.parse(localStorage.getItem(key) ?? "{}");
  const area = ["body", "mind", "work", "people", "faith"];

  items.PROFILE = { ...items.PROFILE, name: "Dagem", identity: "Someone who finishes what he starts, and is there for the people who are there for him" };
  items.MEMORY = { kind: "memory", facts: [], asked: [], updatedAt: new Date().toISOString(), core: {
    about: "A computer science senior at Temple, graduating in May, hunting for a solutions engineer role. Takes faith seriously and thinks about it carefully rather than inheriting it.",
    people: "Egla, his fiancée. A younger brother he looks out for. SQ from church.",
    now: "Finals, then the job hunt in earnest. Building this app most evenings.",
    style: "Wants the root of a thing first, then the details. No analogies he has to picture.",
    avoid: "Ethiopian Orthodox, so the generic Protestant churches on the map are noise. Doesn't drink, so nothing built around a bar.",
  } };
  // A long one and a short one: the long one is where the layout breaks.
  items["GOAL#g1"] = { kind: "goal", id: "g1", title: "Land a solutions engineer role at a company whose product I would use myself", detail: "Five real applications a week, and one conversation with someone who already does the job", area: "work", due: days[0], done: false };
  items["GOAL#g2"] = { kind: "goal", id: "g2", title: "Run a 5k", detail: "", area: "body", due: days[1], done: true };
  for (let i = 0; i < 11; i++) {
    items[`PERSON#p${i}`] = { kind: "person", id: `p${i}`, name: ["Egla", "SQ", "Mom", "Dad", "Yonas", "Alex", "Priya", "Sam", "Nati", "Hana", "Coach"][i], time: [{ date: days[2], hours: 1 + (i % 4) }], goingOn: i % 3 ? [] : [{ date: days[2], text: "Moving apartments this month and could use a hand" }] };
  }
  for (let d = 1; d <= 26; d++) {
    const date = days[d + 2];
    // Three kinds of day: full, half, and one he never touched.
    const how = d % 5 === 0 ? 0 : d % 3 === 0 ? 1 : 3;
    items[`PLAN#${date}`] = { kind: "plan", date, status: "ready", focus: d % 4 ? "Ship the thing" : "", quests: Array.from({ length: 4 }, (_, q) => ({
      id: `q${d}${q}`, time: `${String(8 + q * 3).padStart(2, "0")}:00`,
      title: ["Write one cover letter", "Upper body: push and pull", "Read ten pages of something hard", "Call someone you have been meaning to call"][q],
      detail: q === 2 ? "Any book. Stop at ten even if it is good, so you want to come back." : "",
      area: area[q % 5], minutes: 25, done: q < how, ...(q < how ? { doneAt: `${date}T12:00:00Z` } : {}),
    }) ) };
    if (d % 7 === 0) items[`WEIGHT#${date}`] = { kind: "weight", date, lb: 190 - d * 0.2 };
  }
  items[`REVIEW#${days[3]}`] = { kind: "review", date: days[3], read: false, next: ["Protect the first hour", "One real conversation about the job hunt", "Say no to one thing"], said: "You did the writing three days running and then stopped the moment finals hit, which is the same shape as last month. The gym held, which is new. The thing you keep not doing is the one that would actually move the job hunt: talking to a person rather than a form." };
  localStorage.setItem(key, JSON.stringify(items));
}, [key, Array.from({ length: 40 }, (_, n) => back(n))]);

await page.reload({ waitUntil: "networkidle" });
console.log(`\nFurnished. Look at it here, and leave this browser open:\n  ${SITE}\n`);
