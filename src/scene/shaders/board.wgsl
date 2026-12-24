// La cara de la diana. Todo sale de la distancia a cada borde, así el dibujo no pierde filo por más que se acerque.
import { hash21, hash22, vnoise, fbm } from "./noise.wgsl";
import { Scene, Surface, lamp_shadow, shade } from "./light.wgsl";

struct Look {
  aim: vec4f,             // a qué se apunta: sector (−1 todos), aro, cuánto se prende, 1 si es fuera
  hints: array<vec4f, 3>, // cierre sugerido: sector, aro, cuánto
  face: vec4f,            // z de la cara, pulso, uso, 0
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<uniform> look: Look;
@group(0) @binding(2) var shadow_map: texture_depth_2d;
@group(0) @binding(3) var shadow_cmp: sampler_comparison;
@group(0) @binding(4) var art: texture_2d<f32>;
@group(0) @binding(5) var smp: sampler;

const CUP = 0.68;
const BULL = 1.78;
const TREBLE_IN = 9.7;
const TREBLE_OUT = 10.65;
const DOUBLE_IN = 16.0;
const DOUBLE_OUT = 17.0;
const BOARD = 22.45;

struct Out {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) n: vec3f,
}

@vertex fn vs_main(@location(0) position: vec3f, @location(1) normal: vec3f) -> Out {
  return Out(scene.view_proj * vec4f(position, 1.0), position, normal);
}

/** Aro al que pertenece un radio: 0 centro, 1 veinticinco, 2 simple de adentro, 3 triple, 4 simple de afuera, 5 doble, 6 fuera. */
fn ring_of(r: f32) -> f32 {
  return step(CUP, r) + step(BULL, r) + step(TREBLE_IN, r) + step(TREBLE_OUT, r) + step(DOUBLE_IN, r) + step(DOUBLE_OUT, r);
}

/** Papel apretado y pintado: arrugas largas, granito y hebras. En centímetros. */
fn relief(p: vec2f, fine: f32, cream: f32) -> f32 {
  let warp = vec2f(vnoise(p * 0.7), vnoise(p * 0.7 + 41.0)) * 1.6;
  let long = vnoise(p * 1.1 + warp);
  // Arrugas cortas y salteadas: cada una vive adentro de su mancha y no llega a cerrar un contorno.
  let patchy = smoothstep(0.46, 0.82, vnoise(p * 1.9 + 13.0));
  let crease = 1.0 - abs(2.0 * vnoise(p * vec2f(4.3, 3.1) + warp * 1.7) - 1.0);
  // Machucones chicos, como los que deja la prensa.
  let nick = smoothstep(0.70, 0.95, vnoise(p * 5.6 + 29.0)) - smoothstep(0.74, 0.96, vnoise(p * 8.3 + 57.0)) * 0.6;
  var h = long * 0.030 + pow(crease, 7.0) * 0.012 * patchy * mix(0.6, 1.15, cream) + nick * 0.011;
  h += vnoise(p * 13.0) * 0.0050 + vnoise(p * 19.0) * 0.0042 * fine + vnoise(p * vec2f(47.0, 39.0)) * 0.0022 * fine;
  return h;
}

/** Cobertura de un borde: `d` positivo adentro, `px` lo que mide un píxel. */
fn cover(d: f32, px: f32) -> f32 {
  return clamp(d / px + 0.5, 0.0, 1.0);
}

fn band(r: f32, a: f32, b: f32, px: f32) -> f32 {
  return cover(r - a, px) * cover(b - r, px);
}

