// Instrumentos sintetizados. Nada grabado: cuerda pulsada (Karplus-Strong), bombo y ruidos de fósforo.
// Funciones puras sobre Float32Array: corren en un worker y se pueden probar en Node.

export const RATE = 44100;
const TAU = Math.PI * 2;

export function random(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Mezcla que da la vuelta: lo que se pasa del final cae al principio, y el bucle no se nota. */
export class Bus {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly length: number;
  readonly wrap: boolean;
  constructor(length: number, wrap: boolean) {
    this.length = length;
    this.wrap = wrap;
    this.left = new Float32Array(length);
    this.right = new Float32Array(length);
  }
  add(sound: Float32Array, at: number, gain: number, pan: number): void {
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
    const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
    const start = Math.round(at);
    for (let i = 0; i < sound.length; i++) {
      let j = start + i;
      if (this.wrap) j = ((j % this.length) + this.length) % this.length;
      else if (j < 0 || j >= this.length) continue;
      this.left[j] += sound[i] * l;
      this.right[j] += sound[i] * r;
    }
  }
}

interface Pluck {
  freq: number;
  seconds: number;
  /** Segundos hasta caer 60 dB. */
  decay: number;
  /** 0 apagada, 1 brillante. */
  bright: number;
  /** Punto de pulsación, como fracción de la cuerda. */
  pick: number;
  seed: number;
  /** Segundos en que la mano apaga la cuerda. */
  mute?: number;
}

/** Cuerda de nylon: ruido filtrado dando vueltas en una línea de retardo que se va apagando. */
export function pluck({ freq, seconds, decay, bright, pick, seed, mute }: Pluck): Float32Array {
  const n = Math.floor(seconds * RATE);
  const out = new Float32Array(n);
  const rand = random(seed * 7919 + 13);
  // El filtro del lazo retarda S muestras: se descuentan para que quede afinada.
  const S = 0.5 - bright * 0.28;
  const period = RATE / freq;
  let whole = Math.floor(period - S);
  let frac = period - S - whole;
  if (frac < 0.2) {
    whole -= 1;
    frac += 1;
  }
  const all = (1 - frac) / (1 + frac);
  const line = new Float32Array(whole);

  // Excitación: yema del dedo, no púa. Dos pasabajos y el peine del punto de pulsación.
  const raw = new Float32Array(whole);
  let a = 0;
  let b = 0;
  const k = 0.16 + bright * 0.42;
  for (let i = -64; i < whole; i++) {
    a += k * (rand() * 2 - 1 - a);
    b += k * (a - b);
    if (i >= 0) raw[i] = b;
  }
  const offset = Math.max(1, Math.round(whole * pick));
  let mean = 0;
  for (let i = 0; i < whole; i++) mean += line[i] = raw[i] - 0.92 * raw[(i - offset + whole) % whole];
  mean /= whole;
  let power = 0;
  for (let i = 0; i < whole; i++) power += (line[i] -= mean) ** 2;
  const norm = 0.32 / Math.sqrt(power / whole + 1e-9);

  const loss = 10 ** (-3 / (decay * freq));
  const muted = 10 ** (-3 / (0.07 * freq));
  const muteAt = mute === undefined ? Infinity : Math.floor(mute * RATE);
  let index = 0;
  let previous = 0;
  let apIn = 0;
  let apOut = 0;
  for (let i = 0; i < n; i++) {
    const x = line[index];
    out[i] = x * norm;
    const filtered = (1 - S) * x + S * previous;
    previous = x;
    const y = all * filtered + apIn - all * apOut;
    apIn = filtered;
    apOut = y;
    line[index] = y * (i > muteAt ? muted : loss);
    index = index + 1 === whole ? 0 : index + 1;
  }
  const attack = Math.min(n, 60);
  for (let i = 0; i < attack; i++) out[i] *= i / attack;
  const fade = Math.min(n, 1200);
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return out;
}

/** Bombo legüero: parche grave que baja de altura, más el cuero. */
export function bombo(strength: number, seed: number): Float32Array {
  const n = Math.floor(0.75 * RATE);
  const out = new Float32Array(n);
  const rand = random(seed + 5);
  let phase = 0;
  let phase2 = 0;
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f = 71 + 38 * Math.exp(-t * 26);
    phase += (TAU * f) / RATE;
    phase2 += (TAU * f * 1.59) / RATE;
    low += 0.09 * (rand() * 2 - 1 - low);
    out[i] = strength * (Math.sin(phase) * Math.exp(-t * 7.5) + 0.32 * Math.sin(phase2) * Math.exp(-t * 14) + 2.2 * low * Math.exp(-t * 55)) * Math.min(1, t * 500);
  }
  return out;
}

/** Golpe de aro: madera seca. */
export function rim(strength: number, seed: number): Float32Array {
  return modal([[820, 1, 46], [1480, 0.55, 70], [2350, 0.3, 95], [3900, 0.14, 130]], 0.16, 0.35, strength * 0.62, seed);
}

