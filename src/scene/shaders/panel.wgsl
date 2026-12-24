// Donde se anota: una pizarra con marco en el bar nocturno, la hoja de la libreta en el de fútbol.
// Se dibuja en píxeles, justo debajo del HTML, pero con la luz, el brillo y el grano de la escena.
import { hash21, vnoise, fbm, fibers } from "./noise.wgsl";
import { Scene } from "./light.wgsl";

struct Panel {
  rect: vec4f,   // x0, y0, ancho, alto, en píxeles de pantalla
  screen: vec4f, // ancho, alto, píxeles por píxel de CSS, cuánto se ve
  paper: vec4f,  // renglón, dónde empieza, margen, cuánto se corrió el texto
  light: vec4f,  // cuánta luz le llega, y por dónde: de −1 a 1
}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<uniform> panel: Panel;

struct Out { @builtin(position) clip: vec4f, @location(0) p: vec2f }

const REACH = 90.0;

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let c = array<vec2f, 6>(vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0), vec2f(0.0, 0.0), vec2f(1.0, 1.0), vec2f(0.0, 1.0))[i];
  let k = panel.screen.z;
  let at = panel.rect.xy - REACH * k + c * (panel.rect.zw + 2.0 * REACH * k);
  return Out(vec4f(at.x / panel.screen.x * 2.0 - 1.0, 1.0 - at.y / panel.screen.y * 2.0, 0.0, 1.0), (at - panel.rect.xy) / k);
}

