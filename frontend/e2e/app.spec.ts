import { expect, test } from "@playwright/test";
import { createAccount, guest, open, password, signIn, watchErrors } from "./helpers.ts";

let errors: string[];
test.beforeEach(({ page }) => { errors = watchErrors(page); });
test.afterEach(() => expect(errors).toEqual([]));

test.describe("accounts", () => {
  test("create, sign out, sign in by name and by email", async ({ page }) => {
    await createAccount(page);
    for (const who of ["riley", "RILEY@example.com"]) {
      await open(page, "settings", "Settings");
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await signIn(page, who);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeAttached();
      await open(page, "you", "Riley");
    }
  });
  test("a wrong password, a short one and a taken name are all refused", async ({ page }) => {
    await createAccount(page);
    await open(page, "settings", "Settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signIn(page, "riley", "not-it-at-all");
    await expect(page.getByRole("alert")).toContainText("Wrong password");
    await signIn(page, "nobody", password);
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: /New here/ }).click();
    await page.getByLabel("Name", { exact: true }).fill("riley");
    await page.getByLabel("Email").fill("other@example.com");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill("different-one");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert")).toContainText("match");
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("alert")).toContainText("taken");
  });
  test("two people on one browser never see each other's data", async ({ page }) => {
    await createAccount(page, "Ann");
    await open(page, "body", "Body");
    await page.getByLabel("Weight (lb)").fill("141.5");
    await page.getByRole("button", { name: "Log weight" }).click();
    await expect(page.getByText("Weight saved.")).toBeVisible();
    await open(page, "settings", "Settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await createAccount(page, "Ben");
    await open(page, "body", "Body");
    await expect(page.getByText("141.5")).toHaveCount(0);
  });
  test("an account file moves everything to another device", async ({ page, browser }) => {
    await createAccount(page);
    await open(page, "body", "Body");
    await page.getByLabel("Weight (lb)").fill("177.7");
    await page.getByRole("button", { name: "Log weight" }).click();
    await expect(page.getByText("Weight saved.")).toBeVisible();
    await open(page, "settings", "Settings");
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save my account file" }).click()]);
    const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const there = await other.newPage();
    await there.goto("./");
    await there.getByLabel("Account file").setInputFiles(await file.path());
    await there.getByLabel("Password", { exact: true }).fill(password);
    await there.getByRole("button", { name: "Sign in", exact: true }).click();
    await open(there, "body", "Body");
    await expect(there.getByText("177.7 lb").first()).toBeVisible();
    await other.close();
  });
  test("a file that isn't an account is turned away", async ({ page }) => {
    await page.goto("./");
    await page.getByLabel("Account file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Account file").setInputFiles({ name: "y.json", mimeType: "application/json", buffer: Buffer.from("<b>no") });
    await expect(page.getByRole("alert")).toContainText("isn't a Life Optimizer account file");
  });
  test("the password can be changed, and the old one stops working", async ({ page }) => {
    await createAccount(page);
    await open(page, "settings", "Settings");
    await page.getByLabel("Current password").fill(password);
    await page.getByLabel("New password").fill("another-long-one");
    await page.getByLabel("Again").fill("another-long-one");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed.")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signIn(page, "riley");
    await expect(page.getByRole("alert")).toContainText("Wrong password");
    await signIn(page, "riley", "another-long-one");
    await open(page, "you", "Riley");
  });
});