/** Si un punto está en la zona marcada, y qué tan cerca de su borde. */
fn marked(mark: vec4f, r: f32, ring: f32, sector: f32) -> f32 {
  if (mark.z <= 0.001) { return 0.0; }
  let same_ring = select(select(0.0, 1.0, abs(ring - mark.y) < 0.5), select(0.0, 1.0, abs(ring - 2.0) < 0.5 || abs(ring - 4.0) < 0.5), mark.y > 6.5);
  let same_sector = select(select(0.0, 1.0, abs(sector - mark.x) < 0.5), 1.0, mark.x < -0.5 || mark.y < 1.5);
  return same_ring * same_sector * mark.z;
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let depth = length(scene.eye.xyz - in.world);
  let p = in.world.xy;
  let r = length(p);
  let px = max(length(fwidth(p)) * 0.72, 0.0004);
  let turn = atan2(p.x, p.y) / 6.2831853 * 20.0 + 0.5;
  let sector = (floor(turn) + 20.0) % 20.0;
  let odd = fract(sector * 0.5) * 2.0; // 0: negro con rojo, como el 20
  // Distancia al alambre más cercano entre sectores.
  let side = min(fract(turn), 1.0 - fract(turn)) * 0.314159 * r;

  let cream = vec3f(0.800, 0.640, 0.400);
  let black = vec3f(0.0185, 0.0160, 0.0150);
  let red = vec3f(0.520, 0.0042, 0.0050);
  let green = vec3f(0.0040, 0.105, 0.0310);

  // Los dos colores de cada zona se mezclan sólo en el píxel del borde.
  let own = clamp(side / px + 0.5, 0.5, 1.0);
  let is_cream = select(1.0 - own, own, odd > 0.5);
  let single = mix(black, cream, is_cream);
  let bright = mix(red, green, is_cream);
  var albedo = black * 0.92;
  let in_play = cover(DOUBLE_OUT - r, px);
  albedo = mix(albedo, single, in_play);
  let colored = band(r, DOUBLE_IN, DOUBLE_OUT, px) + band(r, TREBLE_IN, TREBLE_OUT, px);
  albedo = mix(albedo, bright, clamp(colored, 0.0, 1.0));
  albedo = mix(albedo, green, cover(BULL - r, px));
  albedo = mix(albedo, red, cover(CUP - r, px));
  let creamy = clamp(is_cream * in_play * (1.0 - colored) * (1.0 - cover(BULL - r, px)), 0.0, 1.0);

  // Números y letras: la lámina da la forma y acá se le devuelve el filo.
  let uv = p * vec2f(1.0, -1.0) / (2.0 * BOARD) + 0.5;
  let texel = fwidth(uv.x) * f32(textureDimensions(art).x);
  let ink = textureSample(art, smp, uv);
  let worn = (fbm(p * 7.0, 3) - 0.5) * 0.5;
  let soft = clamp(texel, 0.12, 1.0) * 0.5;
  let letters = smoothstep(0.5 - soft, 0.5 + soft, ink.r) * smoothstep(-0.38, -0.20, worn);
  let reds = smoothstep(0.5 - soft, 0.5 + soft, ink.g) * smoothstep(-0.38, -0.20, worn);
  let flat_face = step(0.7, in.n.z);
  albedo = mix(albedo, cream * 0.98, letters * flat_face * (1.0 - in_play));
  albedo = mix(albedo, red, reds * flat_face * (1.0 - in_play));

  // Tono despintado y hebras de otro color, como el paño apretado.
  let fine = 1.0 - smoothstep(0.010, 0.060, px);
  let cloud = fbm(p * 0.35 + 3.0, 3) - 0.5;
  let fleck = vnoise(p * vec2f(31.0, 27.0)) - 0.5;
  albedo *= 1.0 + cloud * 0.16 + fleck * 0.14 * fine;
  let lint = smoothstep(0.80, 0.92, vnoise(p * 9.0 + 77.0)) * smoothstep(0.55, 0.8, vnoise(p * 23.0));
  albedo += vec3f(0.010, 0.009, 0.008) * lint * (1.0 - creamy);

  var n = normalize(in.n);
  var occlusion = 1.0;
  if (flat_face > 0.5) {
    let e = max(px * 0.8, 0.012);
    let h = relief(p, fine, creamy);
    let grad = vec2f(relief(p + vec2f(e, 0.0), fine, creamy) - h, relief(p + vec2f(0.0, e), fine, creamy) - h) / e;
    let near = 1.0 - smoothstep(0.02, 0.35, px);
    // Los alambres aprietan: cada sector queda apenas inflado.
    let dent_r = min(min(abs(r - DOUBLE_OUT), abs(r - DOUBLE_IN)), min(min(abs(r - TREBLE_OUT), abs(r - TREBLE_IN)), abs(r - BULL)));
    let inside = step(BULL, r) * step(r, 18.0);
    let dent = min(dent_r, mix(9.0, side, inside));
    let press = exp(-dent * 9.0);
    occlusion = 1.0 - 0.55 * exp(-dent * 5.0);
    let out_r = p / max(r, 0.001);
    let across = vec2f(out_r.y, -out_r.x);
    let lean_side = select(-1.0, 1.0, fract(turn) > 0.5) * exp(-side * 9.0) * inside;
    let nearest = select(-1.0, 1.0, fract(r) > 0.5);
    n = normalize(n - vec3f(grad * near * 1.25 - across * lean_side * 0.30, 0.0));
    albedo *= 1.0 - 0.38 * press;
    // El centro rojo está hundido en su copa.
    occlusion *= mix(0.55, 1.0, smoothstep(0.66, 0.30, r) + step(CUP, r));
    if (look.face.z > 0.0) {
      // Agujeritos viejos, más juntos cerca del 20 y del centro.
      for (var k = 0; k < 2; k++) {
        let cell = p * (1.7 + f32(k) * 1.3) + f32(k) * 17.0;
        let id = floor(cell);
        let at = hash22(id + 5.0);
        let close = exp(-length(p - vec2f(0.0, 9.0)) * 0.16) + exp(-r * 0.3) * 0.6;
        let hole = step(1.0 - close * 0.42 * look.face.z, hash21(id + 91.0)) * step(r, 17.5);
        let d = length(fract(cell) - 0.15 - at * 0.7) / (1.7 + f32(k) * 1.3);
        let pit = hole * (1.0 - smoothstep(0.035, 0.060 + px * 0.5, d));
        albedo *= 1.0 - 0.80 * pit;
        n = normalize(n + vec3f(0.0, 0.0, -0.3 * pit));
      }
    }
  } else {
    // El canto, de cartón gris arrollado.
    let around = atan2(p.y, p.x) * BOARD;
    let layers = vnoise(vec2f(in.world.z * 9.0, around * 0.25));
    albedo = mix(vec3f(0.075, 0.062, 0.060), vec3f(0.125, 0.105, 0.102), layers) * (0.75 + 0.5 * fbm(vec2f(around * 0.9, in.world.z * 2.0), 3));
    albedo = mix(black, albedo, smoothstep(0.0, 0.35, look.face.x - in.world.z));
  }

  var f = Surface(albedo, 0.86, n, vec3f(0.028), occlusion, 0.10);
  let lit = lamp_shadow(scene, shadow_map, shadow_cmp, in.world, normalize(in.n), in.clip.xy);
  var c = shade(scene, f, in.world, lit);

  if (flat_face > 0.5) {
    let ring = ring_of(r);
    var on = marked(look.aim, r, ring, sector);
    // Un filo claro adentro del borde: se ve igual sobre crema que sobre negro.
    let edges = min(min(min(abs(r - CUP), abs(r - BULL)), min(abs(r - TREBLE_IN), abs(r - TREBLE_OUT))), min(abs(r - DOUBLE_IN), abs(r - DOUBLE_OUT)));
    let whole = select(side, 9.0, look.aim.x < -0.5 || ring < 1.5);
    let rim = 1.0 - smoothstep(0.10, 0.10 + px * 1.5, min(edges, whole) - 0.05);
    let gold = vec3f(1.0, 0.74, 0.28);
    c = mix(c, c * 1.25 + gold * 0.26, on * 0.85);
    c += gold * rim * on * 0.55;
    for (var i = 0; i < 3; i++) {
      let hint = marked(look.hints[i], r, ring, sector);
      let hrim = 1.0 - smoothstep(0.07, 0.07 + px * 1.5, min(edges, select(side, 9.0, ring < 1.5)) - 0.05);
      let pulse = 0.72 + 0.28 * look.face.y;
      c = mix(c, c * 1.35 + vec3f(1.0, 0.80, 0.40) * 0.16, hint * 0.8 * pulse);
      c += vec3f(1.0, 0.86, 0.52) * hint * hrim * 1.05 * pulse;
    }
  }
  return vec4f(c, depth);
}
