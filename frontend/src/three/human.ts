import * as THREE from "three";

export interface Human extends THREE.Group {
  torso: THREE.Mesh;
  arms: [THREE.Group, THREE.Group];
}

/** The character: about 2.6 units tall, feet at y = 0. A friendly stand-in until real scans. */
export function makeHuman(shirt = 0xff5d73): Human {
  const g = new THREE.Group() as Human;
  const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
  const skin = mat(0x9a6543), tee = mat(shirt), shorts = mat(0x103440), hair = mat(0x1c120d), shoe = mat(0xfff4e4);
  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geometry, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 6, 14);
  g.torso = add(g, cap(0.3, 0.5), tee, 0, 1.42);
  g.torso.scale.set(1, 1, 0.78);
  add(g, new THREE.SphereGeometry(0.31, 24, 18), skin, 0, 2.24).scale.set(0.92, 1.08, 0.95);
  add(g, new THREE.SphereGeometry(0.325, 24, 12, 0, 7, 0, 1.45), hair, 0, 2.3, -0.02);
  add(g, cap(0.1, 0.12), skin, 0, 1.92);
  g.arms = [-1, 1].map((s) => {
    add(g, new THREE.SphereGeometry(0.032, 8, 8), hair, s * 0.11, 2.25, 0.285);
    const arm = new THREE.Group();
    arm.position.set(s * 0.38, 1.72, 0);
    arm.rotation.z = s * 0.14;
    add(arm, cap(0.1, 0.2), tee, 0, -0.14);
    add(arm, cap(0.08, 0.46), skin, 0, -0.46);
    g.add(arm);
    add(g, cap(0.14, 0.3), shorts, s * 0.16, 0.84);
    add(g, cap(0.095, 0.42), skin, s * 0.16, 0.42);
    add(g, new THREE.BoxGeometry(0.2, 0.13, 0.36), shoe, s * 0.16, 0.07, 0.05);
    return arm;
  }) as Human["arms"];
  return g;
}

export function breathe(h: Human, t: number) {
  h.torso.position.y = 1.42 + Math.sin(t * 1.8) * 0.012;
  h.arms[0].rotation.x = -Math.sin(t * 0.9) * 0.07;
  h.arms[1].rotation.x = Math.sin(t * 0.9) * 0.07;
}

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
