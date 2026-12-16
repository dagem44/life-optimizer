import { useState, type FormEvent } from "react";
import { readingFor } from "../../../shared/readings.ts";
import { useDay } from "../data/DayContext.tsx";
import { formatStamp } from "../lib/dates.ts";

export function Mentality() {
  const { day, save } = useDay();
  const card = readingFor(day.date);
  const entry = day.reflection;
  const [text, setText] = useState(entry?.text ?? "");
  const [saved, setSaved] = useState(false);

  const base = entry ?? { kind: "reflection" as const, date: day.date, readingId: card.id, text: "" };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(await save({ ...base, text: text.trim() }));
  }

  return (
    <>
      <header className="page-head"><h1>Mentality</h1></header>
      <article className="reading">
        <h2>{card.title}</h2>
        <section>
          <h3>Faith</h3>
          <blockquote>
            {card.passage.text}
            <cite>{card.passage.ref}, KJV</cite>
          </blockquote>
          <p>{card.faith}</p>
        </section>
        <section>
          <h3>Science</h3>
          <p>{card.study.finding}</p>
          <p><a href={card.study.url} target="_blank" rel="noreferrer">{card.study.citation}</a></p>
        </section>
        <section>
          <h3>Where they meet</h3>
          <p>{card.connection}</p>
        </section>
        {entry?.acknowledgedAt ? (
          <p className="muted">You confirmed reading this at {formatStamp(entry.acknowledgedAt)}.</p>
        ) : (
          <button className="primary" onClick={() => void save({ ...base, acknowledgedAt: new Date().toISOString() })}>
            I've read today's card
          </button>
        )}
      </article>
      <section>
        <h2 id="question">{card.question}</h2>
        <form className="stack" onSubmit={submit}>
          <textarea aria-labelledby="question" rows={5} maxLength={4000} value={text}
            onChange={(e) => (setText(e.target.value), setSaved(false))} />
          <div className="actions">
            <button className="primary" disabled={!text.trim() || text.trim() === entry?.text}>Save answer</button>
            <p className="muted" role="status">{saved ? "Saved. The coach sees this at tonight's debrief." : ""}</p>
          </div>
        </form>
      </section>
    </>
  );
}
