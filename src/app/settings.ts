// Los gustos de la casa: qué bar, cuánta luz, cuánto grano y qué cosas suenan. Quedan en este navegador.

import type { Light, RoomId } from "../scene/rooms.ts";

export interface Settings {
  room: RoomId;
  /** Cada bar recuerda su luz. */
  light: Record<RoomId, Light>;
  sound: boolean;
  /** Cantar los puntos en voz alta. */
  voice: boolean;
  /** Pasar de turno solo cuando se cierra la mano. */
  auto: boolean;
  /** Marcar en la diana con qué se cierra. */
  hints: boolean;
  /** Con la cámara fija: anotar solo cuando sacan los dardos. */
  hands: boolean;
}

export const FACTORY: Record<RoomId, Light> = {
  noche: { lamp: 1, ambient: 1, accent: 1, warmth: 0, grain: 0.38 },
  club: { lamp: 1, ambient: 1, accent: 1, warmth: 0, grain: 0.3 },
};

const KEY = "dardos:ajustes:v1";
const DEFAULTS: Settings = { room: "noche", light: FACTORY, sound: true, voice: false, auto: true, hints: true, hands: false };

const between = (value: unknown, low: number, high: number, fallback: number) => (typeof value === "number" && value >= low && value <= high ? value : fallback);

function light(raw: Partial<Light> | undefined, base: Light): Light {
  return {
    lamp: between(raw?.lamp, 0, 2, base.lamp),
    ambient: between(raw?.ambient, 0, 2, base.ambient),
    accent: between(raw?.accent, 0, 2, base.accent),
    warmth: between(raw?.warmth, -1, 1, base.warmth),
    grain: between(raw?.grain, 0, 1, base.grain),
  };
}

export function loadSettings(): Settings {
  let raw: Partial<Settings> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
  } catch { /* Se arranca de cero. */ }
  const flag = (key: "sound" | "voice" | "auto" | "hints" | "hands") => (typeof raw[key] === "boolean" ? raw[key] : DEFAULTS[key]);
  return {
    room: raw.room === "club" ? "club" : "noche",
    light: { noche: light(raw.light?.noche, FACTORY.noche), club: light(raw.light?.club, FACTORY.club) },
    sound: flag("sound"), voice: flag("voice"), auto: flag("auto"), hints: flag("hints"), hands: flag("hands"),
  };
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch { /* En privado no se guarda, y no pasa nada. */ }
}
