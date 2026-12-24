// El ambiente: qué bar es, cuánta luz hay, cuánto grano tiene la película y qué suena.

import { FACTORY, type Settings } from "../app/settings.ts";
import type { Light, RoomId } from "../scene/rooms.ts";
import { button, choice, h, slider, toggle } from "./dom.ts";

export interface AmbienceActions {
  room: (id: RoomId) => void;
  light: (patch: Partial<Light>) => void;
  set: (patch: Partial<Settings>) => void;
}

const percent = (n: number) => `${n} %`;
const warm = (n: number) => (n === 0 ? "neutra" : n > 0 ? `cálida, ${n}` : `fría, ${-n}`);

export function ambience(settings: Settings, actions: AmbienceActions): { body: HTMLElement } {
  const now = () => settings.light[settings.room];
  const knob = (key: keyof Light, label: string, min: number, max: number, say = percent, snap?: number) =>
    ({ key, ...slider({ label, min, max, snap, say, value: Math.round(now()[key] * 100), onInput: (n) => actions.light({ [key]: n / 100 }) }) });
  const accent = () => (settings.room === "noche" ? "Neón y botellas" : "Globos de luz");
  const knobs = [
    knob("lamp", "Lámpara de la diana", 0, 200, percent, 100),
    knob("ambient", "Luz del salón", 0, 200, percent, 100),
    knob("accent", accent(), 0, 200, percent, 100),
    knob("warmth", "Color de la luz", -100, 100, warm, 0),
    knob("grain", "Grano de película", 0, 100),
  ];
  const sync = () => {
    for (const k of knobs) k.set(Math.round(now()[k.key] * 100));
    knobs[2].el.querySelector(".knob-name")!.textContent = accent();
  };
  const presets: [string, Partial<Light>][] = [
    ["Como vino", {}],
    ["Última ronda", { lamp: 0.72, ambient: 0.35, accent: 1.25, warmth: 0.25, grain: 0.6 }],
    ["Bien iluminado", { lamp: 1.35, ambient: 1.9, accent: 0.8, warmth: -0.1, grain: 0.12 }],
  ];
  return {
    body: h("div", { class: "view ambience" },
      h("h1", {}, "Ambiente"),
      choice<RoomId>({
        name: "bar", legend: "El bar", className: "row", value: settings.room, options: [{ value: "noche", label: "Bar nocturno" }, { value: "club", label: "Bar de fútbol" }],
        onPick: (id) => {
          actions.room(id);
          sync();
        },
      }).el,
      h("section", { class: "knobs" }, h("h2", {}, "Luz y película"), ...knobs.map((k) => k.el),
        h("div", { class: "chips" }, ...presets.map(([name, patch]) => button(name, "chip", () => {
          actions.light({ ...FACTORY[settings.room], ...patch });
          sync();
        })))),
      h("section", {}, h("h2", {}, "Durante la partida"),
        toggle({ label: "Pasar de turno solo después del tercer dardo", value: settings.auto, onChange: (auto) => actions.set({ auto }) }),
        toggle({ label: "Marcar en la diana con qué se cierra", value: settings.hints, onChange: (hints) => actions.set({ hints }) }),
        toggle({ label: "Ruidos del bar", value: settings.sound, onChange: (sound) => actions.set({ sound }) }),
        toggle({ label: "Cantar los puntos en voz alta", value: settings.voice, onChange: (voice) => actions.set({ voice }) }),
      ),
    ),
  };
}
