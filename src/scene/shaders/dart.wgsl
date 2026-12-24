// Los dardos: punta de acero, barril moleteado, caña y plumas del color de cada jugador.
import { hash21, vnoise } from "./noise.wgsl";
import { Scene, Surface, lamp_at, lamp_shadow, shade } from "./light.wgsl";
import { Dart, turned } from "./dart-body.wgsl";

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> darts: array<Dart>;
@group(0) @binding(2) var shadow_map: texture_depth_2d;
@group(0) @binding(3) var shadow_cmp: sampler_comparison;

struct Out {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) part: f32,
  @location(4) @interpolate(flat) id: u32,
}

@vertex fn vs_main(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) part: f32, @builtin(instance_index) id: u32) -> Out {
  let d = darts[id];
  let world = d.pos.xyz + turned(d.quat, position * d.pos.w);
  return Out(scene.view_proj * vec4f(world, 1.0), world, turned(d.quat, normal), uv, part, id);
}

@fragment fn fs_main(in: Out, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let d = darts[in.id];
  let v = normalize(scene.eye.xyz - in.world);
  var n = normalize(in.n);
  if (dot(n, v) < 0.0) { n = -n; }
  let part = i32(in.part + 0.5);
  var f = Surface(vec3f(0.1), 0.3, n, vec3f(0.6), 1.0, 0.0);
  let z = in.uv.y;
  let ang = in.uv.x;
  if (part == 0) {
    f.albedo = vec3f(0.06);
    f.f0 = vec3f(0.62, 0.61, 0.59);
    f.rough = 0.22;
  } else if (part == 1) {
    // Latón con anillos y moleteado cruzado en el agarre.
    let grip = smoothstep(4.0, 4.2, z) * (1.0 - smoothstep(7.1, 7.3, z));
    let rings = sin(z * 26.0);
    let cross_cut = sin(z * 21.0 + ang * 14.0) * sin(z * 21.0 - ang * 14.0);
    let groove = mix(0.0, smoothstep(-0.1, 0.5, max(rings * 0.6, cross_cut)), grip);
    f.albedo = vec3f(0.20, 0.150, 0.075);
    f.f0 = mix(vec3f(0.86, 0.66, 0.34), vec3f(0.40, 0.28, 0.13), groove * 0.8);
    f.rough = mix(0.20, 0.42, grip);
    f.occlusion = 1.0 - 0.55 * groove;
    f.n = normalize(n + vec3f(0.0, 0.0, cos(z * 26.0) * 0.35 * grip));
  } else if (part == 2) {
    f.albedo = vec3f(0.018);
    f.f0 = vec3f(0.05);
    f.rough = 0.35;
  } else {
    // Pluma: el filo claro, una franja y la nervadura.
    let edge = in.uv.x; // 0 contra la caña, 1 en la punta
    var c = d.color.rgb;
    let style = i32(d.color.w + 0.5);
    if (style == 1) { c = mix(c, vec3f(0.78, 0.70, 0.55), step(0.5, fract(z * 0.9 + edge * 0.6))); }
    else if (style == 2) { c = mix(c, vec3f(0.02), smoothstep(0.62, 0.66, edge)); }
    else if (style == 3) { c = mix(c, vec3f(0.78, 0.70, 0.55), smoothstep(0.30, 0.33, edge) * (1.0 - smoothstep(0.48, 0.51, edge))); }
    c = mix(c, c * 0.55, 1.0 - smoothstep(0.0, 0.10, edge));
    f.albedo = c;
    f.f0 = vec3f(0.045);
    f.rough = 0.38;
    f.wrap = 0.5;
  }
  let lit = lamp_shadow(scene, shadow_map, shadow_cmp, in.world, n, in.clip.xy);
  var c = shade(scene, f, in.world, lit);
  // La pluma es un plástico fino: la luz que le pega de atrás se ve de este lado.
  let behind = max(-dot(n, normalize(scene.lamp.xyz - in.world)), 0.0);
  let fill = scene.ambient.rgb + lamp_at(scene, in.world) * 0.10;
  if (part == 3) { c += f.albedo * (lamp_at(scene, in.world) * lit * behind * 0.6 + fill * 1.3); }
  else { c += f.f0 * fill * 0.45 * f.occlusion; }
  c += vec3f(1.0, 0.78, 0.36) * d.more.x * (0.10 + 0.35 * pow(1.0 - max(dot(n, v), 0.0), 2.0));
  return vec4f(c, length(scene.eye.xyz - in.world));
}
