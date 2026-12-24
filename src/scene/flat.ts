// La diana sin placa de video: la misma, dibujada en dos dimensiones. Se anota igual, sin bar ni luces.

import { ORDER, R, type Hit } from "../app/board.ts";
import { FLIGHTS } from "./darts.ts";
import { Spring, clamp } from "./math.ts";
import type { Light, RoomId } from "./rooms.ts";
import type { Mark, Rect, ShotId, StageOptions } from "./stage.ts";

const RINGS: readonly (readonly [number, number])[] = [[0, R.cup], [R.cup, R.bull], [R.bull, R.trebleIn], [R.trebleIn, R.trebleOut], [R.trebleOut, R.doubleIn], [R.doubleIn, R.doubleOut], [R.doubleOut, R.board]];
const INK = { cream: "#ead2ab", black: "#262120", red: "#c4161a", green: "#12613a" };

class FlatDarts {
  #shown: readonly { key: string; x: number; y: number; color: number }[] = [];
  #glow: string | null = null;
  reduced = false;
  onHit?: (x: number) => void;
  readonly #draw: () => void;
  constructor(draw: () => void) {
    this.#draw = draw;
  }
  get list() {
    return this.#shown;
  }
  get lit() {
    return this.#glow;
  }
  show(darts: readonly { key: string; x: number; y: number; color: number }[], instant = false): void {
    const fresh = darts.filter((d) => !this.#shown.some((o) => o.key === d.key));
    this.#shown = darts;
    if (!instant && fresh.length) this.onHit?.(fresh[0].x);
    this.#draw();
  }
  glow(key: string | null): void {
    this.#glow = key;
    this.#draw();
  }
}

export class Flat {
  readonly darts = new FlatDarts(() => this.wake());
  readonly canvas: HTMLCanvasElement;
  reducedMotion = false;
  panel: HTMLElement | null = null;
  readonly panelShown = new Spring(1, 0.3);
  drawn?: () => void;

  #ctx: CanvasRenderingContext2D;
  #free: Rect = { x: 0, y: 0, width: 1, height: 1 };
  #view = { k: 1, x: 0, y: 0 };
  #light: Light;
  #aim: Mark | null = null;
  #hints: Mark[] = [];
  #wear: readonly Pick<Hit, "x" | "y">[] = [];
  #pending = 0;

  private constructor(canvas: HTMLCanvasElement, options: StageOptions) {
    this.canvas = canvas;
    this.#ctx = canvas.getContext("2d")!;
    this.#light = { ...options.light };
    new ResizeObserver(() => this.wake()).observe(canvas);
  }

  static async create(canvas: HTMLCanvasElement, options: StageOptions): Promise<Flat> {
    await Promise.all([document.fonts.load('700 extra-condensed 40px "Archivo Variable"', "0123456789"), document.fonts.load('400 40px "Graduate"', "CLUB 500")]);
    return new Flat(canvas, options);
  }

  async setRoom(_: RoomId): Promise<void> { this.wake(); }
  async showPodium(_: readonly string[]): Promise<void> {}
  setLight(light: Partial<Light>): void {
    Object.assign(this.#light, light);
    this.wake();
  }
  frameShot(_: unknown, free: Rect, _response?: number): void {
    this.#free = free;
    this.wake();
  }
  sway(): void {}
  setAim(mark: Mark | null): void {
    this.#aim = mark;
    this.wake();
  }
  setHints(marks: readonly Mark[]): void {
    this.#hints = [...marks];
    this.wake();
  }
  setWear(hits: readonly Pick<Hit, "x" | "y">[]): void {
    this.#wear = hits.slice(-400);
    this.wake();
  }

  get zoom(): number {
    return this.#view.k;
  }
  get #base() {
    const { x, y, width, height } = this.#free;
    return { cx: x + width / 2, cy: y + height / 2, unit: Math.min(width, height) / (2 * R.board + 1.6) };
  }
  zoomAt(factor: number, x: number, y: number): void {
    const v = this.#view;
    const k = clamp(v.k * factor, 1, 9);
    const { cx, cy } = this.#base;
    this.#place(k, x - cx - ((x - cx - v.x) * k) / v.k, y - cy - ((y - cy - v.y) * k) / v.k);
  }
  panBy(dx: number, dy: number): void {
    this.#place(this.#view.k, this.#view.x + dx, this.#view.y + dy);
  }
  resetZoom(): void {
    this.#place(1, 0, 0);
  }
  #place(k: number, x: number, y: number): void {
    const reach = R.board * this.#base.unit * k;
    this.#view = k <= 1.001 ? { k: 1, x: 0, y: 0 } : { k, x: clamp(x, -reach, reach), y: clamp(y, -reach, reach) };
    this.wake();
  }
  boardAt(x: number, y: number): [number, number] {
    const { cx, cy, unit } = this.#base;
    const s = unit * this.#view.k;
    return [(x - cx - this.#view.x) / s, -(y - cy - this.#view.y) / s];
  }

  wake(): void {
    this.#pending ||= requestAnimationFrame(() => {
      this.#pending = 0;
      this.#render();
      this.drawn?.();
    });
  }

