import { useEffect, useMemo, useState } from "react";
import { practical, writeQuest } from "../../../shared/missions.ts";
import { distanceLabel, metres, type Place } from "../../../shared/places.ts";
import type { Mission, Section } from "../../../shared/schema.ts";
import { allSections, learnFromNo, PIN_LIMIT, slug, stage } from "../../../shared/world.ts";
import type { NearbyEvent } from "../ai/bridge.ts";
import { Focus } from "../components/Focus.tsx";
import { Icon } from "../components/Icon.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { useDay } from "../data/DayContext.tsx";
import { burst } from "../lib/anim.ts";
import { useShell } from "../shell.tsx";
import { placeOf, questMission, useQuest } from "./useQuest.ts";
import { directions, placeFacts, type PlaceFacts } from "./geo.ts";
import type { MissionActions, WorldView } from "./useWorld.ts";

const tint = (color: string) => ({ "--c": color }) as React.CSSProperties;
export const eventTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Where it is and how to get there. */
function Facts({ place, base, facts }: { place: { name: string; lat: number; lon: number; address?: string }; base: { lat: number; lon: number }; facts: PlaceFacts | null }) {
  return (
    <div className="facts">
      <p><strong>{place.name}</strong></p>
      <p className="muted">
        {[distanceLabel(metres(place, base)), place.address ?? facts?.address].filter(Boolean).join(", ")}
      </p>
      <p className="muted">{facts === null ? "Checking hours…" : facts.hours ? `Hours: ${facts.hours}` : "I couldn't confirm the hours. Check before you go."}</p>
      <div className="actions">
        {directions(place).map((d) => <a key={d.name} className="quiet" href={d.url} target="_blank" rel="noreferrer">{d.name}</a>)}
        {facts?.website && <a className="quiet" href={facts.website} target="_blank" rel="noreferrer">Website</a>}
      </div>
    </div>
  );
}

/** What to do there, and the part small enough to do right now. */
export function QuestBody({ activity, first, lines }: { activity?: string; first?: string; lines?: string[] }) {
  return (
    <>
      {lines && lines.length > 0 && <ul className="chips-line">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
      {activity && <div className="do-this"><h3>What you do</h3><p>{activity}</p></div>}
      {first && <p className="first-step"><span>First</span>{first}</p>}
    </>
  );
}

/** Reads hours and kind for a mission that already has a place. */
function usePlaceFacts(osm: string | undefined) {
  const [facts, setFacts] = useState<PlaceFacts | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    setFacts(null);
    placeFacts(osm, stop.signal).then((f) => !stop.signal.aborted && setFacts(f), () => !stop.signal.aborted && setFacts({}));
    return () => stop.abort();
  }, [osm]);
  return facts;
}