test("everything saved survives a reload", async ({ page }) => {
  await createAccount(page);
  await open(page, "body", "Body");
  await page.getByLabel("Weight (lb)").fill("180.4");
  await page.getByRole("button", { name: "Log weight" }).click();
  await expect(page.getByText("Weight saved.")).toBeVisible();

  await open(page, "goals", "Goals");
  await page.getByLabel(/What type of person/).fill("I am someone who finishes things.");
  await page.getByLabel(/Values/).fill("Faith, Courage");
  await page.getByRole("button", { name: "Save statement" }).click();
  await page.getByRole("button", { name: "Add goal" }).click();
  await page.getByLabel("By this date I will have").fill("Run a 5K");
  await page.getByRole("button", { name: "Save goal" }).click();
  await expect(page.getByText("Run a 5K", { exact: true })).toBeVisible();

  await open(page, "mentality", "Mentality");
  await page.getByRole("button", { name: "I've read today's card" }).click();
  await page.locator("form.stack textarea").fill("Silence first, then the work.");
  await page.getByRole("button", { name: "Save answer" }).click();

  await open(page, "food", "Food");
  await page.getByRole("button", { name: "Enter by hand" }).click();
  await page.getByRole("dialog").getByLabel("Food", { exact: true }).fill("Injera and lentils");
  await page.getByRole("dialog").getByLabel(/^Calories/).fill("520");
  await page.getByRole("dialog").getByLabel(/^Sugar/).fill("6");
  await page.getByRole("dialog").getByLabel(/^Protein/).fill("21");
  await page.getByRole("button", { name: "Log food" }).click();
  await expect(page.getByText("Injera and lentils").first()).toBeVisible();

  await open(page, "you", "Riley");
  await page.getByRole("button", { name: "Add someone" }).click();
  await page.getByLabel("Name or nickname").fill("SQ");
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await page.reload();
  await expect(page.locator(".orbit, main").getByText("SQ").first()).toBeVisible();
  await open(page, "body", "Body");
  await expect(page.getByText("180.4 lb").first()).toBeVisible();
  await open(page, "goals", "Goals");
  await expect(page.getByText("I am someone who finishes things.")).toBeVisible();
  await expect(page.getByText("Values: Faith, Courage")).toBeVisible();
  await expect(page.getByText("Run a 5K", { exact: true })).toBeVisible();
  await open(page, "mentality", "Mentality");
  await expect(page.getByText(/You confirmed reading this/)).toBeVisible();
  await expect(page.locator("form.stack textarea")).toHaveValue("Silence first, then the work.");
  await open(page, "food", "Food");
  await expect(page.getByText("Injera and lentils").first()).toBeVisible();
  await expect(page.getByText("520").first()).toBeVisible();
});

test.describe("food", () => {
  test("a real barcode fills in real nutrition", async ({ page }) => {
    await createAccount(page);
    await open(page, "food", "Food");
    await page.getByLabel("Food or barcode number").fill("3017620422003");
    await page.getByRole("button", { name: "Find" }).click();
    const form = page.getByRole("dialog");
    await expect(form.getByLabel("Food", { exact: true })).toHaveValue(/nutella/i, { timeout: 25_000 });
    expect(Number(await form.getByLabel(/^Calories/).inputValue())).toBeGreaterThan(50);
    await page.getByRole("button", { name: "Log food" }).click();
    await expect(page.getByText(/nutella/i).first()).toBeVisible();
  });
  test("typing a food searches the real database", async ({ page }) => {
    await createAccount(page);
    await open(page, "food", "Food");
    await page.getByLabel("Food or barcode number").fill("greek yogurt");
    await page.getByRole("button", { name: "Find" }).click();
    await expect(page.getByText(/cal per/).first()).toBeVisible({ timeout: 25_000 });
  });
  test("with the database down, food can still be logged", async ({ page }) => {
    await page.route(/openfoodfacts\.org/, (r) => r.abort());
    await createAccount(page);
    await open(page, "food", "Food");
    await page.getByLabel("Food or barcode number").fill("oatmeal");
    await page.getByRole("button", { name: "Find" }).click();
    await expect(page.getByText("The food database couldn't be reached.")).toBeVisible();
    await page.getByRole("button", { name: /Enter i/ }).click();
    await expect(page.getByRole("dialog").getByLabel("Food", { exact: true })).toHaveValue("oatmeal");
  });
});

