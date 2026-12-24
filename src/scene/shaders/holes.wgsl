// Los agujeros que dejaron los tiros de verdad: uno por dardo guardado.
import { Scene } from "./light.wgsl";

struct View { face: vec4f }
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<uniform> view: View;
@group(0) @binding(2) var<storage, read> marks: array<vec4f>;

struct Out { @builtin(position) clip: vec4f, @location(0) at: vec2f }

@vertex fn vs_main(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32) -> Out {
  let corner = array<vec2f, 6>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0))[i];
  let m = marks[id];
  return Out(scene.view_proj * vec4f(m.xy + corner * 0.13, view.face.x + 0.012, 1.0), corner);
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let r = length(in.at);
  let w = max(fwidth(r), 0.02);
  let pit = 1.0 - smoothstep(0.30 - w, 0.34 + w, r);
  let rim = (1.0 - smoothstep(0.55, 1.0, r)) * 0.35;
  return vec4f(vec3f(0.004, 0.003, 0.003) * pit, max(pit * 0.85, rim));
}
