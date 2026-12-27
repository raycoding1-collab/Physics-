in vec2 vUv;
uniform sampler2D uImage;
out vec4 oColor;
float l(vec2 uv) { return texture(uImage, uv).a; }
void main() {
  vec2 px = 1.0 / vec2(textureSize(uImage, 0));
  vec4 m = texture(uImage, vUv);
  float nw = l(vUv + px * vec2(-0.5, -0.5)), ne = l(vUv + px * vec2(0.5, -0.5));
  float sw = l(vUv + px * vec2(-0.5, 0.5)), se = l(vUv + px * vec2(0.5, 0.5));
  float lo = min(m.a, min(min(nw, ne), min(sw, se))), hi = max(m.a, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.03, hi * 0.1)) { oColor = vec4(m.rgb, 1.0); return; }
  vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
  float k = max((nw + ne + sw + se) * 0.03, 0.008);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + k), -8.0, 8.0) * px;
  vec3 a = 0.5 * (texture(uImage, vUv - dir / 6.0).rgb + texture(uImage, vUv + dir / 6.0).rgb);
  vec4 b1 = texture(uImage, vUv - dir * 0.5), b2 = texture(uImage, vUv + dir * 0.5);
  vec3 b = a * 0.5 + 0.25 * (b1.rgb + b2.rgb);
  float lb = dot(b, vec3(0.299, 0.587, 0.114));
  oColor = vec4(lb < lo || lb > hi ? a : b, 1.0);
}
