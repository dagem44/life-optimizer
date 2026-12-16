// Time you can see. A disc that empties, instead of numbers to forget to look at.
import { useEffect, useRef, useState } from "react";
import { feels } from "../../../shared/lights.ts";
import { formatStamp } from "../lib/dates.ts";
import { burst } from "../lib/anim.ts";
import { Sheet } from "./Sheet.tsx";

interface Props { title: string; first: string; minutes?: number; onDone: () => void; onClose: () => void }

export function Focus({ title, first, minutes = 2, onDone, onClose }: Props) {
  const [length, setLength] = useState(minutes);
  const [ends, setEnds] = useState(() => Date.now() + minutes * 60_000);
  const [left, setLeft] = useState(minutes * 60_000);
  const button = useRef<HTMLButtonElement>(null);
  const over = left <= 0;

  // Counted from the clock, so it stays right after the phone has been locked.
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, ends - Date.now()));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [ends]);
  useEffect(() => { if (over) { navigator.vibrate?.([60, 80, 60]); button.current?.focus(); } }, [over]);

  const set = (m: number) => { setLength(m); setEnds(Date.now() + m * 60_000); setLeft(m * 60_000); };
  const share = Math.max(0, Math.min(1, left / (length * 60_000)));
  const whole = Math.ceil(left / 60_000);
  return (
    <Sheet label={`Focus: ${title}`} className="focus" onClose={onClose}>
      <p className="tag">{over ? "Time" : "Just this"}</p>
      <h2 className="big">{over ? "You started. That was the hard part." : first}</h2>
      <div className="disc" role="timer" aria-label={over ? "Time is up" : `${whole} minutes left`}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48" className="disc-back" />
          <circle cx="50" cy="50" r="24" className="disc-left" pathLength={1} strokeDasharray={`${share} 1`} transform="rotate(-90 50 50) scale(1 -1) translate(0 -100)" />
        </svg>
        <p><strong>{over ? "Done" : left < 60_000 ? `${Math.ceil(left / 1000)} sec` : `${whole} min`}</strong><span>{over ? "or keep going" : `until ${formatStamp(new Date(ends).toISOString())}`}</span></p>
      </div>
      <p className="muted center">{over ? `Keep going only if you want to. Either way “${title}” counts.` : `${length} minutes is about ${feels(length)}. For: ${title}`}</p>
      <div className="actions center">
        <button ref={button} className="primary" onClick={(e) => { burst(e.currentTarget); onDone(); }}>I did it</button>
        {[2, 10, 25].filter((m) => over || m !== length).map((m) => <button key={m} className="quiet" onClick={() => set(m)}>{over ? "+" : ""}{m} min</button>)}
      </div>
      <button className="link center" onClick={onClose}>Stop, no harm done</button>
    </Sheet>
  );
}