export function MissionSheet({ mission: m, section, world, actions, onClose }: {
  mission: Mission; section: Section; world: WorldView; actions: MissionActions; onClose: () => void;
}) {
  const { day, save } = useDay();
  const { say } = useShell();
  const [went, setWent] = useState(false);
  const [focus, setFocus] = useState(false);
  const [note, setNote] = useState("");
  const [no, setNo] = useState(false);
  const [why, setWhy] = useState("");
  // Saying no is the cheapest, clearest thing he ever tells the app. It used to be thrown
  // away: the mission went, nothing was learned, and the same sort came back next week.
  const drop = (reason: string) => {
    const { items, said } = learnFromNo(m, reason, allSections(day.sections), day.memory);
    for (const item of items) void save(item);
    say(said);
    onClose();
  };
  const at = stage(m, day.date);
  const pins = day.missions.filter((x) => x.pinned && x.state === "open").length;
  const then = (action: () => void) => () => (action(), onClose());
  const facts = usePlaceFacts(m.place?.osm);
  const place = placeOf(m);
  const moment = useMemo(() => ({ now: new Date(), from: world.base }), [world.base]);
  // Missions from before places had their own quests get one now.
  const q = useMemo(() => {
    if (m.activity || !place) return { activity: m.activity, firstStep: m.firstStep, minutes: m.minutes ?? 30, cost: m.cost ?? "" };
    return writeQuest(place, day, moment, facts ?? {});
  }, [m, facts]);
  const first = q.firstStep;
  if (focus && first) return <Focus title={m.title} first={first} onClose={() => setFocus(false)} onDone={() => (setFocus(false), actions.plan(m, day.date))} />;
  return (
    <Sheet label={m.title} style={tint(section.color)} className="mission" onClose={onClose}>
      <p className="tag">{section.name}{m.plannedFor === day.date ? ", today" : ""}{at === "fading" ? ", fading" : ""}</p>
      <h2 className="big">{m.title}</h2>
      {m.quote && (
        <figure className="roots">
          <figcaption>Grew from your words</figcaption>
          <blockquote>“{m.quote}”</blockquote>
        </figure>
      )}
      <p>{m.reason}</p>
      {m.startsAt && <p className="when">{eventTime(m.startsAt)}</p>}
      {!went && m.state !== "drawer" && <QuestBody activity={q.activity} first={first} lines={place ? practical(place, q, moment, facts ?? {}) : undefined} />}
      {went ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); burst(e.currentTarget); then(() => actions.went(m, note))(); }}>
          <label>One line to remember it by (optional)<input value={note} maxLength={500} autoFocus onChange={(e) => setNote(e.target.value)} /></label>
          <button className="primary">Light it up</button>
        </form>
      ) : at === "drawer" || m.state === "drawer" ? (
        <button className="primary" onClick={then(() => actions.bringBack(m))}>Bring back to my map</button>
      ) : (
        <div className="actions">
          {first && <button className="primary" onClick={() => setFocus(true)}>Start, 2 minutes</button>}
          <button className={first ? "quiet" : "primary"} onClick={() => setWent(true)}>I went</button>
          {m.plannedFor !== day.date && <button className="quiet" onClick={then(() => actions.plan(m, day.date))}>Do it today</button>}
          {m.plannedFor !== world.tomorrow && <button className="quiet" onClick={then(() => actions.plan(m, world.tomorrow))}>Tomorrow</button>}
        </div>
      )}
      {m.place ? <Facts place={m.place} base={world.base} facts={facts} /> : <p className="muted">{m.look ? `I couldn't find one near you by searching for “${m.look}”. Know one? Search its address on the map.` : "I haven't found the right place near you yet. I'll keep looking as your map changes."}</p>}
      {m.url && <p><a href={m.url} target="_blank" rel="noreferrer">Event page</a></p>}
      {!went && at !== "drawer" && m.state !== "drawer" && (
        <div className="actions small">
          <button className="link" onClick={() => actions.pin(m)} disabled={!m.pinned && pins >= PIN_LIMIT}>{m.pinned ? "Unpin" : pins >= PIN_LIMIT ? "3 pinned already" : "Keep on map"}</button>
          <button className="link" onClick={then(() => actions.notNow(m))}>Not now</button>
          <button className="link" onClick={() => setNo(true)}>Not me</button>
        </div>
      )}
      {no && (
        <div className="not-me">
          <p>What’s off about it?</p>
          <div className="actions">
            <button className="quiet" onClick={() => drop("not my kind of place")}>Not my kind of place</button>
            <button className="quiet" onClick={() => drop("not what I’m about")}>Not what I’m about</button>
            <button className="quiet" onClick={() => drop("too far")}>Too far</button>
          </div>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); drop(why); }}>
            <label>Or put it your way<input value={why} maxLength={140} onChange={(e) => setWhy(e.target.value)} placeholder="I don’t drink" /></label>
            <div className="actions">
              <button className="primary">Drop it, and remember why</button>
              <button type="button" className="link" onClick={() => drop("")}>Just drop it</button>
            </div>
          </form>
        </div>
      )}
    </Sheet>
  );
}

