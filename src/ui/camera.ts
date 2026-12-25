// Anotar mostrando la diana: con la cámara fija, dardo por dardo, o con una foto de la mano entera.
// Lo que reconoce queda a la vista y se corrige arrastrando antes de anotarlo.

import { hitAt, label, ORDER, R, value, type Hit } from "../app/board.ts";
import { FLIGHTS } from "../scene/darts.ts";
import { Eye } from "../vision/eye.ts";
import type { Frame } from "../vision/frame.ts";
import { invert3, project, through, type H3, type P2 } from "../vision/plane.ts";
import { button, flight, h, icon, toggle } from "./dom.ts";
import { centre } from "./play.ts";

export interface CameraHost {
  /** El lugar que queda para la imagen. */
  free: HTMLElement;
  status: () => { name: string; color: number; left: number; score: string };
  /** Los botones para anotarle a otro. Avisa cuando se eligió. */
  queue: (picked: () => void) => HTMLElement[];
  /** Anota la mano. Con `stay` la cámara sigue prendida para el que viene. */
  score: (hits: Hit[], stay: boolean) => void;
  /** Llegó un dardo. */
  heard: (hit: Hit) => void;
  /** Anotar solo cuando sacan los dardos. */
  hands: { get: () => boolean; set: (on: boolean) => void };
}

type Stage = "inicio" | "buscando" | "vacia" | "mirando" | "foto" | "mano" | "error";

const LONGEST = 1280;
const NS = "http://www.w3.org/2000/svg";
/** Los cuatro puntos para acomodar a mano: el borde de afuera del doble. */
const CORNERS: readonly { at: P2; name: string }[] = [
  { at: [0, R.doubleOut], name: "20" }, { at: [R.doubleOut, 0], name: "6" }, { at: [0, -R.doubleOut], name: "3" }, { at: [-R.doubleOut, 0], name: "11" },
];

