// Temple's public events, gathered once a day so the live site has them. Until now this
// only ran on his Mac's dev server, which meant the map on the real site was always empty.
//
// It asks for very little: one list page, sixteen event pages, and an address lookup for
// each new place. Everyone shares one copy, because campus events are the same for all.
import { parseEventList, parseEventPage, type CampusEvent } from "../../shared/events.ts";

const SOURCE = "https://now.temple.edu";
const AGENT = "life-optimizer/1.0 (personal project)";
/** OpenStreetMap asks for one request a second at most, and it's free, so we obey. */
const POLITE = 1100;
const FRESH_FOR = 12 * 3600_000;
const MOST = 16;

export interface NearbyEvent extends CampusEvent { lat: number; lon: number }
export interface Gathered { at: number; events: NearbyEvent[] }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = async (url: string): Promise<string> => {
  const res = await fetch(url, { headers: { "user-agent": AGENT, accept: "text/html" } });
  return res.ok ? await res.text() : "";
};

async function placeOf(address: string): Promise<{ lat: number; lon: number } | null> {
  const where = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: address, format: "jsonv2", limit: "1" })}`;
  const res = await fetch(where, { headers: { "user-agent": AGENT } }).catch(() => null);
  if (!res?.ok) return null;
  const hit = ((await res.json().catch(() => [])) as { lat?: string; lon?: string }[])[0];
  return hit?.lat && hit.lon ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
}

/** One pass over the source. Anything without a date or a street address can't go on a map. */
export async function gather(): Promise<NearbyEvent[]> {
  const list = parseEventList(await text(`${SOURCE}/events`)).slice(0, MOST);
  const events: NearbyEvent[] = [];
  const places = new Map<string, { lat: number; lon: number } | null>();
  for (const path of list) {
    const event = parseEventPage(await text(SOURCE + path).catch(() => ""), SOURCE + path);
    if (!event) continue;
    if (!places.has(event.address)) {
      await wait(POLITE);
      places.set(event.address, await placeOf(event.address));
    }
    const at = places.get(event.address);
    if (at) events.push({ ...event, ...at });
  }
  return events;
}

export const stale = (had: Gathered | null, now: number): boolean => !had || now - had.at > FRESH_FOR;
