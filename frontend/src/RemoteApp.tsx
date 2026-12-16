import { confirmSignIn, getCurrentUser, signIn, signOut } from "aws-amplify/auth";
import { useEffect, useState, type FormEvent } from "react";
import { App } from "./App.tsx";
import { remoteStore } from "./data/remote.ts";

type Step = "checking" | "signIn" | "newPassword" | "in";

export default function RemoteApp() {
  const [step, setStep] = useState<Step>("checking");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCurrentUser().then(
      () => setStep("in"),
      () => setStep("signIn"),
    );
  }, []);

  if (step === "checking") return <p className="loading">Loading…</p>;
  if (step === "in") {
    return <App store={remoteStore} onSignOut={() => void signOut().then(() => setStep("signIn"))} />;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const password = String(form.get("password"));
      const { isSignedIn, nextStep } =
        step === "newPassword"
          ? await confirmSignIn({ challengeResponse: password })
          : await signIn({ username: String(form.get("email")).trim(), password });
      if (isSignedIn) setStep("in");
      else if (nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED") setStep("newPassword");
      else setError(`This account needs a step the app doesn't support yet (${nextStep.signInStep}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  const choosing = step === "newPassword";
  return (
    <main className="sign-in">
      <h1>{choosing ? "Choose your password" : "Life Optimizer"}</h1>
      <form key={step} onSubmit={submit} className="stack">
        {!choosing && (
          <label>
            Email
            <input name="email" type="email" autoComplete="username" required />
          </label>
        )}
        <label>
          {choosing ? "New password" : "Password"}
          <input
            name="password"
            type="password"
            autoComplete={choosing ? "new-password" : "current-password"}
            minLength={choosing ? 12 : undefined}
            required
          />
          {choosing && <small>At least 12 characters, with upper and lower case letters and a number.</small>}
        </label>
        {error && <p role="alert" className="field-error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Signing in…" : choosing ? "Save and sign in" : "Sign in"}</button>
      </form>
    </main>
  );
}
