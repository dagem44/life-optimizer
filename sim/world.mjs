// The map tiles come from a host this machine can't reach, so the World page has never
// been looked at. A stand-in style lets the map initialise and everything built on top
// of it lay out properly, which is the part that's mine to get right.
import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "chrome" });

const style = {
  version: 8, name: "stand-in",
  sources: { openmaptiles: { type: "vector", tiles: ["http://127.0.0.1:9/{z}/{x}/{y}.pbf"], maxzoom: 14 } },
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#07303d" } }],
};

for (const [size, viewport] of Object.entries({ phone: { width: 390, height: 844 }, laptop: { width: 1440, height: 900 } })) {
  const ctx = await b.newContext({ viewport, ...(size === "phone" ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  await page.route(/tiles\.openfreemap\.org\/styles\/.*/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(style) }));
  await page.route(/tiles\.openfreemap\.org\/.*/, (r) => r.fulfill({ status: 204, body: "" }));
  await page.goto("http://localhost:4173", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Dagem");
  await page.getByLabel("Email").fill(`world-${size}-${Date.now()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
  await page.getByLabel("Confirm password").fill("a-long-enough-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForTimeout(2200);
  const nx = page.getByRole("button", { name: "Not yet" });
  if (await nx.isVisible().catch(() => false)) await nx.click();

  // Put some missions on the map so the cards and the sheet have something to show.
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith(":items") && !x.includes(":demo"));
    const items = JSON.parse(localStorage.getItem(k) ?? "{}");
    const made = [
      ["Sit in the reading room at Paley until you finish a chapter", "mind", "Paley Library"],
      ["Walk the Wissahickon before the light goes", "body", "Wissahickon Valley Park"],
      ["Find the free hour at the Barnes", "mind", "The Barnes Foundation"],
      ["Coffee with someone from the CS lab, not about code", "people", "Saxbys Temple"],
    ];
    made.forEach(([title, section, place], i) => {
      items[`MISSION#m${i}`] = { kind: "mission", id: `m${i}`, title, reason: "You said you think better out of the house", section,
        state: "open", pinned: false, created: "2026-12-01", touched: "2026-12-17", minutes: 45, firstStep: "Put your shoes on",
        place: { name: place, lat: 39.98 + i * 0.004, lon: -75.155 - i * 0.004 } };
    });
    items["SECTION#mind"] = { kind: "section", id: "mind", name: "Faith, community and somewhere quiet", icon: "mind", color: "#63c7ff", shows: ["library"], hidden: false, order: 5, prefer: [], avoid: [], intent: "Learning" };
    localStorage.setItem(k, JSON.stringify(items));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.evaluate(() => void (location.hash = "#/world"));
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `sim/shots/world-${size}.png` });

  const bad = await page.evaluate(() => {
    const out = [];
    // Only things a person can press, and only where the thing itself has left the
    // screen. A decorative span with a 3D transform has a bounding box wider than what
    // it paints, and the row of mission cards scrolls sideways on purpose, so counting
    // either of those invents faults that are not there.
    for (const el of document.querySelectorAll(".world button, .world a, .world input, .world-top button")) {
      if (el.closest(".cards")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.right > innerWidth + 1) out.push(`${el.className || el.tagName} off right by ${Math.round(r.right - innerWidth)}px`);
      if (r.left < -1) out.push(`${el.className || el.tagName} off left by ${Math.round(-r.left)}px`);
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push("the page scrolls sideways");
    return [...new Set(out)];
  });
  console.log(`${size}: ${bad.length ? bad.join("; ") : "nothing runs off the edge"}`);
  await ctx.close();
}
await b.close();
