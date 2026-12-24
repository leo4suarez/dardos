// Encontrar los dardos: se endereza la diana, se la compara con cómo estaba antes y sobre lo que cambió se calza un
// dardo entero, con su punta, su barril y su pluma. Así la punta aparece aunque la caña negra se pierda en lo negro.

import { R, ringAt, sectorAt } from "../app/board.ts";
import type { Frame } from "./frame.ts";
import { type H3, type P2, type Viewpoint } from "./plane.ts";

/** Milímetro por píxel, y hasta dónde se mira. */
export const CELL = 0.1;
const HALF = 27;
export const SIDE = Math.round((HALF * 2) / CELL);

/** La diana vista de frente, como si la cámara estuviera justo adelante. RGB, un milímetro por píxel. */
export type Flat3 = Float32Array;

export const cellOf = (x: number, y: number): [number, number] => [(x + HALF) / CELL, (HALF - y) / CELL];
export const pointOf = (px: number, py: number): [number, number] => [px * CELL - HALF, HALF - py * CELL];

export function straighten(frame: Frame, h: H3): Flat3 {
  const out = new Float32Array(SIDE * SIDE * 3);
  const { width, height, data } = frame;
  for (let py = 0; py < SIDE; py++) for (let px = 0; px < SIDE; px++) {
    const [x, y] = pointOf(px + 0.5, py + 0.5);
    const w = h[6] * x + h[7] * y + h[8];
    const u = (h[0] * x + h[1] * y + h[2]) / w - 0.5;
    const v = (h[3] * x + h[4] * y + h[5]) / w - 0.5;
    const o = (py * SIDE + px) * 3;
    if (!(u >= 0 && v >= 0 && u < width - 1 && v < height - 1)) {
      out[o] = -1;
      continue;
    }
    const [x0, y0] = [u | 0, v | 0];
    const [a, b] = [u - x0, v - y0];
    const i = (y0 * width + x0) * 4;
    const j = i + width * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (data[i + c] * (1 - a) + data[i + 4 + c] * a) * (1 - b) + (data[j + c] * (1 - a) + data[j + 4 + c] * a) * b;
  }
  return out;
}

const median = (list: number[]): number => list.sort((a, b) => a - b)[list.length >> 1] ?? 0;

/** Cuando no se la vio vacía: se la imagina, con el color que más se repite en cada zona. */
export function imagined(now: Flat3): Flat3 {
  const zones = new Map<number, number[][]>();
  const zone = new Int16Array(SIDE * SIDE);
  const rings = { cup: 0, bull: 1, inner: 2, treble: 3, outer: 4, double: 5, out: 6 } as const;
  for (let py = 0; py < SIDE; py++) for (let px = 0; px < SIDE; px++) {
    const [x, y] = pointOf(px + 0.5, py + 0.5);
    const r = Math.hypot(x, y);
    const ring = rings[ringAt(r)];
    const id = ring * 20 + (ring < 2 ? 0 : sectorAt(x, y));
    zone[py * SIDE + px] = id;
    // Con uno de cada nueve píxeles alcanza.
    if (px % 3 || py % 3 || now[(py * SIDE + px) * 3] < 0 || r > R.board - 0.6) continue;
    let bag = zones.get(id);
    if (!bag) zones.set(id, (bag = [[], [], []]));
    for (let c = 0; c < 3; c++) bag[c].push(now[(py * SIDE + px) * 3 + c]);
  }
  const color = new Map([...zones].map(([id, bag]) => [id, bag.map(median)]));
  // Una zona tapada por un dardo se corrige con las otras de su mismo color.
  for (const [id, own] of color) {
    const [ring, sector] = [Math.floor(id / 20), id % 20];
    if (ring < 2) continue;
    const kin = Array.from({ length: 10 }, (_, k) => color.get(ring * 20 + ((sector + k * 2) % 20))).filter((c): c is number[] => Boolean(c));
    const usual = [0, 1, 2].map((c) => median(kin.map((k) => k[c])));
    if (own.some((v, c) => Math.abs(v - usual[c]) > 26 + usual[c] * 0.22)) color.set(id, usual);
  }
  const out = new Float32Array(now.length);
  zone.forEach((id, i) => {
    const c = color.get(id);
    if (!c || now[i * 3] < 0) out[i * 3] = -1;
    else out.set(c, i * 3);
  });
  return out;
}

