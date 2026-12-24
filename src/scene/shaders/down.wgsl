// Reduce a la mitad con 13 muestras: sin parpadeo en brillos chicos.
struct Down { texel: vec2f, knee: f32 }
@group(0) @binding(0) var<uniform> down: Down;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;

fn tap(uv: vec2f, x: f32, y: f32) -> vec4f {
  let c = textureSampleLevel(src, smp, uv + vec2f(x, y) * down.texel, 0.0);
  return vec4f(min(c.rgb, vec3f(24.0)), c.a);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var c = tap(uv, 0.0, 0.0) * 0.125;
  c += (tap(uv, -1.0, -1.0) + tap(uv, 1.0, -1.0) + tap(uv, -1.0, 1.0) + tap(uv, 1.0, 1.0)) * 0.125;
  c += (tap(uv, -2.0, 0.0) + tap(uv, 2.0, 0.0) + tap(uv, 0.0, -2.0) + tap(uv, 0.0, 2.0)) * 0.0625;
  c += (tap(uv, -2.0, -2.0) + tap(uv, 2.0, -2.0) + tap(uv, -2.0, 2.0) + tap(uv, 2.0, 2.0)) * 0.03125;
  return c;
}
