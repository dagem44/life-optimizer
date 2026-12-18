import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "chrome" });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto("http://localhost:4173", { waitUntil: "networkidle" });
await p.getByRole("button", { name: "Create account" }).first().click();
await p.getByLabel("Name", { exact: true }).fill("P");
await p.getByLabel("Email").fill(`p${Date.now()}@example.com`);
await p.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
await p.getByLabel("Confirm password").fill("a-long-enough-password");
await p.getByRole("button", { name: "Create account" }).click();
await p.waitForTimeout(1800);
const skip = p.getByRole("button", { name: "Not yet" });
if (await skip.isVisible().catch(() => false)) await skip.click();
await p.waitForTimeout(1500);
console.log(await p.evaluate(() => {
  const w = document.querySelector(".write");
  if (!w) return "no .write";
  const cs = getComputedStyle(w), r = w.getBoundingClientRect();
  return JSON.stringify({
    rect: { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width) },
    position: cs.position, right: cs.right, left: cs.left, inset: cs.inset,
    offsetParent: w.offsetParent?.className ?? String(w.offsetParent),
    parent: w.parentElement?.className,
    parentW: Math.round(w.parentElement.getBoundingClientRect().width),
  }, null, 1);
}));
await b.close();
