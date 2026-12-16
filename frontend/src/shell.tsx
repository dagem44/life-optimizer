// What every screen can ask the app to do: change tab, open Talk, say something brief.
import type { Account } from "./data/accounts.ts";
import { createContext, useContext, useEffect, useRef } from "react";

export interface Toast { text: string; undo?: () => void; key: number }
export interface TalkRequest { draft?: string; tonight?: boolean }
export interface ShellValue {
  openTalk(request?: TalkRequest): void;
  /** Opens the map on one mission. */
  showMission(id: string): void;
  say(text: string, undo?: () => void): void;
  /** One line to write something down before it's gone. */
  capture(): void;
  /** Missing for guests and the hosted backend. */
  account?: Account;
  signOut?: () => void;
}
export const ShellContext = createContext<ShellValue | null>(null);
export function useShell(): ShellValue {
  const value = useContext(ShellContext);
  if (!value) throw new Error("useShell needs the app shell above it");
  return value;
}

/** Sits in the browser's top layer, so it shows above open sheets too. */
export function ToastView({ toast, onDone }: { toast: Toast | null; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    ref.current?.showPopover();
    const timer = setTimeout(onDone, toast.undo ? 7000 : 4000);
    return () => clearTimeout(timer);
  }, [toast, onDone]);
  if (!toast) return null;
  return (
    <div key={toast.key} ref={ref} popover="manual" className="toast" role="status">
      <span>{toast.text}</span>
      {toast.undo && <button onClick={() => (toast.undo!(), onDone())}>Undo</button>}
    </div>
  );
}
