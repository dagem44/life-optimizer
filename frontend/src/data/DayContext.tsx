import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildDay, itemKey, jobState } from "../../../shared/logic.ts";
import type { DayState, Item } from "../../../shared/schema.ts";
import { appToday } from "../lib/dates.ts";
import type { Store } from "./store.ts";

interface DayValue {
  day: DayState;
  store: Store;
  /** Shows the change at once, then saves it. Rolls back and reports if saving fails. */
  save(item: Item): Promise<boolean>;
  remove(item: Item): Promise<boolean>;
  /** Runs any other store call, then reloads. Resolves false if it failed. */
  run(action: (store: Store, date: string) => Promise<void>): Promise<boolean>;
}

const Context = createContext<DayValue | null>(null);

export function useDay(): DayValue {
  const value = useContext(Context);
  if (!value) throw new Error("useDay needs a DayProvider above it");
  return value;
}

const itemsOf = (day: DayState): Item[] =>
  [day.profile, ...day.goals, day.plan, day.nextPlan, ...day.foods, ...day.weights, day.debrief, day.reflection, day.unreadDebrief,
    ...day.insights, ...day.missions, ...day.sections, ...day.people, day.talk, day.world, day.memory, day.ledger, ...day.health]
    .filter((i) => i !== null);

/** A day rebuilt from what is on screen, plus the parts that came from days this page doesn't hold. */
function rebuilt(day: DayState, next: (items: Item[]) => Item[]): DayState {
  const older = day.recentFoods.filter((f) => f.date !== day.date);
  const items = next(itemsOf(day));
  const fresh = buildDay(day.date, [...older, ...items], day.photoUrls);
  return { ...fresh, activeDays: [...new Set([...day.activeDays.filter((d) => d !== day.date), ...fresh.activeDays])].sort() };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function DayProvider({ store, children }: { store: Store; children: ReactNode }) {
  const [day, setDay] = useState<DayState | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Calls run one at a time, so two quick taps can't reach the server out of order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

  const enqueue = useCallback((work: () => Promise<void>): Promise<boolean> => {
    waiting.current++;
    const result = queue.current.then(work).then(
      () => true,
      (e) => {
        setError(messageOf(e));
        return false;
      },
    ).finally(() => waiting.current--);
    queue.current = result;
    return result;
  }, []);

  const reload = useCallback(
    () =>
      enqueue(async () => {
        const fresh = await store.loadDay(appToday());
        // A save made while this was loading is newer than what came back.
        if (waiting.current <= 1) setDay(fresh);
      }),
    [enqueue, store],
  );

  useEffect(() => void reload(), [reload]);

  // Follow the calendar: an app left open overnight must not show yesterday.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible" && day && day.date !== appToday()) void reload();
    };
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      clearInterval(timer);
    };
  }, [day, reload]);

  // While the coach is writing, keep checking.
  useEffect(() => {
    const busy = [day?.plan, day?.debrief].some((job) => job && jobState(job) === "pending");
    if (!busy) return;
    const timer = setTimeout(() => void reload(), 2500);
    return () => clearTimeout(timer);
  }, [day, reload]);

  const value = useMemo<DayValue | null>(() => {
    if (!day) return null;
    const change = async (next: (items: Item[]) => Item[], work: () => Promise<void>) => {
      setError(null);
      setDay((d) => d && rebuilt(d, next));
      const ok = await enqueue(work);
      if (!ok) void reload();
      return ok;
    };
    return {
      day,
      store,
      save: (item) =>
        change(
          (items) => [...items.filter((i) => itemKey(i) !== itemKey(item)), item],
          () => store.save(item),
        ),
      remove: (item) =>
        change(
          (items) => items.filter((i) => itemKey(i) !== itemKey(item)),
          () => store.remove(itemKey(item)),
        ),
      async run(action) {
        setError(null);
        const ok = await enqueue(() => action(store, day.date));
        await reload();
        return ok;
      },
    };
  }, [day, enqueue, reload, store]);

  return (
    <>
      {error && (
        <div className="notice error" role="alert">
          <p>{error}.</p>
          <button className="quiet" onClick={() => (setError(null), void reload())}>
            {day ? "Dismiss" : "Try again"}
          </button>
        </div>
      )}
      {value ? <Context value={value}>{children}</Context> : !error && <p className="loading">Loading your day…</p>}
    </>
  );
}
