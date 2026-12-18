import { expect, test } from "@playwright/test";
import { createAccount, open } from "./helpers.ts";

/**
 * The map tiles come from the network, which a test machine may not reach. The camera
 * does not: MapLibre builds it synchronously, and the compass needle is drawn from the
 * bearing, so the needle is a readout of where the camera is pointing.
 */
const needle = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const arrow = document.querySelector<HTMLElement>(".maplibregl-ctrl-compass .maplibregl-ctrl-icon");
    return arrow ? getComputedStyle(arrow).transform : null;
  });

test.describe("turning the map", () => {
  test.beforeEach(async ({ page }) => { await createAccount(page, "Turner"); await open(page, "world", "World"); });

  test("there is a compass on screen, and it says what it does", async ({ page }) => {
    const compass = page.locator(".maplibregl-ctrl-compass");
    await expect(compass).toBeVisible();
    // Rotating was always possible with ctrl and a drag. Nothing said so, so nobody found it.
    await expect(compass).toHaveAttribute("aria-label", /drag to turn and tilt/i);
  });

  test("shift and a two-finger drag turns the city", async ({ page }) => {
    const before = await needle(page);
    await page.locator(".city").hover();
    await page.mouse.wheel(0, 0);
    await page.evaluate(() => {
      document.querySelector(".city")!.dispatchEvent(
        new WheelEvent("wheel", { deltaX: 120, deltaY: 0, shiftKey: true, bubbles: true, cancelable: true }),
      );
    });
    await page.waitForTimeout(250);
    expect(await needle(page), "the needle should have swung").not.toBe(before);
  });

  test("shift and a two-finger drag up leans the camera over", async ({ page }) => {
    const pitchNow = () => page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".maplibregl-ctrl-compass .maplibregl-ctrl-icon");
      return el ? getComputedStyle(el).transform : "";
    });
    const before = await pitchNow();
    await page.evaluate(() => {
      document.querySelector(".city")!.dispatchEvent(
        new WheelEvent("wheel", { deltaX: 0, deltaY: -200, shiftKey: true, bubbles: true, cancelable: true }),
      );
    });
    await page.waitForTimeout(250);
    // visualizePitch draws the pitch into the same needle, so it moves for a tilt too.
    expect(await pitchNow()).not.toBe(before);
  });

  test("an ordinary two-finger drag still pans and does not turn anything", async ({ page }) => {
    const before = await needle(page);
    await page.evaluate(() => {
      document.querySelector(".city")!.dispatchEvent(
        new WheelEvent("wheel", { deltaX: 120, deltaY: 60, bubbles: true, cancelable: true }),
      );
    });
    await page.waitForTimeout(250);
    expect(await needle(page), "without shift the camera should keep its angle").toBe(before);
  });
});