/** Cerca de un alambre o de una letra la comparación no es de fiar. */
function trusted(x: number, y: number, guessed: boolean): boolean {
  const r = Math.hypot(x, y);
  if (!guessed) return true;
  if (r > 17.5) return false;
  const turn = (Math.atan2(x, y) / (Math.PI * 2)) * 20 + 0.5;
  const side = Math.abs(turn - Math.round(turn)) * 0.314 * r;
  const rim = Math.min(...[R.cup, R.bull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map((w) => Math.abs(r - w)));
  return rim > 0.2 && (side > 0.19 || r < R.bull) && r > R.bull + 0.3;
}

/** Cuánto pesa que una sombra venga teñida: más alto ve mejor el bronce, y también más sombras de color. */
const SHADE = 2.4;

/** Cuánto cambió cada punto, de 0 a 1. Donde no se puede saber queda −1. `slack` son los píxeles que se le perdona al encuadre. */
export function changes(now: Flat3, before: Flat3, guessed: boolean, slack: number): Float32Array {
  // La luz pudo cambiar entera: se la empareja antes de comparar.
  const gain = [0, 1, 2].map((c) => {
    const ratios: number[] = [];
    for (let i = 0; i < SIDE * SIDE; i += 37) if (now[i * 3] >= 0 && before[i * 3] >= 0 && before[i * 3 + c] > 40) ratios.push(now[i * 3 + c] / before[i * 3 + c]);
    return ratios.length > 50 ? Math.max(0.5, Math.min(2, median(ratios))) : 1;
  });
  const out = new Float32Array(SIDE * SIDE).fill(-1);
  const reach = slack ? [0, -slack, slack] : [0];
  // Con poca luz todo cambia menos, y con mucho ruido todo cambia un poco: los límites salen de la foto.
  const tones: number[] = [];
  const jitter: number[] = [];
  for (let i = 0; i < SIDE * SIDE; i += 23) if (now[i * 3] >= 0 && before[i * 3] >= 0) {
    const [x, y] = pointOf(i % SIDE, Math.floor(i / SIDE));
    if (x * x + y * y > 400) continue;
    tones.push(now[i * 3 + 1]);
    jitter.push(Math.abs(now[i * 3 + 1] - before[i * 3 + 1] * gain[1]));
  }
  tones.sort((a, b) => a - b);
  const level = Math.max(0.3, Math.min(1.1, (tones[Math.floor(tones.length * 0.88)] ?? 200) / 200));
  const low = Math.max((guessed ? 22 : 11) * level, median(jitter) * (guessed ? 2.6 : 3.4));
  const high = low + (guessed ? 38 : 26) * level;
  for (let py = slack; py < SIDE - slack; py++) for (let px = slack; px < SIDE - slack; px++) {
    const i = (py * SIDE + px) * 3;
    if (now[i] < 0 || before[i] < 0) continue;
    const [x, y] = pointOf(px + 0.5, py + 0.5);
    if (!trusted(x, y, guessed)) continue;
    let least = Infinity;
    for (const dy of reach) for (const dx of reach) {
      const j = i + (dy * SIDE + dx) * 3;
      if (before[j] < 0) continue;
      const [r0, g0, b0] = [before[j] * gain[0], before[j + 1] * gain[1], before[j + 2] * gain[2]];
      let d = Math.max(Math.abs(now[i] - r0), Math.abs(now[i + 1] - g0), Math.abs(now[i + 2] - b0));
      const lit = r0 + g0 + b0;
      const k = (now[i] + now[i + 1] + now[i + 2]) / Math.max(1, lit);
      // Una sombra es lo mismo con menos luz: baja pareja en los tres colores.
      if (k < 1 && k > 0.16 && lit > 110 * level) {
        const off = Math.max(Math.abs(now[i] - r0 * k), Math.abs(now[i + 1] - g0 * k), Math.abs(now[i + 2] - b0 * k));
        d = Math.min(d, off * SHADE + (k < 0.3 ? (0.3 - k) * lit * 0.5 : 0));
      }
      if (d < least) least = d;
      if (least < low) break;
    }
    out[py * SIDE + px] = Math.max(0, Math.min(1, (least - low) / (high - low)));
  }
  return out;
}

export interface Spot {
  x: number;
  y: number;
  /** Qué tan bien calzó, de 0 a 1. */
  sure: number;
}

/** Un punto del dardo: a qué altura está desde la punta, cuánto se aparta del eje (`off`) y qué parte es. */
interface Bit {
  l: number;
  side: number;
  over: number;
  part: number;
}
const [POINT, BARREL, SHAFT, FLIGHT, BEYOND, FLANK, NONE] = [0, 1, 2, 3, 4, 5, 6];
/** Lo que pesa cada parte. Lo que sobra resta: ahí no tendría que haber nada. */
const WEIGHT = [0.7, 1.35, 0.25, 1.15, -0.75, -0.9];
const BITS: Bit[] = [];
{
  const put = (part: number, l: number, side = 0, over = 0) => BITS.push({ l, side, over, part });
  for (let l = 0.25; l < 2.6; l += 0.3) put(POINT, l);
  for (let l = 3; l < 7.8; l += 0.3) for (const s of [-0.18, 0.18]) put(BARREL, l, s);
  for (let l = 8.2; l < 11.2; l += 0.4) put(SHAFT, l);
  for (const l of [12.2, 13.4, 14.6]) for (let a = 0; a < 8; a++) for (const r of [0.6, 1.25]) put(FLIGHT, l, Math.cos(a * 0.785) * r, Math.sin(a * 0.785) * r);
  for (let l = -0.45; l > -2.4; l -= 0.3) for (const s of [-0.12, 0.12]) put(BEYOND, l, s);
  for (let l = 0.8; l < 7.6; l += 0.5) for (const s of [-0.95, 0.95]) put(FLANK, l, s);
}
/** Dónde empieza y termina la pluma, sobre el eje. */
const FEATHER = [11.9, 15.3].map((l) => BITS.push({ l, side: 0, over: 0, part: NONE }) - 1);
const COUNT = WEIGHT.map((_, part) => BITS.filter((b) => b.part === part).length);

/**
 * El dardo visto desde la cámara y calcado sobre la diana: lo que está más lejos de la pared se corre hacia afuera
 * del punto que la cámara tiene enfrente. Cada punto cae en `punta · m + c`.
 */
function cast(lean: P2, view: Viewpoint): Float32Array {
  const size = Math.hypot(lean[0], lean[1], 1);
  const axis = [lean[0] / size, lean[1] / size, 1 / size];
  const away = Math.max(28, view.distance);
  const out = new Float32Array(BITS.length * 3);
  BITS.forEach((b, i) => {
    const m = away / (away - Math.max(-3, b.l * axis[2]));
    out[i * 3] = m;
    out[i * 3 + 1] = axis[0] * b.l * m + view.foot[0] * (1 - m) + (b.part === FLIGHT ? b.side * m : 0);
    out[i * 3 + 2] = axis[1] * b.l * m + view.foot[1] * (1 - m) + (b.part === FLIGHT ? b.over * m : 0);
  });
  return out;
}

/** Los corrimientos de costado dependen de para dónde se ve ir el dardo, y eso cambia con la punta. */
function fit(map: Float32Array, bits: Float32Array, lean: P2, x: number, y: number): number {
  const at = BARREL_MIDDLE * 3;
  const [ex, ey] = [x * bits[at] + bits[at + 1] - x, y * bits[at] + bits[at + 2] - y];
  const long = Math.hypot(ex, ey) || 1;
  const [nx, ny] = [-ey / long, ex / long];
  const sum = [0, 0, 0, 0, 0, 0];
  const seen = [0, 0, 0, 0, 0, 0];
  // Lo que su propia pluma tapa no cuenta: si no, le conviene esconderse entero atrás de ella.
  const [f0, f1] = [FEATHER[0] * 3, FEATHER[1] * 3];
  const [ax, ay] = [x * bits[f0] + bits[f0 + 1], y * bits[f0] + bits[f0 + 2]];
  const [fx, fy] = [x * bits[f1] + bits[f1 + 1] - ax, y * bits[f1] + bits[f1 + 2] - ay];
  const ff = Math.max(1e-6, fx * fx + fy * fy);
  const veil = (1.55 * (bits[f0] + bits[f1])) / 2;
  for (let i = 0; i < BITS.length; i++) {
    const { part, side } = BITS[i];
    if (part === NONE) break;
    let u = x * bits[i * 3] + bits[i * 3 + 1];
    let v = y * bits[i * 3] + bits[i * 3 + 2];
    if (part !== FLIGHT) {
      u += nx * side * bits[i * 3];
      v += ny * side * bits[i * 3];
      const t = Math.max(0, Math.min(1, ((u - ax) * fx + (v - ay) * fy) / ff));
      const [gx, gy] = [u - ax - fx * t, v - ay - fy * t];
      if (gx * gx + gy * gy < veil * veil) continue;
    }
    const [px, py] = [((u + HALF) / CELL) | 0, ((HALF - v) / CELL) | 0];
    if (px < 0 || py < 0 || px >= SIDE || py >= SIDE) continue;
    const e = map[py * SIDE + px];
    if (e < 0) continue;
    sum[part] += e;
    seen[part]++;
  }
  let score = 0;
  // Lo que no se puede mirar cuenta como «puede ser»: ni ayuda ni castiga.
  for (let part = 0; part < 6; part++) score += WEIGHT[part] * ((sum[part] + 0.4 * (COUNT[part] - seen[part])) / COUNT[part]);
  // Cuánto cuelgan los dardos de verdad: casi derechos de costado y la cola un poco arriba.
  return score - 0.5 * (lean[0] / 0.24) ** 2 * 0.22 - 0.5 * ((lean[1] - 0.14) / 0.2) ** 2 * 0.22;
}
const BARREL_MIDDLE = BITS.findIndex((b) => b.part === SHAFT);

/** Lo que cambió, en montoncitos de 4 mm: x, y y cuántos cm² son. Las motas sueltas no cuentan. */
function crumbs(map: Float32Array): Float32Array {
  const n = 4;
  const wide = Math.floor(SIDE / n);
  const heap = new Float32Array(wide * wide);
  for (let v = 0; v < wide; v++) for (let u = 0; u < wide; u++) {
    let sum = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) sum += Math.max(0, map[(v * n + y) * SIDE + u * n + x]);
    heap[v * wide + u] = sum;
  }
  const out: number[] = [];
  for (let v = 1; v < wide - 1; v++) for (let u = 1; u < wide - 1; u++) {
    const i = v * wide + u;
    if (heap[i] < 4) continue;
    let company = 0;
    for (const d of [-wide - 1, -wide, -wide + 1, -1, 1, wide - 1, wide, wide + 1]) if (heap[i + d] >= 4) company++;
    if (company < 2 && heap[i] < 10) continue;
    out.push(...pointOf((u + 0.5) * n, (v + 0.5) * n), heap[i] * CELL * CELL);
  }
  return new Float32Array(out);
}

