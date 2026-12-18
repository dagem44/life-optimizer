// What a person actually sees in their first minute.
import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "chrome" });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
const shot = (n) => page.screenshot({ path: `sim/shots/first-${n}.png` });
await page.goto("http://localhost:4173", { waitUntil: "networkidle" });
await shot("1-landing");
console.log("landing buttons:", JSON.stringify((await page.locator("button, a").allInnerTexts()).map(t => t.split("\n")[0]).filter(Boolean).slice(0, 8)));
await page.getByRole("button", { name: "Create account" }).first().click();
await page.waitForTimeout(500);
await shot("2-signup");
await page.getByLabel("Name", { exact: true }).fill("Dagem");
await page.getByLabel("Email").fill(`first${Date.now()}@example.com`);
await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
await page.getByLabel("Confirm password").fill("a-long-enough-password");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForTimeout(2200);
await shot("3-after-signup");
console.log("after signup:", JSON.stringify((await page.locator("button").allInnerTexts()).map(t => t.split("\n")[0]).filter(Boolean).slice(0, 10)));
const nx = page.getByRole("button", { name: "Not yet" });
if (await nx.isVisible().catch(() => false)) { await nx.click(); await page.waitForTimeout(1800); await shot("4-skipped"); }
console.log("first screen:", (await page.locator("main, .room").first().innerText()).slice(0, 180).replace(/\n+/g, " | "));
await b.close();
