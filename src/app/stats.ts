// Los números de cada jugador: promedio, mejores manos, cierres y dónde cayó cada dardo.

import { value, type Hit } from "./board.ts";
import { play, type GameData, type State, type Turn } from "./game.ts";

export interface PlayerStats {
  darts: number;
  points: number;
  /** Puntos cada tres dardos. */
  average: number;
  bestTurn: number;
  /** Manos de 180, de 140 o más y de 100 o más, sin repetir. */
  max: number;
  ton40: number;
  ton: number;
  trebles: number;
  doubles: number;
  bulls: number;
  /** El cierre más alto. */
  checkout: number;
  /** Marcas de cricket cada tres dardos. */
  marks: number;
  hits: Hit[];
}

const empty = (): PlayerStats => ({ darts: 0, points: 0, average: 0, bestTurn: 0, max: 0, ton40: 0, ton: 0, trebles: 0, doubles: 0, bulls: 0, checkout: 0, marks: 0, hits: [] });

export const allTurns = (state: State): Turn[] => (state.turn.darts.length || state.turn.closed ? [...state.turns, state.turn] : state.turns);

export function statsOf(data: Pick<GameData, "players" | "config" | "events">, state = play(data)): PlayerStats[] {
  const all = data.players.map(empty);
  for (const turn of allTurns(state)) {
    const mine = all[turn.player];
    mine.darts += turn.thrown;
    // En cricket y en el reloj el puntaje dice otra cosa: el promedio sale de lo que valió cada dardo.
    const thrown = data.config.mode === "x01" ? turn.scored : turn.darts.reduce((sum, hit) => sum + value(hit), 0);
    mine.points += thrown;
    if (turn.closed) {
      mine.bestTurn = Math.max(mine.bestTurn, thrown);
      if (thrown === 180) mine.max++;
      else if (thrown >= 140) mine.ton40++;
      else if (thrown >= 100) mine.ton++;
    }
    if (turn.won && data.config.mode === "x01") mine.checkout = Math.max(mine.checkout, turn.before);
    for (const hit of turn.darts) {
      mine.hits.push(hit);
      if (hit.number === 25) mine.bulls++;
      else if (hit.mult === 3) mine.trebles++;
      else if (hit.mult === 2) mine.doubles++;
      if (hit.number >= 15) mine.marks += hit.mult;
    }
  }
  for (const s of all) {
    s.average = s.darts ? (s.points / s.darts) * 3 : 0;
    s.marks = s.darts ? (s.marks / s.darts) * 3 : 0;
  }
  return all;
}

export const decimal = (n: number): string => n.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
