import { Dart, turned } from "./dart-body.wgsl";

struct View { proj: mat4x4f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> darts: array<Dart>;

@vertex fn vs_main(@location(0) position: vec3f, @builtin(instance_index) id: u32) -> @builtin(position) vec4f {
  let d = darts[id];
  return view.proj * vec4f(d.pos.xyz + turned(d.quat, position * d.pos.w), 1.0);
}

@fragment fn fs_main() -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }
