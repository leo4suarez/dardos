// El humo del bar: la luz de la lámpara que se queda en el aire, sumada a lo largo de la mirada.
import { vnoise } from "./noise.wgsl";
import { Scene, ign, lamp_at } from "./light.wgsl";

struct Haze { inverse: mat4x4f, more: vec4f } // more: cuánto, pasos, 0, 0
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<uniform> haze: Haze;

struct Out { @builtin(position) clip: vec4f, @location(0) at: vec2f }

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return Out(vec4f(p, 0.0, 1.0), p);
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let q = haze.inverse * vec4f(in.at, 0.9, 1.0);
  let dir = normalize(q.xyz / q.w - scene.eye.xyz);
  // De 150 cm por delante de la pared hasta la pared.
  let near = min(scene.eye.z, 130.0);
  let start_at = scene.eye.xyz + dir * (near - scene.eye.z) / min(dir.z, -0.05);
  let long = near / max(-dir.z, 0.05);
  let steps = haze.more.y;
  let step_long = long / steps;
  var sum = vec3f(0.0);
  let start = ign(in.clip.xy);
  for (var i = 0.0; i < steps; i += 1.0) {
    let p = start_at + dir * step_long * (i + start);
    let drift = vec2f(scene.eye.w * 0.6, scene.eye.w * -0.35);
    let smoke = vnoise(p.xy * 0.045 + p.z * 0.03 + drift * 0.1) * 0.65 + vnoise(p.xy * 0.12 - p.z * 0.05 - drift * 0.16) * 0.35;
    let gap = scene.lamp.xyz - p;
    let to = normalize(gap);
    let ahead = 0.35 + 0.65 * pow(max(dot(-to, -dir) * 0.5 + 0.5, 0.0), 2.0);
    // Pegado al foco la luz crece sin límite y los pasos la agarran a los saltos: ahí se la aplana.
    sum += lamp_at(scene, p) * (dot(gap, gap) / (dot(gap, gap) + 1600.0)) * ahead * (0.35 + 1.3 * smoke * smoke);
    for (var k = 0; k < 4; k++) {
      let d = scene.points[k].xyz - p;
      sum += scene.glows[k].rgb / (scene.points[k].w * scene.points[k].w + dot(d, d) * 1.4) * 0.55;
    }
  }
  return vec4f(sum * step_long * haze.more.x * 0.00048, 0.0);
}
