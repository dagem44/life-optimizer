import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "chrome" });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const style = { version: 8, name: "s", sources: { openmaptiles: { type: "vector", tiles: ["http://127.0.0.1:9/{z}/{x}/{y}.pbf"], maxzoom: 14 } }, layers: [{ id: "bg", type: "background", paint: { "background-color": "#07303d" } }] };
await page.route(/tiles\.openfreemap\.org\/styles\/.*/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(style) }));
await page.route(/tiles\.openfreemap\.org\/.*/, (r) => r.fulfill({ status: 204, body: "" }));
await page.goto("http://localhost:4173", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Create account" }).click();
await page.getByLabel("Name", { exact: true }).fill("C");
await page.getByLabel("Email").fill(`c${Date.now()}@example.com`);
await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
await page.getByLabel("Confirm password").fill("a-long-enough-password");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForTimeout(2000);
const nx = page.getByRole("button", { name: "Not yet" });
if (await nx.isVisible().catch(() => false)) await nx.click();
await page.evaluate(() => void (location.hash = "#/world"));
await page.waitForTimeout(2800);
console.log(await page.evaluate(() => {
  const out = {};
  for (const sel of [".maplibregl-ctrl-top-right", ".maplibregl-ctrl-group", ".maplibregl-ctrl-compass", ".maplibregl-ctrl-compass .maplibregl-ctrl-icon"]) {
    const el = document.querySelector(sel);
    if (!el) { out[sel] = "missing"; continue; }
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    out[sel] = `x ${Math.round(r.x)}..${Math.round(r.right)} (w ${Math.round(r.width)}) margin ${cs.margin} transform ${cs.transform.slice(0, 30)}`;
  }
  out.viewport = innerWidth;
  out.pageScrollsSideways = document.documentElement.scrollWidth > document.documentElement.clientWidth;
  out.mapClips = getComputedStyle(document.querySelector(".city")).overflow;
  const btn = document.querySelector(".maplibregl-ctrl-compass").getBoundingClientRect();
  out.buttonFullyOnScreen = btn.right <= innerWidth && btn.left >= 0;
  return JSON.stringify(out, null, 1);
}));
await b.close();
