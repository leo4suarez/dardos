// Lo que se usa mientras se tira: de quién es el turno, cuánto le queda, los tres dardos y pasar.

import { label, value } from "../app/board.ts";
import { checkout } from "../app/checkout.ts";
import { clockTarget, type GameData, type State } from "../app/game.ts";
import { nickname } from "../app/sayings.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { button, flight, h, icon } from "./dom.ts";

/** Los jugadores, en el orden de la mesa: se toca a quien tiró. Con uno solo no hay a quién elegir. */
export function queue(data: GameData, state: State, pick: (player: number) => void): HTMLElement[] {
  if (data.players.length < 2) return [];
  return data.players.map(({ name, color }, i) => {
    const now = state.turn.player === i;
    const held = now ? 0 : (state.aside.find((t) => t.player === i)?.darts.length ?? 0);
    return h("button", {
      type: "button", class: "queue-one", "aria-pressed": now ? "true" : "false", disabled: !now && !state.free[i],
      title: now ? "Se le está anotando" : `Anotarle a ${name} (← →)`,
      "aria-label": `${name}${held ? `, con ${held === 1 ? "un dardo" : `${held} dardos`} de una mano sin terminar` : ""}`,
      on: { click: () => !now && pick(i) },
    }, flight(FLIGHTS[color % FLIGHTS.length].css), h("span", {}, name), held > 0 && h("i", {}, ...Array.from({ length: held }, () => h("b"))));
  });
}

export interface PlayActions {
  next: () => void;
  /** Pasarle la mano a otro, le toque o no. */
  turnTo: (player: number) => void;
  undo: () => void;
  out: () => void;
  /** Elegir un dardo de la mano para corregirlo. */
  edit: (index: number | null) => void;
  drop: (index: number) => void;
  camera: () => void;
}

/** Corre la fila hasta quien está tirando. */
export function centre(row: HTMLElement): void {
  const one = row.querySelector<HTMLElement>("[aria-pressed=true]");
  if (one) row.scrollLeft = one.offsetLeft - (row.clientWidth - one.offsetWidth) / 2;
}

/** Se eligió a alguien que no le tocaba y todavía no tiró: pasar es volver, sin gastarle la mano. */
export const early = ({ turn, due }: State): boolean => !turn.closed && !turn.darts.length && turn.player !== due;

export class PlayView {
  readonly el: HTMLElement;
  #who = h("h2", { class: "turn-name" });
  #where = h("p", { class: "turn-where" });
  #queue = h("div", { class: "queue", role: "group", "aria-label": "A quién se le anota" });
  #score = h("p", { class: "turn-score" });
  #unit = h("span", { class: "turn-unit" });
  #hint = h("p", { class: "turn-hint", role: "status" });
  #hand = h("ol", { class: "hand" });
  #next = h("button", { type: "button", class: "primary next" });
  #out: HTMLButtonElement;
  #undo: HTMLButtonElement;
  #player = -1;
  #actions: PlayActions;