export function PlaceSheet({ place, section, world, onStarted, onClose }: { place: Place; section: Section; world: WorldView; onStarted: (m: Mission) => void; onClose: () => void }) {
  const { day, save } = useDay();
  const { say, openTalk } = useShell();
  const { quest: q, facts, writing, another, lines, kind } = useQuest(place, world.base, true);
  const been = day.world.visits.filter((v) => v.name === place.name).length;
  const start = (title = q.title) => {
    const mission = { ...questMission(place, section, q, day.date), title: title.slice(0, 120) };
    void save(mission);
    onStarted(mission);
  };
  return (
    <Sheet label={place.name} style={tint(section.color)} className="mission" onClose={onClose}>
      <p className="tag">{kind.label}{been ? `, been here ${been === 1 ? "once" : `${been} times`}` : ""}</p>
      <p className="muted at">{place.name}</p>
      <div className="quest" aria-live="polite" aria-busy={writing} key={q.title}>
        <h2 className="big">{q.title}</h2>
        <p>{q.why}</p>
        <QuestBody activity={q.activity} first={q.firstStep} lines={lines} />
      </div>
      <div className="actions">
        <button className="primary" onClick={(e) => { burst(e.currentTarget); start(); }}>Start quest</button>
        <button className="quiet" onClick={another} disabled={writing}>{writing ? "Writing yours…" : "Another idea"}</button>
      </div>
      <Facts place={place} base={world.base} facts={facts} />
      <details>
        <summary>Do it your way</summary>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const title = String(new FormData(e.currentTarget).get("title")).trim(); start(title || `Visit ${place.name}`); say("On your map."); }}>
          <label>Your own mission here<input name="title" maxLength={120} placeholder={`Visit ${place.name}`} /></label>
          <button className="quiet">Put on my map</button>
        </form>
      </details>
      <button className="link" onClick={() => (onClose(), openTalk({ draft: `What should I know about ${place.name}?` }))}>Ask about it</button>
    </Sheet>
  );
}

export function EventSheet({ event, world, onClose }: { event: NearbyEvent; world: WorldView; onClose: () => void }) {
  const { day, save } = useDay();
  const { say } = useShell();
  const add = () => {
    const mission: Mission = {
      kind: "mission", id: `event-${slug(event.title).slice(0, 44)}-${event.startsAt.slice(0, 10)}`, title: event.title.slice(0, 120), reason: event.about || "A campus event near you.",
      section: "story", state: "open", pinned: false, created: day.date, touched: day.date, startsAt: event.startsAt, endsAt: event.endsAt, url: event.url,
      place: { name: event.venue.slice(0, 200), lat: event.lat, lon: event.lon, address: event.address.slice(0, 300) },
    };
    void save(mission);
    say("On your map until it's over.", () => void save({ ...mission, state: "never" }));
    onClose();
  };
  return (
    <Sheet label={event.title} style={tint("#ffb347")} className="mission" onClose={onClose}>
      <p className="tag">Campus event</p>
      <h2 className="big">{event.title}</h2>
      <p className="when">{eventTime(event.startsAt)}</p>
      <p>{event.about}</p>
      <Facts place={{ name: event.venue, lat: event.lat, lon: event.lon, address: event.address }} base={world.base} facts={{}} />
      <div className="actions">
        <button className="primary" onClick={add}>Put on my map</button>
        <a className="quiet" href={event.url} target="_blank" rel="noreferrer">Event page</a>
      </div>
      <p className="muted">Some events are only for certain students or staff, so check the event page.</p>
    </Sheet>
  );
}

export function DrawerSheet({ missions, waiting, sections, onOpen, actions, onClose }: {
  missions: Mission[]; waiting: Mission[]; sections: Section[]; onOpen: (m: Mission) => void; actions: MissionActions; onClose: () => void;
}) {
  const { day } = useDay();
  const color = (m: Mission) => sections.find((s) => s.id === m.section)?.color ?? "#5ff0d0";
  const went = day.missions.filter((m) => m.state === "done").sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  return (
    <Sheet title="The drawer" onClose={onClose}>
      <p className="muted">Missions land here after 60 quiet days, when the map is full, or when you say not now. Nothing is lost.</p>
      {missions.length === 0 && <p>It's empty.</p>}
      <ul className="rows">
        {missions.map((m) => (
          <li key={m.id} style={tint(color(m))}>
            <button className="row-main" onClick={() => onOpen(m)}><strong>{m.title}</strong><span className="muted">{m.place?.name}</span></button>
            <button className="quiet" onClick={() => actions.bringBack(m)}>Bring back<span className="sr-only"> {m.title}</span></button>
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <>
          <h3>Still looking for a place</h3>
          <ul className="rows">{waiting.map((m) => <li key={m.id} style={tint(color(m))}><button className="row-main" onClick={() => onOpen(m)}><strong>{m.title}</strong></button></li>)}</ul>
        </>
      )}
      {went.length > 0 && (
        <>
          <h3>Places you've been</h3>
          <ul className="rows">
            {went.map((m) => <li key={m.id} style={tint(color(m))}><div className="row-main"><strong>{m.place?.name ?? m.title}</strong><span className="muted">{m.note ?? m.title}</span></div><Icon name="check" /></li>)}
          </ul>
        </>
      )}
    </Sheet>
  );
}
