import { useCallback, useEffect, useRef, useState } from "react";
import { soundsLikeCrisis } from "../../../shared/mind.ts";
import type { Item, Mission, Talk as TalkRecord } from "../../../shared/schema.ts";
import { tonightTopic } from "../../../shared/world.ts";
import { aiStatus, connectClaude, connectDirect, disconnectClaude, SERVER_URL, wakeModel, type AiStatus, type Tier } from "../ai/bridge.ts";
import { readMine, writeMine } from "../data/mine.ts";
import { syncState } from "../data/sync.ts";
import { remember, reply } from "../ai/mind.ts";
import { Icon } from "../components/Icon.tsx";
import { Orb } from "../components/Orb.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { useDay } from "../data/DayContext.tsx";
import { useShell, type TalkRequest } from "../shell.tsx";

type Message = TalkRecord["messages"][number];
interface Found { after: number; topics: { name: string; remove: () => void }[]; missions: Mission[]; people: string[] }

const TIER = "brain";
const tiers = [["local", "This computer"], ["cloud", "Cloud"]] as const;

const isEvening = () => { const h = new Date().getHours(); return h >= 18 || h < 4; };

/** Stays mounted while closed, so a reply or a thought in progress isn't lost. */
export function Talk({ request, onClose }: { request: TalkRequest | null; onClose: () => void }) {
  const { day, save, remove } = useDay();
  const { showMission } = useShell();
  const [status, setStatus] = useState<AiStatus | null | "checking">("checking");
  const [secret, setSecret] = useState<Message[] | null>(null);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"resting" | "searching" | "thinking" | "noticing">("resting");
  const [live, setLive] = useState("");
  const [searching, setSearching] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [problem, setProblem] = useState("");
  const [crisis, setCrisis] = useState(false);
  // Fast and Smart were one model under two names. Anyone who picked either gets the one.
  const [choice, setChoice] = useState<Exclude<Tier, "basic">>(() => {
    const saved = readMine(TIER, "life-optimizer:brain");
    return saved === "cloud" ? "cloud" : "local";
  });
  const latest = useRef({ day, save });
  latest.current = { day, save };
  const job = useRef<AbortController | null>(null);
  const unread = useRef<{ said: string[]; asked?: string }>({ said: [] });
  const end = useRef<HTMLDivElement>(null);
  const open = request !== null;
  const offRecord = secret !== null;
  const messages = secret ?? day.talk?.messages ?? [];
  const tonight = tonightTopic(day.insights, day.date);

  // With no model in reach, a small set of rules answers, and the screen says so.
  const connected = status !== "checking" && status !== null && status.ready;
  const tier: Tier = choice === "cloud" && status !== "checking" && status?.cloudReady ? "cloud" : connected && status.onlyClaude ? "cloud" : !connected ? "basic" : choice === "cloud" ? "local" : choice;

  const check = useCallback(() => {
    setStatus("checking");
    void aiStatus().then((s) => { setStatus(s); if (s?.ready && !s.onlyClaude) void wakeModel(); });
  }, []);

  const begin = useCallback(() => {
    const { day: d, save: put } = latest.current;
    const t = tonightTopic(d.insights, d.date);
    void put({
      kind: "talk", date: d.date, topic: t.topic.slice(0, 60), ...(t.insightId ? { insightId: t.insightId } : {}),
      messages: [...(d.talk?.messages ?? []), { role: "ai" as const, text: t.opener }].slice(-120),
    });
  }, []);

  useEffect(() => {
    if (!request) return;
    check();
    if (request.draft) setText(request.draft);
    const started = latest.current.day.talk?.topic;
    if (!started && (request.tonight || (isEvening() && !request.draft && !latest.current.day.talk))) begin();
  }, [request, check, begin]);

  useEffect(() => void end.current?.scrollIntoView({ block: "end" }), [messages.length, live, phase, found, open]);
  useEffect(() => () => job.current?.abort(), []);

  /** Off the record keeps messages in this tab only, and nothing is noticed. */
  function toggleRecord() {
    job.current?.abort();
    setPhase("resting");
    setLive("");
    setCrisis(false);
    setSecret(offRecord ? null : []);
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const said = text.trim().slice(0, 4000);
    if (!said || phase === "searching" || phase === "thinking") return;
    setText("");
    setProblem("");
    if (soundsLikeCrisis(said)) {
      // The game steps aside. Nothing is stored, noticed or answered by the model.
      job.current?.abort();
      setPhase("resting");
      setCrisis(true);
      return;
    }
    setCrisis(false);
    job.current?.abort();
    const control = (job.current = new AbortController());
    const asked = messages.findLast((m) => m.role === "ai")?.text;
    const history: Message[] = [...messages, { role: "me", text: said }];
    const keep = (next: Message[]) => {
      if (offRecord) return setSecret(next.slice(-120));
      const { day: d, save: put } = latest.current;
      void put({ ...(d.talk ?? { kind: "talk", date: d.date }), messages: next.slice(-120) } as TalkRecord);
    };
    keep(history);
    if (!offRecord) {
      unread.current = { said: [...unread.current.said, said], asked: unread.current.asked ?? asked };
      const { day: d, save: put } = latest.current;
      const about = d.insights.find((i) => i.id === d.talk?.insightId);
      if (about && about.lastTalked !== d.date) void put({ ...about, lastTalked: d.date });
    }
    try {
      setPhase("thinking");
      const answer = await reply(latest.current.day, history, offRecord ? undefined : day.talk?.topic, {
        search: (what) => { setSearching(what); setPhase("searching"); },
        text: (soFar) => { setPhase("thinking"); setLive(soFar); },
        // Off the record means off the record: nothing it hears there may write to his life.
      }, control.signal, tier, offRecord ? undefined : { save: latest.current.save, remove });
      setLive("");
      setSearching("");
      keep([...history, answer.message]);
      if (offRecord) return setPhase("resting");
      await read(history.length, answer.asked, control.signal);
    } catch (e) {
      if (control.signal.aborted) return;
      setLive("");
      setPhase("resting");
      setProblem(e instanceof Error ? e.message : "That didn't work");
    }
  }

  /** Looks for what matters in what he said. If it fails, the words wait for next time. */
  async function read(after: number, askedAbout: string[], signal: AbortSignal) {
    setPhase("noticing");
    const { said, asked } = unread.current;
    const { day: d, save: put } = latest.current;
    const growth = await remember(d, said.join("\n"), asked, askedAbout, tier, signal, tier === "cloud" && !offRecord);
    unread.current = { said: [] };
    for (const item of growth.items) void put(item);
    const before = new Map<string, Item>(d.insights.map((i) => [i.id, i]));
    if (growth.insights.length || growth.missions.length || growth.people.length) {
      setFound((f) => [...f, {
        after, missions: growth.missions,
        topics: growth.insights.map((i) => ({
          name: i.topic,
          remove: () => {
            const old = before.get(i.id);
            void (old ? put(old) : remove(i));
            for (const m of growth.missions) if (m.insightId === i.id) void remove(m);
            setFound((all) => all.map((x) => ({ ...x, topics: x.topics.filter((t) => t.name !== i.topic), missions: x.missions.filter((m) => m.insightId !== i.id) })));
          },
        })),
        people: growth.people,
      }]);
    }
    setPhase("resting");
  }

  if (!open) return null;
  const energy = { resting: messages.length ? 0.12 : 0.25, searching: 0.75, thinking: 1, noticing: 0.45 }[phase];
  return (
    <Sheet label="Talk" className={`talk ${offRecord ? "secret" : ""}`} onClose={onClose}>
      <div className="talk-head">
        <Orb size={132} energy={energy} />
        <p className="talk-state" role="status">
          {phase === "searching" ? `Looking up “${searching}”` : phase === "thinking" ? "Thinking" : phase === "noticing" ? "Taking that in" : offRecord ? "Off the record. Nothing here is kept." : day.talk?.topic ? `On my mind: ${day.talk.topic.toLowerCase()}` : "I'm listening"}
        </p>
        <button className="quiet record" onClick={toggleRecord} aria-pressed={offRecord}>
          <Icon name={offRecord ? "eyeOff" : "eye"} size={18} /> {offRecord ? "Off the record" : "On the record"}
        </button>
        <div className="brain-tier" role="group" aria-label="Brain">
          {status !== "checking" && tier === "basic"
            ? <span className="tier-note">Simple brain. No AI model is connected here.</span>
            : status !== "checking" && status?.onlyClaude
            ? <span className="tier-note">Claude is connected. Your account is on it, so this phone and your laptop are the same life.{syncState.trouble ? ` ${syncState.trouble}` : ""} <button className="link" onClick={() => { disconnectClaude(); check(); }}>Disconnect</button></span>
            : tiers.map(([id, name]) => (
              <button key={id} className={choice === id ? "tier-btn active" : "tier-btn"} aria-pressed={choice === id}
                onClick={() => { setChoice(id); writeMine(TIER, id); }}>{name}</button>
            ))}
        </div>
        {connected && !status.onlyClaude && <p className="tier-note">{
          choice === "cloud"
            ? (status.claude ? "Claude, through your own server. It can change things, not just talk about them."
              : status.cloudReady ? "Your messages go to the cloud service you set up."
              : "Needs a key in frontend/.env.local. Running on this computer until then.")
            : "A small model on your own machine. Free and private, and it stays on this computer. No tools and no memory of its own."
        }</p>}
      </div>

      <div className="talk-log">
        {!messages.length && !offRecord && (
          <div className="starter">
            <p>Tell me anything. What matters to you will start showing up on your map.</p>
            <button className="quiet" onClick={begin}>Talk about {tonight.topic.toLowerCase()}</button>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`line ${m.role}`}>
            <p>{m.text}</p>
            {m.searched && (
              <p className="sources">
                {m.sources?.length ? "Looked up" : "Looked for, and found nothing on"} “{m.searched}”
                {m.sources?.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}
              </p>
            )}
            {found.filter((f) => f.after === i + 1 && !offRecord).map((f, n) => (
              <div key={n} className="noticed">
                {f.topics.map((t) => (
                  <span key={t.name} className="spore">Noticed: {t.name}<button onClick={t.remove} aria-label={`Forget ${t.name}`}><Icon name="close" size={14} /></button></span>
                ))}
                {f.people.map((p) => <span key={p} className="spore person">{p}</span>)}
                {f.missions.map((mission) => (
                  <button key={mission.id} className="sprout" onClick={() => showMission(mission.id)}>
                    <span>Growing on your map</span><strong>{mission.title}</strong>
                  </button>
                ))}
              </div>
            ))}
          </div>
        ))}
        {live && <div className="line ai"><p>{live}</p></div>}
        {crisis && (
          <div className="care" role="alert">
            <h3>I want you to be safe first</h3>
            <p>If you might hurt yourself, please reach a person now. In the US, call or text <a href="tel:988">988</a>, any time, for free. If you are in immediate danger, call 911.</p>
            <p>If there's someone you trust nearby, tell them what you just told me. I didn't save it.</p>
            <p><a href="https://findahelpline.com" target="_blank" rel="noreferrer">Help lines in other countries</a></p>
          </div>
        )}
        {problem && <p className="notice error" role="alert">{problem}. Your message is kept.</p>}
        <div ref={end} />
      </div>

      <div className="talk-foot">
        {status !== "checking" && !status?.claude && <ConnectClaude onDone={() => { setChoice("cloud"); writeMine(TIER, "cloud"); check(); }} />}
        {status !== "checking" && tier === "basic" && <Connect status={status} onDone={check} />}
        <form className="talk-form" onSubmit={send}>
          <label className="sr-only" htmlFor="say">Say something</label>
          <textarea
            id="say" rows={1} value={text} maxLength={4000} data-first placeholder="Say anything"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }}
          />
          <button className="send" aria-label="Send" disabled={!text.trim() || status === "checking" || phase === "searching" || phase === "thinking"}><Icon name="send" /></button>
        </form>
      </div>
    </Sheet>
  );
}