/** Los tramos del dardo, con su grosor: punta, barril, caña y pluma. */
const RODS = [[0, 2.8, 0.32], [2.8, 7.8, 0.6], [7.8, 11.2, 0.5], [11.6, 15.6, 2]] as const;

/** Cuántos cm² de lo que cambió, cerca del dardo, quedan sin explicar. */
function leftover(rest: Float32Array, lean: P2, view: Viewpoint, x: number, y: number, near: number): number {
  const size = Math.hypot(lean[0], lean[1], 1);
  const away = Math.max(28, view.distance);
  const rods = RODS.map(([from, to, r]) => {
    const end = (l: number) => {
      const m = away / (away - l / size);
      return [view.foot[0] + (x + (lean[0] * l) / size - view.foot[0]) * m, view.foot[1] + (y + (lean[1] * l) / size - view.foot[1]) * m, m];
    };
    const [a, b] = [end(from), end(to)];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    return [a[0], a[1], dx, dy, Math.max(1e-6, dx * dx + dy * dy), (r * (a[2] + b[2])) / 2];
  });
  let sum = 0;
  for (let i = 0; i < rest.length; i += 3) {
    let gap = Infinity;
    for (const [ax, ay, dx, dy, dd, r] of rods) {
      const [px, py] = [rest[i] - ax, rest[i + 1] - ay];
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / dd));
      gap = Math.min(gap, Math.hypot(px - dx * t, py - dy * t) - r);
      if (gap <= 0) break;
    }
    if (gap > 0 && gap < near) sum += rest[i + 2] * Math.min(1, gap / 0.3);
  }
  return sum;
}

