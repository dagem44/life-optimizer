// Which of these keys belong to a person, and which belong to the machine.
//
// They were all device-wide, so signing out and signing in as someone else handed you
// their half-written debrief, their notification hours, and — the one that matters —
// the address and passcode of their Claude server, which spends their credit.
//
// A few things genuinely are the machine's and stay shared: which model Ollama has
// installed here, the cached map and barcode lookups, which are public facts about
// places and tins of beans, and this browser's push subscription. Nothing in those says
// anything about a person.
import { getSession } from "./accounts.ts";

/** The signed-in account, or "guest". The server needs this to issue a ticket. */
export const whoAmI = (): string => {
  const session = getSession();
  return session && session !== "guest" ? session.id : "guest";
};

/** A key that belongs to whoever is signed in. */
export const mineKey = (name: string): string => `life-optimizer:${whoAmI()}:${name}`;

/**
 * Reads a key that used to be shared across everyone on this browser, and moves it to
 * the person who is signed in now. Without this, pulling an update would silently log
 * him out of his own Claude server and ask for the passcode again.
 */
export function readMine(name: string, wasCalled: string): string | null {
  const key = mineKey(name);
  const mine = localStorage.getItem(key);
  if (mine !== null) return mine;
  const shared = localStorage.getItem(wasCalled);
  if (shared === null) return null;
  // First person to sign in after the update inherits it; everyone else starts clean.
  localStorage.setItem(key, shared);
  localStorage.removeItem(wasCalled);
  return shared;
}

export const writeMine = (name: string, value: string) => localStorage.setItem(mineKey(name), value);
export const forgetMine = (name: string) => localStorage.removeItem(mineKey(name));
