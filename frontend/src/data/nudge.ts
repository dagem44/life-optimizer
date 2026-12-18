// Letting the app reach him when it's closed, which is the difference between a tool he
// remembers to open and one that runs his morning.
//
// Two moments only: the hour he wants his day handed to him, and the hour he wants asking
// how it went. Anything beyond that stops being help and starts being a phone that nags.
import { serverCall, serverReady } from "../ai/bridge.ts";
import { readMine, writeMine } from "./mine.ts";

const HOURS = "nudges";
const DEVICE_KEY = "life-optimizer:device";

export interface Hours { morning: number | null; evening: number | null }
export const DEFAULT_HOURS: Hours = { morning: 7, evening: 21 };

export type Standing =
  | { can: false; why: "no-server" | "no-keys" | "blocked"; said: string }
  /** iOS only tells an app, never a tab, so the app has to be on the Home Screen first. */
  | { can: false; why: "needs-home-screen"; said: string }
  | { can: false; why: "unsupported"; said: string }
  | { can: true; on: boolean; hours: Hours };

const installed = (): boolean =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

const isApple = (): boolean => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const savedHours = (): Hours => {
  try { return { ...DEFAULT_HOURS, ...(JSON.parse(readMine(HOURS, "life-optimizer:nudges") ?? "{}") as Partial<Hours>) }; } catch { return DEFAULT_HOURS; }
};

const deviceName = (): string => {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) { id = `d${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; localStorage.setItem(DEVICE_KEY, id); }
  return id;
};

const bytes = (base64url: string): Uint8Array => {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** The signing key lives on his server, so he only ever sets it in one place. */
async function serverKey(): Promise<string | null> {
  if (!serverReady()) return null;
  try {
    const res = await serverCall("check", { method: "GET" }, 8000);
    return ((await res.json()) as { push?: string | null }).push ?? null;
  } catch { return null; }
}

export async function standing(): Promise<Standing> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isApple() && !installed()
      ? { can: false, why: "needs-home-screen", said: "Open this in Safari, tap Share, then Add to Home Screen. iPhones only let an app on the Home Screen send notifications." }
      : { can: false, why: "unsupported", said: "This browser can't send notifications." };
  }
  if (Notification.permission === "denied") {
    return { can: false, why: "blocked", said: "Notifications are turned off for this site in your browser settings." };
  }
  if (!serverReady()) {
    return { can: false, why: "no-server", said: "Connect Claude first, in Talk. The notifications come from the same server." };
  }
  if (!(await serverKey())) {
    return { can: false, why: "no-keys", said: "Your server can hold your account but can't send notifications yet. Run node worker/keys.mjs and deploy again." };
  }
  const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  const already = await registration?.pushManager.getSubscription();
  return { can: true, on: Boolean(already), hours: savedHours() };
}

/** Asks, subscribes, and tells his account which hours. Throws with words worth showing. */
// Which account this is for rides in the ticket now, so it is no longer passed in.
export async function startNudges(hours: Hours): Promise<void> {
  const key = await serverKey();
  if (!key) throw new Error("Connect Claude first, in Talk. The notifications come from the same server.");

  const registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL });
  await navigator.serviceWorker.ready;

  if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") {
    throw new Error("Your browser said no. You can change that in its settings for this site.");
  }

  const already = await registration.pushManager.getSubscription();
  const listener = already ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) as BufferSource }));
  const { endpoint, keys } = listener.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };

  await serverCall("listen", {
    method: "POST",
    body: JSON.stringify({
      id: deviceName(), endpoint, keys,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      morning: hours.morning, evening: hours.evening,
    }),
  }, 8000);
  writeMine(HOURS, JSON.stringify(hours));
}

export async function stopNudges(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  const already = await registration?.pushManager.getSubscription();
  await already?.unsubscribe();
  // Told last: if this fails, the server would otherwise keep pushing at a dead endpoint.
  if (serverReady()) await serverCall("listen", { method: "POST", body: JSON.stringify({ id: deviceName(), stop: true }) }, 8000).catch(() => {});
}
