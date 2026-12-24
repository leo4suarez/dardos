// El podio: tres cajones de madera sobre el mostrador, con los premios arriba: copas en el bar de fútbol, un dardo de oro en el nocturno.

import { CUPS } from "./cellar.ts";
import type { V3 } from "./math.ts";
import { Mesher, rgb } from "./mesher.ts";

/** Dónde está: a la derecha de la diana, sobre la misma pared. */
export const PODIUM = { x: 330, top: -26 };
/** Del primero al tercero: el centro, el alto y el medio ancho de cada cajón. */
export const STEPS = [
  { x: 0, high: 17, half: 12.5, cup: "mundo", cupHigh: 28 },
  { x: -25.5, high: 11, half: 12.5, cup: "orejona", cupHigh: 26 },
  { x: 25.5, high: 7, half: 12.5, cup: "barrio", cupHigh: 24 },
] as const;
const DEPTH = [13, 37] as const;
/** La lámina con los nombres: un renglón por puesto. */
export const PLATE = { w: 1024, h: 1536 };

/** Un dardo de oro parado en su base: el premio del bar nocturno. */
function goldenDart(m: Mesher, x: number, y: number, z: number): void {
  const gold = rgb("#e0ae48");
  m.box([x - 5.4, y, z - 5.4], [x + 5.4, y + 1.3, z + 5.4], "wood", rgb("#1c110b"), 0.35);
  m.box([x - 4.3, y + 1.3, z - 4.3], [x + 4.3, y + 4.6, z + 4.3], "wood", rgb("#2b170c"), 0.35);
  m.box([x - 2.6, y + 2, z + 4.3], [x + 2.6, y + 3.8, z + 4.45], "metal", gold, 0.08);
  m.lathe([x, y + 4.6, z], [[3.2, 0], [3.2, 0.4], [1.5, 0.9], [0.5, 1.5], [0.16, 2.0], [0.16, 4.9], [0.62, 5.3], [1.02, 6], [1.08, 6.7]], "metal", gold, 32);
  for (let i = 0; i < 9; i++) m.lathe([x, y + 11.3 + i * 0.72, z], [[1.08, 0], [1.08, 0.46], [0.9, 0.52], [0.9, 0.66], [1.08, 0.72]], "metal", gold, 32);
  m.lathe([x, y + 17.75, z], [[1.08, 0], [0.98, 0.8], [0.5, 1.3], [0.42, 1.5], [0.42, 10.4], [0.2, 10.7]], "metal", gold, 24);
  const fin: readonly (readonly [number, number])[] = [[0.4, 20.6], [3.5, 23.6], [3.7, 27.2], [2.9, 28.4], [0.4, 27.6]];
  for (let k = 0; k < 4; k++) {
    const a = (k + 0.32) * (Math.PI / 2);
    const at = ([r, h]: readonly [number, number], out = 0): V3 => [x + Math.cos(a) * r - Math.sin(a) * out, y + h, z + Math.sin(a) * r + Math.cos(a) * out];
    for (const side of [-0.07, 0.07]) {
      m.quad([at(fin[0], side), at(fin[1], side), at(fin[2], side), at(fin[4], side)], "metal", gold);
      m.quad([at(fin[4], side), at(fin[2], side), at(fin[3], side), at(fin[4], side)], "metal", gold);
    }
    m.tube(fin.map((p) => at(p)), 0.13, "metal", gold, 7);
  }
}

/** Una jarra de peltre, para el tercero. */
function tankard(m: Mesher, x: number, y: number, z: number): void {
  const bronze = rgb("#b0703c");
  m.lathe([x, y, z], [[0.1, 0], [5.2, 0], [5.4, 0.5], [5.1, 1.2], [4.7, 1.7], [4.6, 5.4], [4.75, 5.7], [4.75, 6.3], [4.55, 6.6], [4.3, 13.6], [4.5, 14.1], [4.3, 14.6], [3.9, 14.4], [3.8, 13.4], [0.1, 13.2]], "metal", bronze, 44);
  m.tube([[x + 4.3, y + 12.4, z], [x + 7.4, y + 12.7, z], [x + 8.6, y + 10.2, z], [x + 7.9, y + 6, z], [x + 6.1, y + 3.6, z], [x + 4.6, y + 3.7, z]], 0.62, "metal", bronze, 14);
}

