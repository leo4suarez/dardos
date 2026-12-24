// El bar de fútbol: la misma pared del anotador de truco, con sus cuadros y banderines alrededor de la diana.

import boca from "../assets/bar/boca.webp?url";
import camiseta from "../assets/bar/camiseta.webp?url";
import cuadros from "../assets/bar/cuadros.webp?url";
import diego from "../assets/bar/diego.webp?url";
import independiente from "../assets/bar/independiente.webp?url";
import racing from "../assets/bar/racing.webp?url";
import river from "../assets/bar/river.webp?url";
import sanlorenzo from "../assets/bar/sanlorenzo.webp?url";
import { LABEL, WINES, CUPS, bottle, paintLabel, siphon, type WineId } from "./cellar.ts";
import { wires } from "./dartboard.ts";
import { seeded, type V3 } from "./math.ts";
import { Mesher, rgb, type Rgb, type UvRect } from "./mesher.ts";
import { PENNANT, paintPennant, type ClubId } from "./pennants.ts";
import { picture } from "./picture.ts";
import { PODIUM } from "./podium.ts";
import { UNIT } from "./wall.ts";

type Ctx = CanvasRenderingContext2D;
const WOOD = { dark: rgb("#4a2814"), mid: rgb("#7a4826"), black: rgb("#1c110b") };
const BRASS = rgb("#c99a3c");
const WHITE: Rgb = [1, 1, 1];

// ------------------------------------------------------------------ láminas

const SHEET = { w: 4096, h: 2048 };
const CLUBS: ClubId[] = ["boca", "river", "sanlorenzo", "racing", "independiente"];
const BADGES: Record<ClubId, string> = { boca, river, sanlorenzo, racing, independiente };
const cell = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const CELLS = {
  diego: cell(0, 720, 704, 992),
  camiseta: cell(720, 720, 704, 992),
  scarf: cell(0, 1728, 2048, 304),
  // Los de la foto del bar vienen juntos en `cuadros.webp`, al lado de los banderines.
  grafico: cell(2560, 0, 410, 514),
  redondo: cell(2978, 0, 310, 474),
  pepsi: cell(3296, 0, 282, 372),
  equipos: cell(3586, 0, 234, 324),
  violeta: cell(3296, 380, 222, 316),
  banda: cell(3828, 0, 168, 242),
  quimes: cell(3586, 332, 174, 260),
  tira: cell(3828, 250, 252, 196),
  plano: cell(2978, 482, 244, 172),
  vincha: cell(3940, 454, 148, 198),
  arquero: cell(3768, 454, 136, 190),
  amarillo: cell(2560, 522, 144, 106),
  festejo: cell(2712, 522, 122, 98),
};
type Cell = keyof typeof CELLS;
const uvOf = (c: ReturnType<typeof cell>): UvRect => [(c.x + 1) / SHEET.w, (c.y + 1) / SHEET.h, (c.x + c.w - 1) / SHEET.w, (c.y + c.h - 1) / SHEET.h];
const cellLabel = (id: WineId) => cell(1440 + WINES.indexOf(id) * (LABEL.w + 8), 720, LABEL.w, LABEL.h);
const cellClub = (id: ClubId) => cell(CLUBS.indexOf(id) * PENNANT.w, 0, PENNANT.w, PENNANT.h);

