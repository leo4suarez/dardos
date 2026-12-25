import assert from "node:assert/strict";
import { test } from "node:test";
import { hitAt, label, parseShot, spot, value } from "../src/app/board.ts";
import { checkout } from "../src/app/checkout.ts";
import { DEFAULT_CONFIG, play, replaceDart, turnTo, undo, type Config, type GameData, type GameEvent } from "../src/app/game.ts";
import { statsOf } from "../src/app/stats.ts";

const game = (count: number, config: Partial<Config>, shots: string): GameData => ({
  id: "x", startedAt: "", config: { ...DEFAULT_CONFIG, ...config },
  players: Array.from({ length: count }, (_, i) => ({ id: `${i}`, name: `J${i}`, color: i })),
  // «/» pasa el turno, «@1» se lo da al jugador 1, «+» sigue por los puestos.
  events: shots.trim().split(/\s+/).filter(Boolean).map((s): GameEvent => (s === "/" ? { t: "next" } : s[0] === "@" ? { t: "turno", player: Number(s.slice(1)) } : s === "+" ? { t: "seguir" } : { t: "dart", hit: parseShot(s)! })),
});

test("cada punto cae en su sector", () => {
  assert.equal(label(hitAt(0, 0)), "Centro");
  assert.equal(label(hitAt(1.2, 0)), "25");
  assert.equal(label(hitAt(0, 10)), "T20");
  assert.equal(label(hitAt(0, 16.5)), "D20");
  assert.equal(label(hitAt(16.5, 0)), "D6");
  assert.equal(label(hitAt(0, -10)), "T3");
  assert.equal(label(hitAt(-13, 0)), "11");
  assert.equal(label(hitAt(0, 17.4)), "Fuera");
  for (let n = 1; n <= 20; n++) for (const m of [1, 2, 3] as const) {
    const s = spot(n, m);
    assert.deepEqual([hitAt(s.x, s.y).number, hitAt(s.x, s.y).mult], [n, m]);
  }
});

test("lo que se escribe con el teclado", () => {
  assert.equal(value(parseShot("t20")!), 60);
  assert.equal(value(parseShot("50")!), 50);
  assert.equal(value(parseShot("0")!), 0);
  assert.equal(parseShot("T25"), null);
  assert.equal(parseShot("21"), null);
});

test("501: baja, se pasa y cierra con doble", () => {
  const start = play(game(2, {}, "T20 T20 T20"));
  assert.equal(start.seats[0].score, 321);
  assert.ok(start.turn.closed);
  const bust = play(game(1, { start: 32 }, "16 T20"));
  assert.equal(bust.seats[0].score, 32);
  assert.ok(bust.turn.bust);
  assert.ok(play(game(1, { start: 41 }, "D20")).turn.bust, "dejar 1 es pasarse");
  assert.ok(play(game(1, { start: 20 }, "20")).turn.bust, "cerrar sin doble es pasarse");
  assert.ok(play(game(1, { start: 20, out: "simple" }, "20")).over);
  assert.ok(play(game(1, { start: 60, out: "maestro" }, "T20")).over);
  const won = play(game(2, { start: 40 }, "D20"));
  assert.ok(won.over);
  assert.deepEqual(won.ranking, [0, 1]);
});

test("salida con doble: hasta entonces no cuenta", () => {
  assert.equal(play(game(1, { in: "doble" }, "T20 D10 T20")).seats[0].score, 421);
  // Entrar y pasarse en la misma mano lo deja afuera otra vez.
  const again = play(game(1, { in: "doble", start: 50 }, "D10 T20"));
  assert.deepEqual([again.seats[0].score, again.seats[0].open], [50, false]);
});

test("piernas: vuelve a empezar y arranca el que sigue", () => {
  const s = play(game(2, { start: 40, legs: 2 }, "D20 /"));
  assert.deepEqual([s.leg, s.turn.player, s.seats[0].legs, s.seats[0].score, s.over], [2, 1, 1, 40, false]);
  assert.ok(play(game(2, { start: 40, legs: 2 }, "D20 / 1 / D20")).over);
});

