import { useEffect, useRef, useState, type FormEvent } from "react";
import { jobState, totals } from "../../../shared/logic.ts";
import { tonightTopic } from "../../../shared/world.ts";
import type { Answer, Debrief as DebriefRecord } from "../../../shared/schema.ts";
import { mineKey } from "../data/mine.ts";
import { DemoTag } from "../components/ui.tsx";
import { useDay } from "../data/DayContext.tsx";
import { formatStamp, formatTime } from "../lib/dates.ts";
import { useShell } from "../shell.tsx";

const questions = [
  "How did training go, and how does your body feel?",
  "Did you eat or drink anything you didn't log?",
  "What did today's reading make you think about?",
  "What went well today, and what got in the way?",
  "Is anything fixed tomorrow that I need to plan around?",
];

export function DebriefReply({ debrief }: { debrief: DebriefRecord }) {
  return (
    <>
      <p className="reply">{debrief.response} <DemoTag show={debrief.demo} /></p>
      {debrief.adjustments && debrief.adjustments.length > 0 && (
        <>
          <h3>What changes because of it</h3>
          <ul>{debrief.adjustments.map((a) => <li key={a}>{a}</li>)}</ul>
        </>
      )}
    </>
  );
}

/** Half-finished answers survive a closed tab. Cleared once the reply is in. */
function useDraft(date: string) {
  // Half-written answers are as private as finished ones.
  const key = mineKey(`debrief-draft:${date}`);
  const [answers, setAnswers] = useState<Answer[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; }
  });
  return [
    answers,
    (next: Answer[]) => {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setAnswers(next);
    },
  ] as const;
}

export function Debrief() {
  const { day, run, save } = useDay();
  const { debrief, nextPlan } = day;
  const [answers, setAnswers] = useDraft(day.date);
  const [sending, setSending] = useState(false);
  const [redo, setRedo] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const state = debrief && jobState(debrief);
  const finished = state === "ready" && !redo;
  const waiting = sending || (state === "pending" && !redo);
  const shown = debrief && !redo ? debrief.answers : answers;

  useEffect(() => {
    if (shown.length || waiting) end.current?.scrollIntoView({ block: "nearest" });
  }, [shown.length, waiting]);

  async function send(all: Answer[]) {
    setSending(true);
    if (await run((s, date) => s.startDebrief(date, all))) {
      setAnswers([]);
      setRedo(false);
    }
    setSending(false);
  }

  function answer(text: string) {
    const next = [...answers, { question: questions[answers.length]!, answer: text }];
    setAnswers(next);
    if (next.length === questions.length) void send(next);
  }

  return (
    <>
      <header className="page-head"><h1>Debrief</h1></header>
      <TonightCard />
      <div className="chat">
        <Summary />
        {shown.map((a) => (
          <div key={a.question} className="exchange">
            <p className="bubble coach">{a.question}</p>
            <p className="bubble me">{a.answer}</p>
          </div>
        ))}

        {waiting && <p className="bubble coach" role="status">Reading your day and writing tomorrow… This can take a couple of minutes.</p>}

        {!waiting && !finished && state === "failed" && !redo && (
          <div className="notice error" role="alert">
            <p>{debrief!.error ?? "The coach didn't finish. Your answers are saved."}</p>
            <button className="primary" onClick={() => void send(debrief!.answers)}>Send again</button>
          </div>
        )}

        {!waiting && (!debrief || redo) && answers.length < questions.length && (
          <AnswerForm key={answers.length} question={questions[answers.length]!} step={answers.length} onAnswer={answer} />
        )}
        {!waiting && (!debrief || redo) && answers.length === questions.length && (
          <button className="primary" onClick={() => void send(answers)}>Send to the coach</button>
        )}

        {finished && (
          <>
            <div className="bubble coach"><DebriefReply debrief={debrief!} /></div>
            {debrief!.acknowledgedAt ? (
              <p className="muted">You confirmed reading this at {formatStamp(debrief!.acknowledgedAt)}.</p>
            ) : (
              <button className="primary" onClick={() => void save({ ...debrief!, acknowledgedAt: new Date().toISOString() })}>
                I've read this debrief
              </button>
            )}
          </>
        )}
        <div ref={end} />
      </div>

      {finished && nextPlan && jobState(nextPlan) === "ready" && (
        <section>
          <h2>Tomorrow <DemoTag show={nextPlan.demo} /></h2>
          <p>{nextPlan.focus}</p>
          <ol className="preview">
            {nextPlan.quests.map((q) => (
              <li key={q.id}><time dateTime={q.time}>{formatTime(q.time)}</time>{q.title}</li>
            ))}
          </ol>
          <button className="link" onClick={() => setRedo(true)}>Redo tonight's debrief</button>
        </section>
      )}
    </>
  );
}

/** The real conversation comes first. The questions below close out the day's numbers. */
function TonightCard() {
  const { day } = useDay();
  const { openTalk } = useShell();
  const topic = tonightTopic(day.insights, day.date);
  const talked = day.talk?.topic && day.talk.messages.some((m) => m.role === "me");
  return (
    <div className="tonight">
      <p className="tag">{talked ? "We talked tonight" : "Tonight"}</p>
      <h2>{talked ? `About ${day.talk!.topic!.toLowerCase()}` : `I want to talk about ${topic.topic.toLowerCase()}`}</h2>
      {!talked && <p>{topic.why}</p>}
      <div className="actions"><button className="primary" onClick={() => openTalk({ tonight: true })}>{talked ? "Keep talking" : "Talk about it"}</button></div>
    </div>
  );
}

function Summary() {
  const { day } = useDay();
  const eaten = totals(day.foods);
  const quests = day.plan?.quests ?? [];
  const weight = day.weights.find((w) => w.date === day.date);
  const rows: [string, string][] = [
    ["Quests done", quests.length ? `${quests.filter((q) => q.done).length} of ${quests.length}` : "No plan today"],
    ["Calories", day.foods.length ? eaten.calories.toLocaleString("en-US") : "Nothing logged"],
    ["Sugar", day.foods.length ? `${eaten.sugar} g` : "Nothing logged"],
    ["Protein", day.foods.length ? `${eaten.protein} g` : "Nothing logged"],
    ["Weight", weight ? `${weight.lb} lb` : "Not logged today"],
    ["Reading", day.reflection?.acknowledgedAt ? "Read" : "Not confirmed"],
  ];
  return (
    <div className="bubble coach">
      <p>Here's what I have for today. Fix anything that's wrong before we start.</p>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}

function AnswerForm({ question, step, onAnswer }: { question: string; step: number; onAnswer: (text: string) => void }) {
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) onAnswer(text.trim());
  };
  return (
    <form className="exchange" onSubmit={submit}>
      <label htmlFor="answer" className="bubble coach">{question}</label>
      <textarea id="answer" rows={3} maxLength={4000} value={text} autoFocus={step > 0} onChange={(e) => setText(e.target.value)} />
      <div className="actions">
        <button className="primary" disabled={!text.trim()}>{step === questions.length - 1 ? "Send to the coach" : "Answer"}</button>
        <button type="button" className="quiet" onClick={() => onAnswer("(skipped)")}>Skip</button>
        <span className="muted">{step + 1} of {questions.length}</span>
      </div>
    </form>
  );
}
