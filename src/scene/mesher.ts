// Constructor de geometría: cajas con el canto matado, torneados, caños y paños.
// Todo va a parar a una sola malla, que se dibuja de una vez.

import { add, cross, normalize, scale, sub, type V3 } from "./math.ts";

/** Lo que entiende `room.wgsl`. */
export const MATERIAL = { plaster: 0, wood: 1, cloth: 2, photo: 3, glass: 4, metal: 5, light: 6, brick: 7, paint: 8, felt: 9, steel: 10, neon: 11, label: 12, knit: 13, tin: 14, beer: 15, plate: 16 } as const;
export type Material = keyof typeof MATERIAL;

/** posición, normal, uv, color, material, ancla */
export const BAR_STRIDE = 13;

export type Rgb = readonly [number, number, number];
export type UvRect = readonly [number, number, number, number]; // u0, v0, u1, v1

export const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) ** 2.2) as unknown as Rgb;
};

const FULL: UvRect = [0, 0, 1, 1];

export class Mesher<K extends string = Material> {
  #kinds: Record<K, number>;
  #vertices: number[] = [];
  #indices: number[] = [];
  #origin: V3 = [0, 0, 0];
  #turn = 0;
  /** −1 y 1 siguen al borde izquierdo y derecho de la pantalla; 0 queda en el centro. Acá no se usa. */
  anchor = 0;

  constructor(kinds: Record<K, number> = MATERIAL as unknown as Record<K, number>) {
    this.#kinds = kinds;
  }

