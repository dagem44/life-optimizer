// Drives the room's camera and photographs what each gesture gives.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
mkdirSync("sim/shots", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.on("pageerror", (e) => console.log(`page threw: ${e.message.slice(0, 120)}`));
await page.goto("http://localhost:4173", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Create account" }).click();
await page.getByLabel("Name", { exact: true }).fill("Room");
await page.getByLabel("Email").fill(`room${Date.now()}@example.com`);
await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
await page.getByLabel("Confirm password").fill("a-long-enough-password");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForTimeout(2200);
const nx = page.getByRole("button", { name: "Not yet" });
if (await nx.isVisible().catch(() => false)) await nx.click();
await page.evaluate(() => void (location.hash = "#/room"));
await page.waitForTimeout(2500);

const canvas = page.locator(".room canvas:not(.aurora)");
const box = await canvas.boundingBox();
const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
const shot = (name) => page.screenshot({ path: `sim/shots/room-${name}.png` });

await shot("rest");
// Drag left and down: turn the room and look up at it from lower down.
await page.mouse.move(mid.x, mid.y);
await page.mouse.down();
await page.mouse.move(mid.x - 150, mid.y + 110, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(600);
await shot("turned");
// Wheel in.
await page.mouse.move(mid.x, mid.y);
await page.mouse.wheel(0, -420);
await page.waitForTimeout(600);
await shot("close");
// Double click puts it back.
await page.mouse.dblclick(mid.x, mid.y);
await page.waitForTimeout(600);
await shot("back");
console.log("shots taken");
await b.close();