export function podium(m: Mesher, places: number, night: boolean): void {
  const { x, top } = PODIUM;
  const [dark, mid] = [rgb("#4a2814"), rgb("#6d3f20")];
  m.box([x - 130, top - 7, 2], [x + 130, top, 48], "wood", dark, 0.9);
  m.box([x - 128, top - 120, 2], [x + 128, top - 7, 42], "wood", rgb("#2a160b"), 0.4);
  for (let i = 0; i < 11; i++) m.box([x - 122 + i * 22.4, top - 60, 41], [x - 104 + i * 22.4, top - 12, 43.4], "wood", dark, 0.7);
  STEPS.slice(0, places).forEach(({ x: dx, high, half, cup }, i) => {
    const [a, b] = [x + dx - half, x + dx + half];
    m.box([a, top, DEPTH[0]], [b, top + high, DEPTH[1]], "wood", mid, 0.45);
    m.box([a - 0.6, top + high - 1.6, DEPTH[0] - 0.4], [b + 0.6, top + high, DEPTH[1] + 0.7], "wood", dark, 0.35);
    const face = DEPTH[1] + 0.05;
    m.quad([[a + 0.5, top + 0.4, face], [b - 0.5, top + 0.4, face], [b - 0.5, top + high - 1.7, face], [a + 0.5, top + high - 1.7, face]], "plate", mid, plateRect(i, (high - 2.1) / (half * 2 - 1)));
    const z = (DEPTH[0] + DEPTH[1]) / 2;
    if (night && i === 0) goldenDart(m, x + dx, top + high, z);
    else if (night && i === 2) tankard(m, x + dx, top + high, z);
    else m.scaled(5.6, [x + dx, top + high, z], () => CUPS[cup](m as never, [0, 0, 0]));
  });
}

/** Cada cajón tiene otra proporción: se recorta del medio de su renglón lo que le entra. */
function plateRect(i: number, ratio: number): readonly [number, number, number, number] {
  const row = PLATE.h / 3;
  const high = Math.min(row, PLATE.w * ratio);
  const y = row * i + (row - high) / 2;
  return [0, y / PLATE.h, 1, (y + high) / PLATE.h];
}

/** Escribe puesto y nombre. `hand` es la letra de cada bar. */
export function paintPlate(names: readonly string[], hand: string, colors: readonly string[]): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = PLATE.w;
  canvas.height = PLATE.h;
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const row = PLATE.h / 3;
  names.slice(0, 3).forEach((name, i) => {
    const step = STEPS[i];
    const high = Math.min(row, (PLATE.w * (step.high - 2.1)) / (step.half * 2 - 1));
    ctx.save();
    ctx.translate(PLATE.w / 2, row * (i + 0.5));
    ctx.fillStyle = colors[i];
    const single = high < 330;
    const put = (text: string, size: number, y: number, room: number) => {
      ctx.font = `400 ${size}px ${hand}`;
      const fit = Math.min(1, room / ctx.measureText(text).width);
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(fit, Math.sqrt(fit));
      ctx.fillText(text, 0, 0);
      ctx.restore();
    };
    if (single) put(`${i + 1}. ${name}`, high * 0.68, 0, PLATE.w * 0.88);
    else {
      put(`${i + 1}`, high * 0.52, -high * 0.2, 400);
      put(name, high * 0.4, high * 0.26, PLATE.w * 0.88);
    }
    ctx.restore();
  });
  return canvas;
}
