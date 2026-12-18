import { expect, test } from "@playwright/test";
import { createAccount, open } from "./helpers.ts";

/**
 * The labels are pinned to things in the room and reprojected every frame, so where one
 * sits is a readout of where the camera is. That makes them testable in a way the canvas
 * itself is not.
 */
const labelAt = (page: import("@playwright/test").Page, name: string) =>
  page.evaluate((n) => {
    const el = [...document.querySelectorAll<HTMLElement>(".spot")].find((e) => (e.textContent ?? "").includes(n));
    return el ? { at: el.style.transform, hidden: el.hidden } : null;
  }, name);

const drag = async (page: import("@playwright/test").Page, dx: number, dy: number) => {
  const box = (await page.locator(".room canvas:not(.aurora)").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(400);
};

test.describe("moving around the room", () => {
  test.beforeEach(async ({ page }) => {
    await createAccount(page, "Roomer");
    await open(page, "room", "Room");
    await page.waitForTimeout(1500);
  });

  test("dragging sideways turns it", async ({ page }) => {
    const before = await labelAt(page, "Body");
    expect(before, "the room should have its labels up").not.toBeNull();
    await drag(page, -140, 0);
    expect((await labelAt(page, "Body"))?.at).not.toBe(before?.at);
  });

  test("dragging up and down leans the camera, which it never used to do", async ({ page }) => {
    const before = await labelAt(page, "Body");
    await drag(page, 0, 120);
    expect((await labelAt(page, "Body"))?.at).not.toBe(before?.at);
  });

  test("the wheel moves you closer", async ({ page }) => {
    const before = await labelAt(page, "Body");
    const box = (await page.locator(".room canvas:not(.aurora)").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(400);
    expect((await labelAt(page, "Body"))?.at).not.toBe(before?.at);
  });

  test("a double tap puts it back where it started", async ({ page }) => {
    const before = await labelAt(page, "Body");
    await drag(page, -160, 90);
    expect((await labelAt(page, "Body"))?.at).not.toBe(before?.at);
    // Two quick taps in the same spot. A phone never fires dblclick, so the room works
    // this out from the taps, and this test taps rather than double-clicking.
    // Driven in the page: a double tap is a few hundred milliseconds, and a round trip
    // out to the browser and back for each of four events does not fit inside one.
    await page.evaluate(() => {
      const c = document.querySelector(".room canvas:not(.aurora)")!;
      const r = c.getBoundingClientRect();
      const at = { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, bubbles: true };
      for (let i = 0; i < 2; i++) {
        c.dispatchEvent(new PointerEvent("pointerdown", at));
        c.dispatchEvent(new PointerEvent("pointerup", at));
      }
    });
    await page.waitForTimeout(500);
    // The room breathes, drifting a couple of pixels a frame, so "back where it started"
    // means the camera, not an identical number.
    const spot = (at?: string) => (at ?? "").match(/-?[\d.]+/g)?.map(Number) ?? [];
    const [wasX = 0, wasY = 0] = spot(before?.at);
    const [nowX = 0, nowY = 0] = spot((await labelAt(page, "Body"))?.at);
    expect(Math.hypot(nowX - wasX, nowY - wasY)).toBeLessThan(12);
  });

  test("hiding a label actually hides it", async ({ page }) => {
    // display on .spot outranked the hidden attribute, so setting hidden did nothing at
    // all and a label kept showing through the level badge. Checked on a spare element,
    // because the draw loop sets hidden on the real ones every frame.
    const display = await page.evaluate(() => {
      const el = document.createElement("button");
      el.className = "spot";
      el.hidden = true;
      document.querySelector(".spots")!.append(el);
      const how = getComputedStyle(el).display;
      el.remove();
      return how;
    });
    expect(display).toBe("none");
  });

  test("a label never sits up under the lights where it can't be read", async ({ page }) => {
    await drag(page, 0, 160);
    const lights = (await page.locator(".lights").boundingBox())!;
    for (const el of await page.locator(".spot").all()) {
      if (await el.isHidden()) continue;
      const box = await el.boundingBox();
      if (box) expect.soft(box.y, "a visible label should clear the lights").toBeGreaterThanOrEqual(lights.y + lights.height - 1);
    }
  });
});

test.describe("walking into the room", () => {
  const opacityOf = (page: import("@playwright/test").Page, sel: string) =>
    page.evaluate((s) => {
      const el = document.querySelector(s);
      return el ? Number(getComputedStyle(el).opacity) : null;
    }, sel);

  /**
   * Watches from before the app's own script runs and keeps the faintest the level badge
   * ever got. Anything started after the page loads is too late, and sampling over the
   * wire is far too slow: one round trip outlasts the visible part of an expo.out tween,
   * so the first reading already says 1 and the fade looks like it never happened.
   */
  const watchFromTheStart = (page: import("@playwright/test").Page) =>
    page.addInitScript(() => {
      (window as unknown as { faintest: number }).faintest = 1;
      const look = () => {
        const el = document.querySelector(".level");
        if (el) {
          const now = Number(getComputedStyle(el).opacity);
          const w = window as unknown as { faintest: number };
          if (now < w.faintest) w.faintest = now;
        }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });

  const faintest = (page: import("@playwright/test").Page) =>
    page.evaluate(() => (window as unknown as { faintest: number }).faintest);

  test("the room arrives when the app opens, and not again on a reload", async ({ page, context }) => {
    await createAccount(page, "Arriver");
    // Pages are kept mounted and hidden rather than torn down, so walking between tabs
    // never re-runs it. Opening the app is a page load, so that is what this tests.
    const opened = await context.newPage();
    await watchFromTheStart(opened);
    await opened.goto("/#/room");
    await opened.waitForTimeout(1600);
    expect(await faintest(opened), "the level badge should fade in when the app opens").toBeLessThan(0.9);
    expect(await opacityOf(opened, ".level"), "and finish at full").toBeCloseTo(1, 1);

    // A reload is the same session carrying on, not a new arrival.
    await opened.reload();
    await opened.waitForTimeout(1600);
    expect(await faintest(opened), "a reload should not replay it").toBeCloseTo(1, 1);
  });

  test("it stays still for anyone who asked for less motion", async ({ page, context }) => {
    await createAccount(page, "Still");
    const quiet = await context.newPage();
    await quiet.emulateMedia({ reducedMotion: "reduce" });
    await watchFromTheStart(quiet);
    await quiet.goto("/#/room");
    await quiet.waitForTimeout(1600);
    expect(await faintest(quiet), "nothing should fade for reduced motion").toBeCloseTo(1, 1);
  });
});
