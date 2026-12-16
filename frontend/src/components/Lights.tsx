import { lights, type Light } from "../../../shared/lights.ts";
import type { Health } from "../../../shared/schema.ts";
import { useDay } from "../data/DayContext.tsx";
import { useShell } from "../shell.tsx";
import { Sheet } from "./Sheet.tsx";

const tint = (l: Light) => ({ "--c": l.color, "--fill": l.level ?? 0 }) as React.CSSProperties;

/** Four small vessels. How full and how bright is the whole message. */
export function LightRow({ onOpen }: { onOpen: () => void }) {
  const { day } = useDay();
  const all = lights(day);
  return (
    <button className="lights glass" onClick={onOpen} aria-haspopup="dialog" aria-label={`Your lights. ${all.map((l) => `${l.name}: ${l.word}`).join(". ")}`}>
      {all.map((l) => <span key={l.id} className={l.level === null ? "vial unknown" : "vial"} style={tint(l)}><i aria-hidden="true" /><em>{l.name}</em></span>)}
    </button>
  );
}

export function Battery() {
  const { day, save } = useDay();
  const { say } = useShell();
  const today: Health = day.health.find((h) => h.date === day.date) ?? { kind: "health", date: day.date };
  return (
    <div className="battery" role="group" aria-label="How's your battery?">
      {(["Low", "Okay", "Full"] as const).map((name, i) => (
        <button key={name} aria-pressed={today.energy === i + 1} onClick={() => {
          void save({ ...today, energy: (i + 1) as 1 | 2 | 3 });
          say(["Got it. I'll ask for less today.", "Okay. Steady pace.", "Good. Let's use it."][i]!);
        }}><span aria-hidden="true">{Array.from({ length: 3 }, (_, n) => <i key={n} className={n <= i ? "on" : ""} />)}</span>{name}</button>
      ))}
    </div>
  );
}

export function LightsSheet({ go, onClose }: { go: (page: string) => void; onClose: () => void }) {
  const { day } = useDay();
  const { openTalk } = useShell();
  const act = (l: Light) => {
    onClose();
    if (l.go === "talk") openTalk({ draft: "Today I spent time with " });
    else if (l.go !== "quest" && l.go !== "battery") go(l.go);
  };
  return (
    <Sheet title="Your lights" onClose={onClose}>
      <p className="muted">They show you what your days are made of. None of them can break, and none of them are a grade.</p>
      <ul className="light-list">
        {lights(day).map((l) => (
          <li key={l.id} style={tint(l)}>
            <span className={l.level === null ? "vial big unknown" : "vial big"} aria-hidden="true"><i /></span>
            <div>
              <h3>{l.name} <span>{l.word}</span></h3>
              <p>{l.meaning}</p>
              <ul>{l.parts.map((p) => <li key={p}>{p}</li>)}</ul>
              {l.id === "tide" ? <Battery /> : <button className="quiet" onClick={() => act(l)}>{l.next}</button>}
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