  constructor(actions: PlayActions) {
    this.#actions = actions;
    this.#next.addEventListener("click", () => actions.next());
    this.#out = button("Fuera", "secondary", actions.out, { title: "No cayó en ningún número (F)" });
    this.#undo = h("button", { type: "button", class: "secondary with-icon", title: "Deshacer (Z)", on: { click: actions.undo } }, icon("undo"), "Deshacer");
    this.el = h("section", { class: "turn", "aria-label": "Turno" },
      h("header", {}, this.#who, this.#where, this.#queue),
      h("div", { class: "turn-main" }, h("div", { class: "turn-left" }, this.#score, this.#unit), this.#hand),
      this.#hint,
      h("div", { class: "turn-actions" }, this.#next, this.#out, this.#undo, h("button", { type: "button", class: "secondary with-icon", title: "Anotar con la cámara (C)", on: { click: actions.camera } }, icon("camera"), "Cámara")),
    );
  }

  /** `waiting`: segundos hasta que pase solo, o null si espera a que lo toquen. */
  draw(data: GameData, state: State, editing: number | null, waiting: number | null): void {
    const { turn, seats } = state;
    const { config, players } = data;
    const seat = seats[turn.player];
    const player = players[turn.player];
    const swap = this.#player !== turn.player;
    this.#player = turn.player;
    const held = [...this.#queue.children].indexOf(document.activeElement!);
    this.#queue.replaceChildren(...queue(data, state, this.#actions.turnTo));
    this.#queue.hidden = players.length < 2;
    if (held >= 0) (this.#queue.children[held] as HTMLElement | undefined)?.focus({ preventScroll: true });
    this.#who.replaceChildren(flight(FLIGHTS[player.color % FLIGHTS.length].css), player.name);
    this.#where.replaceChildren(config.legs > 1 ? `Pierna ${state.leg}, mano ${turn.round}` : `Mano ${turn.round}`, config.mode === "puntaje" ? h("span", { class: "of" }, ` de ${config.rounds}`) : "");
    const target = clockTarget(seat);
    this.#score.textContent = config.mode === "reloj" ? (target === 25 ? "Centro" : `${target ?? "Listo"}`) : `${seat.score}`;
    this.#score.classList.toggle("word", !/^\d+$/.test(this.#score.textContent));
    this.#score.style.setProperty("--letras", `${this.#score.textContent.length}`);
    this.#unit.textContent = { x01: "le quedan", cricket: "puntos", reloj: "va por", puntaje: "lleva" }[config.mode];

    const sum = turn.darts.reduce((n, d) => n + value(d), 0);
    this.#hand.replaceChildren(...[0, 1, 2].map((i) => {
      const dart = turn.darts[i];
      if (!dart) return h("li", { class: `slot empty ${i === turn.darts.length && !turn.closed ? "next-slot" : ""}` }, h("span", { class: "oculto" }, `Dardo ${i + 1}, sin tirar`));
      return h("li", { class: "slot" }, h("button", {
        type: "button", "aria-pressed": editing === i ? "true" : "false", "aria-label": `Dardo ${i + 1}: ${label(dart)}, vale ${value(dart)}. Corregir`, title: "Corregir este dardo",
        on: { click: () => this.#actions.edit(editing === i ? null : i) },
      }, h("b", {}, label(dart)), h("i", {}, value(dart))));
    }));

    const nick = turn.closed ? nickname(turn) : null;
    this.#hint.className = `turn-hint ${turn.bust ? "bad" : nick ? "good" : ""}`;
    if (editing !== null) this.#hint.replaceChildren("Tocá en la diana dónde va, o ", button("sacalo", "quiet inline", () => this.#actions.drop(editing)), ".");
    else this.#hint.textContent = turn.bust ? "Se pasó: la mano no vale" : nick ?? (turn.closed ? `Hizo ${config.mode === "reloj" ? `${turn.scored} de 3` : turn.scored}` : this.#advice(data, state, sum));

    const then = players[state.following]?.name;
    this.#next.textContent = players.length === 1 ? "Otra mano" : early(state) ? `Volver a ${players[state.due].name}` : !then ? "Terminar la partida" : turn.closed ? `Sigue ${then}` : state.following === turn.player ? "Otra mano" : `Pasar a ${then}`;
    this.#next.classList.toggle("quiet-next", !turn.closed);
    this.#next.classList.remove("filling");
    if (waiting !== null) {
      this.#next.style.setProperty("--wait", `${waiting}s`);
      void this.#next.offsetWidth;
      this.#next.classList.add("filling");
    }
    this.#out.disabled = turn.closed && editing === null;
    this.#undo.disabled = !data.events.length;
    if (swap && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      for (const el of [this.#who, this.#score]) el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  }

  /** Después de volver a la página: que se vea a quién se le anota aunque no entren todos. */
  settle(): void {
    centre(this.#queue);
  }

  #advice(data: GameData, state: State, sum: number): string {
    const { turn, seats } = state;
    const seat = seats[turn.player];
    const so = turn.darts.length ? `Lleva ${sum}` : early(state) ? `Le tocaba a ${data.players[state.due].name}` : "";
    if (data.config.mode === "x01") {
      if (!seat.open) return "Necesita un doble para entrar";
      const path = checkout(seat.score, 3 - turn.darts.length, data.config.out);
      if (path) return `Cierra con ${path.map(label).join(", ")}`;
      if (!turn.darts.length && seat.score <= 170) return "Con esta mano no llega: a dejar un doble";
      return so;
    }
    if (data.config.mode === "reloj") return turn.darts.length ? `Acertó ${turn.scored}` : so;
    return so;
  }
}
