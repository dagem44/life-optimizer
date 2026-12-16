import { expect, test } from "@playwright/test";
import { createAccount, guest, noSideways, open, watchErrors } from "./helpers.ts";

test("nothing spills sideways at 375 wide, on any page", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("./");
  await noSideways(page);
  await guest(page);
  for (const p of ["room", "world", "day", "you", "body", "food", "goals", "mentality", "debrief", "settings"]) {
    await open(page, p);
    await page.waitForTimeout(400);
    await noSideways(page);
    const cut = await page.evaluate(() => [...document.querySelectorAll("main button, main input, main a, nav a, nav button")]
      .filter((el) => !el.closest(".cards, .again, .goal-stack, [inert]") && !el.matches(".sr-only, .spot, [tabindex='-1']"))
      .map((el) => ({ el: el.outerHTML.slice(0, 90), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 1 && (r.right > innerWidth + 1 || r.left < -1)).map(({ el }) => el));
    expect(cut, p).toEqual([]);
  }
  expect(errors).toEqual([]);
});
test("the bar at the bottom goes everywhere, and buttons are big enough to tap", async ({ page }) => {
  await guest(page);
  for (const [name, hash] of [["World", "world"], ["Day", "day"], ["You", "you"], ["Room", "room"]] as const) {
    await page.locator("nav").getByText(name, { exact: true }).tap();
    await expect(page).toHaveURL(new RegExp(`#/${hash}`));
  }
  const small = await page.evaluate(() => [...document.querySelectorAll("nav a, nav button, .now-card button")].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height < 40).length);
  expect(small).toBe(0);
});
test("a whole first minute on a phone: account, plan, start, done", async ({ page }) => {
  await createAccount(page);
  await page.getByRole("button", { name: "Plan my day" }).tap();
  const now = page.getByRole("region", { name: "Right now" });
  await now.getByRole("button", { name: "Start, 2 min" }).tap({ timeout: 30_000 });
  await page.getByRole("button", { name: "I did it" }).tap();
  await page.reload();
  await open(page, "day");
  await expect(page.getByRole("heading", { name: "Quests" })).toBeVisible();
});
