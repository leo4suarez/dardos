// La diana de la foto: el disco, los alambres de acero con sus grapas y la lámina con números y letras.

import { ORDER, R } from "../app/board.ts";
import type { V3 } from "./math.ts";
import { Mesher, type Rgb } from "./mesher.ts";

/** A qué distancia de la pared queda la cara. */
export const FACE = 5;
const THICK = 3.8;
/** posición, normal */
export const DISC_STRIDE = 6;

export interface Mesh {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
}

export function discMesh(): Mesh {
  const sides = 288;
  const vertices: number[] = [0, 0, FACE, 0, 0, 1];
  const indices: number[] = [];
  const soft = 0.32;
  // La cara llega casi hasta el borde; ahí se dobla y baja por el canto.
  const profile: [number, number, number, number][] = [[R.board - soft, FACE, 0, 1]];
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    profile.push([R.board - soft + Math.sin(a) * soft, FACE - soft + Math.cos(a) * soft, Math.sin(a), Math.cos(a)]);
  }
  profile.push([R.board, FACE - soft, 1, 0], [R.board, FACE - THICK, 1, 0]);
  for (const [r, z, nr, nz] of profile)
    for (let k = 0; k <= sides; k++) {
      const [c, s] = [Math.cos((k / sides) * Math.PI * 2), Math.sin((k / sides) * Math.PI * 2)];
      vertices.push(c * r, s * r, z, c * nr, s * nr, nz);
    }
  for (let k = 0; k < sides; k++) indices.push(0, 1 + k, 2 + k);
  for (let i = 0; i + 1 < profile.length; i++)
    for (let k = 0; k < sides; k++) {
      const a = 1 + i * (sides + 1) + k;
      const b = a + sides + 1;
      indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

const STEEL: Rgb = [0.74, 0.735, 0.72];
const WIRE = 0.062;

export function wires(m: Mesher): void {
  const hoop = (r: number, z: number, w: number, sides = 220) =>
    m.revolve([0, 0], Array.from({ length: 11 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      return [r - Math.cos(a) * w, z + Math.sin(a) * w] as const;
    }), "steel", STEEL, sides);
  for (const r of [R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) hoop(r, FACE + 0.035, WIRE);
  hoop(R.bull, FACE + 0.05, 0.068, 96);
  // La copa del centro: un aro ancho y alto, con el rojo hundido adentro.
  m.revolve([0, 0], [[0.79, FACE - 0.05], [0.785, FACE + 0.15], [0.75, FACE + 0.215], [0.67, FACE + 0.235], [0.6, FACE + 0.21], [0.565, FACE + 0.14], [0.56, FACE - 0.02]].reverse().map(([r, z]) => [r, z] as const), "steel", STEEL, 72);

  for (let k = 0; k < 20; k++) {
    const a = ((k + 0.5) / 20) * Math.PI * 2;
    const [ux, uy] = [Math.sin(a), Math.cos(a)];
    // Ninguno quedó perfecto: cada uno se dobla un pelo distinto.
    const wobble = Math.sin(k * 12.9898) * 0.03;
    const path: [number, number][] = [
      [1.5, -0.03], [1.62, 0.09], [1.78, 0.165], [1.98, 0.12], [2.5, 0.05], [5.8, 0.045], [9.2, 0.07], [9.7, 0.15], [10.2, 0.165], [10.65, 0.15], [11.2, 0.07],
      [13.4, 0.045], [15.5, 0.07], [16, 0.15], [16.5, 0.165], [17, 0.15], [17.45, 0.1], [17.8, 0.07], [18.05, 0.02],
    ];
    const at = (r: number, z: number, off = 0): V3 => {
      const bow = off + wobble * Math.sin((r / 17) * Math.PI);
      return [ux * r + uy * bow, uy * r - ux * bow, FACE + z];
    };
    m.tube(path.map(([r, z]) => at(r, z)), WIRE, "steel", STEEL, 9);
    // Las grapas que clavan cada alambre en el medio del triple y del doble.
    for (const r of [(R.trebleIn + R.trebleOut) / 2, (R.doubleIn + R.doubleOut) / 2]) {
      const w = 0.27;
      m.tube([at(r, -0.1, -w), at(r, 0.03, -w * 0.94), at(r, 0.12, -w * 0.7), at(r, 0.235, 0), at(r, 0.12, w * 0.7), at(r, 0.03, w * 0.94), at(r, -0.1, w)], 0.042, "steel", [0.62, 0.61, 0.59], 7);
    }
  }
}

/** Números y letras: en rojo va lo que es crema y en verde lo que es rojo. El tablero ocupa la lámina entera. */
export async function paintArt(size: number): Promise<HTMLCanvasElement> {
  await Promise.all([
    document.fonts.load('700 extra-condensed 100px "Archivo Variable"', "0123456789"),
    document.fonts.load('400 100px "Graduate"', "CLUB500"),
    document.fonts.load('700 100px "Jost Variable"', "CANVERL"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const k = size / (2 * R.board);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";

  // Números derechos, como los de la foto: no acompañan la vuelta.
  const high = 2.08 * k;
  ctx.font = `640 extra-condensed ${high / 0.686}px "Archivo Variable"`;
  ctx.fillStyle = ctx.strokeStyle = "#f00";
  ctx.lineWidth = high * 0.012;
  ORDER.forEach((number, i) => {
    const a = (i / 20) * Math.PI * 2;
    const [x, y] = [Math.sin(a) * R.numbers * k, -Math.cos(a) * R.numbers * k];
    ctx.save();
    ctx.translate(x, y + high / 2);
    ctx.scale(1.1, 1);
    ctx.letterSpacing = `${high * 0.012}px`;
    ctx.fillText(`${number}`, high * 0.006, 0);
    ctx.strokeText(`${number}`, high * 0.006, 0);
    ctx.restore();
  });
  ctx.letterSpacing = "0px";

  /** Letras sobre un arco. `span` es de punta a punta, en grados; `down` las da vuelta para leerlas abajo. */
  const arc = (text: string, radius: number, cap: number, span: number, down: boolean, color: (i: number) => string, bold: number) => {
    const letters = [...text];
    const widths = letters.map((c) => (c === " " ? cap * 0.62 : ctx.measureText(c).width));
    const total = widths.reduce((a, b) => a + b, 0);
    const arcLong = (span / 180) * Math.PI * radius;
    const gap = (arcLong - total) / (letters.length - 1);
    let at = -arcLong / 2;
    letters.forEach((letter, i) => {
      const a = (at + widths[i] / 2) / radius;
      at += widths[i] + gap;
      ctx.save();
      ctx.rotate(down ? -a : a);
      ctx.translate(0, down ? radius + cap / 2 : -radius + cap / 2);
      ctx.fillStyle = ctx.strokeStyle = color(i);
      ctx.lineWidth = cap * bold;
      ctx.fillText(letter, 0, 0);
      if (bold) ctx.strokeText(letter, 0, 0);
      ctx.restore();
    });
  };
  const club = 1.46 * k;
  ctx.font = `400 ${club / 0.7}px "Graduate"`;
  arc("CLUB 500", 18.62 * k, club, 33.8, false, (i) => (i > 4 ? "#0f0" : "#f00"), 0.1);
  const maker = 1.14 * k;
  ctx.font = `640 ${maker / 0.7}px "Jost Variable"`;
  arc("CANAVERAL", 18.42 * k, maker, 33.4, true, () => "#f00", 0);
  return canvas;
}
