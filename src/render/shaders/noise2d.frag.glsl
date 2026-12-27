// Tileable noise used across the scene.
// R: soft fractal noise  G: cell noise  B: fine noise  A: foam lace
in vec2 vUv;
out vec4 oColor;

vec2 h2(vec2 p, float per) {
  p = mod(p, per);
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float gnoise(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(c) dot(normalize(h2(i + c, per) - 0.5 + 1e-4), f - c)
  return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), u.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p, float per, int oct) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < oct; i++) { s += a * gnoise(p, per); p *= 2.0; per *= 2.0; a *= 0.5; }
  return s;
}
vec2 cells(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    float d = length(g + h2(i + g, per) - f);
    if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d);
  }
  return vec2(d1, d2);
}
void main() {
  float a = fbm(vUv * 6.0, 6.0, 7);
  float w = 1.0 - (cells(vUv * 8.0, 8.0).x * 0.6 + cells(vUv * 16.0, 16.0).x * 0.3 + cells(vUv * 32.0, 32.0).x * 0.15);
  float f = fbm(vUv * 40.0, 40.0, 4);
  // Lace: thin bright walls between warped cells, at three sizes.
  vec2 q = vUv + 0.035 * vec2(fbm(vUv * 8.0 + 3.0, 8.0, 3), fbm(vUv * 8.0 + 7.0, 8.0, 3));
  vec2 c1 = cells(q * 9.0, 9.0), c2 = cells(q * 21.0, 21.0), c3 = cells(q * 47.0, 47.0);
  float lace = (1.0 - smoothstep(0.0, 0.22, c1.y - c1.x)) * 0.85;
  lace = max(lace, (1.0 - smoothstep(0.0, 0.26, c2.y - c2.x)) * 0.7);
  lace = max(lace, (1.0 - smoothstep(0.0, 0.35, c3.y - c3.x)) * 0.55);
  lace *= 0.75 + 0.6 * a + 0.25;
  oColor = vec4(a * 1.1 + 0.5, w, f * 0.9 + 0.5, clamp(lace, 0.0, 1.0));
}
