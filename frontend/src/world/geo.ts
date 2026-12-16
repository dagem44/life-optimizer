// Address lookups through OpenStreetMap. Only what he types or taps is sent, one request each.
import { metres } from "../../../shared/places.ts";

export interface Spot { label: string; lat: number; lon: number }

const NOMINATIM = "https://nominatim.openstreetmap.org";

export async function findAddress(query: string): Promise<Spot[]> {
  const res = await fetch(`${NOMINATIM}/search?${new URLSearchParams({ q: query, format: "jsonv2", limit: "4" })}`);
  if (!res.ok) throw new Error("Address search isn't answering right now");
  const found = (await res.json()) as { display_name: string; name: string; lat: string; lon: string }[];
  return [...new Map(found.map((f) => [f.display_name, { label: f.display_name, lat: Number(f.lat), lon: Number(f.lon) }])).values()];
}

/** The nearest place of a particular kind, such as "Ethiopian Orthodox church", within about 30 km. */
export async function findNamed(look: string, near: { lat: number; lon: number }): Promise<{ name: string; lat: number; lon: number; osm: string } | null> {
  // A coarse box, so the search doesn't give away the exact address.
  const lat = Math.round(near.lat * 10) / 10, lon = Math.round(near.lon * 10) / 10;
  const search = async (q: string) => {
    const res = await fetch(`${NOMINATIM}/search?${new URLSearchParams({ q, format: "jsonv2", limit: "10", bounded: "1", layer: "poi", viewbox: [lon - 0.4, lat + 0.3, lon + 0.4, lat - 0.3].join(",") })}`);
    if (!res.ok) throw new Error("Place search isn't answering right now");
    return (await res.json()) as { name: string; lat: string; lon: string; osm_type: string; osm_id: number }[];
  };
  const found = (await search(look))
    .filter((f) => f.name)
    .map((f) => ({ name: f.name.slice(0, 200), lat: Number(f.lat), lon: Number(f.lon), osm: `${f.osm_id}${{ node: 1, way: 2, relation: 3 }[f.osm_type] ?? ""}` }));
  return found.sort((a, b) => metres(a, near) - metres(b, near))[0] ?? null;
}

export interface PlaceFacts {
  hours?: string;
  website?: string;
  address?: string;
  /** What the record says it really is: "pentecostal", "ethiopian", "basketball;tennis". */
  hint?: string;
}

const FACTS = "life-optimizer:places";
const KEEP_DAYS = 30;
type Kept = Record<string, [at: number, facts: PlaceFacts]>;
const kept = (): Kept => { try { return JSON.parse(localStorage.getItem(FACTS) ?? "{}"); } catch { return {}; } };

// A free public service that asks for one request a second at most, so they wait in line.
let line: Promise<unknown> = Promise.resolve();
function inLine<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const turn = line.then(() => { signal?.throwIfAborted(); return work(); });
  line = turn.then(() => new Promise((r) => setTimeout(r, 1050)), () => undefined);
  return turn;
}

/** Opening hours, address and kind, when OpenStreetMap has them. Tile ids are the OSM id with a type digit. */
export async function placeFacts(tileId: string | undefined, signal?: AbortSignal): Promise<PlaceFacts> {
  const n = Number(tileId);
  const type = { 1: "N", 2: "W", 3: "R" }[n % 10];
  if (!Number.isSafeInteger(n) || !type) return {};
  const known = kept()[tileId!];
  if (known && Date.now() - known[0] < KEEP_DAYS * 86_400_000) return known[1];
  return inLine(async () => {
    const res = await fetch(`${NOMINATIM}/lookup?${new URLSearchParams({ osm_ids: `${type}${Math.floor(n / 10)}`, format: "jsonv2", extratags: "1", addressdetails: "1" })}`, { signal });
    if (!res.ok) return {};
    const [f] = (await res.json()) as { type?: string; extratags?: Record<string, string> | null; address?: Record<string, string> }[];
    if (!f) return {};
    const tags = f.extratags ?? {};
    const site = tags.website ?? tags["contact:website"];
    const facts: PlaceFacts = {
      hours: tags.opening_hours,
      website: site?.startsWith("https://") ? site : undefined,
      address: [f.address?.house_number, f.address?.road].filter(Boolean).join(" ") || undefined,
      hint: [tags.denomination, tags.religion, tags.cuisine, tags.sport, tags.leisure, tags.artwork_type, tags.museum].filter(Boolean).join(" ").slice(0, 200) || undefined,
    };
    const all = Object.entries({ ...kept(), [tileId!]: [Date.now(), facts] as [number, PlaceFacts] }).slice(-300);
    try { localStorage.setItem(FACTS, JSON.stringify(Object.fromEntries(all))); } catch { /* it will just be looked up again */ }
    return facts;
  }, signal);
}

const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent);
export function directions(to: { lat: number; lon: number; name: string }) {
  const at = `${to.lat},${to.lon}`;
  return [
    { name: "Google Maps", url: `https://www.google.com/maps/dir/?api=1&destination=${at}` },
    ...(isApple ? [{ name: "Apple Maps", url: `https://maps.apple.com/?daddr=${at}&q=${encodeURIComponent(to.name)}` }] : []),
  ];
}
