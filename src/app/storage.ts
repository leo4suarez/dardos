// Lo que queda guardado en este navegador. El historial entra por `HistoryStore`, toda asincrónica: para
// pasarlo a una base alcanza con otra clase con esta forma.

import type { Config, GameData, Player } from "./game.ts";

/** Una partida guardada. Trae todos los tiros: el tanteo y las estadísticas salen de volver a contarla. */
export interface GameRecord extends GameData {
  endedAt: string;
  /** Nombres del primero al último. Vacío si se dejó sin terminar. */
  podium: string[];
}

export interface HistoryStore {
  list(): Promise<GameRecord[]>;
  save(record: GameRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

const KEYS = { history: "dardos:historial:v1", current: "dardos:partida:v1", table: "dardos:mesa:v1" };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Dice si se pudo guardar: con el navegador lleno o en privado, no. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn("No se pudo guardar en este navegador", error);
    return false;
  }
}

export class LocalHistoryStore implements HistoryStore {
  async list(): Promise<GameRecord[]> {
    return read<GameRecord[]>(KEYS.history, []).sort((a, b) => b.endedAt.localeCompare(a.endedAt));
  }
  async save(record: GameRecord): Promise<void> {
    const rest = read<GameRecord[]>(KEYS.history, []).filter((r) => r.id !== record.id);
    if (!write(KEYS.history, [record, ...rest])) throw new Error("El navegador no dejó guardar la partida.");
  }
  async remove(id: string): Promise<void> {
    write(KEYS.history, read<GameRecord[]>(KEYS.history, []).filter((r) => r.id !== id));
  }
}

/** La partida en curso se guarda en cada dardo: cerrar la pestaña no pierde nada. */
export const currentGame = {
  load: () => read<GameData | null>(KEYS.current, null),
  save: (data: GameData) => write(KEYS.current, data),
  clear: () => localStorage.removeItem(KEYS.current),
};

/** Los últimos jugadores y el último modo, para no cargarlos de nuevo. */
export interface TableSetup {
  players: Player[];
  config: Config;
}
export const lastTable = {
  load: () => read<TableSetup | null>(KEYS.table, null),
  save: (setup: TableSetup) => write(KEYS.table, setup),
};
