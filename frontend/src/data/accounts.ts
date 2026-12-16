// Local-first account management. Each account gets its own localStorage namespace,
// so multiple users on the same device stay isolated. Structured so AWS Cognito can
// replace the auth layer later without touching the data model.

import type { Item } from "../../../shared/schema.ts";

export interface Account {
  id: string;        // stable opaque id, never the email
  username: string;  // display name chosen at signup
  email: string;
  createdAt: string;
}

const ACCOUNTS_KEY = "life-optimizer:accounts";
const SESSION_KEY = "life-optimizer:session";

function readAccounts(): Account[] {
  try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]"); } catch { return []; }
}
function writeAccounts(accounts: Account[]) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getAccounts(): Account[] {
  return readAccounts();
}

/** Hashes a password with PBKDF2 — good enough for local-only storage, not a backend. */
async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 100_000, hash: "SHA-256" }, keyMaterial, 256);
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function credKey(id: string) { return `life-optimizer:cred:${id}`; }

interface Credential { salt: string; hash: string; temporary?: boolean }
const readCred = (id: string) => JSON.parse(localStorage.getItem(credKey(id)) ?? "null") as Credential | null;
async function writePassword(id: string, password: string) {
  const salt = crypto.randomUUID();
  localStorage.setItem(credKey(id), JSON.stringify({ salt, hash: await hashPassword(password, salt) }));
}
/** True until he replaces the password somebody else set up for him. */
export const hasTemporaryPassword = (id: string) => readCred(id)?.temporary === true;

export async function changePassword(id: string, current: string, next: string): Promise<void> {
  const cred = readCred(id);
  if (!cred || (await hashPassword(current, cred.salt)) !== cred.hash) throw new Error("That isn't your current password");
  if (next.length < 8) throw new Error("Password must be at least 8 characters");
  if (next === current) throw new Error("Choose a password you haven't used here");
  await writePassword(id, next);
}

// ---------- Moving between devices ----------

/** One file holding an account and everything in it. The password travels only as a salted hash. */
export interface AccountFile { app: "life-optimizer"; version: 1; savedAt: string; account: Account; credential: Credential; items: Item[] }

export function packAccount(account: Account, items: Item[]): AccountFile {
  const credential = readCred(account.id);
  if (!credential) throw new Error("This account has no password saved here");
  return { app: "life-optimizer", version: 1, savedAt: new Date().toISOString(), account, credential, items };
}

/** Checks a file, adds its account to this device and returns it. Signing in still needs the password. */
export function unpackAccount(raw: unknown): { account: Account; items: Item[] } {
  const f = raw as Partial<AccountFile> | null;
  const a = f?.account;
  if (f?.app !== "life-optimizer" || typeof a?.id !== "string" || typeof a.email !== "string" || typeof a.username !== "string" || !f.credential?.hash || !f.credential.salt || !Array.isArray(f.items)) {
    throw new Error("That isn't a Life Optimizer account file");
  }
  const items = f.items.filter((i) => i && typeof i === "object" && typeof i.kind === "string");
  const mine = readAccounts().find((x) => x.email.toLowerCase() === a.email.toLowerCase());
  const account: Account = mine ?? { id: a.id, username: a.username.slice(0, 40), email: a.email.toLowerCase(), createdAt: a.createdAt ?? new Date().toISOString() };
  if (!mine) {
    writeAccounts([...readAccounts(), account]);
    localStorage.setItem(credKey(account.id), JSON.stringify(f.credential));
  }
  return { account, items };
}

export async function createAccount(username: string, email: string, password: string): Promise<Account> {
  const accounts = readAccounts();
  if (accounts.some((a) => a.email.toLowerCase() === email.toLowerCase())) {
    throw new Error("An account with that email already exists");
  }
  if (accounts.some((a) => a.username.toLowerCase() === username.trim().toLowerCase())) throw new Error("That name is taken on this device");
  const id = crypto.randomUUID();
  await writePassword(id, password);
  const account: Account = { id, username: username.trim().slice(0, 40), email: email.trim().toLowerCase(), createdAt: new Date().toISOString() };
  writeAccounts([...accounts, account]);
  return account;
}

/** By email or by the name chosen at signup. */
export async function signIn(who: string, password: string): Promise<Account> {
  const key = who.trim().toLowerCase();
  const account = readAccounts().find((a) => a.email.toLowerCase() === key || a.username.toLowerCase() === key);
  if (!account) throw new Error("No account with that name or email on this device");
  const cred = readCred(account.id);
  if (!cred) throw new Error("Account credentials are missing. Try creating a new account.");
  const hash = await hashPassword(password, cred.salt);
  if (hash !== cred.hash) throw new Error("Wrong password");
  return account;
}

/** Who is signed in here. A guest stays a guest after a reload too. */
export function getSession(): Account | "guest" | null {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null"); } catch { return null; }
}
export function setSession(account: Account | "guest") {
  localStorage.setItem(SESSION_KEY, JSON.stringify(account));
}
export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}
