import { useState, type ChangeEvent, type FormEvent } from "react";
import type { PhotoSlot, Profile } from "../../../shared/schema.ts";
import { DemoTag } from "../components/ui.tsx";
import { WeightChart } from "../components/WeightChart.tsx";
import { useDay } from "../data/DayContext.tsx";
import { shortDate } from "../lib/dates.ts";
import { preparePhoto } from "../lib/photo.ts";

export function Body() {
  const { day } = useDay();
  const profile = day.profile!;
  const latest = day.weights.at(-1);
  const latestFat = day.weights.findLast((w) => w.bodyFatPct);
  const [editing, setEditing] = useState(false);
  const demoTargets = profile.demoFields.includes("targets");

  return (
    <>
      <header className="page-head"><h1>Body</h1></header>

      <section>
        <div className="row between baseline">
          <h2>Now and target <DemoTag show={demoTargets} /></h2>
          <button className="link" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "Edit targets"}</button>
        </div>
        {editing ? (
          <Targets profile={profile} onDone={() => setEditing(false)} />
        ) : (
          <>
            <div className="versus">
              <PhotoCard slot="current" title="Now" />
              <PhotoCard slot="target" title="Target" />
            </div>
            <table className="compare">
              <thead><tr><th scope="col"><span className="sr-only">Measure</span></th><th scope="col">Now</th><th scope="col">Target</th></tr></thead>
              <tbody>
                <tr><th scope="row">Weight</th><td>{latest ? `${latest.lb} lb` : "Not logged"}</td><td>{profile.weightTarget ? `${profile.weightTarget} lb` : "Not set"}</td></tr>
                <tr><th scope="row">Body fat</th><td>{latestFat ? `${latestFat.bodyFatPct}%` : "Not logged"}</td><td>{profile.bodyFatTarget ? `${profile.bodyFatTarget}%` : "Not set"}</td></tr>
              </tbody>
            </table>
            {profile.targetPhysique && <p>{profile.targetPhysique}</p>}
          </>
        )}
      </section>

      <WeightLog />

      <section>
        <h2>Weight trend <DemoTag show={day.weights.some((w) => w.demo)} /></h2>
        {day.weights.length > 0 ? (
          <>
            <WeightChart weights={day.weights} target={profile.weightTarget} />
            <details>
              <summary>Show every weigh-in</summary>
              <table className="compare">
                <thead><tr><th scope="col">Date</th><th scope="col">Weight</th><th scope="col">Body fat</th></tr></thead>
                <tbody>
                  {day.weights.toReversed().map((w) => (
                    <tr key={w.date}>
                      <th scope="row">{shortDate(w.date)} <DemoTag show={w.demo} /></th>
                      <td>{w.lb} lb</td>
                      <td>{w.bodyFatPct ? `${w.bodyFatPct}%` : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        ) : (
          <p className="muted">Log your first weigh-in and the trend starts here.</p>
        )}
      </section>
    </>
  );
}

function PhotoCard({ slot, title }: { slot: PhotoSlot; title: string }) {
  const { day, store, run } = useDay();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = day.photoUrls[slot];

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const photo = await preparePhoto(file);
      await run(async () => {
        const reference = await store.uploadPhoto(slot, photo);
        await store.save({ ...day.profile!, photos: { ...day.profile!.photos, [slot]: reference } });
      });
    } catch {
      setError("That file couldn't be read as a photo. Try a JPEG or PNG.");
    }
    setBusy(false);
  }

  return (
    <figure className="photo">
      <label className={url ? "filled" : ""}>
        {url
          ? <img src={url} alt={slot === "current" ? "Your current physique" : "Your target physique"} />
          : <span>{slot === "current" ? "Add a photo of you now" : "Add a photo of the physique you want"}</span>}
        <span className="photo-action">{busy ? "Saving…" : url ? "Replace" : "Choose photo"}</span>
        <input type="file" accept="image/*" onChange={choose} disabled={busy} className="sr-only"
          aria-label={`${url ? "Replace" : "Choose"} ${title.toLowerCase()} photo`} />
      </label>
      <figcaption>{title}</figcaption>
      {error && <p role="alert" className="field-error">{error}</p>}
    </figure>
  );
}

function WeightLog() {
  const { day, save } = useDay();
  const todays = day.weights.find((w) => w.date === day.date);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fat = Number(form.get("fat"));
    setSaved(
      await save({ kind: "weight", date: day.date, lb: Number(form.get("lb")), ...(fat ? { bodyFatPct: fat } : {}) }),
    );
  }

  return (
    <section>
      <h2>{todays ? "Today's weigh-in" : "Log today's weight"}</h2>
      <form className="inline-form" onSubmit={submit} onChange={() => setSaved(false)}>
        <label>Weight (lb)
          <input name="lb" type="number" inputMode="decimal" step="0.1" min="40" max="1000" required defaultValue={todays?.lb} />
        </label>
        <label>Body fat % (optional)
          <input name="fat" type="number" inputMode="decimal" step="0.1" min="2" max="70" defaultValue={todays?.bodyFatPct} />
        </label>
        <button className="primary">{todays ? "Update" : "Log weight"}</button>
      </form>
      <p className="muted" role="status">{saved ? "Weight saved." : ""}</p>
    </section>
  );
}

function Targets({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const { save } = useDay();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const n = (name: string) => Number(form.get(name)) || 0;
    void save({
      ...profile,
      weightTarget: n("weight"),
      bodyFatTarget: n("fat"),
      calorieTarget: n("calories"),
      sugarTarget: n("sugar"),
      proteinTarget: n("protein"),
      targetPhysique: String(form.get("physique")).trim(),
      demoFields: profile.demoFields.filter((f) => f !== "targets"),
    });
    onDone();
  }
  const field = (name: string, label: string, value: number, max: number) => (
    <label>{label}
      <input name={name} type="number" inputMode="decimal" step="any" min="0" max={max} defaultValue={value || ""} />
    </label>
  );
  return (
    <form className="stack" onSubmit={submit}>
      <div className="grid-2">
        {field("weight", "Weight (lb)", profile.weightTarget, 1000)}
        {field("fat", "Body fat %", profile.bodyFatTarget, 70)}
        {field("calories", "Calories a day", profile.calorieTarget, 20000)}
        {field("sugar", "Sugar limit (g a day)", profile.sugarTarget, 2000)}
        {field("protein", "Protein goal (g a day)", profile.proteinTarget, 2000)}
      </div>
      <label>Describe the physique you want
        <textarea name="physique" rows={3} maxLength={2000} defaultValue={profile.targetPhysique} />
      </label>
      <button className="primary">Save targets</button>
    </form>
  );
}
