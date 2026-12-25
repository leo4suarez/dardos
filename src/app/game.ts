// Una partida es la lista de lo que pasó. El tanteo se calcula volviendo a contarla desde el principio:
// así deshacer es sacar lo último, y corregir un dardo es cambiarlo y contar de nuevo.

import { ORDER, value, type Hit } from "./board.ts";

export type ModeId = "x01" | "cricket" | "reloj" | "puntaje";
export type InRule = "simple" | "doble";
export type OutRule = "simple" | "doble" | "maestro";

export interface Config {
  mode: ModeId;
  /** De dónde se baja: 301, 501, 701… */
  start: number;
  in: InRule;
  out: OutRule;
  /** Cuántas piernas hay que ganar. */
  legs: number;
  /** Manos por jugador en puntaje alto. */
  rounds: number;
}

export interface Player {
  id: string;
  name: string;
  /** Color de las plumas, de `FLIGHTS`. */
  color: number;
}

/** `turno`: tira otro, aunque no le toque. Quien quedó a mitad de mano la retoma cuando vuelve. */
export type GameEvent = { t: "dart"; hit: Hit } | { t: "next" } | { t: "turno"; player: number } | { t: "seguir" };

export interface GameData {
  id: string;
  startedAt: string;
  players: Player[];
  config: Config;
  events: GameEvent[];
}

export const DEFAULT_CONFIG: Config = { mode: "x01", start: 501, in: "simple", out: "doble", legs: 1, rounds: 10 };
export const CRICKET = [20, 19, 18, 17, 16, 15, 25] as const;
/** La vuelta al reloj: del 1 al 20 y el centro. */
export const CLOCK = [...Array.from({ length: 20 }, (_, i) => i + 1), 25] as const;
export const MAX_PLAYERS = 8;

export interface Turn {
  player: number;
  leg: number;
  /** Mano dentro de la pierna, desde 1. */
  round: number;
  darts: Hit[];
  /** Qué evento de la partida es cada dardo. */
  from: number[];
  /** Lo que sumó de verdad: cero si se pasó. */
  scored: number;
  before: number;
  after: number;
  bust: boolean;
  closed: boolean;
  won: boolean;
  /** Dardos que cuentan para el promedio. */
  thrown: number;
}

export interface Seat {
  /** Lo que le falta en x01; lo que lleva sumado en los demás. */
  score: number;
  /** Ya entró, si se pide salir con doble. */
  open: boolean;
  /** Marcas de cricket, de 0 a 3, en el orden de `CRICKET`. */
  marks: number[];
  /** Cuántos números lleva en el reloj. */
  step: number;
  legs: number;
  /** Puesto en el que terminó, o null si sigue jugando. */
  place: number | null;
}

export interface State {
  seats: Seat[];
  turn: Turn;
  /** Las manos terminadas, en orden. */
  turns: Turn[];
  /** Manos empezadas que esperan a que su jugador vuelva. */
  aside: Turn[];
  /** A quién le toca por orden. Con la mano cerrada, el que sigue. */
  due: number;
  /** Quién sigue si la mano se cierra ahora; -1 si con eso termina la partida. */
  following: number;
  /** A quiénes se les puede anotar. */
  free: boolean[];
  leg: number;
  over: boolean;
  /** Hay un ganador, pero todavía se puede jugar por los otros puestos. */
  canPlayOn: boolean;
  /** Jugadores del primero al último. */
  ranking: number[];
}

const freshSeat = (config: Config, legs = 0): Seat => ({
  score: config.mode === "x01" ? config.start : 0,
  open: config.mode !== "x01" || config.in === "simple",
  marks: CRICKET.map(() => 0),
  step: 0,
  legs,
  place: null,
});

const endsWell = (hit: Hit, out: OutRule) => out === "simple" || hit.mult === 2 || (out === "maestro" && hit.mult === 3);

const cloneSeat = (seat: Seat): Seat => ({ ...seat, marks: [...seat.marks] });

/** Lo que sirve para ordenar a los que no terminaron. Más alto es mejor. */
function standing(config: Config, seat: Seat): number {
  const legs = seat.legs * 1e7;
  if (config.mode === "x01") return legs - seat.score;
  if (config.mode === "cricket") return legs + seat.score * 100 + seat.marks.reduce((a, b) => a + b, 0);
  if (config.mode === "reloj") return legs + seat.step;
  return seat.score;
}

