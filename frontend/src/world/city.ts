// The living map. The real city (OpenFreeMap) is recoloured so it is dark until he has
// been somewhere, and then it glows.
import { Map as GlMap, Marker, NavigationControl, setWorkerUrl, type ExpressionSpecification, type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Place } from "../../../shared/places.ts";
import { calm } from "../three/human.ts";
import { LightLayer, type Beam } from "./lights.ts";

setWorkerUrl(workerUrl);

type LatLon = { lat: number; lon: number };
export interface Pin extends Beam { label: string; icon: string; focused: boolean }

const DARK = { ground: "#06202a", water: "#0a4150", park: "#0b3434", minor: "#103846", major: "#1b5260", text: "#8fc3c6", building: "#123d4b" };

function recolour(style: StyleSpecification): StyleSpecification {
  const layers = style.layers.filter((l) => !/oneway|shield|boundary_country|railway_.*dash|landuse_residential/.test(l.id) && l.id !== "building");
  for (const l of layers) {
    const paint = (l.paint ??= {}) as Record<string, unknown>;
    delete paint["fill-pattern"];
    if (l.type === "background") paint["background-color"] = DARK.ground;
    else if (l.type === "fill") paint["fill-color"] = /water/.test(l.id) ? DARK.water : /park|wood/.test(l.id) ? DARK.park : DARK.ground;
    else if (l.type === "line") paint["line-color"] = /waterway/.test(l.id) ? DARK.water : /motorway|major/.test(l.id) ? DARK.major : DARK.minor;
    else if (l.type === "symbol") {
      paint["text-color"] = DARK.text;
      paint["text-halo-color"] = DARK.ground;
      paint["text-halo-width"] = 1.2;
    }
  }
  return { ...style, layers };
}

/** Home is softly lit. Streets he has actually been to burn warm, fading to night around them. */
function glow(home: LatLon, lit: LatLon[]): ExpressionSpecification {
  // OpenStreetMap ids end in a digit for their type, so the one before it is what varies.
  const pick = (a: string, b: string, c: string, d: string) => ["match", ["%", ["floor", ["/", ["to-number", ["id"], 0], 10]], 4], 0, a, 1, b, 2, c, d];
  const near = (points: LatLon[]) => ["distance", { type: "MultiPoint", coordinates: points.map((p) => [p.lon, p.lat]) }];
  const night = ["interpolate", ["linear"], near([home]), 60, pick("#2b8f92", "#1f6f7c", "#3a7f9c", "#4a6f8f"), 420, DARK.building];
  if (!lit.length) return night as unknown as ExpressionSpecification;
  return ["interpolate", ["linear"], near(lit), 60, pick("#ffb347", "#ff5d73", "#ffe3b3", "#ff8f5a"), 260, night] as unknown as ExpressionSpecification;
}

export interface CityEvents {
  pin(id: string): void;
  place(place: Place): void;
  hover(place: Place | null): void;
  moved(center: LatLon): void;
  failed(): void;
}

export class City {
  private map: GlMap;
  private lights: LightLayer;
  private ready: Promise<void>;
  private markers = new Map<string, { marker: Marker; html: string }>();
  private places = new Map<string, Place>();
  private ticker = 0;
  private slow = 0;

