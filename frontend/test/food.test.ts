import { describe, expect, it } from "vitest";
import { validBarcode } from "../src/lib/openFoodFacts.ts";
import { fromPhone } from "../src/health/apple.ts";

describe("barcodes", () => {
  it("accepts real ones and catches a misread digit", () => {
    expect(validBarcode("3017620422003")).toBe(true);
    expect(validBarcode("3017620422004")).toBe(false);
    expect(validBarcode("049000028911")).toBe(true);
    expect(validBarcode("12")).toBe(false);
    expect(validBarcode("yogurt")).toBe(false);
  });
});

describe("what the phone reports", () => {
  const at = "2026-12-16T12:00:00Z", none = { health: [], weights: [] };
  it("becomes health and weight records", () => {
    const items = fromPhone([{ date: "2026-12-16", steps: 8123.4, sleepHours: 7.46, heartRate: 71, weightLb: 181.26, bodyFatPct: 18.04, workouts: [{ type: "Run", minutes: 31.6 }] }], none, at);
    expect(items).toEqual([
      { kind: "health", date: "2026-12-16", steps: 8123, sleepHours: 7.5, heartRate: 71, workouts: [{ type: "Run", minutes: 32 }], syncedAt: at },
      { kind: "weight", date: "2026-12-16", lb: 181.3, bodyFatPct: 18 },
    ]);
  });
  it("never overwrites a weight he typed, and keeps the battery he set", () => {
    const items = fromPhone([{ date: "2026-12-16", steps: 10, weightLb: 190 }], { health: [{ kind: "health", date: "2026-12-16", energy: 2 }], weights: [{ kind: "weight", date: "2026-12-16", lb: 180 }] }, at);
    expect(items).toEqual([{ kind: "health", date: "2026-12-16", energy: 2, steps: 10, syncedAt: at }]);
  });
  it("saves nothing when nothing changed, and drops nonsense", () => {
    expect(fromPhone([{ date: "2026-12-16", steps: 10 }], { health: [{ kind: "health", date: "2026-12-16", steps: 10, syncedAt: "earlier" }], weights: [] }, at)).toEqual([]);
    expect(fromPhone([{ date: "soon", steps: 10 }, { date: "2026-12-16", heartRate: 9000, weightLb: 3, sleepHours: NaN }], none, at)).toEqual([]);
  });
});
