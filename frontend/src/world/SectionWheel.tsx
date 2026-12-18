import { useState } from "react";
import { placeNames } from "../../../shared/places.ts";
import { placeTypes, type PlaceType } from "../../../shared/lists.ts";
import type { Section } from "../../../shared/schema.ts";
import { slug } from "../../../shared/world.ts";
import { Icon, isIcon } from "../components/Icon.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { useDay } from "../data/DayContext.tsx";
import { Push } from "../pages/Settings.tsx";

/** Pick what the map shows, the way a game lets you pick from a wheel. */
export function SectionWheel({ sections, current, counts, onPick, onEdit, onClose }: {
  sections: Section[]; current: string; counts: Record<string, number>;
  onPick: (id: string) => void; onEdit: () => void; onClose: () => void;
}) {
  const shown = [{ id: "all", name: "All", icon: "all", color: "#5ff0d0" }, ...sections.filter((s) => !s.hidden)];
  const [over, setOver] = useState(current);
  const active = shown.find((s) => s.id === over) ?? shown[0]!;
  return (
    <Sheet label="Choose what the map shows" className="wheel-sheet" onClose={onClose}>
      <div className="wheel" style={{ "--n": shown.length, "--c": active.color } as React.CSSProperties}>
        {shown.map((s, i) => (
          <button
            key={s.id} className="spoke" style={{ "--i": i, "--c": s.color } as React.CSSProperties}
            aria-pressed={s.id === current} aria-label={`${s.name}, ${counts[s.id] ?? 0} places`}
            onPointerEnter={() => setOver(s.id)} onFocus={() => setOver(s.id)} onClick={() => onPick(s.id)}
          >
            <Icon name={isIcon(s.icon) ? s.icon : "all"} size={26} />
          </button>
        ))}
        <div className="hub" aria-hidden="true">
          <strong>{active.name}</strong>
          <span>{(counts[active.id] ?? 0).toLocaleString("en-US")} places</span>
        </div>
      </div>
      <Push />
      <button className="quiet" onClick={onEdit}>Add or remove sections</button>
    </Sheet>
  );
}

const palette = ["#ff9ecb", "#b4f06a", "#7fb2ff", "#ffc857", "#6ff2e1", "#ff8f5a"];

export function SectionEditor({ sections, onClose }: { sections: Section[]; onClose: () => void }) {
  const { save, remove } = useDay();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [shows, setShows] = useState<PlaceType[]>([]);
  const [intent, setIntent] = useState("");
  const standard = new Set(["story", "money", "values", "people", "body", "mind", "come-up", "recharge", "explore"]);

  function add(event: React.FormEvent) {
    event.preventDefault();
    const id = slug(name) || `section-${sections.length}`;
    const taken = sections.some((s) => s.id === id);
    void save({
      kind: "section", id: taken ? `${id}-${sections.length}` : id, name: name.trim(), icon: "all",
      color: palette[sections.length % palette.length]!, shows, hidden: false, order: Math.max(...sections.map((s) => s.order)) + 1,
      prefer: [], avoid: [], intent: intent.trim().slice(0, 140),
    });
    setAdding(false);
    setName("");
    setShows([]);
    setIntent("");
  }

  return (
    <Sheet title="Map sections" onClose={onClose}>
      {adding ? (
        <form className="stack" onSubmit={add}>
          <label>Name<input value={name} maxLength={24} required autoFocus onChange={(e) => setName(e.target.value)} placeholder="Skating" /></label>
          <label>What{"'"}s it for?<input value={intent} maxLength={140} onChange={(e) => setIntent(e.target.value)} placeholder="Skating somewhere new, not the same three spots" /></label>
          <fieldset>
            <legend>What should it show?</legend>
            <div className="chips">
              {placeTypes.map((t) => (
                <label key={t} className="chip">
                  <input type="checkbox" checked={shows.includes(t)} onChange={() => setShows(shows.includes(t) ? shows.filter((x) => x !== t) : [...shows, t])} />
                  <span>{placeNames[t]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="actions">
            <button className="primary" disabled={!name.trim() || !shows.length}>Add section</button>
            <button type="button" className="quiet" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <ul className="section-list">
            {sections.map((s) => (
              <li key={s.id} className={s.hidden ? "off" : ""} style={{ "--c": s.color } as React.CSSProperties}>
                <span className="dot"><Icon name={isIcon(s.icon) ? s.icon : "all"} /></span>
                <div><strong>{s.name}</strong><span className="muted">{s.shows.map((t) => placeNames[t]).join(", ")}</span></div>
                {standard.has(s.id)
                  ? <button className="quiet" onClick={() => void save({ ...s, hidden: !s.hidden })}>{s.hidden ? "Bring back" : "Remove"}<span className="sr-only"> {s.name}</span></button>
                  : <button className="quiet" onClick={() => void remove(s)}>Delete<span className="sr-only"> {s.name}</span></button>}
              </li>
            ))}
          </ul>
          <button className="primary" onClick={() => setAdding(true)}><Icon name="plus" /> New section</button>
        </>
      )}
    </Sheet>
  );
}