/** Bufanda tejida: franjas celestes y blancas, la palabra en el medio y flecos en las puntas. */
function paintScarf(ctx: Ctx, w: number, h: number): void {
  const fringe = 96;
  const random = seeded(12);
  for (let y = 8; y < h - 8; y += 15)
    for (const side of [0, 1]) {
      ctx.strokeStyle = Math.floor(y / 30) % 2 ? "#e9e2d0" : "#5aa6d2";
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.beginPath();
      const x = side ? w - fringe : fringe;
      const out = side ? 1 : -1;
      ctx.moveTo(x - out * 8, y);
      ctx.quadraticCurveTo(x + out * 40, y + random() * 12, x + out * (64 + random() * 26), y + random() * 22 - 6);
      ctx.stroke();
    }
  ctx.fillStyle = "#64aed8";
  ctx.fillRect(fringe, 0, w - 2 * fringe, h);
  ctx.fillStyle = "#ece6d6";
  for (const [x, wide] of [[fringe + 40, 34], [fringe + 104, 34], [w - fringe - 74, 34], [w - fringe - 138, 34]]) ctx.fillRect(x, 0, wide, h);
  ctx.fillRect(fringe, h * 0.3, w - 2 * fringe, h * 0.4);
  ctx.fillStyle = "#64aed8";
  for (const x of [fringe + 40, w - fringe - 138]) ctx.fillRect(x + 34, 0, 30, h);
  ctx.fillStyle = "#ece6d6";
  ctx.fillRect(330, 14, w - 660, h - 28);
  ctx.save();
  ctx.font = '700 262px "Cabin Variable"';
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "26px";
  const wide = ctx.measureText("DARDOS").width;
  ctx.translate(w / 2 + 13, h / 2 + 92);
  ctx.scale((w - 800) / wide, 1);
  ctx.fillStyle = "#16305f";
  ctx.fillText("DARDOS", 0, 0);
  ctx.restore();
  // El punto del tejido escalona los bordes.
  const age = ctx.createLinearGradient(0, 0, 0, h);
  age.addColorStop(0, "rgba(255,230,170,.10)");
  age.addColorStop(1, "rgba(60,35,10,.22)");
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = age;
  ctx.fillRect(0, 0, w, h);
}

export async function paintClub(): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = SHEET.w;
  canvas.height = SHEET.h;
  const ctx = canvas.getContext("2d")!;
  const paint = (c: ReturnType<typeof cell>, draw: (ctx: Ctx, w: number, h: number) => void) => {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.beginPath();
    ctx.rect(0, 0, c.w, c.h);
    ctx.clip();
    draw(ctx, c.w, c.h);
    ctx.restore();
  };
  const [photo, wall, shirt, ...badges] = await Promise.all([diego, cuadros, camiseta, ...CLUBS.map((id) => BADGES[id])].map(picture));
  await document.fonts.load('700 100px "Cabin Variable"', "DARDOS");
  CLUBS.forEach((id, i) => paint(cellClub(id), (c) => paintPennant(c, id, badges[i])));
  for (const id of WINES) paint(cellLabel(id), (c) => paintLabel(c, id));
  paint(CELLS.scarf, paintScarf);
  const [d, s] = [CELLS.diego, CELLS.camiseta];
  ctx.drawImage(photo, d.x, d.y, d.w, d.h);
  ctx.drawImage(shirt, s.x, s.y, s.w, s.h);
  ctx.drawImage(wall, CELLS.grafico.x, CELLS.grafico.y);
  return canvas;
}

// ------------------------------------------------------------------ lo que cuelga. En unidades del bar del truco: una son 6 cm.

interface Frame {
  id: Exclude<Cell, "scarf">;
  x: number;
  y: number;
  width: number;
  height: number;
  rail: number;
  tint: Rgb;
  kind?: "wood" | "metal";
  depth?: number;
}
const FRAMES: Frame[] = [
  { id: "camiseta", x: -9.7, y: -3.5, width: 6.5, height: 9.15, rail: 0.45, tint: WOOD.dark, depth: 0.6 },
  { id: "diego", x: 9.7, y: -3.5, width: 6.5, height: 9.15, rail: 0.45, tint: WOOD.black, depth: 0.6 },
  { id: "grafico", x: -16.4, y: -0.4, width: 4.4, height: 5.5, rail: 0.36, tint: rgb("#38211a") },
  { id: "redondo", x: 16.3, y: 0.2, width: 3.7, height: 5.66, rail: 0.3, tint: rgb("#17110e") },
  { id: "pepsi", x: -15.8, y: -6.2, width: 3.2, height: 4.2, rail: 0.32, tint: rgb("#5a3a1c") },
  { id: "equipos", x: 15.6, y: -5.8, width: 2.9, height: 4.05, rail: 0.32, tint: rgb("#c9a042"), kind: "metal" },
  { id: "violeta", x: -20.6, y: -1.2, width: 2.8, height: 4, rail: 0.4, tint: rgb("#3d3a4c"), depth: 0.6 },
  { id: "banda", x: -5.1, y: 3.6, width: 1.5, height: 2.16, rail: 0.18, tint: rgb("#7a4a30"), depth: 0.35 },
  { id: "amarillo", x: 5.3, y: 3.5, width: 1.9, height: 1.4, rail: 0.13, tint: rgb("#a9aca8"), kind: "metal", depth: 0.35 },
  { id: "quimes", x: 19.4, y: -6.4, width: 1.9, height: 2.85, rail: 0, tint: rgb("#1b2a66") },
  { id: "tira", x: 20.2, y: -1.2, width: 3.2, height: 2.5, rail: 0.32, tint: rgb("#3b2817"), depth: 0.6 },
  { id: "arquero", x: -20.4, y: -6.6, width: 2, height: 2.8, rail: 0.34, tint: rgb("#6a4526") },
  { id: "festejo", x: -4.9, y: -5.6, width: 1.7, height: 1.4, rail: 0.22, tint: rgb("#b98a4e"), depth: 0.5 },
  { id: "plano", x: 4.7, y: -5.9, width: 2.2, height: 1.55, rail: 0, tint: rgb("#d9d2c4") },
];
const PENNANTS: { id: ClubId; x: number; y: number; width: number }[] = [
  { id: "river", x: -9.8, y: 7.7, width: 3.9 },
  { id: "boca", x: 9.8, y: 7.7, width: 3.9 },
  { id: "racing", x: -14.9, y: 8.4, width: 3.9 },
  { id: "sanlorenzo", x: 14.9, y: 8.4, width: 3.9 },
  { id: "independiente", x: -20, y: 8.2, width: 4 },
];

