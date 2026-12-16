// Draws him and the mission beams inside the real map, with three.js sharing its canvas.
import { MercatorCoordinate, type CustomLayerInterface, type Map as GlMap } from "maplibre-gl";
import * as THREE from "three";
import { breathe, calm, makeHuman } from "../three/human.ts";

export interface Beam { id: string; lat: number; lon: number; color: string; faint: boolean; isNew: boolean }

const beamMaterial = (color: string, power: number) =>
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(color) }, p: { value: power } },
    vertexShader: "varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "uniform vec3 c; uniform float p; varying float h; void main(){ gl_FragColor = vec4(c, p * pow(1. - h, 2.2)); }",
  });

export class LightLayer implements CustomLayerInterface {
  readonly id = "lights";
  readonly type = "custom";
  readonly renderingMode = "3d";
  private map!: GlMap;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private me = makeHuman();
  private ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 48), new THREE.MeshBasicMaterial({ color: 0x5ff0d0, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  private beams = new Map<string, { group: THREE.Group; born: number }>();
  private started = performance.now();

  constructor(private base: { lat: number; lon: number }) {
    this.scene.add(new THREE.HemisphereLight(0xd9fff4, 0x0a2a36, 2.2));
    const sun = new THREE.DirectionalLight(0xffd9a0, 2.2);
    sun.position.set(30, 60, 40);
    this.scene.add(sun, this.me, this.ring);
    this.ring.rotation.x = -Math.PI / 2;
  }

  onAdd(map: GlMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
  }

  onRemove() {
    for (const { group } of this.beams.values()) this.drop(group);
    this.renderer.dispose();
  }

  /** Metres east (x) and south (z) of the base. */
  private offset(lat: number, lon: number): [number, number] {
    const o = MercatorCoordinate.fromLngLat([this.base.lon, this.base.lat]);
    const p = MercatorCoordinate.fromLngLat([lon, lat]);
    const unit = o.meterInMercatorCoordinateUnits();
    return [(p.x - o.x) / unit, (p.y - o.y) / unit];
  }

  private drop(group: THREE.Group) {
    this.scene.remove(group);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }

  setBase(base: { lat: number; lon: number }) {
    this.base = base;
  }

  setBeams(beams: Beam[]) {
    for (const { group } of this.beams.values()) this.drop(group);
    const before = this.beams;
    this.beams = new Map();
    for (const b of beams) {
      const group = new THREE.Group();
      const [x, z] = this.offset(b.lat, b.lon);
      group.position.set(x, 0, z);
      const power = b.faint ? 0.28 : 0.85;
      const tall = new THREE.Mesh(new THREE.CylinderGeometry(5, 9, 420, 20, 1, true), beamMaterial(b.color, power));
      tall.position.y = 210;
      const wide = new THREE.Mesh(new THREE.CylinderGeometry(26, 34, 90, 28, 1, true), beamMaterial(b.color, power * 0.4));
      wide.position.y = 45;
      group.add(tall, wide);
      this.scene.add(group);
      const born = before.get(b.id)?.born ?? (b.isNew && !calm() ? performance.now() + 900 : -1e6);
      this.beams.set(b.id, { group, born });
    }
  }

  render(_gl: unknown, args: { defaultProjectionData: { mainMatrix: ArrayLike<number> } }) {
    const now = performance.now();
    const t = calm() ? 0 : (now - this.started) / 1000;
    const size = 17 * 2 ** (15.6 - this.map.getZoom());
    this.me.scale.setScalar(size);
    this.me.rotation.y = (-this.map.getBearing() * Math.PI) / 180;
    breathe(this.me, t);
    this.ring.position.y = 1;
    this.ring.scale.setScalar(size * 1.5 * (1 + Math.sin(t * 2.2) * 0.07));
    for (const { group, born } of this.beams.values()) {
      const k = Math.min(1, Math.max(0, (now - born) / 1400));
      const grown = 1 - (1 - k) ** 4;
      group.scale.set(1 + (1 - grown) * 5, Math.max(0.001, grown), 1 + (1 - grown) * 5);
    }
    const o = MercatorCoordinate.fromLngLat([this.base.lon, this.base.lat]);
    const s = o.meterInMercatorCoordinateUnits();
    const model = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).scale(new THREE.Vector3(s, -s, s)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    this.camera.projectionMatrix = new THREE.Matrix4().fromArray(Array.from(args.defaultProjectionData.mainMatrix)).multiply(model);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }
}
