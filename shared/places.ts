// Turns the live map's own place labels (OpenMapTiles `poi` class/subclass) into
// the kinds of place this app knows about.
import type { PlaceType } from "./schema.ts";

export interface Place {
  id: string;
  name: string;
  type: PlaceType;
  lat: number;
  lon: number;
  /** The map's own finer label, such as "christian" or "basketball". */
  detail: string;
}

export const placeNames: Record<PlaceType, string> = {
  worship: "Places of worship", library: "Libraries", cafe: "Cafes", food: "Restaurants", nightlife: "Bars and clubs",
  museum: "Museums", gallery: "Galleries and art", theatre: "Theatres", music: "Music", cinema: "Cinemas", park: "Parks and gardens",
  view: "Views and landmarks", gym: "Gyms", courts: "Courts and pitches", climbing: "Climbing", pool: "Pools", books: "Bookshops",
  community: "Community centres", campus: "Campuses", bank: "Banks", work: "Coworking and jobs", thrift: "Thrift and second hand",
  market: "Markets", dealer: "Car dealers", garage: "Garages and parts", fuel: "Fuel and charging", bikes: "Bikes and rentals", maker: "Maker spaces",
};

// Matched on subclass first, then class.
const bySubclass: Record<string, PlaceType> = {
  cafe: "cafe", coffee: "cafe", restaurant: "food", food_court: "food", nightclub: "nightlife", bar: "nightlife", pub: "nightlife",
  museum: "museum", gallery: "gallery", artwork: "gallery", arts_centre: "gallery", theatre: "theatre", cinema: "cinema",
  park: "park", garden: "park", viewpoint: "view", attraction: "view", ruins: "view", monument: "view",
  sports_centre: "gym", fitness_centre: "gym", yoga: "gym", boxing: "gym", gymnastics: "gym",
  basketball: "courts", tennis: "courts", soccer: "courts", climbing: "climbing", skateboard: "courts",
  books: "books", community_centre: "community", university: "campus", college: "campus", bank: "bank",
  coworking: "work", employment_agency: "work", second_hand: "thrift", charity: "thrift", antiques: "thrift", marketplace: "market",
  car: "dealer", motorcycle: "dealer", car_repair: "garage", car_parts: "garage", fuel: "fuel", charging_station: "fuel",
  bicycle: "bikes", bicycle_rental: "bikes", car_rental: "bikes", hackerspace: "maker", library: "library",
};
const byClass: Record<string, PlaceType> = { place_of_worship: "worship", music: "music", library: "library", swimming: "pool" };

/** Null for anything without a name or outside the kinds above: those never reach the map. */
export function toPlace(id: string | number, p: Record<string, unknown>, lat: number, lon: number): Place | null {
  // Some artworks list every name they ever had, split by semicolons.
  const name = ((p["name_en"] ?? p["name:latin"] ?? p["name"]) as string | undefined)?.split(";")[0]!.trim();
  const subclass = String(p.subclass ?? "");
  const cls = String(p.class ?? "");
  const type = byClass[cls] ?? bySubclass[subclass];
  if (!name || !type) return null;
  return { id: String(id), name, type, lat, lon, detail: subclass === "undefined" ? "" : subclass };
}

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;
type LatLon = { lat: number; lon: number };

export function metres(a: LatLon, b: LatLon): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const distanceLabel = (m: number) => (m < 160 ? "Right here" : `${(m / 1609).toFixed(m < 16_090 ? 1 : 0)} mi`);

/** Where the map opens until he sets his own address. */
export const CAMPUS = { label: "Temple University", lat: 39.9812, lon: -75.1554 };
