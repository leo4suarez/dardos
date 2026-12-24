// Lo que se usa mientras se tira: de quién es el turno, cuánto le queda, los tres dardos y pasar.

import { label, value } from "../app/board.ts";
import { checkout } from "../app/checkout.ts";
import { clockTarget, type GameData, type State } from "../app/game.ts";
import { nickname } from "../app/sayings.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { button, flight, h, icon } from "./dom.ts";

export interface PlayActions {
  next: () => void;
  undo: () => void;
  out: () => void;
  /** Elegir un dardo de la mano para corregirlo. */
  edit: (index: number | null) => void;
  drop: (index: number) => void;
  camera: () => void;
}

export class PlayView {
  readonly el: HTMLElement;
  #who = h("h2", { class: "turn-name" });
  #where = h("p", { class: "turn-where" });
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
      h("header", {}, this.#who, this.#where),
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
    this.#who.replaceChildren(flight(FLIGHTS[player.color % FLIGHTS.length].css), player.name);
    this.#where.textContent = `${config.legs > 1 ? `Pierna ${state.leg}, mano ${turn.round}` : config.mode === "puntaje" ? `Mano ${turn.round} de ${config.rounds}` : `Mano ${turn.round}`}`;
    const target = clockTarget(seat);
    this.#score.textContent = config.mode === "reloj" ? (target === 25 ? "Centro" : `${target ?? "Listo"}`) : `${seat.score}`;
    this.#score.classList.toggle("word", !/^\d+$/.test(this.#score.textContent));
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

    const following = players[(() => {
      let i = turn.player;
      do i = (i + 1) % players.length;
      while (seats[i].place !== null && i !== turn.player);
      return i;
    })()];
    this.#next.textContent = players.length === 1 ? "Otra mano" : turn.closed ? `Sigue ${following.name}` : `Pasar a ${following.name}`;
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

  #advice(data: GameData, state: State, sum: number): string {
    const { turn, seats } = state;
    const seat = seats[turn.player];
    const so = turn.darts.length ? `Lleva ${sum}` : "";
    if (data.config.mode === "x01") {
      if (!seat.open) return "Necesita un doble para entrar";
      const path = checkout(seat.score, 3 - turn.darts.length, data.config.out);
      if (path) return `Cierra con ${path.map(label).join(", ")}`;
      if (!turn.darts.length && seat.score <= 170) return "Con esta mano no llega: a dejar un doble";
      return so;
    }
    if (data.config.mode === "reloj") return turn.darts.length ? `Acertó ${turn.scored}` : "";
    return so;
  }
}