  constructor(box: HTMLElement, private base: LatLon, private lit: LatLon[], on: CityEvents) {
    this.lights = new LightLayer(base);
    this.map = new GlMap({
      container: box, center: [base.lon, base.lat],
      zoom: 15.3, pitch: 58, bearing: -24, minZoom: 11, maxPitch: 72, attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
    });
    // A compass you can grab: drag it sideways to spin the city, up and down to lean the
    // camera over. Rotating was already possible by holding ctrl and dragging the map,
    // but nothing on screen said so, so nobody found it. Clicking it points north again.
    // Top right, under the other map controls. The bottom right corner is already holding
    // the attribution, the mission cards and the dock, and the compass was being squeezed
    // off the edge of a phone between them.
    this.map.addControl(new NavigationControl({ showZoom: false, showCompass: true, visualizePitch: true }), "top-right");
    this.map.setStyle("https://tiles.openfreemap.org/styles/dark", { transformStyle: (_old, next) => recolour(next) });
    this.map.getCanvas().setAttribute("aria-label", "Map of your area. Every mission is also in the cards below.");
    this.turnable(box);
    this.ready = new Promise((resolve) => this.map.once("style.load", () => {
      this.map.setSky({ "sky-color": "#041a24", "horizon-color": "#17606a", "fog-color": "#0a3542", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.55 });
      this.map.setLight({ anchor: "viewport", color: "#fff0d8", intensity: 0.35, position: [1.4, 200, 35] });
      this.map.addLayer({
        id: "city", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13,
        paint: {
          "fill-extrusion-color": glow(base, lit),
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.94,
        },
      });
      this.map.addSource("places", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "key" });
      this.map.addLayer({ id: "place-halo", type: "circle", source: "places", paint: { "circle-color": ["get", "color"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 4, 17, 17], "circle-blur": 1, "circle-opacity": 0.6 } });
      this.map.addLayer({ id: "place-core", type: "circle", source: "places", paint: { "circle-color": "#f4fffb", "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 1, 17, 3.6], "circle-stroke-color": ["get", "color"], "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 12, 0.6, 17, 2.4] } });
      this.map.addLayer({
        id: "place-name", type: "symbol", source: "places", minzoom: 15.4,
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-max-width": 9, "text-optional": true },
        paint: { "text-color": "#e6fff8", "text-halo-color": DARK.ground, "text-halo-width": 1.4 },
      });
      this.map.addLayer(this.lights);
      resolve();
    }));
    /** The dot closest to a point. Dots are small and fingers aren't. */
    const nearest = (at: { x: number; y: number }, r: number): Place | null => {
      if (!this.map.getLayer("place-halo")) return null;
      let best: Place | null = null, close = Infinity;
      for (const hit of this.map.queryRenderedFeatures([[at.x - r, at.y - r], [at.x + r, at.y + r]], { layers: ["place-core", "place-halo"] })) {
        const place = this.places.get(String(hit.properties.key));
        if (!place) continue;
        const p = this.map.project([place.lon, place.lat]);
        const d = Math.hypot(p.x - at.x, p.y - at.y);
        if (d < close) { close = d; best = place; }
      }
      return best;
    };
    // The solid dot is between about 1.6 and 6 pixels across depending on zoom, so a fixed
    // 12-pixel reach meant a card appeared whenever the cursor was merely near the map.
    // Hovering now means hovering the dot, with two pixels of grace. Clicking stays
    // forgiving, because a click is deliberate and a miss is annoying.
    const dotAt = (zoom: number) => {
      const along = Math.min(1, Math.max(0, (zoom - 12) / 5));
      return 1 + along * 2.6 + (0.6 + along * 1.8);
    };
    this.map.on("click", (e) => { const place = nearest(e.point, 18); if (place) on.place(place); });
    let frame = 0, over: Place | null = null;
    this.map.on("mousemove", (e) => {
      if (frame || e.originalEvent.buttons) return;
      const point = e.point;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (this.gone) return;
        const place = nearest(point, dotAt(this.map.getZoom()) + 2);
        if (place === over) return;
        over = place;
        this.map.getCanvas().style.cursor = place ? "pointer" : "";
        on.hover(place);
      });
    });
    this.map.on("mouseout", () => { over = null; on.hover(null); });
    this.map.on("moveend", () => { const c = this.map.getCenter(); on.moved({ lat: c.lat, lon: c.lng }); });
    this.slow = window.setTimeout(on.failed, 20_000);
    void this.ready.then(() => clearTimeout(this.slow));
    // The credits start folded behind their button, so they don't cover the cards.
    this.map.once("load", () => box.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"));
    this.onPin = on.pin;
  }
  private onPin: (id: string) => void;
  private gone = false;

  /** Runs once the style is in, and never after the map has been taken down. */
  private when(act: () => void) {
    void this.ready.then(() => this.gone || act());
  }

  /** The character breathes at a gentle frame rate, and nothing moves while another tab is open. */
  setActive(active: boolean) {
    clearInterval(this.ticker);
    if (active) {
      this.map.resize();
      if (!calm()) this.ticker = window.setInterval(() => document.visibilityState === "visible" && this.map.triggerRepaint(), 45);
    }
  }

  setBase(base: LatLon) {
    this.base = base;
    this.lights.setBase(base);
    this.setLit(this.lit);
    this.when(() => this.go(base, 15.3));
  }

  go(to: LatLon, zoom = 15.7) {
    const view = { center: [to.lon, to.lat] as [number, number], zoom, pitch: 58, offset: [0, -40] as [number, number] };
    if (calm()) this.map.jumpTo(view);
    else this.map.flyTo({ ...view, duration: 1600, curve: 1.3 });
  }

  /**
   * A trackpad sends a web page no rotate gesture at all, in any browser, so two fingers
   * can only ever pan and pinch. Hold shift and the same two fingers turn the city
   * sideways and lean the camera over, which is the gesture people reach for.
   */
  private turnable(box: HTMLElement) {
    box.addEventListener("wheel", (e: WheelEvent) => {
      if (!e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      this.map.jumpTo({
        bearing: this.map.getBearing() + e.deltaX * 0.35,
        pitch: Math.max(0, Math.min(72, this.map.getPitch() - e.deltaY * 0.3)),
      });
    }, { passive: false, capture: true });
    const compass = box.querySelector<HTMLElement>(".maplibregl-ctrl-compass");
    compass?.setAttribute("aria-label", "Compass. Drag to turn and tilt the map, tap to face north");
    compass?.setAttribute("title", "Drag to turn and tilt · tap for north");
  }

  home() {
    this.go(this.base, 15.3);
  }

  /** Snap the camera angle without moving the center. */
  setView(mode: "top" | "tilt" | "side") {
    const opts: Record<string, { pitch: number; bearing?: number }> = {
      top:  { pitch: 0 },
      tilt: { pitch: 58 },
      side: { pitch: 72, bearing: (this.map.getBearing() + 90) % 360 },
    };
    const v = opts[mode] ?? opts.tilt;
    this.map.easeTo({ ...v, duration: 700 });
  }

  /** Show or update the pulsing blue dot for the user's real GPS position. */
  setUserDot(pos: { lat: number; lon: number }) {
    this.when(() => {
      const SOURCE = "user-pos";
      const data = { type: "FeatureCollection" as const, features: [{ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [pos.lon, pos.lat] }, properties: {} }] };
      if (this.map.getSource(SOURCE)) {
        (this.map.getSource(SOURCE) as GeoJSONSource).setData(data);
      } else {
        this.map.addSource(SOURCE, { type: "geojson", data });
        this.map.addLayer({ id: "user-pulse", type: "circle", source: SOURCE, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 10, 17, 22], "circle-color": "#4fc3f7", "circle-opacity": 0.22, "circle-blur": 0.6 } });
        this.map.addLayer({ id: "user-dot", type: "circle", source: SOURCE, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 4, 17, 8], "circle-color": "#29b6f6", "circle-stroke-color": "#fff", "circle-stroke-width": 2.5, "circle-opacity": 1 } });
      }
    });
  }

  setLit(lit: LatLon[]) {
    this.lit = lit;
    this.when(() => this.map.setPaintProperty("city", "fill-extrusion-color", glow(this.base, lit)));
  }

  setPlaces(places: (Place & { color: string })[]) {
    this.when(() => {
      this.places = new Map(places.map((p, i) => [String(i), p]));
      (this.map.getSource("places") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: places.map((p, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { key: String(i), name: p.name, color: p.color } })),
      });
    });
  }

  setPins(pins: Pin[]) {
    this.when(() => {
      this.lights.setBeams(pins);
      const keep = new Set(pins.map((p) => p.id));
      for (const [id, { marker }] of this.markers) if (!keep.has(id)) { marker.remove(); this.markers.delete(id); }
      for (const p of pins) {
        let entry = this.markers.get(p.id);
        if (!entry) {
          const element = document.createElement("button");
          element.addEventListener("click", (e) => (e.stopPropagation(), this.onPin(p.id)));
          entry = { marker: new Marker({ element, anchor: "bottom" }).setLngLat([p.lon, p.lat]).addTo(this.map), html: "" };
          this.markers.set(p.id, entry);
        }
        const el = entry.marker.setLngLat([p.lon, p.lat]).getElement();
        el.className = `${el.className.split(" ").filter((c) => c.startsWith("maplibregl")).join(" ")} seed${p.faint ? " faint" : ""}${p.focused ? " focused" : ""}${p.isNew ? " newborn" : ""}`;
        el.style.setProperty("--c", p.color);
        el.setAttribute("aria-label", p.label);
        if (entry.html !== p.icon) el.innerHTML = entry.html = p.icon;
      }
    });
  }

  destroy() {
    this.gone = true;
    clearInterval(this.ticker);
    clearTimeout(this.slow);
    this.map.remove();
  }
}
