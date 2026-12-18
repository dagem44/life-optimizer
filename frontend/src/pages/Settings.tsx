import { useEffect, useState, type FormEvent } from "react";
import type { Health } from "../../../shared/schema.ts";
import { changePassword, hasTemporaryPassword, packAccount } from "../data/accounts.ts";
import { useDay } from "../data/DayContext.tsx";
import { DEFAULT_HOURS, savedHours, standing, startNudges, stopNudges, type Hours, type Standing } from "../data/nudge.ts";
import { connectHealth, healthConnected } from "../health/useSync.ts";
import { onPhone } from "../health/apple.ts";
import { formatStamp } from "../lib/dates.ts";
import { useShell } from "../shell.tsx";

export function Settings() {
  const { account, signOut } = useShell();
  return (
    <>
      <header className="page-head"><h1>Settings</h1></header>
      {/* First, not last. Signing out is what you open Settings looking for, and it was
          the bottom of a page you had to scroll past five other things to reach. */}
      <section>
        <h2>{account ? "Signed in" : "Looking around"}</h2>
        <p className="muted">{account ? `${account.username}, ${account.email}. This account lives in this browser.` : "You're using made-up data as a guest. Make an account to start your own."}</p>
        {signOut && <button className="quiet" onClick={signOut}>{account ? "Sign out" : "Create an account"}</button>}
      </section>
      <Nudges />
      <Push />
      <HealthSection />
      {account && <Password id={account.id} />}
      {account && <Backup />}
    </>
  );
}

const clock = (hour: number) => `${((hour + 11) % 12) + 1}${hour < 12 ? "am" : "pm"}`;

