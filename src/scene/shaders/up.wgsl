struct Up { texel: vec2f, mixing: f32 }
@group(0) @binding(0) var<uniform> up: Up;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var below: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  var wide = textureSampleLevel(below, smp, uv, 0.0) * 4.0;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * 1.5708;
    wide += textureSampleLevel(below, smp, uv + vec2f(cos(a), sin(a)) * up.texel, 0.0) * 2.0;
    wide += textureSampleLevel(below, smp, uv + vec2f(cos(a + 0.785), sin(a + 0.785)) * up.texel * 1.414, 0.0);
  }
  return mix(textureSampleLevel(src, smp, uv, 0.0), wide / 16.0, up.mixing);
}
