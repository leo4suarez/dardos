// Apuntar: del puntero o los dedos a un punto de la diana. Un toque anota, dos dedos acercan.

import { R, hitAt, label, sectorAt, value, type Hit } from "../app/board.ts";
import type { Mark } from "../scene/stage.ts";
import { h } from "./dom.ts";

/** Lo que hace falta de quien dibuja la diana. */
export interface Lens {
  readonly canvas: HTMLElement;
  readonly zoom: number;
  boardAt(x: number, y: number): [number, number];
  zoomAt(factor: number, x: number, y: number, smooth?: boolean): void;
  panBy(dx: number, dy: number): void;
  setAim(mark: Mark | null): void;
  sway(x: number, y: number): void;
}

const RINGS = { cup: 0, bull: 1, inner: 2, treble: 3, outer: 4, double: 5, out: 6 } as const;
/** Pasando el borde de la diana ya no se anota nada. */
const EDGE = R.board + 0.8;

export function markOf(hit: Hit): Mark {
  const r = Math.hypot(hit.x, hit.y);
  const ring = r <= R.cup ? "cup" : r <= R.bull ? "bull" : r <= R.trebleIn ? "inner" : r <= R.trebleOut ? "treble" : r <= R.doubleIn ? "outer" : r <= R.doubleOut ? "double" : "out";
  // Los dos simples valen lo mismo, pero se prende el que se toca.
  return { sector: ring === "out" ? -1 : sectorAt(hit.x, hit.y), ring: RINGS[ring] };
}

export class Aim {
  /** Si se puede anotar ahora. */
  enabled = false;
  onHit?: (hit: Hit) => void;
  readonly #lens: Lens;
  readonly #tag = h("div", { class: "aim-tag", "aria-hidden": "true" });
  readonly #pointers = new Map<number, { x: number; y: number; startX: number; startY: number }>();
  #mode: "idle" | "tap" | "aim" | "pan" | "pinch" = "idle";
  #hold = 0;

