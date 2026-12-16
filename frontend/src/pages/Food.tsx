import { useEffect, useRef, useState, type FormEvent } from "react";
import { totals } from "../../../shared/logic.ts";
import type { Food as Eaten } from "../../../shared/schema.ts";
import { Icon } from "../components/Icon.tsx";
import { Scanner } from "../components/Scanner.tsx";
import { DemoTag, Dialog, Meter } from "../components/ui.tsx";
import { useDay } from "../data/DayContext.tsx";
import { clockNow, formatTime } from "../lib/dates.ts";
import { burst } from "../lib/anim.ts";
import { forGrams, keepProduct, lookUpBarcode, searchFoods, validBarcode, type Product } from "../lib/openFoodFacts.ts";
import { useShell } from "../shell.tsx";

/** What the entry form starts from: a scanned product, a bare barcode, or nothing. */
interface Draft {
  product?: Product;
  barcode?: string;
  name?: string;
  note?: string;
}

const wanted = () => {
  const [page, words] = location.hash.replace(/^#\/?/, "").split("/");
  try { return page === "food" && words ? decodeURIComponent(words) : ""; } catch { return ""; }
};

export function Food() {
  const { day, save, remove } = useDay();
  const { say } = useShell();
  const profile = day.profile!;
  const eaten = totals(day.foods);
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [words, setWords] = useState(wanted);
  const [found, setFound] = useState<{ words: string; products: Product[] | null } | null>(null);
  const turn = useRef(0);

  // Opened from a captured line, it searches for that straight away.
  useEffect(() => { if (wanted()) void look(wanted()); }, []);

  /** Digits are a barcode, anything else is a name. One box, so there is nothing to choose first. */
  async function look(text: string) {
    const said = text.trim();
    const digits = said.replace(/[\s-]/g, "");
    if (!said) return;
    if (/^\d{6,}$/.test(digits)) return lookUp(digits);
    const mine = ++turn.current;
    setLooking(true);
    const products = await searchFoods(said).catch(() => null);
    if (mine !== turn.current) return;
    setFound({ words: said, products });
    setLooking(false);
  }

  async function lookUp(barcode: string) {
    setScanning(false);
    if (!validBarcode(barcode)) return say("That barcode has a wrong digit. Check the number under the bars.");
    const mine = ++turn.current;
    setLooking(true);
    setFound(null);
    try {
      const product = await lookUpBarcode(barcode);
      if (mine === turn.current) setDraft(product ? { product } : { barcode, note: `Barcode ${barcode} isn't in the food database. Copy the numbers from the label.` });
    } catch {
      if (mine === turn.current) setDraft({ barcode, note: "The food database couldn't be reached. Copy the numbers from the label." });
    }
    if (mine === turn.current) setLooking(false);
  }

  function again(food: Eaten, from: HTMLElement) {
    const item: Eaten = { ...food, id: crypto.randomUUID(), date: day.date, time: clockNow(), demo: undefined };
    burst(from);
    void save(item);
    say(`Logged ${food.name}.`, () => void remove(item));
  }

  return (
    <>
      <header className="page-head"><h1>Food</h1></header>

      <section className="meters">
        <h2>Today's totals <DemoTag show={day.foods.some((f) => f.demo)} /></h2>
        <Meter label="Calories" value={eaten.calories} target={profile.calorieTarget} unit="" kind="limit" />
        <Meter label="Sugar" value={eaten.sugar} target={profile.sugarTarget} unit="g" kind="limit" />
        <Meter label="Protein" value={eaten.protein} target={profile.proteinTarget} unit="g" kind="goal" />
      </section>

      <section>
        <h2>What did you eat?</h2>
        {day.recentFoods.length > 0 && (
          <div className="again" role="group" aria-label="Eat again">
            {day.recentFoods.slice(0, 6).map((f) => (
              <button key={`${f.barcode ?? ""}${f.name}`} onClick={(e) => again(f, e.currentTarget)} aria-label={`Log ${f.name} again, ${f.calories} calories`}>
                {f.name}<span>{f.calories} cal</span>
              </button>
            ))}
          </div>
        )}
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void look(words); }}>
          <label>Food or barcode number
            <input value={words} onChange={(e) => setWords(e.target.value)} maxLength={80} required autoComplete="off" enterKeyHint="search" placeholder="greek yogurt" />
          </label>
          <button className="primary" disabled={looking}>{looking ? "Looking…" : "Find"}</button>
        </form>
        <div className="actions">
          <button className="quiet" onClick={() => setScanning(true)} disabled={looking}><Icon name="food" /> Scan barcode</button>
          <button className="quiet" onClick={() => setDraft({ name: words.trim() || undefined })} disabled={looking}>Enter by hand</button>
        </div>
        <div role="status">
          {found && !looking && (found.products?.length ? null : (
            <p className="muted">{found.products ? `Nothing called “${found.words}” with nutrition numbers.` : "The food database couldn't be reached."} <button className="link" onClick={() => setDraft({ name: found.words })}>Enter it by hand</button></p>
          ))}
        </div>
        {found?.products && found.products.length > 0 && (
          <ul className="found">
            {found.products.map((p) => (
              <li key={p.barcode}>
                <button onClick={() => setDraft({ product: p })}>
                  <strong>{p.name}</strong>
                  <span>{[p.brand, p.servingGrams ? `${forGrams(p.per100g, p.servingGrams).calories} cal per ${p.servingGrams} g serving` : `${Math.round(p.per100g.calories!)} cal per 100 g`].filter(Boolean).join(", ")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Today's log</h2>
        {day.foods.length === 0 ? (
          <p className="muted">Nothing logged yet. The next thing you eat is a fine place to start.</p>
        ) : (
          <ul className="food-log">
            {day.foods.map((f) => (
              <li key={f.id}>
                <time dateTime={f.time}>{formatTime(f.time)}</time>
                <div>
                  <strong>{f.name}</strong> <DemoTag show={f.demo} />
                  <span className="muted">{[f.brand, f.grams && `${f.grams} g`].filter(Boolean).join(", ")}</span>
                  <span>{f.calories} cal, {f.sugar} g sugar, {f.protein} g protein</span>
                </div>
                <button className="icon-button" aria-label={`Remove ${f.name}`} onClick={() => void remove(f)}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {scanning && <Scanner onCode={lookUp} onClose={() => setScanning(false)} />}
      {draft && <FoodForm draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

const nutrients = [
  ["calories", "Calories", true],
  ["sugar", "Sugar (g)", true],
  ["protein", "Protein (g)", true],
  ["carbs", "Carbs (g)", false],
  ["fat", "Fat (g)", false],
] as const;
type Nutrient = (typeof nutrients)[number][0];

function FoodForm({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { day, save, remove } = useDay();
  const { say } = useShell();
  const { product } = draft;
  const startGrams = product ? (product.servingGrams ?? 100) : null;

  const fill = (grams: number): Record<Nutrient, string> => {
    const values = product ? forGrams(product.per100g, grams) : null;
    return Object.fromEntries(nutrients.map(([key]) => [key, values?.[key]?.toString() ?? ""])) as Record<Nutrient, string>;
  };
  const [grams, setGrams] = useState(startGrams?.toString() ?? "");
  const [values, setValues] = useState(() => fill(startGrams ?? 0));
  const missing = product && nutrients.filter(([key, , required]) => required && product.per100g[key] === null);

  function changeGrams(next: string) {
    setGrams(next);
    // Rescale what the database knows; leave hand-typed values alone.
    if (product && Number(next) > 0) {
      const scaled = fill(Number(next));
      setValues((v) => Object.fromEntries(nutrients.map(([key]) => [key, scaled[key] || v[key]])) as typeof v);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const optional = (key: Nutrient) => (values[key] === "" ? undefined : Number(values[key]));
    const item: Eaten = {
      kind: "food",
      id: crypto.randomUUID(),
      date: day.date,
      time: String(form.get("time")),
      name: String(form.get("name")).trim(),
      brand: product?.brand || undefined,
      barcode: product?.barcode ?? draft.barcode,
      grams: Number(grams) || undefined,
      calories: Number(values.calories),
      sugar: Number(values.sugar),
      protein: Number(values.protein),
      carbs: optional("carbs"),
      fat: optional("fat"),
    };
    if (product) keepProduct(product);
    void save(item);
    say(`Logged ${item.name}.`, () => void remove(item));
    onClose();
    if (location.hash.split("/").length > 2) history.replaceState(null, "", "#/food");
  }

  return (
    <Dialog title={product ? "Check and log" : "Enter food"} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {draft.note && <p className="muted">{draft.note}</p>}
        {product && (
          <p className="muted">
            {product.servingGrams ? `Filled in for one ${product.servingGrams} g serving.` : "Filled in for 100 g. Change the amount to what you ate."}
            {missing && missing.length > 0 && ` The database doesn't list ${missing.map(([key]) => key).join(" or ")}, so copy that from the label.`}
          </p>
        )}
        <label>Food
          <input name="name" required maxLength={200} defaultValue={product?.name ?? draft.name} autoComplete="off" />
        </label>
        <div className="grid-2">
          <label>Amount (g){product ? "" : ", optional"}
            <input type="number" inputMode="decimal" min="0" max="20000" step="any" required={Boolean(product)} value={grams} onChange={(e) => changeGrams(e.target.value)} />
          </label>
          <label>Time
            <input name="time" type="time" required defaultValue={clockNow()} />
          </label>
          {nutrients.map(([key, label, required]) => (
            <label key={key}>{label}{required ? "" : ", optional"}
              <input type="number" inputMode="decimal" min="0" max="20000" step="any" required={required}
                value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
            </label>
          ))}
        </div>
        <button className="primary">Log food</button>
        {product && <small className="muted">Nutrition from Open Food Facts, which is edited by volunteers. Check it against the label.</small>}
      </form>
    </Dialog>
  );
}
