// La recepción: quiénes juegan, a qué, y arrancar.

import { DEFAULT_CONFIG, MAX_PLAYERS, describe, modeName, type Config, type GameData, type Player } from "../app/game.ts";
import { lastTable } from "../app/storage.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { button, choice, flight, h, icon, listed } from "./dom.ts";

const MODES = [
  { value: "501", label: "501" },
  { value: "301", label: "301" },
  { value: "701", label: "701" },
  { value: "cricket", label: "Cricket" },
  { value: "reloj", label: "Al reloj" },
  { value: "puntaje", label: "Puntaje" },
] as const;
type ModePick = (typeof MODES)[number]["value"];

const ABOUT: Record<string, string> = {
  x01: "Se baja de {n} a cero justo.",
  cricket: "Se cierran del 15 al 20 y el centro, con tres marcas cada uno.",
  reloj: "Del 1 al 20 en orden, y se termina en el centro.",
  puntaje: "Gana quien suma más en las manos que se jueguen.",
};

export interface ReceptionActions {
  start: (players: Player[], config: Config) => void;
  resume: () => void;
  rules: () => void;
  history: () => void;
  /** Alguien eligió o cambió su pluma: se tira una de muestra. */
  sample: (color: number) => void;
}

const id = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

export function reception(actions: ReceptionActions, pending: GameData | null, known: readonly string[]): { body: HTMLElement; foot: HTMLElement; focus: () => void } {
  const last = lastTable.load();
  let players: Player[] = (last?.players ?? []).slice(0, MAX_PLAYERS);
  let config: Config = { ...DEFAULT_CONFIG, ...last?.config };

  // ---------------------------------------------------------------- jugadores

  const list = h("ol", { class: "players" });
  const chips = h("div", { class: "chips" });
  const input = h("input", { type: "text", maxlength: 18, placeholder: "Nombre", "aria-label": "Nombre del jugador", autocomplete: "off", autocapitalize: "words", enterkeyhint: "done" });
  const add = h("button", { type: "submit", class: "secondary" }, "Sumar");
  const form = h("form", { class: "adder", on: { submit: (e) => { e.preventDefault(); join(input.value); } } }, input, add);
  const say = h("p", { class: "note", role: "status" });

  const freeColor = () => FLIGHTS.findIndex((_, i) => !players.some((p) => p.color === i));
  const taken = (name: string, except?: string) => players.some((p) => p.id !== except && p.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));

  function join(raw: string): void {
    const name = raw.trim().replace(/\s+/g, " ");
    if (!name) return;
    if (taken(name)) return void (say.textContent = `${name} ya está anotado.`);
    const player: Player = { id: id(), name, color: Math.max(0, freeColor()) };
    players = [...players, player];
    input.value = "";
    say.textContent = "";
    actions.sample(player.color);
    draw();
    if (matchMedia("(hover: hover)").matches && players.length < MAX_PLAYERS) input.focus();
  }

  function draw(): void {
    list.replaceChildren(...players.map((p, i) => {
      const name = h("input", { type: "text", value: p.name, maxlength: 18, "aria-label": `Nombre del jugador ${i + 1}`, class: "name", autocomplete: "off" });
      name.addEventListener("change", () => {
        const next = name.value.trim().replace(/\s+/g, " ");
        if (!next || taken(next, p.id)) name.value = p.name;
        else players = players.map((q) => (q.id === p.id ? { ...q, name: next } : q));
        update();
      });
      name.addEventListener("keydown", (e) => e.key === "Enter" && name.blur());
      return h("li", { class: "player" },
        h("button", {
          type: "button", class: "swatch", title: "Cambiar la pluma", "aria-label": `Pluma ${FLIGHTS[p.color].name.toLowerCase()} de ${p.name}. Cambiar`,
          on: { click: () => {
            const free = FLIGHTS.map((_, k) => (p.color + 1 + k) % FLIGHTS.length).find((k) => !players.some((q) => q.color === k));
            if (free === undefined) return;
            players = players.map((q) => (q.id === p.id ? { ...q, color: free } : q));
            actions.sample(free);
            draw();
            (list.children[i]?.querySelector(".swatch") as HTMLElement | null)?.focus();
          } },
        }, flight(FLIGHTS[p.color].css)),
        name,
        i > 0 && h("button", { type: "button", class: "icon-button", "aria-label": `Subir a ${p.name}`, title: "Tira antes", on: { click: () => {
          players = players.with(i, players[i - 1]).with(i - 1, p);
          draw();
        } } }, icon("up")),
        h("button", { type: "button", class: "icon-button", "aria-label": `Sacar a ${p.name}`, title: "Sacar", on: { click: () => {
          players = players.filter((q) => q.id !== p.id);
          draw();
        } } }, icon("close")),
      );
    }));
    const rest = known.filter((name) => !taken(name)).slice(0, 6);
    chips.replaceChildren(...rest.map((name) => button(name, "chip", () => join(name), { "aria-label": `Sumar a ${name}` })));
    chips.hidden = !rest.length || players.length >= MAX_PLAYERS;
    form.hidden = players.length >= MAX_PLAYERS;
    list.hidden = !players.length;
    shuffle.hidden = players.length < 2;
    update();
  }

  const shuffle = h("button", { type: "button", class: "quiet with-icon", on: { click: () => {
    const before = players.map((p) => p.id).join();
    for (let tries = 0; tries < 8 && players.map((p) => p.id).join() === before; tries++)
      players = players.map((p) => [Math.random(), p] as const).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
    draw();
    say.textContent = `Empieza ${players[0].name}.`;
  } } }, icon("shuffle"), "Sortear quién empieza");

  // ---------------------------------------------------------------- a qué se juega

  const about = h("p", { class: "about" });
  const picked = (): ModePick => (config.mode === "x01" ? (`${config.start}` as ModePick) : config.mode);
  const modes = choice<ModePick>({
    name: "modo", legend: "¿A qué juegan?", options: MODES, value: picked(), className: "modes",
    onPick: (value) => {
      const start = Number(value);
      config = start ? { ...config, mode: "x01", start } : { ...config, mode: value as Config["mode"] };
      options();
      update();
    },
  });
  const more = h("div", { class: "more" });
  const details = h("details", { class: "tune" }, h("summary", {}, "Cambiar las reglas"), more);
  const set = (patch: Partial<Config>) => {
    config = { ...config, ...patch };
    update();
  };
  function options(): void {
    const legs = choice({ name: "piernas", legend: "Piernas para ganar", className: "row", value: `${config.legs}`, options: ["1", "2", "3", "5"].map((v) => ({ value: v, label: v })), onPick: (v) => set({ legs: Number(v) }) });
    if (config.mode === "x01") more.replaceChildren(
      choice({ name: "cierre", legend: "Se cierra con", className: "row", value: config.out, options: [{ value: "doble", label: "Doble" }, { value: "maestro", label: "Doble o triple" }, { value: "simple", label: "Cualquiera" }], onPick: (out) => set({ out }) }).el,
      choice({ name: "entrada", legend: "Se entra con", className: "row", value: config.in, options: [{ value: "simple", label: "Cualquiera" }, { value: "doble", label: "Doble" }], onPick: (v) => set({ in: v }) }).el,
      legs.el,
    );
    else if (config.mode === "puntaje") more.replaceChildren(choice({ name: "manos", legend: "Manos por jugador", className: "row", value: `${config.rounds}`, options: ["5", "7", "10", "15"].map((v) => ({ value: v, label: v })), onPick: (v) => set({ rounds: Number(v) }) }).el);
    else more.replaceChildren(legs.el);
  }

  // ---------------------------------------------------------------- arrancar

  const go = button("Empezar", "primary", () => {
    const typed = input.value.trim();
    // Quien escribió un nombre y no tocó «Sumar» también juega.
    if (typed) join(typed);
    if (!players.length || input.value) return input.focus();
    actions.start(players, config);
  });

  function update(): void {
    const rule = describe(config);
    about.textContent = `${ABOUT[config.mode].replace("{n}", `${config.start}`)}${rule ? ` ${rule[0].toUpperCase()}${rule.slice(1)}.` : ""}`;
    go.textContent = players.length === 1 ? "Practicar solo" : "Empezar la partida";
    go.disabled = !players.length;
    lastTable.save({ players, config });
  }
  input.addEventListener("input", () => {
    say.textContent = "";
    if (input.value.trim()) go.disabled = false;
    else update();
  });

  options();
  draw();
  const body = h("div", { class: "view reception" },
    pending && h("button", { type: "button", class: "resume", on: { click: actions.resume } }, h("strong", {}, "Seguir la partida que quedó"), h("span", {}, `${modeName(pending.config)}: ${listed(pending.players.map((p) => p.name))}`)),
    h("h1", {}, "¿Quiénes juegan?"),
    list,
    form,
    chips,
    say,
    shuffle,
    modes.el,
    about,
    details,
  );
  const foot = h("div", { class: "foot" }, go, h("div", { class: "links" }, button("Reglas", "quiet", actions.rules), button("Partidas guardadas", "quiet", actions.history)));
  return { body, foot, focus: () => { if (matchMedia("(hover: hover)").matches && !players.length) input.focus(); } };
}
