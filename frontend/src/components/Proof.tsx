import { becoming, type Way } from "../../../shared/becoming.ts";
import { useDay } from "../data/DayContext.tsx";

const ways: Record<Way, { mark: string; word: string }> = {
  toward: { mark: "↑", word: "moving toward it" },
  away: { mark: "↓", word: "moving away from it" },
  flat: { mark: "–", word: "holding level" },
  unknown: { mark: "?", word: "nothing on record" },
};

/**
 * The only place the whole year gets looked at: evidence, not encouragement. It used to
 * live on the Goals page, behind a link at the bottom of a tab, which put the best thing
 * the app does three taps from anywhere. It belongs under the statement it answers.
 */
export function Proof({ heading = true }: { heading?: boolean }) {
  const { day } = useDay();
  const read = becoming(day);
  if (!read) return null;
  return (
    <section className="proof">
      {heading && (
        <div className="row between baseline">
          <h2>Are you becoming that person?</h2>
          <p className="muted">{read.daysIn === 0 ? "Day one" : `Day ${read.daysIn}`}{read.daysLeft > 0 ? `, ${read.daysLeft} left` : ""}</p>
        </div>
      )}
      <p className="verdict">{read.verdict}</p>
      {read.known > 0 && (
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
