import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addDays } from "../../../shared/logic.ts";
import { withQuest, writeQuest } from "../../../shared/missions.ts";
import { CAMPUS, metres, type Place } from "../../../shared/places.ts";
import type { Item, Mission } from "../../../shared/schema.ts";
import { allSections, findPlace, onMap, stage, starterMissions, topicWords } from "../../../shared/world.ts";
import { campusEvents, type NearbyEvent } from "../ai/bridge.ts";
import { useDay } from "../data/DayContext.tsx";
import { useShell } from "../shell.tsx";
import { findNamed } from "./geo.ts";
import { placesAround } from "./tiles.ts";

/** Ask for location once, resolve to null if denied or unavailable. */
export function requestLocation(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { timeout: 12_000, maximumAge: 60_000 },
    );
  });
}

/** Watch the position for live updates. Returns a cleanup fn. */
export function watchLocation(onUpdate: (pos: { lat: number; lon: number }) => void): () => void {
  if (!navigator.geolocation) return () => undefined;
  const id = navigator.geolocation.watchPosition(
    (p) => onUpdate({ lat: p.coords.latitude, lon: p.coords.longitude }),
    () => undefined,
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** Everything that can happen to a mission, with a way back from each. */
export function useMissionActions() {
  const { day, save } = useDay();
  const { say } = useShell();
  return useMemo(() => {
    const change = (m: Mission, next: Partial<Mission>, text?: string, also?: { do: Item; undo: Item }) => {
      void save({ ...m, ...next });
      if (also) void save(also.do);
      if (text) say(text, () => { void save(m); if (also) void save(also.undo); });
    };
    return {
      touch: (m: Mission) => m.touched !== day.date && m.state === "open" && void save({ ...m, touched: day.date }),
      went: (m: Mission, note: string) => change(
        m, { state: "done", doneAt: day.date, pinned: false, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}) },
        m.place ? "You went. That street is lit now." : "Done.",
        m.place && {
          do: { ...day.world, visits: [...day.world.visits, { name: m.place.name, lat: m.place.lat, lon: m.place.lon, date: day.date }].slice(-1000) },
          undo: day.world,
        },
      ),
      plan: (m: Mission, date: string) => change(m, { plannedFor: date, touched: day.date }, date === day.date ? "Added to today." : "Added to tomorrow."),
      pin: (m: Mission) => change(m, { pinned: !m.pinned, touched: day.date }),
      notNow: (m: Mission) => change(m, { state: "drawer", pinned: false, plannedFor: undefined, touched: day.date }, "In the drawer. I'll ask again in a month."),
      notMe: (m: Mission) => change(m, { state: "never", pinned: false }, "Got it, that's not you."),
      bringBack: (m: Mission) => change(m, { state: "open", touched: day.date }, "Back on your map."),
    };
  }, [day, save, say]);
}
export type MissionActions = ReturnType<typeof useMissionActions>;

export function useWorld() {
  const { day, save } = useDay();
  const base = day.world.base ?? CAMPUS;
  const [places, setPlaces] = useState<Place[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [events, setEvents] = useState<NearbyEvent[]>([]);
  const busy = useRef(false);
  const looked = useRef(new Set<string>());

  useEffect(() => {
    let current = true;
    setState("loading");
    placesAround(base.lat, base.lon).then(
      (found) => current && (setPlaces(found), setState("ready")),
      () => current && setState("failed"),
    );
    setEvents([]);
    if (metres(base, CAMPUS) < 30_000) campusEvents().then((e) => current && setEvents(e), () => undefined);
    return () => { current = false; };
  }, [base.lat, base.lon]);

  // Starters the first time, and real places for missions that are still waiting for one.
  useEffect(() => {
    if (state !== "ready" || busy.current) return;
    const missions = day.missions.some((m) => m.starter) ? day.missions : [...day.missions, ...starterMissions(day.date)];
    const waiting = missions.filter((m) => m.state === "open" && !m.place && m.wants);
    if (!waiting.length) return;
    busy.current = true;
    void (async () => {
      let all = missions;
      let ledger = day.ledger;
      for (const m of waiting) {
        let place: Mission["place"];
        if (m.look) {
          // Once per area for each, and slowly: this is a free public service.
          const key = `${m.id} ${base.lat.toFixed(1)} ${base.lon.toFixed(1)}`;
          if (!looked.current.has(key)) {
            looked.current.add(key);
            const named = await findNamed(m.look, base).catch(() => null);
            if (named) place = { ...named, type: m.wants };
            await new Promise((r) => setTimeout(r, 1100));
          }
        }
        if (!place) {
          const p = findPlace(m, places, all, day.world, base, allSections(day.sections));
          if (!p) continue;
          place = { name: p.name, lat: p.lat, lon: p.lon, type: p.type, osm: p.id };
        }
        // Every mission leaves here written for the place it landed on. His own words for it stay.
        const real: Place = places.find((p) => p.id === place!.osm) ?? { id: place.osm ?? "", name: place.name, lat: place.lat, lon: place.lon, type: place.type ?? m.wants!, detail: "" };
        const q = writeQuest(real, { ...day, ledger, missions: all }, { now: new Date(), from: base });
        ledger = withQuest(ledger, q);
        const placed: Mission = { ...m, place, activity: q.activity, firstStep: q.firstStep, minutes: q.minutes, cost: q.cost, ...(m.starter ? { title: q.title, reason: q.why } : {}) };
        all = all.map((x) => (x.id === m.id ? placed : x));
        await save(placed);
      }
      if (ledger !== day.ledger) await save(ledger);
    })().finally(() => (busy.current = false));
  }, [state, places, day, base, save]);

  const look = useCallback(async (at: { lat: number; lon: number }) => {
    if (metres(at, base) < 2500) return;
    const more = await placesAround(at.lat, at.lon).catch(() => []);
    setPlaces((old) => {
      const have = new Set(old.map((p) => p.id));
      return [...old, ...more.filter((p) => !have.has(p.id))];
    });
  }, [base]);

  return useMemo(() => {
    const sections = allSections(day.sections);
    const { shown, crowdedOut } = onMap(day.missions, day.date, base);
    const drawer = [
      ...day.missions.filter((m) => stage(m, day.date) === "drawer"),
      ...crowdedOut,
    ];
    const waiting = day.missions.filter((m) => stage(m, day.date) === "waiting");
    const interests = new Set([...day.insights.flatMap((i) => topicWords(i.topic)), ...day.goals.flatMap((g) => topicWords(g.title))]);
    const taken = new Set(day.missions.map((m) => m.url));
    const rank = (e: NearbyEvent) => topicWords(e.title).filter((w) => interests.has(w)).length;
    const upcoming = events
      .filter((e) => Date.parse(e.endsAt) > Date.now() && !taken.has(e.url))
      .sort((a, b) => rank(b) - rank(a) || a.startsAt.localeCompare(b.startsAt));
    return { base, places, state, sections, shown, drawer, waiting, events: upcoming, look, tomorrow: addDays(day.date, 1) };
  }, [day, base, places, state, events, look]);
}
export type WorldView = ReturnType<typeof useWorld>;
