type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown> & { on?: { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void } };

/** Crea un elemento. Las claves van como atributo; `on` lleva los eventos. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "on") {
      for (const [name, fn] of Object.entries(value as object)) el.addEventListener(name, fn as EventListener);
    } else if (value === false || value == null) continue;
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, String(value));
  }
  el.append(...children.filter((c): c is Node | string | number => c != null && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

export function svg(viewBox: string, className: string, content: string): SVGSVGElement {
  const holder = document.createElement("div");
  holder.innerHTML = `<svg viewBox="${viewBox}" class="${className}" aria-hidden="true">${content}</svg>`;
  return holder.firstElementChild as SVGSVGElement;
}

const ICONS = {
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.5z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>',
  light: '<path d="M12 3v3M5 21h14M7 13h10l-2.500-7h-5zM9 16.500l-1 2M15 16.500l1 2M12 16.500v2"/>',
  camera: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.400"/>',
  book: '<path d="M5 4.500h10.500a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.500a3 3 0 0 1 3-3h10.500"/>',
  back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  undo: '<path d="M8.500 5 4.500 9l4 4M5 9h9a5 5 0 0 1 0 10h-4"/>',
  shuffle: '<path d="M4 7h3.500l9 10H20M4 17h3.500l2.500-2.800M14 9.800 16.500 7H20M17.500 4.500 20 7l-2.500 2.500M17.500 14.500 20 17l-2.500 2.500"/>',
  up: '<path d="m6 14.500 6-6 6 6"/>',
  off: '<path d="M4 4l16 16"/>',
} as const;
export type IconName = keyof typeof ICONS;

export const icon = (name: IconName, slashed = false): SVGSVGElement => svg("0 0 24 24", "icon", `${ICONS[name]}${slashed ? `<g class="slash">${ICONS.off}</g>` : ""}`);

/** La pluma del dardo, del color de cada jugador. */
export const flight = (color: string): SVGSVGElement => svg("0 0 20 24", "flight", `<path d="M9.200 23V4.500L5 1 1 5v9l6 4.500h2.200zM10.800 23V4.500L15 1l4 4v9l-6 4.500h-2.200z" fill="${color}"/>`);

/** Grupo de opciones con radios de verdad: flechas del teclado y lector de pantalla andan solos. */
export function choice<T extends string>(config: {
  name: string;
  legend: string;
  hideLegend?: boolean;
  options: readonly { value: T; label: string }[];
  value: T;
  onPick: (value: T) => void;
  className?: string;
}): { el: HTMLFieldSetElement; set: (value: T) => void } {
  const inputs = config.options.map((o) => {
    const input = h("input", { type: "radio", name: config.name, value: o.value });
    input.checked = o.value === config.value;
    input.addEventListener("change", () => input.checked && config.onPick(o.value));
    return input;
  });
  const el = h(
    "fieldset",
    { class: `choice ${config.className ?? ""}` },
    h("legend", { class: config.hideLegend ? "oculto" : "" }, config.legend),
    h("div", { class: "options" }, ...config.options.map((o, i) => h("label", { class: "option" }, inputs[i], h("span", {}, o.label)))),
  );
  return { el, set: (value) => inputs.forEach((input) => (input.checked = input.value === value)) };
}

export function toggle(config: { label: string; value: boolean; onChange: (on: boolean) => void }): HTMLElement {
  const input = h("input", { type: "checkbox", role: "switch" });
  input.checked = config.value;
  input.addEventListener("change", () => config.onChange(input.checked));
  return h("label", { class: "toggle" }, h("span", {}, config.label), input);
}

/** Perilla. `say` dice el valor en palabras; cerca de `snap` se acomoda sola. */
export function slider(config: { label: string; min: number; max: number; value: number; snap?: number; say: (n: number) => string; onInput: (n: number) => void }): { el: HTMLElement; set: (n: number) => void } {
  const { label, min, max, snap, say } = config;
  const input = h("input", { type: "range", min, max, step: 1, "aria-label": label });
  const shown = h("output", { "aria-hidden": "true" });
  const show = () => {
    shown.textContent = say(Number(input.value));
    input.setAttribute("aria-valuetext", say(Number(input.value)));
    input.style.setProperty("--fill", `${((Number(input.value) - min) / (max - min)) * 100}%`);
  };
  const set = (n: number) => {
    input.value = `${n}`;
    show();
  };
  set(config.value);
  input.addEventListener("input", () => {
    if (snap !== undefined && Math.abs(Number(input.value) - snap) <= 3) input.value = `${snap}`;
    show();
    config.onInput(Number(input.value));
  });
  return { el: h("div", { class: "knob" }, h("span", { class: "knob-name" }, label), shown, input), set };
}

export const button = (label: string, className: string, onClick: () => void, props: Props = {}): HTMLButtonElement => h("button", { type: "button", class: className, ...props, on: { click: onClick } }, label);

/** «Leo, Facundo y El Tano». */
export const listed = (names: readonly string[]): string => new Intl.ListFormat("es", { type: "conjunction" }).format(names);
