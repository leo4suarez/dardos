// Las reglas. Cada zona que se nombra se puede prender en la diana de verdad.

import { choice, h } from "./dom.ts";
import type { Mark } from "../scene/stage.ts";

const ZONES: { name: string; worth: string; mark: Mark; tone: string }[] = [
  { name: "Simple", worth: "Vale el número", mark: { sector: -1, ring: 7 }, tone: "cream" },
  { name: "Doble", worth: "El aro de afuera: vale por dos", mark: { sector: -1, ring: 5 }, tone: "red" },
  { name: "Triple", worth: "El aro del medio: vale por tres", mark: { sector: -1, ring: 3 }, tone: "green" },
  { name: "25", worth: "El anillo verde del medio", mark: { sector: -1, ring: 1 }, tone: "green" },
  { name: "Centro", worth: "El rojo: 50, y cuenta como doble", mark: { sector: -1, ring: 0 }, tone: "red" },
  { name: "Fuera", worth: "La corona negra de los números: cero", mark: { sector: -1, ring: 6 }, tone: "black" },
];

type GameId = "x01" | "cricket" | "reloj" | "puntaje";
const GAMES: Record<GameId, string[]> = {
  x01: [
    "Todos arrancan en 501, o en 301 o 701. En cada turno se tiran tres dardos y lo que suman se resta.",
    "Gana quien llega a cero justo, y el último dardo tiene que caer en un doble. El centro rojo sirve: es el doble de 25.",
    "Si te pasás, si te queda 1, o si llegás a cero sin doble, la mano no vale. Volvés a lo que tenías y le toca al que sigue.",
    "Lo máximo en una mano es 180: tres al triple 20. El cierre más alto es 170: T20, T20 y centro.",
  ],
  cricket: [
    "Sólo cuentan del 15 al 20 y el centro. Cada número se cierra con tres marcas: el simple hace una, el doble dos y el triple tres.",
    "En el medio, el anillo verde es una marca y el rojo son dos.",
    "Si vos lo cerraste y otro todavía no, cada dardo que metas ahí te suma sus puntos. Cuando lo cerraron todos, ese número murió.",
    "Gana quien cierra todo y no va abajo en puntos.",
  ],
  reloj: [
    "Hay que acertarle al 1, después al 2, y así hasta el 20. Se termina en el centro.",
    "Vale cualquier parte del número: simple, doble o triple avanzan un lugar.",
    "Gana quien llega primero. Es la mejor manera de practicar solo.",
  ],
  puntaje: [
    "Se juega una cantidad fija de manos y gana quien suma más.",
    "Todo vale lo que dice la diana. Si empatan, gana quien haya hecho la mejor mano.",
  ],
};

export function rules(show: (marks: Mark[]) => void): { body: HTMLElement } {
  const text = h("div", { class: "prose" });
  const tell = (id: GameId) => text.replaceChildren(h("ol", {}, ...GAMES[id].map((line) => h("li", {}, line))));
  tell("x01");
  let on: HTMLButtonElement | null = null;
  const zones = ZONES.map((zone) => {
    const el: HTMLButtonElement = h("button", {
      type: "button", class: `zone ${zone.tone}`, "aria-pressed": "false",
      on: {
        click: () => {
          const same = on === el;
          on?.setAttribute("aria-pressed", "false");
          on = same ? null : el;
          el.setAttribute("aria-pressed", same ? "false" : "true");
          show(same ? [] : [zone.mark]);
        },
        pointerenter: (e) => e.pointerType === "mouse" && show([zone.mark]),
        pointerleave: (e) => e.pointerType === "mouse" && show(on ? [ZONES[zones.indexOf(on)].mark] : []),
      },
    }, h("b", {}, zone.name), h("span", {}, zone.worth));
    return el;
  });
  const pick = choice<GameId>({
    name: "juego-reglas", legend: "Juego", hideLegend: true, className: "row", value: "x01",
    options: [{ value: "x01", label: "501" }, { value: "cricket", label: "Cricket" }, { value: "reloj", label: "Al reloj" }, { value: "puntaje", label: "Puntaje" }],
    onPick: tell,
  });
  return {
    body: h("div", { class: "view rules" },
      h("h1", {}, "Reglas"),
      h("section", {}, h("h2", {}, "Cuánto vale cada zona"), h("p", { class: "note" }, "Tocá una para verla en la diana."), h("div", { class: "zones" }, ...zones)),
      h("section", {}, h("h2", {}, "Cómo se juega"), pick.el, text),
      h("section", { class: "prose" }, h("h2", {}, "Cómo se cuelga"),
        h("dl", {},
          h("div", {}, h("dt", {}, "Del piso al centro"), h("dd", {}, "1,73 m")),
          h("div", {}, h("dt", {}, "De la cara de la diana a la línea"), h("dd", {}, "2,37 m")),
          h("div", {}, h("dt", {}, "Del centro a la línea, en diagonal"), h("dd", {}, "2,93 m")),
        ),
        h("p", {}, "El 20 va arriba y en negro. Si un sector se gasta, se gira la diana y se vuelven a acomodar los números."),
      ),
      h("section", { class: "prose" }, h("h2", {}, "Costumbres"),
        h("ul", {},
          h("li", {}, "Para ver quién empieza, cada uno tira un dardo: el más cerca del centro arranca."),
          h("li", {}, "Se puede estirar el cuerpo, pero el pie no pasa la línea."),
          h("li", {}, "El dardo que rebota o se cae no cuenta, y no se tira de nuevo."),
          h("li", {}, "Los dardos se sacan recién cuando se anotaron los tres."),
        ),
      ),
      h("section", { class: "prose" }, h("h2", {}, "Palabras"),
        h("dl", { class: "words" },
          h("div", {}, h("dt", {}, "Mano"), h("dd", {}, "Los tres dardos de un turno.")),
          h("div", {}, h("dt", {}, "Pierna"), h("dd", {}, "Cada juego entero. Se puede jugar al que gana dos o tres.")),
          h("div", {}, h("dt", {}, "Desayuno"), h("dd", {}, "20, 5 y 1: buscabas el triple 20 y sacaste 26.")),
          h("div", {}, h("dt", {}, "Shanghái"), h("dd", {}, "Simple, doble y triple del mismo número en una mano.")),
          h("div", {}, h("dt", {}, "Cama"), h("dd", {}, "Los tres dardos en el mismo triple.")),
        ),
      ),
    ),
  };
}
