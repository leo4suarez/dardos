// De la diana a la foto y al revés. Una homografía por filas: pasa de centímetros (y hacia arriba) a píxeles.

export type H3 = readonly [number, number, number, number, number, number, number, number, number];
export type P2 = readonly [number, number];

export function project(h: H3, x: number, y: number): [number, number] {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

export function invert3(h: H3): H3 {
  const [a, b, c, d, e, f, g, i, j] = h;
  const m = [e * j - f * i, c * i - b * j, b * f - c * e, f * g - d * j, a * j - c * g, c * d - a * f, d * i - e * g, b * g - a * i, a * e - b * d];
  const det = a * m[0] + b * m[3] + c * m[6];
  return m.map((v) => v / det) as unknown as H3;
}

export function mul3(a: H3, b: H3): H3 {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]);
  return out as unknown as H3;
}

export const scaled = (h: H3, k: number): H3 => [h[0] * k, h[1] * k, h[2] * k, h[3] * k, h[4] * k, h[5] * k, h[6], h[7], h[8]];

/** Gira la diana en su lugar. Positivo, en el sentido del reloj. */
export function spun(h: H3, turn: number): H3 {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return mul3(h, [c, s, 0, -s, c, 0, 0, 0, 1]);
}

/** La homografía que lleva cuatro puntos de la diana a cuatro de la foto. */
export function through(board: readonly P2[], image: readonly P2[]): H3 {
  const rows: number[][] = [];
  board.forEach(([x, y], i) => {
    const [u, v] = image[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let best = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[best][c])) best = r;
    [rows[c], rows[best]] = [rows[best], rows[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = rows[r][c] / rows[c][c];
      for (let j = c; j < 9; j++) rows[r][j] -= k * rows[c][j];
    }
  }
  return [...rows.map((row, i) => row[8] / row[i]), 1] as unknown as H3;
}

export interface Viewpoint {
  /** El punto de la diana que la cámara tiene justo enfrente, en centímetros. */
  foot: P2;
  /** A cuánto está de la pared. */
  distance: number;
}

/** Desde dónde se sacó la foto. El lente se supone de teléfono: el lado largo abarca unos 65 grados. */
export function viewpoint(h: H3, width: number, height: number): Viewpoint {
  const f = Math.max(width, height) * 0.785;
  const k = (r: number, c: number) => (r === 2 ? h[6 + c] : (h[r * 3 + c] - (r === 0 ? width : height) * 0.5 * h[6 + c]) / f);
  const column = (c: number) => [k(0, c), k(1, c), k(2, c)];
  const [r1, r2, t] = [column(0), column(1), column(2)];
  const size = (Math.hypot(...r1) + Math.hypot(...r2)) / 2;
  const [a, b, p] = [r1, r2, t].map((v) => v.map((x) => x / size));
  const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // La cámara, en los ejes de la diana.
  return { foot: [-dot(a, p), -dot(b, p)], distance: Math.abs(dot(n, p)) };
}