  constructor(lens: Lens) {
    this.#lens = lens;
    document.body.append(this.#tag);
    const { canvas } = lens;
    canvas.addEventListener("pointerdown", this.#down);
    canvas.addEventListener("pointermove", this.#move);
    canvas.addEventListener("pointerup", this.#up);
    canvas.addEventListener("pointercancel", this.#cancel);
    canvas.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && !this.#pointers.size && this.#show(null));
    canvas.addEventListener("wheel", this.#wheel, { passive: false });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    // El trackpad en Safari manda el pellizco por acá.
    let last = 1;
    canvas.addEventListener("gesturestart", (e) => { e.preventDefault(); last = 1; });
    canvas.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      const { scale, clientX, clientY } = e as unknown as { scale: number; clientX: number; clientY: number };
      if (this.#pointers.size > 1) return;
      this.#lens.zoomAt(scale / last, clientX, clientY);
      last = scale;
    });
  }

  /** Dónde pegaría un dardo tirado a ese punto de la pantalla, o null fuera de la diana. */
  at(x: number, y: number): Hit | null {
    const [bx, by] = this.#lens.boardAt(x, y);
    return Math.hypot(bx, by) > EDGE ? null : hitAt(bx, by);
  }

  #show(point: { x: number; y: number } | null, touch = false): void {
    const hit = point && this.enabled ? this.at(point.x, point.y) : null;
    this.#lens.setAim(hit ? markOf(hit) : null);
    this.#lens.canvas.style.cursor = hit ? "crosshair" : this.#lens.zoom > 1.02 ? "grab" : "";
    this.#tag.classList.toggle("on", Boolean(hit));
    if (!hit || !point) return;
    this.#tag.replaceChildren(h("b", {}, label(hit)), h("span", {}, hit.mult > 1 || hit.number === 0 ? `${value(hit)}` : ""));
    const lift = touch ? 92 : 46;
    this.#tag.style.transform = `translate(${Math.min(innerWidth - 60, Math.max(60, point.x))}px, ${Math.max(44, point.y - lift)}px) translate(-50%, -50%)`;
    this.#tag.classList.toggle("large", touch);
  }

  #down = (e: PointerEvent): void => {
    if (e.button > 0 && e.pointerType === "mouse" && e.button !== 1) return;
    this.#lens.canvas.setPointerCapture(e.pointerId);
    this.#pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
    clearTimeout(this.#hold);
    if (this.#pointers.size === 2) {
      this.#mode = "pinch";
      this.#show(null);
      return;
    }
    if (this.#pointers.size > 2) return;
    this.#mode = "tap";
    if (e.pointerType === "mouse") return;
    // Con la diana entera el dedo apunta desde que toca. De cerca mueve la diana, y apunta si se queda quieto.
    if (this.#lens.zoom <= 1.02) {
      this.#mode = "aim";
      this.#show({ x: e.clientX, y: e.clientY }, true);
    } else this.#hold = window.setTimeout(() => {
      if (this.#mode !== "tap") return;
      this.#mode = "aim";
      navigator.vibrate?.(8);
      this.#show({ x: e.clientX, y: e.clientY }, true);
    }, 260);
  };

  #move = (e: PointerEvent): void => {
    const p = this.#pointers.get(e.pointerId);
    if (e.pointerType === "mouse") this.#lens.sway((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    if (!p) {
      if (e.pointerType === "mouse") this.#show({ x: e.clientX, y: e.clientY });
      return;
    }
    const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
    if (this.#mode === "pinch") {
      const [a, b] = [...this.#pointers.values()];
      const gap = () => Math.hypot(a.x - b.x, a.y - b.y);
      const [before, mx, my] = [gap(), (a.x + b.x) / 2, (a.y + b.y) / 2];
      [p.x, p.y] = [e.clientX, e.clientY];
      const [nx, ny] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      if (this.#lens.zoom > 1) this.#lens.panBy(nx - mx, ny - my);
      this.#lens.zoomAt(gap() / Math.max(1, before), nx, ny);
      return;
    }
    if (this.#mode === "tap" && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > (e.pointerType === "mouse" ? 5 : 9)) {
      clearTimeout(this.#hold);
      this.#mode = this.#lens.zoom > 1.02 ? "pan" : e.pointerType === "mouse" ? "tap" : "aim";
      if (this.#mode === "pan") {
        this.#show(null);
        this.#lens.panBy(e.clientX - p.startX, e.clientY - p.startY);
        this.#lens.canvas.style.cursor = "grabbing";
      }
    } else if (this.#mode === "pan") this.#lens.panBy(dx, dy);
    [p.x, p.y] = [e.clientX, e.clientY];
    if (this.#mode === "aim" || (this.#mode === "tap" && e.pointerType === "mouse")) this.#show(p, e.pointerType !== "mouse");
  };

  #up = (e: PointerEvent): void => {
    const p = this.#pointers.get(e.pointerId);
    this.#pointers.delete(e.pointerId);
    clearTimeout(this.#hold);
    if (!p) return;
    const mode = this.#mode;
    if (mode === "pinch") {
      // El dedo que queda no apunta: recién vuelve a anotar un toque nuevo.
      if (!this.#pointers.size) this.#mode = "idle";
      return;
    }
    this.#mode = "idle";
    if ((mode === "tap" || mode === "aim") && this.enabled) {
      const hit = this.at(e.clientX, e.clientY);
      if (hit) this.onHit?.(hit);
    }
    this.#show(e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : null);
  };

  #cancel = (e: PointerEvent): void => {
    this.#pointers.delete(e.pointerId);
    clearTimeout(this.#hold);
    if (!this.#pointers.size) this.#mode = "idle";
    this.#show(null);
  };

  #wheel = (e: WheelEvent): void => {
    e.preventDefault();
    // Dos dedos sobre el trackpad mueven la diana cuando está cerca; la rueda y el pellizco acercan.
    const pad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 30);
    if (pad && this.#lens.zoom > 1.02) this.#lens.panBy(-e.deltaX, -e.deltaY);
    else this.#lens.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.011 : pad ? 0.004 : e.deltaMode ? 0.06 : 0.0019)), e.clientX, e.clientY, !e.ctrlKey && !pad);
    this.#show({ x: e.clientX, y: e.clientY });
  };

  hide(): void {
    this.#show(null);
  }
}
