import { expect, test } from "@playwright/test";
import { createAccount, open, watchErrors } from "./helpers.ts";

/** A Sunday letter long enough to need scrolling, which is where the layout broke. */
const letter = async (page: import("@playwright/test").Page) => {
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith(":items") && !x.includes(":demo"))!;
    const items = JSON.parse(localStorage.getItem(k) ?? "{}");
    const date = new Date().toISOString().slice(0, 10);
    items[`REVIEW#${date}`] = { kind: "review", date, read: false,
      next: ["Protect the first hour", "One real conversation about the job hunt", "Say no to one thing"],
      said: "You did the writing three days running and then stopped the moment finals hit, which is the same shape as last month. The gym held, which is new. The thing you keep not doing is the one that would actually move the job hunt: talking to a person rather than a form. ".repeat(2) };
    localStorage.setItem(k, JSON.stringify(items));
  });
  await page.reload();
};

/** Anything a person can see or press, and where it sits. */
const boxes = (page: import("@playwright/test").Page, sel: string) =>
  page.evaluate((s) => [...document.querySelectorAll(s)]
    .map((el) => ({ name: el.className || el.tagName, ...el.getBoundingClientRect().toJSON() }))
    .filter((b) => b.width > 2 && b.height > 2), sel);

test.describe("the Room holds together with a week letter open", () => {
  test.beforeEach(async ({ page }) => { await createAccount(page, "Layout"); await letter(page); });

  test("the week letter and the now card do not sit on top of each other", async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, "room", "Room");
    await expect(page.getByRole("heading", { name: "Your week" })).toBeVisible();
    const [week] = await boxes(page, ".week");
    const [now] = await boxes(page, ".now-card");
    expect(week, "the week letter should be on screen").toBeTruthy();
    expect(now, "the now card should be on screen").toBeTruthy();
    // Stacked, not overlapping: the letter ends before the card begins.
    expect(week!.bottom).toBeLessThanOrEqual(now!.top + 1);
    expect(errors).toEqual([]);
  });

  test("nothing in the Room hides under the dock or runs off the side", async ({ page }) => {
    await open(page, "room", "Room");
    const dock = (await boxes(page, ".dock"))[0]!;
    for (const b of await boxes(page, ".week, .now-card, .write, .level, .light-row")) {
      expect.soft(b.bottom, `${b.name} should stop above the dock`).toBeLessThanOrEqual(dock.top);
      expect.soft(b.left, `${b.name} should not run off the left`).toBeGreaterThanOrEqual(-1);
      expect.soft(b.right, `${b.name} should not run off the right`).toBeLessThanOrEqual(await page.evaluate(() => innerWidth) + 1);
    }
  });

  test("the pencil stays in its corner", async ({ page }) => {
    await open(page, "room", "Room");
    const [pen] = await boxes(page, ".write");
    const width = await page.evaluate(() => innerWidth);
    // It is pinned to the top right. It used to compute to position:relative and slide
    // off the left edge, on top of the level badge.
    expect(pen!.right).toBeGreaterThan(width / 2);
    expect(pen!.left).toBeGreaterThan(0);
    const [level] = await boxes(page, ".level");
    expect(pen!.left, "the pencil should not land on the level badge").toBeGreaterThanOrEqual(level!.right);
  });

  test("Got it is pressable without scrolling the letter", async ({ page }) => {
    await open(page, "room", "Room");
    const got = page.getByRole("button", { name: "Got it" });
    await expect(got).toBeInViewport({ ratio: 1 });
    await got.click();
    await expect(page.getByRole("heading", { name: "Your week" })).toBeHidden();
  });
});

test("words people type in the address bar land where they mean", async ({ page }) => {
  await createAccount(page, "Routes");
  // Each screen titles itself its own way: the Day page with the date, the You page with
  // his name. Match what they really say.
  const screens: [string, RegExp][] = [
    ["reading", /^Mentality$/], ["today", /day, /], ["me", /^Routes$/], ["map", /^World$/], ["profile", /^Routes$/],
  ];
  for (const [typed, shows] of screens) {
    await page.evaluate((t) => void (location.hash = `#/${t}`), typed);
    const visible = page.locator(".stage:not([hidden]) h1, .content main h1");
    await expect(visible.first(), `#/${typed} should not land on the Room`).toHaveText(shows);
  }
});

test("a long section name does not push the World's controls off the edge", async ({ page }) => {
  await createAccount(page, "Wide");
  await open(page, "world", "World");
  const tools = page.locator(".world-tools").first();
  await expect(tools).toBeVisible();
  // The map needs the network; the controls do not, and they are what this is about.
  await page.evaluate(() => {
    const label = document.querySelector(".wheel-button span");
    if (label) label.textContent = "Faith, community and somewhere quiet to read";
  });
  const width = await page.evaluate(() => innerWidth);
  for (const el of await page.locator(".world-top *").all()) {
    const box = await el.boundingBox();
    if (!box || box.width < 2) continue;
    expect.soft(box.x + box.width, "nothing should run off the right").toBeLessThanOrEqual(width + 1);
    expect.soft(box.x, "nothing should run off the left").toBeGreaterThanOrEqual(-1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("the last thing on every page can be scrolled out from under the dock", async ({ page }) => {
  await createAccount(page, "Reacher");
  for (const route of ["day", "you", "mentality", "goals", "settings", "body", "food"]) {
    await page.evaluate((r) => void (location.hash = `#/${r}`), route);
    await page.waitForTimeout(700);
    const got = await page.evaluate(async () => {
      // Lenis owns the scrolling, so find what actually scrolls rather than assuming.
      let scroller: HTMLElement | null = document.querySelector("main");
      while (scroller && scroller.scrollHeight <= scroller.clientHeight + 4) scroller = scroller.parentElement;
      const box = scroller ?? (document.scrollingElement as HTMLElement);
      box.scrollTop = box.scrollHeight;
      await new Promise((r) => setTimeout(r, 450));
      const dock = document.querySelector(".dock")!.getBoundingClientRect();
      const kids = [...document.querySelector("main")!.children].filter((e) => e.getBoundingClientRect().height > 2);
      const last = kids.at(-1);
      return last ? { bottom: last.getBoundingClientRect().bottom, dockTop: dock.top } : null;
    });
    if (got) expect.soft(got.bottom, `the end of ${route} should scroll clear of the dock`).toBeLessThanOrEqual(got.dockTop + 1);
  }
});
