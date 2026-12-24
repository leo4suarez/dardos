// Botellas, sifones y copas: vienen del bar del anotador de truco.
// Cada etiqueta está dibujada mirando la de verdad: su papel, su marco, su letra y sus colores.

import { seeded, type V3 } from "./math.ts";
import { rgb, type Mesher, type Rgb, type UvRect } from "./mesher.ts";

type Ctx = CanvasRenderingContext2D;

export type WineId = "primus" | "enemigo" | "dv" | "catena" | "argentino";
export const WINES: readonly WineId[] = ["primus", "enemigo", "dv", "catena", "argentino"];
/** Lo que ocupa cada etiqueta en la lámina del bar. */
export const LABEL = { w: 280, h: 330 };
const { w: W, h: H } = LABEL;

// ------------------------------------------------------------------ etiquetas

const SERIF = 'Georgia, "Times New Roman", serif';

interface Line {
  y: number;
  size: number;
  color: string;
  weight?: number;
  italic?: boolean;
  /** Aire entre letras, en partes del cuerpo. */
  air?: number;
  room?: number;
}

function text(ctx: Ctx, words: string, { y, size, color, weight = 400, italic, air = 0, room = W - 40 }: Line): void {
  ctx.save();
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${SERIF}`;
  ctx.letterSpacing = `${size * air}px`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  const width = ctx.measureText(words).width;
  ctx.translate(W / 2 + (size * air) / 2, y);
  if (width > room) ctx.scale(room / width, 1);
  ctx.fillText(words, 0, 0);
  ctx.restore();
}

/** Letra chica que a esta distancia es una línea gris. */
function fine(ctx: Ctx, y: number, width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 3, 5, 3, 13, 4]);
  ctx.beginPath();
  ctx.moveTo((W - width) / 2, y);
  ctx.lineTo((W + width) / 2, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function paper(ctx: Ctx, color: string, random: () => number): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = random() < 0.5 ? "rgba(255,255,255,.10)" : "rgba(70,50,20,.05)";
    ctx.fillRect(random() * W, random() * H, 3 + random() * 14, 1.5);
  }
}

/** Trazos de buril: rayitas que siguen una dirección, adentro de lo que esté recortado. */
function hatch(ctx: Ctx, random: () => number, [x, y, w, h]: readonly [number, number, number, number], n: number, lean: number, color: string): void {
  ctx.strokeStyle = color;
  for (let i = 0; i < n; i++) {
    const [px, py, l] = [x + random() * w, y + random() * h, 6 + random() * 16];
    const a = lean + (random() - 0.5) * 0.9;
    ctx.lineWidth = 0.7 + random() * 1.3;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + 2, py + Math.sin(a) * l * 0.5 - 2, px + Math.cos(a) * l, py + Math.sin(a) * l);
    ctx.stroke();
  }
}

function blob(ctx: Ctx, x: number, y: number, rx: number, ry: number, turn = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  ctx.fill();
}

const PAINT: Record<WineId, (ctx: Ctx, random: () => number) => void> = {
  /** Papel plateado, escudo y nombre en cobre, y el recuadro repujado alrededor de PR1MUS. */
  primus(ctx, random) {
    paper(ctx, "#dddbd5", random);
    const copper = "#bd6a2c";
    ctx.fillStyle = copper;
    for (const s of [-1, 1]) {
      blob(ctx, W / 2 + s * 21, 40, 8, 14, s * 0.35);
      blob(ctx, W / 2 + s * 25, 24, 6, 6);
      ctx.fillRect(W / 2 + s * 21 - 11, 54, 22, 4);
    }
    ctx.beginPath();
    ctx.moveTo(W / 2 - 13, 26);
    ctx.lineTo(W / 2 + 13, 26);
    ctx.lineTo(W / 2 + 11, 48);
    ctx.lineTo(W / 2, 59);
    ctx.lineTo(W / 2 - 11, 48);
    ctx.fill();
    for (const k of [-1, 0, 1]) blob(ctx, W / 2 + k * 9, 17 - (k ? 0 : 4), 4.5, 5.5);
    text(ctx, "SALENTEIN", { y: 82, size: 28, color: copper, air: 0.08, room: 176 });
    // Repujado: volutas claras con su sombra
    for (const [shift, color] of [[1.6, "rgba(255,255,255,.75)"], [0, "rgba(120,116,108,.55)"]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (let row = 0; row < 5; row++)
        for (let col = 0; col < 8; col++) {
          const [x, y] = [34 + col * 30.3 + shift, 122 + row * 31 + shift];
          const flip = (row + col) % 2 ? 1 : -1;
          ctx.beginPath();
          ctx.arc(x, y, 9, 0.4 * flip, 0.4 * flip + 4.6);
          ctx.arc(x + 12 * flip, y + 8, 5.5, Math.PI, Math.PI + 4);
          ctx.stroke();
        }
    }
    ctx.fillStyle = "rgba(221,219,213,.82)";
    ctx.fillRect(66, 146, W - 132, 68);
    text(ctx, "PR1MUS", { y: 166, size: 42, color: "#25211f", air: 0.02, room: 160 });
    text(ctx, "MALBEC", { y: 199, size: 19, color: "#25211f", weight: 700, air: 0.08 });
    ctx.fillStyle = "rgba(196,120,72,.75)";
    ctx.fillRect(26, 226, W - 52, 9);
    fine(ctx, 282, 128, "rgba(60,56,52,.7)");
    fine(ctx, 292, 118, "rgba(60,56,52,.7)");
    text(ctx, "VALLE DE UCO", { y: 309, size: 12, color: "#4a4540", air: 0.1 });
  },

  /** Ocho lados, papel madera, guarda calada y el grabado de la lucha arriba del nombre. */
  enemigo(ctx, random) {
    const eight = (inset: number) => {
      const c = 46 - inset * 0.42;
      ctx.beginPath();
      ctx.moveTo(inset + c, inset);
      for (const [x, y] of [[W - inset - c, inset], [W - inset, inset + c], [W - inset, H - inset - c], [W - inset - c, H - inset], [inset + c, H - inset], [inset, H - inset - c], [inset, inset + c]]) ctx.lineTo(x, y);
      ctx.closePath();
    };
    const [ink, wood] = ["#2b2520", "#cfb88f"];
    eight(1);
    ctx.clip();
    paper(ctx, wood, random);
    ctx.lineJoin = "round";
    for (const [inset, width] of [[9, 3], [33, 3.4], [39, 1.2]]) {
      eight(inset);
      ctx.strokeStyle = ink;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    eight(21);
    ctx.lineWidth = 15;
    ctx.setLineDash([3, 2.4, 6, 2.4]);
    ctx.stroke();
    ctx.setLineDash([1.6, 11]);
    ctx.lineCap = "round";
    ctx.lineWidth = 7;
    ctx.strokeStyle = wood;
    ctx.stroke();
    ctx.setLineDash([]);
    // Dos cuerpos enredados, uno con alas y cola
    ctx.save();
    ctx.fillStyle = "#574c40";
    ctx.beginPath();
    const mass = new Path2D();
    for (const [x, y, rx, ry, a] of [[112, 96, 11, 24, 0.5], [104, 68, 8, 9, 0], [92, 112, 26, 9, 0.2], [134, 112, 24, 11, -0.2], [160, 104, 27, 13, 0.1], [178, 84, 11, 12, 0], [150, 78, 8, 26, -0.7], [196, 108, 16, 7, 0.4]] as const) mass.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
    ctx.fill(mass);
    ctx.clip(mass);
    hatch(ctx, random, [62, 50, 150, 76], 150, 0.9, "rgba(226,206,168,.75)");
    hatch(ctx, random, [62, 50, 150, 76], 110, -0.8, "rgba(30,24,18,.8)");
    ctx.restore();
    ctx.strokeStyle = "#574c40";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(204, 112);
    ctx.bezierCurveTo(232, 116, 226, 84, 210, 92);
    ctx.stroke();
    ctx.fillStyle = "rgba(60,50,40,.5)";
    ctx.fillRect(70, 121, 146, 4);
    text(ctx, "EL ENEMIGO", { y: 154, size: 44, color: ink, weight: 700, room: 190 });
    text(ctx, "MALBEC", { y: 190, size: 21, color: "#7c1f2c", air: 0.04 });
    text(ctx, "Mendoza · Argentina", { y: 250, size: 15, color: ink, weight: 700, room: 124 });
  },

  /** Crema, guarda finita y el nombre en letra de billete, sobre renglones de manuscrito. */
  dv(ctx, random) {
    paper(ctx, "#e9debd", random);
    const [tan, ink] = ["#b59f6e", "#3f2c20"];
    ctx.strokeStyle = tan;
    for (const [inset, width] of [[9, 2.4], [21, 1.4]]) {
      ctx.lineWidth = width;
      ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    }
    ctx.lineWidth = 6;
    ctx.setLineDash([2, 3]);
    ctx.strokeRect(15, 15, W - 30, H - 30);
    ctx.setLineDash([]);
    fine(ctx, 48, 96, "rgba(90,66,44,.55)");
    ctx.strokeStyle = "rgba(150,126,84,.55)";
    ctx.lineWidth = 1.5;
    for (let row = 0; row < 7; row++) {
      ctx.beginPath();
      for (let x = 40; x < W - 40; x += 3) ctx.lineTo(x, 78 + row * 18 + Math.sin(x * 0.42 + row * 2) * (2 + 2.4 * random()));
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(233,222,189,.86)";
    ctx.fillRect(28, 108, W - 56, 46);
    text(ctx, "D.V. CATENA", { y: 131, size: 40, color: ink, weight: 700, room: 218 });
    // Filete claro adentro de la letra
    ctx.save();
    ctx.globalAlpha = 0.28;
    text(ctx, "D.V. CATENA", { y: 130, size: 40, color: "#e9debd", weight: 400, room: 214 });
    ctx.restore();
    text(ctx, "MALBEC – MALBEC", { y: 238, size: 17, color: "#7a2b22", weight: 700, air: 0.04 });
    text(ctx, "2019", { y: 262, size: 16, color: "#7a2b22", weight: 700 });
    fine(ctx, 292, 150, "rgba(90,66,44,.5)");
  },

  /** Blanca y larga: el nombre en versalitas que alternan cursiva, y la bodega con forma de pirámide a pluma. */
  catena(ctx, random) {
    paper(ctx, "#efeeea", random);
    const ink = "#1d1c1b";
    text(ctx, "NICOLÁS", { y: 32, size: 33, color: ink, italic: true, air: 0.16, room: 216 });
    text(ctx, "CATENA", { y: 64, size: 33, color: ink, air: 0.2, room: 200 });
    text(ctx, "ZAPATA", { y: 96, size: 33, color: ink, italic: true, air: 0.2, room: 180 });
    for (const [words, y, italic] of [["RESURRECTION", 126, true], ["HOMMAGE", 145, true], ["PRE-PHYLLOXERIC", 164, true], ["CLASSIFIED BLEND", 183, false]] as const) text(ctx, words, { y, size: 15, color: ink, italic, air: 0.12, room: 186 });
    ctx.save();
    ctx.beginPath();
    for (const [half, y, h] of [[52, 250, 13], [38, 238, 13], [25, 227, 12], [12, 217, 11]]) ctx.rect(W / 2 - half, y, half * 2, h);
    ctx.fillStyle = "#6b6965";
    ctx.fill();
    ctx.clip();
    hatch(ctx, random, [W / 2 - 60, 212, 120, 52], 150, 1.2, ink);
    ctx.restore();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let x = 34; x < W - 34; x += 5) ctx.lineTo(x, 232 + (random() - 0.5) * 7);
    ctx.stroke();
    // La firma
    ctx.beginPath();
    ctx.moveTo(176, 224);
    for (let i = 0; i < 9; i++) ctx.quadraticCurveTo(178 + i * 7 + random() * 16, 192 + random() * 34, 184 + i * 7, 206 + random() * 18);
    ctx.stroke();
    ctx.fillStyle = "#c3a35a";
    ctx.fillRect(74, 275, W - 148, 2.4);
    text(ctx, "UNGRAFTED", { y: 290, size: 14, color: "#b8964c", italic: true, air: 0.12 });
    text(ctx, "MENDOZA 2021 ARGENTINA", { y: 312, size: 12, color: "#b8964c", air: 0.1 });
  },

  /** El grabado cubre todo: la reina de la filoxera entre calaveras y rosas, sobre papel de bordes rotos. */
  argentino(ctx, random) {
    ctx.beginPath();
    ctx.moveTo(0, 8);
    for (let x = 0; x <= W; x += 9) ctx.lineTo(x, 2 + random() * 7);
    for (let x = W; x >= 0; x -= 9) ctx.lineTo(x, H - 2 - random() * 9);
    ctx.closePath();
    ctx.clip();
    paper(ctx, "#ebe0c4", random);
    const [ink, bone] = ["#2a2420", "#e2d6b8"];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, 252);
    ctx.clip();
    hatch(ctx, random, [0, 0, W, 60], 120, 0.2, "rgba(60,50,42,.55)");
    hatch(ctx, random, [0, 50, 78, 200], 330, 1.3, "rgba(42,34,28,.85)");
    hatch(ctx, random, [W - 84, 40, 84, 210], 350, 1.8, "rgba(42,34,28,.85)");
    // Capa y vestido
    ctx.fillStyle = "#3a322b";
    ctx.beginPath();
    ctx.moveTo(W / 2 - 16, 58);
    ctx.bezierCurveTo(W / 2 - 74, 84, W / 2 - 66, 170, W / 2 - 78, 250);
    ctx.lineTo(W / 2 + 78, 250);
    ctx.bezierCurveTo(W / 2 + 66, 170, W / 2 + 74, 84, W / 2 + 16, 58);
    ctx.fill();
    hatch(ctx, random, [W / 2 - 74, 70, 148, 176], 220, 1.5, "rgba(214,200,168,.45)");
    // Brazos en alto, costillas, cara y corona
    ctx.strokeStyle = bone;
    ctx.lineCap = "round";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 40, 92);
    ctx.quadraticCurveTo(60, 88, 56, 34);
    ctx.moveTo(W / 2 + 40, 92);
    ctx.quadraticCurveTo(216, 118, 232, 142);
    ctx.stroke();
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(W / 2, 92 + i * 11, 25 - i * 1.6, 7, 0, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(W / 2, 74);
    ctx.lineTo(W / 2, 178);
    ctx.stroke();
    ctx.fillStyle = bone;
    blob(ctx, W / 2, 50, 14, 19);
    blob(ctx, W / 2, 178, 24, 9);
    ctx.beginPath();
    ctx.moveTo(W / 2 - 17, 32);
    for (const [x, y] of [[-20, 8], [-9, 21], [0, 4], [9, 21], [20, 8], [17, 32]]) ctx.lineTo(W / 2 + x, y);
    ctx.fill();
    ctx.fillStyle = ink;
    for (const s of [-1, 1]) blob(ctx, W / 2 + s * 5.5, 48, 3.4, 4);
    // La cinta
    ctx.fillStyle = bone;
    ctx.fillRect(W / 2 - 40, 190, 80, 15);
    text(ctx, "PHYLLOXERA", { y: 198, size: 12, color: ink, weight: 700, room: 72 });
    for (const [x, y, r] of [[30, 236, 14], [74, 238, 18], [118, 232, 17], [160, 238, 18], [206, 234, 17], [250, 238, 15]]) {
      ctx.fillStyle = bone;
      blob(ctx, x, y, r, r * 0.92);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = ink;
      for (const s of [-1, 1]) blob(ctx, x + s * r * 0.36, y, r * 0.22, r * 0.26);
    }
    ctx.fillStyle = "#a3161d";
    for (const [x, y] of [[36, 212], [50, 222], [28, 60], [142, 216], [152, 210], [216, 212], [230, 220], [244, 208], [222, 246], [54, 206]]) blob(ctx, x, y, 7, 6);
    ctx.restore();
    text(ctx, "CATENA ZAPATA MALBEC ARGENTINO", { y: 268, size: 17, color: ink, air: 0.04, room: 256 });
    text(ctx, "Ten Centuries of Life, Death and Rebirth", { y: 291, size: 17, color: ink, italic: true, room: 220 });
  },
};

export function paintLabel(ctx: Ctx, id: WineId): void {
  PAINT[id](ctx, seeded(WINES.indexOf(id) * 71 + 13));
}

// ------------------------------------------------------------------ botellas

/** Bordelesa pesada, de hombros anchos. */
const BOTTLE: readonly (readonly [number, number])[] = [
  [0.02, 0], [0.48, 0], [0.52, 0.08], [0.52, 2.62], [0.47, 2.9], [0.26, 3.22], [0.19, 3.42], [0.18, 4.16], [0.22, 4.2], [0.22, 4.44], [0.02, 4.46],
];
const SIPHON: readonly (readonly [number, number])[] = [[0.02, 0], [0.6, 0], [0.64, 0.1], [0.64, 1.9], [0.56, 2.4], [0.3, 2.8], [0.26, 2.95]];

/** Cápsula o lacre, cuánto baja, y de dónde a dónde va la etiqueta. El ancho sale de su proporción. */
const DRESS: Record<WineId, { cap: Rgb; drop: number; from: number; to: number }> = {
  primus: { cap: rgb("#6a3f28"), drop: 1.05, from: 0.62, to: 2.5 },
  enemigo: { cap: rgb("#1c1918"), drop: 1.05, from: 0.98, to: 2.56 },
  dv: { cap: rgb("#5e3c26"), drop: 1.05, from: 0.86, to: 2.4 },
  catena: { cap: rgb("#a3201c"), drop: 0.66, from: 0.62, to: 2.5 },
  argentino: { cap: rgb("#4a2f1e"), drop: 1.05, from: 0.4, to: 2.56 },
};
const DARK_GLASS = rgb("#141d12");

export function bottle(m: Mesher, id: WineId, at: V3, turn: number, uv: UvRect): void {
  const { cap, drop, from, to } = DRESS[id];
  m.lathe(at, BOTTLE, "glass", DARK_GLASS, 24);
  const r = 0.533;
  const half = ((to - from) * (W / H)) / r / 2;
  m.wrap([at[0], at[1], at[2]], r, [from, to], [turn - half, turn + half], "label", uv);
  const top = 4.48;
  m.lathe([at[0], at[1] + top - drop, at[2]], [[0.2, 0], [0.205, 0.02], [0.2, drop - 0.32], [0.24, drop - 0.28], [0.24, drop - 0.02], [0.02, drop]], "paint", cap, 14);
}

export function siphon(m: Mesher, [x, y, z]: V3): void {
  const chrome = rgb("#b9bcb8");
  m.lathe([x, y, z], SIPHON, "glass", rgb("#2f7f9c"), 20);
  m.lathe([x, y + 2.9, z], [[0.3, 0], [0.32, 0.5], [0.2, 0.7], [0.18, 1.15], [0.02, 1.2]], "metal", chrome, 16);
  m.box([x - 0.85, y + 3.35, z - 0.09], [x, y + 3.52, z + 0.09], "metal", chrome, 0.03);
}

// ------------------------------------------------------------------ copas

const [GOLD, OLD_GOLD] = [rgb("#e0ae3e"), rgb("#b98a2e")];
/** Más clara que cualquier pintura: lo que se ve de la plata es lo que refleja, y el salón es oscuro. */
const SILVER: Rgb = [1.35, 1.4, 1.38];
const [BASE, EBONY, MALACHITE] = [rgb("#4a2814"), rgb("#17110e"), rgb("#1f6b45")];

/** Una pelota de gajos: blanca, con los doce pentágonos negros. */
function football(m: Mesher, at: V3, r: number): void {
  m.sphere(at, r, "paint", rgb("#ece8dc"), 22);
  const f = (1 + Math.sqrt(5)) / 2;
  const l = Math.hypot(1, f);
  for (const a of [-1, 1])
    for (const b of [-f, f])
      for (let k = 0; k < 3; k++) {
        const raw = [0, a, b];
        const n: V3 = [raw[k % 3] / l, raw[(k + 1) % 3] / l, raw[(k + 2) % 3] / l];
        const flat = Math.hypot(n[0], n[2]) || 1;
        const side: V3 = [n[2] / flat, 0, -n[0] / flat];
        const up: V3 = [n[1] * side[2] - n[2] * side[1], n[2] * side[0] - n[0] * side[2], n[0] * side[1] - n[1] * side[0]];
        const out = (c: number, s: number, d: number): V3 => [0, 1, 2].map((i) => at[i] + (n[i] * d + side[i] * c + up[i] * s) * r) as unknown as V3;
        const middle = m.vertex(out(0, 0, 1.02), n, [0, 0], EBONY, "paint");
        const rim = Array.from({ length: 5 }, (_, i) => m.vertex(out(Math.cos(i * 1.2566) * 0.34, Math.sin(i * 1.2566) * 0.34, 0.955), n, [0, 0], EBONY, "paint"));
        rim.forEach((v, i) => m.triangle(middle, v, rim[(i + 1) % 5]));
      }
}

/** Un asa a cada lado, de abajo de la copa al borde. */
function handles(m: Mesher, [x, y, z]: V3, points: readonly (readonly [number, number])[], r: number, tint: Rgb): void {
  for (const s of [-1, 1]) m.tube(points.map(([dx, dy]) => [x + s * dx, y + dy, z] as V3), r, "metal", tint, 10);
}

export const CUPS = {
  /** La del mundo: dos figuras que suben en espiral y sostienen el globo, con sus dos aros verdes. */
  mundo(m: Mesher, at: V3) {
    const [x, y, z] = at;
    m.lathe(at, [[0.02, 0], [0.78, 0], [0.82, 0.1], [0.8, 0.24]], "metal", GOLD, 28);
    m.lathe([x, y + 0.24, z], [[0.79, 0], [0.77, 0.16]], "paint", MALACHITE, 28);
    m.lathe([x, y + 0.4, z], [[0.78, 0], [0.74, 0.12]], "metal", GOLD, 28);
    m.lathe([x, y + 0.52, z], [[0.735, 0], [0.7, 0.16]], "paint", MALACHITE, 28);
    m.lathe([x, y + 0.68, z], [[0.72, 0], [0.62, 0.3], [0.44, 0.95], [0.38, 1.5], [0.46, 2.05], [0.66, 2.6], [0.72, 2.9]], "metal", GOLD, 28);
    for (const k of [0, 1, 2, 3]) {
      const path = Array.from({ length: 15 }, (_, i): V3 => {
        const t = i / 14;
        const a = k * (Math.PI / 2) + t * 2.5;
        const r = 0.7 - 0.3 * Math.sin(t * Math.PI) + 0.06;
        return [x + Math.cos(a) * r, y + 0.72 + t * 2.9, z + Math.sin(a) * r];
      });
      m.tube(path, 0.12, "metal", k % 2 ? OLD_GOLD : GOLD, 8);
    }
    m.sphere([x, y + 3.86, z], 0.86, "metal", GOLD, 28);
  },
  /** La de las orejas: plateada, panzona, con dos asas enormes. */
  orejona(m: Mesher, at: V3) {
    const [x, y, z] = at;
    m.lathe(at, [[0.02, 0], [0.85, 0], [0.88, 0.1], [0.88, 0.5], [0.72, 0.62]], "wood", BASE, 28);
    m.lathe([x, y + 0.6, z], [[0.66, 0], [0.6, 0.12], [0.3, 0.42], [0.24, 0.72], [0.34, 0.92], [0.74, 1.3], [1.02, 1.95], [1.06, 2.6], [0.94, 3.3], [0.9, 3.7], [1.0, 3.9], [0.98, 3.94], [0.86, 3.72]], "metal", SILVER, 32);
    handles(m, at, [[0.86, 1.95], [1.3, 2.3], [1.62, 3.0], [1.66, 3.7], [1.42, 4.2], [1.12, 4.24], [0.94, 4.0]], 0.13, SILVER);
  },
  /** La de América: copa plateada con tapa sobre un pie alto de madera lleno de chapitas. */
  america(m: Mesher, at: V3) {
    const [x, y, z] = at;
    for (const [r, from, to] of [[1.05, 0, 0.72], [0.86, 0.72, 1.4]]) {
      m.lathe([x, y + from, z], [[0.02, 0], [r - 0.04, 0], [r, 0.06], [r, to - from - 0.06], [r - 0.05, to - from], [0.02, to - from]], "wood", BASE, 30);
      const n = Math.round(r * 13);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        m.place([x, y + (from + to) / 2, z], a, () => m.box([-0.15, -0.2, r - 0.01], [0.15, 0.2, r + 0.045], "metal", i % 3 ? SILVER : GOLD, 0.03));
      }
    }
    m.lathe([x, y + 1.4, z], [[0.5, 0], [0.46, 0.1], [0.2, 0.34], [0.18, 0.56], [0.4, 0.78], [0.76, 1.15], [0.86, 1.7], [0.8, 2.2], [0.88, 2.34]], "metal", SILVER, 30);
    m.lathe([x, y + 3.74, z], [[0.88, 0], [0.84, 0.08], [0.5, 0.3], [0.16, 0.44], [0.12, 0.6], [0.02, 0.62]], "metal", SILVER, 30);
    handles(m, at, [[0.72, 2.6], [1.12, 2.72], [1.3, 3.1], [1.18, 3.5], [0.86, 3.6]], 0.09, SILVER);
    // El jugador de arriba, por patear
    const t = y + 4.34;
    m.tube([[x, t, z], [x + 0.03, t + 0.32, z], [x, t + 0.62, z]], 0.075, "metal", OLD_GOLD, 8);
    m.tube([[x + 0.02, t + 0.32, z], [x + 0.2, t + 0.16, z], [x + 0.36, t + 0.2, z]], 0.055, "metal", OLD_GOLD, 8);
    m.tube([[x - 0.24, t + 0.62, z], [x, t + 0.56, z], [x + 0.24, t + 0.46, z]], 0.045, "metal", OLD_GOLD, 8);
    m.sphere([x, t + 0.76, z], 0.1, "metal", OLD_GOLD, 12);
  },
  /** La del torneo del barrio: mármol negro, chapita, copa dorada y una pelota arriba. */
  barrio(m: Mesher, at: V3) {
    const [x, y, z] = at;
    m.box([x - 0.82, y, z - 0.62], [x + 0.82, y + 0.72, z + 0.62], "paint", EBONY, 0.08);
    m.box([x - 0.5, y + 0.18, z + 0.6], [x + 0.5, y + 0.54, z + 0.66], "metal", GOLD, 0.03);
    m.lathe([x, y + 0.72, z], [[0.44, 0], [0.4, 0.1], [0.15, 0.3], [0.12, 0.7], [0.24, 0.8], [0.13, 0.92], [0.3, 1.14], [0.62, 1.5], [0.72, 2.05], [0.8, 2.3], [0.62, 2.2]], "metal", GOLD, 28);
    handles(m, at, [[0.5, 2.1], [0.98, 2.1], [1.08, 2.55], [0.98, 2.96], [0.72, 2.9]], 0.075, GOLD);
    football(m, [x, y + 3.34, z], 0.56);
  },
} satisfies Record<string, (m: Mesher, at: V3) => void>;
