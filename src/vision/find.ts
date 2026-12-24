// Encontrar la diana en una foto. Se sabe cómo es: se prueba el dibujo en muchos lugares y tamaños, y se afina
// donde más se parece, primero como un círculo y después con la perspectiva entera.

import { R } from "../app/board.ts";
import { features, sample, type Features, type Frame } from "./frame.ts";
import { project, scaled, spun, through, type H3, type P2 } from "./plane.ts";

interface Probe {
  x: number;
  y: number;
  hue: number;
  luma: number;
}
const LOOK = { red: [1, 0.24], green: [-1, 0.2], cream: [0.16, 1], black: [0.05, 0] } as const;

/** Puntos de la diana con el color que tiene que haber ahí. */
function probes(radii: readonly (readonly [number, "single" | "ring" | "out"])[], sides: readonly number[]): Probe[] {
  const out: Probe[] = [];
  const put = (r: number, turn: number, look: readonly [number, number]) => out.push({ x: Math.sin(turn) * r, y: Math.cos(turn) * r, hue: look[0], luma: look[1] });
  for (let i = 0; i < 20; i++) for (const side of sides) {
    const turn = ((i + side) / 20) * Math.PI * 2;
    for (const [r, kind] of radii) put(r, turn, kind === "out" ? LOOK.black : kind === "ring" ? (i % 2 ? LOOK.green : LOOK.red) : i % 2 ? LOOK.cream : LOOK.black);
  }
  for (let i = 0; i < 10; i++) put(1.25, i * 0.628, LOOK.green);
  for (let i = 0; i < 4; i++) put(0.28, i * 1.57, LOOK.red);
  return out;
}
const ROUGH = probes([[5.6, "single"], [8.2, "single"], [10.17, "ring"], [12.4, "single"], [14.7, "single"], [16.5, "ring"]], [-0.2, 0.2]);
const FINE = probes([[3.4, "single"], [6, "single"], [8.4, "single"], [9.35, "single"], [9.95, "ring"], [10.42, "ring"], [11, "single"], [13, "single"], [15, "single"], [15.68, "single"], [16.25, "ring"], [16.76, "ring"], [17.35, "out"], [19.2, "out"]], [-0.4, -0.2, 0, 0.2, 0.4]);

/** Cuánto se parece la foto al dibujo puesto ahí, de −1 a 1: correlación del color y de la luz por separado. */
function likeness(f: Features, h: H3, points: readonly Probe[]): number {
  let [n, sa, sb, sA, sB, saa, sbb, sAA, sBB, saA, sbB] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of points) {
    const w = h[6] * p.x + h[7] * p.y + h[8];
    const x = (h[0] * p.x + h[1] * p.y + h[2]) / w;
    const y = (h[3] * p.x + h[4] * p.y + h[5]) / w;
    const a = sample(f.hue, f.width, f.height, x, y);
    if (a !== a) continue;
    const b = sample(f.luma, f.width, f.height, x, y);
    n++;
    sa += a; sb += b; sA += p.hue; sB += p.luma;
    saa += a * a; sbb += b * b; sAA += p.hue * p.hue; sBB += p.luma * p.luma;
    saA += a * p.hue; sbB += b * p.luma;
  }
  // Si una parte queda fuera de la foto, vale menos.
  const seen = n / points.length;
  if (seen < 0.72) return -1;
  const r = (xy: number, x: number, y: number, xx: number, yy: number) => (n * xy - x * y) / Math.sqrt(Math.max(1e-9, (n * xx - x * x) * (n * yy - y * y)));
  return (0.5 * r(saA, sa, sA, saa, sAA) + 0.5 * r(sbB, sb, sB, sbb, sBB)) * (0.6 + 0.4 * seen);
}

const ANCHORS: readonly P2[] = [[0, R.doubleOut], [R.doubleOut, 0], [0, -R.doubleOut], [-R.doubleOut, 0]];

