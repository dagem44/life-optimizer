// Needs Ollama on this Mac. Run: npx playwright test --project=ai
import { expect, test, type Page } from "@playwright/test";
import { createAccount, open, watchErrors } from "./helpers.ts";

test.describe.configure({ mode: "serial" });
async function tell(page: Page, text: string) {
  const replies = page.locator(".line.ai"), before = await replies.count();
  await page.getByLabel("Say something").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator(".talk-state")).toHaveText(/Thinking|Looking|Taking/);
  await expect(page.locator(".talk-state")).not.toHaveText(/Thinking|Looking|Taking/, { timeout: 180_000 });
  await expect(replies).toHaveCount(before + 1);
  const said = await replies.last().locator("p").first().innerText();
  console.log(`  me: ${text}\n  ai: ${said}`);
  return said;
}

test("SQ: asks who he is once, remembers, and doesn't ask again", async ({ page }) => {
  const errors = watchErrors(page);
  await createAccount(page);
  await page.keyboard.press("/");
  const first = await tell(page, "today I helped SQ pack and we had a deep conversation");
  expect(first).toMatch(/\?/);
  expect(first).toMatch(/SQ|who|he|she|they/i);
  const second = await tell(page, "he's my cousin, he's moving to Atlanta on Friday");
  expect(second).not.toMatch(/who('s| is) SQ/i);
  const third = await tell(page, "we talked about whether God has a plan for people like us");
  expect(third).not.toMatch(/who('s| is) SQ|who is he/i);
  const all = await page.evaluate(() => JSON.stringify(localStorage));
  expect(all).toMatch(/cousin/i);
  expect(all).toMatch(/Atlanta/i);

  // A new conversation, after a reload, still knows him.
  await page.reload();
  await open(page, "you", "Riley");
  await expect(page.getByText("SQ").first()).toBeVisible();
  await page.keyboard.press("/");
  const later = await tell(page, "what do you know about SQ?");
  expect(later).toMatch(/cousin|Atlanta/i);
  expect(errors).toEqual([]);
});
test("each brain tier answers, and the choice is kept", async ({ page }) => {
  await createAccount(page);
  await page.keyboard.press("/");
  await page.getByRole("group", { name: "Brain" }).getByRole("button", { name: "On this Mac" }).click();
  expect((await tell(page, "I keep putting off my job applications")).length).toBeGreaterThan(15);
  expect((await tell(page, "why do I do that when I want the job")).length).toBeGreaterThan(15);
  await page.reload();
  await open(page, "day");
  await page.keyboard.press("/");
  await expect(page.getByRole("button", { name: "On this Mac" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Cloud" }).click();
  await expect(page.locator(".talk-head")).toContainText(/Needs a key|cloud service/);
});
test("a trick question doesn't make it invent a person's life", async ({ page }) => {
  await createAccount(page);
  await page.keyboard.press("/");
  const answer = await tell(page, "what's my sister's name?");
  expect(answer).toMatch(/don't|haven't|not sure|didn't|never|tell me|no idea|what('s| is)|\?/i);
});
test("a normal evening, read back to judge how it talks", async ({ page }) => {
  await createAccount(page);
  await page.keyboard.press("/");
  const heard: string[] = [];
  for (const t of ["I skipped the gym again today", "idk I was just tired and then I got on tiktok for like 3 hours", "my pastor said something about rest being worship and it kinda stuck with me", "what should I do tomorrow then"]) heard.push(await tell(page, t));
  expect(new Set(heard).size).toBe(heard.length);
  for (const r of heard) {
    expect(r).not.toMatch(/^(?:you said|you mentioned|that sounds|it sounds)/i);
    expect(r.split("?").length - 1, r).toBeLessThanOrEqual(1);
    expect(r.split(/\s+/).length, r).toBeLessThan(70);
  }
});
