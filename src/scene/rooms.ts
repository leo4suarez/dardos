// Las dos estéticas: qué malla, qué lámina y qué luces lleva cada una.

import { FACE } from "./dartboard.ts";
import type { V3 } from "./math.ts";
import { buildClub, paintClub } from "./room-club.ts";
import { NEON, buildNight, paintNight } from "./room-night.ts";
import { PODIUM } from "./podium.ts";

export type RoomId = "noche" | "club";

/** Las perillas de la luz, de 0 a 2 con 1 como viene de fábrica. La calidez va de −1 a 1 y el grano de 0 a 1. */
export interface Light {
  lamp: number;
  ambient: number;
  accent: number;
  warmth: number;
  grain: number;
}

interface Glow {
  at: V3;
  size: number;
  color: V3;
  /** Cuánto se la ve reflejada en los metales. */
  shine: number;
  /** Con qué perilla se regula. */
  knob: "accent" | "lamp" | "ambient";
}

export interface Room {
  build: () => { vertices: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> };
  paint: () => Promise<HTMLCanvasElement>;
  lamp: { at: V3; to: V3; color: V3; light: number; inner: number; outer: number; size: number };
  ambient: V3;
  glows: Glow[];
  haze: number;
  exposure: number;
  bloom: number;
  vignette: number;
  /** Fondo mientras carga y afuera de todo. */
  hand: string;
  plate: readonly string[];
}

const neonRed: V3 = [255, 17, 9];

export const ROOMS: Record<RoomId, Room> = {
  noche: {
    build: buildNight,
    paint: paintNight,
    lamp: { at: [-44, 66, 92], to: [0, -1, FACE], color: [1, 0.80, 0.55], light: 2.05, inner: 13, outer: 31, size: 0.013 },
    ambient: [0.052, 0.041, 0.040],
    glows: [
      ...[-27, -9, 9, 27].map((x): Glow => ({ at: [x, NEON.y + NEON.high / 2, 7], size: 7, color: neonRed, shine: 1, knob: "accent" })),
      { at: [82, -7, 20], size: 14, color: [420, 190, 56], shine: 1, knob: "accent" },
      { at: [104, 32, 20], size: 14, color: [360, 160, 46], shine: 1, knob: "accent" },
      { at: [-74, 4, 60], size: 30, color: [58, 170, 190], shine: 0.5, knob: "ambient" },
      { at: [PODIUM.x, 40, 26], size: 16, color: [420, 190, 56], shine: 1, knob: "accent" },
    ],
    haze: 1,
    exposure: 1.18,
    bloom: 0.085,
    vignette: 0.5,
    hand: '"Caveat Brush"',
    plate: ["#f3e6c4", "#e9dfca", "#e0b48a"],
  },
  club: {
    build: buildClub,
    paint: paintClub,
    lamp: { at: [-50, 64, 104], to: [0, 0, FACE], color: [1, 0.86, 0.64], light: 1.42, inner: 16, outer: 46, size: 0.016 },
    ambient: [0.185, 0.148, 0.108],
    glows: [
      ...[-50.4, 50.4].map((x): Glow => ({ at: [x, 58, 42], size: 9, color: [820, 545, 265], shine: 1, knob: "accent" })),
      { at: [0, 20, 150], size: 60, color: [520, 420, 300], shine: 0.4, knob: "ambient" },
      { at: [PODIUM.x - 60, 60, 60], size: 14, color: [700, 465, 225], shine: 1, knob: "accent" },
      { at: [PODIUM.x + 60, 60, 60], size: 14, color: [700, 465, 225], shine: 1, knob: "accent" },
    ],
    haze: 0.28,
    exposure: 1.12,
    bloom: 0.055,
    vignette: 0.46,
    hand: '"Gochi Hand"',
    plate: ["#f8d66a", "#f0e6cf", "#e9b78c"],
  },
};
