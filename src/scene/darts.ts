// Los dardos: el modelo, el vuelo desde la mano, el temblor al clavarse y la salida cuando se los retira.

import { FACE } from "./dartboard.ts";
import { TAU, Spring, clamp, easeOut, euler, lerp, mulQ, seeded, turnX, type Quat, type V3 } from "./math.ts";
import type { Mesh } from "./dartboard.ts";

/** posición, normal, uv, parte */
export const DART_STRIDE = 9;
/** posición, giro, color, extra */
export const DART_FLOATS = 16;
export const MAX_DARTS = 48;

export interface Flight {
  name: string;
  css: string;
  /** Lineal. */
  color: readonly [number, number, number];
  style: number;
}
const flight = (name: string, css: string, style: number): Flight => {
  const n = parseInt(css.slice(1), 16);
  return { name, css, style, color: [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2) as unknown as Flight["color"] };
};
/** Una pluma por jugador. Los colores se distinguen de a pares y contra la diana. */
export const FLIGHTS: readonly Flight[] = [
  flight("Amarilla", "#f0b424", 0),
  flight("Celeste", "#58b7e6", 1),
  flight("Naranja", "#ee6c1d", 2),
  flight("Violeta", "#9a63d8", 3),
  flight("Blanca", "#efe8d8", 0),
  flight("Verde lima", "#9ccb3b", 2),
  flight("Rosa", "#ee6fa4", 3),
  flight("Azul", "#3a63d6", 1),
];

/** El dardo mira a la pared: la punta en (0, 0, 0) y la cola hacia +z. En centímetros, un poco más corto que uno de verdad. */
export function dartMesh(): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const vertex = (p: V3, n: V3, u: number, v: number, part: number) => {
    vertices.push(...p, ...n, u, v, part);
    return vertices.length / DART_STRIDE - 1;
  };
  const turned = (profile: readonly (readonly [number, number])[], part: number, sides: number) => {
    const rows = profile.map(([r, z], i) => {
      const a = profile[Math.max(0, i - 1)];
      const b = profile[Math.min(profile.length - 1, i + 1)];
      const [dr, dz] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dr, dz) || 1;
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = (k / sides) * TAU;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        return vertex([c * r, s * r, z], [(c * dz) / l, (s * dz) / l, -dr / l], t, z, part);
      });
    });
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = 0; k < sides; k++) indices.push(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i][k], rows[i + 1][k + 1], rows[i + 1][k]);
  };
  turned([[0.004, 0], [0.05, 0.35], [0.105, 0.9], [0.115, 2.6], [0.115, 3.0]], 0, 14);
  turned([[0.115, 2.9], [0.24, 3.05], [0.31, 3.35], [0.33, 4.0], [0.345, 4.1], [0.35, 7.1], [0.33, 7.25], [0.30, 7.7], [0.2, 7.95], [0.16, 8.0]], 1, 22);
  turned([[0.16, 7.95], [0.2, 8.05], [0.2, 8.4], [0.135, 8.6], [0.12, 9.6], [0.15, 10.2], [0.15, 10.6], [0.09, 11.0]], 2, 12);
  // Cuatro plumas, con el perfil clásico: suben rápido, siguen derechas y bajan en diagonal.
  const outline: [number, number][] = [[9.9, 0.1], [10.7, 1.15], [11.5, 1.72], [12.6, 1.86], [13.6, 1.8], [14.2, 1.45], [14.55, 0.12]];
  for (let k = 0; k < 4; k++) {
    const a = (k + 0.5) * (TAU / 4);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const n: V3 = [-s, c, 0];
    const rows = outline.map(([z, w]) => [0, 0.33, 0.66, 1].map((t) => vertex([c * w * t, s * w * t, z], n, (w * t) / 1.86, z, 3)));
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < 3; j++) indices.push(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i + 1][j]);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

interface Dart {
  key: string;
  at: V3;
  flight: Flight;
  rest: Quat;
  /** De dónde viene. */
  from: V3;
  /** Segundos desde que salió de la mano; negativo si todavía espera. */
  age: number;
  travel: number;
  landed: boolean;
  /** Cuánto tembló al clavarse. */
  force: number;
  axis: number;
  leaving: number | null;
  glow: Spring;
  seed: number;
}

