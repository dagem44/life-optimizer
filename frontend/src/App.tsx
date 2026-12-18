import Lenis from "lenis";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { blankProfile, isDemo, jobState } from "../../shared/logic.ts";
import { Capture } from "./components/Capture.tsx";
import { Icon, type IconName } from "./components/Icon.tsx";
import type { Account } from "./data/accounts.ts";
import { DayProvider, useDay } from "./data/DayContext.tsx";
import type { Store } from "./data/store.ts";
import { orbPulse } from "./lib/anim.ts";
import { Body } from "./pages/Body.tsx";
import { Debrief } from "./pages/Debrief.tsx";
import { Food } from "./pages/Food.tsx";
import { Goals } from "./pages/Goals.tsx";
import { Mentality } from "./pages/Mentality.tsx";
import { Settings } from "./pages/Settings.tsx";
import { Today } from "./pages/Today.tsx";
import { You } from "./pages/You.tsx";
import { ShellContext, ToastView, type ShellValue, type TalkRequest, type Toast } from "./shell.tsx";
import { Talk } from "./talk/Talk.tsx";
import { useSync } from "./health/useSync.ts";
import { calm } from "./three/human.ts";

// 3D and the map load after the instruction, never before it.
const Room = lazy(() => import("./room/Room.tsx").then((m) => ({ default: m.Room })));
const World = lazy(() => import("./world/World.tsx").then((m) => ({ default: m.World })));

const tabs: [string, string, IconName][] = [["room", "Room", "room"], ["world", "World", "world"], ["day", "Day", "day"], ["you", "You", "you"]];
/** Ordinary scrolling pages, and the tab each one belongs to. */
const pages: Record<string, [string, ComponentType]> = {
  day: ["day", Today], debrief: ["day", Debrief], food: ["day", Food],
  you: ["you", You], body: ["you", Body], goals: ["you", Goals], mentality: ["you", Mentality], settings: ["you", Settings],
};
const pageNames: Record<string, string> = { day: "Day", you: "You" };

/** Other words for the same screen, so a typed or bookmarked link lands where he meant. */
const otherNames: Record<string, string> = {
  today: "day", plan: "day", reading: "mentality", read: "mentality", mind: "mentality",
  home: "room", map: "world", me: "you", profile: "you", weight: "body", account: "settings",
};

