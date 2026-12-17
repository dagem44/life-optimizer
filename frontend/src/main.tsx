import "@fontsource-variable/onest";
import "@fontsource-variable/unbounded";
import "./styles.css";
import "./reef.css";
import "./play.css";
import { lazy, StrictMode, Suspense, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Caught } from "./components/Caught.tsx";
import { type Account, clearSession, getSession, setSession } from "./data/accounts.ts";
import { makeLocalStore } from "./data/local.ts";
import { synced } from "./data/sync.ts";
import { isRemote } from "./data/store.ts";
import { AccountGate } from "./pages/AccountGate.tsx";

// Loaded only when a backend is configured, so demo mode carries none of the sign-in code.
const RemoteApp = lazy(() => import("./RemoteApp.tsx"));

function LocalRoot() {
  const [account, setAccount] = useState<Account | "guest" | null>(getSession);
  const id = account && account !== "guest" ? account.id : undefined;
  // One store for as long as the same person is here, so nothing reloads on a redraw.
  const store = useMemo(() => (id ? synced(makeLocalStore(id), id) : makeLocalStore(id)), [id]);

  const enter = (who: Account | "guest") => { setSession(who); setAccount(who); };
  if (account === null) return <AccountGate onSignedIn={enter} onGuest={() => enter("guest")} />;
  return <App key={id ?? "guest"} store={store} account={account === "guest" ? undefined : account} onSignOut={() => { clearSession(); setAccount(null); }} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><Caught>
    {isRemote ? (
      <Suspense fallback={<p className="loading">Loading…</p>}>
        <RemoteApp />
      </Suspense>
    ) : (
      <LocalRoot />
    )}
  </Caught></StrictMode>,
);