/** Engorda lo que cambió, para poder buscar salteado sin perder lo fino. */
function widened(map: Float32Array, reach: number): Float32Array {
  let at = map;
  for (const step of [1, SIDE]) {
    const next = new Float32Array(at);
    for (let i = reach * step; i < at.length - reach * step; i++) {
      if (at[i] < 0) continue;
      let most = at[i];
      for (let d = -reach; d <= reach; d++) most = Math.max(most, at[i + d * step]);
      next[i] = most;
    }
    at = next;
  }
  return at;
}

const LEANS: P2[] = [-0.2, 0, 0.2].flatMap((a) => [-0.05, 0.12, 0.3].map((b): P2 => [a, b]));

interface Pose {
  spot: Spot;
  lean: P2;
}

/** El dardo que mejor calza en lo que cambió. */
function best(map: Float32Array, view: Viewpoint, alone: boolean): Pose | null {
  // Con más dardos alrededor siempre va a sobrar algo que no es suyo.
  const [near, most] = alone ? [5, 3] : [2.5, 1.2];
  const wide = widened(map, 2);
  const casts = LEANS.map((lean) => cast(lean, view));
  const rest = crumbs(map);
  if (!rest.length) return null;
  const judge = (on: Float32Array, bits: Float32Array, lean: P2, x: number, y: number, least: number) => {
    const s = fit(on, bits, lean, x, y);
    return s <= least ? s : s - 0.8 * Math.min(most, leftover(rest, lean, view, x, y, near));
  };
  let top: { x: number; y: number; k: number; score: number }[] = [];
  // La punta siempre está cerca de algo que cambió.
  const close = new Uint8Array(41 * 41);
  for (let i = 0; i < rest.length; i += 3) for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) {
    const [a, b] = [Math.round(rest[i]) + 20 + u, Math.round(rest[i + 1]) + 20 + v];
    if (a >= 0 && b >= 0 && a < 41 && b < 41) close[b * 41 + a] = 1;
  }
  for (let y = -20; y <= 20; y += 0.5) for (let x = -20; x <= 20; x += 0.5) {
    if (x * x + y * y > 400 || !close[Math.round(y + 20) * 41 + Math.round(x + 20)]) continue;
    let [k, score] = [0, -Infinity];
    casts.forEach((bits, i) => {
      const s = judge(wide, bits, LEANS[i], x, y, Math.max(0.5, score));
      if (s > score) [k, score] = [i, s];
    });
    if (top.length >= 7 && score <= top[top.length - 1].score) continue;
    const near = top.findIndex((o) => Math.hypot(o.x - x, o.y - y) < 1.1);
    if (near >= 0) {
      if (top[near].score >= score) continue;
      top.splice(near, 1);
    }
    top.push({ x, y, k, score });
    top = top.sort((a, b) => b.score - a.score).slice(0, 7);
  }
  const climb = (on: Float32Array, start: readonly number[], from: number) => {
    let at = [...start];
    let score = judge(on, cast([at[2], at[3]], view), [at[2], at[3]], at[0], at[1], -9);
    for (let step = from; step > 0.03; step *= 0.55) for (let round = 0; round < 6; round++) {
      let better = false;
      // La punta sola, la cola sola, y las dos juntas.
      for (const [a, b, c, d] of MOVES) {
        const next = [at[0] + a * step, at[1] + b * step, at[2] + c * step * 0.09, at[3] + d * step * 0.09];
        const s = judge(on, cast([next[2], next[3]], view), [next[2], next[3]], next[0], next[1], score);
        if (s > score + 1e-5) [at, score, better] = [next, s, true];
      }
      if (!better) break;
    }
    return { at, score };
  };
  const last = top
    .map((o) => climb(wide, [o.x, o.y, ...LEANS[o.k]], 0.4))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((o) => climb(map, o.at, 0.24))
    .sort((a, b) => b.score - a.score)[0];
  return last ? { spot: { x: last.at[0], y: last.at[1], sure: last.score }, lean: [last.at[2], last.at[3]] } : null;
}
const MOVES = [[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1], [1, 0, -1, 0], [-1, 0, 1, 0], [0, 1, 0, -1], [0, -1, 0, 1]] as const;

