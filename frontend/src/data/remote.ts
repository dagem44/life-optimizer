// The deployed backend: Cognito for sign-in, API Gateway for everything else.
import { Amplify } from "aws-amplify";
import { fetchAuthSession } from "aws-amplify/auth";
import { remoteConfig, type Store } from "./store.ts";

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: remoteConfig.userPoolId ?? "",
      userPoolClientId: remoteConfig.userPoolClientId ?? "",
    },
  },
});

async function api<T>(method: string, path: string, options: { query?: Record<string, string>; body?: unknown } = {}) {
  const token = (await fetchAuthSession()).tokens?.accessToken.toString();
  if (!token) throw new Error("Your sign-in expired. Reload the page to sign in again");
  const query = options.query ? `?${new URLSearchParams(options.query)}` : "";
  const response = await fetch(`${remoteConfig.apiUrl}${path}${query}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message ?? `The server answered ${response.status}`);
  return data as T;
}

export const remoteStore: Store = {
  mode: "remote",
  loadDay: (date) => api("GET", "/day", { query: { date } }),
  save: async (item) => void (await api("PUT", "/items", { body: item })),
  remove: async (key) => void (await api("DELETE", "/items", { query: { key } })),
  startDebrief: async (date, answers) => void (await api("POST", "/debrief", { body: { date, answers } })),
  makePlan: async (date) => void (await api("POST", "/plan", { body: { date } })),
  async uploadPhoto(slot, photo) {
    const { key, url } = await api<{ key: string; url: string }>("POST", "/photos", { body: { slot } });
    const upload = await fetch(url, { method: "PUT", body: photo, headers: { "content-type": "image/jpeg" } });
    if (!upload.ok) throw new Error("The photo didn't upload");
    return key;
  },
  loadDemo: async (date) => void (await api("POST", "/demo", { body: { date } })),
  clearDemo: async (date) => void (await api("DELETE", "/demo", { query: { date } })),
};
