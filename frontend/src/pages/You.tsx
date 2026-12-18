import { useState } from "react";
import { blank, record } from "../../../shared/done.ts";
import { factLine, forgetFact, forgetPerson, toYou, yourBlockNames } from "../../../shared/memory.ts";
import { coreBlocks } from "../../../shared/lists.ts";
import type { Insight, Person } from "../../../shared/schema.ts";
import { allSections, hoursSince, matters, orbit, slug, strength } from "../../../shared/world.ts";
import { Sheet } from "../components/Sheet.tsx";
import { hasTemporaryPassword } from "../data/accounts.ts";
import { useDay } from "../data/DayContext.tsx";
import { monthYear, shortDate, through } from "../lib/dates.ts";
import { addDays } from "../../../shared/logic.ts";
import { becoming } from "../../../shared/becoming.ts";
import { Proof } from "../components/Proof.tsx";
import { useShell } from "../shell.tsx";

export function You() {
  const { day, save } = useDay();
  const { openTalk, account } = useShell();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const person = day.people.find((p) => p.id === open);
  const beliefs = day.insights.filter((i) => i.verdict !== "wrong").sort((a, b) => strength(b) - strength(a));

  const add = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name")).trim().slice(0, 60);
    const id = slug(name) || `person-${Date.now().toString(36)}`;
    if (name && !day.people.some((p) => p.id === id)) void save({ kind: "person", id, name, time: [], goingOn: [] });
    setAdding(false);
  };

  return (
    <>
      <header className="page-head"><h1>{day.profile?.name || "You"}</h1></header>
      {account && hasTemporaryPassword(account.id) && <p className="notice unread">This account still has its temporary password. <a href="#/settings">Choose your own</a></p>}

      <Becoming />

      <Read />

      <section>
        <div className="row between baseline">
          <h2>What I think I know</h2>
          {beliefs.length > 0 && <p className="muted">{beliefs.length} to check</p>}
        </div>
        {beliefs.length ? <ul className="beliefs">{beliefs.map((i) => <Belief key={i.id} insight={i} />)}</ul>
          : <p className="muted">I haven't worked anything out about you yet. Talk to me for a few days and what I conclude lands here, where you can tell me I'm wrong.</p>}
      </section>

      <section>
        <h2>Your orbit</h2>
        <p className="muted">Closer means more time together lately. It only knows what you tell it.</p>
        <div className="orbit">
          <svg viewBox="-100 -100 200 200" aria-hidden="true"><circle r="34" /><circle r="62" /><circle r="90" /></svg>
          <span className="me">You</span>
          {day.people.map((p, i) => {
            const far = 34 + orbit(p, day.date) * 56;
            const angle = i * 2.4 - 1;
            return (
              <button key={p.id} onClick={() => setOpen(p.id)} className={orbit(p, day.date) > 0.95 ? "distant" : ""}
                style={{ left: `${50 + Math.cos(angle) * far / 2}%`, top: `${50 + Math.sin(angle) * far / 2}%` }}>{p.name}</button>
            );
          })}
        </div>
        {adding ? (
          <form className="inline-form" onSubmit={add}>
            <label>Name or nickname<input name="name" required maxLength={60} autoFocus /></label>
            <button className="primary">Add</button>
            <button type="button" className="quiet" onClick={() => setAdding(false)}>Cancel</button>
          </form>
        ) : (
          <div className="actions">
            <button className="quiet" onClick={() => setAdding(true)}>Add someone</button>
            <button className="quiet" onClick={() => openTalk({ draft: "Today I spent time with " })}>Tell me who you saw</button>
          </div>
        )}
      </section>

      <Remembered />

      <Done />

      <section>
        <h2>Your build</h2>
        <div className="doors">
          <a href="#/body">Body<span>Weight, photos, targets</span></a>
          <a href="#/goals">Goals<span>Who you're becoming</span></a>
          <a href="#/food">Food<span>Scan and log</span></a>
          <a href="#/mentality">Reading<span>Faith and science</span></a>
          <a href="#/settings">Settings<span>Account, Apple Health, how far to push</span></a>
        </div>
      </section>
      {person && <PersonSheet person={person} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * The whole app is pointed at one sentence: the kind of person he said he wanted to be a
 * year from now. It was sitting behind a link on another page, which left this one
 * reading as a stats profile rather than as the thing the app is actually for. It opens
 * the page now, with the span of the year beneath it, and the AI's own read of him
 * directly below, so the claim and the evidence for it sit together.
 */
function Becoming() {
  const { day } = useDay();
  const { openTalk } = useShell();
  const profile = day.profile;
  const said = becoming(day)?.statement ?? "";

  if (!profile || !said) {
    return (
      <section className="becoming blank">
        <h2>Who you{"'"}re becoming</h2>
        <p>This is the sentence the rest of the app answers to, and it{"'"}s empty. Tell me the kind of person you want to be a year from now, in your own words.</p>
        <button className="primary" onClick={() => openTalk({ draft: "In a year I want to be someone who " })}>Write it</button>
      </section>
    );
  }

  // identityDate is the date he's aiming at, so the year he gave himself runs back from it.
  const to = profile.identityDate;
  const from = to ? addDays(to, -365) : day.date;
  return (
    <section className="becoming">
      <h2 className="sr-only">Who you{"'"}re becoming</h2>
      <p className="statement">{said}</p>
      {to && (
        <div className="horizon">
          <span>{monthYear(from)}</span>
          <div className="span" role="img" aria-label={`Today sits between ${monthYear(from)} and ${monthYear(to)}`}>
            <i style={{ left: `${through(from, to, day.date) * 100}%` }} />
          </div>
          <span>{monthYear(to)}</span>
        </div>
      )}
      <Proof />
    </section>
  );
}

/**
 * The notes the AI writes about him, in its own words, at the top where he'll actually
 * read them. They're the one thing on this page he didn't write, so they're marked as
 * another voice rather than set in the same grey as everything else.
 */
function Read() {
  const { day, save } = useDay();
  const { openTalk, say } = useShell();
  const { core } = day.memory;
  const rest = coreBlocks.filter((b) => b !== "about" && core[b]);
  const clear = (b: (typeof coreBlocks)[number]) => {
    const before = day.memory;
    void save({ ...day.memory, core: { ...core, [b]: "" } });
    say("Note cleared.", () => void save(before));
  };
  if (!core.about && !rest.length) {
    return (
      <section className="read blank">
        <h2>What I'd say about you</h2>
        <p>Nothing yet, because we haven't talked. Tell me something true and I'll start keeping notes, here, where you can read and change them.</p>
        <button className="primary" onClick={() => openTalk({})}>Tell me something</button>
      </section>
    );
  }
  return (
    <section className="read">
      <h2>What I'd say about you</h2>
      {core.about && (
        <div className="read-main">
          <p>{core.about}</p>
          {/* Clearing a note is rare and undoable, so it stays out of the way of reading it. */}
          <button className="erase" onClick={() => clear("about")}>Clear<span className="sr-only"> what I{"'"}d say about you</span></button>
        </div>
      )}
      {rest.length > 0 && (
        <dl className="read-rest">
          {rest.map((b) => (
            <div key={b}>
              <dt>{yourBlockNames[b]}</dt>
              <dd>
                <span>{core[b]}</span>
                <button className="erase" onClick={() => clear(b)}>Clear<span className="sr-only"> {yourBlockNames[b].toLowerCase()}</span></button>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** His own words, kept where he can take any of them back. */
function Remembered() {
  const { day, save } = useDay();
  const { say } = useShell();
  const { facts } = day.memory;
  const put = (memory: typeof day.memory, text: string) => { const before = day.memory; void save(memory); say(text, () => void save(before)); };
  return (
    <section>
      <h2>What you{"'"}ve told me</h2>
      {!facts.length && <p className="muted">Nothing yet. Anything you tell me is kept here, and you can take any of it back.</p>}
      {facts.length > 0 && (
        <details>
          <summary>{facts.length} {facts.length === 1 ? "thing" : "things"} you told me</summary>
          <ul className="rows">{[...facts].reverse().slice(0, 60).map((f) => (
            <li key={f.id}><div className="row-main"><strong>{toYou(factLine(f))}</strong><span className="muted">{shortDate(f.lastSeen)}</span></div>
              <button className="quiet" onClick={() => put(forgetFact(day.memory, f.id), "Forgotten.")}>Forget<span className="sr-only"> {factLine(f)}</span></button></li>
          ))}</ul>
        </details>
      )}
    </section>
  );
}

const closenessNames = { light: "Mentioned", medium: "Spend time together", deep: "Close" } as const;

function Belief({ insight: i }: { insight: Insight }) {
  const { day, save, remove } = useDay();
  const { say } = useShell();
  const section = allSections(day.sections).find((s) => s.id === i.section);
  const days = new Set(i.evidence.map((e) => e.date)).size;
  // "Wrong" and "Forget" also clear what grew from the belief, unless he already did it.
  const grown = day.missions.filter((m) => m.insightId === i.id && m.state !== "done");
  const restore = () => { void save(i); for (const m of grown) void save(m); };
  return (
    <li style={{ "--c": section?.color ?? "#5ff0d0" } as React.CSSProperties}>
      <p className="tag">{i.topic}{matters(i) ? "" : ", still a guess"}</p>
      <p className="statement">{i.statement}</p>
      <details>
        <summary>You said it on {days} {days === 1 ? "day" : "days"}</summary>
        <ul>{i.evidence.map((e, n) => <li key={n}>“{e.quote}” <span className="muted">{shortDate(e.date)}</span></li>)}</ul>
      </details>
      <div className="actions">
        {i.verdict === "right" ? <span className="muted">You confirmed this.</span> : <button className="quiet" onClick={() => void save({ ...i, verdict: "right" })}>Right</button>}
        <button className="quiet" onClick={() => {
          void save({ ...i, verdict: "wrong" });
          for (const m of grown) void save({ ...m, state: "never" });
          say("Okay, I had that wrong.", restore);
        }}>Wrong</button>
        <button className="quiet" onClick={() => {
          void remove(i);
          for (const m of grown) void remove(m);
          say(`Forgot about ${i.topic.toLowerCase()}.`, restore);
        }}>Forget</button>
      </div>
    </li>
  );
}

function PersonSheet({ person: p, onClose }: { person: Person; onClose: () => void }) {
  const { day, save, remove } = useDay();
  const { say } = useShell();
  const week = hoursSince(p, day.date, 7), month = hoursSince(p, day.date, 28);
  const add = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const hours = Number(data.get("hours")), text = String(data.get("news")).trim().slice(0, 300);
    if (!hours && !text) return;
    void save({
      ...p,
      time: hours > 0 ? [...p.time, { date: day.date, hours: Math.min(24, hours) }].slice(-400) : p.time,
      goingOn: text ? [...p.goingOn, { date: day.date, text }].slice(-40) : p.goingOn,
    });
    event.currentTarget.reset();
  };
  return (
    <Sheet title={p.name} onClose={onClose}>
      <label>Who they are to you
        <input defaultValue={p.intro} maxLength={300} placeholder="Cousin, best friend, coach" onBlur={(e) => { const intro = e.target.value.trim(); if (intro !== (p.intro ?? "")) void save({ ...p, intro: intro || undefined }); }} />
      </label>
      <p className="tag">{closenessNames[p.closeness ?? "light"]}</p>
      <p className="hours"><strong>{week}</strong> {week === 1 ? "hour" : "hours"} together this week, {month} in the last four.</p>
      <h3>What's going on</h3>
      {p.goingOn.length ? (
        <ul className="rows">{[...p.goingOn].reverse().slice(0, 8).map((g, n) => (
          <li key={n}><div className="row-main"><strong>{g.text}</strong><span className="muted">{shortDate(g.date)}</span></div>
            <button className="quiet" onClick={() => void save({ ...p, goingOn: p.goingOn.filter((x) => x !== g) })}>Clear<span className="sr-only"> {g.text}</span></button></li>
        ))}</ul>
      ) : <p className="muted">Nothing yet.</p>}
      <form className="stack" onSubmit={add}>
        <div className="grid-2">
          <label>Hours today<input name="hours" type="number" inputMode="decimal" min="0" max="24" step="0.25" /></label>
          <label>Something new with them<input name="news" maxLength={300} /></label>
        </div>
        <div className="actions">
          <button className="primary">Save</button>
          <button type="button" className="link" onClick={() => {
            const before = day.memory;
            void remove(p);
            void save(forgetPerson(day.memory, p.name));
            say(`Removed ${p.name}, and what I knew about them.`, () => { void save(p); void save(before); });
            onClose();
          }}>Remove {p.name}</button>
        </div>
      </form>
    </Sheet>
  );
}

const areaNames: Record<string, string> = { body: "Body", mind: "Mind", work: "Work", people: "People", faith: "Faith" };

/**
 * The record of what he actually did. No streaks: one missed day shouldn't read as a
 * failure, and a broken streak is the most common reason people stop opening these apps.
 * Counts, not percentages, because "eleven things" lands and "40% complete" doesn't.
 */
function Done() {
  const { day } = useDay();
  const r = record(day);
  if (blank(r)) {
    return (
      <section>
        <h2>What you{"'"}ve done</h2>
        <p className="muted">Nothing finished yet. Everything you tick off lands here, and it only ever goes up.</p>
      </section>
    );
  }
  return (
    <section className="done">
      <h2>What you{"'"}ve done</h2>
      <ul className="tally">
        <li><strong>{r.quests}</strong><span>{r.quests === 1 ? "thing finished" : "things finished"}</span></li>
        <li><strong>{r.showedUp}</strong><span>{r.showedUp === 1 ? "day you showed up" : "days you showed up"}</span></li>
        <li><strong>{r.went.length}</strong><span>{r.went.length === 1 ? "place you went" : "places you went"}</span></li>
      </ul>
      <p className="muted">
        Level {r.level}{r.thisWeek ? `, and ${r.thisWeek} of it this week` : ""}
        {r.since ? `. Counting since ${shortDate(r.since)}.` : "."}
      </p>
      {r.goals.length > 0 && (
        <>
          <h3>Goals you finished</h3>
          <ul className="rows">{r.goals.map((g) => (
            <li key={g.title}><div className="row-main"><strong>{g.title}</strong><span className="muted">{areaNames[g.area] ?? g.area}</span></div></li>
          ))}</ul>
        </>
      )}
      {r.went.length > 0 && (
        <details>
          <summary>Where you actually went</summary>
          <ul className="rows">{r.went.map((m) => (
            <li key={`${m.title}${m.date}`}><div className="row-main"><strong>{m.title}</strong><span className="muted">{[m.place, shortDate(m.date)].filter(Boolean).join(" · ")}</span></div></li>
          ))}</ul>
        </details>
      )}
    </section>
  );
}
