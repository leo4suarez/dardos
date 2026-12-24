// El motor: arma las texturas, dibuja cada pasada con vgpu y sólo trabaja cuando algo se mueve.
//
//   sombra de la lámpara → escena HDR (diana, dardos, bar, humo, pizarra) → brillo → imagen final

import { draw, effect, frame, geometry, init, sampler, storage, surface, target, uniforms, type Gpu, type Target, type Texture } from "vgpu";
import type { Hit } from "../app/board.ts";
import { DISC_STRIDE, FACE, discMesh, paintArt, type Mesh } from "./dartboard.ts";
import { DART_FLOATS, DART_STRIDE, Darts, MAX_DARTS, dartMesh } from "./darts.ts";
import { PHONE } from "./device.ts";
import { buildMips, mippedTexture, upload } from "./gpu.ts";
import { Spring, add, apply, clamp, invert, lerp, lookAt, mul, normalize, perspective, scale, sub, type M4, type V3 } from "./math.ts";
import { BAR_STRIDE, Mesher } from "./mesher.ts";
import { PLATE, PODIUM, paintPlate, podium } from "./podium.ts";
import { ROOMS, type Light, type RoomId } from "./rooms.ts";
import boardDepthShader from "./shaders/board-depth.wgsl";
import boardShader from "./shaders/board.wgsl";
import dartDepthShader from "./shaders/dart-depth.wgsl";
import dartShader from "./shaders/dart.wgsl";
import downShader from "./shaders/down.wgsl";
import hazeShader from "./shaders/haze.wgsl";
import holesShader from "./shaders/holes.wgsl";
import panelShader from "./shaders/panel.wgsl";
import presentShader from "./shaders/present.wgsl";
import roomDepthShader from "./shaders/room-depth.wgsl";
import roomShader from "./shaders/room.wgsl";
import upShader from "./shaders/up.wgsl";

const DEG = Math.PI / 180;
const SHADOW = PHONE ? 2048 : 4096;
const SHADOW_TAPS = PHONE ? [8, 12] : [14, 28];
const MARKS = 600;
/** Los mismos que usa `lamp_shadow` para volver a centímetros. */
const [LAMP_NEAR, LAMP_FAR] = [12, 420];

type Offscreen = Target & { destroy(): void };
interface Layers {
  main: Offscreen;
  down: Offscreen[];
  up: Offscreen[];
}

/** Una malla con materiales del bar: cómo se ve y la sombra que hace. */
interface Pair {
  full: ReturnType<typeof draw>;
  shadow: ReturnType<typeof draw>;
}

/** Una zona de la diana para prender. `sector` −1 son todos; el aro 7, los dos simples. */
export interface Mark {
  sector: number;
  ring: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type ShotId = "lobby" | "juego" | "podio";

/** Qué tiene que entrar en el espacio libre, en centímetros, y desde dónde se lo mira. */
export interface Shot {
  target: V3;
  /** Medio ancho y medio alto. */
  half: readonly [number, number];
  distance: number;
  azimuth: number;
  elevation: number;
}

const SHOTS: Record<ShotId, (upright: boolean) => Shot> = {
  lobby: (upright) => (upright ? { target: [0, 18.5, 2], half: [37, 44], distance: 210, azimuth: -5, elevation: 2 } : { target: [0, 13.6, 2], half: [50, 51], distance: 230, azimuth: -7, elevation: 2.5 }),
  juego: () => ({ target: [0, 0.4, FACE], half: [24.6, 24.8], distance: 150, azimuth: -5, elevation: 3 }),
  podio: () => ({ target: [PODIUM.x, 0.5, 22], half: [44, 33], distance: 190, azimuth: -7, elevation: 4 }),
};

export interface StageOptions {
  room: RoomId;
  light: Light;
}

export class Stage {
  readonly darts = new Darts();
  reducedMotion = false;
  /** El HTML donde se anota: la pizarra se dibuja justo debajo. */
  panel: HTMLElement | null = null;
  /** Cuánto se ve la pizarra. */
  readonly panelShown = new Spring(1, 0.3);
  /** Se acaba de dibujar un cuadro. */
  drawn?: () => void;

