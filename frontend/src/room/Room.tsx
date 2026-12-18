import { useEffect, useRef, useState } from "react";
import { lamp as lampOf } from "../../../shared/lights.ts";
import { matters, progress } from "../../../shared/world.ts";
import { arrive } from "../lib/anim.ts";
import { Aurora } from "../components/Aurora.tsx";
import { Icon } from "../components/Icon.tsx";
import { LightRow, LightsSheet } from "../components/Lights.tsx";
import { ShinyText } from "../components/ShinyText.tsx";
import { useDay } from "../data/DayContext.tsx";
import { useShell } from "../shell.tsx";
import { NowCard } from "./NowCard.tsx";
import { makeRoom, type Spot } from "./scene.ts";

export function Room({ active, go }: { active: boolean; go: (page: string) => void }) {
  const { day } = useDay();
  const { capture } = useShell();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef<Partial<Record<Spot, HTMLButtonElement | null>>>({});
  const room = useRef<ReturnType<typeof makeRoom> | null>(null);
  const [flat, setFlat] = useState(false);
  const [lit, setLit] = useState(false);
  const { level, next } = progress(day.missions, day.plans);
  const lamp = lampOf(day).level ?? 0;

  // The one orchestrated moment in the app: walking into the room. Runs after the cards
  // have had a frame to render, so there is something to raise.
  useEffect(() => {
    const id = requestAnimationFrame(() => { if (stage.current) arrive(stage.current); });
    return () => cancelAnimationFrame(id);
  }, []);

  // How far down the canvas the page's own furniture reaches, measured rather than
  // guessed, so a label never ends up behind the lights or the level badge.
  const clearTop = useRef(96);
  useEffect(() => {
    const measure = () => {
      const top = canvas.current?.getBoundingClientRect().top ?? 0;
      const lights = document.querySelector(".lights")?.getBoundingClientRect();
      clearTop.current = lights ? lights.bottom - top + 10 : 96;
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    try {
      room.current = makeRoom(canvas.current!, (spot, x, y, show) => {
        const el = labels.current[spot];
        if (!el) return;
        // Out of frame or behind the camera and the label goes with it; everywhere these
        // lead to is also on the You page and the dock. Up under the lights is different:
        // at the angle the room opens at, one of them sits there, and hiding it by
        // default takes away a way in. Nudged down it still points at roughly the right
        // thing and can still be read.
        el.hidden = !show;
        if (!show) return;
        const w = el.offsetWidth, full = canvas.current?.clientWidth ?? 0;
        const floor = (canvas.current?.clientHeight ?? 0) - el.offsetHeight / 2 - 8;
        const at = Math.max(clearTop.current, Math.min(y, floor));
        el.style.transform = `translate(${Math.max(8, Math.min(x - w / 2, full - w - 8))}px, ${at - el.offsetHeight / 2}px)`;
      });
      return () => (room.current?.destroy(), void (room.current = null));
    } catch {
      setFlat(true);
    }
  }, []);
  useEffect(() => room.current?.setActive(active), [active]);
  useEffect(() => {
    room.current?.mood({ lamp, hour: new Date().getHours(), books: day.insights.filter(matters).length, trophies: new Set(day.world.visits.map((v) => v.name)).size });
  }, [lamp, day.insights, day.world.visits, active]);

  const spots: [Spot, string, () => void][] = [
    ["people", "People", () => go("you")], ["food", "Food", () => go("food")], ["bed", "Debrief", () => go("debrief")],
    ["weights", "Body", () => go("body")], ["shelf", "Reading", () => go("mentality")],
  ];

  return (
    <div className="room" ref={stage}>
      <h1 className="sr-only">Room</h1>
      <Aurora colors={["#1fb5a5", "#ff5d73", "#ffb347"]} opacity={0.14} speed={0.5} />
      <canvas ref={canvas} aria-hidden="true" />
      <div className={flat ? "spots flat" : "spots"}>
        {spots.map(([spot, name, act]) => (
          <button key={spot} ref={(el) => void (labels.current[spot] = el)} className="spot" onClick={act}>{name}</button>
        ))}
      </div>
      <div className="level glass" aria-label={`Level ${level}`}>
        <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
          <circle cx="24" cy="24" r="20" className="track-ring" />
          <circle cx="24" cy="24" r="20" className="fill-ring" pathLength={1} strokeDasharray={`${Math.max(0.001, next)} 1`} transform="rotate(-90 24 24)" />
          <text x="24" y="29" textAnchor="middle">{level}</text>
        </svg>
        <ShinyText speed={4}>{`Level ${level}`}</ShinyText>
      </div>
      <button className="glass round write" onClick={capture} aria-label="Write something down"><Icon name="pen" /></button>
      <LightRow onOpen={() => setLit(true)} />
      {/* One column, not two pinned cards: the letter sits above what he's doing next
          rather than on top of it. */}
      <div className="room-bottom">
        <WeekCard />
        <NowCard onWorld={() => go("world")} />
      </div>
      {lit && <LightsSheet go={go} onClose={() => setLit(false)} />}
    </div>
  );
}

/**
 * What it made of his week, waiting for him on Sunday evening. Shown once: it's a letter,
 * not a dashboard, and a letter that keeps reappearing stops being read.
 */
function WeekCard() {
  const { day, save } = useDay();
  const review = day.reviews.filter((r) => !r.read).at(-1);
  if (!review) return null;
  return (
    <aside className="week glass">
      {/* The letter scrolls; "Got it" does not, so it is never cut in half at the fold. */}
      <div className="week-body">
        <h2>Your week</h2>
        <p>{review.said}</p>
        {review.next.length > 0 && (
          <>
            <h3>This coming week</h3>
            <ul>{review.next.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        )}
      </div>
      <button className="quiet" onClick={() => void save({ ...review, read: true })}>Got it</button>
    </aside>
  );
}
