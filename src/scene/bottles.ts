// Tres botellas de whisky, torneadas. La etiqueta mira más o menos al frente.

import type { V3 } from "./math.ts";
import { type Mesher, type Rgb, type UvRect } from "./mesher.ts";



/** Radio y altura, en centímetros. */
const SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [[0.1, 0], [3.5, 0], [3.8, 0.5], [3.8, 15.5], [3.5, 17.4], [2.1, 19.6], [1.5, 21], [1.4, 25.4]],
  [[0.1, 0], [4.0, 0], [4.3, 0.6], [4.35, 11.5], [3.9, 14.6], [2.2, 17], [1.5, 18.6], [1.45, 23.5]],
  [[0.1, 0], [3.2, 0], [3.4, 0.5], [3.4, 18.5], [2.9, 20.6], [1.6, 22.6], [1.35, 24], [1.3, 28]],
];
const PAPER: readonly (readonly [number, number, number])[] = [[3.84, 3.6, 12], [4.38, 2.6, 10.4], [3.44, 4.4, 13.4]];

export function bottleShape(m: Mesher, kind: number, at: V3, glass: Rgb, cap: Rgb, label: UvRect, turn: number): void {
  const shape = SHAPES[kind];
  m.lathe(at, shape, "beer", glass, 30);
  const [r, from, to] = PAPER[kind];
  const half = ((to - from) * 0.82) / r / 2;
  m.wrap(at, r, [from, to], [turn - half, turn + half], "label", label);
  const top = shape[shape.length - 1][1];
  m.lathe([at[0], at[1] + top - 2.4, at[2]], [[1.55, 0], [1.6, 0.1], [1.6, 3.2], [1.4, 3.5], [0.05, 3.5]], "paint", cap, 20);
}
