import { beforeEach, describe, expect, it, vi } from "vitest";
import { itemKey } from "../../shared/logic.ts";
import type { Food, Weight } from "../../shared/schema.ts";
import { localStore } from "../src/data/local.ts";
import { appToday, minutesIntoDay } from "../src/lib/dates.ts";
import { forGrams, parseProduct } from "../src/lib/openFoodFacts.ts";

const date = "2026-12-16";

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
});

describe("the app's day", () => {
  it("runs until 4 a.m., so a late debrief counts for the day just lived", () => {
    expect(appToday(new Date(2026, 11, 17, 1, 6))).toBe("2026-12-16");
    expect(appToday(new Date(2026, 11, 17, 4, 0))).toBe("2026-12-17");
    expect(minutesIntoDay("00:30")).toBeGreaterThan(minutesIntoDay("22:30"));
  });
});

describe("nutrition", () => {
  it("scales a product to the amount eaten", () => {
    const product = parseProduct("1", {
      product_name: "Spread", serving_quantity: "15",
      nutriments: { "energy-kcal_100g": 539, sugars_100g: 56.3, proteins_100g: 6.3 },
    });
    expect(product.servingGrams).toBe(15);
    expect(forGrams(product.per100g, 15)).toMatchObject({ calories: 81, sugar: 8.4, protein: 0.9 });
  });

  it("never turns missing sugar into zero sugar", () => {
    const product = parseProduct("1", { nutriments: { "energy-kcal_100g": 100 } });
    expect(forGrams(product.per100g, 50).sugar).toBeNull();
  });
});

describe("local mode", () => {
  it("opens on demo data, with nothing assumed read", async () => {
    const day = await localStore.loadDay(date);
    expect(day.plan?.demo).toBe(true);
    expect(day.plan?.acknowledgedAt).toBeUndefined();
    expect(day.unreadDebrief).not.toBeNull();
  });

  it("keeps his entries when the demo moves to a new day and when it is cleared", async () => {
    await localStore.loadDay(date);
    const weight: Weight = { kind: "weight", date, lb: 181.2 };
    const food: Food = { kind: "food", id: "mine", date, time: "08:00", name: "Eggs", calories: 210, sugar: 1, protein: 18 };
    await localStore.save(weight);
    await localStore.save(food);

    const tomorrow = await localStore.loadDay("2026-12-17");
    expect(tomorrow.plan).not.toBeNull();
    expect(tomorrow.weights).toContainEqual(weight);

    await localStore.clearDemo(date);
    const cleared = await localStore.loadDay(date);
    expect(cleared).toMatchObject({ profile: null, plan: null, goals: [], foods: [food], weights: [weight] });
  });

  it("answers a debrief from the record, and plans tomorrow", async () => {
    await localStore.loadDay(date);
    await localStore.startDebrief(date, [{ question: "Training?", answer: "Done" }]);
    const day = await localStore.loadDay(date);
    expect(day.debrief).toMatchObject({ status: "ready" });
    // Demo meals are never reported back as if he ate them.
    expect(day.debrief?.response).toContain("No food logged");
    expect(day.nextPlan?.date).toBe("2026-12-17");
    expect(itemKey(day.nextPlan!)).toBe("PLAN#2026-12-17");
  });
});