function frame(m: Mesher, { id, x, y, width, height, rail, tint, kind = "wood", depth = 0.5 }: Frame): void {
  const [x0, x1, y0, y1] = [x - width / 2, x + width / 2, y - height / 2, y + height / 2];
  const z = 0.04;
  const face = rail ? z + 0.1 : z + 0.05;
  if (rail) {
    m.box([x0 - rail, y1, z], [x1 + rail, y1 + rail, z + depth], kind, tint, 0.1);
    m.box([x0 - rail, y0 - rail, z], [x1 + rail, y0, z + depth], kind, tint, 0.1);
    m.box([x0 - rail, y0, z], [x0, y1, z + depth], kind, tint, 0.1);
    m.box([x1, y0, z], [x1 + rail, y1, z + depth], kind, tint, 0.1);
  } else m.box([x0, y0, z], [x1, y1, z + 0.045], "paint", tint, 0.01);
  m.quad([[x0, y0, face], [x1, y0, face], [x1, y1, face], [x0, y1, face]], "photo", WHITE, uvOf(CELLS[id]));
}

function pennant(m: Mesher, id: ClubId, x: number, y: number, w: number, seed: number): void {
  const h = (w * PENNANT.h) / PENNANT.w;
  const z = 0.6;
  const random = seeded(seed);
  const [a, b, c] = [random() * 6, random() * 6, 0.5 + random() * 0.4];
  m.cloth([x, y, z], w, h, uvOf(cellClub(id)), (u, v) => Math.sin(u * 7 + a) * 0.13 * v + Math.sin(v * 4.4 + b) * 0.16 * v + v * v * c * 0.4 - (u - 0.5) ** 2 * 0.7 * v);
  const reach = w / 2 + 0.3;
  m.tube([[x - reach, y + 0.02, z], [x, y + 0.02, z], [x + reach, y + 0.02, z]], 0.12, "wood", WOOD.dark, 10);
  for (const s of [-1, 1]) {
    m.sphere([x + s * reach, y + 0.02, z], 0.19, "metal", BRASS, 12);
    m.tube([[x + s * (reach - 0.3), y + 0.1, z], [x + s * reach * 0.48, y + 0.6, z - 0.22], [x, y + 1.18, 0.28]], 0.045, "paint", rgb("#d9b44e"), 6);
    m.lathe([x + s * reach, y - 0.9, z + 0.05], [[0.02, 0], [0.17, 0.05], [0.13, 0.47], [0.08, 0.53], [0.1, 0.63], [0.03, 0.78]], "paint", rgb("#dcab38"), 10);
  }
  m.sphere([x, y + 1.18, 0.26], 0.11, "metal", rgb("#5a5a58"), 10);
}

/** Estante con vinos, sifones y copas. */
function cellar(m: Mesher, x0: number, x1: number, y: number, items: readonly (WineId | keyof typeof CUPS | "sifon")[], seed: number): void {
  const random = seeded(seed);
  m.box([x0, y - 0.45, 0.04], [x1, y, 2.7], "wood", WOOD.mid, 0.1);
  for (const x of [x0 + 1.6, x1 - 1.6]) m.box([x - 0.2, y - 1.8, 0.04], [x + 0.2, y - 0.45, 1.8], "wood", WOOD.dark, 0.08);
  const step = (x1 - x0) / items.length;
  items.forEach((item, i) => {
    const at: V3 = [x0 + (i + 0.5) * step, y, 1.4 + random() * 0.3];
    if (item === "sifon") siphon(m, at);
    else if (item in CUPS) CUPS[item as keyof typeof CUPS](m, at);
    else bottle(m, item as WineId, at, (random() - 0.5) * 0.5, uvOf(cellLabel(item as WineId)));
  });
}

