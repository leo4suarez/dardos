// La diana en números: medidas en centímetros, orden de los sectores y a qué sector pertenece cada punto.
// x va a la derecha, y hacia arriba, y el centro del tablero está en (0, 0).

export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;

/** Radios medidos sobre la foto del tablero (Canaveral Club 500). El doble termina a 17 cm, como manda el reglamento. */
export const R = {
  cup: 0.68,
  bull: 1.78,
  trebleIn: 9.7,
  trebleOut: 10.65,
  doubleIn: 16,
  doubleOut: 17,
  /** Hasta dónde sobresalen los alambres. */
  spider: 18,
  board: 22.45,
  numbers: 20.85,
} as const;

export type Mult = 0 | 1 | 2 | 3;

/** Un dardo tirado. `number` es 0 si cayó afuera y 25 en el centro, donde el doble es el centro rojo. */
export interface Hit {
  x: number;
  y: number;
  number: number;
  mult: Mult;
}

export type Ring = "cup" | "bull" | "inner" | "treble" | "outer" | "double" | "out";

export const ringAt = (r: number): Ring =>
  r <= R.cup ? "cup" : r <= R.bull ? "bull" : r <= R.trebleIn ? "inner" : r <= R.trebleOut ? "treble" : r <= R.doubleIn ? "outer" : r <= R.doubleOut ? "double" : "out";

/** Qué sector, de 0 (el 20) en el sentido del reloj. */
export function sectorAt(x: number, y: number): number {
  const turn = Math.atan2(x, y) / (Math.PI * 2);
  return ((Math.floor(turn * 20 + 0.5) % 20) + 20) % 20;
}

const MULT: Record<Ring, Mult> = { cup: 2, bull: 1, inner: 1, treble: 3, outer: 1, double: 2, out: 0 };

export function hitAt(x: number, y: number): Hit {
  const ring = ringAt(Math.hypot(x, y));
  const number = ring === "out" ? 0 : ring === "cup" || ring === "bull" ? 25 : ORDER[sectorAt(x, y)];
  return { x, y, number, mult: MULT[ring] };
}

export const value = (hit: Pick<Hit, "number" | "mult">): number => hit.number * hit.mult;

/** Cómo se dice corto: T20, D16, 5, 25, Centro, Fuera. */
export function label({ number, mult }: Pick<Hit, "number" | "mult">): string {
  if (!number || !mult) return "Fuera";
  if (number === 25) return mult === 2 ? "Centro" : "25";
  return `${["", "", "D", "T"][mult]}${number}`;
}

/** El medio de un sector: a dónde va el dardo que se anota con el teclado, y dónde se marca un cierre. */
export function spot(number: number, mult: Mult): Hit {
  if (!number || !mult) return { x: 19.6, y: -8.2, number: 0, mult: 0 };
  if (number === 25) return mult === 2 ? { x: 0, y: 0, number, mult } : { x: 0.86, y: 0.86, number, mult: 1 };
  const angle = (ORDER.indexOf(number as (typeof ORDER)[number]) / 20) * Math.PI * 2;
  const r = mult === 3 ? (R.trebleIn + R.trebleOut) / 2 : mult === 2 ? (R.doubleIn + R.doubleOut) / 2 : 13.3;
  return { x: Math.sin(angle) * r, y: Math.cos(angle) * r, number, mult };
}

/** «t20», «D16», «25», «centro», «5»: lo que se escribe con el teclado. Null si no es un tiro posible. */
export function parseShot(text: string): Hit | null {
  const clean = text.trim().toUpperCase();
  if (/^(CENTRO|BULL|DB|D25|50)$/.test(clean)) return spot(25, 2);
  const found = /^([SDT]?)(\d{1,2})$/.exec(clean);
  if (!found) return null;
  const number = Number(found[2]);
  const mult = ({ "": 1, S: 1, D: 2, T: 3 } as const)[found[1] as "" | "S" | "D" | "T"];
  if (number === 0) return spot(0, 0);
  if (number === 25) return mult === 3 ? null : spot(25, mult);
  return number <= 20 ? spot(number, mult) : null;
}
