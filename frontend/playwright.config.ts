// Uses the app the way a person does. LIVE_URL=https://… runs the same checks on the published site.
import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const live = process.env.LIVE_URL;
const built = "http://localhost:4190/life-optimizer/", dev = "http://localhost:5190/";
const desktop = { width: 1280, height: 800 }, phone = { width: 375, height: 812 };

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 12_000 },
  workers: 2,
  retries: 1,
  reporter: [["list"], ["json", { outputFile: "test-results/report.json" }]],
  use: { channel: "chrome", baseURL: live ?? built, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "app", testMatch: "app.spec.ts", use: { viewport: desktop } },
    { name: "layout", testMatch: "layout.spec.ts", use: { viewport: desktop } },
    { name: "map", testMatch: "map.spec.ts", use: { viewport: desktop } },
    { name: "world", testMatch: "world.spec.ts", use: { viewport: desktop } },
    { name: "world-phone", testMatch: "world.spec.ts", use: { viewport: phone, hasTouch: true, isMobile: true } },
    { name: "room", testMatch: "room.spec.ts", use: { viewport: phone, hasTouch: true, isMobile: true } },
    { name: "layout-phone", testMatch: "layout.spec.ts", use: { viewport: phone, hasTouch: true, isMobile: true } },
    { name: "phone", testMatch: "phone.spec.ts", use: { viewport: phone, hasTouch: true, isMobile: true } },
    // The rest need this Mac: a local model, and an account file that is never published.
    ...(live ? [] : [
      { name: "ai", testMatch: "ai.spec.ts", timeout: 240_000, use: { baseURL: dev, viewport: desktop } },
      ...(existsSync("../private/personal.spec.ts") ? [{ name: "personal", testDir: "../private", testMatch: "personal.spec.ts", use: { baseURL: dev, viewport: desktop } }] : []),
    ]),
  ],
  webServer: live ? [] : [
    { command: "VITE_BASE=/life-optimizer/ npx vite build --outDir node_modules/.e2e-dist --emptyOutDir && VITE_BASE=/life-optimizer/ npx vite preview --outDir node_modules/.e2e-dist --port 4190 --strictPort", url: built, timeout: 120_000 },
    { command: "VITE_CACHE_DIR=node_modules/.vite-e2e npx vite --port 5190 --strictPort", url: dev, timeout: 60_000 },
  ],
});