export function play(data: Pick<GameData, "players" | "config" | "events">): State {
  const { config, players } = data;
  const count = players.length;
  let seats = players.map(() => freshSeat(config));
  const turns: Turn[] = [];
  let leg = 1;
  let starter = 0;
  let over = false;
  let playingOn = false;
  let legDone = false;
  const best = players.map(() => 0);

  /** Manos cerradas de cada uno en esta pierna. */
  let hands = players.map(() => 0);
  /** Cómo estaba cada uno al empezar su mano: ahí vuelve si se pasa. */
  const start = seats.map(cloneSeat);
  const aside = new Map<number, Turn>();

  /** La mano de alguien: la que había dejado empezada, o una nueva. */
  const take = (player: number): Turn => {
    const held = aside.get(player);
    if (held) {
      aside.delete(player);
      return held;
    }
    start[player] = cloneSeat(seats[player]);
    const { score } = seats[player];
    return { player, leg, round: hands[player] + 1, darts: [], from: [], scored: 0, before: score, after: score, bust: false, closed: false, won: false, thrown: 0 };
  };
  const free = (player: number) => !over && seats[player].place === null && (config.mode !== "puntaje" || hands[player] < config.rounds);

  /** Sigue quien menos manos lleva, en el orden de la mesa: quien se adelantó, después espera. */
  const following = (done: readonly number[] = hands): number => {
    let best = -1;
    for (let k = 0; k < count; k++) {
      const p = (starter + k) % count;
      if (seats[p].place !== null || (config.mode === "puntaje" && done[p] >= config.rounds)) continue;
      if (best < 0 || done[p] < done[best]) best = p;
    }
    return best;
  };
  let turn = take(0);

  const land = (hit: Hit, at: number) => {
    const seat = seats[turn.player];
    const points = value(hit);
    turn.darts.push(hit);
    turn.from.push(at);
    if (config.mode === "x01") {
      if (hit.mult === 2) seat.open = true;
      if (seat.open) {
        const left = seat.score - points;
        if (left < 0 || (left === 1 && config.out !== "simple") || (left === 0 && !endsWell(hit, config.out))) turn.bust = true;
        else {
          seat.score = left;
          turn.scored += points;
          turn.won = left === 0;
        }
      }
    } else if (config.mode === "cricket") {
      const i = CRICKET.indexOf(hit.number as (typeof CRICKET)[number]);
      if (i >= 0) {
        const spare = Math.max(0, seat.marks[i] + hit.mult - 3);
        seat.marks[i] = Math.min(3, seat.marks[i] + hit.mult);
        const rivals = seats.filter((s, k) => k !== turn.player && s.place === null);
        if (spare && rivals.some((s) => s.marks[i] < 3)) {
          seat.score += spare * hit.number;
          turn.scored += spare * hit.number;
        }
        turn.won = seat.marks.every((m) => m === 3) && rivals.every((s) => s.score <= seat.score);
      }
    } else if (config.mode === "reloj") {
      if (hit.number === CLOCK[seat.step]) {
        seat.step++;
        seat.score = seat.step;
        turn.scored++;
      }
      turn.won = seat.step === CLOCK.length;
    } else {
      seat.score += points;
      turn.scored += points;
    }
    if (turn.bust) {
      // Se pasó: la mano entera no vale, ni siquiera si recién había entrado.
      seats[turn.player] = cloneSeat(start[turn.player]);
      turn.scored = 0;
    }
    turn.after = seats[turn.player].score;
    turn.closed = turn.bust || turn.won || turn.darts.length === 3;
    turn.thrown = turn.bust ? 3 : turn.darts.length;
  };

  const finish = () => {
    if (!turn.closed) return;
    hands[turn.player]++;
    if (turn.won) {
      const seat = seats[turn.player];
      if (!playingOn) seat.legs++;
      if (playingOn || seat.legs >= config.legs) {
        seat.place = seats.filter((s) => s.place !== null).length + 1;
        const left = seats.filter((s) => s.place === null);
        if (!playingOn || left.length <= 1) over = true;
        if (playingOn && left.length === 1) left[0].place = count;
      } else legDone = true;
    } else if (config.mode === "puntaje") {
      best[turn.player] = Math.max(best[turn.player], turn.scored);
      if (hands.every((n) => n >= config.rounds)) {
        over = true;
        // A igual puntaje, gana quien haya hecho la mejor mano.
        players.map((_, i) => i).sort((a, b) => seats[b].score - seats[a].score || best[b] - best[a]).forEach((p, i) => (seats[p].place = i + 1));
      }
    }
  };

  for (const [at, event] of data.events.entries()) {
    if (event.t === "dart") {
      if (over || turn.closed) continue;
      land(event.hit, at);
      finish();
    } else if (event.t === "seguir") {
      if (!over || playingOn || !canPlayOn(config, seats)) continue;
      over = false;
      playingOn = true;
      advance();
    } else if (event.t === "turno") {
      if (!players[event.player] || !free(event.player)) continue;
      if (turn.closed) advance(event.player);
      else if (event.player !== turn.player) {
        if (turn.darts.length) aside.set(turn.player, turn);
        turn = take(event.player);
      }
    } else if (!over) {
      if (!turn.closed) {
        // La mano terminó antes: los dardos que faltan se cuentan como tirados y afuera.
        turn.closed = true;
        turn.thrown = 3;
        finish();
      }
      if (!over) advance();
    }
  }

  function advance(to?: number): void {
    turns.push(turn);
    if (legDone) {
      legDone = false;
      leg++;
      starter = (starter + 1) % count;
      seats = seats.map((s) => freshSeat(config, s.legs));
      hands = players.map(() => 0);
      // Lo que alguien había empezado se queda en la pierna que terminó.
      turns.push(...aside.values());
      aside.clear();
    }
    turn = take(to ?? following());
  }

  const ranking = players.map((_, i) => i).sort((a, b) => {
    const [pa, pb] = [seats[a].place ?? Infinity, seats[b].place ?? Infinity];
    return (pa === pb ? 0 : pa - pb) || standing(config, seats[b]) - standing(config, seats[a]) || a - b;
  });
  const after = turn.closed ? hands : hands.map((n, i) => (i === turn.player ? n + 1 : n));
  return {
    seats, turn, turns, aside: [...aside.values()],
    due: legDone ? (starter + 1) % count : following(), following: legDone ? (starter + 1) % count : following(after), free: players.map((_, i) => free(i)),
    leg, over, canPlayOn: over && !playingOn && canPlayOn(config, seats), ranking,
  };
}

