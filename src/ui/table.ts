// La tabla: cómo viene la partida. Cada modo se anota a su manera, como en la pizarra de un bar.

import { label } from "../app/board.ts";
import { CLOCK, CRICKET, type GameData, type State, type Turn } from "../app/game.ts";
import { allTurns, decimal, statsOf, type PlayerStats } from "../app/stats.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { flight, h, svg } from "./dom.ts";

/** Una raya, una cruz y la cruz en un círculo: las marcas del cricket. */
const MARKS = [
  "",
  '<path d="M7 20 17.500 4.500"/>',
  '<path d="M7 20 17.500 4.500M6.500 5 18 19.500"/>',
  '<path d="M7.500 18.500 17 5.500M7 6 17.500 18"/><path d="M12.400 1.800C5.500 1.600 1.900 6.400 2 12.200c.1 6 4.500 10 10.200 9.900 6-.1 10-4.600 9.800-10.300C21.800 6 18 2.300 11.400 2"/>',
];
const mark = (n: number) => h("span", { class: "mark", role: "img", "aria-label": n === 3 ? "cerrado" : `${n} de 3` }, svg("0 0 24 24", "strokes", MARKS[n]));

/** Con muchos jugadores la tabla se corre de costado, sin ensanchar el panel. */
const wide = (el: HTMLTableElement) => h("div", { class: "wide" }, el);

export interface TableActions {
  /** Muestra en la diana dónde cayeron los dardos de alguien. */
  look: (player: number) => void;
  looking: number | null;
}

export function table(data: GameData, state: State, actions?: TableActions): HTMLElement {
  const stats = statsOf(data, state);
  const { players, config } = data;
  const turnOf = (i: number) => !state.over && state.turn.player === i;
  const who = (i: number) => {
    const inside = [flight(FLIGHTS[players[i].color % FLIGHTS.length].css), h("span", { class: "who-name" }, players[i].name)];
    return actions
      ? h("button", { type: "button", class: "who", "aria-pressed": actions.looking === i ? "true" : "false", title: "Ver dónde cayeron sus dardos", on: { click: () => actions.look(i) } }, ...inside)
      : h("span", { class: "who" }, ...inside);
  };
  const legs = config.legs > 1;
  const last = (i: number): Turn | undefined => allTurns(state).findLast((t) => t.player === i && (t.closed || t.darts.length));
  const row = (i: number, cells: (Node | string | number)[], className = "") =>
    h("tr", { class: `${turnOf(i) ? "now" : ""} ${state.seats[i].place ? "done" : ""} ${className}`, "aria-current": turnOf(i) ? "true" : false }, h("th", { scope: "row" }, who(i)), ...cells.map((c) => h("td", {}, c)));

  if (config.mode === "cricket") {
    const closed = (n: number) => state.seats.every((s) => s.marks[n] === 3);
    return wide(h("table", { class: `board cricket ${players.length > 4 ? "crowded" : ""}` },
      h("thead", {}, h("tr", {}, h("td", {}), ...players.map((_, i) => h("th", { scope: "col", class: turnOf(i) ? "now" : "" }, who(i))))),
      h("tbody", {}, ...CRICKET.map((n, k) => h("tr", { class: closed(k) ? "shut" : "" }, h("th", { scope: "row" }, n === 25 ? "Centro" : n), ...state.seats.map((s, i) => h("td", { class: turnOf(i) ? "now" : "" }, mark(s.marks[k])))))),
      h("tfoot", {},
        h("tr", {}, h("th", { scope: "row" }, "Puntos"), ...state.seats.map((s, i) => h("td", { class: turnOf(i) ? "now" : "" }, h("span", { class: "big" }, s.score)))),
        legs && h("tr", {}, h("th", { scope: "row" }, "Piernas"), ...state.seats.map((s) => h("td", {}, s.legs))),
      ),
    ));
  }

  const head = (names: string[]) => h("thead", {}, h("tr", {}, h("th", { scope: "col" }, h("span", { class: "oculto" }, "Jugador")), ...names.map((n) => h("th", { scope: "col" }, n))));
  if (config.mode === "reloj") return h("table", { class: "board" }, head(["Va por", ...(legs ? ["Piernas"] : []), "Dardos"]), h("tbody", {}, ...players.map((_, i) => {
    const seat = state.seats[i];
    const target = CLOCK[seat.step];
    const bar = h("span", { class: "way", role: "img", "aria-label": `${seat.step} de ${CLOCK.length}` });
    bar.style.setProperty("--k", `${seat.step / CLOCK.length}`);
    return row(i, [h("span", { class: "clock" }, h("span", { class: "big" }, target === undefined ? "Listo" : target === 25 ? "Centro" : target), bar), ...(legs ? [seat.legs] : []), stats[i].darts]);
  })));

  if (config.mode === "puntaje") return h("table", { class: "board" }, head(["Total", "Última", "Mejor"]), h("tbody", {}, ...players.map((_, i) => row(i, [h("span", { class: "big" }, state.seats[i].score), last(i)?.scored ?? "", stats[i].bestTurn || ""]))));

  return h("table", { class: "board" }, head(["Quedan", ...(legs ? ["Piernas"] : []), "Última", "Promedio"]), h("tbody", {}, ...players.map((_, i) => {
    const turn = last(i);
    const seat = state.seats[i];
    return row(i, [h("span", { class: "big" }, seat.score === 0 ? (seat.place ? `${seat.place}°` : "0") : seat.score), ...(legs ? [seat.legs] : []), turn ? (turn.bust ? h("span", { class: "bust" }, "Se pasó") : turn.scored) : "", stats[i].darts ? decimal(stats[i].average) : ""]);
  })));
}