export function buildClub(): ReturnType<Mesher["build"]> {
  const m = new Mesher();
  m.quad([[-500, -300, 0], [900, -300, 0], [900, 300, 0], [-500, 300, 0]], "plaster", WHITE);
  wires(m);
  m.scaled(UNIT, [0, 0, 0], () => {
    FRAMES.forEach((it) => frame(m, it));
    PENNANTS.forEach(({ id, x, y, width }, i) => pennant(m, id, x, y, width, 40 + i));
    // Zócalo
    const top = -9.4;
    for (let x = -80; x < 120; x += 1.7) m.box([x + 0.04, -50, 0.02], [x + 1.66, top, 0.32], "wood", WOOD.mid, 0.12);
    m.box([-80, top, 0.02], [120, top + 0.7, 0.75], "wood", WOOD.dark, 0.16);
    cellar(m, 22.6, 34, 5.2, ["mundo", "primus", "enemigo", "orejona", "dv", "catena", "america"], 7);
    cellar(m, 22.6, 34, -2.4, ["primus", "sifon", "dv", "argentino", "enemigo", "barrio", "primus", "dv"], 9);
    const px = PODIUM.x / UNIT;
    cellar(m, px - 13.5, px + 13.5, 6.4, ["primus", "enemigo", "dv", "sifon", "catena", "primus", "argentino", "enemigo", "dv", "primus", "sifon", "enemigo", "dv", "primus"], 11);
    // Opalinas
    for (const x of [-8.4, 8.4]) {
      const [y, z, r] = [9.7, 7, 0.95];
      m.tube([[x, y + r, z], [x, y + 20, z]], 0.07, "metal", BRASS, 8);
      m.lathe([x, y + r * 0.86, z], [[r * 0.52, 0], [r * 0.5, 0.16], [0.18, 0.4], [0.12, 0.7]], "metal", BRASS, 18);
      m.sphere([x, y, z], r, "light", [1, 0.76, 0.42], 28);
    }
  });
  // La bufanda, clavada de las dos puntas y vencida en el medio.
  const [w, h] = [84, 12.5];
  const [u0, v0, u1, v1] = uvOf(CELLS.scarf);
  const [nu, nv] = [72, 10];
  const point = (u: number, v: number): V3 => {
    const sag = 4 * u * (1 - u);
    return [(u - 0.5) * w * (1 - 0.012 * sag), 48 - sag * 4.2 - v * h * (1 - 0.05 * sag), 1.4 + Math.sin(u * 16 + v * 2) * 0.35 + Math.sin(u * 7 + 1) * 0.5 + v * 1.1];
  };
  const rows = Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => {
    const [u, v, e] = [i / nu, j / nv, 0.01];
    const [a, b, c, d] = [point(u + e, v), point(u - e, v), point(u, v - e), point(u, v + e)];
    const [dx, dy] = [[a[0] - b[0], a[1] - b[1], a[2] - b[2]], [c[0] - d[0], c[1] - d[1], c[2] - d[2]]];
    const n: V3 = [dx[1] * dy[2] - dx[2] * dy[1], dx[2] * dy[0] - dx[0] * dy[2], dx[0] * dy[1] - dx[1] * dy[0]];
    const l = Math.hypot(...n);
    // En `tint` va cuánto mide la lámina entera en centímetros: el tejido se dibuja a esa escala.
    return m.vertex(point(u, v), [n[0] / l, n[1] / l, n[2] / l], [u0 + (u1 - u0) * u, v0 + (v1 - v0) * v], [w / (u1 - u0), h / (v1 - v0), 0], "knit");
  }));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    m.triangle(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1]);
    m.triangle(rows[j][i], rows[j + 1][i + 1], rows[j][i + 1]);
  }
  for (const s of [-1, 1]) m.sphere([s * (w / 2 - 4.4), 46.6, 2], 0.7, "metal", BRASS, 12);
  return m.build();
}
