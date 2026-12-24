// Contacto: cosas chicas que se golpean, se rozan y se quiebran. Nada de tonos puros: una fuerza corta
// (cuánto dura depende de qué tan duro es lo que toca) hace sonar los muchos modos, apagados, de cada madera.
// Funciones puras sobre Float32Array, como las de `synth.ts`.

import { RATE, random } from "./synth.ts";

const TAU = Math.PI * 2;

/** Un modo de vibración: frecuencia, nivel y Q. La madera se apaga pronto: rara vez pasa de 30. */
export type Mode = readonly [freq: number, level: number, q: number];

export const seconds = (s: number) => new Float32Array(Math.floor(s * RATE));

/** Un toque: `ms` de contacto. Los blandos duran más y no tienen agudos. La superficie nunca es lisa, y eso se oye. */
export function touch(out: Float32Array, at: number, ms: number, force: number, rough: number, rand: () => number): void {
  const start = Math.floor(at * RATE);
  const n = Math.max(3, Math.round((ms / 1000) * RATE));
  let grain = 0;
  for (let i = 0; i < n && start + i < out.length; i++) {
    const push = Math.sin((Math.PI * (i + 0.5)) / n) ** 1.5;
    grain += 0.5 * (rand() * 2 - 1 - grain);
    out[start + i] += force * push * (1 + rough * 2.4 * grain);
  }
}

/** Hace sonar un cuerpo con esa fuerza. */
export function ring(force: Float32Array, modes: readonly Mode[]): Float32Array {
  const out = new Float32Array(force.length);
  for (const [freq, level, q] of modes) {
    if (freq > RATE * 0.42) continue;
    const w = (TAU * freq) / RATE;
    const r = Math.exp(-w / (2 * q));
    const [a, b, g] = [2 * r * Math.cos(w), -r * r, level * Math.sin(w)];
    let [y1, y2] = [0, 0];
    for (let i = 0; i < out.length; i++) {
      const y = a * y1 + b * y2 + g * force[i];
      y2 = y1;
      y1 = y;
      out[i] += y;
    }
  }
  return out;
}

/** Tabla gruesa apoyada en sus patas: modos parejos y desordenados. Cada punto de la mesa despierta unos más que otros. */
export function plank(rand: () => number): Mode[] {
  const modes: Mode[] = [];
  let f = 96 + rand() * 26;
  while (f < 4200) {
    // Un palito no pesa nada: lo grave de la tabla apenas se entera.
    const tilt = f < 620 ? (f / 620) ** 1.1 : (620 / f) ** 0.25;
    modes.push([f, tilt * (0.25 + 0.75 * rand()), 9 + 9 * rand()]);
    f += 42 + f * 0.09 + 70 * rand();
  }
  return modes;
}

/** Palito de álamo: barra libre en las dos puntas. La cabeza le pesa de un lado y lo desafina. */
export function stick(rand: () => number, base = 1950): Mode[] {
  const f = base * (0.88 + 0.26 * rand());
  return [1, 2.71, 5.18].flatMap((ratio, i): Mode[] => [
    [f * ratio * (0.97 + 0.06 * rand()), 0.9 / (i + 1), 15 + 7 * rand()],
    [f * ratio * (1.09 + 0.07 * rand()), 0.4 / (i + 1), 11 + 5 * rand()],
  ]);
}

/** Cajita de cartón: hueca y sorda. */
export function carton(rand: () => number): Mode[] {
  return [285, 430, 640, 930, 1350, 1980].map((f, i): Mode => [f * (0.9 + 0.2 * rand()), i ? 0.9 / i ** 0.3 : 0.6, 4 + 2 * rand()]);
}

/** Roce: un reguero de granitos que se enganchan y sueltan. `rate`, cuántos por segundo. */
export function rub(out: Float32Array, from: number, to: number, rate: (k: number) => number, force: (k: number) => number, ms: number, rand: () => number): void {
  let t = from;
  while (t < to) {
    const k = (t - from) / (to - from);
    // Muchos chicos y alguno grande, como en cualquier superficie de verdad.
    touch(out, t, ms * (0.6 + 0.8 * rand()), force(k) * (0.15 + 0.85 * rand() ** 3), 1, rand);
    t += (0.25 + 1.5 * rand()) / rate(k);
  }
}

/** Aire que sopla: ruido suave, sin silbido, que nunca está quieto. `low` y `high` son los cortes. */
export function breath(duration: number, low: number, high: number, level: (t: number) => number, gust: number, rand: () => number): Float32Array {
  const out = seconds(duration);
  const cut = (f: number) => 1 - Math.exp((-TAU * f) / RATE);
  const [kh, kl, kg] = [cut(high), cut(low), cut(18)];
  let [a, b, floor, g1, g2] = [0, 0, 0, 0, 0];
  for (let i = 0; i < out.length; i++) {
    const white = rand() * 2 - 1;
    a += kh * (white - a);
    b += kh * (a - b);
    floor += kl * (b - floor);
    g1 += kg * (rand() * 2 - 1 - g1);
    g2 += kg * (g1 - g2);
    out[i] = (b - floor) * level(i / RATE) * Math.max(0, 1 + gust * g2 * 26);
  }
  return out;
}

export function blend(duration: number, ...parts: readonly (readonly [Float32Array, number, number?])[]): Float32Array {
  const out = seconds(duration);
  for (const [sound, gain, at = 0] of parts) {
    const start = Math.floor(at * RATE);
    for (let i = 0; i < sound.length && start + i < out.length; i++) out[start + i] += sound[i] * gain;
  }
  return out;
}

/** El micrófono estaba cerca pero no pegado: rebotes cortos y opacos del bodegón. */
export function air(x: Float32Array, amount: number, seed: number): Float32Array {
  const rand = random(seed * 613 + 7);
  const out = x.slice();
  let low = 0;
  const dull = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) dull[i] = low += 0.3 * (x[i] - low);
  for (let k = 0; k < 16; k++) {
    const delay = Math.floor((0.0035 + 0.055 * (k / 16) ** 1.3 + 0.004 * rand()) * RATE);
    const gain = amount * (rand() < 0.5 ? -1 : 1) * Math.exp(-k * 0.17);
    for (let i = delay; i < out.length; i++) out[i] += dull[i - delay] * gain;
  }
  return out;
}

/** Pasa por cinta: redondea los picos con algo de armónico par, engorda abajo y pierde el filo de arriba. */
export function tape(x: Float32Array, level: number, drive: number, highs = 7600): Float32Array {
  let top = 1e-6;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const k = 1 - Math.exp((-TAU * highs) / RATE);
  const slow = 1 - Math.exp((-TAU * 24) / RATE);
  const bias = 0.18;
  const zero = Math.tanh(bias);
  let [a, b, dc] = [0, 0, 0];
  const out = new Float32Array(x.length);
  let peak = 1e-6;
  for (let i = 0; i < x.length; i++) {
    const v = Math.tanh((x[i] / top) * drive + bias) - zero;
    a += k * (v - a);
    b += k * (a - b);
    dc += slow * (b - dc);
    out[i] = b - dc;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const fade = Math.min(400, out.length);
  for (let i = 0; i < out.length; i++) out[i] *= (level / peak) * Math.min(1, (out.length - 1 - i) / fade);
  return out;
}