/** Claude, reached through the server in worker/. Works on any device, phone included. */
function ConnectClaude({ onDone }: { onDone: () => void }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try { await connectClaude(SERVER_URL || String(form.get("address")), String(form.get("passcode"))); onDone(); }
    catch (e) { setProblem(e instanceof TypeError ? "That isn't a web address" : e instanceof Error ? e.message : "That didn't work"); }
    setBusy(false);
  };
  return (
    <details className="connect">
      <summary>Connect Claude</summary>
      <p>What you say here, and your goals, plan, food, weight, sleep and people, go to Claude through your own server so it can answer you. Photos and your address don't.</p>
      <form className="stack" onSubmit={submit}>
        {!SERVER_URL && <label>Server address<input name="address" type="url" required placeholder="https://" autoCapitalize="none" /></label>}
        <label>Passcode<input name="passcode" type="password" required autoComplete="off" /></label>
        <button className="quiet" disabled={busy}>{busy ? "Connecting…" : "Connect"}</button>
      </form>
      {problem && <p role="alert" className="field-error">{problem}</p>}
    </details>
  );
}

/** The way to a real model from wherever this page is open. */
function Connect({ status, onDone }: { status: AiStatus | null; onDone: () => void }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  // Sniffing the user agent alone misses plenty of phones, so a device whose main input
  // is a finger counts too: nothing that takes a trackpad reports a coarse pointer.
  const onPhone = /iPhone|iPad|Android/.test(navigator.userAgent) || matchMedia("(pointer: coarse)").matches;
  // A phone cannot run a local model at all, so whether Ollama is up is not news there.
  // This check used to come after the message, so a phone was told that Ollama wasn't
  // running on this Mac, which is two kinds of wrong at once.
  if (onPhone) return null;
  if (status) {
    return <p className="tier-note">{status.running ? "Ollama is running, but the model isn't installed." : "Ollama isn't running on this computer."} <button className="link" onClick={onDone}>Try again</button></p>;
  }
  return (
    <details className="connect">
      <summary>Connect the AI on this computer</summary>
      <p>If Ollama runs here, this page can use it. Nothing is sent anywhere else. Allow this site once in a terminal, then restart Ollama:</p>
      <code>launchctl setenv OLLAMA_ORIGINS "{location.origin}"</code>
      <button className="quiet" disabled={busy} onClick={async () => {
        setBusy(true);
        setProblem("");
        try { await connectDirect(); onDone(); } catch { setProblem("I couldn't reach Ollama from this page. Check that it's running and allows this site."); }
        setBusy(false);
      }}>{busy ? "Connecting…" : "Connect"}</button>
      {problem && <p role="alert" className="field-error">{problem}</p>}
    </details>
  );
}
