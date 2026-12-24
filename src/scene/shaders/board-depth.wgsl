struct View { proj: mat4x4f }
@group(0) @binding(0) var<uniform> view: View;
@vertex fn vs_main(@location(0) position: vec3f) -> @builtin(position) vec4f { return view.proj * vec4f(position, 1.0); }
@fragment fn fs_main() -> @location(0) vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }
