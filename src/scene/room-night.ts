// El bar nocturno: ladrillo, un paño de billar con marco atrás de la diana, neón y whisky a contraluz.

import { bottleShape } from "./bottles.ts";
import { wires } from "./dartboard.ts";
import type { V3 } from "./math.ts";
import { Mesher, rgb, type Rgb, type UvRect } from "./mesher.ts";
import { PODIUM } from "./podium.ts";

type Ctx = CanvasRenderingContext2D;
const SHEET = { w: 4096, h: 1536 };
const cell = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const CELLS = {
  box: cell(0, 0, 840, 1240),
  cup: cell(856, 0, 840, 1240),
  fia: cell(1712, 0, 1000, 640),
  spit: cell(1712, 656, 1000, 420),
  beer: cell(2728, 0, 1000, 1000),
  label: cell(3744, 0, 330, 400),
  label2: cell(3744, 416, 330, 400),
  label3: cell(3744, 832, 330, 400),
};
type Cell = keyof typeof CELLS;
const uv = (name: Cell): UvRect => {
  const c = CELLS[name];
  return [(c.x + 1) / SHEET.w, (c.y + 1) / SHEET.h, (c.x + c.w - 1) / SHEET.w, (c.y + c.h - 1) / SHEET.h];
};
const WHITE: Rgb = [1, 1, 1];
const WOOD = { dark: rgb("#3a1f10"), mid: rgb("#5f3519"), light: rgb("#8a5427") };
const BRASS = rgb("#c99a3c");

// ------------------------------------------------------------------ carteles

const NARROW = '"Archivo Variable"';
/** Escribe centrado en `y` (el medio de la mayúscula) y angosta lo que no entra. */
function put(ctx: Ctx, text: string, x: number, y: number, cap: number, room: number, color: string, font = `800 extra-condensed SIZEpx ${NARROW}`, spread = false): void {
  ctx.save();
  ctx.font = font.replace("SIZE", `${cap / 0.7}`);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  const width = ctx.measureText(text).width;
  const fit = spread ? room / width : Math.min(1, room / width);
  ctx.translate(x, y + cap / 2);
  ctx.scale(fit, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** Papel viejo: amarillo, con dobleces y tinta comida. */
function aged(ctx: Ctx, w: number, h: number, folds: boolean): void {
  const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, h * 0.75);
  g.addColorStop(0, "rgba(120,70,20,0)");
  g.addColorStop(1, "rgba(80,42,10,.42)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (!folds) return;
  for (const [x0, y0, x1, y1] of [[0, h / 2, w, h / 2], [w / 2, 0, w / 2, h], [0, h / 4, w, h / 4], [0, h * 0.75, w, h * 0.75]]) {
    for (const [d, c] of [[0, "rgba(50,25,5,.32)"], [3, "rgba(255,240,205,.34)"]] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0 + (x0 === x1 ? d : 0), y0 + (y0 === y1 ? d : 0));
      ctx.lineTo(x1 + (x0 === x1 ? d : 0), y1 + (y0 === y1 ? d : 0));
      ctx.stroke();
    }
  }
}

const PAINT: Record<Cell, (ctx: Ctx, w: number, h: number) => void> = {
  box(ctx, w, h) {
    ctx.fillStyle = "#e0c68c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#a3191b";
    ctx.fillRect(0, 0, w, 208);
    ctx.fillRect(0, h - 176, w, 176);
    put(ctx, "GRAN VELADA DE BOX", w / 2, 104, 104, w - 90, "#ecd6a0", undefined, true);
    put(ctx, "SÁBADO 21 HORAS", w / 2, 280, 50, w - 180, "#1c1310");
    put(ctx, "TORO", w / 2, 392, 72, w - 420, "#a3191b");
    put(ctx, "MEDINA", w / 2, 536, 164, w - 110, "#1c1310", undefined, true);
    put(ctx, "CONTRA", w / 2, 680, 34, 300, "#a3191b");
    ctx.fillStyle = "#a3191b";
    ctx.fillRect(70, 677, 210, 6);
    ctx.fillRect(w - 280, 677, 210, 6);
    put(ctx, "KID", w / 2, 760, 72, w - 420, "#a3191b");
    put(ctx, "MORENO", w / 2, 904, 164, w - 110, "#1c1310", undefined, true);
    put(ctx, "12 ROUNDS, PESO MEDIANO", w / 2, 1024, 36, w - 160, "#1c1310");
    put(ctx, "ENTRADA GENERAL $ 3", w / 2, h - 88, 78, w - 120, "#ecd6a0");
    aged(ctx, w, h, true);
  },
  cup(ctx, w, h) {
    ctx.fillStyle = "#143a2b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#e6cf98";
    ctx.lineWidth = 8;
    ctx.strokeRect(34, 34, w - 68, h - 68);
    // Media diana que asoma de abajo, con los colores de la de verdad.
    ctx.save();
    ctx.beginPath();
    ctx.rect(38, 38, w - 76, h - 76);
    ctx.clip();
    ctx.translate(w / 2, h - 40);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 - Math.PI / 20 - Math.PI / 2;
      const wedge = (r0: number, r1: number, color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, r1, a, a + Math.PI / 10);
        ctx.arc(0, 0, r0, a + Math.PI / 10, a, true);
        ctx.fill();
      };
      const odd = i % 2;
      wedge(0, 470, odd ? "#e6cf98" : "#16110f");
      wedge(440, 470, odd ? "#1c7a48" : "#b81d1f");
      wedge(268, 298, odd ? "#1c7a48" : "#b81d1f");
    }
    ctx.fillStyle = "#1c7a48";
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, 7);
    ctx.fill();
    ctx.restore();
    put(ctx, "TORNEO", w / 2, 160, 120, w - 150, "#e6cf98", `400 SIZEpx "Graduate"`, true);
    put(ctx, "DE DARDOS", w / 2, 300, 84, w - 150, "#d8302b", `400 SIZEpx "Graduate"`, true);
    put(ctx, "501", w / 2, 480, 190, w - 280, "#e6cf98");
    put(ctx, "TODOS LOS JUEVES", w / 2, 648, 46, w - 170, "#e6cf98");
    aged(ctx, w, h, false);
  },
  fia(ctx, w, h) {
    ctx.fillStyle = "#142a55";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#e9e2cf";
    ctx.lineWidth = 12;
    ctx.strokeRect(30, 30, w - 60, h - 60);
    put(ctx, "HOY NO SE FÍA", w / 2, 216, 158, w - 170, "#e9e2cf", undefined, true);
    put(ctx, "MAÑANA SÍ", w / 2, 432, 158, w - 170, "#e9e2cf", undefined, true);
  },
  spit(ctx, w, h) {
    ctx.fillStyle = "#e6dfcd";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#17120f";
    ctx.lineWidth = 9;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    put(ctx, "PROHIBIDO ESCUPIR", w / 2, 150, 104, w - 130, "#17120f", undefined, true);
    put(ctx, "EN EL SUELO", w / 2, 288, 88, w - 300, "#a3191b", undefined, true);
  },
  beer(ctx, w) {
    const c = w / 2;
    const disc = (r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, 7);
      ctx.fill();
    };
    ctx.fillStyle = "#7c1416";
    ctx.fillRect(0, 0, w, w);
    disc(500, "#7c1416");
    disc(476, "#e8d3a0");
    disc(462, "#8f1719");
    disc(312, "#e8d3a0");
    disc(298, "#1a1411");
    const around = (text: string, down: boolean) => {
      ctx.save();
      ctx.translate(c, c);
      ctx.font = `800 extra-condensed 122px ${NARROW}`;
      ctx.fillStyle = "#ecd9a8";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const letters = [...text];
      const widths = letters.map((l) => ctx.measureText(l).width + 13);
      let at = -widths.reduce((a, b) => a + b, 0) / 2;
      letters.forEach((l, i) => {
        const a = (at + widths[i] / 2) / 388;
        at += widths[i];
        ctx.save();
        ctx.rotate(down ? -a : a);
        ctx.fillText(l, 0, down ? 390 : -380);
        ctx.restore();
      });
      ctx.restore();
    };
    around("CERVEZA NEGRA", false);
    around("BIEN TIRADA", true);
    // Un chopp.
    ctx.save();
    ctx.translate(c, c + 12);
    ctx.fillStyle = "#c9862a";
    ctx.beginPath();
    ctx.moveTo(-104, -100);
    ctx.lineTo(104, -100);
    ctx.lineTo(90, 176);
    ctx.lineTo(-90, 176);
    ctx.fill();
    ctx.strokeStyle = "#ecd9a8";
    ctx.lineWidth = 15;
    ctx.stroke();
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(112, 36, 62, -1.35, 1.42);
    ctx.stroke();
    ctx.fillStyle = "#f4ead0";
    for (const [x, y, r] of [[-92, -108, 42], [-40, -136, 54], [24, -140, 56], [84, -112, 44]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
    }
    ctx.fillRect(-116, -120, 232, 46);
    ctx.fillStyle = "rgba(255,240,200,.32)";
    for (const x of [-58, 0, 58]) ctx.fillRect(x - 10, -50, 20, 196);
    ctx.restore();
  },
  label: (ctx, w, h) => whisky(ctx, w, h, "#e3cc96", "#1b1310", "DON ANSELMO", "8 AÑOS", "#8f1719"),
  label2: (ctx, w, h) => whisky(ctx, w, h, "#17120f", "#d9b765", "EL TAITA", "RESERVA", "#d9b765"),
  label3: (ctx, w, h) => whisky(ctx, w, h, "#efe5cd", "#123a28", "LA ROSITA", "CAÑA SECA", "#b32624"),
};

function whisky(ctx: Ctx, w: number, h: number, paper: string, ink: string, name: string, line: string, accent: string): void {
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  put(ctx, name, w / 2, 176, 62, w - 60, ink, undefined, true);
  put(ctx, line, w / 2, 262, 28, w - 110, accent);
  ctx.fillStyle = accent;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) ctx.lineTo(w / 2 + Math.sin(i * 0.6283) * (i % 2 ? 15 : 36), 84 - Math.cos(i * 0.6283) * (i % 2 ? 15 : 36));
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.fillRect(w / 2 - 70, 308, 140, 4);
  put(ctx, "BUENOS AIRES", w / 2, 344, 18, w - 110, ink);
}

export async function paintNight(): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`800 extra-condensed 100px ${NARROW}`, "ABCÍÑ$"), document.fonts.load('400 100px "Graduate"', "TORNEDAS")]);
  const canvas = document.createElement("canvas");
  canvas.width = SHEET.w;
  canvas.height = SHEET.h;
  const ctx = canvas.getContext("2d")!;
  for (const [name, c] of Object.entries(CELLS)) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.beginPath();
    ctx.rect(0, 0, c.w, c.h);
    ctx.clip();
    PAINT[name as Cell](ctx, c.w, c.h);
    ctx.restore();
  }
  return canvas;
}

// ------------------------------------------------------------------ neón

type P = readonly [number, number];
/** Cada letra, como la dobla el vidriero: líneas y curvas de una sola pasada, en una caja de alto 1. */
type Stroke = readonly (readonly ["M" | "L", P] | readonly ["C", P, P, P])[];
const GLYPHS: Record<string, { width: number; strokes: Stroke[] }> = {
  D: { width: 0.62, strokes: [[["M", [0, 0]], ["L", [0, 1]], ["L", [0.22, 1]], ["C", [0.76, 1], [0.76, 0], [0.22, 0]], ["L", [0.07, 0]]]] },
  A: { width: 0.66, strokes: [[["M", [0, 0]], ["L", [0.33, 1]], ["L", [0.66, 0]]], [["M", [0.14, 0.32]], ["L", [0.52, 0.32]]]] },
  R: { width: 0.6, strokes: [[["M", [0, 0]], ["L", [0, 1]], ["L", [0.26, 1]], ["C", [0.68, 1], [0.68, 0.46], [0.26, 0.46]], ["L", [0.08, 0.46]]], [["M", [0.3, 0.42]], ["L", [0.58, 0]]]] },
  O: { width: 0.68, strokes: [[["M", [0.36, 1]], ["C", [-0.12, 1], [-0.12, 0], [0.34, 0]], ["C", [0.8, 0], [0.8, 1], [0.38, 1]]]] },
  S: { width: 0.56, strokes: [[["M", [0.52, 0.84]], ["C", [0.42, 1.06], [0.02, 1.06], [0.03, 0.75]], ["C", [0.04, 0.46], [0.55, 0.56], [0.55, 0.26]], ["C", [0.55, -0.07], [0.09, -0.07], [0, 0.18]]]] },
};

function sampled(stroke: Stroke): P[] {
  const out: P[] = [];
  for (const [kind, ...p] of stroke) {
    const from = out[out.length - 1];
    if (kind === "M") out.push(p[0]);
    else if (kind === "L") for (let i = 1; i <= 6; i++) out.push([from[0] + ((p[0][0] - from[0]) * i) / 6, from[1] + ((p[0][1] - from[1]) * i) / 6]);
    else for (let i = 1; i <= 16; i++) {
      const [t, u] = [i / 16, 1 - i / 16];
      const mix = (k: 0 | 1) => u ** 3 * from[k] + 3 * u * u * t * p[0][k] + 3 * u * t * t * p[1]![k] + t ** 3 * p[2]![k];
      out.push([mix(0), mix(1)]);
    }
  }
  // El vidrio no hace esquinas: se las redondea promediando con los vecinos.
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < out.length - 1; i++) out[i] = [(out[i - 1][0] + out[i][0] * 2 + out[i + 1][0]) / 4, (out[i - 1][1] + out[i][1] * 2 + out[i + 1][1]) / 4];
  return out;
}

export const NEON = { y: 39.5, high: 14, z: 4.2, half: 37 };

function neon(m: Mesher): void {
  const red: Rgb = [1, 0.045, 0.03];
  const amber: Rgb = [1, 0.46, 0.1];
  const letters = [..."DARDOS"];
  const air = 0.27;
  const total = letters.reduce((a, l) => a + GLYPHS[l].width, 0) + air * (letters.length - 1);
  let x = (-total / 2) * NEON.high;
  const mount = (px: number, py: number) => m.tube([[px, py, 0], [px, py, NEON.z - 0.3]], 0.22, "paint", rgb("#2b2623"), 7);
  for (const l of letters) {
    const { width, strokes } = GLYPHS[l];
    for (const stroke of strokes) {
      const points = sampled(stroke).map(([a, b]): V3 => [x + a * NEON.high, NEON.y + b * NEON.high, NEON.z]);
      // Las puntas se meten en la pared, pintadas de negro.
      const [first, last] = [points[0], points[points.length - 1]];
      m.tube(points, 0.52, "neon", red, 12);
      for (const p of [first, last]) m.tube([[p[0], p[1], NEON.z + 0.1], [p[0], p[1], 0.2]], 0.5, "paint", rgb("#141110"), 9);
      mount(points[points.length >> 1][0], points[points.length >> 1][1]);
    }
    x += (width + air) * NEON.high;
  }
  // Arriba del letrero, un dardo ámbar que vuela hacia la derecha.
  const y = NEON.y + NEON.high + 5.2;
  const line = (points: P[]) => m.tube(points.map(([a, b]): V3 => [a, y + b, NEON.z]), 0.4, "neon", amber, 10);
  line([[33, 0], [20, 0], [18, 0.1]]);
  line([[17, 0], [16.4, 1.1], [15, 1.3], [2, 1.3], [0.6, 1], [0.2, 0], [0.6, -1], [2, -1.3], [15, -1.3], [16.4, -1.1], [16.9, -0.2]]);
  line([[-1, 0], [-14, 0]]);
  line([[-15, 0.6], [-20, 4.2], [-31, 4.2], [-27, 0.4], [-16, 0.4]]);
  line([[-15, -0.6], [-20, -4.2], [-31, -4.2], [-27, -0.4], [-16, -0.4]]);
}