const pageFromHash = () => {
  // "#/food/greek yogurt" opens Food with that already typed in.
  const raw = location.hash.replace(/^#\/?/, "").split("/")[0]!;
  const name = otherNames[raw] ?? raw;
  return name === "room" || name === "world" || name in pages ? name : "room";
};

function usePage(): string {
  const [page, setPage] = useState(pageFromHash);
  useEffect(() => {
    let point = { x: innerWidth / 2, y: innerHeight };
    const press = (e: PointerEvent) => (point = { x: e.clientX, y: e.clientY });
    const change = () => {
      const apply = () => { setPage(pageFromHash()); scrollTo(0, 0); };
      if (!document.startViewTransition || calm() || document.visibilityState === "hidden") return apply();
      // The next screen opens out from where he touched.
      document.documentElement.style.setProperty("--x", `${point.x}px`);
      document.documentElement.style.setProperty("--y", `${point.y}px`);
      const move = document.startViewTransition(() => flushSync(apply));
      // Switching again mid-way skips the first one, which is fine.
      move.ready.catch(() => undefined);
      move.finished.catch(() => undefined);
    };
    addEventListener("pointerdown", press);
    addEventListener("hashchange", change);
    return () => (removeEventListener("pointerdown", press), removeEventListener("hashchange", change));
  }, []);
  return page;
}

interface AppProps { store: Store; account?: Account; onSignOut?: () => void }
export const App = ({ store, ...rest }: AppProps) => (
  <DayProvider store={store}>
    <Shell {...rest} />
  </DayProvider>
);

function Shell({ account, onSignOut }: Omit<AppProps, "store">) {
  const { day, run, save } = useDay();
  const page = usePage();
  const [talk, setTalk] = useState<TalkRequest | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const visited = useRef(new Set<string>());
  visited.current.add(page);
  const go = useCallback((to: string) => void (location.hash = `#/${to}`), []);

  const shell = useMemo<ShellValue>(() => ({
    openTalk: (request = {}) => setTalk({ ...request }),
    showMission: (id) => { setTalk(null); setFocus(id); go("world"); },
    say: (text, undo) => setToast({ text, undo, key: Date.now() }),
    capture: () => setCapturing(true),
    account, signOut: onSignOut,
  }), [go, account, onSignOut]);
  const clearToast = useCallback(() => setToast(null), []);
  const clearFocus = useCallback(() => setFocus(null), []);
  const closeTalk = useCallback(() => setTalk(null), []);

  useSync();

  // "/" opens Talk and "c" writes something down, from anywhere except while typing.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if ((e.key !== "/" && e.key !== "c") || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(el.tagName) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      if (e.key === "c") setCapturing(true);
      else setTalk({});
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const scrolls = page in pages;
  useEffect(() => {
    if (!scrolls || calm()) return;
    const lenis = new Lenis({ autoRaf: true, duration: 0.9, prevent: (node) => Boolean(node.closest("dialog, textarea")) });
    return () => lenis.destroy();
  }, [scrolls]);

  if (!day.profile) {
    return (
      <main className="sign-in">
        <h1>Start your build</h1>
        <p>Look around with made-up demo data first, or start empty and enter your own.</p>
        <button className="primary wide" onClick={() => void run((s, date) => s.loadDemo(date))}>Load demo data</button>
        <button className="quiet wide" onClick={() => void save(blankProfile(day.date))}>Start empty</button>
        {onSignOut && <button className="link" onClick={onSignOut}>Sign out</button>}
      </main>
    );
  }

  // A light on a tab means "I said something and you haven't confirmed reading it".
  const unread: Record<string, boolean> = {
    day: (day.plan && jobState(day.plan) === "ready" && !day.plan.acknowledgedAt) || Boolean(day.unreadDebrief) || (day.debrief?.status === "ready" && !day.debrief.acknowledgedAt),
    you: !day.reflection?.acknowledgedAt,
  };
  const anyDemo = [day.profile, day.plan, day.nextPlan, day.debrief, day.unreadDebrief, ...day.goals, ...day.foods, ...day.weights].some((i) => i && isDemo(i));
  const tab = pages[page]?.[0] ?? page;
  const Page = pages[page]?.[1];
  const spot = tabs.findIndex(([id]) => id === tab);

  return (
    <ShellContext value={shell}>
      <div className={`reef at-${tab}`} aria-hidden="true"><i /><i /><i /></div>
      <Suspense fallback={<p className="loading">Opening…</p>}>
        {(visited.current.has("room")) && <div className="stage" hidden={page !== "room"}><Room active={page === "room"} go={go} /></div>}
        {(visited.current.has("world")) && <div className="stage" hidden={page !== "world"}><World active={page === "world"} focus={focus} onFocused={clearFocus} /></div>}
      </Suspense>
      {Page && (
        <div className="content">
          {page !== tab && <a className="crumb" href={`#/${tab}`}><Icon name="back" size={18} /> {pageNames[tab]}</a>}
          {anyDemo && (
            <aside className="demo-banner">
              <p><strong>Demo data.</strong> Anything tagged Demo is made up.</p>
              <button
                className="quiet" aria-label="Clear demo data"
                onClick={() => {
                  if (confirm("Clear all demo data? This also removes plans and replies from the demo coach, along with debrief answers you gave it. Everything you added yourself stays, including your map, your people and what we've talked about.")) {
                    void run((s, date) => s.clearDemo(date));
                  }
                }}
              >Clear</button>
            </aside>
          )}
          <main key={page}><Page /></main>
        </div>
      )}

      <nav className="dock" aria-label="Main" style={{ "--spot": spot < 2 ? spot : spot + 1 } as React.CSSProperties}>
        <span className="drop" aria-hidden="true" />
        {tabs.map(([id, name, icon], i) => (
          <a key={id} href={`#/${id}`} aria-current={tab === id ? "page" : undefined} style={{ gridColumn: i < 2 ? i + 1 : i + 2 }}>
            <Icon name={icon} />
            <span>{name}</span>
            {unread[id] && <><span className="unread-dot" /><span className="sr-only"> (something to read)</span></>}
          </a>
        ))}
        <button className="light" onClick={(e) => { orbPulse(e.currentTarget); setTalk({}); }} aria-label="Talk"><span aria-hidden="true" /></button>
      </nav>
      {capturing && <Capture go={go} onClose={() => setCapturing(false)} />}
      <Talk request={talk} onClose={closeTalk} />
      <ToastView toast={toast} onDone={clearToast} />
    </ShellContext>
  );
}