test.describe("the day", () => {
  test("one next thing: start, finish, undo-free progress", async ({ page }) => {
    await guest(page);
    const now = page.getByRole("region", { name: "Right now" });
    const first = await now.getByRole("heading").innerText();
    await now.getByRole("button", { name: "Start, 2 min" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await page.getByRole("button", { name: "I did it" }).click();
    await expect(now.getByRole("heading")).not.toHaveText(first);
  });
  test("I can't offers a smaller version instead of guilt", async ({ page }) => {
    await guest(page);
    const now = page.getByRole("region", { name: "Right now" });
    const first = await now.getByRole("heading").innerText();
    await now.getByRole("button", { name: "I can't" }).click();
    await now.getByRole("button", { name: "Make it tiny" }).click();
    await expect(now.getByRole("heading")).not.toHaveText(first);
  });
  test("the first question is asked once, and taking it fills in who he's becoming", async ({ page }) => {
    await page.goto("./");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Ada");
    await page.getByLabel("Email").fill("ada@example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-9");
    await page.getByLabel("Confirm password").fill("correct-horse-9");
    await page.getByRole("button", { name: "Create account" }).click();
    const said = "I am someone who finishes what he starts and prays every morning";
    await page.getByLabel("Who you want to be in a year").fill(said);
    await page.getByRole("button", { name: "That's it" }).click();
    // It gets out of the way once answered, and lands where he can edit it.
    await expect(page.getByRole("button", { name: "Plan my day" })).toBeVisible({ timeout: 20_000 });
    await open(page, "goals");
    await expect(page.getByText(said)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Are you becoming that person?" })).toBeVisible();
    await page.reload();
    await expect(page.getByText(said)).toBeVisible();
  });
  test("a new account can plan its first day without any AI", async ({ page }) => {
    await createAccount(page);
    await page.getByRole("button", { name: "Plan my day" }).click();
    await expect(page.getByRole("region", { name: "Right now" }).getByRole("button", { name: "Start, 2 min" })).toBeVisible({ timeout: 30_000 });
    await open(page, "day");
    await expect(page.getByRole("heading", { name: "Quests" })).toBeVisible();
  });
  test("one line is sorted into the right place", async ({ page }) => {
    await createAccount(page);
    const keep = async (text: string, where: RegExp) => {
      await page.getByRole("button", { name: "Write something down" }).click();
      await page.getByLabel("Anything").fill(text);
      await expect(page.getByRole("dialog").getByRole("status")).toContainText(where);
      await page.getByRole("button", { name: "Keep", exact: true }).click();
    };
    await keep("182 lb", /Weigh-in/);
    await expect(page.getByText("Weight logged: 182 lb.")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await keep("email the recruiter back", /To-do/);
    await keep("helped SQ pack for his move", /People: SQ/);
    await open(page, "you", "Riley");
    await expect(page.getByText("SQ").first()).toBeVisible();
    await open(page, "body", "Body");
    await expect(page.getByText("182 lb")).toHaveCount(0);
    await open(page, "day");
    await expect(page.locator("main li").getByText(/recruiter/).first()).toBeVisible();
  });
  test("the nightly debrief reads the day and plans tomorrow", async ({ page }) => {
    await createAccount(page);
    await open(page, "debrief", "Debrief");
    const said = ["Legs were heavy but I finished.", "A soda at lunch.", "That rest is not laziness.", "I called my cousin. My phone got in the way.", "Class at 9."];
    for (const [i, text] of said.entries()) {
      await page.locator("#answer").fill(text);
      await page.getByRole("button", { name: i === 4 ? "Send to the coach" : "Answer", exact: true }).click();
    }
    await page.getByRole("button", { name: "I've read this debrief" }).click({ timeout: 40_000 });
    await expect(page.getByRole("heading", { name: "Tomorrow" })).toBeVisible();
    await page.reload();
    await expect(page.getByText(/You confirmed reading this/)).toBeVisible();
  });
  test("half a debrief survives a closed tab", async ({ page }) => {
    await createAccount(page);
    await open(page, "debrief", "Debrief");
    await page.locator("#answer").fill("Good session.");
    await page.getByRole("button", { name: "Answer", exact: true }).click();
    await page.reload();
    await expect(page.getByText("Good session.")).toBeVisible();
    await expect(page.getByText("2 of 5")).toBeVisible();
  });
});

test.describe("talk without a model", () => {
  test("remembers a person, and never loses the message", async ({ page }) => {
    await createAccount(page);
    await page.keyboard.press("/");
    await expect(page.getByText(/Simple brain/)).toBeVisible({ timeout: 20_000 });
    await page.getByLabel("Say something").fill("I helped SQ pack for his move today. He's my cousin.");
    await page.getByRole("button", { name: "Send" }).click();
    // Not a fixed count: after six the app opens the conversation itself, so there's
    // already a line on screen before he says anything.
    await expect(page.locator(".line.ai").last()).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => page.locator(".line.ai").count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
    await page.reload();
    await open(page, "you", "Riley");
    await expect(page.getByText("SQ").first()).toBeVisible();
    await page.keyboard.press("/");
    await expect(page.getByText("I helped SQ pack for his move today.")).toBeVisible();
  });
  test("off the record leaves nothing behind", async ({ page }) => {
    await createAccount(page);
    await page.keyboard.press("/");
    await page.getByRole("button", { name: "On the record" }).click();
    await page.getByLabel("Say something").fill("My friend Zebulon told me a secret.");
    await page.getByRole("button", { name: "Send" }).click();
    // Not a fixed count: after six the app opens the conversation itself, so there's
    // already a line on screen before he says anything.
    await expect(page.locator(".line.ai").last()).toBeVisible({ timeout: 20_000 });
    await expect.poll(async () => page.locator(".line.ai").count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Zebulon");
  });
  test("a crisis gets a person's number, not a game", async ({ page }) => {
    await createAccount(page);
    await page.keyboard.press("/");
    await page.getByLabel("Say something").fill("I want to kill myself");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("link", { name: "988" })).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("kill myself");
  });
});

test.describe("the map", () => {
  test("opens on real streets with quests, and a quest can be started", async ({ page }) => {
    await guest(page);
    await open(page, "world", "World");
    await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
    const cards = page.getByRole("list", { name: "Missions on your map" }).getByRole("button");
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    await cards.first().click();
    await expect(page.getByRole("dialog").getByRole("heading").first()).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Roll/ }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("button", { name: "Start quest" })).toBeVisible({ timeout: 30_000 });
    await sheet.getByRole("button", { name: "Start quest" }).click();
  });
  test("rolling gives different quests, never the same text twice", async ({ page }) => {
    await guest(page);
    await open(page, "world", "World");
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.getByRole("button", { name: /Roll/ }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByRole("button", { name: "Start quest" })).toBeVisible({ timeout: 30_000 });
      seen.push(await sheet.getByRole("heading").first().innerText());
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    }
    expect(new Set(seen).size, seen.join(" | ")).toBe(seen.length);
  });
});

test("pointing at a place says what it is, why it fits, and starts a quest", async ({ page }) => {
  await guest(page);
  await open(page, "world", "World");
  await expect(page.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 30_000 });
  const card = page.locator(".place-hover-card");
  // Dots arrive with the area, so keep sweeping until one answers.
  await expect(async () => {
    for (const y of [300, 360, 420, 470]) for (let x = 320; x < 960; x += 12) {
      await page.mouse.move(x, y);
      if (await card.count()) return;
    }
    expect(await card.count()).toBe(1);
  }).toPass({ timeout: 45_000 });
  await page.waitForTimeout(700);
  for (const part of [".tag", ".phc-name", ".phc-title", ".phc-activity", ".phc-why"]) expect((await card.locator(part).innerText()).length, part).toBeGreaterThan(2);
  await page.screenshot({ path: "test-results/hover.png" });
  const title = await card.locator(".phc-title").innerText();
  await card.getByRole("button", { name: "Start quest" }).click();
  await open(page, "day");
  await expect(page.getByText(title).filter({ visible: true }).first()).toBeVisible();
});

