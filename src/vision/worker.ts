// La cuenta pesada, en un hilo aparte: la imagen de la cámara no se traba. Las fotos no salen de este equipo.

import { findDarts, landed, straighten, type Flat3, type Spot } from "./darts.ts";
import { findBoard, followBoard, SURE } from "./find.ts";
import type { Frame } from "./frame.ts";
import { project, viewpoint, type H3 } from "./plane.ts";

export type Ask =
  /** Buscar la diana. Con `h`, primero donde estaba. */
  | { kind: "find"; frame: Frame; h: H3 | null }
  /** Así es vacía. */
  | { kind: "learn"; frame: Frame; h: H3 }
  /** Qué llegó desde la última vez. */
  | { kind: "look"; frame: Frame; h: H3; room: number }
  /** Una foto suelta. */
  | { kind: "photo"; frame: Frame; h: H3; room: number }
  /** La diana vacía que quedó guardada de otra vez. */
  | { kind: "recall"; empty: Uint8Array };

export type Answer =
  | { kind: "find"; h: H3 | null; sure: boolean }
  | { kind: "learn"; empty: Uint8Array }
  | { kind: "look"; h: H3; lost: boolean; spots: Spot[]; clear: boolean }
  | { kind: "photo"; spots: Spot[]; guided: boolean }
  | { kind: "recall" };

let empty: Flat3 | null = null;
let before: Flat3 | null = null;

/** Cuánto se movió, en píxeles. */
const drift = (a: H3, b: H3): number => Math.max(...[[0, 17], [17, 0], [0, -17], [-17, 0]].map(([x, y]) => {
  const [p, q] = [project(a, x, y), project(b, x, y)];
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}));

function answer(ask: Ask): Answer {
  if (ask.kind === "recall") {
    // El cero es «no se veía».
    empty = Float32Array.from(ask.empty, (v) => (v ? v : -1));
    return { kind: "recall" };
  }
  const { frame } = ask;
  const { width, height } = frame;
  if (ask.kind === "find") {
    const near = ask.h && followBoard(frame, ask.h);
    const found = near && near.score >= SURE ? near : findBoard(frame);
    return { kind: "find", h: found?.h ?? null, sure: (found?.score ?? 0) >= SURE };
  }
  if (ask.kind === "learn") {
    empty = before = straighten(frame, ask.h);
    return { kind: "learn", empty: Uint8Array.from(empty, (v) => (v < 0 ? 0 : Math.max(1, Math.min(255, Math.round(v))))) };
  }
  if (ask.kind === "photo") return { kind: "photo", guided: empty !== null, spots: findDarts(straighten(frame, ask.h), empty, viewpoint(ask.h, width, height), ask.room) };

  const now = followBoard(frame, ask.h);
  if (now.score < SURE * 0.75 || !empty || !before) return { kind: "look", h: ask.h, lost: true, spots: [], clear: false };
  // Si no se movió, el encuadre de antes es mejor que uno nuevo con un dardo en el medio.
  const h = drift(now.h, ask.h) > 2.5 ? now.h : ask.h;
  const flat = straighten(frame, h);
  const { spots, clear } = landed(flat, before, empty, viewpoint(h, width, height), ask.room);
  if (clear) empty = before = flat;
  else if (spots.length) before = flat;
  return { kind: "look", h, lost: false, spots, clear };
}

addEventListener("message", ({ data }: MessageEvent<{ id: number; ask: Ask }>) => {
  try {
    postMessage({ id: data.id, answer: answer(data.ask) });
  } catch (error) {
    postMessage({ id: data.id, error: String(error) });
  }
});