/** The app reaching out, rather than waiting to be remembered. */
function Nudges() {
  const { account } = useShell();
  const [state, setState] = useState<Standing | null>(null);
  const [hours, setHours] = useState<Hours>(savedHours);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState("");
  const look = () => void standing().then(setState);
  useEffect(look, []);

  const change = async (next: Hours) => {
    setHours(next);
    if (!account || !state?.can || !state.on) return;
    await startNudges(next).catch((e: Error) => setProblem(e.message));
  };
  const turn = async (on: boolean) => {
    if (!account) return;
    setWorking(true); setProblem("");
    try {
      if (on) await startNudges(hours);
      else await stopNudges();
      look();
    } catch (e) { setProblem(e instanceof Error ? e.message : "That didn't work."); }
    setWorking(false);
  };

  if (!account) return null;
  return (
    <section>
      <h2>Should I reach out?</h2>
      {state === null ? <p className="muted">Checking…</p> : !state.can ? (
        <p className="muted">{state.said}</p>
      ) : (
        <>
          <p className="muted">
            {state.on
              ? `Your first quest at ${hours.morning === null ? "no set hour" : clock(hours.morning)}, and how it went at ${hours.evening === null ? "no set hour" : clock(hours.evening)}. Nothing else.`
              : "I'll send you your first quest in the morning and ask how the day went at night. Nothing else, and nothing when there's nothing to say."}
          </p>
          {state.on && (
            <div className="hours">
              {(["morning", "evening"] as const).map((part) => (
                <label key={part}>
                  <span>{part === "morning" ? "Hand me the day at" : "Ask how it went at"}</span>
                  <select
                    value={hours[part] ?? ""}
                    onChange={(e) => void change({ ...hours, [part]: e.target.value === "" ? null : Number(e.target.value) })}
                  >
                    <option value="">Don't</option>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{clock(h)}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
          <button className="quiet" disabled={working} onClick={() => void turn(!state.on)}>
            {working ? "One moment…" : state.on ? "Stop reaching out" : `Reach out at ${clock(hours.morning ?? DEFAULT_HOURS.morning!)} and ${clock(hours.evening ?? DEFAULT_HOURS.evening!)}`}
          </button>
        </>
      )}
      {problem && <p role="alert" className="field-error">{problem}</p>}
    </section>
  );
}

/** How far from ordinary the map may push him. */
export function Push() {
  const { day, save } = useDay();
  return (
    <fieldset className="push">
      <legend>How far should I push you?</legend>
      {/* It reads as part of the section above it without this: a legend is quieter than
          the headings around it, and the question alone doesn't say what it changes. */}
      <p className="muted">How far the map sends you. Close to home keeps to what's nearest; wild will send you across the city.</p>
      <div className="chips">
        {(["Close to home", "A stretch", "Wild"] as const).map((name, i) => (
          <label key={name} className="chip"><input type="radio" name="push" checked={day.world.stretch === i} onChange={() => void save({ ...day.world, stretch: i as 0 | 1 | 2 })} /><span>{name}</span></label>
        ))}
      </div>
    </fieldset>
  );
}

function HealthSection() {
  const { day, save } = useDay();
  const { say } = useShell();
  const [on, setOn] = useState(healthConnected);
  const [problem, setProblem] = useState("");
  const today: Health = day.health.find((h) => h.date === day.date) ?? { kind: "health", date: day.date };
  const synced = day.health.findLast((h) => h.syncedAt)?.syncedAt;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const num = (key: string) => (form.get(key) === "" ? undefined : Number(form.get(key)));
    const { steps: _s, sleepHours: _h, ...rest } = today;
    const steps = num("steps"), sleepHours = num("sleep");
    void save({ ...rest, ...(steps !== undefined ? { steps } : {}), ...(sleepHours !== undefined ? { sleepHours } : {}) });
    say("Kept.", () => void save(today));
  };
  return (
    <section>
      <h2>Apple Health</h2>
      {onPhone() ? (
        <>
          <p className="muted">{on ? synced ? `Last read at ${formatStamp(synced)}. If something is missing, check Health, then Sharing, then Apps.` : "Connected. Nothing to read yet." : "Steps, weight, sleep, workouts and heart rate fill in on their own. It only reads, and it stays on this phone."}</p>
          <button className={on ? "quiet" : "primary"} onClick={() => connectHealth().then(() => (setOn(true), setProblem("")), (e) => setProblem(e instanceof Error ? e.message : "That didn't work"))}>{on ? "Read it again" : "Connect Apple Health"}</button>
          {problem && <p role="alert" className="field-error">{problem}</p>}
        </>
      ) : (
        <>
          <p className="muted">The iPhone app fills these in by itself. A browser isn't allowed to read Apple Health, so here you can type them.</p>
          <form className="inline-form" onSubmit={submit} key={`${today.steps}${today.sleepHours}`}>
            <label>Sleep last night, hours<input name="sleep" type="number" inputMode="decimal" min="0" max="24" step="0.25" defaultValue={today.sleepHours} /></label>
            <label>Steps today<input name="steps" type="number" inputMode="numeric" min="0" max="200000" step="1" defaultValue={today.steps} /></label>
            <button className="quiet">Save</button>
          </form>
        </>
      )}
    </section>
  );
}

function Password({ id }: { id: string }) {
  const { say } = useShell();
  const [problem, setProblem] = useState("");
  const [temporary, setTemporary] = useState(() => hasTemporaryPassword(id));
  const [done, setDone] = useState(0);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProblem("");
    if (form.get("next") !== form.get("again")) return setProblem("The new passwords don't match");
    try {
      await changePassword(id, String(form.get("current")), String(form.get("next")));
      setTemporary(false);
      setDone((n) => n + 1);
      say("Password changed.");
    } catch (e) { setProblem(e instanceof Error ? e.message : "That didn't work"); }
  };
  return (
    <section className={temporary ? "notice unread" : ""}>
      <h2>{temporary ? "Choose your own password" : "Password"}</h2>
      {temporary && <p>This account was set up for you with a temporary password.</p>}
      <form className="stack" onSubmit={submit} key={done}>
        <input type="text" autoComplete="username" hidden readOnly value={id} />
        <label>Current password<input name="current" type="password" required autoComplete="current-password" /></label>
        <div className="grid-2">
          <label>New password<input name="next" type="password" required minLength={8} autoComplete="new-password" /></label>
          <label>Again<input name="again" type="password" required autoComplete="new-password" /></label>
        </div>
        {problem && <p role="alert" className="field-error">{problem}</p>}
        <button className="quiet">Change password</button>
      </form>
    </section>
  );
}

function Backup() {
  const { store } = useDay();
  const { account, say } = useShell();
  const [problem, setProblem] = useState("");
  const download = () => {
    try {
      const file = packAccount(account!, store.everything?.() ?? []);
      const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `life-optimizer-${new Date().toISOString().slice(0, 10)}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      say("Saved. Keep that file private.");
    } catch (e) { setProblem(e instanceof Error ? e.message : "That didn't work"); }
  };
  return (
    <section>
      <h2>Your account file</h2>
      <p className="muted">Everything here, in one file you can open on another device. Anyone with the file can read it, so treat it like a diary.</p>
      <button className="quiet" onClick={download}>Save my account file</button>
      {problem && <p role="alert" className="field-error">{problem}</p>}
    </section>
  );
}
