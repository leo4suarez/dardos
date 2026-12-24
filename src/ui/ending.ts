// El final: quién ganó, cómo quedaron y qué se hace ahora.

import { label } from "../app/board.ts";
import { modeName, type GameData, type State } from "../app/game.ts";
import { allTurns, statsOf } from "../app/stats.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { button, flight, h } from "./dom.ts";
import { numbers } from "./table.ts";

export interface EndingActions {
  again: () => void;
  fresh: () => void;
  playOn: () => void;
  undo: () => void;
  history: () => void;
}

export function ending(data: GameData, state: State, saved: boolean, actions: EndingActions): { body: HTMLElement; foot: HTMLElement } {
  const { players, config } = data;
  const winner = state.ranking[0];
  const stats = statsOf(data, state);
  const last = allTurns(state).findLast((t) => t.won && t.player === winner);
  const alone = players.length === 1;
  const how = (() => {
    if (config.mode === "puntaje") return `Sumó ${state.seats[winner].score} en ${config.rounds} manos.`;
    if (config.legs > 1) return `Ganó ${state.seats[winner].legs} ${state.seats[winner].legs === 1 ? "pierna" : "piernas"}.`;
    const closing = last?.darts.at(-1);
    return `Cerró en ${stats[winner].darts} dardos${closing && config.mode === "x01" ? `, el último en ${label(closing).toLowerCase() === "centro" ? "el centro" : label(closing)}` : ""}.`;
  })();
  const left = (i: number): string => {
    const seat = state.seats[i];
    if (config.legs > 1) return `${seat.legs} ${seat.legs === 1 ? "pierna" : "piernas"}`;
    if (config.mode === "x01") return seat.score ? `le quedaron ${seat.score}` : "cerró";
    if (config.mode === "reloj") return seat.step === 21 ? "terminó" : seat.step ? `llegó al ${seat.step}` : "no arrancó";
    return `${seat.score} puntos`;
  };
  return {
    body: h("div", { class: "view ending" },
      h("p", { class: "over-line" }, modeName(config)),
      h("h1", {}, alone ? "¡Cerraste!" : `¡Ganó ${players[winner].name}!`),
      h("p", { class: "about" }, how),
      !alone && h("ol", { class: "places" }, ...state.ranking.map((i, k) => h("li", {}, h("b", {}, `${k + 1}°`), flight(FLIGHTS[players[i].color % FLIGHTS.length].css), h("span", { class: "who-name" }, players[i].name), h("i", {}, left(i))))),
      numbers(data, stats),
      h("p", { class: "note" }, saved ? "La partida quedó guardada." : "El navegador no dejó guardar esta partida."),
    ),
    foot: h("div", { class: "foot" },
      button("Revancha", "primary", actions.again),
      state.canPlayOn && button("Seguir por los otros puestos", "secondary", actions.playOn),
      h("div", { class: "links" }, button("Nueva partida", "quiet", actions.fresh), button("Partidas guardadas", "quiet", actions.history), button("Deshacer el último dardo", "quiet", actions.undo)),
    ),
  };
}