test("seguir por los puestos", () => {
  const won = play(game(3, { start: 40 }, "D20"));
  assert.ok(won.canPlayOn);
  const on = play(game(3, { start: 40 }, "D20 + 1 / D20"));
  assert.ok(on.over && !on.canPlayOn);
  assert.deepEqual(on.ranking, [0, 2, 1]);
  assert.deepEqual(on.seats.map((s) => s.place), [1, 3, 2]);
});

test("cricket: marcas, puntos y cierre", () => {
  const s = play(game(2, { mode: "cricket" }, "T20 20 5 / T20 T19 1"));
  assert.equal(s.seats[0].score, 20);
  assert.equal(s.seats[1].score, 0);
  assert.deepEqual(s.seats[1].marks, [3, 3, 0, 0, 0, 0, 0]);
  const all = "T20 T19 T18 / / T17 T16 T15 / / 50 25";
  assert.ok(play(game(2, { mode: "cricket" }, all)).over);
  // Cerró todo pero va perdiendo: hay que seguir sumando.
  const behind = play(game(2, { mode: "cricket" }, "/ T20 T20 / T20 T19 T18 / / T17 T16 T15 / / 50 25"));
  assert.ok(!behind.over);
});

test("reloj y puntaje", () => {
  assert.equal(play(game(1, { mode: "reloj" }, "1 D2 2")).seats[0].step, 2);
  const s = play(game(2, { mode: "puntaje", rounds: 1 }, "20 20 20 / T20 / "));
  assert.ok(s.over);
  // Empatan en 60 y también en la mejor mano: queda el orden de tiro.
  assert.deepEqual(s.ranking, [0, 1]);
});

test("deshacer y corregir", () => {
  const data = game(2, {}, "20 20 20 /");
  const back = { ...data, events: undo(data) };
  assert.deepEqual([play(back).turn.player, play(back).turn.darts.length], [0, 2]);
  const early = game(2, {}, "20 /");
  assert.deepEqual([play({ ...early, events: undo(early) }).turn.darts.length], [1]);
  const fixed = { ...data, events: data.events.slice(0, 3) };
  assert.equal(play({ ...fixed, events: replaceDart(fixed, 0, parseShot("T20")!) }).seats[0].score, 401);
  assert.equal(play({ ...fixed, events: replaceDart(fixed, 1, null) }).turn.darts.length, 2);
});

/** Quién está tirando, cuántos dardos lleva y cuánto tiene cada uno. */
const now = (data: GameData) => {
  const s = play(data);
  return [s.turn.player, s.turn.darts.length, s.seats.map((seat) => seat.score).join(" ")];
};

test("tira otro antes de tiempo y después vuelve el que estaba", () => {
  // El 2 se adelanta; vuelve el 0, sigue el 1, y al 2 no le toca de nuevo hasta la vuelta que viene.
  assert.deepEqual(now(game(3, {}, "@2 T20 T20 T20 /")), [0, 0, "501 501 321"]);
  assert.deepEqual(now(game(3, {}, "@2 T20 T20 T20 / 20 20 20 / 1 1 1 /")), [0, 0, "441 498 321"]);
  const s = play(game(3, {}, "@2"));
  assert.deepEqual([s.due, s.following], [0, 0]);
  // Quien se adelantó dos manos espera las dos.
  assert.equal(play(game(2, {}, "@1 1 1 1 @1 1 1 1 / 1 1 1 /")).turn.player, 0);
});

test("una mano por la mitad espera a su jugador", () => {
  const paused = game(2, {}, "20 5 @1 T20 T20 T20");
  assert.deepEqual(play(paused).aside.map((t) => [t.player, t.darts.length]), [[0, 2]]);
  const back = { ...paused, events: [...paused.events, { t: "next" } as const] };
  assert.deepEqual(now(back), [0, 2, "476 321"]);
  assert.deepEqual(now({ ...back, events: [...back.events, { t: "dart", hit: parseShot("1")! }] }), [0, 3, "475 321"]);
  // Si se pasa, vuelve a donde estaba antes de su primer dardo.
  assert.deepEqual(now(game(2, { start: 50 }, "20 @1 1 1 1 / T20")), [0, 2, "50 47"]);
  assert.equal(statsOf(paused)[0].darts, 2);
});

