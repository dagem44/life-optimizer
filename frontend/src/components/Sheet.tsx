import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { animateSheetIn } from "../lib/anim.ts";
import { Icon } from "./Icon.tsx";

interface Props {
  title?: string;
  /** Read out when there is no visible title. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  onClose: () => void;
  children: ReactNode;
}

/** Rises from the bottom. Tapping outside, Esc and the close button all dismiss it. */
export function Sheet({ title, label, className = "", style, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // GSAP entrance — overrides the CSS @keyframes on browsers where GSAP runs.
    animateSheetIn(dialog);
    // The browser would pick the close button. With a mouse, start in the field meant for typing.
    const field = matchMedia("(pointer: fine)").matches && dialog.querySelector<HTMLElement>("[data-first]");
    (field || dialog).focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref} tabIndex={-1} className={`sheet ${className}`} style={style} aria-label={title ?? label}
      onCancel={(e) => (e.preventDefault(), onClose())}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header className="row between">
          {title ? <h2>{title}</h2> : <span />}
          <button className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
