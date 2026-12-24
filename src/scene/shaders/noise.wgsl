// Ruido con aritmética entera: da lo mismo en cualquier placa.
export fn hash21(p: vec2f) -> f32 {
  var q = vec2u(vec2i(floor(p))) * vec2u(1597334677u, 3812015801u);
  let n = (q.x ^ q.y) * 1597334677u;
  return f32(n ^ (n >> 15u)) * (1.0 / 4294967296.0);
}

export fn hash22(p: vec2f) -> vec2f {
  return vec2f(hash21(p), hash21(p + vec2f(113.0, 71.0)));
}

export fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  // Las cuatro esquinas de una vez: es `hash21` en cada una, con la mitad de las multiplicaciones.
  let k = vec2u(1597334677u, 3812015801u);
  let q = vec2u(vec2i(i)) * k;
  let r = q + k;
  let n = (vec4u(q.x, r.x, q.x, r.x) ^ vec4u(q.y, q.y, r.y, r.y)) * 1597334677u;
  let h = vec4f(n ^ (n >> vec4u(15u))) * (1.0 / 4294967296.0);
  return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}

export fn fbm(p0: vec2f, octaves: i32) -> f32 {
  var p = p0;
  var sum = 0.0;
  var amp = 0.5;
  var total = 0.0;
  for (var i = 0; i < octaves; i++) {
    sum += amp * vnoise(p);
    total += amp;
    amp *= 0.5;
    p = vec2f(p.x * 1.6 - p.y * 1.2, p.x * 1.2 + p.y * 1.6) + vec2f(17.3, 9.1);
  }
  return sum / total;
}

/** Igual que fbm pero sin girar entre octavas: sirve para fibras, que tienen dirección. */
export fn fibers(p0: vec2f, octaves: i32) -> f32 {
  var p = p0;
  var sum = 0.0;
  var amp = 0.5;
  var total = 0.0;
  for (var i = 0; i < octaves; i++) {
    sum += amp * vnoise(p);
    total += amp;
    amp *= 0.55;
    p = p * vec2f(1.7, 2.1) + vec2f(31.7, 5.3);
  }
  return sum / total;
}
