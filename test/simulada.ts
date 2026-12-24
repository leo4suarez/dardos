// Fotos de mentira para probar la cámara: la foto real de la diana, vista desde otro lado, con dardos clavados.

import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import type { Frame } from "../src/vision/frame.ts";
import { type H3, type P2 } from "../src/vision/plane.ts";

type V3 = readonly [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

const png = PNG.sync.read(readFileSync(new URL("./fotos/tablero.png", import.meta.url)));
export const PHOTO: Frame = { width: png.width, height: png.height, data: png.data };
/** Dónde está la diana en esa foto, medido aparte sobre los aros. */
const IN_PHOTO: H3 = [19.91646, -0.0679, 554.49349, 0.0703, -20.14597, 532.55694, 0.00053, -0.00093, 1];

export function randomizer(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Scene {
  width: number;
  height: number;
  /** Dónde está la cámara, en centímetros desde el centro de la diana. */
  eye: V3;
  /** A qué punto de la pared mira. */
  look?: P2;
  /** Cuánto abarca el lado largo, en grados. */
  fov?: number;
  roll?: number;
  /** De dónde viene la luz. */
  lamp?: V3;
  light?: number;
  noise?: number;
  /** Cuánto se tiñe la sombra: hacia el azul, o hacia el rojo si es negativo. */
  tint?: number;
  darts?: readonly { x: number; y: number; color: V3; /** Hacia dónde cuelga la cola. */ lean: P2; twist?: number; /** Largo y grosor, contra uno común. */ size?: number }[];
  seed?: number;
}

export function shoot(scene: Scene): { frame: Frame; h: H3 } {
  const { width, height, eye, look = [0, 0], fov = 65, roll = 0, lamp = [-40, 110, 90], light = 1, noise = 5, tint = 0.05, darts = [], seed = 1 } = scene;
  const random = randomizer(seed);
  const f = Math.max(width, height) / 2 / Math.tan((fov * Math.PI) / 360);
  const forward = unit(add([look[0], look[1], 0], eye, -1));
  let right = unit(cross(forward, [0, 1, 0]));
  let up = cross(right, forward);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  [right, up] = [add([right[0] * c, right[1] * c, right[2] * c], up, s), add([up[0] * c, up[1] * c, up[2] * c], right, -s)];
  const toImage = (p: V3): [number, number, number] => {
    const d = add(p, eye, -1);
    const z = dot(d, forward);
    return [width / 2 + (f * dot(d, right)) / z, height / 2 - (f * dot(d, up)) / z, z];
  };
  // Un punto (x, y, 0) de la pared va a K·[r1 r2 t].
  const t: V3 = [-dot(eye, right), -dot(eye, up), -dot(eye, forward)];
  const row = (u: V3, k: number, m: number) => [u, forward].map((v, i) => [v[0], v[1], i ? t[2] : u === right ? t[0] : t[1]].map((n) => n * (i ? m : k))).reduce((a, b) => a.map((n, i) => n + b[i]));
  const raw = [...row(right, f, width / 2), ...row(up, -f, height / 2), forward[0], forward[1], t[2]];
  const h = raw.map((n) => n / raw[8]) as unknown as H3;

  const color = new Float32Array(width * height * 3);
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    const ray = add(add(forward, right, (px + 0.5 - width / 2) / f), up, -(py + 0.5 - height / 2) / f);
    const k = -eye[2] / ray[2];
    const [x, y] = [eye[0] + ray[0] * k, eye[1] + ray[1] * k];
    const w = IN_PHOTO[6] * x + IN_PHOTO[7] * y + 1;
    const [u, v] = [(IN_PHOTO[0] * x + IN_PHOTO[1] * y + IN_PHOTO[2]) / w, (IN_PHOTO[3] * x + IN_PHOTO[4] * y + IN_PHOTO[5]) / w];
    const o = (py * width + px) * 3;
    const wall: V3 = [148 + 22 * Math.sin(x * 0.21) * Math.sin(y * 0.17), 96, 70];
    const inside = Math.hypot(x, y) < 22.6 && u > 1 && v > 1 && u < PHOTO.width - 2 && v < PHOTO.height - 2;
    const [x0, y0] = [Math.floor(u - 0.5), Math.floor(v - 0.5)];
    const [a, b] = [u - 0.5 - x0, v - 0.5 - y0];
    // La lámpara cae más de un lado que del otro.
    const fall = 1 / (1 + ((x - lamp[0] * 0.3) ** 2 + (y - lamp[1] * 0.3) ** 2) / 3600);
    for (let ch = 0; ch < 3; ch++) {
      const at = (i: number, j: number) => PHOTO.data[((y0 + j) * PHOTO.width + x0 + i) * 4 + ch];
      color[o + ch] = (inside ? (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b : wall[ch]) * fall * light;
    }
  }

  // Cada dardo es una nube de puntos: punta, barril, caña y cuatro plumas.
  const depth = new Float32Array(width * height).fill(Infinity);
  const shade = new Float32Array(width * height);
  const blob = (p: V3, radius: number, put: (i: number, z: number) => void) => {
    const [x, y, z] = toImage(p);
    const r = Math.max(0.55, (radius * f) / z);
    for (let v = Math.floor(y - r); v <= Math.ceil(y + r); v++) for (let u = Math.floor(x - r); u <= Math.ceil(x + r); u++)
      if (u >= 0 && v >= 0 && u < width && v < height && Math.hypot(u + 0.5 - x, v + 0.5 - y) <= r) put(v * width + u, z);
  };
  for (const d of darts) {
    const axis = unit([d.lean[0], d.lean[1], 1]);
    const k = d.size ?? 1;
    const side = unit(cross(axis, [0, 1, 0]));
    const over = cross(side, axis);
    const parts: { p: V3; r: number; c: V3 }[] = [];
    const root: V3 = [d.x, d.y, 0];
    for (let l = 0; l < 15.5; l += 0.06) {
      const metal: V3 = l < 2.6 ? [150, 150, 152] : l < 7.6 ? (Math.floor(l * 5) % 2 ? [170, 140, 84] : [116, 92, 52]) : [26, 26, 28];
      parts.push({ p: add(root, axis, l * k), r: l < 2.6 ? 0.11 : l < 7.6 ? 0.33 : 0.2, c: metal });
    }
    for (let q = 0; q < 4; q++) {
      const turn = (q * Math.PI) / 2 + (d.twist ?? 0.6);
      const out = add([side[0] * Math.cos(turn), side[1] * Math.cos(turn), side[2] * Math.cos(turn)], over, Math.sin(turn));
      for (let l = 11.4; l < 15.6; l += 0.08) for (let e = 0; e < Math.min(1.9, (l - 11.4) * 1.5); e += 0.08) parts.push({ p: add(add(root, axis, l * k), out, e), r: 0.07, c: q % 2 ? d.color : [d.color[0] * 0.75, d.color[1] * 0.75, d.color[2] * 0.75] });
    }
    for (const { p, r } of parts) {
      const k = lamp[2] / (lamp[2] - p[2]);
      blob([lamp[0] + (p[0] - lamp[0]) * k, lamp[1] + (p[1] - lamp[1]) * k, 0], r, (i) => (shade[i] = Math.min(0.6, shade[i] + 0.3)));
    }
    for (const { p, r, c: paint } of parts) blob(p, r, (i, z) => {
      if (z >= depth[i]) return;
      depth[i] = z;
      for (let ch = 0; ch < 3; ch++) color[i * 3 + ch] = paint[ch] * light * 0.9;
    });
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const dark = depth[i] < Infinity ? 1 : 1 - shade[i];
    const grain = (random() + random() + random() - 1.5) * noise * 1.4;
    for (let ch = 0; ch < 3; ch++) data[i * 4 + ch] = color[i * 3 + ch] * dark * (1 + (ch - 1) * tint * Math.min(1, (1 - dark) * 2)) + grain + (random() - 0.5) * noise;
    data[i * 4 + 3] = 255;
  }
  return { frame: { width, height, data }, h };
}