const canPlayOn = (config: Config, seats: Seat[]) => config.mode !== "puntaje" && config.legs === 1 && seats.length > 2;

/** Saca lo último que se hizo: el dardo, y con él el pase de turno que vino solo. */
export function undo(data: GameData): GameEvent[] {
  const events = [...data.events];
  const last = events.pop();
  if (last?.t === "next") {
    const { turn } = play({ ...data, events });
    // Si la mano se cerró sola, volver atrás es volver a tirar el último dardo.
    if (turn.closed && turn.darts.length) events.pop();
  }
  return events;
}

/** Cambia un dardo de la mano abierta. Los de después se vuelven a contar; si ya no entran, se van. */
export function replaceDart(data: GameData, index: number, hit: Hit | null): GameEvent[] {
  const { turn } = play(data);
  if (index < 0 || index >= turn.darts.length) return data.events;
  // Si la mano se cortó para que tirara otro, sus dardos no están uno al lado del otro.
  const later = new Set(turn.from.slice(index + 1));
  const events = data.events.slice(0, turn.from[index]);
  if (hit) events.push({ t: "dart", hit });
  for (let at = turn.from[index] + 1; at < data.events.length; at++) {
    if (later.has(at)) {
      const { over, turn: now } = play({ ...data, events });
      if (over || now.closed || now.player !== turn.player || now.leg !== turn.leg || now.round !== turn.round) continue;
    }
    events.push(data.events[at]);
  }
  return events;
}

/** Le pasa la mano a otro. Ir y volver sin tirar no deja rastro. */
export function turnTo(data: GameData, player: number): GameEvent[] {
  const events = data.events.at(-1)?.t === "turno" ? data.events.slice(0, -1) : [...data.events];
  const { turn } = play({ ...data, events });
  return turn.player === player && !turn.closed ? events : [...events, { t: "turno", player }];
}

/** A qué conviene apuntar ahora en los modos donde está fijado. */
export const clockTarget = (seat: Seat): number | null => CLOCK[seat.step] ?? null;

export const modeName = ({ mode, start }: Config): string => (mode === "x01" ? `${start}` : mode === "cricket" ? "Cricket" : mode === "reloj" ? "Vuelta al reloj" : "Puntaje alto");

/** «Salida libre · Cierre con doble · Gana quien llega a 2 piernas». */
export function describe(config: Config): string {
  const parts: string[] = [];
  if (config.mode === "x01") {
    parts.push(config.in === "doble" ? "Se entra con doble" : "Se entra con cualquiera");
    parts.push({ simple: "se cierra con cualquiera", doble: "se cierra con doble", maestro: "se cierra con doble o triple" }[config.out]);
  }
  if (config.mode === "puntaje") parts.push(`${config.rounds} manos`);
  else if (config.legs > 1) parts.push(`a ${config.legs} piernas ganadas`);
  return parts.join(", ");
}

export { ORDER };
