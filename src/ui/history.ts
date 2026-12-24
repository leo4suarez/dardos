// Las partidas guardadas y quién viene ganando.

import { describe, modeName, play } from "../app/game.ts";
import type { GameRecord } from "../app/storage.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { button, flight, h, listed } from "./dom.ts";
import { log, numbers, table } from "./table.ts";

export interface HistoryActions {
  remove: (id: string) => Promise<void>;
  /** Prende en la diana los dardos de alguien. */
  look: (record: GameRecord | null, player: number) => void;
}

const day = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long" });
const hour = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" });

function when(iso: string): string {
  const date = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  return `${days === 0 ? "Hoy" : days === 1 ? "Ayer" : day.format(date).replace(/^./, (c) => c.toUpperCase())}, ${hour.format(date)}`;
}

/** Quién ganó más. Los nombres se juntan sin mirar mayúsculas. */
function ladder(records: readonly GameRecord[]): { name: string; won: number; played: number }[] {
  const all = new Map<string, { name: string; won: number; played: number }>();
  for (const r of records) {
    if (!r.podium.length || r.players.length < 2) continue;
    for (const { name } of r.players) {
      const key = name.toLocaleLowerCase("es");
      const row = all.get(key) ?? { name, won: 0, played: 0 };
      row.played++;
      if (r.podium[0].toLocaleLowerCase("es") === key) row.won++;
      all.set(key, row);
    }
  }
  return [...all.values()].sort((a, b) => b.won - a.won || a.played - b.played);
}

export function history(records: readonly GameRecord[], actions: HistoryActions): { body: HTMLElement } {
  const top = ladder(records);
  const item = (record: GameRecord): HTMLElement => {
    const names = record.players.map((p) => p.name);
    const winner = record.podium[0];
    const inside = h("div", { class: "saved-inside" });
    let looking: number | null = null;
    const fill = () => {
      const state = play(record);
      inside.replaceChildren(
        ...[h("p", { class: "note" }, `${describe(record.config) ? `${describe(record.config).replace(/^./, (c) => c.toUpperCase())}. ` : ""}Tocá un nombre para ver sus dardos en la diana.`),
        table(record, state, { looking, look: (i) => {
          looking = looking === i ? null : i;
          actions.look(looking === null ? null : record, i);
          fill();
        } }),
        numbers(record), log(record, state), eraser].filter((n): n is HTMLElement => n !== null),
      );
    };
    const eraser = h("div", { class: "eraser" });
    const ask = () => eraser.replaceChildren(button("Borrar esta partida", "quiet danger", () => {
      const sure = button("Sí, borrar", "quiet danger", () => void actions.remove(record.id).then(() => el.remove()));
      eraser.replaceChildren("¿Borrarla? No se puede recuperar.", sure, button("Dejarla", "quiet", ask));
      sure.focus();
    }));
    ask();
    const el = h("details", { class: "saved" },
      h("summary", {},
        h("span", { class: "saved-mode" }, modeName(record.config)),
        h("span", { class: "saved-who" }, h("strong", {}, winner ? (names.length > 1 ? `Ganó ${winner}` : `${winner} practicó`) : "Sin terminar"), h("span", {}, names.length > 1 ? listed(winner ? record.podium.slice(1).map((n, i) => `${i + 2}° ${n}`) : names) : "")),
        h("time", { datetime: record.endedAt }, when(record.endedAt)),
      ),
      inside,
    );
    el.addEventListener("toggle", () => {
      if (el.open && !inside.childElementCount) fill();
      if (!el.open && looking !== null) {
        looking = null;
        actions.look(null, 0);
        inside.replaceChildren();
      }
    });
    return el;
  };
  const color = (name: string) => FLIGHTS[(records.flatMap((r) => r.players).find((p) => p.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"))?.color ?? 0) % FLIGHTS.length].css;
  return {
    body: h("div", { class: "view saved-view" },
      h("h1", {}, "Partidas guardadas"),
      !records.length && h("p", { class: "about" }, "Todavía no hay ninguna. Cuando alguien gane, la partida queda acá con el podio, la tabla y dónde cayó cada dardo."),
      top.length > 0 && h("section", {}, h("h2", {}, "Quién viene ganando"), h("ol", { class: "places" }, ...top.slice(0, 8).map((row, k) => h("li", {}, h("b", {}, `${k + 1}°`), flight(color(row.name)), h("span", { class: "who-name" }, row.name), h("i", {}, `ganó ${row.won} de ${row.played}`))))),
      records.length > 0 && h("section", {}, h("h2", {}, "Una por una"), ...records.map(item)),
    ),
  };
}
