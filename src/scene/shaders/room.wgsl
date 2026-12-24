// Los dos bares: ladrillo, revoque, madera, paño, vidrio, metal, neón y lo que cuelga de la pared.
import { hash21, vnoise, fbm, fibers } from "./noise.wgsl";
import { Scene, Surface, lamp_at, lamp_shadow, shade, salon } from "./light.wgsl";

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var shadow_map: texture_depth_2d;
@group(0) @binding(2) var shadow_cmp: sampler_comparison;
@group(0) @binding(3) var sheet: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;
@group(0) @binding(5) var plate: texture_2d<f32>;

struct Out {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) tint: vec3f,
  @location(4) @interpolate(flat) material: f32,
}

@vertex fn vs_main(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) tint: vec3f,
  @location(4) material: f32,
) -> Out {
  return Out(scene.view_proj * vec4f(position, 1.0), position, normal, uv, tint, material);
}

const BRICK = vec2f(23.0, 7.4);

/** Pared de ladrillo vista de frente. Devuelve la altura, y cuál ladrillo es en `id`. */
fn brick(p: vec2f) -> vec4f {
  let row = floor(p.y / BRICK.y);
  let x = p.x / BRICK.x + 0.5 * (row % 2.0) + hash21(vec2f(row, 3.0)) * 0.12;
  let id = vec2f(floor(x), row);
  let cell = vec2f((fract(x) - 0.5) * BRICK.x, (fract(p.y / BRICK.y) - 0.5) * BRICK.y);
  // Ninguno es igual a otro: el canto está comido y la junta no es pareja.
  let gnaw = (vnoise(p * 0.9) - 0.5) * 0.55 + (vnoise(p * 2.7) - 0.5) * 0.26;
  let q = abs(cell) - (BRICK * 0.5 - vec2f(1.05, 1.0));
  let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - 0.35 + gnaw;
  let body = 1.0 - smoothstep(-0.25, 0.35, d);
  let tilt = (hash21(id + 7.0) - 0.5) * 0.22 + (hash21(id + 19.0) - 0.5) * cell.x * 0.02;
  let rough = fbm(p * 1.7, 3) * 0.22 + vnoise(p * 6.0) * 0.06;
  let h = body * (0.62 + tilt) + mix(vnoise(p * 3.1) * 0.12, rough, body);
  return vec4f(h, body, id);
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let depth = length(scene.eye.xyz - in.world);
  let art = textureSample(sheet, smp, in.uv);
  let name = textureSample(plate, smp, in.uv);
  let px = length(fwidth(in.world.xy)) * 0.72 + 0.0001;
  let m = i32(in.material + 0.5);
  let ink = pow(max(art.rgb, vec3f(0.0)), vec3f(2.2));
  let v = normalize(scene.eye.xyz - in.world);
  var n = normalize(in.n);
  if (dot(n, v) < 0.0) { n = -n; }

  // Lo que da luz.
  if (m == 6) {
    // Opalina: el vidrio lechoso se apaga hacia el borde y arriba, donde entra el casquillo.
    let face = max(dot(n, v), 0.0);
    let body = mix(0.42, 1.0, pow(face, 0.7)) * mix(1.08, 0.72, smoothstep(0.1, 1.0, n.y));
    return vec4f(in.tint * (0.20 + 1.75 * scene.accent.x) * body, depth);
  }
  if (m == 11) {
    let face = max(dot(n, v), 0.0);
    let on = scene.accent.x;
    let hot = mix(in.tint, vec3f(1.0, 0.86, 0.74), pow(face, 3.0) * 0.62);
    return vec4f(hot * (0.05 + 5.2 * on) + vec3f(0.05) * pow(1.0 - face, 3.0), depth);
  }

  var f = Surface(in.tint, 0.8, n, vec3f(0.035), 1.0, 0.0);
  if (m == 0) {
    // Revoque pintado mil veces: manchas de humedad, humo y algún saltado contra el zócalo.
    let p = in.world.xy / 6.0;
    let stain = fbm(p * 0.09 + 5.0, 3);
    let fine = fbm(p * 1.3, 2);
    f.albedo = mix(vec3f(0.55, 0.43, 0.24), vec3f(0.70, 0.60, 0.38), stain * 0.8 + fine * 0.3);
    let chip = smoothstep(0.62, 0.66, fbm(p * 0.42 + 31.0, 3) - 0.018 * (in.world.y / 6.0 + 7.0));
    f.albedo = mix(f.albedo, mix(vec3f(0.36, 0.30, 0.25), vec3f(0.52, 0.42, 0.44), fine), chip);
    // De cerca aparece el fratacho y alguna grieta fina.
    let q = in.world.xy;
    let e = max(0.12, px);
    let near = 1.0 - smoothstep(0.08, 0.5, px);
    let hill = fbm(q * 0.35, 3) + 0.35 * near * vnoise(q * 1.9);
    let hx = fbm((q + vec2f(e, 0.0)) * 0.35, 3) + 0.35 * near * vnoise((q + vec2f(e, 0.0)) * 1.9);
    let hy = fbm((q + vec2f(0.0, e)) * 0.35, 3) + 0.35 * near * vnoise((q + vec2f(0.0, e)) * 1.9);
    f.n = normalize(n - vec3f(hx - hill, hy - hill, 0.0) / e * 0.55);
    let crack = 1.0 - smoothstep(0.0, 0.010 + px * 0.02, abs(fbm(q * 0.06 + 9.0, 4) - 0.52));
    f.albedo *= 1.0 - 0.22 * crack * near;
    f.albedo *= 0.94 + 0.12 * vnoise(q * 7.0);
    f.rough = 0.88;
  } else if (m == 7) {
    let p = in.world.xy;
    let e = max(0.10, px * 0.7);
    let b = brick(p);
    let g = vec2f(brick(p + vec2f(e, 0.0)).x - b.x, brick(p + vec2f(0.0, e)).x - b.x) / e;
    let tone = hash21(b.zw + 3.0);
    let fired = mix(vec3f(0.135, 0.040, 0.022), vec3f(0.300, 0.105, 0.058), tone);
    let burnt = mix(fired, vec3f(0.050, 0.026, 0.022), smoothstep(0.72, 0.95, hash21(b.zw + 51.0)) * 0.85);
    let speck = 0.72 + 0.56 * fbm(p * 1.1 + tone * 30.0, 3);
    let mortar = vec3f(0.175, 0.145, 0.118) * (0.65 + 0.6 * vnoise(p * 2.1));
    f.albedo = mix(mortar, burnt * speck, b.y);
    // Restos de una pintura blanca vieja.
    let lime = smoothstep(0.60, 0.72, fbm(p * 0.045 + 11.0, 4)) * smoothstep(0.35, 0.60, fbm(p * 0.9, 3));
    f.albedo = mix(f.albedo, vec3f(0.42, 0.36, 0.29), lime * 0.42);
    // De lejos los poros miden menos que un píxel: se guardan como aspereza, así no chispean.
    let far = smoothstep(0.05, 0.30, px);
    f.n = normalize(n - vec3f(g * mix(0.95, 0.42, far), 0.0));
    f.occlusion = mix(0.45, 1.0, smoothstep(0.1, 0.7, b.x));
    f.rough = mix(mix(0.92, 0.78, b.y), 0.97, far);
    f.f0 = vec3f(mix(0.030, 0.010, far));
  } else if (m == 1) {
    let g = fibers(in.uv * vec2f(0.22, 2.6), 4);
    let line = fibers(in.uv * vec2f(0.5, 11.0) + 7.0, 3);
    f.albedo = in.tint * mix(0.50, 1.45, g) * mix(0.76, 1.12, line);
    f.rough = 0.36 + 0.22 * line;
    f.f0 = vec3f(0.045);
  } else if (m == 2) {
    if (art.a < 0.5) { discard; }
    let weave = sin(in.uv.x * 4096.0 * 1.4) * sin(in.uv.y * 1792.0 * 1.4);
    f.albedo = ink * (1.0 + 0.05 * weave * (1.0 - smoothstep(0.1, 0.3, px)));
    f.rough = 0.8;
    f.wrap = 0.25;
  } else if (m == 3) {
    f.albedo = ink * 0.94;
    f.rough = 0.17;
    f.f0 = vec3f(0.045);
  } else if (m == 14) {
    // Chapa esmaltada, con óxido donde se saltó.
    let q = in.world.xy;
    let bite = fbm(q * 0.55 + in.tint.r * 90.0, 4);
    let rust = smoothstep(0.66, 0.70, bite + in.tint.g * 0.5);
    f.albedo = mix(ink, mix(vec3f(0.10, 0.035, 0.012), vec3f(0.20, 0.080, 0.028), vnoise(q * 3.0)), rust);
    f.albedo *= 0.88 + 0.2 * fbm(q * 0.2, 2);
    f.rough = mix(0.24, 0.85, rust);
    f.f0 = vec3f(0.05);
    f.n = normalize(n + vec3f((vnoise(q * 0.16) - 0.5) * 0.10, (vnoise(q * 0.16 + 9.0) - 0.5) * 0.10, 0.0));
  } else if (m == 12) {
    if (art.a < 0.5) { discard; }
    f.albedo = ink * 0.92;
    f.rough = 0.6;
  } else if (m == 4) {
    f.rough = 0.08;
    f.f0 = vec3f(0.06);
  } else if (m == 15) {
    // Vidrio con algo adentro: casi no tiene color propio, se lo ve por la luz que lo cruza.
    f.albedo = in.tint * 0.10;
    f.rough = 0.07;
    f.f0 = vec3f(0.045);
  } else if (m == 5) {
    f.albedo = in.tint * 0.12;
    f.f0 = in.tint;
    f.rough = 0.26;
  } else if (m == 10) {
    // Alambre de acero estirado: rayitas a lo largo.
    let drawn = vnoise(vec2f(in.uv.x * 2.0, in.uv.y * 90.0));
    f.albedo = vec3f(0.10);
    f.f0 = in.tint * (0.80 + 0.2 * drawn);
    f.rough = mix(0.30 + 0.08 * drawn, 0.55, smoothstep(0.03, 0.09, px));
  } else if (m == 9) {
    // Paño de billar.
    let q = in.world.xy;
    let near = 1.0 - smoothstep(0.03, 0.12, px);
    let nap = fibers(q * vec2f(5.0, 2.2), 3);
    let weave = (sin(q.x * 38.0) * sin(q.y * 38.0)) * near;
    f.albedo = in.tint * (0.72 + 0.5 * nap + 0.10 * weave) * (0.86 + 0.28 * fbm(q * 0.12, 3));
    // Dardos que no le pegaron a la diana.
    let r = length(q);
    let cell = floor(q * 0.9);
    let at = (cell + 0.2 + 0.6 * vec2f(hash21(cell + 3.0), hash21(cell + 8.0))) / 0.9;
    let hole = step(0.80, hash21(cell + 40.0)) * step(r, 31.0);
    f.albedo *= 1.0 - 0.7 * hole * (1.0 - smoothstep(0.05, 0.08 + px, length(q - at)));
    f.rough = 0.95;
    f.wrap = 0.3;
  } else if (m == 13) {
    // Tejido de bufanda: cada punto es una V.
    if (art.a < 0.5) { discard; }
    let size = vec2f(0.62, 0.50);
    let q = in.uv * in.tint.xy;
    let column = fract(q.x / size.x) - 0.5;
    let stitch = fract(q.y / size.y - abs(column) * 0.9);
    let bump = sin(stitch * 3.14159) * sin((abs(column) * 2.0) * 3.14159);
    let near = 1.0 - smoothstep(0.08, 0.34, px);
    f.albedo = ink * mix(0.86, mix(0.42, 1.12, bump), near);
    f.n = normalize(n + vec3f(sign(column) * (0.5 - abs(abs(column) * 2.0 - 0.5)) * 0.9, (stitch - 0.5) * 0.8, 0.0) * near);
    f.rough = 0.95;
    f.wrap = 0.35;
  } else if (m == 16) {
    // El nombre pintado en el escalón del podio.
    let g = fibers(in.world.xy * vec2f(0.05, 0.9), 4);
    let wood = in.tint * mix(0.55, 1.4, g);
    let chalk = name.a * smoothstep(0.18, 0.42, fbm(in.world.xy * 2.6, 3) + 0.12);
    f.albedo = mix(wood, pow(name.rgb / max(name.a, 0.001), vec3f(2.2)), clamp(chalk, 0.0, 1.0));
    f.rough = 0.5;
  }

  let lit = lamp_shadow(scene, shadow_map, shadow_cmp, in.world, normalize(in.n), in.clip.xy);
  var out = shade(scene, f, in.world, lit);
  if (m == 4 || m == 15) {
    let r = reflect(-v, f.n);
    let rim = pow(1.0 - max(dot(f.n, v), 0.0), 2.0);
    out += in.tint * rim * salon(scene, in.world, normalize(refract(-v, f.n, 0.75) + vec3f(0.0, 0.2, 0.0)), 0.5) * select(1.4, 0.5, m == 15);
    if (m == 15) {
      let thick = max(dot(f.n, v), 0.0);
      let stain = pow(in.tint, vec3f(mix(0.55, 1.35, thick)));
      // La lámpara entra de un lado y se junta del otro.
      let l = normalize(scene.lamp.xyz - in.world);
      let across = clamp(0.5 - 0.75 * dot(f.n.xy, l.xy), 0.0, 1.0);
      var inner = lamp_at(scene, in.world) * lit * (0.05 + 0.95 * pow(across, 4.0) * (1.0 - pow(1.0 - thick, 6.0)));
      for (var i = 0; i < 8; i++) {
        let to = scene.points[i].xyz - in.world;
        let d2 = dot(to, to);
        let side = 0.5 - 0.5 * dot(f.n, to / sqrt(d2 + 0.01));
        inner += scene.glows[i].rgb / (scene.points[i].w * scene.points[i].w + d2) * (0.12 + 0.88 * pow(side, 2.0));
      }
      inner += scene.ambient.rgb * 0.8;
      out += stain * inner * mix(0.55, 1.0, smoothstep(0.0, 0.35, thick));
    }
    out += salon(scene, in.world, r, 0.12) * rim * 0.12;
  }
  // Un alambre de dos píxeles con un brillo muy fuerte deja dientes: de lejos se lo limita.
  if (m == 10) { out = min(out, vec3f(mix(3.0, 0.42, smoothstep(0.02, 0.07, px)))); }
  return vec4f(out, depth);
}
