// Los ruidos de la diana, todos calculados: el golpe en el sisal, el alambre, la campana del centro y el final.

import { air, blend, plank, ring, rub, seconds, tape, touch, type Mode } from "./contact.ts";
import { RATE, pluck, random } from "./synth.ts";

export type SoundId = "hit" | "wire" | "wall" | "pull" | "bell" | "bust" | "big" | "win";

/** Fibra apretada sobre madera: sordo, corto y con un poco de cuerpo. */
const thock = (seed: number): Float32Array => {
  const rand = random(seed * 7919);
  const force = seconds(0.32);
  touch(force, 0.001, 1.3 + 0.5 * rand(), 1, 0.5, rand);
  touch(force, 0.0075 + 0.003 * rand(), 0.7, 0.24, 0.6, rand);
  const base = 118 * (0.92 + 0.16 * rand());
  const pad: Mode[] = [1, 1.62, 2.4, 3.35, 4.9].map((k, i) => [base * k, 1 / (1 + i * 0.7), 5 + 2 * rand()]);
  const bite = seconds(0.32);
  rub(bite, 0.001, 0.018, () => 5200, (k) => (1 - k) ** 2 * 0.16, 0.25, rand);
  // La caña del dardo queda temblando.
  const stem: Mode[] = [[690 * (0.94 + 0.12 * rand()), 0.20, 26], [1720, 0.10, 34]];
  return tape(air(blend(0.32, [ring(force, pad), 1], [ring(force, plank(rand)), 0.32], [bite, 0.8], [ring(force, stem), 0.55]), 0.1, seed), 0.82, 1.9, 5600);
};
const wire = (seed: number): Float32Array => {
  const rand = random(seed * 104729);
  const force = seconds(0.7);
  touch(force, 0.001, 0.12, 1, 0.8, rand);
  const steel: Mode[] = [2310, 3480, 5120, 6900].map((f, i) => [f * (0.97 + 0.06 * rand()), 1 / (1 + i), 120 + 60 * rand()]);
  return tape(air(ring(force, steel), 0.1, seed), 0.22, 1.2, 9000);
};
const wall = (seed: number): Float32Array => {
  const rand = random(seed * 15485863);
  const force = seconds(0.4);
  touch(force, 0.001, 0.5, 1, 0.9, rand);
  touch(force, 0.16 + 0.03 * rand(), 0.6, 0.5, 0.9, rand);
  touch(force, 0.25 + 0.03 * rand(), 0.6, 0.22, 0.9, rand);
  return tape(air(blend(0.4, [ring(force, plank(rand)), 1], [force, 0.3]), 0.12, seed), 0.6, 2);
};
const pull = (seed: number): Float32Array => {
  const rand = random(seed * 611953);
  const out = seconds(0.2);
  rub(out, 0, 0.09, (k) => 2600 - 1400 * k, (k) => Math.sin(Math.PI * k) * 0.2, 0.3, rand);
  touch(out, 0.09, 0.9, 0.35, 0.4, rand);
  return tape(air(out, 0.07, seed), 0.36, 1.4, 5200);
};
/** La campana del mostrador. */
const bell = (): Float32Array => {
  const rand = random(77);
  const force = seconds(2.4);
  touch(force, 0.001, 0.2, 1, 0.3, rand);
  return tape(air(ring(force, [[1244, 1, 900], [1251, 0.6, 850], [2980, 0.55, 800], [5120, 0.3, 700], [622, 0.18, 400]]), 0.14, 5), 0.42, 1.1, 9000);
};
const chord = (notes: readonly (readonly [number, number])[], span: number, decay: number, level: number): Float32Array =>
  tape(air(blend(span, ...notes.map(([midi, at], i) => [pluck({ freq: 440 * 2 ** ((midi - 69) / 12), seconds: span - at, decay, bright: 0.55, pick: 0.2, seed: i + 3 }), 1, at] as const)), 0.2, 9), level, 1.3, 7000);

const MAKE: Record<SoundId, () => Float32Array[]> = {
  hit: () => [1, 2, 3, 4, 5].map(thock),
  wire: () => [1, 2, 3].map(wire),
  wall: () => [1, 2].map(wall),
  pull: () => [1, 2, 3].map(pull),
  bell: () => [bell()],
  bust: () => [chord([[52, 0], [51, 0.17]], 1.1, 0.7, 0.42)],
  big: () => [chord([[57, 0], [61, 0.07], [64, 0.14], [69, 0.21]], 1.9, 1.4, 0.5)],
  win: () => [chord([[45, 0], [57, 0.02], [61, 0.12], [64, 0.24], [69, 0.36], [73, 0.52], [76, 0.7], [81, 0.92]], 3.6, 2.6, 0.62)],
};

export class Sounds {
  on: boolean;
  #ctx: AudioContext | null = null;
  #bank = new Map<SoundId, AudioBuffer[]>();
  #out: GainNode | null = null;

  constructor(on: boolean) {
    this.on = on;
    // Los navegadores no dejan sonar nada hasta el primer toque.
    const wake = () => {
      this.#start();
      if (this.#ctx && this.#ctx.state !== "running" && !document.hidden) void this.#ctx.resume().catch(() => {});
    };
    for (const type of ["pointerup", "touchend", "keydown"]) addEventListener(type, wake, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => document.hidden && void this.#ctx?.suspend());
  }

  #start(): void {
    if (this.#ctx || !this.on) return;
    const ctx = (this.#ctx = new AudioContext({ latencyHint: "interactive" }));
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 8;
    this.#out = ctx.createGain();
    this.#out.connect(limiter).connect(ctx.destination);
    // De a uno por cuadro, para no trabar la diana.
    const ids = Object.keys(MAKE) as SoundId[];
    const next = () => {
      const id = ids.shift();
      if (!id) return;
      this.#bank.set(id, MAKE[id]().map((data) => {
        const buffer = ctx.createBuffer(1, data.length, RATE);
        buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
        return buffer;
      }));
      setTimeout(next, 16);
    };
    next();
  }

  play(id: SoundId, gain = 1, pan = 0): void {
    const [ctx, takes] = [this.#ctx, this.#bank.get(id)];
    if (!this.on || !ctx || !takes || !this.#out || ctx.state !== "running") return;
    const source = ctx.createBufferSource();
    source.buffer = takes[Math.floor(Math.random() * takes.length)];
    source.playbackRate.value = id === "hit" || id === "pull" ? 0.94 + Math.random() * 0.12 : 1;
    const level = ctx.createGain();
    level.gain.value = gain;
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    source.connect(level).connect(side).connect(this.#out);
    source.start();
  }
}
