import { useEffect, useRef, type ReactNode } from "react";
import type { Area } from "../../../shared/schema.ts";
import { Icon } from "./Icon.tsx";

export const areaNames: Record<Area, string> = {
  body: "Body",
  mind: "Mind",
  faith: "Faith",
  work: "Work",
  people: "People",
};

/** `show` has no default: an item without a demo flag is real and must not be tagged. */
export const DemoTag = ({ show }: { show: boolean | undefined }) =>
  show ? <span className="demo-tag" title="Made-up placeholder data">Demo</span> : null;

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={(e) => (e.preventDefault(), onClose())} aria-label={title}>
      <header className="row between">
        <h2>{title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </header>
      {children}
    </dialog>
  );
}

interface MeterProps {
  label: string;
  value: number;
  target: number;
  unit: string;
  /** A limit is bad to pass; a goal is good to reach. */
  kind: "limit" | "goal";
}

export function Meter({ label, value, target, unit, kind }: MeterProps) {
  const over = kind === "limit" && target > 0 && value > target;
  const left = Math.round(Math.abs(target - value));
  const gap = unit ? ` ${unit}` : "";
  const note = !target
    ? "No target set"
    : over
      ? `${left.toLocaleString("en-US")}${gap} over`
      : value >= target
        ? kind === "goal" ? "Target reached" : "At your limit"
        : `${left.toLocaleString("en-US")}${gap} ${kind === "limit" ? "left" : "to go"}`;
  return (
    <div className={`meter ${over ? "over" : ""}`}>
      <div className="row between baseline">
        <span className="meter-label">{label}</span>
        <span className="meter-note">{note}</span>
      </div>
      <p className="figure">
        {Math.round(value).toLocaleString("en-US")}
        <small>{target ? ` of ${target.toLocaleString("en-US")}` : ""}{gap}</small>
      </p>
      <div className="track" aria-hidden="true">
        <div style={{ width: `${target ? Math.min(100, (value / target) * 100) : 0}%` }} />
      </div>
    </div>
  );
}