// ------------------------------------------------------------------ paredes y muebles

function framed(m: Mesher, name: Cell, x: number, y: number, w: number, h: number, tint: Rgb, material: "photo" | "tin" = "photo"): void {
  const [x0, x1, y0, y1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2];
  const r = 1.8;
  m.box([x0 - r, y1, 0.1], [x1 + r, y1 + r, 2.4], "wood", tint, 0.5);
  m.box([x0 - r, y0 - r, 0.1], [x1 + r, y0, 2.4], "wood", tint, 0.5);
  m.box([x0 - r, y0, 0.1], [x0, y1, 2.4], "wood", tint, 0.5);
  m.box([x1, y0, 0.1], [x1 + r, y1, 2.4], "wood", tint, 0.5);
  m.quad([[x0, y0, 0.7], [x1, y0, 0.7], [x1, y1, 0.7], [x0, y1, 0.7]], material, WHITE, uv(name));
}

function tin(m: Mesher, name: Cell, x: number, y: number, w: number, h: number, turn: number): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (a: number, b: number, z: number): V3 => [x + a * c - b * s, y + a * s + b * c, z];
  // `tint` acá no es un color: sirve para que cada chapa se oxide distinto.
  m.quad([at(-w / 2, -h / 2, 0.8), at(w / 2, -h / 2, 0.8), at(w / 2, h / 2, 0.8), at(-w / 2, h / 2, 0.8)], "tin", [Math.abs(x) * 0.01, 0, 0], uv(name));
  const edge = [at(-w / 2, -h / 2, 0.8), at(w / 2, -h / 2, 0.8), at(w / 2, h / 2, 0.8), at(-w / 2, h / 2, 0.8)];
  edge.forEach((p, i) => m.tube([p, edge[(i + 1) % 4]], 0.28, "metal", rgb("#8d8a84"), 7));
  for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) m.sphere(at((a * w) / 2 - a * 1.6, (b * h) / 2 - b * 1.6, 0.8), 0.42, "metal", BRASS, 10);
}

/** Chapa redonda apenas abombada. */
function roundTin(m: Mesher, name: Cell, x: number, y: number, r: number): void {
  const [u0, v0, u1, v1] = uv(name);
  const rings = 6;
  const sides = 72;
  const rows = Array.from({ length: rings + 1 }, (_, i) => Array.from({ length: sides + 1 }, (_, k) => {
    const [q, a] = [i / rings, (k / sides) * Math.PI * 2];
    const [cx, cy] = [Math.cos(a) * q, Math.sin(a) * q];
    return m.vertex([x + cx * r, y + cy * r, 2.4 - q * q * 1.3], [cx * 0.16, cy * 0.16, 0.98], [u0 + ((cx + 1) / 2) * (u1 - u0), v0 + ((1 - cy) / 2) * (v1 - v0)], [0.61, 0, 0], "tin");
  }));
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) {
    m.triangle(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1]);
    m.triangle(rows[i][k], rows[i + 1][k + 1], rows[i][k + 1]);
  }
  m.revolve([x, y], [[r + 0.5, 0.2], [r + 0.55, 1], [r + 0.2, 1.5], [r - 0.3, 1.3]].reverse().map(([a, b]) => [a, b] as const), "metal", rgb("#a9a59c"), 72);
}

