import { expect, test, type Page } from "@playwright/test";
import { createAccount, open } from "./helpers.ts";

/**
 * The real map needs a tile host, which a test machine may not reach — and when it
 * can't, every assertion about this screen turns into a timeout that says nothing. A
 * stand-in style lets the map initialise so everything built on top of it can be
 * checked, which is the part that's ours.
 */
const standInTiles = async (page: Page) => {
  const style = {
    version: 8,
    name: "stand-in",
    sources: { openmaptiles: { type: "vector", tiles: ["http://127.0.0.1:9/{z}/{x}/{y}.pbf"], maxzoom: 14 } },
    layers: [{ id: "bg", type: "background", paint: { "background-color": "#07303d" } }],
  };
  await page.route(/tiles\.openfreemap\.org\/styles\/.*/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(style) }));
  await page.route(/tiles\.openfreemap\.org\/.*/, (r) => r.fulfill({ status: 204, body: "" }));
};

const putMissionsOnTheMap = async (page: Page) => {
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith(":items") && !x.includes(":demo"))!;
    const items = JSON.parse(localStorage.getItem(k) ?? "{}");
    const made: [string, string, string][] = [
      ["Sit in the reading room at Paley until you finish a chapter", "mind", "Paley Library"],
      ["Walk the Wissahickon before the light goes", "body", "Wissahickon Valley Park"],
      ["Find the free hour at the Barnes", "mind", "The Barnes Foundation"],
      ["Coffee with someone from the CS lab, not about code", "people", "Saxbys Temple"],
    ];
    made.forEach(([title, section, place], i) => {
      items[`MISSION#m${i}`] = {
        kind: "mission", id: `m${i}`, title, reason: "You said you think better out of the house",
        section, state: "open", pinned: false, created: "2026-12-01", touched: "2026-12-17",
        minutes: 45, firstStep: "Put your shoes on",
        place: { name: place, lat: 39.98 + i * 0.004, lon: -75.155 - i * 0.004 },
      };
    });
    // A section name long enough to have pushed the controls off the right edge.
    items["SECTION#mind"] = { kind: "section", id: "mind", name: "Faith, community and somewhere quiet", icon: "mind", color: "#63c7ff", shows: ["library"], hidden: false, order: 5, prefer: [], avoid: [], intent: "Learning" };
    localStorage.setItem(k, JSON.stringify(items));
  });
  await page.reload();
};

test.describe("the World page", () => {
  test.beforeEach(async ({ page }) => {
    await standInTiles(page);
    await createAccount(page, "Wanderer");
    await putMissionsOnTheMap(page);
    await open(page, "world", "World");
    await page.waitForTimeout(2000);
  });

  test("nothing you can press has left the screen", async ({ page }) => {
    const width = await page.evaluate(() => innerWidth);
    // The mission cards are a sideways scroller, so being off to the right is their job.
    for (const el of await page.locator(".world button, .world a, .world input").all()) {
      if (await el.evaluate((n) => Boolean(n.closest(".cards")))) continue;
      const box = await el.boundingBox();
      if (!box || box.width < 2) continue;
      const name = (await el.getAttribute("aria-label")) ?? (await el.innerText()).slice(0, 24);
      expect.soft(box.x + box.width, `${name} should not run off the right`).toBeLessThanOrEqual(width + 1);
      expect.soft(box.x, `${name} should not run off the left`).toBeGreaterThanOrEqual(-1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("the compass is on screen and says what it does", async ({ page }) => {
    const compass = page.locator(".maplibregl-ctrl-compass");
    await expect(compass).toBeVisible();
    await expect(compass).toHaveAttribute("aria-label", /drag to turn and tilt/i);
    const box = (await compass.boundingBox())!;
    const width = await page.evaluate(() => innerWidth);
    // It used to sit in the bottom right corner, fighting the attribution, the mission
    // cards and the dock for the same hundred pixels on a phone.
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.x).toBeGreaterThanOrEqual(0);
  });

  test("the missions are on the map and reachable", async ({ page }) => {
    const cards = page.getByRole("list", { name: "Missions on your map" }).getByRole("button");
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(4);
  });
});