/** Con el eje ya calzado, camina del barril a la punta hasta donde se termina lo que cambió. */
function sharpen(map: Float32Array, { x, y, sure }: Spot, lean: P2, view: Viewpoint): Spot {
  const size = Math.hypot(lean[0], lean[1], 1);
  const away = Math.max(28, view.distance);
  const m = away / (away - 5 / size);
  const [ex, ey] = [view.foot[0] + (x + (lean[0] * 5) / size - view.foot[0]) * m - x, view.foot[1] + (y + (lean[1] * 5) / size - view.foot[1]) * m - y];
  const long = Math.hypot(ex, ey);
  // De frente no hay eje que caminar.
  if (long < 1.6) return { x, y, sure };
  const [ux, uy] = [ex / long, ey / long];
  const at = (along: number, from: number, to: number) => {
    let most = 0;
    for (let s = from; s <= to + 0.01; s += 0.1) {
      const [px, py] = [((x + ux * along - uy * s + HALF) / CELL) | 0, ((HALF - y - uy * along - ux * s) / CELL) | 0];
      if (px >= 0 && py >= 0 && px < SIDE && py < SIDE) most = Math.max(most, map[py * SIDE + px]);
    }
    return most;
  };
  let end = long * 0.75;
  let gap = 0;
  for (let along = end; along > -1.3; along -= CELL) {
    // Pasada la punta del modelo, lo que se abre para los costados es un alambre y no el dardo.
    const wire = along < 0.2 && (at(along, -0.7, -0.4) > 0.35 || at(along, 0.4, 0.7) > 0.35);
    if (!wire && at(along, -0.2, 0.2) > 0.35) [end, gap] = [along, 0];
    else if ((gap += CELL) > 0.45) break;
  }
  // Si la punta de acero no se llegó a ver, el modelo sabe más que el mapa.
  const shift = end > long * 0.18 ? 0 : end;
  return { x: x + ux * shift, y: y + uy * shift, sure };
}