/** Mano por mano, de la última a la primera. */
export function log(data: GameData, state: State): HTMLElement | null {
  const turns = allTurns(state).filter((t) => t.closed && t.leg === state.leg);
  if (!turns.length) return null;
  const { players, config } = data;
  const rounds = Math.max(...turns.map((t) => t.round));
  const cell = (t: Turn | undefined) => h("td", {}, t && h("span", { class: `shot ${t.bust ? "bust" : ""}`, title: t.darts.map(label).join(", ") }, h("b", {}, t.bust ? "0" : t.scored), config.mode === "x01" && h("i", {}, t.after)));
  return wide(h("table", { class: "log" },
    h("caption", {}, config.mode === "x01" ? "Mano por mano: lo que hizo y lo que le quedó" : "Mano por mano"),
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, h("span", { class: "oculto" }, "Mano")), ...players.map((p) => h("th", { scope: "col" }, p.name)))),
    h("tbody", {}, ...Array.from({ length: rounds }, (_, k) => rounds - k).map((round) => h("tr", {}, h("th", { scope: "row" }, round), ...players.map((_, i) => cell(turns.find((t) => t.player === i && t.round === round)))))),
  ));
}

/** Los números finos de cada uno. */
export function numbers(data: GameData, stats: readonly PlayerStats[] = statsOf(data)): HTMLElement {
  const { players, config } = data;
  const lines: [string, (s: PlayerStats) => string | number, boolean?][] = [
    [config.mode === "cricket" ? "Marcas por mano" : "Promedio por mano", (s) => (s.darts ? decimal(config.mode === "cricket" ? s.marks : s.average) : "")],
    ["Mejor mano", (s) => s.bestTurn || ""],
    ["Manos de 180", (s) => s.max, true],
    ["De 140 o más", (s) => s.ton40, true],
    ["De 100 o más", (s) => s.ton, true],
    ["Triples", (s) => s.trebles],
    ["Dobles", (s) => s.doubles],
    ["Centros", (s) => s.bulls],
    ["Cierre más alto", (s) => s.checkout || "", true],
    ["Dardos tirados", (s) => s.darts],
  ];
  // Un renglón que está vacío para todos no dice nada.
  const useful = lines.filter(([, get, rare]) => !rare || stats.some((s) => get(s)));
  return wide(h("table", { class: "log numbers" },
    h("caption", {}, "En números"),
    h("thead", {}, h("tr", {}, h("th", { scope: "col" }, h("span", { class: "oculto" }, "Dato")), ...players.map((p) => h("th", { scope: "col" }, p.name)))),
    h("tbody", {}, ...useful.map(([name, get]) => h("tr", {}, h("th", { scope: "row" }, name), ...stats.map((s) => h("td", {}, get(s)))))),
  ));
}
