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
/** "a, b and c", because a comma-separated list of three reads like a form. */
const list = (words: string[]): string =>
  words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

export function Proof({ heading = true }: { heading?: boolean }) {
  const { day } = useDay();
  const read = becoming(day);
  if (!read) return null;
  const known = read.signs.filter((s) => s.way !== "unknown");
  const quiet = read.signs.filter((s) => s.way === "unknown");
  return (
    <section className="proof">
      {heading && (
        <div className="row between baseline">
          <h2>Are you becoming that person?</h2>
          <p className="muted">{read.daysIn === 0 ? "Day one" : `Day ${read.daysIn}`}{read.daysLeft > 0 ? `, ${read.daysLeft} left` : ""}</p>
        </div>
      )}
      <p className="verdict">{read.verdict}</p>
      {known.length > 0 && (
        <ul className="signs">
          {known.map((s) => (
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
      {/* Readings with nothing behind them are not failures and should not each take a
          card and a question mark. Half the page was question marks for anyone who had
          not used the map yet. One line says the same thing. */}
      {quiet.length > 0 && (
        <p className="muted small">Nothing on record yet for {list(quiet.map((s) => s.label.toLowerCase()))}.</p>
      )}
      {known.length > 0 && <p className="muted small">Measured over the last fortnight against the one before it. A gap costs you nothing here.</p>}
    </section>
  );
}
