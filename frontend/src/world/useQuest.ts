// The quest for one place: shown at once from the rules, then rewritten by the model when there is one.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { kindOf } from "../../../shared/kinds.ts";
import { anchor, placeKey, practical, questPrompt, questSchemaJson, readQuest, withQuest, writeQuest, type Moment } from "../../../shared/missions.ts";
import type { Place } from "../../../shared/places.ts";
import type { Ledger, Mission, PlaceQuest, Section } from "../../../shared/schema.ts";
import { slug } from "../../../shared/world.ts";
import { aiStatus, askJson, tierFor } from "../ai/bridge.ts";
import { useDay } from "../data/DayContext.tsx";
import { placeFacts, type PlaceFacts } from "./geo.ts";

/** A quest stops fitting the day it was written for, so an old one is written again. */
const FRESH_DAYS = 3;
const fresh = (q: PlaceQuest, today: string) => (Date.parse(today) - Date.parse(q.date)) / 86_400_000 < FRESH_DAYS;

export function useQuest(place: Place, from: { lat: number; lon: number }, deep: boolean) {
  const { day, save } = useDay();
  const key = placeKey(place);
  const [facts, setFacts] = useState<PlaceFacts | null>(null);
  const [writing, setWriting] = useState(false);
  const latest = useRef({ day, save });
  latest.current = { day, save };
  const job = useRef<AbortController | null>(null);
  const moment = useMemo<Moment>(() => ({ now: new Date(), from }), [key, from.lat, from.lon]);

  useEffect(() => {
    const stop = new AbortController();
    setFacts(null);
    // A pointer crossing the map shouldn't ask about every dot it passes.
    const timer = setTimeout(() => placeFacts(place.id, stop.signal).then((f) => !stop.signal.aborted && setFacts(f), () => !stop.signal.aborted && setFacts({})), deep ? 0 : 450);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [place.id, deep]);

  const stored = day.ledger.quests.find((q) => q.place === key);
  const draft = useMemo(() => writeQuest(place, day, moment, facts ?? {}), [key, facts, day.ledger.quests.length, day.health, day.goals, day.insights]);
  // What the record says can change what the place is. A quest for the wrong kind of church is thrown out.
  const right = stored && fresh(stored, day.date) && (stored.key.split(".")[0] === kindOf(place, facts?.hint).id || facts === null);
  const quest = right ? stored : draft;

  const keep = useCallback((q: PlaceQuest, ledger: Ledger = latest.current.day.ledger) => latest.current.save(withQuest(ledger, q)), []);

  const improve = useCallback(async (from_: PlaceQuest, f: PlaceFacts, ledger?: Ledger) => {
    job.current?.abort();
    const stop = (job.current = new AbortController());
    const truth = anchor(place, from_, latest.current.day, f.hint);
    if (!truth) return;
    const status = await aiStatus().catch(() => null);
    if (!status?.ready || stop.signal.aborted) return;
    setWriting(true);
    try {
      const { day: d } = latest.current;
      const about = { ...d, ledger: ledger ?? d.ledger };
      const prompt = questPrompt(place, from_, about, moment, f, truth);
      for (let i = 0; i < 2; i++) {
        const raw = await askJson([{ role: "system", content: prompt }, { role: "user", content: `Write the quest for ${place.name}.` }], questSchemaJson, stop.signal, tierFor(status, "fast"));
        const better = readQuest(raw, place, from_, about.ledger, f.hint, prompt, truth);
        if (stop.signal.aborted) return;
        if (better) return void (await keep(better));
      }
    } catch { /* the rules' quest is already on screen */ } finally {
      if (job.current === stop) setWriting(false);
    }
  }, [key, moment, keep]);

  // He has seen it once the sheet is open, so no other place can have it, however fast he closes it.
  useEffect(() => { if (deep && !right) void keep(draft); }, [key, deep]);

  // A hover counts once it's known what the place is. Then the model may improve on it.
  const settled = useRef("");
  useEffect(() => {
    if (!facts || settled.current === `${key}${deep}`) return;
    settled.current = `${key}${deep}`;
    if (!right) void keep(draft);
    if (deep && (!right || stored.by === "rules")) void improve(right ? stored : draft, facts);
  }, [facts, key, deep]);
  useEffect(() => () => job.current?.abort(), [key]);

  /** A different idea for the same place. The old one is remembered so it doesn't come back. */
  const another = useCallback(() => {
    const { day: d } = latest.current;
    const passed = { ...quest, place: `${key.slice(0, 66)}#${Date.now().toString(36)}` };
    const ledger: Ledger = { ...d.ledger, quests: [...d.ledger.quests.filter((q) => q.place !== key), passed] };
    const next = writeQuest(place, { ...d, ledger }, moment, facts ?? {});
    void keep(next, ledger);
    void improve(next, facts ?? {}, withQuest(ledger, next));
  }, [quest, key, facts, moment, keep, improve]);

  const lines = practical(place, quest, moment, facts ?? {});
  return { quest, facts, writing, another, lines, kind: kindOf(place, facts?.hint) };
}

export const placeOf = (m: Mission): Place | null =>
  m.place ? { id: m.place.osm ?? "", name: m.place.name, lat: m.place.lat, lon: m.place.lon, type: m.place.type ?? m.wants ?? "view", detail: "" } : null;

/** A quest he said yes to. It goes on today, so it shows up wherever he looks next. */
export const questMission = (place: Place, section: Section, q: PlaceQuest, today: string): Mission => ({
  kind: "mission", id: `quest-${slug(place.name).slice(0, 36)}-${Date.now().toString(36)}`, title: q.title, reason: q.why, section: section.id,
  state: "open", pinned: false, created: today, touched: today, plannedFor: today,
  activity: q.activity, firstStep: q.firstStep, minutes: q.minutes, cost: q.cost,
  place: { name: place.name, lat: place.lat, lon: place.lon, type: place.type, osm: place.id.slice(0, 20) },
});
