// Lo que comparten la diana, los dardos y el bar: cámara, lámpara con su sombra, luces chicas y reflejos.
import { vnoise } from "./noise.wgsl";

export struct Scene {
  view_proj: mat4x4f,
  light_proj: mat4x4f,
  eye: vec4f,        // w: tiempo
  lamp: vec4f,       // dónde está la lámpara; w: cuánta luz da a 60 cm
  aim: vec4f,        // hacia dónde apunta; w: coseno donde termina el cono
  lamp_color: vec4f, // w: coseno donde empieza a apagarse
  ambient: vec4f,    // w: 0 bar nocturno, 1 bar de fútbol
  shadow: vec4f,     // texel, tamaño de la lámpara, muestras para buscar qué tapa y para la penumbra
  points: array<vec4f, 8>, // luces chicas: xyz, y qué tan grandes son
  glows: array<vec4f, 8>,  // su color; w: cuánto se ven reflejadas
  accent: vec4f,     // x: neón o bombillas, y: humo, z: calidez, w: podio
}

const PI = 3.14159265;

export fn ign(p: vec2f) -> f32 {
  return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715))));
}

/** Gira el ángulo áureo: las muestras se reparten en espiral sin calcular senos en cada paso. */
fn next_turn(d: vec2f) -> vec2f {
  return vec2f(d.x * -0.737366696 - d.y * 0.675492676, d.x * 0.675492676 - d.y * 0.737366696);
}

/** Sombra de la lámpara: nítida pegada a lo que la hace y más blanda cuanto más lejos cae. */
export fn lamp_shadow(s: Scene, map: texture_depth_2d, cmp: sampler_comparison, world: vec3f, n: vec3f, pixel: vec2f) -> f32 {
  let q4 = s.light_proj * vec4f(world + n * 0.05, 1.0);
  if (q4.w <= 0.0) { return 1.0; }
  let q = q4.xyz / q4.w;
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.004)) || any(uv > vec2f(0.996)) || q.z > 1.0) { return 1.0; }
  let turn = ign(pixel) * 6.283;
  let start = vec2f(cos(turn), sin(turn));
  let size = 1.0 / s.shadow.x;
  var blocker = 0.0;
  var found = 0.0;
  var dir = start;
  let look = s.shadow.z;
  // La profundidad guardada no es pareja: se la lleva a centímetros para comparar.
  let near = 12.0;
  let far = 420.0;
  let here = near * far / (far - q.z * (far - near));
  for (var i = 0.0; i < look; i += 1.0) {
    let r = sqrt((i + 0.5) / look) * s.shadow.y;
    let at = clamp(vec2i((uv + dir * r) * size), vec2i(0), vec2i(i32(size) - 1));
    let d = textureLoad(map, at, 0);
    let there = near * far / (far - d * (far - near));
    if (there < here - 0.05) { blocker += there; found += 1.0; }
    dir = next_turn(dir);
  }
  if (found < 0.5) { return 1.0; }
  let mean = blocker / found;
  let wide = clamp((here - mean) / mean * s.shadow.y * 3.2, s.shadow.x * 0.9, s.shadow.y);
  var lit = 0.0;
  dir = start;
  let taps = s.shadow.w;
  for (var i = 0.0; i < taps; i += 1.0) {
    let r = sqrt((i + 0.5) / taps) * wide;
    lit += textureSampleCompareLevel(map, cmp, uv + dir * r, q.z - 0.00006);
    dir = next_turn(dir);
  }
  return lit / taps;
}

export struct Surface {
  albedo: vec3f,
  rough: f32,
  n: vec3f,
  f0: vec3f,
  occlusion: f32,
  /** Cuánto se cuela la luz por detrás de lo que mira para otro lado: fibras, paños. */
  wrap: f32,
}

fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l);
  let nl = max(dot(n, l), 0.0);
  let nv = max(dot(n, v), 0.02);
  let nh = max(dot(n, h), 0.0);
  let a = rough * rough;
  let a2 = a * a;
  let d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  let k = (rough + 1.0) * (rough + 1.0) / 8.0;
  let g = 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  let f = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  return d * g * f * nl;
}

/** Cuánta luz de la lámpara llega a un punto, sin contar la sombra. */
export fn lamp_at(s: Scene, world: vec3f) -> vec3f {
  let to = s.lamp.xyz - world;
  let d2 = dot(to, to);
  let cone = smoothstep(s.aim.w, s.lamp_color.w, dot(-to / sqrt(d2), s.aim.xyz));
  return s.lamp_color.rgb * s.lamp.w * 3600.0 / d2 * cone;
}

/** El salón que se refleja en lo que brilla: penumbra, la lámpara y las luces chicas. */
export fn salon(s: Scene, world: vec3f, r: vec3f, rough: f32) -> vec3f {
  let up = smoothstep(-0.6, 1.0, r.y);
  // Del lado de quien tira hay más luz que contra la pared: es lo que dibuja los metales.
  let front = smoothstep(-0.2, 1.0, r.z);
  var c = s.ambient.rgb * mix(0.25, 1.1, up) * mix(0.5, 1.3, front);
  let sharp = mix(260.0, 3.0, sqrt(rough));
  let power = mix(9.0, 0.5, sqrt(rough));
  let lamp = normalize(s.lamp.xyz - world);
  c += s.lamp_color.rgb * s.lamp.w * power * exp((dot(r, lamp) - 1.0) * sharp * 0.5) * 0.55;
  for (var i = 0; i < 8; i++) {
    let glow = s.glows[i];
    if (glow.w <= 0.0) { continue; }
    let to = s.points[i].xyz - world;
    let d2 = dot(to, to);
    c += glow.rgb / (s.points[i].w * s.points[i].w + d2) * glow.w * power * exp((dot(r, to) / sqrt(d2) - 1.0) * sharp * 0.3) * 2.2;
  }
  return c;
}

export fn shade(s: Scene, f: Surface, world: vec3f, shadow: f32) -> vec3f {
  let v = normalize(s.eye.xyz - world);
  let l = normalize(s.lamp.xyz - world);
  let e = lamp_at(s, world) * shadow;
  let nl = max((dot(f.n, l) + f.wrap) / (1.0 + f.wrap), 0.0);
  var out = f.albedo * e * nl;
  out += e * min(ggx(f.n, v, l, f.rough, f.f0), vec3f(8.0));
  let sky = mix(0.45, 1.0, f.n.y * 0.5 + 0.5);
  out += f.albedo * s.ambient.rgb * sky * f.occlusion;
  for (var i = 0; i < 8; i++) {
    let glow = s.glows[i].rgb;
    if (glow.r + glow.g + glow.b <= 0.001) { continue; }
    let to = s.points[i].xyz - world;
    let d2 = dot(to, to);
    let dir = to / sqrt(d2 + 0.0001);
    let size = s.points[i].w;
    let fall = glow / (size * size + d2);
    out += f.albedo * fall * max((dot(f.n, dir) + 0.3) / 1.3, 0.0) * mix(0.6, 1.0, f.occlusion);
    if (f.rough < 0.7) { out += fall * min(ggx(f.n, v, dir, max(f.rough, 0.22), f.f0), vec3f(5.0)); }
  }
  // Lo que refleja: en los mates casi nada.
  let nv = max(dot(f.n, v), 0.0);
  let fresnel = f.f0 + (max(vec3f(1.0 - f.rough), f.f0) - f.f0) * pow(1.0 - nv, 5.0);
  let shiny = 1.0 - smoothstep(0.52, 0.72, f.rough);
  if (shiny > 0.0) { out += salon(s, world, reflect(-v, f.n), f.rough) * fresnel * f.occlusion * mix(0.55, 1.0, shadow) * shiny; }
  return out;
}