/** Chopp de cerveza negra con su espuma. */
function pint(m: Mesher, x: number, y: number, z: number): void {
  m.lathe([x, y, z], [[0.1, 0], [3.6, 0], [3.9, 0.3], [4.0, 1.2], [4.5, 13.2]], "beer", [0.30, 0.10, 0.018], 40);
  m.lathe([x, y + 13.1, z], [[4.5, 0], [4.62, 1.2], [4.7, 2.2], [4.3, 3.1], [3, 3.6], [0.1, 3.8]], "paint", rgb("#ead9b4"), 40);
  m.tube([[x + 4.1, y + 11.4, z], [x + 6.6, y + 11.7, z], [x + 7.9, y + 9.8, z], [x + 7.7, y + 5.4, z], [x + 6, y + 3.3, z], [x + 3.9, y + 3.5, z]], 0.72, "glass", rgb("#5d5547"), 12);
}

const BOTTLES: { label: Cell; glass: Rgb; cap: Rgb }[] = [
  { label: "label", glass: [0.42, 0.155, 0.018], cap: rgb("#8f1719") },
  { label: "label2", glass: [0.30, 0.085, 0.012], cap: rgb("#17120f") },
  { label: "label3", glass: [0.50, 0.22, 0.040], cap: rgb("#1d5a38") },
];

function shelf(m: Mesher, x0: number, x1: number, y: number, first: number): void {
  m.box([x0, y - 2.6, 0.2], [x1, y, 15], "wood", WOOD.mid, 0.5);
  for (const x of [x0 + 7, x1 - 7]) m.box([x - 1.1, y - 12, 0.2], [x + 1.1, y - 2.6, 9.5], "wood", WOOD.dark, 0.4);
  let i = first;
  for (let x = x0 + 6.5; x < x1 - 4; x += 9.2 + ((i * 7) % 3) * 0.8) {
    const { label, glass, cap } = BOTTLES[i % 3];
    bottleShape(m, i % 3, [x, y, 7.2 + ((i * 5) % 3) * 0.6], glass, cap, uv(label), (((i * 13) % 7) - 3) * 0.06);
    i++;
  }
}

export function buildNight(): ReturnType<Mesher["build"]> {
  const m = new Mesher();
  m.quad([[-500, -300, 0], [900, -300, 0], [900, 300, 0], [-500, 300, 0]], "brick", WHITE);
  // El paño con su marco, donde van a parar los que no le pegan a la diana.
  const [h, r] = [29.5, 3.4];
  m.quad([[-h, -h, 1.2], [h, -h, 1.2], [h, h, 1.2], [-h, h, 1.2]], "felt", rgb("#1f5a3a"));
  for (const s of [-1, 1]) {
    m.box([-h - r, s > 0 ? h : -h - r, 0.1], [h + r, s > 0 ? h + r : -h, 3], "wood", WOOD.mid, 0.8);
    m.box([s > 0 ? h : -h - r, -h, 0.1], [s > 0 ? h + r : -h, h, 3], "wood", WOOD.mid, 0.8);
    for (const t of [-1, 1]) m.sphere([s * (h + r / 2), t * (h + r / 2), 2.9], 0.7, "metal", BRASS, 14);
  }
  wires(m);
  neon(m);

  framed(m, "box", -57, 6, 27, 39.8, WOOD.dark);
  tin(m, "fia", -56.5, -29.5, 30, 19.2, -0.035);
  roundTin(m, "beer", -92, 22, 17);
  tin(m, "spit", -93, -14, 34, 14.3, 0.02);
  framed(m, "cup", 58, 12, 25.5, 37.6, WOOD.dark);
  shelf(m, 41, 118, -23, 0);
  shelf(m, 76, 132, 16, 2);
  roundTin(m, "beer", -170, 6, 21);

  // Zócalo de madera, con repisa para apoyar el vaso.
  const top = -48;
  m.box([-500, top - 3, 0.2], [900, top, 13], "wood", WOOD.mid, 0.7);
  for (let x = -496; x < 700; x += 11) m.box([x + 0.2, -300, 0.2], [x + 10.8, top - 3, 2.4], "wood", WOOD.dark, 0.6);
  pint(m, -34, top, 7);
  shelf(m, PODIUM.x - 78, PODIUM.x + 78, 36, 1);
  return m.build();
}


