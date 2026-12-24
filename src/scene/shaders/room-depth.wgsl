struct View { proj: mat4x4f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var sheet: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;

struct Out { @builtin(position) clip: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) material: f32 }

@vertex fn vs_main(@location(0) position: vec3f, @location(1) uv: vec2f, @location(2) material: f32) -> Out {
  return Out(view.proj * vec4f(position, 1.0), uv, material);
}

@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let a = textureSample(sheet, smp, in.uv).a;
  let m = i32(in.material + 0.5);
  // El neón y las lamparitas no tapan la luz.
  if (((m == 2 || m == 13) && a < 0.5) || m == 6 || m == 11) { discard; }
  return vec4f(0.0, 0.0, 0.0, 1.0);
}
