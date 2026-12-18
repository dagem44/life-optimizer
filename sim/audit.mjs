// Runs the audit probes against every screen, at the size each is actually used at.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const DIR = "/root/.claude/plugins/synced/85420730-0049-43ac-b620-691fccc3c6d4_bc80d7f5-5b17-442c-bc05-f2844f74e13a/0d07a0ac-4262-4453-bbc9-01ee3cc8d90f/scripts";
const probe = (name) => readFileSync(`${DIR}/${name}.js`, "utf8");
mkdirSync("sim/audit", { recursive: true });

const SITE = "http://localhost:4173";
const ROUTES = ["room", "world", "day", "you", "mentality", "goals", "settings", "body", "food"];
const b = await chromium.launch({ channel: "chrome" });
const out = {};

for (const [size, viewport] of Object.entries({ phone: { width: 390, height: 844 }, laptop: { width: 1440, height: 900 } })) {
  const ctx = await b.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(SITE, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Dagem");
  await page.getByLabel("Email").fill(`audit-${size}-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
  await page.getByLabel("Confirm password").fill("a-long-enough-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForTimeout(2200);
  const nx = page.getByRole("button", { name: "Not yet" });
  if (await nx.isVisible().catch(() => false)) await nx.click();

  for (const route of ROUTES) {
    await page.evaluate((r) => void (location.hash = `#/${r}`), route);
    await page.waitForTimeout(route === "room" || route === "world" ? 2400 : 1000);
    const got = {};
    for (const which of ["probe-core", "probe-heuristics", "probe-perception", "probe-ltr"]) {
      try { got[which] = JSON.parse(await page.evaluate(probe(which))); }
      catch (e) { got[which] = { error: String(e).slice(0, 200) }; }
    }
    // Focus styles need a real Tab first, or :focus-visible never applies.
    await page.keyboard.press("Tab");
    try { got["probe-focus"] = JSON.parse(await page.evaluate(probe("probe-focus"))); }
    catch (e) { got["probe-focus"] = { error: String(e).slice(0, 200) }; }
    out[`${size}/${route}`] = got;
    process.stdout.write(".");
  }
  await ctx.close();
}
await b.close();
writeFileSync("sim/audit/raw.json", JSON.stringify(out, null, 1));
console.log(`\nwrote sim/audit/raw.json (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