test("cricket: lo que ya sumó no se pierde si el otro cierra en el medio", () => {
  const s = play(game(2, { mode: "cricket" }, "T20 20 @1 T20 T19 1 / 5"));
  assert.deepEqual([s.turn.player, s.seats[0].score, s.turn.scored], [0, 20, 20]);
});

test("ir y volver sin tirar no deja rastro", () => {
  const data = game(3, {}, "20");
  const there = { ...data, events: turnTo(data, 2) };
  assert.equal(play(there).turn.player, 2);
  assert.deepEqual(turnTo(there, 0), data.events);
  assert.equal(play({ ...there, events: turnTo(there, 1) }).turn.player, 1);
  assert.equal(turnTo(there, 1).length, 2);
  assert.deepEqual(undo(there), data.events);
});

test("elegir a otro con la mano cerrada, o al empezar otra pierna", () => {
  assert.deepEqual(now(game(3, {}, "1 1 1 @2 20")), [2, 1, "498 501 481"]);
  assert.equal(play(game(3, {}, "1 1 1 @2 20 20 20 /")).turn.player, 1);
  const leg = play(game(3, { start: 40, legs: 2 }, "@1 5 @0 D20 @2 1"));
  assert.deepEqual([leg.leg, leg.turn.player, leg.due, leg.seats[1].score, leg.aside.length], [2, 2, 1, 40, 0]);
});

test("corregir una mano que se cortó en el medio", () => {
  const data = game(2, {}, "20 @1 1 1 1 / 5");
  assert.deepEqual(now({ ...data, events: replaceDart(data, 0, parseShot("T20")!) }), [0, 2, "436 498"]);
  assert.deepEqual(now({ ...data, events: replaceDart(data, 0, null) }), [0, 1, "496 498"]);
});

test("puntaje fuera de orden: termina cuando tiraron todos", () => {
  const early = play(game(2, { mode: "puntaje", rounds: 1 }, "@1 T20 T20 T20"));
  assert.deepEqual([early.over, early.free, early.due], [false, [true, false], 0]);
  assert.ok(play(game(2, { mode: "puntaje", rounds: 1 }, "@1 T20 T20 T20 / 1 1 1")).over);
  // Al que ya tiró todas no se le puede sumar otra.
  assert.equal(play(game(2, { mode: "puntaje", rounds: 1 }, "@1 T20 T20 T20 @1")).turn.closed, true);
});

test("cierres sugeridos", () => {
  const say = (n: number, d = 3) => checkout(n, d, "doble")?.map(label).join(" ") ?? null;
  assert.equal(say(170), "T20 T20 Centro");
  assert.equal(say(40), "D20");
  assert.equal(say(100), "T20 D20");
  assert.equal(say(60), "20 D20");
  assert.equal(say(32), "D16");
  assert.equal(say(50, 1), "Centro");
  assert.equal(say(169), null);
  assert.equal(say(1), null);
  for (let n = 2; n <= 170; n++) {
    const path = checkout(n, 3, "doble");
    if (!path) continue;
    assert.equal(path.reduce((a, s) => a + s.number * s.mult, 0), n);
    assert.equal(path.at(-1)!.mult, 2);
  }
  assert.deepEqual(Array.from({ length: 169 }, (_, i) => i + 2).filter((n) => !checkout(n, 3, "doble")), [159, 162, 163, 165, 166, 168, 169]);
});

test("promedios", () => {
  const [a] = statsOf(game(1, {}, "T20 T20 T20 / 20 /"));
  assert.deepEqual([a.max, a.darts, a.points, a.bestTurn], [1, 6, 200, 180]);
  assert.equal(a.average, 100);
});