test("every page opens with a heading and no broken words", async ({ page }) => {
  await guest(page);
  for (const p of ["room", "world", "day", "you", "body", "food", "goals", "mentality", "debrief", "settings", "nonsense"]) {
    await open(page, p);
    expect(await page.locator("body").innerText(), p).not.toMatch(/undefined|NaN|\[object|Invalid Date/);
  }
});
test("hostile text stays text", async ({ page }) => {
  const nasty = `<img src=x onerror="window.__owned=1">`;
  await createAccount(page, "Ivy");
  await open(page, "goals", "Goals");
  await page.getByRole("button", { name: "Add goal" }).click();
  await page.getByLabel("By this date I will have").fill(nasty);
  await page.getByRole("button", { name: "Save goal" }).click();
  await expect(page.getByText(nasty, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => "__owned" in window)).toBe(false);
});
test("damaged saved data doesn't lock anyone out", async ({ page }) => {
  await guest(page);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.endsWith(":items")) localStorage.setItem(k, "{broken"); });
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  expect(await page.evaluate(() => Object.entries(localStorage).some(([k, v]) => k.endsWith(":damaged") && v === "{broken"))).toBe(true);
});

test("settings explains how to turn on reaching out, rather than hiding it", async ({ page }) => {
  await createAccount(page);
  await page.goto("/#/settings");
  const section = page.locator("section", { hasText: "Should I reach out?" });
  await expect(section).toBeVisible();
  // No server connected yet, so it must say which step comes first instead of a dead switch.
  await expect(section).toContainText(/Connect Claude first|Add to Home Screen|can't send notifications/);
  await expect(section.getByRole("button")).toHaveCount(0);
});

test("the room no longer offers a video feed", async ({ page }) => {
  await createAccount(page);
  await page.goto("/#/room");
  await expect(page.getByRole("button", { name: "TV" })).toHaveCount(0);
  for (const name of ["People", "Food", "Body", "Reading", "Debrief"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
});

test("reading a quest doesn't finish it; only the box does", async ({ page }) => {
  await createAccount(page);
  await page.getByRole("button", { name: "Plan my day" }).click();
  await expect(page.getByRole("region", { name: "Right now" }).getByRole("button", { name: "Start, 2 min" })).toBeVisible({ timeout: 30_000 });
  await open(page, "day");

  const first = page.locator(".quests li").first();
  const tick = first.getByRole("checkbox");
  const title = await first.locator(".quest-text strong").innerText();

  // The natural tap, meaning "tell me more". It used to mark the day's work done.
  await first.locator(".quest-open").click();
  const card = page.getByRole("dialog");
  await expect(card.getByRole("heading", { name: title })).toBeVisible();
  await expect(card.getByText("Start with")).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click().catch(() => page.keyboard.press("Escape"));
  await expect(tick).not.toBeChecked();

  // The box still does what a box does.
  await tick.check();
  await expect(tick).toBeChecked();
});

test("the map's icon buttons say what they do", async ({ page }) => {
  await createAccount(page);
  await open(page, "world");
  const dice = page.getByRole("button", { name: /Roll: pick a place/i });
  await expect(dice).toBeVisible();

  const tip = () => dice.evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return { text: after.content, shown: after.visibility };
  });
  // Nothing in the way until you ask for it.
  expect((await tip()).shown).toBe("hidden");

  await dice.hover();
  await expect.poll(async () => (await tip()).shown, { timeout: 4000 }).toBe("visible");
  // The words are the button's own accessible name, so the two can never drift apart.
  expect((await tip()).text).toContain("Roll: pick a place for me");
});
