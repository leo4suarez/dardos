// El cierre sugerido: con qué dardos se puede terminar la mano, prefiriendo lo más fácil de acertar.

import type { Mult } from "./board.ts";
import type { OutRule } from "./game.ts";

export interface Shot {
  number: number;
  mult: Mult;
}

/** Los dobles que más se buscan: al errar para adentro dejan otro doble. */
const DOUBLES = [20, 16, 18, 12, 10, 8, 14, 4, 2, 6, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];

/** Cuánto cuesta cada tiro: suma lo chico del blanco y un poco de costumbre. */
function costOf({ number, mult }: Shot, last: boolean): number {
  if (number === 25) return mult === 2 ? (last ? 4.4 : 4.8) : 3.4;
  if (mult === 1) return 1.7 + (20 - number) * 0.012;
  if (mult === 3) return 3 + (20 - number) * 0.05;
  return last ? 2 + DOUBLES.indexOf(number) * 0.055 : 3.8 + (20 - number) * 0.05;
}

const SHOTS: Shot[] = [
  ...[1, 2, 3].flatMap((mult) => Array.from({ length: 20 }, (_, i) => ({ number: 20 - i, mult: mult as Mult }))),
  { number: 25, mult: 1 },
  { number: 25, mult: 2 },
];

const valid = (shot: Shot, out: OutRule) => out === "simple" || shot.mult === 2 || (out === "maestro" && shot.mult === 3);

const memory = new Map<string, { path: Shot[]; cost: number } | null>();

function search(left: number, darts: number, out: OutRule): { path: Shot[]; cost: number } | null {
  if (left <= 0 || darts === 0) return null;
  const key = `${left}/${darts}/${out}`;
  const known = memory.get(key);
  if (known !== undefined) return known;
  let best: { path: Shot[]; cost: number } | null = null;
  for (const shot of SHOTS) {
    const rest = left - shot.number * shot.mult;
    if (rest < 0) continue;
    let found: { path: Shot[]; cost: number } | null = null;
    if (rest === 0) found = valid(shot, out) ? { path: [shot], cost: costOf(shot, true) } : null;
    else {
      const then = search(rest, darts - 1, out);
      if (then) found = { path: [shot, ...then.path], cost: costOf(shot, false) + then.cost };
    }
    if (found && (!best || found.cost < best.cost - 1e-9)) best = found;
  }
  memory.set(key, best);
  return best;
}

/** Los dardos para cerrar desde `left` con los que quedan en la mano, o null si no se puede. */
export function checkout(left: number, darts: number, out: OutRule): Shot[] | null {
  if (left > 180 || left < 1) return null;
  return search(left, darts, out)?.path ?? null;
}
