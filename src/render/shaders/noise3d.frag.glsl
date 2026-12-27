// One slice of the tileable 3D cloud noise. r: billowy base, g b a: cell noise at rising frequency.
in vec2 vUv;
uniform float uSlice;
out vec4 oColor;
vec3 h3(vec3 p, float per) {
  p = mod(p, per);
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float cell(vec3 p, float per) {
  p *= per;
  vec3 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(x, y, z), r = g + h3(i + g, per) - f;
    d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
float grad(vec3 p, float per) {
  p *= per;
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float v[8];
  for (int n = 0; n < 8; n++) {
    vec3 c = vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1);
    v[n] = dot(h3(i + c, per) * 2.0 - 1.0, f - c);
  }
  return mix(mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y), mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y), u.z);
}
void main() {
  vec3 p = vec3(vUv, uSlice);
  float per = 0.0, a = 0.5, f = 4.0;
  for (int i = 0; i < 4; i++) { per += a * grad(p, f); f *= 2.0; a *= 0.5; }
  per = per * 0.9 + 0.5;
  float w1 = cell(p, 4.0) * 0.625 + cell(p, 8.0) * 0.25 + cell(p, 16.0) * 0.125;
  float w2 = cell(p, 8.0) * 0.625 + cell(p, 16.0) * 0.25 + cell(p, 32.0) * 0.125;
  float w3 = cell(p, 16.0) * 0.7 + cell(p, 32.0) * 0.3;
  float base = clamp(mix(per, 1.0, w1 * 0.55) * 1.25 - 0.32, 0.0, 1.0);
  oColor = vec4(base, w1, w2, w3);
}
