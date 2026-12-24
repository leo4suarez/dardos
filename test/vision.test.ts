// La cámara, probada con la foto real de la diana y con fotos de mentira hechas a partir de ella.

import assert from "node:assert/strict";
import { test } from "node:test";
import { hitAt, label, spot } from "../src/app/board.ts";
import { findDarts, landed, straighten } from "../src/vision/darts.ts";
import { findBoard, followBoard, SURE } from "../src/vision/find.ts";
import type { Frame } from "../src/vision/frame.ts";
import { invert3, project, viewpoint, type H3 } from "../src/vision/plane.ts";
import { PHOTO, shoot, type Scene } from "./simulada.ts";

/** El peor corrimiento entre dos encuadres, en centímetros de diana. */
function apart(a: H3, b: H3): number {
  return Math.max(...[[0, 0], [0, 17], [17, 0], [0, -17], [-17, 0]].map(([x, y]) => {
    const [u, v] = project(invert3(b), ...project(a, x, y));
    return Math.hypot(u - x, v - y);
  }));
}

const SIDE_VIEW: Scene = { width: 1280, height: 720, eye: [38, -22, 78], fov: 62, seed: 5 };
const dart = (number: number, mult: 1 | 2 | 3, dx: number, dy: number, twist: number) => {
  const { x, y } = spot(number, mult);
  return { x: x + dx, y: y + dy, color: [210, 40, 40] as const, lean: [0.03, 0.15] as const, twist };
};
const HAND = [dart(20, 3, 0.4, 0.05, 0.5), dart(6, 1, -0.6, -0.8, 1.1), dart(3, 2, 0.6, 0.1, 0.2)];

test("encuentra la diana en la foto real", () => {
  const found = findBoard(PHOTO)!;
  assert.ok(found.score > 0.9, `parecido ${found.score}`);
  // El centro rojo y el aro del doble, medidos a mano en la foto.
  const [cx, cy] = project(found.h, 0, 0);
  assert.ok(Math.hypot(cx - 554, cy - 532) < 4, `centro en ${cx}, ${cy}`);
  const [, top] = project(found.h, 0, 17);
  assert.ok(Math.abs(top - 194) < 5, `el doble de arriba en ${top}`);
});

test("la encuentra de costado, torcida y con poca luz", () => {
  for (const scene of [SIDE_VIEW, { width: 720, height: 960, eye: [-45, 10, 70], roll: 0.1, light: 0.6, noise: 8, seed: 2 }, { width: 960, height: 720, eye: [5, -40, 62], look: [3, 2], seed: 3 }] satisfies Scene[]) {
    const { frame, h } = shoot(scene);
    const found = findBoard(frame)!;
    assert.ok(found.score >= SURE, `parecido ${found.score}`);
    assert.ok(apart(found.h, h) < 0.25, `corrida ${apart(found.h, h)} cm`);
  }
});

test("la sigue cuando la cámara se mueve un poco", () => {
  const first = findBoard(shoot(SIDE_VIEW).frame)!;
  const { frame, h } = shoot({ ...SIDE_VIEW, eye: [36.5, -21, 77.5], seed: 9 });
  const found = followBoard(frame, first.h);
  assert.ok(apart(found.h, h) < 0.25, `corrida ${apart(found.h, h)} cm`);
});

test("no inventa una diana donde no hay", () => {
  const [width, height] = [640, 480];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([120 + 60 * Math.sin(x * 0.05), 90 + 40 * Math.sin(y * 0.03), 70, 255], (y * width + x) * 4);
  const frame: Frame = { width, height, data };
  assert.ok((findBoard(frame)?.score ?? 0) < SURE);
});

test("con la cámara fija reconoce cada dardo cuando llega, y cuándo los sacaron", () => {
  const { frame: bare } = shoot(SIDE_VIEW);
  const { h } = findBoard(bare)!;
  const view = viewpoint(h, bare.width, bare.height);
  const empty = straighten(bare, h);
  let before = empty;
  HAND.forEach((d, i) => {
    const now = straighten(shoot({ ...SIDE_VIEW, seed: 20 + i, darts: HAND.slice(0, i + 1) }).frame, h);
    const { spots, clear } = landed(now, before, empty, view, 3 - i);
    assert.equal(clear, false);
    assert.equal(spots.length, 1);
    assert.equal(label(hitAt(spots[0].x, spots[0].y)), label(hitAt(d.x, d.y)));
    assert.ok(Math.hypot(spots[0].x - d.x, spots[0].y - d.y) < 0.4);
    before = now;
  });
  // Sacar uno no es un dardo nuevo.
  const one = landed(straighten(shoot({ ...SIDE_VIEW, seed: 31, darts: HAND.slice(0, 2) }).frame, h), before, empty, view, 1);
  assert.deepEqual([one.spots.length, one.clear], [0, false]);
  assert.equal(landed(straighten(shoot({ ...SIDE_VIEW, seed: 32 }).frame, h), before, empty, view, 3).clear, true);
});

test("en una foto suelta reconoce la mano entera, si ya vio la diana vacía", () => {
  const { frame: bare } = shoot({ ...SIDE_VIEW, eye: [30, -26, 84], light: 0.9, seed: 40 });
  const empty = straighten(bare, findBoard(bare)!.h);
  const { frame } = shoot({ ...SIDE_VIEW, seed: 41, darts: HAND });
  const { h } = findBoard(frame)!;
  const spots = findDarts(straighten(frame, h), empty, viewpoint(h, frame.width, frame.height));
  assert.deepEqual(spots.map((s) => label(hitAt(s.x, s.y))).sort(), HAND.map((d) => label(hitAt(d.x, d.y))).sort());
});
