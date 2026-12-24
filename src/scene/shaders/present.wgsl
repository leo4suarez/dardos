import { hash21, vnoise } from "./noise.wgsl";

struct Present {
  size: vec2f,
  exposure: f32,
  bloom: f32,
  focus: vec4f,  // distancia, rango nítido, fuerza del desenfoque, viñeta
  time: f32,
  grain: f32,      // cantidad de grano, 0 a 1
  grain_size: f32, // píxeles por grano
  warmth: f32,     // −1 fría, 1 cálida
}
@group(0) @binding(0) var<uniform> o: Present;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var half_res: texture_2d<f32>;
@group(0) @binding(3) var quarter_res: texture_2d<f32>;
@group(0) @binding(4) var glow: texture_2d<f32>;
@group(0) @binding(5) var smp: sampler;

fn film(x: vec3f) -> vec3f {
  // ACES ajustado por Stephen Hill, con la curva suavizada en las luces.
  let m1 = mat3x3f(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  let m2 = mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  let v = m1 * x;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(m2 * (a / b), vec3f(0.0), vec3f(1.0));
}

fn soft(t: texture_2d<f32>, uv: vec2f, r: vec2f) -> vec3f {
  var c = textureSampleLevel(t, smp, uv, 0.0).rgb * 2.0;
  for (var i = 0; i < 6; i++) {
    let a = f32(i) * 1.0472;
    c += textureSampleLevel(t, smp, uv + vec2f(cos(a), sin(a)) * r, 0.0).rgb;
  }
  return c / 8.0;
}

/** Grano de emulsión: manchitas blandas de dos tamaños, distintas en cada cuadro. */
fn emulsion(pixel: vec2f, size: f32, frame: f32) -> f32 {
  let jump = vec2f(hash21(vec2f(frame, 3.0)), hash21(vec2f(frame, 9.0))) * 731.0;
  let p = pixel / size + jump;
  let fine = vnoise(p) + vnoise(p * 1.03 + 57.0) - 1.0;
  let coarse = vnoise(p * 0.43 + 19.0) + vnoise(p * 0.45 + 91.0) - 1.0;
  return fine * 0.72 + coarse * 0.42;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let sharp = textureSampleLevel(src, smp, uv, 0.0);
  let texel = 1.0 / o.size;
  var c = sharp.rgb;
  if (o.focus.z > 0.001) {
    // Sólo se desenfoca lo que está más cerca que la pared: ella y la diana van siempre nítidas.
    let depth = min(sharp.a, textureSampleLevel(quarter_res, smp, uv, 0.0).a + 6.0);
    let coc = clamp((o.focus.x - depth - o.focus.y) / o.focus.x * 2.6, 0.0, 1.0) * o.focus.z;
    // Cada desenfoque se calcula sólo donde pesa algo.
    if (coc > 0.02) { c = mix(c, soft(half_res, uv, texel * 3.0 * (0.4 + coc)), smoothstep(0.02, 0.35, coc)); }
    if (coc > 0.35) { c = mix(c, soft(quarter_res, uv, texel * 9.0 * coc), smoothstep(0.35, 1.0, coc)); }
  }
  c = mix(c, textureSampleLevel(glow, smp, uv, 0.0).rgb, o.bloom);
  let q = (uv - 0.5) * vec2f(min(o.size.x / o.size.y, 1.9) * 0.72, 1.0);
  c *= mix(1.0, smoothstep(1.05, 0.18, length(q)), o.focus.w);
  c *= mix(vec3f(1.0), select(vec3f(0.80, 0.96, 1.26), vec3f(1.16, 0.98, 0.72), o.warmth > 0.0), abs(o.warmth));
  c = film(c * o.exposure);
  c = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
  if (o.grain > 0.001) {
    // Doce poses por segundo. Pesa en los medios tonos y casi nada en los blancos, como en el papel.
    let tick = floor(o.time * 12.0);
    let g = emulsion(uv * o.size, o.grain_size, tick);
    let tone = dot(c, vec3f(0.3, 0.59, 0.11));
    let weight = mix(0.55, 1.0, smoothstep(0.0, 0.35, tone)) * mix(1.0, 0.5, smoothstep(0.6, 1.0, tone));
    c = clamp(c + g * weight * o.grain * 0.26 * vec3f(1.05, 1.0, 0.9), vec3f(0.0), vec3f(1.0));
  }
  let grain = hash21(uv * o.size + fract(o.time) * 311.0) + hash21(uv * o.size + 71.0 + fract(o.time) * 173.0) - 1.0;
  return vec4f(c + grain * (1.4 / 255.0), 1.0);
}