/** Saca del mapa lo que ya explicó un dardo. */
function explain(map: Float32Array, { x, y }: Spot, lean: P2, view: Viewpoint): void {
  const bits = cast(lean, view);
  BITS.forEach((b, i) => {
    if (b.part > FLIGHT) return;
    const [u, v] = [x * bits[i * 3] + bits[i * 3 + 1], y * bits[i * 3] + bits[i * 3 + 2]];
    const r = (b.part === FLIGHT ? 0.75 : b.part === POINT ? 0.3 : 0.5) * bits[i * 3];
    const [cx, cy] = [(u + HALF) / CELL, (HALF - v) / CELL];
    const reach = Math.ceil(r / CELL);
    for (let py = Math.max(0, Math.floor(cy) - reach); py <= Math.min(SIDE - 1, cy + reach); py++) for (let px = Math.max(0, Math.floor(cx) - reach); px <= Math.min(SIDE - 1, cx + reach); px++)
      if (Math.hypot(px - cx, py - cy) * CELL <= r && map[py * SIDE + px] >= 0) map[py * SIDE + px] = -1;
  });
}

/** Lo que tiene que calzar para decir que ahí hay un dardo. */
export const FIT = 1;

/** Los dardos que hay en un mapa de cambios, hasta `most`. */
function gather(map: Float32Array, view: Viewpoint, most: number, least = FIT): Spot[] {
  const poses: Pose[] = [];
  const without = (skip: number): Float32Array => {
    const left = new Float32Array(map);
    poses.forEach(({ spot, lean }, i) => i !== skip && explain(left, spot, lean, view));
    return left;
  };
  while (poses.length < most) {
    const found = best(without(-1), view, most === 1);
    if (!found || found.spot.sure < least) break;
    poses.push(found);
  }
  // Ahora que se sabe dónde están los otros, se vuelve a mirar cada uno.
  if (poses.length > 1) poses.forEach((_, i) => {
    const again = best(without(i), view, false);
    if (again && again.spot.sure >= least) poses[i] = again;
  });
  return poses.map(({ spot, lean }, i) => sharpen(without(i), spot, lean, view));
}