  #gpu: Gpu;
  #screen: ReturnType<typeof surface>;
  #r!: ReturnType<Stage["createResources"]>;
  #room: RoomId = "noche";
  #rooms: Partial<Record<RoomId, { mesh: Pair; podiums: Pair[] }>> = {};
  /** Cuántos escalones lleva el podio. */
  #places = 3;
  #light: Record<keyof Light, Spring>;
  #pending = 0;
  #last = 0;
  #time = 0;
  #quality = PHONE ? 0.8 : 1;
  #slow = 0;
  #flicker = 0;
  #recast = true;
  #targets: Layers | null = null;

  // Cámara: los resortes van de un encuadre al otro, y encima está el acercamiento de los dedos.
  #shot: ShotId | Shot = "lobby";
  #free: Rect = { x: 0, y: 0, width: 1, height: 1 };
  readonly #cam = Object.fromEntries(["x", "y", "z", "distance", "azimuth", "elevation", "unit", "cx", "cy"].map((k) => [k, new Spring(0, 0.9)])) as Record<"x" | "y" | "z" | "distance" | "azimuth" | "elevation" | "unit" | "cx" | "cy", Spring>;
  readonly #sway = [new Spring(0, 0.8), new Spring(0, 0.8)] as const;
  readonly #zoom = { k: new Spring(1, 0.32), x: new Spring(0, 0.32), y: new Spring(0, 0.32) };
  readonly #podium = new Spring(0, 0.9);
  #eye: V3 = [0, 0, 200];
  #viewProj: M4 = new Float32Array(16);
  #inverse: M4 = new Float32Array(16);

  #aim: { mark: Mark | null; level: Spring } = { mark: null, level: new Spring(0, 0.14) };
  #hints: Mark[] = [];
  readonly #hintLevel = new Spring(0, 0.4);

  private constructor(gpu: Gpu, readonly canvas: HTMLCanvasElement, options: StageOptions) {
    this.#gpu = gpu;
    this.#screen = surface(gpu, canvas, { dpr: [1, 2] });
    this.#light = Object.fromEntries(Object.entries(options.light).map(([k, v]) => [k, new Spring(v, 0.3)])) as Record<keyof Light, Spring>;
  }

