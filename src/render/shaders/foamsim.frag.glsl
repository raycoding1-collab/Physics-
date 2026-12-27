// Foam and small ripples around objects, on a map that follows the camera.
// r = foam, g = ripple height, b = ripple height one step ago.
in vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uShift;      // how far the map moved since the last step, in map units
uniform float uFade;      // foam kept per step
out vec4 oColor;
void main() {
  vec2 uv = vUv + uShift, px = 1.0 / vec2(textureSize(uMap, 0));
  if (any(lessThan(uv, px)) || any(greaterThan(uv, 1.0 - px))) { oColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 c = texture(uMap, uv);
  vec4 l = texture(uMap, uv - vec2(px.x, 0)), r = texture(uMap, uv + vec2(px.x, 0));
  vec4 d = texture(uMap, uv - vec2(0, px.y)), u = texture(uMap, uv + vec2(0, px.y));
  float next = c.g + (c.g - c.b) * 0.988 + 0.1 * (l.g + r.g + d.g + u.g - 4.0 * c.g);
  vec2 e = smoothstep(vec2(0.0), vec2(0.06), uv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - uv);
  float edge = e.x * e.y;
  // Foam spreads a little while it fades.
  float foam = mix(c.r, 0.25 * (l.r + r.r + d.r + u.r), 0.035) * uFade;
  oColor = vec4(min(foam, 1.6) * edge, clamp(next * 0.9975, -0.4, 0.4) * edge, c.g * edge, 1.0);
}