/** Los aros y los alambres, en el dibujo de la foto. */
function spider(m: H3): string {
  const go = (x: number, y: number) => project(m, x, y).map((v) => v.toFixed(1)).join(" ");
  const rings = [R.cup, R.bull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map((r) => `M${Array.from({ length: 73 }, (_, i) => go(Math.sin((i / 36) * Math.PI) * r, Math.cos((i / 36) * Math.PI) * r)).join("L")}`);
  const spokes = ORDER.map((_, i) => {
    const [s, c] = [Math.sin(((i + 0.5) / 10) * Math.PI), Math.cos(((i + 0.5) / 10) * Math.PI)];
    return `M${go(s * R.bull, c * R.bull)}L${go(s * R.doubleOut, c * R.doubleOut)}`;
  });
  return [...rings, ...spokes].join("");
}

export class CameraView {
  readonly body = h("div", { class: "view camera" });
  readonly foot = h("div", { class: "foot" });
  readonly #host: CameraHost;
  readonly #eye = new Eye();
  readonly #video = h("video", { playsinline: true, muted: true, autoplay: true });
  readonly #still = h("canvas");
  readonly #drawing = document.createElementNS(NS, "svg");
  readonly #loupe = h("canvas", { class: "loupe", width: 260, height: 260 });
  readonly #glass = h("div", { class: "glass" });
  readonly #lens = h("div", { class: "lens" });
  readonly #say = h("p", { class: "camera-say", role: "status" });
  readonly #grab = document.createElement("canvas");
  readonly #tiny = document.createElement("canvas");
  readonly #sizing = new ResizeObserver(() => this.#fit());

  #stage: Stage = "inicio";
  #stream: MediaStream | null = null;
  #cameras: MediaDeviceInfo[] = [];
  #device = "";
  #size: [number, number] = [4, 3];
  /** El pedazo de imagen que se muestra: x, y, ancho y alto. */
  #crop: readonly [number, number, number, number] = [0, 0, 4, 3];
  #m: H3 | null = null;
  #hits: Hit[] = [];
  #picked = -1;
  #alive = true;
  #busy = false;
  #clock = 0;
  #calm = 0;
  #glance: Uint8ClampedArray | null = null;
  #dirty = false;
  #lost = 0;
  #before: Stage = "inicio";
  #awake: { release: () => Promise<void> } | null = null;

  constructor(host: CameraHost) {
    this.#host = host;
    this.#glass.append(this.#video, this.#still);
    this.#lens.append(this.#glass, this.#drawing, this.#loupe);
    this.#drawing.addEventListener("pointerdown", this.#down);
    this.#drawing.addEventListener("pointermove", this.#move);
    this.#drawing.addEventListener("pointerup", this.#up);
    this.#drawing.addEventListener("pointercancel", this.#up);
  }

  open(): void {
    document.body.append(this.#lens);
    this.#sizing.observe(this.#host.free);
    void this.#eye.recall();
    this.#go("inicio");
  }

  close(): void {
    this.#alive = false;
    this.#halt();
    this.#eye.close();
    this.#sizing.disconnect();
    this.#lens.remove();
  }

  // ---------------------------------------------------------------- pantalla

  #go(stage: Stage): void {
    this.#stage = stage;
    this.#lens.dataset.paso = stage;
    this.#video.toggleAttribute("data-on", this.#stream !== null);
    this.#lens.hidden = stage === "inicio" || stage === "error";
    this.#draw();
    this.#mark();
    this.#fit();
  }

  #file(text: string, className: string): HTMLElement {
    const input = h("input", { type: "file", accept: "image/*", class: "oculto" });
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      input.value = "";
      if (file) void this.#photo(file);
    });
    return h("label", { class: `${className} file` }, input, text);
  }

  #draw(): void {
    const { name, color, left, score } = this.#host.status();
    const who = h("header", { class: "camera-who" }, h("h1", {}, flight(FLIGHTS[color % FLIGHTS.length].css), name), h("p", { class: "note" }, score));
    // Lo reconocido y sin anotar va para quien se elija.
    const others = this.#host.queue(() => { this.#draw(); this.#mark(); });
    const row = h("div", { class: "queue", role: "group", "aria-label": "A quién se le anota" }, ...others);
    if (others.length) who.append(row);
    const tries = this.#tries(left);
    const live = this.#stream !== null;
    const byHand = () => button("Acomodarla a mano", "secondary", () => this.#byHand());
    const text: Record<Stage, string> = {
      inicio: "",
      error: "",
      buscando: live ? "Buscando la diana. Que entre toda, con el 20 arriba." : "Buscando la diana en la foto.",
      vacia: "La encontré. Sacá los dardos y dejá la cámara quieta.",
      mirando: this.#hits.length >= left ? "Mano completa. Si alguno quedó corrido, arrastralo." : this.#hits.length ? "Si alguno quedó corrido, arrastralo." : "Listo: tirá tranquilo, los voy anotando.",
      foto: this.#hits.length ? "Fijate que cada punto esté donde está la punta. Si no, arrastralo." : "No reconocí ningún dardo. Tocá en la foto dónde está cada punta.",
      mano: "Llevá cada punto al borde de afuera del doble de su número.",
    };
    this.#say.textContent = text[this.#stage];

    const total = this.#hits.reduce((n, d) => n + value(d), 0);
    const names = this.#hits.map(label).join(", ");
    const record = (stay: boolean) => button(this.#hits.length ? `Anotar ${names}: ${total}` : stay ? "No entró ninguno: pasar" : "Anotar", "primary", () => this.#record(stay), { disabled: !stay && !this.#hits.length });
    const hands = () => toggle({ label: "Anotar solo cuando saco los dardos", value: this.#host.hands.get(), onChange: (on) => this.#host.hands.set(on) });

    const scenes: Record<Stage, { body: (Node | false)[]; foot: (Node | false)[] }> = {
      inicio: {
        body: [
          h("section", {}, h("h2", {}, "Cámara fija"), h("p", { class: "about" }, "Apoyala a un metro de la diana, un poco de costado o desde abajo, y tirá. Va reconociendo cada dardo cuando se clava.")),
          h("section", {}, h("h2", {}, "Una foto"), h("p", { class: "about" }, "Sacale una a la diana al terminar la mano, con los dardos puestos.")),
          h("p", { class: "note about" }, "A veces le erra: lo que reconoce se puede corregir antes de anotarlo. Las imágenes no salen de este equipo."),
        ],
        foot: [button("Prender la cámara", "primary", () => void this.#start()), this.#file("Usar una foto", "secondary")],
      },
      error: {
        body: [h("p", { class: "about" }, this.#trouble)],
        foot: [button("Probar de nuevo", "primary", () => void this.#start()), this.#file("Usar una foto", "secondary")],
      },
      buscando: { body: [this.#say, live && this.#picker()], foot: [byHand()] },
      vacia: { body: [this.#say, live && this.#picker()], foot: [button("Está vacía, empezar", "primary", () => void this.#learn()), byHand()] },
      mirando: { body: [this.#say, tries, hands()], foot: [record(true), h("div", { class: "links" }, button("Volver a buscar la diana", "quiet", () => this.#again()))] },
      foto: {
        body: [this.#say, tries, !this.#eye.knows && h("div", { class: "lesson" }, h("p", { class: "note about" }, "Si primero le mostrás la diana vacía, reconoce bastante mejor."), this.#teacher())],
        foot: [record(false), h("div", { class: "links" }, this.#file("Otra foto", "quiet"), button("Acomodar la diana", "quiet", () => this.#byHand()))],
      },
      mano: { body: [this.#say], foot: [button("Listo", "primary", () => this.#settled())] },
    };
    const { body, foot } = scenes[this.#stage];
    this.body.replaceChildren(...[who, ...body].filter((n): n is HTMLElement => Boolean(n)));
    centre(row);
    this.foot.replaceChildren(...foot.filter((n): n is HTMLElement => Boolean(n)));
  }

  #trouble = "";

  /** Los dardos reconocidos, como en la mano. Tocando uno se lo puede sacar. */
  #tries(left: number): HTMLElement {
    const slots = Array.from({ length: Math.max(left, this.#hits.length) }, (_, i) => {
      const hit = this.#hits[i];
      if (!hit) return h("li", { class: `slot empty ${i === this.#hits.length ? "next-slot" : ""}` });
      return h("li", { class: "slot" }, h("button", {
        type: "button", "aria-pressed": this.#picked === i ? "true" : "false", "aria-label": `${label(hit)}, vale ${value(hit)}`,
        on: { click: () => { this.#picked = this.#picked === i ? -1 : i; this.#draw(); this.#mark(); } },
      }, h("b", {}, label(hit)), h("i", {}, value(hit))));
    });
    return h("div", { class: "tries" }, h("ol", { class: "hand" }, ...slots), this.#picked >= 0 && button("Sacar este", "quiet", () => {
      this.#hits.splice(this.#picked, 1);
      this.#picked = -1;
      this.#draw();
      this.#mark();
    }));
  }

  #picker(): HTMLElement | false {
    if (this.#cameras.length < 2) return false;
    const select = h("select", { "aria-label": "Qué cámara" }, ...this.#cameras.map((c, i) => h("option", { value: c.deviceId }, c.label || `Cámara ${i + 1}`)));
    select.value = this.#device;
    select.addEventListener("change", () => void this.#start(select.value));
    return h("label", { class: "field" }, h("span", { class: "note" }, "Cámara"), select);
  }

  /** Aprender la diana vacía con otra foto, sin perder la que se está mirando. */
  #teacher(): HTMLElement {
    const input = h("input", { type: "file", accept: "image/*", class: "oculto" });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      this.#say.textContent = "Mirando la diana vacía.";
      const frame = await this.#read(file);
      const found = frame && (await this.#eye.ask({ kind: "find", frame: { ...frame, data: new Uint8ClampedArray(frame.data) }, h: null }));
      if (!frame || !found?.sure || !found.h) {
        this.#say.textContent = "En esa foto no encontré la diana. Probá con otra, de más cerca.";
        return;
      }
      await this.#eye.learn({ kind: "learn", frame, h: found.h });
      await this.#recognise();
    });
    return h("label", { class: "secondary file" }, input, "Mostrarle la diana vacía");
  }

  /** Mientras se busca va la imagen entera; encontrada la diana, sólo ella, lo más grande posible. */
  #fit(): void {
    const [w, tall] = this.#size;
    this.#crop = [0, 0, w, tall];
    if (this.#m && this.#stage !== "buscando") {
      const rim = Array.from({ length: 24 }, (_, i) => project(this.#m!, Math.sin(i * 0.2618) * 25.5, Math.cos(i * 0.2618) * 25.5));
      const [x0, x1] = [Math.max(0, Math.min(...rim.map((p) => p[0]))), Math.min(w, Math.max(...rim.map((p) => p[0])))];
      const [y0, y1] = [Math.max(0, Math.min(...rim.map((p) => p[1]))), Math.min(tall, Math.max(...rim.map((p) => p[1])))];
      if (x1 - x0 > w * 0.1 && y1 - y0 > tall * 0.1) this.#crop = [x0, y0, x1 - x0, y1 - y0];
    }
    const box = this.#host.free.getBoundingClientRect();
    const [x, y, cw, ch] = this.#crop;
    const k = Math.min((box.width - 12) / cw, (box.height - 12) / ch);
    Object.assign(this.#lens.style, { width: `${cw * k}px`, height: `${ch * k}px`, left: `${box.x + (box.width - cw * k) / 2}px`, top: `${box.y + (box.height - ch * k) / 2}px` });
    for (const el of [this.#video, this.#still]) Object.assign(el.style, { width: `${w * k}px`, height: `${tall * k}px`, transform: `translate(${-x * k}px, ${-y * k}px)` });
    this.#drawing.setAttribute("viewBox", `${x} ${y} ${cw} ${ch}`);
    this.#mark();
  }

  /** Píxeles de la imagen por cada píxel de pantalla. */
  get #grain(): number {
    return this.#crop[2] / Math.max(1, this.#lens.clientWidth);
  }

  /** Lo que se dibuja encima: los alambres, los dardos y los puntos de apoyo. */
  #mark(): void {
    const m = this.#m;
    if (!m || this.#lens.hidden) return this.#drawing.replaceChildren();
    const k = this.#grain;
    const tag = (x: number, y: number, text: string, id: string, on: boolean) => {
      const wide = (text.length * 9.5 + 14) * k;
      return `<g class="pin ${on ? "on" : ""}" data-pin="${id}"><circle class="reach" cx="${x}" cy="${y}" r="${22 * k}"/><circle class="ring" cx="${x}" cy="${y}" r="${7 * k}"/><circle class="dot" cx="${x}" cy="${y}" r="${1.8 * k}"/>
        <rect x="${x + 12 * k}" y="${y - 30 * k}" width="${wide}" height="${23 * k}" rx="${5 * k}"/><text x="${x + 12 * k + wide / 2}" y="${y - 13.5 * k}" font-size="${15 * k}">${text}</text></g>`;
    };
    const pins = this.#stage === "mano"
      ? CORNERS.map(({ at, name }, i) => tag(...project(m, ...at), name, `c${i}`, false))
      : this.#stage === "mirando" || this.#stage === "foto" ? this.#hits.map((d, i) => tag(...project(m, d.x, d.y), label(d), `h${i}`, i === this.#picked)) : [];
    this.#drawing.innerHTML = `<path class="spider" d="${spider(m)}" vector-effect="non-scaling-stroke"/>${pins.join("")}`;
  }

  // ---------------------------------------------------------------- imagen

  async #start(device = this.#device): Promise<void> {
    this.#halt();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException("", "NotSupportedError");
      this.#stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...(device ? { deviceId: { exact: device } } : { facingMode: { ideal: "environment" } }), width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (!this.#alive) return this.#halt();
      this.#video.srcObject = this.#stream;
      await this.#video.play();
      this.#device = this.#stream.getVideoTracks()[0]?.getSettings().deviceId ?? "";
      this.#cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    } catch (error) {
      this.#halt();
      if (!this.#alive) return;
      const name = (error as DOMException).name;
      this.#trouble = name === "NotAllowedError" ? "El navegador no tiene permiso para usar la cámara. Dáselo desde el candado de la barra de direcciones."
        : name === "NotFoundError" || name === "OverconstrainedError" ? "No encontré ninguna cámara conectada."
        : name === "NotSupportedError" ? "Para usar la cámara, la página tiene que abrirse con https o en esta misma computadora."
        : "No pude prender la cámara. Fijate que no la esté usando otro programa.";
      return this.#go("error");
    }
    // Que el teléfono apoyado no se apague en la mitad de la partida.
    this.#awake = await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null) ?? null;
    this.#stream.getVideoTracks()[0]?.addEventListener("ended", () => this.#alive && this.#stream && this.#go("inicio"));
    this.#m = null;
    this.#hits = [];
    this.#picked = -1;
    this.#glance = null;
    this.#size = [this.#video.videoWidth || 4, this.#video.videoHeight || 3];
    this.#go("buscando");
    this.#clock = window.setInterval(() => void this.#beat(), 110);
  }

  #halt(): void {
    clearInterval(this.#clock);
    this.#stream?.getTracks().forEach((t) => t.stop());
    this.#stream = null;
    this.#video.srcObject = null;
    void this.#awake?.release().catch(() => {});
    this.#awake = null;
  }

  /** La imagen de ahora, achicada si hace falta. `#size` pasa a ser su medida. */
  #frame(source: CanvasImageSource, width: number, height: number): Frame {
    const k = Math.min(1, LONGEST / Math.max(width, height));
    const [w, tall] = [Math.round(width * k), Math.round(height * k)];
    this.#grab.width = w;
    this.#grab.height = tall;
    const ctx = this.#grab.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0, w, tall);
    return { width: w, height: tall, data: ctx.getImageData(0, 0, w, tall).data };
  }

  #shot(): Frame {
    const frame = this.#frame(this.#video, this.#video.videoWidth, this.#video.videoHeight);
    if (frame.width !== this.#size[0] || frame.height !== this.#size[1]) {
      // Giraron el teléfono: lo que se sabía de antes ya no sirve.
      this.#size = [frame.width, frame.height];
      this.#m = null;
      this.#fit();
    }
    return frame;
  }

  /** Si algo se está moviendo delante de la cámara. */
  #moving(): boolean {
    const [w, tall] = [96, 72];
    this.#tiny.width = w;
    this.#tiny.height = tall;
    const ctx = this.#tiny.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(this.#video, 0, 0, w, tall);
    const now = ctx.getImageData(0, 0, w, tall).data;
    const last = this.#glance;
    this.#glance = now;
    if (!last) return true;
    let changed = 0;
    for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - last[i]) + Math.abs(now[i + 1] - last[i + 1]) + Math.abs(now[i + 2] - last[i + 2]) > 54) changed++;
    return changed > 6;
  }

  async #beat(): Promise<void> {
    if (!this.#stream || this.#video.readyState < 2) return;
    const moving = this.#moving();
    if (moving) [this.#calm, this.#dirty] = [performance.now(), true];
    if (this.#busy) return;
    const still = performance.now() - this.#calm;
    this.#busy = true;
    try {
      if (this.#stage === "buscando" || this.#stage === "vacia") await this.#search();
      // Quieta un rato después de que algo se movió: ahí hay que mirar qué cambió.
      else if (this.#stage === "mirando" && this.#dirty && still > 480 && !this.#drag) await this.#watch();
    } catch (error) {
      console.warn("La cámara no pudo reconocer este cuadro", error);
    } finally {
      this.#busy = false;
    }
  }

  async #search(): Promise<void> {
    const { h: m, sure } = await this.#eye.ask({ kind: "find", frame: this.#shot(), h: this.#m });
    if (!this.#alive || (this.#stage !== "buscando" && this.#stage !== "vacia")) return;
    this.#m = sure ? m : null;
    // Un cuadro borroso no alcanza para decir que se perdió.
    this.#lost = sure ? 0 : this.#lost + 1;
    if (sure && this.#stage === "buscando") this.#go("vacia");
    else if (!sure && this.#stage === "vacia" && this.#lost > 3) this.#go("buscando");
    else if (this.#stage === "vacia") this.#fit();
    else this.#mark();
  }

  async #learn(): Promise<void> {
    if (!this.#m) return this.#go("buscando");
    this.#go("mirando");
    this.#say.textContent = "Mirando cómo es vacía.";
    this.#dirty = false;
    // Si había una cuenta a medias, que termine primero.
    while (this.#busy) await new Promise((done) => setTimeout(done, 40));
    this.#busy = true;
    try {
      const m = this.#m;
      const frame = this.#shot();
      if (!m || !this.#m) return this.#go("buscando");
      await this.#eye.learn({ kind: "learn", frame, h: m });
    } finally {
      this.#busy = false;
    }
    if (this.#alive && this.#stage === "mirando") this.#draw();
  }

  async #watch(): Promise<void> {
    const { left } = this.#host.status();
    this.#dirty = false;
    const frame = this.#shot();
    if (!this.#m) return this.#go("buscando");
    const seen = await this.#eye.ask({ kind: "look", frame, h: this.#m, room: left - this.#hits.length });
    if (!this.#alive || this.#stage !== "mirando") return;
    if (seen.lost) {
      // Alguien adelante, o movieron la cámara: se insiste, y si no aparece se la busca de nuevo.
      this.#dirty = true;
      this.#calm = performance.now();
      if (++this.#lost > 6) this.#say.textContent = "No veo la diana. Si moviste la cámara, volvé a buscarla.";
      return;
    }
    this.#lost = 0;
    if (seen.h.some((v, i) => v !== this.#m![i])) {
      this.#m = seen.h;
      this.#fit();
    }
    if (seen.clear && this.#hits.length && this.#host.hands.get()) return this.#record(true);
    for (const { x, y } of seen.spots) {
      const hit = hitAt(x, y);
      this.#hits.push(hit);
      this.#host.heard(hit);
    }
    this.#draw();
    this.#mark();
  }

  #again(): void {
    this.#m = null;
    this.#hits = [];
    this.#lost = 0;
    this.#go("buscando");
  }

  async #read(file: File): Promise<Frame | null> {
    try {
      const image = await createImageBitmap(file, { imageOrientation: "from-image" });
      const frame = this.#frame(image, image.width, image.height);
      image.close();
      return frame;
    } catch {
      return null;
    }
  }

  async #photo(file: File): Promise<void> {
    this.#halt();
    const frame = await this.#read(file);
    if (!frame) {
      this.#trouble = "No pude abrir esa imagen. Probá con una foto en JPG o PNG.";
      return this.#go("error");
    }
    this.#size = [frame.width, frame.height];
    this.#still.width = frame.width;
    this.#still.height = frame.height;
    this.#still.getContext("2d")!.drawImage(this.#grab, 0, 0);
    this.#m = null;
    this.#hits = [];
    this.#picked = -1;
    this.#go("buscando");
    const { h: m, sure } = await this.#eye.ask({ kind: "find", frame, h: null });
    if (!this.#alive) return;
    this.#m = m;
    if (!sure) return this.#byHand();
    await this.#recognise();
  }

  async #recognise(): Promise<void> {
    if (!this.#m) return;
    const { width, height } = this.#still;
    const { left } = this.#host.status();
    this.#say.textContent = "Buscando los dardos.";
    const { spots } = await this.#eye.ask({ kind: "photo", frame: { width, height, data: this.#still.getContext("2d")!.getImageData(0, 0, width, height).data }, h: this.#m, room: left });
    if (!this.#alive) return;
    this.#hits = spots.map(({ x, y }) => hitAt(x, y));
    this.#picked = -1;
    this.#go("foto");
  }

  #byHand(): void {
    this.#before = this.#stage;
    if (!this.#m) {
      const [w, tall] = this.#size;
      const k = Math.min(w, tall) * 0.36 / R.doubleOut;
      this.#m = [k, 0, w / 2, 0, -k, tall / 2, 0, 0, 1];
    }
    this.#go("mano");
  }

  #settled(): void {
    if (this.#stream) this.#go("vacia");
    else void this.#recognise();
  }

  #record(stay: boolean): void {
    const hits = this.#hits;
    this.#hits = [];
    this.#picked = -1;
    this.#host.score(hits, stay);
    if (this.#alive && stay) {
      this.#draw();
      this.#mark();
    }
  }

  // ---------------------------------------------------------------- corregir con el dedo

  #drag: { id: number; pin: string; dx: number; dy: number } | null = null;

  #point(e: PointerEvent): [number, number] {
    const box = this.#drawing.getBoundingClientRect();
    const [x, y, w, tall] = this.#crop;
    return [x + ((e.clientX - box.x) / box.width) * w, y + ((e.clientY - box.y) / box.height) * tall];
  }

  #place(pin: string): [number, number] {
    const i = Number(pin.slice(1));
    return pin[0] === "c" ? project(this.#m!, ...CORNERS[i].at) : project(this.#m!, this.#hits[i].x, this.#hits[i].y);
  }

  #down = (e: PointerEvent): void => {
    if (!this.#m || this.#drag) return;
    const [x, y] = this.#point(e);
    let pin = (e.target as Element).closest<SVGElement>("[data-pin]")?.dataset.pin;
    if (!pin) {
      if (this.#stage !== "mirando" && this.#stage !== "foto") return;
      const [bx, by] = project(invert3(this.#m), x, y);
      if (Math.hypot(bx, by) > R.board || this.#hits.length >= this.#host.status().left) return;
      this.#hits.push(hitAt(bx, by));
      pin = `h${this.#hits.length - 1}`;
    }
    e.preventDefault();
    const [px, py] = this.#place(pin);
    this.#drag = { id: e.pointerId, pin, dx: px - x, dy: py - y };
    this.#drawing.setPointerCapture(e.pointerId);
    if (pin[0] === "h") this.#picked = Number(pin.slice(1));
    this.#mark();
    this.#magnify(px, py);
  };

  #move = (e: PointerEvent): void => {
    const drag = this.#drag;
    if (!drag || drag.id !== e.pointerId || !this.#m) return;
    const [x, y] = this.#point(e);
    const to: P2 = [x + drag.dx, y + drag.dy];
    const i = Number(drag.pin.slice(1));
    if (drag.pin[0] === "h") this.#hits[i] = hitAt(...project(invert3(this.#m), ...to));
    else {
      const next = through(CORNERS.map((c) => c.at), CORNERS.map((c, j) => (j === i ? to : project(this.#m!, ...c.at))));
      if (next.every(Number.isFinite)) this.#m = next;
    }
    this.#mark();
    this.#magnify(...to);
  };

  #up = (e: PointerEvent): void => {
    if (this.#drag?.id !== e.pointerId) return;
    this.#drag = null;
    this.#picked = -1;
    this.#loupe.classList.remove("on");
    this.#draw();
    this.#mark();
  };

  /** La lupa: el dedo tapa justo lo que hay que ver. */
  #magnify(x: number, y: number): void {
    const side = this.#loupe.width;
    const ctx = this.#loupe.getContext("2d")!;
    const source = this.#stream ? this.#video : this.#still;
    const k = (this.#stream ? this.#video.videoWidth : this.#still.width) / this.#size[0];
    const span = 52 * this.#grain;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(source, (x - span / 2) * k, (y - span / 2) * k, span * k, span * k, 0, 0, side, side);
    ctx.strokeStyle = "#ffd45e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side / 2, side * 0.36); ctx.lineTo(side / 2, side * 0.64);
    ctx.moveTo(side * 0.36, side / 2); ctx.lineTo(side * 0.64, side / 2);
    ctx.stroke();
    const box = this.#lens.getBoundingClientRect();
    const [sx, sy] = [(x - this.#crop[0]) / this.#grain, (y - this.#crop[1]) / this.#grain];
    const above = sy > 150 || box.y + sy > 190;
    this.#loupe.style.transform = `translate(${Math.max(-10, Math.min(box.width - 120, sx - 65))}px, ${above ? sy - 165 : sy + 40}px)`;
    this.#loupe.classList.add("on");
  }
}
