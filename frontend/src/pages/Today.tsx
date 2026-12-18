import { useState } from "react";
import { feels, firstStep, until } from "../../../shared/lights.ts";
import { jobState, totals } from "../../../shared/logic.ts";
import { tonightTopic } from "../../../shared/world.ts";
import type { Plan, Quest } from "../../../shared/schema.ts";
import { areaNames, DemoTag } from "../components/ui.tsx";
import { Focus } from "../components/Focus.tsx";
import { Icon } from "../components/Icon.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { Battery } from "../components/Lights.tsx";
import { useDay } from "../data/DayContext.tsx";
import { burst } from "../lib/anim.ts";
import { formatStamp, formatTime, longDate, minutesIntoDay } from "../lib/dates.ts";
import { oneThing, useClock, useQuests } from "../room/NowCard.tsx";
import { useShell } from "../shell.tsx";
import { DebriefReply } from "./Debrief.tsx";

export function Today() {
  const { day, save } = useDay();
  const { plan, unreadDebrief } = day;
  const state = plan && jobState(plan);

  return (
    <>
      <header className="page-head">
        <h1>{longDate(day.date)}</h1>
        {state === "ready" && plan && (
          <p className="lede">{plan.focus} <DemoTag show={plan.demo} /></p>
        )}
      </header>

      {unreadDebrief && (
        <details className="notice unread">
          <summary>You haven't read {longDate(unreadDebrief.date).split(",")[0]}'s debrief. One minute.</summary>
          <DebriefReply debrief={unreadDebrief} />
          <button className="primary" onClick={() => void save({ ...unreadDebrief, acknowledgedAt: new Date().toISOString() })}>
            I've read this debrief
          </button>
        </details>
      )}

      {!day.health.find((h) => h.date === day.date)?.energy && <section><h2>How's your battery?</h2><Battery /></section>}
      {state === "ready" && plan ? <QuestLog plan={plan} /> : <NoPlan state={state} />}
      <FromMap />
      <Stats />
    </>
  );
}

/** What he chose from the map for today, and the way into tonight's conversation. */
function FromMap() {
  const { day } = useDay();
  const { openTalk, showMission } = useShell();
  const planned = day.missions.filter((m) => m.state === "open" && m.plannedFor === day.date);
  const topic = tonightTopic(day.insights, day.date);
  return (
    <section>
      {planned.length > 0 && (
        <>
          <h2>From your map</h2>
          <ul className="rows">
            {planned.map((m) => <li key={m.id}><button className="row-main" onClick={() => showMission(m.id)}><strong>{m.title}</strong><span className="muted">{m.place?.name}</span></button></li>)}
          </ul>
        </>
      )}
      <div className="tonight">
        <p className="tag">Tonight's debrief</p>
        <h2>I want to talk about {topic.topic.toLowerCase()}</h2>
        <p>{topic.why}</p>
        <div className="actions">
          <button className="primary" onClick={() => openTalk({ tonight: true })}>Talk about it</button>
          <a className="quiet" href="#/debrief">Close the day</a>
        </div>
      </div>
    </section>
  );
}

function Stats() {
  const { day } = useDay();
  const eaten = totals(day.foods);
  const weight = day.weights.at(-1);
  const profile = day.profile!;
  return (
    <section className="stats" aria-label="Your stats right now">
      <a href="#/body">
        <span>Weight</span>
        <strong>{weight ? weight.lb : "–"}<small> lb</small></strong>
        <span className="muted">{profile.weightTarget ? `Target ${profile.weightTarget}` : "No target"}</span>
      </a>
      <a href="#/food">
        <span>Calories</span>
        <strong>{eaten.calories.toLocaleString("en-US")}</strong>
        <span className="muted">{profile.calorieTarget ? `of ${profile.calorieTarget.toLocaleString("en-US")}` : "No target"}</span>
      </a>
      <a href="#/food">
        <span>Sugar</span>
        <strong>{Math.round(eaten.sugar)}<small> g</small></strong>
        <span className="muted">{profile.sugarTarget ? `Limit ${profile.sugarTarget} g` : "No limit"}</span>
      </a>
    </section>
  );
}

function QuestLog({ plan }: { plan: Plan }) {
  const { day, save } = useDay();
  const now = useClock();
  const { finish } = useQuests(plan);
  const [all, setAll] = useState(false);
  const [focus, setFocus] = useState<Quest | null>(null);
  const [open, setOpen] = useState<Quest | null>(null);
  const current = oneThing(plan, now);
  const done = plan.quests.filter((q) => q.done).length;
  // A whole day at once is a wall. The next few things are a path.
  const from = current ? plan.quests.indexOf(current) : 0;
  const shown = all || !current ? plan.quests : plan.quests.slice(from, from + 3);
  const hidden = plan.quests.length - shown.length;

  const toggle = (q: Quest, from: HTMLElement) => {
    if (!q.done) { burst(from); return finish(q); }
    void save({ ...plan, quests: plan.quests.map((x) => (x.id === q.id ? { ...x, done: false, doneAt: undefined } : x)) });
  };

  // A plan can come back with nothing on it: he opened the app at three in the morning,
  // or everything that was left is too long for the time there is. An empty list under
  // "0 of 0 done" reads as broken. Say what is actually true instead.
  if (plan.quests.length === 0) {
    const tomorrow = day.nextPlan?.focus;
    return (
      <section>
        <h2>Quests</h2>
        <p>Nothing on today.</p>
        {tomorrow && <p className="muted">Tomorrow: {tomorrow}</p>}
      </section>
    );
  }

  return (
    <section>
      <div className="row between baseline">
        <h2>Quests</h2>
        <p className="muted">{done} of {plan.quests.length} done</p>
      </div>
      <ol className="quests">
        {shown.map((q) => (
          <li key={q.id} className={`${q.done ? "done" : ""} ${q === current ? "now" : ""}`}>
            <time dateTime={q.time}>
              {formatTime(q.time)}
              {q === current && <span className="now-label">{minutesIntoDay(q.time) <= minutesIntoDay(now) ? "Now" : "Next"}</span>}
              {!q.done && minutesIntoDay(q.time) > minutesIntoDay(now) && <small>{until(now, q.time)}</small>}
            </time>
            <div>
              {/* The box finishes it; the words open it. They used to be one target, so
                  the natural tap, meaning "tell me more", quietly marked the day's work done. */}
              <div className="quest-row">
                <label className="quest-tick">
                  <input
                    type="checkbox" checked={q.done}
                    aria-label={`${q.done ? "Not done yet" : "Done"}: ${q.title}`}
                    onChange={(e) => toggle(q, e.currentTarget.parentElement!)}
                  />
                  <span className="box"><Icon name="check" /></span>
                </label>
                <button type="button" className="quest-open" onClick={() => setOpen(q)} aria-haspopup="dialog">
                  <span className="quest-text">
                    <strong>{q.title}</strong>
                    <span>{q.detail}</span>
                    <small>{areaNames[q.area]}{q.minutes ? `, about ${feels(q.minutes)}` : ""}{q.done && !q.doneAt ? ", let go" : ""}</small>
                    {q.why && (q === current || all) && <span className="why">{q.why}</span>}
                  </span>
                </button>
              </div>
              {q === current && <button className="quiet start" onClick={() => setFocus(q)}>Start, 2 min</button>}
            </div>
          </li>
        ))}
      </ol>
      {(hidden > 0 || all) && current && <button className="link" onClick={() => setAll(!all)}>{all ? "Just what's next" : `Show the whole day, ${hidden} more`}</button>}
      {plan.acknowledgedAt ? (
        <p className="muted">You confirmed reading this plan at {formatStamp(plan.acknowledgedAt)}.</p>
      ) : (
        <div className="confirm-bar">
          <p>Read through today's plan, then confirm it.</p>
          <button className="primary" onClick={() => void save({ ...plan, acknowledgedAt: new Date().toISOString() })}>
            I've read today's plan
          </button>
        </div>
      )}
      {open && (
        <QuestCard
          quest={open} plan={plan}
          onClose={() => setOpen(null)}
          onStart={() => (setOpen(null), setFocus(open))}
          onFinish={() => (setOpen(null), finish(open))}
          onLetGo={() => { setOpen(null); void save({ ...plan, quests: plan.quests.map((x) => (x.id === open.id ? { ...x, done: true, doneAt: undefined } : x)) }); }}
        />
      )}
      {focus && <Focus title={focus.title} first={firstStep(focus)} onClose={() => setFocus(null)} onDone={() => (setFocus(null), finish(focus))} />}
    </section>
  );
}

function NoPlan({ state }: { state: string | null }) {
  const { run } = useDay();
  const [asking, setAsking] = useState(false);
  if (asking || state === "pending") {
    return <p className="notice" role="status">The coach is writing today's plan. This can take a couple of minutes; you can leave this page.</p>;
  }
  return (
    <section className="notice">
      <h2>{state === "failed" ? "The plan didn't finish" : "No plan for today yet"}</h2>
      <p>
        {state === "failed"
          ? "The coach couldn't write today's plan. Nothing you logged was lost."
          : "Plans are normally written at the end of the nightly debrief. You can ask for one now."}
      </p>
      <button
        className="primary"
        onClick={async () => {
          setAsking(true);
          await run((s, date) => s.makePlan(date));
          setAsking(false);
        }}
      >
        {state === "failed" ? "Try again" : "Plan my day"}
      </button>
    </section>
  );
}

/** Everything about one quest, for the tap that means "tell me more" rather than "done". */
function QuestCard({ quest, plan, onClose, onStart, onFinish, onLetGo }: {
  quest: Quest; plan: Plan;
  onClose: () => void; onStart: () => void; onFinish: () => void; onLetGo: () => void;
}) {
  const letGo = quest.done && !quest.doneAt;
  return (
    <Sheet title={quest.title} className="quest-card" onClose={onClose}>
      <p className="quest-when">
        {formatTime(quest.time)} · {areaNames[quest.area]}
        {quest.minutes ? ` · about ${feels(quest.minutes)}` : ""}
        {quest.done ? (letGo ? " · let go" : " · done") : ""}
      </p>
      {quest.why && <p className="why">{quest.why}</p>}
      {quest.detail && <p>{quest.detail}</p>}
      <p className="first-step"><strong>Start with</strong> {firstStep(quest)}</p>
      {!quest.done && (
        <div className="quest-actions">
          <button className="primary" onClick={onStart}>Start, 2 min</button>
          <button className="quiet" onClick={onFinish}>Mark it done</button>
          {/* Letting go is a choice, not a failure: the app never counts it against him. */}
          <button className="link" onClick={onLetGo}>Let it go today</button>
        </div>
      )}
      {plan.focus && <p className="muted">Today's focus: {plan.focus}</p>}
    </Sheet>
  );
}
