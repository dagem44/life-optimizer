import * as THREE from "three";
import { breathe, calm, makeHuman } from "../three/human.ts";

export type Spot = "food" | "bed" | "weights" | "people" | "shelf";
export interface RoomMood { lamp: number; hour: number; books: number; trophies: number }

const anchors: Record<Spot, [number, number, number]> = {
  food: [2.35, 2.7, -2.2], bed: [-2.2, 1.35, -1.9], weights: [-1.2, 0.8, 2.3], people: [-2.9, 3.8, 0.7], shelf: [-2.9, 1.95, 2.1],
};

/** A soft disc of light, drawn once and shared by everything that glows. */
let hazeMap: THREE.Texture | null = null;
function haze(): THREE.Texture {
  if (hazeMap) return hazeMap;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const paint = canvas.getContext("2d")!;
  const fade = paint.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, "rgba(255,255,255,0.85)");
  fade.addColorStop(0.35, "rgba(255,255,255,0.28)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  paint.fillStyle = fade;
  paint.fillRect(0, 0, size, size);
  hazeMap = new THREE.CanvasTexture(canvas);
  return hazeMap;
}
const halo = (color: number, size: number, x: number, y: number, z: number) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haze(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  return s;
};

/** His room, floating in the dark. Returns a handle the React side drives. */
export function makeRoom(canvas: HTMLCanvasElement, place: (spot: Spot, x: number, y: number, show: boolean) => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Without this, a lamp at intensity 10 is just a bright patch. With it, light falls off
  // the way light does, and the warm corner reads as warmth rather than a lighter colour.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  // Lambert is the flattest lit material there is: no falloff, no sheen, so the room read
  // as a diagram of a room. Standard at high roughness keeps the painted, matte look he
  // likes and gives the shapes somewhere for the light to turn.
  const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.03 });
  const glow = (color: number) => new THREE.MeshBasicMaterial({ color });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    room.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number, c: number | THREE.Material, x: number, y: number, z: number) =>
    add(new THREE.BoxGeometry(w, h, d), typeof c === "number" ? mat(c) : c, x, y, z);

  const ambient = new THREE.HemisphereLight(0x9fe8ee, 0x3a1f3a, 0.85);
  const sun = new THREE.DirectionalLight(0xffc9a0, 3.6);
  // Moved across so the shadows fall into the room rather than behind the furniture,
  // which is the difference between things sitting on the floor and floating over it.
  sun.position.set(-4.5, 9, 6.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 8, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -0.0015;
  sun.shadow.normalBias = 0.02;
  scene.add(ambient, sun);

  // Shell: plum walls and a deep lagoon floor, with glowing seams.
  box(6, 0.3, 6, 0x14505c, 0, -0.15, 0);
  for (let i = -2; i < 3; i++) box(0.03, 0.01, 6, 0x0c3a45, i * 1.2, 0.004, 0);
  box(6, 4.4, 0.2, 0x8a3558, 0, 2.2, -3.1);
  box(0.2, 4.4, 6.2, 0x6f2a52, -3.1, 2.2, -0.1);
  box(6, 0.07, 0.05, glow(0xff7d9c), 0, 0.05, -2.97);
  box(0.05, 0.07, 6, glow(0x4fe0c6), -2.97, 0.05, 0);
  // Window
  const sky = new THREE.MeshBasicMaterial({ color: 0x2b6c8f });
  box(1.9, 1.5, 0.06, 0xffe3b3, 0.1, 2.75, -2.98);
  add(new THREE.PlaneGeometry(1.65, 1.25), sky, 0.1, 2.75, -2.94).receiveShadow = false;
  const orb = add(new THREE.CircleGeometry(0.2, 24), glow(0xfff3c2), 0.5, 3, -2.93);
  box(0.06, 1.3, 0.05, 0xffe3b3, 0.1, 2.75, -2.92);
  // Bed
  box(1.7, 0.35, 2.5, 0x3a1735, -2.1, 0.2, -1.6);
  box(1.6, 0.28, 2.4, 0xfff0dc, -2.1, 0.5, -1.6);
  box(1.64, 0.1, 1.6, 0xffb347, -2.1, 0.67, -1.15);
  box(1, 0.18, 0.5, 0xffd9d2, -2.1, 0.74, -2.5);
  // Fridge
  box(1.05, 2.3, 0.95, 0x4fb9b0, 2.35, 1.15, -2.45);
  box(1.06, 0.03, 0.96, 0x2c7f7b, 2.35, 1.5, -2.45);
  box(0.05, 0.5, 0.05, 0xeafff8, 2, 1.85, -1.95);
  box(0.05, 0.7, 0.05, 0xeafff8, 2, 1, -1.95);
  // Rug
  add(new THREE.CylinderGeometry(1.4, 1.4, 0.05, 48), mat(0xff5d73), 0.7, 0.03, 0.9);
  add(new THREE.CylinderGeometry(1.12, 1.12, 0.06, 48), mat(0xffb347), 0.7, 0.035, 0.9);
  add(new THREE.CylinderGeometry(0.8, 0.8, 0.065, 48), mat(0x1b7480), 0.7, 0.04, 0.9);
  // TV
  box(0.5, 0.55, 1.5, 0x3a1735, 2.55, 0.28, 0.1);
  box(0.08, 0.95, 1.5, 0x08202a, 2.6, 1.1, 0.1);
  const screen = new THREE.MeshBasicMaterial({ color: 0x5ff0d0 });
  add(new THREE.PlaneGeometry(1.36, 0.8), screen, 2.55, 1.1, 0.1).rotation.y = -Math.PI / 2;
  const tvLight = new THREE.PointLight(0x5ff0d0, 5, 4);
  tvLight.position.set(1.9, 1.1, 0.1);
  room.add(tvLight);
  // Photos
  [[0.1, 2.5], [0.75, 2.75], [0.3, 3.2], [0.95, 3.35]].forEach(([z, y], i) => {
    box(0.05, 0.5, 0.42, 0xfff0dc, -2.97, y!, z!);
    box(0.06, 0.38, 0.31, [0xff5d73, 0x63c7ff, 0x8fe36b, 0xffb347][i]!, -2.95, y!, z!);
  });
  // Shelf: a book for each belief the AI has about him
  box(0.5, 0.06, 1.3, 0x3a1735, -2.75, 1.1, 2.1);
  box(0.5, 0.06, 1.3, 0x3a1735, -2.75, 0.5, 2.1);
  const books = Array.from({ length: 16 }, (_, i) => {
    const b = box(0.28, 0.32 + (i % 3) * 0.06, 0.1, [0xff5d73, 0xffb347, 0x4fe0c6, 0xd59bff, 0x63c7ff][i % 5]!, -2.72, (i < 8 ? 1.3 : 0.7) + (i % 3) * 0.03, 1.58 + (i % 8) * 0.145);
    b.visible = false;
    return b;
  });
  // Drawers with the lamp on top
  box(1, 0.7, 0.6, 0x9a4a3c, -0.75, 0.35, -2.6);
  box(0.8, 0.04, 0.62, 0x5e2a2c, -0.75, 0.45, -2.59);
  const shade = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), mat(0x08202a), -0.75, 0.9, -2.6);
  add(new THREE.CylinderGeometry(0.14, 0.24, 0.28, 20), shade, -0.75, 1.2, -2.6);
  const lamp = new THREE.PointLight(0xffc766, 10, 6);
  lamp.position.set(-0.75, 1.5, -2.1);
  room.add(lamp);
  // A bright surface isn't a glow. This is the air around the bulb catching the light,
  // which is most of what makes a lit room at night look lit rather than painted.
  room.add(halo(0xffc766, 2.2, -0.75, 1.2, -2.55));
  room.add(halo(0x5ff0d0, 1.6, 1.9, 0.75, 1.1));
  // Dumbbell
  for (const x of [-0.5, 0.5]) add(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 24), mat(0x08202a), -1.2 + x, 0.24, 2.2).rotation.z = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 10), mat(0x9fe8ee), -1.2, 0.24, 2.2).rotation.z = Math.PI / 2;
  // One glowing plant for each place he has been
  const plants = Array.from({ length: 5 }, (_, i) => {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.6 + i * 0.08, 6), mat(0x1b7480));
    stem.position.y = 0.3;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), glow([0x4fe0c6, 0xff7d9c, 0xffb347, 0xd59bff, 0x8fe36b][i]!));
    bulb.position.y = 0.66 + i * 0.07;
    g.add(stem, bulb);
    g.position.set(1.05 + (i % 3) * 0.26, 0, -2.7 + (i > 2 ? 0.28 : 0));
    g.visible = false;
    room.add(g);
    return g;
  });

  const me = makeHuman();
  me.position.set(0.7, 0.07, 0.9);
  me.rotation.y = 0.7;
  me.scale.setScalar(1.15);
  room.add(me);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  // The room used to turn about twenty-six degrees and nothing else: no zoom, no way to
  // look down into it or up at it. It is a room he is meant to want to be in, so it
  // should move like one.
  const SWEEP = 0.9;                 // how far round either side
  const [LOW, HIGH] = [0.3, 1.02];   // from low across the floor to looking down into it
  const [NEAR, WIDE] = [0.72, 1.32]; // how close he can get, and how far back
  const RESTING = 0.588;             // the elevation the room was fixed at before
  let yaw = 0, tilt = RESTING, zoom = 1, frame = 0, active = true;
  const held = new Map<number, { x: number; y: number }>();
  const began = new Map<number, { x: number; y: number }>();
  let apart = 0, lastTap = 0, tappedAt = { x: 0, y: 0 };
  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (calm()) requestAnimationFrame(draw);
  };
  const watcher = new ResizeObserver(size);
  watcher.observe(canvas);

  const p = new THREE.Vector3();
  function draw(ms = 0) {
    const t = calm() ? 0 : ms / 1000;
    breathe(me, t);
    screen.color.setHSL(0.45 + Math.sin(t * 0.7) * 0.08, 0.75, 0.6);
    plants.forEach((g, i) => (g.rotation.z = Math.sin(t * 0.8 + i) * 0.06));
    room.position.y = Math.sin(t * 0.6) * 0.06;
    // Far enough back to fit the room in whichever direction is tighter.
    const far = 19.500 * Math.max(1, 0.86 / camera.aspect);
    const a = 0.76 + yaw;
    const reach = far * 1.0095 * zoom;
    const flat = Math.cos(tilt) * reach;
    camera.position.set(Math.sin(a) * flat, Math.sin(tilt) * reach + 1, Math.cos(a) * flat);
    camera.lookAt(0, 1.2, 0);
    renderer.render(scene, camera);
    for (const [spot, at] of Object.entries(anchors) as [Spot, [number, number, number]][]) {
      p.set(...at).add(room.position).project(camera);
      const x = ((p.x + 1) / 2) * canvas.clientWidth;
      const y = ((1 - p.y) / 2) * canvas.clientHeight;
      // z past 1 means the thing is behind the camera, where a label pointing at it is
      // nonsense. Whether there's room on the page for it is the page's business.
      place(spot, x, y, p.z < 1 && x > -32 && x < canvas.clientWidth + 32 && y < canvas.clientHeight - 16);
    }
  }
  const loop = (ms: number) => {
    if (!active || calm()) return;
    draw(ms);
    frame = requestAnimationFrame(loop);
  };
  const clamp = THREE.MathUtils.clamp;
  /** Somewhere to get back to, for anyone who has turned the room upside down. */
  const reset = () => {
    yaw = 0; tilt = RESTING; zoom = 1;
    if (calm()) draw();
  };
  const gap = () => {
    const [a, b] = [...held.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent) => {
    // A pointer id the browser doesn't know about throws here, which must not take the
    // rest of the gesture down with it.
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not a real pointer */ }
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    began.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (held.size === 2) apart = gap();
  };
  const move = (e: PointerEvent) => {
    const was = held.get(e.pointerId);
    if (!was) return;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (held.size >= 2) {
      // Two fingers pinch, which is the gesture everyone tries first.
      const now = gap();
      if (apart > 0 && now > 0) zoom = clamp(zoom * (apart / now), NEAR, WIDE);
      apart = now;
    } else {
      yaw = clamp(yaw - (e.clientX - was.x) * 0.005, -SWEEP, SWEEP);
      tilt = clamp(tilt + (e.clientY - was.y) * 0.004, LOW, HIGH);
    }
    if (calm()) draw();
  };
  const up = (e: PointerEvent) => {
    held.delete(e.pointerId);
    const from = began.get(e.pointerId);
    began.delete(e.pointerId);
    if (held.size < 2) apart = 0;
    // Two quick taps in the same spot put the room back. A phone never fires dblclick,
    // so this is worked out from the taps themselves and covers a mouse as well.
    const still = from ? Math.hypot(e.clientX - from.x, e.clientY - from.y) < 10 : false;
    const when = performance.now();
    if (!still) { lastTap = 0; return; }
    if (when - lastTap < 340 && Math.hypot(e.clientX - tappedAt.x, e.clientY - tappedAt.y) < 28) {
      lastTap = 0;
      reset();
      return;
    }
    lastTap = when;
    tappedAt = { x: e.clientX, y: e.clientY };
  };
  const roll = (e: WheelEvent) => {
    e.preventDefault();
    zoom = clamp(zoom * (1 + e.deltaY * 0.0012), NEAR, WIDE);
    if (calm()) draw();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", roll, { passive: false });

  return {
    mood({ lamp: power, hour, books: n, trophies }: RoomMood) {
      lamp.intensity = 2 + power * 26;
      shade.color.setHSL(0.11, 0.9, 0.35 + power * 0.42);
      const dayTime = hour >= 7 && hour < 17, dusk = (hour >= 17 && hour < 20) || (hour >= 5 && hour < 7);
      sky.color.set(dayTime ? 0x7fd8e6 : dusk ? 0xff8f6b : 0x123a5c);
      orb.material = glow(dayTime ? 0xfff3c2 : dusk ? 0xffd27a : 0xdff6ff);
      sun.intensity = dayTime ? 2.6 : dusk ? 2 : 1.3;
      ambient.intensity = dayTime ? 2 : 1.4;
      books.forEach((b, i) => (b.visible = i < n));
      plants.forEach((g, i) => (g.visible = i < trophies));
      if (calm()) draw();
    },
    setActive(on: boolean) {
      active = on;
      cancelAnimationFrame(frame);
      if (on) { size(); frame = requestAnimationFrame(calm() ? draw : loop); }
    },
    destroy() {
      cancelAnimationFrame(frame);
      active = false;
      watcher.disconnect();
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      renderer.dispose();
    },
  };
}
