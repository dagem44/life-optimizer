import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { distanceLabel, metres, type Place } from "../../../shared/places.ts";
import type { Mission, Section } from "../../../shared/schema.ts";
import type { NearbyEvent } from "../ai/bridge.ts";
import { Icon, iconSvg, isIcon } from "../components/Icon.tsx";
import { useDay } from "../data/DayContext.tsx";
import { useShell } from "../shell.tsx";
import { City } from "./city.ts";
import { burst } from "../lib/anim.ts";
import { findAddress, type Spot } from "./geo.ts";
import { placeKey } from "../../../shared/missions.ts";
import { questMission, useQuest } from "./useQuest.ts";
import { SectionEditor, SectionWheel } from "./SectionWheel.tsx";
import { DrawerSheet, EventSheet, eventTime, MissionSheet, PlaceSheet } from "./sheets.tsx";
import { requestLocation, useMissionActions, useWorld, watchLocation } from "./useWorld.ts";

const views = ["tilt", "top", "side"] as const;
const viewNames = { tilt: "3D", top: "2D", side: "Low" } as const;
const canHover = matchMedia("(hover: hover) and (pointer: fine)");
type Open = { mission: string } | { place: Place } | { event: NearbyEvent } | "wheel" | "edit" | "drawer" | null;

