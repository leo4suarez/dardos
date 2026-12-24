// Un dardo: dónde está, cómo está girado y de qué color.
export struct Dart {
  pos: vec4f,    // la punta; w: qué tan presente está
  quat: vec4f,
  color: vec4f,  // plumas; w: modelo
  more: vec4f,   // resalte, semilla
}

export fn turned(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

