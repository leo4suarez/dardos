// Los banderines, bordados en canvas: paño con los colores del club, escudo y flecos.

import { fitCaps } from "./lettering.ts";
import { seeded } from "./math.ts";

type Ctx = CanvasRenderingContext2D;
export const PENNANT = { w: 512, h: 704 };
const { w: W, h: H } = PENNANT;

export type ClubId = "boca" | "river" | "sanlorenzo" | "racing" | "independiente";

interface Club {
  /** Triángulo de banderín clásico, o paño largo con punta redonda. */
  shape: "triangle" | "long";
  fringe: string;
  base: string;
  /** Lo que va sobre el paño, abajo de todo. */
  pattern?: (ctx: Ctx) => void;
  lines: { text: string; y: number; cap: number; color: string; room?: number; outline?: string }[];
  /** El escudo de verdad, que llega como lámina: a qué altura va y cuánto mide. */
  badge?: { y: number; h: number };
  crest?: (ctx: Ctx) => void;
}

const M = 34; // lugar para el fleco
const TOP = 26;

function outline(ctx: Ctx, shape: Club["shape"], grow = 0): void {
  const [x0, x1, y0, y1] = [M - grow, W - M + grow, TOP, H - M + grow * 1.6];
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y0);
  if (shape === "triangle") ctx.lineTo(W / 2, y1);
  else {
    const knee = H * 0.64;
    ctx.lineTo(x1, knee);
    ctx.bezierCurveTo(x1, knee + 120, W / 2 + 90, y1, W / 2, y1);
    ctx.bezierCurveTo(W / 2 - 90, y1, x0, knee + 120, x0, knee);
  }
  ctx.closePath();
}

const stripes = (ctx: Ctx, colors: string[], n: number) => {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect((i * W) / n, 0, W / n + 1, H);
  }
};

function word(ctx: Ctx, text: string, x: number, y: number, cap: number, room: number, color: string, edge?: string): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  fitCaps(ctx, text, cap, room);
  const shift = parseFloat(ctx.letterSpacing) / 2;
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineJoin = "round";
    ctx.lineWidth = cap * 0.34;
    ctx.strokeText(text, x + shift, y + cap / 2);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x + shift, y + cap / 2);
  ctx.restore();
}

