// Nearby places, read straight from the live map's own tiles. Works at any address,
// takes about half a second, and tells no search service what he is looking for.
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { toPlace, type Place } from "../../../shared/places.ts";

const Z = 14;
let template: Promise<string> | undefined;
const loaded = new Map<string, Promise<Place[]>>();

const tileUrl = () =>
  (template ??= fetch("https://tiles.openfreemap.org/planet")
    .then((r) => r.json() as Promise<{ tiles: string[] }>)
    .then((t) => t.tiles[0]!)
    .catch((e) => { template = undefined; throw e; }));

async function readTile(x: number, y: number): Promise<Place[]> {
  const url = (await tileUrl()).replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y));
  const res = await fetch(url);
  if (res.status === 204 || res.status === 404) return [];
  if (!res.ok) throw new Error("The map's places didn't load");
  const layer = new VectorTile(new PbfReader(new Uint8Array(await res.arrayBuffer()))).layers.poi;
  const places: Place[] = [];
  for (let i = 0; layer && i < layer.length; i++) {
    const f = layer.feature(i);
    const geometry = f.toGeoJSON(x, y, Z).geometry;
    if (geometry.type !== "Point") continue;
    const [lon, lat] = geometry.coordinates as [number, number];
    const place = toPlace(f.id ?? `${x}-${y}-${i}`, f.properties, lat, lon);
    if (place) places.push(place);
  }
  return places;
}

/** Everything the map knows within roughly 3 km of a point. */
export async function placesAround(lat: number, lon: number): Promise<Place[]> {
  const n = 2 ** Z;
  const cx = Math.floor(((lon + 180) / 360) * n);
  const cy = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  const jobs: Promise<Place[]>[] = [];
  for (let x = cx - 1; x <= cx + 1; x++) {
    for (let y = cy - 1; y <= cy + 1; y++) {
      const key = `${x}/${y}`;
      if (!loaded.has(key)) loaded.set(key, readTile(x, y).catch((e) => { loaded.delete(key); throw e; }));
      jobs.push(loaded.get(key)!);
    }
  }
  const results = await Promise.allSettled(jobs);
  if (results.every((r) => r.status === "rejected")) throw new Error("The map's places didn't load. Check your connection");
  const unique = new Map<string, Place>();
  for (const r of results) if (r.status === "fulfilled") for (const p of r.value) unique.set(`${p.name}${p.type}${p.lat.toFixed(3)}`, p);
  return [...unique.values()];
}
