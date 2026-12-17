import { useState, type FormEvent } from "react";
import { becoming, type Way } from "../../../shared/becoming.ts";
import { addDays, daysBetween } from "../../../shared/logic.ts";
import { type Area, type Goal, type Profile } from "../../../shared/schema.ts";
import { Icon } from "../components/Icon.tsx";
import { areaNames, DemoTag, Dialog } from "../components/ui.tsx";
import { useDay } from "../data/DayContext.tsx";
import { fullDate } from "../lib/dates.ts";

function distance(from: string, to: string): string {
  const days = daysBetween(from, to);
  if (days < 0) return `${-days} ${days === -1 ? "day" : "days"} overdue`;
  if (days === 0) return "Due today";
  return days < 60 ? `${days} ${days === 1 ? "day" : "days"} away` : `${Math.round(days / 30.4)} months away`;
}

export function Goals() {
  const { day, save } = useDay();
  const profile = day.profile!;
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const next = day.goals.find((g) => !g.done);

  return (
    <>
      <header className="page-head"><h1>Goals</h1></header>
      <Identity profile={profile} />
      <Proof />

      <section>
        <div className="row between baseline">
          <h2>The stack</h2>
          <button className="quiet" onClick={() => setEditing("new")}>Add goal</button>
        </div>
        <p className="muted">Read it from the bottom up. Each goal stands on the one below it.</p>
        {day.goals.length === 0 ? (
          <p className="notice">Nothing in the stack yet. Add the first thing you want to be true two weeks from now.</p>
        ) : (
          <ol className="goal-stack" reversed>
            {day.goals.toReversed().map((g) => (
              <li key={g.id} className={`${g.done ? "done" : ""} ${g === next ? "next" : ""}`}>
                <label className="goal-check">
                  <input type="checkbox" checked={g.done} onChange={() => void save({ ...g, done: !g.done })} />
                  <span className="box"><Icon name="check" /></span>
                  <span className="sr-only">Mark "{g.title}" done</span>
                </label>
                <div>
                  <p className="goal-due">
                    {g === next && <span className="now-label">Next up</span>}
                    {fullDate(g.due)}{!g.done && `, ${distance(day.date, g.due)}`}
                  </p>
                  <strong>{g.title}</strong> <DemoTag show={g.demo} />
                  {g.detail && <p>{g.detail}</p>}
                  <small className="muted">{areaNames[g.area]}</small>
                </div>
                <button className="link" onClick={() => setEditing(g)} aria-label={`Edit ${g.title}`}>Edit</button>
              </li>
            ))}
          </ol>
        )}
        <p className="ground">Today</p>
      </section>

      {editing && <GoalForm goal={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function Identity({ profile }: { profile: Profile }) {
  const { day, save } = useDay();
  const [editing, setEditing] = useState(false);

  if (editing || !profile.identity) {
    const submit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void save({
        ...profile,
        identity: String(form.get("identity")).trim(),
        identityDate: String(form.get("date")),
        values: String(form.get("values")).split(",").map((v) => v.trim()).filter(Boolean).slice(0, 12),
        demoFields: profile.demoFields.filter((f) => f !== "identity"),
      });
      setEditing(false);
    };
    const isDemo = profile.demoFields.includes("identity");
    return (
      <section className="identity">
        <form className="stack" onSubmit={submit}>
          <label>What type of person do you want to be in one year?
            <textarea name="identity" rows={5} required maxLength={4000} defaultValue={isDemo ? "" : profile.identity}
              placeholder="I am someone who…" />
          </label>
          <small className="muted">Write it as if it's already true, with details someone else could check.</small>
          <div className="grid-2">
            <label>By when
              <input name="date" type="date" required min={addDays(day.date, 1)} defaultValue={profile.identityDate} />
            </label>
            <label>Values, separated by commas
              <input name="values" maxLength={500} defaultValue={profile.values.join(", ")} />
            </label>
          </div>
          <div className="actions">
            <button className="primary">Save statement</button>
            {profile.identity && <button type="button" className="quiet" onClick={() => setEditing(false)}>Cancel</button>}
          </div>
        </form>
      </section>
    );
  }
  return (
    <section className="identity">
      <div className="row between baseline">
        <h2>Who you are by {fullDate(profile.identityDate)} <DemoTag show={profile.demoFields.includes("identity")} /></h2>
        <button className="link" onClick={() => setEditing(true)}>Edit</button>
      </div>
      <blockquote>{profile.identity}</blockquote>
      {profile.values.length > 0 && <p>Values: {profile.values.join(", ")}</p>}
    </section>
  );
}

const ways: Record<Way, { mark: string; word: string }> = {
  toward: { mark: "↑", word: "moving toward it" },
  away: { mark: "↓", word: "moving away from it" },
  flat: { mark: "–", word: "holding level" },
  unknown: { mark: "?", word: "nothing on record" },
};

/** The only place the whole year is looked at. Evidence, not encouragement. */
function Proof() {
  const { day } = useDay();
  const read = becoming(day);
  if (!read) return null;
  return (
    <section className="proof">
      <div className="row between baseline">
        <h2>Are you becoming that person?</h2>
        <p className="muted">{read.daysIn === 0 ? "Day one" : `Day ${read.daysIn}`}{read.daysLeft > 0 ? `, ${read.daysLeft} left` : ""}</p>
      </div>
      <p className="verdict">{read.verdict}</p>
      {read.known === 0 ? null : (
      <ul className="signs">
        {read.signs.map((s) => (
          <li key={s.label} className={s.way}>
            <span className="sign-mark" aria-hidden="true">{ways[s.way].mark}</span>
            <span className="sign-text">
              <strong>{s.label}</strong>
              <span className="sign-value">{s.value}</span>
              <small>{s.note}</small>
            </span>
            <span className="sr-only">{ways[s.way].word}</span>
          </li>
        ))}
      </ul>
      )}
      {read.known > 0 && <p className="muted small">Measured over the last fortnight against the one before it. A gap costs you nothing here.</p>}
    </section>
  );
}

function GoalForm({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const { day, save, remove } = useDay();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save({
      kind: "goal",
      id: goal?.id ?? crypto.randomUUID(),
      title: String(form.get("title")).trim(),
      detail: String(form.get("detail")).trim(),
      area: form.get("area") as Area,
      due: String(form.get("due")),
      done: goal?.done ?? false,
    });
    onClose();
  }
  return (
    <Dialog title={goal ? "Edit goal" : "Add goal"} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>By this date I will have
          <input name="title" required maxLength={200} defaultValue={goal?.title} autoComplete="off" />
        </label>
        <label>Details, optional
          <textarea name="detail" rows={3} maxLength={2000} defaultValue={goal?.detail} />
        </label>
        <div className="grid-2">
          <label>Date
            <input name="due" type="date" required defaultValue={goal?.due ?? addDays(day.date, 14)} />
          </label>
          <label>Area
            <select name="area" defaultValue={goal?.area ?? "body"}>
              {Object.entries(areaNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <button className="primary">Save goal</button>
        {goal && (
          <button type="button" className="danger" onClick={() => {
            if (confirm(`Delete "${goal.title}"?`)) {
              void remove(goal);
              onClose();
            }
          }}>Delete goal</button>
        )}
      </form>
    </Dialog>
  );
}