export function World({ active, focus, onFocused }: { active: boolean; focus: string | null; onFocused: () => void }) {
  const { day, save } = useDay();
  const { say } = useShell();
  const world = useWorld();
  const actions = useMissionActions();
  const box = useRef<HTMLDivElement>(null);
  const city = useRef<City | null>(null);
  const cards = useRef<HTMLOListElement>(null);
  const [pick, setPick] = useState("all");
  const [open, setOpen] = useState<Open>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"top" | "tilt" | "side">("tilt");
  const [broken, setBroken] = useState(false);
  const [locating, setLocating] = useState(false);
  const userPos = useRef<{ lat: number; lon: number } | null>(null);
  const { base, sections, shown } = world;

  const switchView = useCallback((mode: "top" | "tilt" | "side") => {
    setViewMode(mode);
    city.current?.setView(mode);
  }, []);

  /** Ask for GPS, update the map base if he hasn't set one manually, and fly there. */
  const locateMe = useCallback(async (quiet = false) => {
    setLocating(true);
    const pos = await requestLocation();
    setLocating(false);
    // He only hears about it if he asked. "Set your address" is already on screen either way.
    if (!pos) return quiet ? undefined : say("I can't see where you are. Set your address at the top instead.");
    userPos.current = pos;
    city.current?.setUserDot(pos);
    city.current?.go(pos, 15.5);
    // If base is still the campus default (he never set an address), adopt real location.
    if (!day.world.base) {
      void save({ ...day.world, base: { label: "My location", lat: pos.lat, lon: pos.lon } });
    }
  }, [day.world, save, say]);

  // Auto-locate once when World first becomes active.
  const autoLocated = useRef(false);
  useEffect(() => {
    if (!active || autoLocated.current) return;
    autoLocated.current = true;
    // Asked out of the blue, a location prompt gets a no. After that it stays quiet until he taps the button.
    if (!day.world.base) void locateMe(true);
  }, [active, locateMe]);

  // Live position updates while World is visible.
  useEffect(() => {
    if (!active) return;
    return watchLocation((pos) => {
      userPos.current = pos;
      city.current?.setUserDot(pos);
    });
  }, [active]);

  const [hovered, setHovered] = useState<Place | null>(null);
  // The card stays long enough to reach it with the pointer.
  const leaving = useRef(0);
  const hover = useCallback((place: Place | null) => {
    clearTimeout(leaving.current);
    if (place) setHovered((old) => (old?.id === place.id ? old : place));
    else leaving.current = window.setTimeout(() => setHovered(null), 700);
  }, []);
  const hold = useCallback((over: boolean) => {
    clearTimeout(leaving.current);
    if (!over) leaving.current = window.setTimeout(() => setHovered(null), 400);
  }, []);
  const begin = useCallback((m: Mission) => { setHovered(null); setCurrent(m.id); setOpen({ mission: m.id }); }, []);

  const visible = useMemo(() => sections.filter((s) => !s.hidden), [sections]);
  const section = visible.find((s) => s.id === pick);
  const sectionOf = useCallback((id: string): Section => sections.find((s) => s.id === id) ?? sections[0]!, [sections]);
  const missions = useMemo(() => shown.filter((x) => (section ? x.m.section === section.id : visible.some((s) => s.id === x.m.section))), [shown, section, visible]);
  const events = !section || section.id === "story" ? world.events.slice(0, 6) : [];

  const dots = useMemo(() => {
    const show = section ? [section] : visible;
    // In a packed city, one dot per kind for each half block is enough. Everything is still in the counts.
    const packed = world.places.length > 1500;
    const cells = new Set<string>();
    return world.places.flatMap((p) => {
      const s = show.find((x) => x.shows.includes(p.type));
      if (!s) return [];
      const cell = `${s.id} ${Math.round(p.lat / 0.0011)} ${Math.round(p.lon / 0.0014)}`;
      if (packed && cells.has(cell)) return [];
      cells.add(cell);
      return [{ ...p, color: s.color }];
    });
  }, [world.places, section, visible]);
  const counts = useMemo(() => {
    const n: Record<string, number> = { all: 0 };
    for (const p of world.places) {
      let any = false;
      for (const s of visible) if (s.shows.includes(p.type)) { n[s.id] = (n[s.id] ?? 0) + 1; any = true; }
      if (any) n.all!++;
    }
    return n;
  }, [world.places, visible]);

  // The map lives outside React: it is made once and then told about changes.
  const lit = day.world.visits;
  const latest = useRef({ lit, look: world.look });
  latest.current = { lit, look: world.look };
  useEffect(() => {
    try {
      const c = new City(box.current!, base, latest.current.lit, {
        pin: (id) => setOpen({ mission: id }),
        place: (place) => (setHovered(null), setOpen({ place })),
        hover: (place) => canHover.matches && hover(place),
        moved: (at) => void latest.current.look(at),
        failed: () => setBroken(true),
      });
      city.current = c;
      return () => (c.destroy(), void (city.current = null));
    } catch {
      setBroken(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else city.current?.setBase(base);
  }, [base]);
  useEffect(() => city.current?.setActive(active), [active]);
  useEffect(() => city.current?.setLit(lit), [lit]);
  useEffect(() => city.current?.setPlaces(dots), [dots]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!active) return;
    city.current?.setPins(missions.map(({ m, stage }) => {
      const s = sectionOf(m.section);
      const isNew = m.created === day.date && !m.starter && !seen.current.has(m.id);
      return { id: m.id, lat: m.place!.lat, lon: m.place!.lon, color: s.color, faint: stage === "fading", isNew, focused: m.id === current, icon: iconSvg(s.icon), label: `${m.title}, ${s.name}${stage === "fading" ? ", fading" : ""}` };
    }));
    for (const { m } of missions) seen.current.add(m.id);
  }, [missions, current, sectionOf, day.date, active, base]);

  // Coming from Talk with a new mission: fly to where it grew.
  useEffect(() => {
    const target = active && focus && shown.find((x) => x.m.id === focus)?.m;
    if (!target) {
      if (!active || !focus) return;
      // Still looking for its place. If it doesn't find one, show the mission itself.
      const timer = setTimeout(() => (setOpen({ mission: focus }), onFocused()), 7000);
      return () => clearTimeout(timer);
    }
    setPick("all");
    setCurrent(target.id);
    setTimeout(() => city.current?.go(target.place!, 15.9), 350);
    cards.current?.querySelector(`[data-id="${CSS.escape(target.id)}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
    onFocused();
  }, [active, focus, shown, onFocused]);

  // Swiping the cards moves the map.
  useEffect(() => {
    const list = cards.current;
    if (!list) return;
    let timer = 0;
    const settle = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const middle = list.getBoundingClientRect().left + list.clientWidth / 2;
        const card = [...list.children].find((c) => { const r = c.getBoundingClientRect(); return r.left <= middle && r.right >= middle; }) as HTMLElement | undefined;
        const m = missions.find((x) => x.m.id === card?.dataset.id)?.m;
        if (m && m.id !== current) {
          setCurrent(m.id);
          city.current?.go(m.place!);
        }
      }, 140);
    };
    list.addEventListener("scroll", settle, { passive: true });
    return () => (clearTimeout(timer), list.removeEventListener("scroll", settle));
  }, [missions, current]);

  const sectionFor = (p: Place): Section => (section?.shows.includes(p.type) ? section : visible.find((s) => s.shows.includes(p.type)) ?? sections[0]!);
  /** Somewhere he'd never pick, close enough to go. Novelty with the choosing already done. */
  const held = useRef(false);
  useEffect(() => {
    if (!held.current || world.state === "loading") return;
    held.current = false;
    roll();
  }, [world.state, world.places]);
  const roll = () => {
    const from = userPos.current ?? base;
    const lit = new Set(day.world.visits.map((v) => v.name));
    const reach = [1200, 2500, 6000][day.world.stretch]!;
    const near = world.places.filter((p) => !lit.has(p.name) && !["fuel", "bank", "dealer", "garage", "nightlife"].includes(p.type) && metres(p, from) < reach);
    // Kinds first, then one of that kind, or every roll would be a restaurant.
    const types = [...new Set(near.map((p) => p.type))];
    const type = types[Math.floor(Math.random() * types.length)];
    const choice = near.filter((p) => p.type === type);
    // Somewhere it hasn't offered yet, for as long as there is one.
    const offered = new Set(day.ledger.quests.map((q) => q.place));
    const unseen = choice.filter((p) => !offered.has(placeKey(p)));
    const pool = unseen.length ? unseen : choice;
    const place = pool[Math.floor(Math.random() * pool.length)];
    if (!place) {
      // Pressed before the area was read: the roll waits, so he doesn't have to press again.
      if (world.state === "loading") { held.current = true; return say("Reading your area. I'll pick as soon as I know it."); }
      return say("I don't know enough places around here yet.");
    }
    city.current?.go(place, 16);
    setOpen({ place });
  };
  const openMission = open && typeof open === "object" && "mission" in open ? day.missions.find((m) => m.id === open.mission) : undefined;
  const close = () => setOpen(null);

  return (
    <div className="world">
      <h1 className="sr-only">World</h1>
      <div ref={box} className="city" />
      {broken && <p className="notice map-off" role="alert">The 3D map didn't load. Your missions still work in the cards below.</p>}
      <div className="world-top">
        <AddressBar base={base.label} isDefault={!day.world.base} />
        <div className="world-tools">
          <button className="glass wheel-button" style={{ "--c": section?.color ?? "#5ff0d0" } as React.CSSProperties} onClick={() => setOpen("wheel")} aria-haspopup="dialog">
            <Icon name={section && isIcon(section.icon) ? section.icon : "wheel"} /> {section?.name ?? "All"}
          </button>
          <span className={day.world.visits.length ? "glass lit" : "lit"}>{day.world.visits.length > 0 && `${new Set(day.world.visits.map((v) => v.name)).size} lit`}</span>
          <button className="glass round view-button" data-tip="below" onClick={() => switchView(views[(views.indexOf(viewMode) + 1) % views.length]!)} aria-label={`Map view: ${viewNames[viewMode]}. Tap to change`}>{viewNames[viewMode]}</button>
          <button className="glass round" data-tip="below" onClick={roll} aria-label="Roll: pick a place for me"><Icon name="dice" /></button>
          <button className="glass round" data-tip="below" onClick={() => setOpen("drawer")} aria-label={`Drawer, ${world.drawer.length} missions`}><Icon name="drawer" /></button>
          <button className="glass round" onClick={() => {
            if (userPos.current) { city.current?.go(userPos.current, 15.5); }
            else { void locateMe(); }
          }} data-tip="below" aria-label={locating ? "Finding you…" : "Back to me"} disabled={locating}><Icon name="home" /></button>
        </div>
      </div>
      <ol className="cards" ref={cards} aria-label="Missions on your map">
        {missions.map(({ m, stage }) => {
          const s = sectionOf(m.section);
          return (
            <li key={m.id} data-id={m.id} className={stage === "fading" ? "faint" : ""} style={{ "--c": s.color } as React.CSSProperties}>
              <button onClick={() => (actions.touch(m), setOpen({ mission: m.id }))}>
                <span className="tag">{m.startsAt ? eventTime(m.startsAt) : s.name}{m.plannedFor === day.date ? ", today" : ""}{m.pinned ? ", pinned" : ""}</span>
                <strong>{m.title}</strong>
                <span className="muted">{m.quote ? `“${m.quote}”` : m.place!.name}</span>
                <span className="far">{distanceLabel(metres(m.place!, base))}</span>
              </button>
            </li>
          );
        })}
        {events.map((e) => (
          <li key={e.url} className="event" style={{ "--c": "#ffb347" } as React.CSSProperties}>
            <button onClick={() => setOpen({ event: e })}>
              <span className="tag">{eventTime(e.startsAt)}</span>
              <strong>{e.title}</strong>
              <span className="muted">Campus event at {e.venue}</span>
            </button>
          </li>
        ))}
        {!missions.length && !events.length && (
          <li className="empty"><div>
            {world.state === "loading" ? "Reading your area…" : world.state === "failed" ? "I couldn't load places here. Check your connection."
              : dots.length ? `No missions in ${section?.name ?? "your map"} yet. Tap any glowing dot, or talk to me.`
              : "I don't know many places around this address. Try a larger street nearby."}
          </div></li>
        )}
      </ol>

      {openMission && <MissionSheet mission={openMission} section={sectionOf(openMission.section)} world={world} actions={actions} onClose={close} />}
      {open && typeof open === "object" && "place" in open && <PlaceSheet place={open.place} section={sectionFor(open.place)} world={world} onStarted={begin} onClose={close} />}
      {open && typeof open === "object" && "event" in open && <EventSheet event={open.event} world={world} onClose={close} />}
      {open === "wheel" && <SectionWheel sections={sections} current={section?.id ?? "all"} counts={counts} onPick={(id) => (setPick(id), close())} onEdit={() => setOpen("edit")} onClose={close} />}
      {open === "edit" && <SectionEditor sections={sections} onClose={close} />}
      {open === "drawer" && <DrawerSheet missions={world.drawer} waiting={world.waiting} sections={sections} actions={actions} onOpen={(m) => setOpen({ mission: m.id })} onClose={close} />}

      {hovered && !open && active && (
        <PlaceHoverCard
          key={hovered.id} place={hovered} section={sectionFor(hovered)} from={userPos.current ?? base} hold={hold}
          onStart={begin} onOpen={() => { setHovered(null); setOpen({ place: hovered }); }}
        />
      )}
    </div>
  );
}

/** What a dot is, and the one thing to do there, before he taps it. */
function PlaceHoverCard({ place, section, from, hold, onStart, onOpen }: {
  place: Place; section: Section; from: { lat: number; lon: number };
  hold: (over: boolean) => void; onStart: (m: Mission) => void; onOpen: () => void;
}) {
  const { day, save } = useDay();
  const { quest: q, lines, kind } = useQuest(place, from, false);
  return (
    <div className="place-hover-card glass" style={{ "--c": section.color } as React.CSSProperties} onPointerEnter={() => hold(true)} onPointerLeave={() => hold(false)}>
      <p className="tag">{kind.label}</p>
      <strong className="phc-name">{place.name}</strong>
      <p className="phc-title">{q.title}</p>
      <p className="phc-activity">{q.activity}</p>
      <p className="phc-why">{q.why}</p>
      <ul className="chips-line">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
      <div className="actions">
        <button className="primary" onClick={(e) => { burst(e.currentTarget); const m = questMission(place, section, q, day.date); void save(m); onStart(m); }}>Start quest</button>
        <button className="quiet" onClick={onOpen}>More</button>
      </div>
    </div>
  );
}

function AddressBar({ base, isDefault }: { base: string; isDefault: boolean }) {
  const { day, save } = useDay();
  const { say } = useShell();
  const [editing, setEditing] = useState(false);
  const [found, setFound] = useState<Spot[] | null>(null);
  const [status, setStatus] = useState("");

  const choose = (spot: Spot) => {
    const before = day.world;
    void save({ ...day.world, base: { label: spot.label.slice(0, 200), lat: spot.lat, lon: spot.lon } });
    // Missions follow him: anything now far away, and every starter, finds a new place here.
    const moving = day.missions.filter((m) => m.state === "open" && m.wants && m.place && !m.pinned && !m.plannedFor && (m.starter || metres(m.place, spot) > 30_000));
    for (const m of moving) void save({ ...m, place: undefined });
    say("This is your map now.", () => { void save(before); for (const m of moving) void save(m); });
    setEditing(false);
    setFound(null);
  };
  const search = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("address")).trim();
    if (!query) return;
    setStatus("Looking…");
    try {
      const spots = await findAddress(query);
      setFound(spots);
      setStatus(spots.length ? "" : "I can't find that address.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "That didn't work.");
    }
  };
  const locate = () => {
    setStatus("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => (setStatus(""), choose({ label: "Where you are", lat: p.coords.latitude, lon: p.coords.longitude })),
      () => setStatus("I couldn't get your location. Type an address instead."),
      { timeout: 10_000 },
    );
  };

  if (!editing) {
    return (
      <button className="glass address" onClick={() => setEditing(true)}>
        <Icon name="search" size={18} />
        <span>{base.split(",").slice(0, 2).join(",")}</span>
        {isDefault && <em>Set your address</em>}
      </button>
    );
  }
  return (
    <form className="glass address-form" onSubmit={search}>
      <label className="sr-only" htmlFor="address">Address or place</label>
      <input id="address" name="address" autoFocus autoComplete="street-address" placeholder="Address or place" />
      <div className="actions">
        <button className="primary">Find</button>
        <button type="button" className="quiet" onClick={locate}>Use my location</button>
        <button type="button" className="quiet" onClick={() => (setEditing(false), setFound(null), setStatus(""))}>Cancel</button>
      </div>
      <p role="status" className="muted">{status || "Your address is sent to OpenStreetMap to find it, and kept in your own data."}</p>
      {found && <ul className="rows">{found.map((s) => <li key={`${s.lat}${s.lon}`}><button type="button" className="row-main" onClick={() => choose(s)}>{s.label}</button></li>)}</ul>}
    </form>
  );
}