const FLY = 0.2;
const LEAVE = 0.34;

export class Darts {
  #list: Dart[] = [];
  #count = 0;
  readonly data = new Float32Array(MAX_DARTS * DART_FLOATS);
  reduced = false;
  onHit?: (x: number) => void;

  get size(): number {
    return this.#count;
  }

  /** Deja clavados estos dardos: los nuevos vuelan, los que ya no están se retiran. */
  show(darts: readonly { key: string; x: number; y: number; color: number }[], instant = false): void {
    const wanted = new Set(darts.map((d) => d.key));
    for (const dart of this.#list) if (!wanted.has(dart.key) && dart.leaving === null) dart.leaving = instant ? LEAVE : 0;
    let wait = 0;
    for (const { key, x, y, color } of darts) {
      if (this.#list.some((d) => d.key === key && d.leaving === null)) continue;
      const seed = [...key].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) + x * 131 + y * 17;
      const random = seeded(Math.abs(Math.round(seed * 97)) + 1);
      // Entran con la cola un poco levantada, y cada uno girado a su manera.
      const pitch = turnX(-(0.10 + random() * 0.13));
      const yaw = euler((random() - 0.5) * 0.16, 0, 0);
      const spin: Quat = [0, 0, Math.sin(random() * 3), Math.cos(random() * 3)];
      const size = Math.hypot(...spin);
      const rest = mulQ(mulQ(yaw, pitch), spin.map((v) => v / size) as Quat);
      const quick = instant || this.reduced;
      this.#list.push({
        key, at: [x, y, FACE - 0.55], flight: FLIGHTS[color % FLIGHTS.length], rest,
        from: [x * 0.4 + 16 + random() * 6, y * 0.4 - 20, FACE + 118], age: quick ? FLY : -wait, travel: FLY, landed: quick, force: 0, axis: random() * TAU, leaving: null, glow: new Spring(0, 0.22), seed: random(),
      });
      wait += 0.09;
    }
  }

  glow(key: string | null): void {
    for (const dart of this.#list) dart.glow.target = dart.key === key ? 1 : 0;
  }

  step(dt: number): boolean {
    let active = false;
    this.#count = 0;
    this.#list = this.#list.filter((d) => d.leaving === null || d.leaving < LEAVE);
    for (const dart of this.#list) {
      dart.age += dt;
      dart.glow.step(dt);
      if (!dart.glow.settled(0.01)) active = true;
      if (dart.leaving !== null) {
        dart.leaving += dt;
        active = true;
      }
      if (!dart.landed) {
        active = true;
        if (dart.age >= dart.travel) {
          dart.landed = true;
          dart.force = 1;
          this.onHit?.(dart.at[0]);
        }
      }
      if (this.#count >= MAX_DARTS || dart.age < 0) continue;
      const k = clamp(dart.age / dart.travel);
      const since = dart.age - dart.travel;
      // Al clavarse queda vibrando: rápido al principio y se muere en medio segundo.
      const shake = dart.force && since < 0.6 ? Math.sin(since * 105) * Math.exp(-since * 8.5) * 0.075 : 0;
      if (dart.force && since < 0.6) active = true;
      const wob = mulQ(euler(Math.cos(dart.axis) * shake, 0, 0), turnX(Math.sin(dart.axis) * shake));
      let pos: V3 = [lerp(dart.from[0], dart.at[0], k), lerp(dart.from[1], dart.at[1], k) + Math.sin(k * Math.PI) * 4, lerp(dart.from[2], dart.at[2], k)];
      let size = 1;
      if (dart.leaving !== null) {
        const out = easeOut(dart.leaving / LEAVE);
        pos = [pos[0] + out * 5, pos[1] - out * 9, pos[2] + out * 34];
        size = this.reduced ? 1 - out : 1 - out ** 3;
      }
      const q = mulQ(wob, dart.rest);
      const { color, style } = dart.flight;
      this.data.set([...pos, size, ...q, ...color, style, dart.glow.value, dart.seed, 0, 0], this.#count * DART_FLOATS);
      this.#count++;
    }
    return active;
  }
}
