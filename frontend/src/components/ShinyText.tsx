// React Bits "ShinyText" — a text element with an animated gloss sweep.
import type { CSSProperties, ReactNode } from "react";

interface Props {
  children: ReactNode;
  disabled?: boolean;
  speed?: number; // seconds for one full sweep
  className?: string;
  style?: CSSProperties;
}

export function ShinyText({ children, disabled = false, speed = 3, className = "", style }: Props) {
  return (
    <span
      className={`shiny-text ${disabled ? "shiny-off" : ""} ${className}`}
      style={{ "--shiny-speed": `${speed}s`, ...style } as CSSProperties}
    >
      {children}
    </span>
  );
}
