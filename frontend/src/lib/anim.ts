// GSAP animation helpers. Keep them small and purposeful — no overstyled drama.
import { gsap } from "gsap";

/** Sheet rises and snaps: faster and springier than the CSS fallback. */
export function animateSheetIn(el: HTMLElement) {
  gsap.fromTo(
    el,
    { y: "62%", opacity: 0 },
    { y: "0%", opacity: 1, duration: 0.52, ease: "expo.out", clearProps: "transform,opacity" },
  );
}

/** Backdrop fades in. */
export function animateBackdropIn(backdrop: HTMLElement) {
  gsap.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.28, ease: "power2.out" });
}

/** Animate the dock drop highlight sliding to a new tab. */
export function moveDrop(drop: HTMLElement, toX: number) {
  gsap.to(drop, { x: toX, duration: 0.65, ease: "expo.out" });
}

/** Stagger-pulse a row of elements (e.g. mission card newly added). */
export function pulseIn(els: HTMLElement[]) {
  gsap.fromTo(
    els,
    { scale: 0.88, opacity: 0 },
    { scale: 1, opacity: 1, duration: 0.55, stagger: 0.06, ease: "back.out(1.6)", clearProps: "transform,opacity" },
  );
}

/** Orb / talk button breathing: scale pulse when it goes active. */
export function orbPulse(el: HTMLElement) {
  gsap.fromTo(el, { scale: 1 }, { scale: 1.1, duration: 0.25, ease: "power2.out", yoyo: true, repeat: 1 });
}

/** A handful of sparks from whatever he just finished. Feedback he can see before he reads it. */
export function burst(from: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  navigator.vibrate?.(18);
  const { left, top, width, height } = from.getBoundingClientRect();
  // Open sheets sit in the browser's top layer, so the sparks have to as well.
  const host = document.createElement("div");
  host.className = "sparks";
  host.popover = "manual";
  host.setAttribute("aria-hidden", "true");
  document.body.append(host);
  host.showPopover();
  const colors = ["#5ff0d0", "#ffb347", "#ff6f80", "#ffe3b3", "#63c7ff"];
  for (let i = 0; i < 18; i++) {
    const dot = document.createElement("i");
    dot.style.background = colors[i % colors.length]!;
    host.append(dot);
    const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.4, far = 60 + Math.random() * 90;
    gsap.fromTo(dot, { x: left + width / 2, y: top + height / 2, scale: 1 }, { x: left + width / 2 + Math.cos(angle) * far, y: top + height / 2 + Math.sin(angle) * far, scale: 0, duration: 0.7 + Math.random() * 0.4, ease: "expo.out" });
  }
  setTimeout(() => host.remove(), 1300);
}

/**
 * Opening the app. One sequence, once a session: the level badge and the lights settle
 * in, then whatever card is waiting rises under them. Scattered entrances on every
 * element are the thing that reads as generated; a single arrival is what a place feels
 * like when you walk into it.
 *
 * Returns without touching anything when he's asked for less motion, or when he's
 * already arrived once in this session — the second time is just a tab he came back to.
 */
export function arrive(room: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (sessionStorage.getItem("life-optimizer:arrived")) return;
  sessionStorage.setItem("life-optimizer:arrived", "1");

  const badge = room.querySelector<HTMLElement>(".level");
  const vials = [...room.querySelectorAll<HTMLElement>(".lights .vial")];
  const cards = [...room.querySelectorAll<HTMLElement>(".room-bottom > *")];
  const line = gsap.timeline({ defaults: { ease: "expo.out" } });

  if (badge) line.fromTo(badge, { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.5, clearProps: "all" }, 0);
  if (vials.length) {
    line.fromTo(vials, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.05, clearProps: "all" }, 0.1);
  }
  if (cards.length) {
    line.fromTo(cards, { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.08, clearProps: "all" }, 0.22);
  }
}