fn box(p: vec2f, size: vec2f, r: f32) -> f32 {
  let q = abs(p - size * 0.5) - size * 0.5 + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

/** Luz sobre algo plano y pegado a la pared, que se va apagando lejos de la lámpara. */
fn pool(p: vec2f, size: vec2f) -> vec3f {
  let q = p / size;
  let source = vec2f(panel.light.y * 0.5 + 0.5, panel.light.z * 0.5 + 0.5);
  let d = length((q - source) * vec2f(0.75, 0.85));
  let warm = scene.lamp_color.rgb * panel.light.x * mix(1.0, 0.42, smoothstep(0.1, 1.25, d));
  return warm + scene.ambient.rgb * 0.55 + scene.glows[0].rgb * 0.00005;
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let size = panel.rect.zw / panel.screen.z;
  let p = in.p;
  let paper = scene.ambient.w > 0.5;
  let px = 1.0 / panel.screen.z;
  let light = pool(p, size);

  // La sombra que hace sobre la pared.
  let shade_d = box(p - vec2f(7.0, 16.0), size, 14.0);
  let fallen = exp(-max(shade_d, 0.0) * 0.045) * 0.72 * smoothstep(REACH, 40.0, max(shade_d, 0.0));

  if (!paper) {
    let d = box(p, size, 7.0);
    let on = clamp(0.5 - d / px, 0.0, 1.0);
    let frame_w = 17.0;
    // Marco de listones a inglete, con el canto redondeado.
    let q = abs(p - size * 0.5) - size * 0.5;
    let k = clamp((-d) / frame_w, 0.0, 1.0);
    let upright = q.x > q.y;
    let along = select(p.x, p.y, upright);
    let across = select(p.y, p.x, upright);
    let slope = cos(k * 3.14159) * 0.9;
    let outward = select(vec2f(0.0, sign(p.y - size.y * 0.5)), vec2f(sign(p.x - size.x * 0.5), 0.0), upright);
    let to_light = normalize(vec2f(panel.light.y * size.x * 0.5 - (p.x - size.x * 0.5), panel.light.z * size.y * 0.5 - (p.y - size.y * 0.5)));
    let facing = 0.62 + 0.55 * dot(outward, to_light) * slope;
    let g = fibers(vec2f(along * 0.018, across * 0.34) + select(0.0, 31.0, upright), 4);
    let line = fibers(vec2f(along * 0.03, across * 1.3), 3);
    let wood = mix(vec3f(0.045, 0.018, 0.008), vec3f(0.215, 0.092, 0.036), g) * mix(0.7, 1.15, line);
    let gloss = pow(max(facing, 0.0), 7.0) * 0.10;
    let mitre = 1.0 - 0.45 * (1.0 - smoothstep(0.0, 1.2, abs(q.x - q.y))) * step(-frame_w, max(q.x, q.y));
    var c = (wood * facing + gloss) * mitre;
    // La pizarra: borrada mil veces con el trapo.
    let inner = -d - frame_w;
    let wipe = fibers(vec2f(p.x * 0.004 + p.y * 0.0012, p.y * 0.022 - p.x * 0.006), 4);
    let cloud = fbm(p * 0.009 + 5.0, 4);
    let dust = smoothstep(0.42, 0.85, wipe * 0.62 + cloud * 0.5);
    let grit = vnoise(p * 0.9) * vnoise(p * 0.37 + 9.0);
    var slate = vec3f(0.0125, 0.0150, 0.0142) + vec3f(0.034, 0.036, 0.034) * dust * (0.55 + 0.9 * grit);
    slate *= 0.45 + 0.55 * smoothstep(0.0, 11.0, inner);
    c = mix(c, slate, smoothstep(-px, px, inner));
    let out = c * light * 2.15;
    return vec4f(out * on, max(on, fallen)) * panel.screen.w;
  }

  // La libreta: tapa verde abajo, hoja rayada y espiral arriba.
  let cover_d = box(p + vec2f(7.0, 2.0), size + vec2f(14.0, 9.0), 9.0);
  let sheet_d = box(p, size, 5.0);
  let on_cover = clamp(0.5 - cover_d / px, 0.0, 1.0);
  let on_sheet = clamp(0.5 - sheet_d / px, 0.0, 1.0);
  let felt = vec3f(0.012, 0.046, 0.022) * (0.75 + 0.5 * fibers(p * vec2f(0.2, 0.06), 3));
  let edge_shadow = mix(0.45, 1.0, smoothstep(0.0, 9.0, box(p - vec2f(2.0, 5.0), size, 5.0)));
  let fiber = fbm(p * vec2f(0.11, 0.09), 4) - 0.5;
  var sheet = vec3f(0.800, 0.715, 0.545) * (1.0 + 0.10 * fiber + 0.05 * (vnoise(p * 1.1) - 0.5));
  // Manchas: una de vaso y años de humo en los bordes.
  let stain = abs(length((p - size * vec2f(0.80, 0.86)) * vec2f(1.0, 1.03)) - 47.0 + fbm(p * 0.04, 2) * 5.0);
  sheet *= 1.0 - 0.16 * (1.0 - smoothstep(0.5, 4.5, stain)) * smoothstep(0.30, 0.62, fbm(p * 0.018 + 3.0, 2));
  sheet = mix(sheet, sheet * vec3f(0.86, 0.72, 0.50), smoothstep(34.0, 0.0, -sheet_d) * 0.35);
  let every = panel.paper.x;
  if (every > 1.0) {
    let rule = abs(fract((p.y - panel.paper.y + panel.paper.w) / every + 0.5) - 0.5) * every;
    sheet = mix(sheet, vec3f(0.20, 0.36, 0.52), (1.0 - smoothstep(0.35, 0.35 + px, rule)) * step(panel.paper.y - 2.0, p.y) * 0.27);
  }
  sheet = mix(sheet, vec3f(0.62, 0.10, 0.09), (1.0 - smoothstep(0.45, 0.45 + px, abs(p.x - panel.paper.z))) * 0.5);
  let pitch = 21.0;
  let hx = (fract(p.x / pitch) - 0.5) * pitch;
  let middle = (floor(p.x / pitch) + 0.5) * pitch;
  let row = step(16.0, middle) * step(middle, size.x - 16.0);
  let hole = row * (1.0 - smoothstep(3.0, 3.0 + px, length(vec2f(hx, p.y - 11.0))));
  var c = mix(felt * edge_shadow, sheet, on_sheet * (1.0 - hole));
  // Cada vuelta del espiral, un alambre que sale del agujero y pasa por arriba.
  let wire = length(vec2f(hx, max(abs(p.y - 1.0) - 10.0, 0.0))) - 1.9;
  let ring = row * clamp(0.5 - wire / px, 0.0, 1.0);
  let round = clamp(hx / 1.9, -1.0, 1.0);
  c = mix(c, vec3f(0.34, 0.32, 0.29) * (0.45 + 1.5 * pow(max(1.0 - abs(round + 0.35), 0.0), 3.0)), ring);
  let alpha = max(max(on_cover, on_sheet), ring);
  return vec4f(c * light * 1.42 * alpha, max(alpha, fallen)) * panel.screen.w;
}
