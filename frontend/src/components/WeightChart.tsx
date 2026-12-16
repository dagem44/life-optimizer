import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { daysBetween } from "../../../shared/logic.ts";
import type { Weight } from "../../../shared/schema.ts";
import { shortDate } from "../lib/dates.ts";

const HEIGHT = 220;
const PAD = { top: 18, right: 14, bottom: 26, left: 38 };

export function WeightChart({ weights, target }: { weights: Weight[]; target: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const first = weights[0]!;
  const last = weights.at(-1)!;
  const values = [...weights.map((w) => w.lb), ...(target ? [target] : [])];
  const span = Math.max(...values) - Math.min(...values);
  const step = span > 60 ? 20 : span > 25 ? 10 : span > 10 ? 5 : 2;
  const low = Math.floor((Math.min(...values) - 1) / step) * step;
  const high = Math.ceil((Math.max(...values) + 1) / step) * step;
  const days = Math.max(1, daysBetween(first.date, last.date));

  const x = (w: Weight) => PAD.left + (daysBetween(first.date, w.date) / days) * (width - PAD.left - PAD.right);
  const y = (lb: number) => PAD.top + ((high - lb) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const line = weights.map((w, i) => `${i ? "L" : "M"}${x(w).toFixed(1)},${y(w.lb).toFixed(1)}`).join("");

  const point = (event: PointerEvent<SVGSVGElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    weights.forEach((w, i) => {
      if (Math.abs(x(w) - at) < Math.abs(x(weights[nearest]!) - at)) nearest = i;
    });
    setActive(nearest);
  };
  const step1 = (event: KeyboardEvent) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    setActive((i) => Math.min(weights.length - 1, Math.max(0, (i ?? weights.length) + move)));
  };

  // Put the last value on the side the line isn't coming from.
  const falling = weights.length > 1 && weights.at(-2)!.lb > last.lb;
  const shown = active === null ? null : weights[Math.min(active, weights.length - 1)]!;
  return (
    <div ref={box} className="chart">
      <svg
        width={width} height={HEIGHT} role="img" tabIndex={0}
        aria-label={`Weight from ${first.lb} lb on ${shortDate(first.date)} to ${last.lb} lb on ${shortDate(last.date)}${target ? `, target ${target} lb` : ""}. Use the arrow keys to read each weigh-in.`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={() => setActive(null)}
        onKeyDown={step1} onBlur={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {target > 0 && (
          <>
            <line className="reference" x1={PAD.left} x2={width - PAD.right} y1={y(target)} y2={y(target)} />
            <text className="reference-label" x={PAD.left + 4} y={y(target) + 17}>Target {target} lb</text>
          </>
        )}
        <path className="line" d={line} />
        <text x={PAD.left} y={HEIGHT - 6}>{shortDate(first.date)}</text>
        {last.date !== first.date && <text x={width - PAD.right} y={HEIGHT - 6} textAnchor="end">{shortDate(last.date)}</text>}
        {shown && <line className="crosshair" x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        <circle className="dot" cx={x(shown ?? last)} cy={y((shown ?? last).lb)} r={5} />
        {!shown && <text className="end-label" x={x(last)} y={y(last.lb) + (falling ? 22 : -12)} textAnchor="end">{last.lb} lb</text>}
      </svg>
      {shown && (
        <div className="tooltip" aria-live="polite"
          style={{ left: Math.min(Math.max(x(shown), 64), width - 64), top: Math.max(0, y(shown.lb) - 66) }}>
          <strong>{shown.lb} lb</strong>
          <span>{shortDate(shown.date)}{shown.bodyFatPct ? `, ${shown.bodyFatPct}% fat` : ""}</span>
        </div>
      )}
    </div>
  );
}