/** Para una foto suelta. `empty` es la diana vacía, enderezada; sin ella acierta bastante menos. */
export function findDarts(now: Flat3, empty: Flat3 | null, view: Viewpoint, most = 3, slack = 2): Spot[] {
  return gather(changes(now, empty ?? imagined(now), !empty, slack), view, most);
}

const amount = (map: Float32Array): number => {
  const rest = crumbs(map);
  let sum = 0;
  for (let i = 2; i < rest.length; i += 3) sum += rest[i];
  return sum;
};

/** Para la cámara quieta: qué dardos llegaron desde `before`, y si la diana volvió a quedar vacía. */
export function landed(now: Flat3, before: Flat3, empty: Flat3, view: Viewpoint, most: number): { spots: Spot[]; clear: boolean } {
  const [last, first] = [changes(now, before, false, 1), changes(now, empty, false, 1)];
  if (amount(first) < 1.6) return { spots: [], clear: true };
  // Un dardo nuevo no estaba antes ni estaba al principio. Lo que sólo cambió contra lo de antes es uno que sacaron.
  const map = last.map((v, i) => (v < 0 || first[i] < 0 ? -1 : Math.min(v, first[i])));
  if (most < 1 || amount(map) < 1.2) return { spots: [], clear: false };
  // Lo normal es que llegue de a uno. Si así no cierra, llegaron varios juntos.
  const one = gather(map, view, 1);
  if (one.length && (most === 1 || one[0].sure > 1.7 || amount(map) < 16)) return { spots: one, clear: false };
  const some = most > 1 ? gather(map, view, most, 1.3) : [];
  return { spots: some.length > one.length ? some : one, clear: false };
}
