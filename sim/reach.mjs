// Scrolls each page to the bottom and asks whether the last thing on it can be seen and
// pressed, rather than sitting for ever under the floating dock.
import { chromium } from "@playwright/test";
const SITE = "http://localhost:5173";
const b = await chromium.launch({ channel: "chrome" });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
await page.goto(SITE, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Create account" }).click();
await page.getByLabel("Name", { exact: true }).fill("Reach");
await page.getByLabel("Email").fill(`reach${Date.now()}@example.com`);
await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
await page.getByLabel("Confirm password").fill("a-long-enough-password");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForTimeout(2200);
const nx = page.getByRole("button", { name: "Not yet" });
if (await nx.isVisible().catch(() => false)) await nx.click();

for (const route of ["day", "you", "mentality", "goals", "settings", "body", "food"]) {
  await page.evaluate((r) => void (location.hash = `#/${r}`), route);
  await page.waitForTimeout(900);
  const got = await page.evaluate(() => {
    // Find whatever actually scrolls, rather than assuming.
    let scroller = document.querySelector("main");
    while (scroller && scroller.scrollHeight <= scroller.clientHeight + 4) scroller = scroller.parentElement;
    scroller = scroller ?? document.scrollingElement;
    scroller.scrollTop = scroller.scrollHeight;
    return new Promise((done) => setTimeout(() => {
      const dock = document.querySelector(".dock").getBoundingClientRect();
      const main = document.querySelector("main");
      const kids = [...main.children].filter((e) => e.getBoundingClientRect().height > 2);
      const last = kids.at(-1);
      if (!last) return done({ note: "nothing on the page" });
      const r = last.getBoundingClientRect();
      done({
        scrolled: Math.round(scroller.scrollTop),
        scrollerIs: scroller.className || scroller.tagName,
        bottomOfLast: Math.round(r.bottom),
        dockTop: Math.round(dock.top),
        clear: r.bottom <= dock.top + 1,
        what: (last.textContent ?? "").trim().slice(0, 34),
      });
    }, 500));
  });
  console.log(`${route.padEnd(10)} ${got.clear === undefined ? got.note : got.clear ? "clears the dock" : `STUCK UNDER THE DOCK by ${got.bottomOfLast - got.dockTop}px`}  [scroller: ${got.scrollerIs}, scrolled ${got.scrolled}]  (${got.what ?? ""})`);
}
await b.close();
