// The one thing. Never a list: choosing is the hard part, so the choosing is already done.
import { useEffect, useState } from "react";
import { away, daylight, firstStep, tiny, until } from "../../../shared/lights.ts";
import { jobState } from "../../../shared/logic.ts";
import type { Plan, Quest } from "../../../shared/schema.ts";
import { gained, progress, tonightTopic } from "../../../shared/world.ts";
import { Focus } from "../components/Focus.tsx";
import { useDay } from "../data/DayContext.tsx";
import { burst } from "../lib/anim.ts";
import { clockNow, formatTime, minutesIntoDay } from "../lib/dates.ts";
import { useShell } from "../shell.tsx";
import { CAMPUS } from "../../../shared/places.ts";

export function useClock(): string {
  const [now, setNow] = useState(clockNow);
  useEffect(() => {
    const timer = setInterval(() => setNow(clockNow()), 20_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The latest thing whose time has come and isn't done, or else the next one up. */
export function oneThing(plan: Plan | null, clock: string): Quest | undefined {
  if (!plan) return undefined;
  const now = minutesIntoDay(clock);
  return plan.quests.filter((q) => !q.done && minutesIntoDay(q.time) <= now).at(-1) ?? plan.quests.find((q) => !q.done);
}

/** Every way a quest can end. Letting one go is a choice too, so it isn't a failure and leaves no mark. */
export function useQuests(plan: Plan | null) {
  const { day, save } = useDay();
  const { say } = useShell();
  const put = (id: string, next: Partial<Quest>, text: string) => {
    if (!plan) return;
    void save({ ...plan, quests: plan.quests.map((q) => (q.id === id ? { ...q, ...next } : q)) });
    say(text, () => void save(plan));
  };
  /** What finishing this one is worth, so the moment is felt and not just recorded. */
  const worth = (q: Quest): string => {
    if (!plan) return "";
    const after = { ...plan, quests: plan.quests.map((x) => (x.id === q.id ? { ...x, done: true, doneAt: "now" } : x)) };
    const others = day.plans.filter((p) => p.date !== plan.date);
    return gained(progress(day.missions, day.plans), progress(day.missions, [...others, after]));
  };
  return {
    finish: (q: Quest) => {
      const got = worth(q);
      const last = plan ? plan.quests.filter((x) => !x.done).length === 1 : false;
      const text = last ? "That's everything. The rest of today is yours." : "Done. What's next is up.";
      put(q.id, { done: true, doneAt: new Date().toISOString() }, got ? `${got}. ${text}` : text);
    },
    letGo: (q: Quest) => put(q.id, { done: true, doneAt: undefined }, "Let go on purpose. That counts as a choice."),
    later: (q: Quest) => {
      const [h = 0, m = 0] = clockNow().split(":").map(Number);
      const at = (h * 60 + m + 60) % 1440;
      const time = `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
      if (!plan) return;
      void save({ ...plan, quests: plan.quests.map((x) => (x.id === q.id ? { ...x, time } : x)).sort((a, b) => minutesIntoDay(a.time) - minutesIntoDay(b.time)) });
      say(`Moved to ${formatTime(time)}.`, () => void save(plan));
    },
  };
}

/** The one question the whole app aims at. Asked once, in the Room, never as a form to fill in. */
function Becoming({ onSkip }: { onSkip: () => void }) {
  const { day, save } = useDay();
  const [text, setText] = useState("");
  const profile = day.profile!;
  const keep = () => {
    void save({ ...profile, identity: text.trim().slice(0, 4000), identityDate: profile.identityDate, demoFields: profile.demoFields.filter((f) => f !== "identity") });
  };
  return (
    <section className="now-card" aria-label="Who you want to become">
      <p className="tag">Before I play this right</p>
      <h2>Who are you trying to become?</h2>
      <p>A year from now. Write it like it's already true, with something someone else could check. Everything I plan from here aims at this.</p>
      <label className="sr-only" htmlFor="becoming">Who you want to be in a year</label>
      <textarea id="becoming" rows={3} maxLength={4000} value={text} placeholder="I am someone who…" onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <button className="primary" disabled={text.trim().length < 10} onClick={keep}>That's it</button>
        <button className="quiet" onClick={onSkip}>Not yet</button>
      </div>
    </section>
  );
}

export function NowCard({ onWorld }: { onWorld: () => void }) {
  const { day, run } = useDay();
  const { openTalk, showMission } = useShell();
  const clock = useClock();
  const [stuck, setStuck] = useState(false);
  const [focus, setFocus] = useState(false);
  const [small, setSmall] = useState<string | null>(null);
  const [greeted, setGreeted] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [skipped, setSkipped] = useState(false);

  const plan = day.plan && jobState(day.plan) === "ready" ? day.plan : null;
  const { finish, letGo, later } = useQuests(plan);
  const real = oneThing(plan, clock);
  useEffect(() => { setStuck(false); setSmall(null); }, [real?.id]);
  const low = day.health.find((h) => h.date === day.date)?.energy === 1;
  const quest = real && (low || small === real.id) ? tiny(real) : real;
  const gone = away(day);
  const mission = day.missions.find((m) => m.state === "open" && m.plannedFor === day.date);
  const base = day.world.base ?? CAMPUS;
  const sun = daylight(base.lat, base.lon, new Date());
  const late = real && minutesIntoDay(real.time) <= minutesIntoDay(clock);
  const topic = tonightTopic(day.insights, day.date);

  const profile = day.profile;
  const blank = profile !== null && (!profile.identity.trim() || profile.demoFields.includes("identity"));
  if (blank && !skipped && !plan && !gone) return <Becoming onSkip={() => setSkipped(true)} />;

  if (gone && !greeted) {
    return (
      <section className="now-card" aria-label="Welcome back">
        <p className="tag">Welcome back</p>
        <h2>{gone > 13 ? "It's good to see you" : `${gone} days away, and nothing broke`}</h2>
        <p>No catching up. Today is the only day here, and the hardest part was opening this.</p>
        <div className="actions"><button className="primary" onClick={(e) => { burst(e.currentTarget); setGreeted(true); }}>Show me one thing</button></div>
      </section>
    );
  }
  if (real && quest && plan) {
    const first = firstStep(real);
    return (
      <section className="now-card" aria-label="Right now">
        <p className="tag">{late ? "Now" : `Next, ${until(clock, real.time)}`}{plan.demo ? ", demo plan" : ""}{low ? ", low-battery version" : ""}</p>
        <h2>{quest.title}</h2>
        {real.why && <p className="why">{real.why}</p>}
        {quest === real ? <p className="first-step"><span>First</span>{first}</p> : <p>{quest.detail}</p>}
        {stuck ? (
          <div className="actions ways" role="group" aria-label="Other ways">
            {quest === real && <button className="quiet" onClick={() => (setSmall(real.id), setStuck(false))}>Make it tiny</button>}
            <button className="quiet" onClick={() => later(real)}>In an hour</button>
            <button className="quiet" onClick={() => letGo(real)}>Let it go</button>
            <button className="quiet" onClick={() => openTalk({ draft: `I can't start "${real.title}" because ` })}>Talk</button>
          </div>
        ) : (
          <div className="actions">
            <button className="primary" onClick={() => setFocus(true)}>Start, 2 min</button>
            <button className="quiet" onClick={(e) => { burst(e.currentTarget); finish(real); }}>Done</button>
            <button className="quiet" onClick={() => setStuck(true)}>I can't</button>
          </div>
        )}
        {sun && <p className="sun">{sun}</p>}
        {focus && <Focus title={real.title} first={first} onClose={() => setFocus(false)} onDone={() => (setFocus(false), finish(real))} />}
      </section>
    );
  }
  if (mission) {
    return (
      <section className="now-card" aria-label="Right now">
        <p className="tag">On your map today</p>
        <h2>{mission.title}</h2>
        {mission.firstStep ? <p className="first-step"><span>First</span>{mission.firstStep}</p> : <p>{mission.place?.name}</p>}
        <div className="actions"><button className="primary" onClick={() => showMission(mission.id)}>Open it</button></div>
        {sun && <p className="sun">{sun}</p>}
      </section>
    );
  }
  const finished = plan && plan.quests.length > 0;
  return (
    <section className="now-card" aria-label="Right now">
      <p className="tag">{finished ? "Today is done" : "Wide open"}</p>
      <h2>{finished ? `Let's talk about ${topic.topic.toLowerCase()}` : "What would the main character do next?"}</h2>
      <p>{finished ? topic.why : "I can lay out today in a few small pieces, or find you somewhere to go."}</p>
      <div className="actions">
        {finished ? <button className="primary" onClick={() => openTalk({ tonight: true })}>Talk</button>
          : <button className="primary" disabled={planning} onClick={async () => { setPlanning(true); await run((s, date) => s.makePlan(date)); setPlanning(false); }}>{planning ? "Thinking it through…" : "Plan my day"}</button>}
        <button className="quiet" onClick={onWorld}>Go somewhere</button>
      </div>
      {sun && <p className="sun">{sun}</p>}
    </section>
  );
}
