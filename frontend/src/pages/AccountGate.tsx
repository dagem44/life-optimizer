// Account create / sign-in screen, local-first.
// The auth layer is designed to be swapped for Cognito later: `onSignedIn` receives
// an account id that the store uses as its namespace, mirroring what a JWT sub would do.
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { Item } from "../../../shared/schema.ts";
import { findStarter } from "../ai/bridge.ts";
import { createAccount, signIn, unpackAccount, type Account } from "../data/accounts.ts";
import { fillAccount, hasData, startAccount } from "../data/local.ts";

type Mode = "choose" | "signIn" | "create";

interface Props {
  onSignedIn: (account: Account) => void;
  onGuest: () => void;
}

export function AccountGate({ onSignedIn, onGuest }: Props) {
  const [mode, setMode] = useState<Mode>("choose");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // An opened account file waits here. Its data only goes in once the password is right.
  const [opened, setOpened] = useState<{ account: Account; items: Item[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    setError("");
    try {
      setOpened(unpackAccount(JSON.parse(await chosen.text())));
      setMode("signIn");
    } catch (e) {
      setError(e instanceof SyntaxError ? "That isn't a Life Optimizer account file" : e instanceof Error ? e.message : "That file couldn't be read");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const password = String(form.get("password"));
      if (mode === "signIn") {
        const who = String(form.get("who"));
        let ready = opened;
        const prepared = async () => {
          // On his own Mac, an account prepared for him is picked up the first time he signs in.
          const starter = ready ? null : await findStarter(who);
          if (starter) ready = unpackAccount(starter);
          return Boolean(starter);
        };
        const account = await signIn(who, password).catch(async (e) => {
          if (!(await prepared())) throw e;
          return signIn(who, password);
        });
        // A wrong password the first time must not leave the account empty the second time.
        if (!ready && !hasData(account.id)) await prepared();
        if (ready && ready.account.id === account.id) fillAccount(account.id, ready.items);
        onSignedIn(account);
      } else {
        const username = String(form.get("username")).trim();
        if (password !== String(form.get("confirm"))) throw new Error("Passwords don't match");
        if (password.length < 8) throw new Error("Password must be at least 8 characters");
        const account = await createAccount(username, String(form.get("email")).trim(), password);
        startAccount(account.id, username);
        onSignedIn(account);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  const picker = <input ref={file} type="file" accept="application/json,.json" onChange={open} className="sr-only" aria-label="Account file" tabIndex={-1} />;

  if (mode === "choose") {
    return (
      <main className="sign-in account-choose">
        <span className="gate-light" aria-hidden="true" />
        <h1>Stop living on autopilot</h1>
        <p className="lede">One next thing at a time, on a map of your real city, with an AI that remembers your people.</p>
        <button className="primary wide" onClick={() => setMode("create")}>Create account</button>
        <button className="quiet wide" onClick={() => setMode("signIn")}>Sign in</button>
        <button className="link" onClick={onGuest}>Look around with made-up data</button>
        <button className="link" onClick={() => file.current?.click()}>Open my account file</button>
        {picker}
        {error && <p role="alert" className="field-error">{error}</p>}
        <p className="account-note">Everything you save stays in this browser. Connect Claude in Talk and your account is kept on your own server too, so your phone and your laptop stay in step.</p>
      </main>
    );
  }

  const isCreate = mode === "create";
  return (
    <main className="sign-in">
      <h1>{isCreate ? "Create account" : "Sign in"}</h1>
      {opened && <p className="notice">Found {opened.account.username}'s account in that file. Enter its password to finish.</p>}
      <form className="stack" onSubmit={submit} key={mode}>
        {isCreate ? (
          <>
            <label>Name<input name="username" required maxLength={40} autoComplete="nickname" autoFocus /></label>
            <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          </>
        ) : (
          <label>Name or email<input name="who" required autoComplete="username" autoCapitalize="none" autoFocus={!opened} defaultValue={opened?.account.username} /></label>
        )}
        <label>Password
          <input name="password" type="password" required autoFocus={Boolean(opened)} autoComplete={isCreate ? "new-password" : "current-password"} minLength={isCreate ? 8 : undefined} />
        </label>
        {isCreate && <label>Confirm password<input name="confirm" type="password" required autoComplete="new-password" /></label>}
        {error && <p role="alert" className="field-error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "One second…" : isCreate ? "Create account" : "Sign in"}</button>
      </form>
      <button className="link" onClick={() => { setMode(isCreate ? "signIn" : "create"); setError(""); }}>
        {isCreate ? "Already have an account? Sign in" : "New here? Create account"}
      </button>
      <button className="link" onClick={() => { setMode("choose"); setOpened(null); setError(""); }}>Back</button>
    </main>
  );
}