  #zone(ctx: CanvasRenderingContext2D, mark: Mark): void {
    const rings = mark.ring === 7 ? [2, 4] : [mark.ring];
    ctx.beginPath();
    for (const ring of rings) for (let i = 0; i < 20; i++) {
      if (mark.sector >= 0 && ring > 1 && i !== mark.sector) continue;
      const a = ((i - 0.5) / 20) * Math.PI * 2 - Math.PI / 2;
      const b = a + Math.PI / 10;
      ctx.moveTo(Math.cos(a) * RINGS[ring][1], Math.sin(a) * RINGS[ring][1]);
      ctx.arc(0, 0, RINGS[ring][1], a, b);
      ctx.arc(0, 0, RINGS[ring][0], b, a, true);
      ctx.closePath();
    }
  }

  #render(): void {
    const { canvas } = this;
    const ctx = this.#ctx;
    const dpr = Math.min(2, devicePixelRatio);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(h * dpr)];
    const { cx, cy, unit } = this.#base;
    const s = unit * this.#view.k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(cx + this.#view.x, cy + this.#view.y);
    ctx.scale(s, s);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.6)";
    ctx.shadowBlur = 28 * dpr;
    ctx.shadowOffsetY = 14 * dpr;
    ctx.fillStyle = INK.black;
    ctx.beginPath();
    ctx.arc(0, 0, R.board, 0, 7);
    ctx.fill();
    ctx.restore();
    const fill = (mark: Mark, color: string) => {
      this.#zone(ctx, mark);
      ctx.fillStyle = color;
      ctx.fill();
    };
    for (let i = 0; i < 20; i++) {
      fill({ sector: i, ring: 7 }, i % 2 ? INK.cream : INK.black);
      fill({ sector: i, ring: 3 }, i % 2 ? INK.green : INK.red);
      fill({ sector: i, ring: 5 }, i % 2 ? INK.green : INK.red);
    }
    fill({ sector: -1, ring: 1 }, INK.green);
    fill({ sector: -1, ring: 0 }, INK.red);
    for (const mark of this.#hints) fill(mark, "rgba(255,214,120,.38)");
    if (this.#aim) fill(this.#aim, "rgba(255,206,92,.5)");

    ctx.strokeStyle = "#b9b4ab";
    ctx.lineWidth = 0.13;
    ctx.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = ((i - 0.5) / 20) * Math.PI * 2;
      ctx.moveTo(Math.sin(a) * R.bull, -Math.cos(a) * R.bull);
      ctx.lineTo(Math.sin(a) * R.spider, -Math.cos(a) * R.spider);
    }
    for (const r of [R.cup, R.bull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) {
      ctx.moveTo(r, 0);
      ctx.arc(0, 0, r, 0, 7);
    }
    ctx.stroke();
    ctx.fillStyle = INK.cream;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '640 extra-condensed 3px "Archivo Variable"';
    ORDER.forEach((n, i) => {
      const a = (i / 20) * Math.PI * 2;
      ctx.fillText(`${n}`, Math.sin(a) * R.numbers, -Math.cos(a) * R.numbers + 0.15);
    });
    ctx.font = '400 2px "Graduate"';
    [..."CLUB 500"].forEach((c, i) => {
      ctx.save();
      ctx.rotate((i - 3.5) * 0.084);
      ctx.fillStyle = i > 4 ? INK.red : INK.cream;
      ctx.fillText(c, 0, -18.6);
      ctx.restore();
    });
    ctx.fillStyle = "rgba(0,0,0,.4)";
    for (const { x, y } of this.#wear) ctx.fillRect(x - 0.05, -y - 0.05, 0.1, 0.1);
    for (const { key, x, y, color } of this.darts.list) {
      const lit = key === this.darts.lit;
      ctx.beginPath();
      ctx.arc(x, -y, lit ? 0.75 : 0.55, 0, 7);
      ctx.fillStyle = FLIGHTS[color % FLIGHTS.length].css;
      ctx.fill();
      ctx.lineWidth = 0.18;
      ctx.strokeStyle = lit ? "#fff" : "#1a1310";
      ctx.stroke();
    }
    // La luz de la lámpara es lo único del ambiente que queda.
    canvas.style.filter = `brightness(${(0.5 + 0.5 * this.#light.lamp).toFixed(2)})`;
  }
}