  static async create(canvas: HTMLCanvasElement, options: StageOptions): Promise<Stage> {
    const gpu = await init({ powerPreference: "high-performance" });
    gpu.onError((error) => console.error("GPU:", error));
    const stage = new Stage(gpu, canvas, options);
    stage.#r = stage.createResources(await paintArt(PHONE ? 2048 : 4096));
    const [r, { main }] = [stage.#r, stage.#layers()];
    await Promise.all([
      stage.setRoom(options.room),
      ...[r.board, r.darts, r.holes, r.haze, r.panel].map((d) => d.compile(main)),
      ...[r.boardShadow, r.dartShadow].map((d) => d.compile(r.shadow)),
      r.present.compile(stage.#screen),
    ]);
    new ResizeObserver(() => stage.wake()).observe(canvas);
    document.addEventListener("visibilitychange", () => stage.wake());
    return stage;
  }

  // ---------------------------------------------------------------- recursos

  private createResources(art: HTMLCanvasElement) {
    const gpu = this.#gpu;
    const letters = mippedTexture(gpu, [art.width, art.height], "numeros");
    upload(gpu, art, letters);
    buildMips(gpu, letters);
    const linear = sampler(gpu, { minFilter: "linear", magFilter: "linear", mipmapFilter: "linear" });
    const sharp = sampler(gpu, { minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", maxAnisotropy: 8 });
    const compare = sampler(gpu, { compare: "less-equal", minFilter: "linear", magFilter: "linear" });
    const shadow = target(gpu, { size: [SHADOW, SHADOW], format: "r8unorm", depth: "depth32float", label: "sombra" }) as Offscreen;
    const plate = mippedTexture(gpu, [PLATE.w, PLATE.h], "nombres");

    const zero = new Float32Array(16);
    const none = Array.from({ length: 8 }, () => [0, 0, 0, 0]);
    const scene = uniforms(gpu, {
      view_proj: zero, light_proj: zero, eye: [0, 0, 200, 0], lamp: [0, 60, 90, 1], aim: [0, 0, -1, 0.5], lamp_color: [1, 1, 1, 0.9],
      ambient: [0, 0, 0, 0], shadow: [1 / SHADOW, 0.012, ...SHADOW_TAPS], points: none, glows: none, accent: [1, 1, 0, 0],
    });
    const lit = { scene, shadow_map: shadow.depth!, shadow_cmp: compare };
    const view = { proj: zero };
    const bias = { bias: 1, biasSlopeScale: 1.4 };

    const disc = discMesh();
    const discGeometry = this.#geometry(disc, DISC_STRIDE, { position: 0, normal: 12 }, "diana");
    const dart = dartMesh();
    const dartBuffer = storage(gpu, MAX_DARTS * DART_FLOATS * 4, "read");
    const markBuffer = storage(gpu, MARKS * 16, "read");

    const over = { color: { src: "one", dst: "one-minus-src-alpha" }, alpha: { src: "zero", dst: "one" } } as const;
    const flat = { write: false, compare: "always" } as const;
    return {
      linear, sharp, shadow, scene, lit, view, bias, plate, dartBuffer, markBuffer,
      board: draw(gpu, { label: "diana", shader: boardShader, geometry: discGeometry, set: { ...lit, look: { aim: [0, 0, 0, 0], hints: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], face: [FACE, 0, 1, 0] }, art: letters, smp: sharp } }),
      darts: draw(gpu, { label: "dardos", shader: dartShader, geometry: this.#geometry(dart, DART_STRIDE, { position: 0, normal: 12, uv: 24, part: 32 }, "dardo"), instances: 0, set: { ...lit, darts: dartBuffer } }),
      holes: draw(gpu, { label: "agujeros", shader: holesShader, vertices: 6, instances: 0, set: { scene, view: { face: [FACE, 0, 0, 0] }, marks: markBuffer }, depth: { write: false }, blend: over }),
      haze: draw(gpu, { label: "humo", shader: hazeShader, vertices: 3, set: { scene, haze: { inverse: zero, more: [1, 10, 0, 0] } }, depth: flat, blend: { color: { src: "one", dst: "one" }, alpha: { src: "zero", dst: "one" } } }),
      panel: draw(gpu, { label: "pizarra", shader: panelShader, vertices: 6, set: { scene, panel: { rect: [0, 0, 1, 1], screen: [1, 1, 1, 0], paper: [40, 90, 46, 0], light: [1, -1, -1, 0] } }, depth: flat, blend: over }),
      boardShadow: draw(gpu, { label: "diana-sombra", shader: boardDepthShader, geometry: this.#geometry(disc, DISC_STRIDE, { position: 0 }, "diana-sombra"), set: { view }, depth: bias }),
      dartShadow: draw(gpu, { label: "dardos-sombra", shader: dartDepthShader, geometry: this.#geometry(dart, DART_STRIDE, { position: 0 }, "dardo-sombra"), instances: 0, set: { view, darts: dartBuffer }, depth: bias }),
      downs: Array.from({ length: 5 }, (_, i) => effect(gpu, downShader, { label: `reduce-${i}`, set: { smp: linear } })),
      ups: Array.from({ length: 3 }, (_, i) => effect(gpu, upShader, { label: `brillo-${i}`, set: { smp: linear } })),
      present: effect(gpu, presentShader, { label: "imagen", set: { smp: linear } }),
    };
  }

  #geometry(mesh: Mesh, floats: number, attributes: Record<string, number>, label: string) {
    const format = (name: string) => (name === "uv" ? "float32x2" : ["position", "normal", "tint"].includes(name) ? "float32x3" : "float32") as GPUVertexFormat;
    return geometry(this.#gpu, {
      label,
      buffers: [{ data: mesh.vertices, stride: floats * 4, attributes: Object.fromEntries(Object.entries(attributes).map(([name, offset]) => [name, { format: format(name), offset }])) }],
      indices: mesh.indices,
    });
  }

  // ---------------------------------------------------------------- lo que se le pide

  #pair(mesh: Mesh, sheet: Texture, label: string): Pair {
    const { lit, view, bias, plate, sharp, linear } = this.#r;
    return {
      full: draw(this.#gpu, { label, shader: roomShader, geometry: this.#geometry(mesh, BAR_STRIDE, { position: 0, normal: 12, uv: 24, tint: 32, material: 44 }, label), set: { ...lit, sheet, plate, smp: sharp } }),
      shadow: draw(this.#gpu, { label: `${label}-sombra`, shader: roomDepthShader, geometry: this.#geometry(mesh, BAR_STRIDE, { position: 0, uv: 24, material: 44 }, `${label}-sombra`), set: { view, sheet, smp: linear }, depth: bias }),
    };
  }

  /** Cambia de bar. La primera vez lo arma y pinta sus láminas; después ya está. */
  async setRoom(id: RoomId): Promise<void> {
    if (!this.#rooms[id]) {
      const art = await ROOMS[id].paint();
      const sheet = mippedTexture(this.#gpu, [art.width, art.height], `laminas-${id}`);
      upload(this.#gpu, art, sheet);
      buildMips(this.#gpu, sheet);
      const mesh = this.#pair(ROOMS[id].build(), sheet, `bar-${id}`);
      const podiums = [1, 2, 3].map((n) => {
        const m = new Mesher();
        podium(m, n, id === "noche");
        return this.#pair(m.build(), sheet, `podio-${id}-${n}`);
      });
      await Promise.all([mesh, ...podiums].flatMap((p) => [p.full.compile(this.#layers().main), p.shadow.compile(this.#r.shadow)]));
      this.#rooms[id] = { mesh, podiums };
    }
    this.#room = id;
    this.#recast = true;
    this.wake();
  }

  setLight(light: Partial<Light>, instant = false): void {
    for (const [key, value] of Object.entries(light) as [keyof Light, number][]) {
      this.#light[key].target = value;
      if (instant) this.#light[key].snap(value);
    }
    this.wake();
  }

  /** Encuadra. `free` es lo que dejan a la vista los paneles, en píxeles de CSS. */
  frameShot(shot: ShotId | Shot, free: Rect, response = 0.9): void {
    const changed = shot !== this.#shot;
    this.#shot = shot;
    this.#free = free;
    const { innerWidth: w, innerHeight: h } = window;
    const it = typeof shot === "string" ? SHOTS[shot](free.width < free.height * 1.05 || w < h) : shot;
    const unit = Math.max(0.5, Math.min(free.width / (2 * it.half[0]), free.height / (2 * it.half[1])));
    const to = {
      x: it.target[0], y: it.target[1], z: it.target[2], distance: it.distance, azimuth: it.azimuth * DEG, elevation: it.elevation * DEG, unit,
      cx: ((free.x + free.width / 2) / w) * 2 - 1, cy: 1 - ((free.y + free.height / 2) / h) * 2,
    };
    const quick = this.reducedMotion ? 0 : response;
    for (const [key, value] of Object.entries(to)) {
      const spring = this.#cam[key as keyof typeof to];
      spring.target = value;
      spring.response = quick || 0.01;
      if (!quick) spring.snap(value);
    }
    this.#podium.target = shot === "podio" ? 1 : 0;
    this.#podium.response = quick || 0.01;
    if (!quick) this.#podium.snap(this.#podium.target);
    if (changed) this.resetZoom();
    this.wake();
  }

  get zoom(): number {
    return this.#zoom.k.target;
  }

  /** Acerca dejando quieto lo que está bajo (x, y). Con los dedos va pegado; con un botón, con resorte. */
  zoomAt(factor: number, x: number, y: number, smooth = false): void {
    const { k, x: tx, y: ty } = this.#zoom;
    const from = k.target;
    const to = clamp(from * factor, 1, 9);
    const [nx, ny] = this.#ndc(x, y);
    this.#place(to, nx - ((nx - tx.target) * to) / from, ny - ((ny - ty.target) * to) / from, smooth);
  }

  panBy(dx: number, dy: number): void {
    const { k, x, y } = this.#zoom;
    this.#place(k.target, x.target + (dx / this.canvas.clientWidth) * 2, y.target - (dy / this.canvas.clientHeight) * 2, false);
  }

  resetZoom(): void {
    this.#place(1, 0, 0, true);
  }

  #place(k: number, x: number, y: number, smooth: boolean): void {
    // La diana no se puede ir de lo que se ve: su borde llega como mucho hasta el medio del espacio libre.
    const { cx, cy, unit } = this.#cam;
    const reach = [(22.5 * unit.target * 2) / this.canvas.clientWidth, (22.5 * unit.target * 2) / this.canvas.clientHeight];
    const hold = (t: number, c: number, r: number) => clamp(t, c - (c + r) * k, c - (c - r) * k);
    const to = k <= 1.001 ? [1, 0, 0] : [k, hold(x, cx.target, reach[0]), hold(y, cy.target, reach[1])];
    ([this.#zoom.k, this.#zoom.x, this.#zoom.y] as const).forEach((spring, i) => {
      spring.target = to[i];
      if (!smooth || this.reducedMotion) spring.snap(to[i]);
    });
    this.wake();
  }

  /** La cámara acompaña apenas al puntero, para que se note el volumen. */
  sway(x: number, y: number): void {
    if (this.reducedMotion) return;
    this.#sway[0].target = clamp(x, -1, 1) * 0.045;
    this.#sway[1].target = clamp(y, -1, 1) * 0.03;
    this.wake();
  }

  setAim(mark: Mark | null): void {
    const now = this.#aim;
    if (mark) now.mark = mark;
    now.level.target = mark ? 1 : 0;
    this.wake();
  }

  setHints(marks: readonly Mark[]): void {
    if (marks.length) this.#hints = [...marks];
    this.#hintLevel.target = marks.length ? 1 : 0;
    this.wake();
  }

  /** Los agujeros de las partidas guardadas. */
  setWear(hits: readonly Pick<Hit, "x" | "y">[]): void {
    const last = hits.slice(-MARKS);
    const data = new Float32Array(MARKS * 4);
    last.forEach(({ x, y }, i) => data.set([x, y, 0, 0], i * 4));
    this.#r.markBuffer.write(data);
    this.#marks = last.length;
    this.wake();
  }
  #marks = 0;

  async showPodium(names: readonly string[]): Promise<void> {
    const { hand, plate } = ROOMS[this.#room];
    await document.fonts.load(`400 100px ${hand}`, names.join(""));
    const art = paintPlate(names, hand, plate);
    upload(this.#gpu, art, this.#r.plate);
    buildMips(this.#gpu, this.#r.plate);
    this.#places = Math.max(1, Math.min(3, names.length));
    this.#recast = true;
    this.wake();
  }

  #ndc(x: number, y: number): [number, number] {
    const box = this.canvas.getBoundingClientRect();
    return [((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2];
  }

  /** De un punto de la pantalla a la cara de la diana, en centímetros. */
  boardAt(x: number, y: number): [number, number] {
    const [nx, ny] = this.#ndc(x, y);
    const at = (z: number): V3 => {
      const q = apply(this.#inverse, [nx, ny, z]);
      return [q[0] / q[3], q[1] / q[3], q[2] / q[3]];
    };
    const [a, b] = [at(0.1), at(0.9)];
    const k = (FACE - a[2]) / (b[2] - a[2]);
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  }

  /** De la escena a la pantalla, en píxeles de CSS. */
  project(p: V3): [number, number] {
    const [x, y, , w] = apply(this.#viewProj, p);
    return [((x / w + 1) / 2) * this.canvas.clientWidth, ((1 - y / w) / 2) * this.canvas.clientHeight];
  }

  // ---------------------------------------------------------------- cuadro

  wake(): void {
    if (this.#pending || document.hidden) return;
    this.#pending = requestAnimationFrame((now) => this.#tick(now));
  }

  #tick(now: number): void {
    this.#pending = 0;
    const raw = this.#last ? (now - this.#last) / 1000 : 1 / 60;
    // Al despertar después de una pausa se arranca con un paso normal.
    const dt = raw > 0.25 ? 1 / 60 : Math.min(raw, 1 / 20);
    this.#last = now;
    this.#adapt(raw);
    if (this.#step(dt)) this.wake();
    else {
      this.#last = 0;
      this.#film();
    }
  }

  /** Con la escena quieta el grano sigue vivo, a doce cuadros: sólo se repite la última pasada. */
  #film(): void {
    clearTimeout(this.#flicker);
    if (this.#light.grain.value < 0.005 || this.reducedMotion || document.hidden) return;
    this.#flicker = window.setTimeout(() => {
      if (this.#pending) return;
      this.#time += 1 / 12;
      this.#r.present.set({ o: { time: this.#time % 64 } });
      frame(this.#gpu, (f) => f.pass(this.#screen, this.#r.present));
      this.#film();
    }, 1000 / 12);
  }

  #adapt(dt: number): void {
    if (dt > 0.25) return;
    this.#slow = clamp(this.#slow + (dt > 0.021 ? 1 : -0.5), 0, 40);
    if (this.#slow >= 40 && this.#quality > 0.5) {
      this.#quality -= 0.15;
      this.#slow = 0;
    }
  }

  /** Las texturas de cada pasada, del tamaño de la pantalla. */
  #layers(): Layers {
    const [sw, sh] = this.#screen.size;
    // Tope de píxeles: en un monitor 5K la escena se calcula a menos y se amplía.
    const cap = Math.min(1, Math.sqrt((PHONE ? 2.6e6 : 4.3e6) / (sw * sh))) * this.#quality;
    const size: [number, number] = [Math.max(16, Math.round(sw * cap)), Math.max(16, Math.round(sh * cap))];
    const at = (n: number): [number, number] => [Math.max(1, size[0] >> n), Math.max(1, size[1] >> n)];
    let layers = this.#targets;
    if (layers && layers.main.size[0] === size[0] && layers.main.size[1] === size[1]) return layers;
    const gpu = this.#gpu;
    if (!layers) {
      const make = (n: number) => target(gpu, { size: at(n), format: "rgba16float", label: `nivel-${n}` }) as Offscreen;
      layers = this.#targets = { main: target(gpu, { size, format: "rgba16float", depth: true, msaa: true, label: "escena" }) as Offscreen, down: [1, 2, 3, 4, 5].map(make), up: [2, 3, 4].map(make) };
    } else {
      layers.main.resize(size);
      layers.down.forEach((t, i) => t.resize(at(i + 1)));
      layers.up.forEach((t, i) => t.resize(at(i + 2)));
    }
    const { main, down, up } = layers;
    const r = this.#r;
    r.downs.forEach((d, i) => {
      const src = i ? down[i - 1] : main;
      d.set({ src, down: { texel: src.texelSize, knee: 0 } });
    });
    r.ups.forEach((u, i) => {
      const below = i === 2 ? down[4] : up[i + 1];
      u.set({ src: down[i + 1], below, up: { texel: below.texelSize, mixing: 0.62 } });
    });
    r.present.set({ src: main, half_res: down[0], quarter_res: down[1], glow: up[0] });
    return layers;
  }

  #look(): void {
    const c = this.#cam;
    const [w, h] = [Math.max(1, this.canvas.clientWidth), Math.max(1, this.canvas.clientHeight)];
    const at: V3 = [c.x.value, c.y.value, c.z.value];
    const [a, e, d] = [c.azimuth.value + this.#sway[0].value, c.elevation.value + this.#sway[1].value, c.distance.value];
    this.#eye = add(at, [Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d]);
    // El lente se elige para que un centímetro mida `unit` píxeles en el plano que se mira.
    const lens = perspective(2 * Math.atan(h / 2 / (c.unit.value * d)), w / h, 10, 1200);
    const base = mul(lens, lookAt(this.#eye, at));
    // Corrido al centro del espacio libre, y encima el acercamiento: es un recorte exacto, sigue a los dedos uno a uno.
    const k = this.#zoom.k.value;
    const [tx, ty] = [c.cx.value * k + this.#zoom.x.value, c.cy.value * k + this.#zoom.y.value];
    const crop: M4 = new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1]);
    this.#viewProj = mul(crop, base);
    this.#inverse = invert(this.#viewProj);
  }

  #step(dt: number): boolean {
    this.#time += dt;
    const springs = [...Object.values(this.#cam), ...this.#sway, ...Object.values(this.#zoom), this.#podium, this.#aim.level, this.#hintLevel, this.panelShown, ...Object.values(this.#light)];
    for (const s of springs) s.step(dt);
    let active = springs.some((s) => !s.settled(4e-4));
    if (this.darts.step(dt)) {
      active = true;
      this.#recast = true;
    }
    if (this.#moving()) active = true;
    this.#look();
    this.#render();
    this.drawn?.();
    return active;
  }

  /** La pizarra es HTML: si se está corriendo o cambiando de tamaño, hay que seguirla. */
  #box = "";
  #still = 0;
  #moving(): boolean {
    const box = this.panel?.getBoundingClientRect();
    const now = box ? `${box.x},${box.y},${box.width},${box.height}` : "";
    this.#still = now === this.#box ? this.#still + 1 : 0;
    this.#box = now;
    return this.#still < 3;
  }

  #render(): void {
    const r = this.#r;
    const t = this.#layers();
    const room = ROOMS[this.#room];
    const level = (s: Spring) => Math.max(0, s.value) ** 1.6;
    const [lamp, ambient, accent] = [level(this.#light.lamp), level(this.#light.ambient), level(this.#light.accent)];
    const knob = { lamp, ambient, accent };
    const p = clamp(this.#podium.value);

    // La lámpara acompaña al podio: allá va más de frente, para que se lean los nombres.
    const aside: V3 = [PODIUM.x, -6, 22];
    const to: V3 = [lerp(room.lamp.to[0], aside[0], p), lerp(room.lamp.to[1], aside[1], p), lerp(room.lamp.to[2], aside[2], p)];
    const from = add(to, sub(room.lamp.at, room.lamp.to));
    const aim = normalize(sub(to, from));
    const reach = Math.hypot(...sub(to, from));
    const outer = lerp(room.lamp.outer, Math.max(room.lamp.outer, 38), p);
    const lightProj = mul(perspective(2 * (outer + 1) * DEG, 1, LAMP_NEAR, LAMP_FAR), lookAt(from, to));

    const glows = room.glows.map((g) => ({ point: [...g.at, g.size], glow: [...scale(g.color, knob[g.knob]), g.shine] }));
    while (glows.length < 8) glows.push({ point: [0, 0, 0, 1], glow: [0, 0, 0, 0] });
    const [sw, sh] = this.#screen.size;
    const css = sw / Math.max(1, this.canvas.clientWidth);

    r.scene.set({
      view_proj: this.#viewProj, light_proj: lightProj, eye: [...this.#eye, this.#time],
      lamp: [...from, (room.lamp.light * lamp * reach * reach) / 3600],
      aim: [...aim, Math.cos(outer * DEG)], lamp_color: [...room.lamp.color, Math.cos(room.lamp.inner * DEG)],
      ambient: [...scale(room.ambient, ambient), this.#room === "club" ? 1 : 0],
      shadow: [1 / SHADOW, room.lamp.size, ...SHADOW_TAPS],
      points: glows.map((g) => g.point), glows: glows.map((g) => g.glow), accent: [accent, room.haze, this.#light.warmth.value, p],
    });
    if (this.darts.size) r.dartBuffer.write(this.darts.data);
    const mark = (m: Mark | undefined, k: number) => (m ? [m.sector, m.ring, clamp(k), 0] : [0, 0, 0, 0]);
    r.board.set({ look: { aim: mark(this.#aim.mark ?? undefined, this.#aim.level.value), hints: [0, 1, 2].map((i) => mark(this.#hints[i], this.#hintLevel.value * (i ? 0.5 : 1))), face: [FACE, 1, 0, 0] } });
    r.haze.set({ haze: { inverse: this.#inverse, more: [room.haze, PHONE ? 6 : 10, 0, 0] } });

    // La sombra sólo se rehace si se movió algo que la hace, o la lámpara.
    const moved = this.#recast || p !== this.#lampAt;
    this.#recast = false;
    this.#lampAt = p;
    const { mesh, podiums } = this.#rooms[this.#room]!;
    const meshes = [mesh, podiums[this.#places - 1]];
    if (moved) for (const d of [r.boardShadow, r.dartShadow, ...meshes.map((m) => m.shadow)]) d.set({ view: { proj: lightProj } });

    const box = this.panel?.getBoundingClientRect();
    const shown = box && box.width > 4 && box.height > 4 ? clamp(this.panelShown.value) : 0;
    if (box && shown > 0) {
      const look = getComputedStyle(this.panel!);
      const [bx, by] = this.project([0, 0, FACE]);
      const zoomed = this.#zoom.k.value > 1.01;
      // De qué lado le llega la lámpara: del lado de la diana.
      const [lx, ly] = zoomed ? [-1.2, -0.6] : [clamp(((bx - box.x) / box.width) * 2 - 1, -2, 2), clamp(((by - 260 - box.y) / box.height) * 2 - 1, -2, 2)];
      r.panel.set({
        panel: {
          rect: [box.x * css, box.y * css, box.width * css, box.height * css], screen: [sw, sh, css, shown],
          paper: [parseFloat(look.getPropertyValue("--renglon")) || 0, parseFloat(look.getPropertyValue("--primer-renglon")) || 0, parseFloat(look.getPropertyValue("--margen")) || -99, parseFloat(look.getPropertyValue("--corrido")) || 0],
          light: [0.30 + 0.62 * Math.min(1.5, lamp), lx, ly, 0],
        },
      });
    }

    r.present.set({
      o: {
        size: this.#screen.size, exposure: room.exposure, bloom: room.bloom,
        focus: [this.#cam.distance.value - 10, 58, 0.75 * (1 - clamp((this.#zoom.k.value - 1) * 3)), room.vignette],
        time: this.#time % 64, grain: this.#light.grain.value, grain_size: Math.max(1, css * 1.15), warmth: this.#light.warmth.value,
      },
    });

    frame(this.#gpu, (f) => {
      if (moved) f.pass({ target: r.shadow, clear: [0, 0, 0, 1] }, (pass) => {
        pass.draw(r.boardShadow);
        for (const m of meshes) pass.draw(m.shadow);
        if (this.darts.size) pass.draw(r.dartShadow, { instances: this.darts.size });
      });
      f.pass({ target: t.main, clear: [0.004, 0.003, 0.0025, 900] }, (pass) => {
        pass.draw(r.board);
        if (this.darts.size) pass.draw(r.darts, { instances: this.darts.size });
        for (const m of meshes) pass.draw(m.full);
        if (this.#marks) pass.draw(r.holes, { instances: this.#marks });
        pass.draw(r.haze);
        if (shown > 0.004) pass.draw(r.panel);
      });
      r.downs.forEach((d, i) => f.pass(t.down[i], d));
      for (let i = r.ups.length - 1; i >= 0; i--) f.pass(t.up[i], r.ups[i]);
      f.pass(this.#screen, r.present);
    });
  }
  #lampAt = -1;

  dispose(): void {
    clearTimeout(this.#flicker);
    cancelAnimationFrame(this.#pending);
    this.#gpu.dispose();
  }
}
