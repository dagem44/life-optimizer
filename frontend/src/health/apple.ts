// Apple Health, when this is running inside the iPhone app. Everywhere else it simply isn't there.
// The native half is ios/App/App/LifeHealth.swift. Nothing read here leaves the phone.
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Health, Item, Weight } from "../../../shared/schema.ts";

/** One day as the phone reports it. Anything missing was not recorded, or not shared. */
export interface PhoneDay {
  date: string;
  steps?: number;
  sleepHours?: number;
  restingHeartRate?: number;
  heartRate?: number;
  activeCalories?: number;
  weightLb?: number;
  bodyFatPct?: number;
  workouts?: { type: string; minutes: number }[];
}
interface LifeHealth {
  available(): Promise<{ available: boolean }>;
  connect(): Promise<void>;
  read(options: { days: number }): Promise<{ days: PhoneDay[] }>;
  addListener(event: "changed", act: () => void): Promise<PluginListenerHandle>;
}

export const onPhone = () => Capacitor.isNativePlatform();
export const phoneHealth = registerPlugin<LifeHealth>("LifeHealth");

const within = (n: number | undefined, low: number, high: number, decimals = 0) =>
  n !== undefined && Number.isFinite(n) && n >= low && n <= high ? Number(n.toFixed(decimals)) : undefined;
const known = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** What changed, as items to save. What he typed himself always wins over the phone. */
export function fromPhone(days: PhoneDay[], have: { health: Health[]; weights: Weight[] }, at: string): Item[] {
  const items: Item[] = [];
  for (const d of days) {
    if (!/^\d{4}-\d\d-\d\d$/.test(d.date)) continue;
    const old = have.health.find((h) => h.date === d.date);
    const read = known({
      steps: within(d.steps, 0, 200_000), sleepHours: within(d.sleepHours, 0.1, 24, 1), restingHeartRate: within(d.restingHeartRate, 20, 250),
      heartRate: within(d.heartRate, 20, 250), activeCalories: within(d.activeCalories, 0, 20_000),
      workouts: d.workouts?.length ? d.workouts.slice(0, 20).map((w) => ({ type: w.type.slice(0, 60), minutes: Math.max(0, Math.min(1440, Math.round(w.minutes))) })) : undefined,
    });
    if (Object.keys(read).length) {
      const { syncedAt: _, ...before } = old ?? { kind: "health" as const, date: d.date };
      const next = { ...before, ...read };
      if (JSON.stringify(next) !== JSON.stringify(before)) items.push({ ...next, syncedAt: at });
    }
    const lb = within(d.weightLb, 40, 1000, 1);
    if (lb !== undefined && !have.weights.some((w) => w.date === d.date && !w.demo)) {
      const fat = within(d.bodyFatPct, 2, 70, 1);
      items.push({ kind: "weight", date: d.date, lb, ...(fat ? { bodyFatPct: fat } : {}) });
    }
  }
  return items;
}
