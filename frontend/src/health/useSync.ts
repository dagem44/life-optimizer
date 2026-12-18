// Reads Apple Health when the app opens, comes back, or is told by the phone that something changed.
import { useEffect, useRef } from "react";
import { useDay } from "../data/DayContext.tsx";
import { readMine, writeMine } from "../data/mine.ts";
import { fromPhone, onPhone, phoneHealth } from "./apple.ts";

const CONNECTED = "health";
export const healthConnected = () => readMine(CONNECTED, "life-optimizer:health") === "on";
/** Asks once. iOS never says whether he agreed, only that he was asked. */
export async function connectHealth() {
  const { available } = await phoneHealth.available();
  if (!available) throw new Error("Apple Health isn't available on this device");
  await phoneHealth.connect();
  writeMine(CONNECTED, "on");
  dispatchEvent(new Event("life-health"));
}

export function useSync() {
  const { day, save } = useDay();
  const latest = useRef({ day, save });
  latest.current = { day, save };
  useEffect(() => {
    if (!onPhone()) return;
    let busy = false, last = 0;
    const sync = async () => {
      if (busy || !healthConnected() || !latest.current.day.profile) return;
      busy = true;
      try {
        const { days } = await phoneHealth.read({ days: last ? 3 : 14 });
        const { day: d, save: put } = latest.current;
        for (const item of fromPhone(days, d, new Date().toISOString())) await put(item);
        last = Date.now();
      } catch { /* next time the app opens it tries again */ } finally { busy = false; }
    };
    const seen = () => { if (document.visibilityState === "visible") void sync(); };
    void sync();
    document.addEventListener("visibilitychange", seen);
    addEventListener("life-health", sync);
    const heard = phoneHealth.addListener("changed", () => void sync());
    return () => {
      document.removeEventListener("visibilitychange", seen);
      removeEventListener("life-health", sync);
      void heard.then((h) => h.remove());
    };
  }, []);
}