function star(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const q = i % 2 ? r * 0.42 : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

const [white, ink] = ["#f4efe2", "#14110f"];

const CLUBS: Record<ClubId, Club> = {
  boca: {
    shape: "triangle",
    fringe: "#e9b429",
    base: "#15307c",
    pattern(ctx) {
      // Rayos que salen del escudo
      ctx.save();
      ctx.translate(W / 2, 290);
      ctx.fillStyle = "rgba(70,112,200,.5)";
      for (let i = 0; i < 22; i++) {
        ctx.rotate((Math.PI * 2) / 22);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(620, -46);
        ctx.lineTo(620, 46);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "#8fc3e6";
      ctx.fillRect(0, TOP, W, 10);
      ctx.fillStyle = white;
      ctx.fillRect(0, TOP + 10, W, 9);
    },
    lines: [
      { text: "CLUB ATLÉTICO", y: 74, cap: 18, color: white, room: 210 },
      { text: "BOCA JUNIORS", y: 112, cap: 36, color: white, room: 330 },
      { text: "ARGENTINA", y: 536, cap: 13, color: "#f2c33b", room: 74 },
    ],
    badge: { y: 296, h: 264 },
    crest(ctx) {
      star(ctx, W / 2, 474, 20, "#f2c33b");
    },
  },
  river: {
    shape: "triangle",
    fringe: "#c3271d",
    base: white,
    pattern(ctx) {
      ctx.fillStyle = "#c81f1b";
      ctx.beginPath();
      ctx.moveTo(-10, 60);
      ctx.lineTo(150, -20);
      ctx.lineTo(W * 0.96, 480);
      ctx.lineTo(W * 0.66, 640);
      ctx.fill();
    },
    lines: [
      { text: "CLUB ATLÉTICO", y: 66, cap: 19, color: ink, room: 230, outline: white },
      { text: "RIVER PLATE", y: 108, cap: 40, color: ink, room: 330, outline: white },
      { text: "ARGENTINA", y: 500, cap: 14, color: ink, room: 96, outline: white },
    ],
    badge: { y: 292, h: 268 },
    crest(ctx) {
      star(ctx, W / 2, 462, 18, "#c81f1b");
    },
  },
  sanlorenzo: {
    shape: "triangle",
    fringe: "#e8dfc6",
    base: "#1b2f6e",
    pattern: (ctx) => stripes(ctx, ["#1b2f6e", "#b4202a"], 9),
    lines: [
      { text: "SAN LORENZO", y: 82, cap: 40, color: white, room: 350, outline: "#101a3d" },
      { text: "DE ALMAGRO", y: 132, cap: 25, color: white, room: 250, outline: "#101a3d" },
      { text: "BOEDO", y: 492, cap: 18, color: white, room: 90, outline: "#101a3d" },
    ],
    badge: { y: 292, h: 244 },
    crest(ctx) {
      star(ctx, W / 2, 450, 19, white);
    },
  },
  racing: {
    shape: "triangle",
    fringe: "#f0ead8",
    base: "#74b7df",
    pattern: (ctx) => stripes(ctx, ["#74b7df", white], 9),
    lines: [
      { text: "RACING CLUB", y: 84, cap: 42, color: "#12203f", room: 350, outline: white },
      { text: "AVELLANEDA", y: 136, cap: 24, color: "#12203f", room: 240, outline: white },
      { text: "ARGENTINA", y: 496, cap: 14, color: "#12203f", room: 100, outline: white },
    ],
    // Es cuadrado de abajo: más grande, se saldría del triángulo.
    badge: { y: 280, h: 218 },
    crest(ctx) {
      star(ctx, W / 2, 444, 20, "#12203f");
    },
  },
  independiente: {
    shape: "long",
    fringe: "#e6dcc4",
    base: "#c51f1e",
    lines: [
      { text: "INDEPENDIENTE", y: 108, cap: 40, color: white, room: 380 },
      { text: "AVELLANEDA", y: 158, cap: 24, color: white, room: 240 },
      { text: "ARGENTINA", y: 590, cap: 20, color: white, room: 160 },
    ],
    badge: { y: 366, h: 318 },
  },
};

/** Dibuja el banderín en un cuadro de `PENNANT`, sobre fondo transparente. */
export function paintPennant(ctx: Ctx, id: ClubId, badge?: ImageBitmap): void {
  const club = CLUBS[id];
  const random = seeded(id.length * 31 + id.charCodeAt(0));
  // Flecos: hilitos que salen del borde, cada uno con su largo.
  ctx.save();
  ctx.lineCap = "round";
  const edge: [number, number, number, number][] = [];
  if (club.shape === "triangle") {
    const tip = H - M;
    for (let t = 0; t <= 1; t += 0.0075) {
      const l = Math.hypot(W / 2 - M, tip - TOP);
      const [nx, ny] = [(tip - TOP) / l, (W / 2 - M) / l];
      edge.push([M + (W / 2 - M) * t, TOP + (tip - TOP) * t, -nx, ny * 1.4], [W - M - (W / 2 - M) * t, TOP + (tip - TOP) * t, nx, ny * 1.4]);
    }
  } else {
    const knee = H * 0.64;
    for (let y = TOP; y < knee; y += 5) edge.push([M, y, -1, 0.35], [W - M, y, 1, 0.35]);
    for (let a = 0; a <= Math.PI; a += 0.012) edge.push([W / 2 + Math.cos(a) * (W / 2 - M), knee + Math.sin(a) * (H - M - knee), Math.cos(a) * 0.8, Math.sin(a) + 0.2]);
  }
  for (const [x, y, dx, dy] of edge) {
    const long = 17 + random() * 9;
    ctx.strokeStyle = club.fringe;
    ctx.globalAlpha = 0.8 + random() * 0.2;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(x - dx * 8, y - dy * 8);
    ctx.lineTo(x + dx * long + (random() - 0.5) * 5, y + dy * long + (random() - 0.5) * 5);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  outline(ctx, club.shape);
  ctx.clip();
  ctx.fillStyle = club.base;
  ctx.fillRect(0, 0, W, H);
  club.pattern?.(ctx);
  if (club.badge && badge) {
    const { y, h } = club.badge;
    const w = (h * badge.width) / badge.height;
    // Bordado aparte y cosido al paño: hace un poquito de sombra.
    ctx.save();
    ctx.shadowColor = "rgba(20,8,0,.45)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(badge, W / 2 - w / 2, y - h / 2, w, h);
    ctx.restore();
  }
  club.crest?.(ctx);
  for (const { text, y, cap, color, room = 300, outline: edgeColor } of club.lines) word(ctx, text, W / 2, y, cap, room, color, edgeColor);
  // Años de humo y sol
  const age = ctx.createLinearGradient(0, 0, W * 0.3, H);
  age.addColorStop(0, "rgba(255,226,160,.16)");
  age.addColorStop(1, "rgba(70,40,10,.2)");
  ctx.fillStyle = age;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // Galón dorado cosido al borde
  outline(ctx, club.shape, -5);
  ctx.strokeStyle = club.fringe;
  ctx.lineWidth = 11;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.setLineDash([3, 5]);
  ctx.strokeStyle = "rgba(60,30,0,.35)";
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.setLineDash([]);
}