/** Mueve los cuatro puntos de apoyo mientras el parecido suba. `rigid` sólo corre, agranda, gira y aplasta. */
function climb(f: Features, start: H3, points: readonly Probe[], from: number, to: number, rigid: boolean): { h: H3; score: number } {
  let at = ANCHORS.map(([x, y]) => project(start, x, y)) as [number, number][];
  let h = start;
  let score = likeness(f, h, points);
  const attempt = (next: [number, number][]) => {
    const guess = through(ANCHORS, next);
    const s = likeness(f, guess, points);
    if (s <= score + 1e-6) return false;
    [at, h, score] = [next, guess, s];
    return true;
  };
  const middle = (): P2 => [(at[0][0] + at[1][0] + at[2][0] + at[3][0]) / 4, (at[0][1] + at[1][1] + at[2][1] + at[3][1]) / 4];
  for (let step = from; step >= to; step *= 0.6) {
    for (let round = 0; round < 6; round++) {
      let better = false;
      for (const s of [step, -step]) {
        better = attempt(at.map(([x, y]) => [x + s, y])) || better;
        better = attempt(at.map(([x, y]) => [x, y + s])) || better;
        const [cx, cy] = middle();
        const r = Math.max(8, Math.hypot(at[0][0] - cx, at[0][1] - cy));
        const k = s / r;
        better = attempt(at.map(([x, y]) => [cx + (x - cx) * (1 + k), cy + (y - cy) * (1 + k)])) || better;
        better = attempt(at.map(([x, y]) => [cx + (x - cx) * (1 + k), y])) || better;
        better = attempt(at.map(([x, y]) => [x, cy + (y - cy) * (1 + k)])) || better;
        better = attempt(at.map(([x, y]) => [x - (y - cy) * k, y + (x - cx) * k])) || better;
        // Aplastada en diagonal.
        better = attempt(at.map(([x, y]) => [x + (y - cy) * k, y + (x - cx) * k])) || better;
        if (!rigid) for (let i = 0; i < 4; i++) for (const axis of [0, 1]) better = attempt(at.map((p, j) => (j === i ? (axis ? [p[0], p[1] + s] : [p[0] + s, p[1]]) : p))) || better;
      }
      if (!better) break;
    }
  }
  return { h, score };
}

export interface Found {
  /** De centímetros de la diana a píxeles de la foto. */
  h: H3;
  /** Qué tan seguro está, de 0 a 1. */
  score: number;
}

/** Lo que tiene que parecerse para creerle. */
export const SURE = 0.62;

const flat = (cx: number, cy: number, r: number, squash: number, lean: number, roll: number): H3 => {
  const k = r / R.doubleOut;
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  // Aplastar a lo largo de `lean`: se gira, se achica un eje y se vuelve a girar.
  const [a, b, d] = [c * c * squash + s * s, c * s * (squash - 1), s * s * squash + c * c];
  return spun([a * k, -b * k, cx, b * k, -d * k, cy, 0, 0, 1], roll);
};

/** Busca la diana en toda la foto. Tarda del orden de una décima de segundo. */
export function findBoard(frame: Frame): Found | null {
  const small = features(frame, 150);
  const { width, height } = small;
  let best: { h: H3; score: number }[] = [];
  const keep = (h: H3, score: number, cx: number, cy: number, r: number) => {
    if (best.length >= 7 && score <= best[best.length - 1].score) return;
    // De cada lugar alcanza con el mejor.
    const near = best.findIndex((o) => Math.hypot(o.h[2] - cx, o.h[5] - cy) < r * 0.2);
    if (near >= 0) {
      if (best[near].score >= score) return;
      best.splice(near, 1);
    }
    best.push({ h, score });
    best = best.sort((a, b) => b.score - a.score).slice(0, 7);
  };
  const scan = (squash: number, lean: number) => {
    const least = Math.min(width, height);
    for (let r = least * 0.15; r < least * 0.62; r *= 1.075) {
      const step = Math.max(1, r * 0.065);
      const inside = r * 0.72;
      for (let cy = inside; cy <= height - inside; cy += step) for (let cx = inside; cx <= width - inside; cx += step) {
        const h = flat(cx, cy, r, squash, lean, 0);
        // El centro es verde y rojo entre negro y crema: con pocos puntos ya se descarta casi todo.
        const score = likeness(small, h, ROUGH);
        if (score > 0.22) keep(h, score, cx, cy, r);
      }
    }
  };
  const middle = features(frame, 260);
  const large = features(frame, 640);
  const up = small.scale / middle.scale;
  const settle = (): Found | null => {
  if (!best.length) return null;
  const refined = best.slice(0, 5).map((o) => climb(middle, scaled(o.h, up), ROUGH, up * 2.2, 0.5, true)).sort((a, b) => b.score - a.score).slice(0, 2);
  const last = refined.map((o) => climb(large, scaled(climb(middle, o.h, FINE, 2, 0.3, false).h, middle.scale / large.scale), FINE, 1.8, 0.12, false)).sort((a, b) => b.score - a.score)[0];
  return { h: scaled(last.h, large.scale), score: last.score };
  };
  scan(1, 0);
  const straight = settle();
  if (straight && straight.score >= SURE) return straight;
  // De costado se ve como un óvalo: se prueba aplastada para cada lado.
  for (const lean of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) scan(0.72, lean);
  const leaning = settle();
  return leaning && leaning.score > (straight?.score ?? 0) ? leaning : straight;
}

/** La sigue de un cuadro al otro, desde donde estaba. */
export function followBoard(frame: Frame, h: H3): Found {
  const mid = features(frame, 360);
  const big = features(frame, 640);
  const first = climb(mid, scaled(h, 1 / mid.scale), FINE, 3, 0.4, false);
  const last = climb(big, scaled(first.h, mid.scale / big.scale), FINE, 0.9, 0.15, false);
  return { h: scaled(last.h, big.scale), score: last.score };
}