  /** Todo lo que haga `build` queda corrido a `origin` y girado `turn` alrededor del eje vertical. */
  place(origin: V3, turn: number, build: () => void): void {
    const [o, t] = [this.#origin, this.#turn];
    this.#origin = this.#point(origin);
    this.#turn = t + turn;
    build();
    this.#origin = o;
    this.#turn = t;
  }

  #spin(v: V3): V3 {
    const [c, s] = [Math.cos(this.#turn), Math.sin(this.#turn)];
    return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  }
  #point(v: V3): V3 {
    return add(this.#origin, this.#spin(v));
  }

  vertex(p: V3, n: V3, uv: readonly [number, number], tint: Rgb, material: K): number {
    this.#vertices.push(...this.#point(p), ...this.#spin(n), ...uv, ...tint, this.#kinds[material], this.anchor);
    return this.#vertices.length / BAR_STRIDE - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.#indices.push(a, b, c);
  }

  /** Cuatro esquinas: abajo-izquierda, abajo-derecha, arriba-derecha, arriba-izquierda. */
  quad(p: readonly [V3, V3, V3, V3], material: K, tint: Rgb, uv: UvRect = FULL): void {
    const n = normalize(cross(sub(p[1], p[0]), sub(p[3], p[0])));
    const at: [number, number][] = [[uv[0], uv[3]], [uv[2], uv[3]], [uv[2], uv[1]], [uv[0], uv[1]]];
    const v = p.map((q, i) => this.vertex(q, n, at[i], tint, material));
    this.triangle(v[0], v[1], v[2]);
    this.triangle(v[0], v[2], v[3]);
  }

  /** Bloque con los cantos matados: es lo que agarra la luz. En la madera, `uv` corre a lo largo de la veta. */
  box(from: V3, to: V3, material: K, tint: Rgb, bevel = 0.08): void {
    const size = sub(to, from);
    const middle = scale(add(from, to), 0.5);
    const half = scale(size, 0.5);
    const c = Math.min(bevel, ...half.map((h) => h * 0.45));
    const long = size.indexOf(Math.max(...size));
    const seed = this.#vertices.length * 0.0137;
    const uvOf = (p: V3, axis: number): [number, number] => {
      const across = [0, 1, 2].filter((a) => a !== long);
      const other = across.find((a) => a !== axis) ?? across[0];
      return [p[long] + seed * 7, p[other] + seed];
    };
    for (let axis = 0; axis < 3; axis++)
      for (const s of [-1, 1]) {
        const [u, w] = [(axis + 1) % 3, (axis + 2) % 3];
        const n: V3 = [0, 0, 0];
        n[axis] = s;
        const corner = (a: number, b: number): number => {
          const p: V3 = [...middle];
          p[axis] += s * half[axis];
          p[u] += a * (half[u] - c);
          p[w] += b * (half[w] - c);
          return this.vertex(p, n, uvOf(p, axis), tint, material);
        };
        const v = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
        this.triangle(v[0], v[1], v[2]);
        this.triangle(v[0], v[2], v[3]);
        // Chaflán hacia la cara siguiente (cada arista se hace una sola vez).
        for (const t of [-1, 1]) {
          const bn: V3 = [0, 0, 0];
          bn[axis] = s * Math.SQRT1_2;
          bn[u] = t * Math.SQRT1_2;
          const edge = (b: number, on: boolean): number => {
            const p: V3 = [...middle];
            p[axis] += s * (half[axis] - (on ? 0 : c));
            p[u] += t * (half[u] - (on ? c : 0));
            p[w] += b * (half[w] - c);
            return this.vertex(p, bn, uvOf(p, axis), tint, material);
          };
          const e = [edge(-1, true), edge(-1, false), edge(1, false), edge(1, true)];
          this.triangle(e[0], e[1], e[2]);
          this.triangle(e[0], e[2], e[3]);
        }
      }
  }

  /** Bloque de frente redondeado, con el canto suave: plástico inyectado. `uv` va en centímetros desde la esquina de abajo. */
  tablet(from: V3, to: V3, radius: number, bevel: number, material: K, tint: Rgb): void {
    const [cx, cy] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const [hw, hh] = [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2];
    const corners = 6;
    const outline = (inset: number) => {
      const r = Math.max(0.01, radius - inset);
      return [0, 1, 2, 3].flatMap((k) =>
        Array.from({ length: corners + 1 }, (_, i) => {
          const a = (k + i / corners) * (Math.PI / 2);
          const [c, s] = [Math.cos(a), Math.sin(a)];
          const [sx, sy] = [k === 0 || k === 3 ? 1 : -1, k < 2 ? 1 : -1];
          return { x: cx + sx * (hw - inset - r) + c * r, y: cy + sy * (hh - inset - r) + s * r, c, s };
        }),
      );
    };
    const steps = 4;
    const profile = [-1, 1].flatMap((side) => {
      const half = Array.from({ length: steps + 1 }, (_, i) => {
        const a = (i / steps) * (Math.PI / 2);
        return { inset: bevel * (1 - Math.sin(a)), z: (side < 0 ? from[2] : to[2]) - side * bevel * (1 - Math.cos(a)), out: Math.sin(a), nz: side * Math.cos(a) };
      });
      return side < 0 ? half : half.reverse();
    });
    const uv = (x: number, y: number) => [x - from[0], y - from[1]] as const;
    const rings = profile.map(({ inset, z, out, nz }) => outline(inset).map(({ x, y, c, s }) => this.vertex([x, y, z], [c * out, s * out, nz], uv(x, y), tint, material)));
    const n = rings[0].length;
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        this.triangle(rings[i][k], rings[i][j], rings[i + 1][j]);
        this.triangle(rings[i][k], rings[i + 1][j], rings[i + 1][k]);
      }
    for (const [z, nz] of [[from[2], -1], [to[2], 1]] as const) {
      const middle = this.vertex([cx, cy, z], [0, 0, nz], uv(cx, cy), tint, material);
      const rim = outline(bevel).map(({ x, y }) => this.vertex([x, y, z], [0, 0, nz], uv(x, y), tint, material));
      for (let k = 0; k < n; k++) this.triangle(middle, rim[k], rim[(k + 1) % n]);
    }
  }

  /** Torneado alrededor del eje vertical. `profile` son pares radio, altura de abajo hacia arriba. */
  lathe(at: V3, profile: readonly (readonly [number, number])[], material: K, tint: Rgb, sides = 20): void {
    const rows = profile.map(([r, y], i) => {
      const a = profile[Math.max(0, i - 1)];
      const b = profile[Math.min(profile.length - 1, i + 1)];
      const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dr, dy) || 1;
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        return this.vertex([at[0] + c * r, at[1] + y, at[2] + s * r], [(c * dy) / l, -dr / l, (s * dy) / l], [k / sides, i / (profile.length - 1)], tint, material);
      });
    });
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = 0; k < sides; k++) {
        this.triangle(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1]);
        this.triangle(rows[i][k], rows[i + 1][k + 1], rows[i][k + 1]);
      }
  }

  /** Torneado alrededor del eje que sale de la pared. `profile` son pares radio, z, recorridos dejando el material a la derecha. */
  revolve([cx, cy]: readonly [number, number], profile: readonly (readonly [number, number])[], material: K, tint: Rgb, sides = 96): void {
    const rows = profile.map(([r, z], i) => {
      const a = profile[Math.max(0, i - 1)];
      const b = profile[Math.min(profile.length - 1, i + 1)];
      const [dr, dz] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dr, dz) || 1;
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = (k / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        return this.vertex([cx + c * r, cy + s * r, z], [(-c * dz) / l, (-s * dz) / l, dr / l], [t * r, i], tint, material);
      });
    });
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = 0; k < sides; k++) {
        this.triangle(rows[i][k], rows[i + 1][k], rows[i + 1][k + 1]);
        this.triangle(rows[i][k], rows[i + 1][k + 1], rows[i][k + 1]);
      }
  }

  /** Papel pegado a una botella: un tramo de cilindro que mira al frente. `heights` y `angles`, de dónde a dónde. */
  wrap(at: V3, r: number, heights: readonly [number, number], angles: readonly [number, number], material: K, uv: UvRect, sides = 14): void {
    const columns = Array.from({ length: sides + 1 }, (_, k) => {
      const t = k / sides;
      const a = angles[0] + (angles[1] - angles[0]) * t;
      const n: V3 = [Math.sin(a), 0, Math.cos(a)];
      return heights.map((y, i) => this.vertex([at[0] + n[0] * r, at[1] + y, at[2] + n[2] * r], n, [uv[0] + (uv[2] - uv[0]) * t, uv[i ? 1 : 3]], [1, 1, 1], material));
    });
    for (let k = 0; k < sides; k++) {
      this.triangle(columns[k][0], columns[k + 1][0], columns[k + 1][1]);
      this.triangle(columns[k][0], columns[k + 1][1], columns[k][1]);
    }
  }

  sphere(at: V3, r: number, material: K, tint: Rgb, sides = 24): void {
    const steps = Math.ceil(sides / 2);
    this.lathe(at, Array.from({ length: steps + 1 }, (_, i) => [Math.sin((i / steps) * Math.PI) * r, -Math.cos((i / steps) * Math.PI) * r] as const), material, tint, sides);
  }

  /** Caño que sigue una línea de puntos. */
  tube(points: readonly V3[], r: number, material: K, tint: Rgb, sides = 8): void {
    let up: V3 = [0.13, 0.2, 0.97];
    let along = 0;
    const rings = points.map((p, i) => {
      const dir = normalize(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]));
      const side = normalize(cross(dir, up));
      up = normalize(cross(side, dir));
      if (i) along += Math.hypot(...sub(p, points[i - 1]));
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = (k / sides) * Math.PI * 2;
        const n = add(scale(side, Math.cos(t)), scale(up, Math.sin(t)));
        return this.vertex(add(p, scale(n, r)), n, [along, (k / sides) * r * 4], tint, material);
      });
    });
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < sides; k++) {
        this.triangle(rings[i][k], rings[i + 1][k], rings[i + 1][k + 1]);
        this.triangle(rings[i][k], rings[i + 1][k + 1], rings[i][k + 1]);
      }
  }

  /** Paño rectangular ondulado; el contorno lo recorta la transparencia de la imagen. */
  cloth(at: V3, width: number, height: number, uv: UvRect, wave: (u: number, v: number) => number, material: K = "cloth" as K, [nu, nv]: readonly [number, number] = [18, 22]): void {
    const point = (u: number, v: number): V3 => [at[0] + (u - 0.5) * width, at[1] - v * height, at[2] + wave(u, v)];
    const e = 0.02;
    const rows = Array.from({ length: nv + 1 }, (_, j) =>
      Array.from({ length: nu + 1 }, (_, i) => {
        const [u, v] = [i / nu, j / nv];
        const n = normalize(cross(sub(point(u + e, v), point(u - e, v)), sub(point(u, v - e), point(u, v + e))));
        return this.vertex(point(u, v), n, [uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v], [1, 1, 1], material);
      }),
    );
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        this.triangle(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1]);
        this.triangle(rows[j][i], rows[j + 1][i + 1], rows[j][i + 1]);
      }
  }

  /** Agranda lo que haga `make` y lo corre a `at`: así entran los muebles que están en otra escala. */
  scaled(size: number, at: V3, make: () => void): void {
    const from = this.#vertices.length;
    make();
    for (let i = from; i < this.#vertices.length; i += BAR_STRIDE) for (let k = 0; k < 3; k++) this.#vertices[i + k] = this.#vertices[i + k] * size + at[k];
  }

  build(): { vertices: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> } {
    return { vertices: new Float32Array(this.#vertices), indices: new Uint32Array(this.#indices) };
  }
}