/** Cuerpo que resuena en varios modos [frecuencia, nivel, apagado] más un chasquido de contacto. */
export function modal(modes: [number, number, number][], seconds: number, click: number, gain: number, seed: number): Float32Array {
  const n = Math.floor(seconds * RATE);
  const out = new Float32Array(n);
  const rand = random(seed + 31);
  const tuned = modes.map(([f, level, damp]) => [f * (0.97 + rand() * 0.06), level * (0.8 + rand() * 0.4), damp, rand() * TAU]);
  let hp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let v = 0;
    for (const [f, level, damp, phase] of tuned) v += level * Math.sin(TAU * f * t + phase) * Math.exp(-t * damp);
    const noise = rand() * 2 - 1;
    hp += 0.35 * (noise - hp);
    v += click * (noise - hp) * Math.exp(-t * 420);
    out[i] = v * gain * Math.min(1, t * 2500);
  }
  return out;
}

/** Banda de ruido con frecuencia y nivel que cambian en el tiempo. */
export function hiss(seconds: number, center: (t: number) => number, q: number, level: (t: number) => number, seed: number): Float32Array {
  const n = Math.floor(seconds * RATE);
  const out = new Float32Array(n);
  const rand = random(seed + 77);
  let low = 0;
  let band = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const f = 2 * Math.sin((Math.PI * Math.min(9500, center(t))) / RATE);
    // Dos vueltas por muestra: estable aun con la banda muy arriba.
    const noise = rand() * 2 - 1;
    for (let j = 0; j < 2; j++) {
      low += f * 0.5 * band;
      band += f * 0.5 * (noise - low - band / q);
    }
    out[i] = band * level(t);
  }
  return out;
}

/** Resonancia de la caja de la guitarra. */
function peak(x: Float32Array, freq: number, q: number, db: number): void {
  const A = 10 ** (db / 40);
  const w = (TAU * freq) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha / A;
  const c = [(1 + alpha * A) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha * A) / a0, (-2 * Math.cos(w)) / a0, (1 - alpha / A) / a0];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let pass = 0; pass < 2; pass++)
    for (let i = pass ? 0 : Math.max(0, x.length - 4000); i < x.length; i++) {
      const y = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
      [x2, x1, y2, y1] = [x1, x[i], y1, y];
      if (pass) x[i] = y;
    }
}

function highCut(x: Float32Array, k: number): void {
  // Llega con la memoria del final, para que el bucle empalme.
  let y = 0;
  for (let i = Math.max(0, x.length - 400); i < x.length; i++) y += k * (x[i] - y);
  for (let i = 0; i < x.length; i++) x[i] = y += k * (x[i] - y);
}

export function guitarBody(bus: Bus): void {
  for (const x of [bus.left, bus.right]) {
    peak(x, 104, 2.2, 4.5);
    peak(x, 205, 2.4, 3.5);
    peak(x, 390, 1.6, 1.5);
    peak(x, 2600, 0.9, 2);
    highCut(x, 0.62);
  }
}

/** Sala chica: cuatro peines y dos pasatodo por canal, dando la vuelta con el bucle. */
export function room(bus: Bus, amount: number): void {
  const wet = [bus.left, bus.right].map((dry, channel) => {
    const out = new Float32Array(bus.length);
    const spread = channel * 23;
    for (const d of [1116, 1277, 1422, 1617].map((v) => Math.round(v * 0.86) + spread)) {
      const line = new Float32Array(d);
      let p = 0;
      let lp = 0;
      const passes = bus.wrap ? 2 : 1;
      for (let pass = 0; pass < passes; pass++)
        for (let i = 0; i < bus.length; i++) {
          const y = line[p];
          lp += 0.55 * (y - lp);
          line[p] = dry[i] * 0.25 + lp * 0.76;
          p = p + 1 === d ? 0 : p + 1;
          if (pass === passes - 1) out[i] += y;
        }
    }
    for (const d of [225 + spread, 341 + spread]) {
      const line = new Float32Array(d);
      let p = 0;
      for (let i = bus.wrap ? -Math.min(bus.length, d * 16) : 0; i < bus.length; i++) {
        const j = i < 0 ? i + bus.length : i;
        const y = line[p];
        const x = out[j];
        line[p] = x + y * 0.5;
        if (i >= 0) out[j] = y - x * 0.5;
        p = p + 1 === d ? 0 : p + 1;
      }
    }
    return out;
  });
  for (let i = 0; i < bus.length; i++) {
    bus.left[i] += wet[0][i] * amount;
    bus.right[i] += wet[1][i] * amount;
  }
}

/** Deja el pico en `level` con una compresión suave. */
export function finish(channels: Float32Array[], level: number, drive = 1.25): void {
  let top = 1e-6;
  for (const x of channels) for (const v of x) top = Math.max(top, Math.abs(v));
  const g = drive / top;
  const k = level / Math.tanh(drive);
  for (const x of channels) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g) * k;
}
