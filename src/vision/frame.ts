// Una imagen y las dos cosas que miramos de ella: cuánto tira a rojo o a verde, y cuánta luz tiene.
// Funciones puras: corren igual en el navegador y en las pruebas de Node.

/** RGBA, fila por fila, como `ImageData`. */
export interface Frame {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** `hue` va de verde (negativo) a rojo (positivo); `luma`, de 0 a 1. */
export interface Features {
  width: number;
  height: number;
  /** Cuánto hay que multiplicar para volver a la imagen original. */
  scale: number;
  hue: Float32Array;
  luma: Float32Array;
}

/** Achica promediando, así el ruido y los alambres no confunden. */
export function features(frame: Frame, longest: number): Features {
  const scale = Math.max(1, Math.max(frame.width, frame.height) / longest);
  const [width, height] = [Math.floor(frame.width / scale), Math.floor(frame.height / scale)];
  const hue = new Float32Array(width * height);
  const luma = new Float32Array(width * height);
  const { data } = frame;
  for (let y = 0; y < height; y++) {
    const [y0, y1] = [Math.floor(y * scale), Math.max(Math.floor(y * scale) + 1, Math.min(frame.height, Math.floor((y + 1) * scale)))];
    for (let x = 0; x < width; x++) {
      const [x0, x1] = [Math.floor(x * scale), Math.max(Math.floor(x * scale) + 1, Math.min(frame.width, Math.floor((x + 1) * scale)))];
      let [r, g, b] = [0, 0, 0];
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
        const i = (v * frame.width + u) * 4;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
      }
      const n = (y1 - y0) * (x1 - x0) * 255;
      const i = y * width + x;
      // El piso evita que un negro con ruido parezca un color.
      hue[i] = (r - g) / (r + g + b + 0.22 * n);
      luma[i] = (0.3 * r + 0.59 * g + 0.11 * b) / n;
    }
  }
  return { width, height, scale, hue, luma };
}

/** Lee entre píxeles. Afuera de la imagen devuelve NaN. */
export function sample(plane: Float32Array, width: number, height: number, x: number, y: number): number {
  const [u, v] = [x - 0.5, y - 0.5];
  if (!(u >= 0 && v >= 0 && u < width - 1 && v < height - 1)) return NaN;
  const [x0, y0] = [u | 0, v | 0];
  const [a, b] = [u - x0, v - y0];
  const i = y0 * width + x0;
  return (plane[i] * (1 - a) + plane[i + 1] * a) * (1 - b) + (plane[i + width] * (1 - a) + plane[i + width + 1] * a) * b;
}
