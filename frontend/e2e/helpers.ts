import { expect, type Page } from "@playwright/test";

export const password = "correct-horse-9";
const heading = (page: Page, name: string | RegExp) => page.getByRole("heading", { name, level: 1 });

/** Fails a test on any uncaught error in the page, not only on what it looks at. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
export async function createAccount(page: Page, name = "Riley") {
  await page.goto("./");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Email").fill(`${name.toLowerCase()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(heading(page, "Room")).toBeAttached();
  // Every new account is asked who it wants to become. Most tests aren't about that.
  const notYet = page.getByRole("button", { name: "Not yet" });
  if (await notYet.isVisible().catch(() => false)) await notYet.click();
}
export async function signIn(page: Page, who: string, pass = password) {
  await page.getByLabel("Name or email").fill(who);
  await page.getByLabel("Password", { exact: true }).fill(pass);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
export async function guest(page: Page) {
  await page.goto("./");
  await page.getByRole("button", { name: "Look around with made-up data" }).click();
  await expect(heading(page, "Room")).toBeAttached();
}
export async function open(page: Page, where: string, title?: string) {
  await page.evaluate((w) => void (location.hash = `#/${w}`), where);
  await expect(title ? heading(page, title) : page.locator("h1").first()).toBeAttached();
}
export const noSideways = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
