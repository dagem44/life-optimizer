import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "chrome" });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
await page.goto("http://localhost:4173", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Create account" }).click();
await page.getByLabel("Name", { exact: true }).fill("Arrive");
await page.getByLabel("Email").fill(`arrive${Date.now()}@example.com`);
await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
await page.getByLabel("Confirm password").fill("a-long-enough-password");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForTimeout(2000);
const nx = page.getByRole("button", { name: "Not yet" });
if (await nx.isVisible().catch(() => false)) await nx.click();
await page.waitForTimeout(1500);

// A fresh tab in the same session: arrival already spent, so nothing should move.
const look = async (p, label) => {
  const samples = [];
  for (let i = 0; i < 7; i++) {
    samples.push(await p.evaluate(() => {
      const el = document.querySelector(".level");
      const card = document.querySelector(".room-bottom > *");
      return { badge: el ? +getComputedStyle(el).opacity : null, card: card ? +getComputedStyle(card).opacity : null };
    }));
    await p.waitForTimeout(90);
  }
  console.log(label, JSON.stringify(samples.map((s) => `${s.badge}/${s.card}`)));
};

// The case that matters: leave the Room and come back in the same tab.
await page.evaluate(() => void (location.hash = "#/world"));
await page.waitForTimeout(1200);
await page.evaluate(() => void (location.hash = "#/room"));
await look(page, "back to the Room, same tab:");

const fresh = await (await b.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() })).newPage();
await fresh.goto("http://localhost:4173/#/room", { waitUntil: "domcontentloaded" });
await look(fresh, "fresh session, first open: ");
await b.close();
