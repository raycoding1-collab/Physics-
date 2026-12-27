#include "common.glsl"
#include "lit.glsl"
in vec3 vPos;
uniform sampler2D uHeight;
uniform float uTerrainSize;
uniform float uWaterLine;    // how far the sea currently reaches up the beach
out vec4 oColor;

float hAt(ivec2 p) { return texelFetch(uHeight, clamp(p, ivec2(0), textureSize(uHeight, 0) - 1), 0).r; }
vec3 normalAt(vec2 xz) {
  vec2 n = vec2(textureSize(uHeight, 0) - 1);
  vec2 g = (xz / uTerrainSize + 0.5) * n;
  ivec2 i = ivec2(floor(g));
  vec2 f = fract(g);
  vec2 s = vec2(0.0);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    ivec2 p = i + ivec2(x, y);
    float w = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y);
    s += w * vec2(hAt(p - ivec2(1, 0)) - hAt(p + ivec2(1, 0)), hAt(p - ivec2(0, 1)) - hAt(p + ivec2(0, 1)));
  }
  return normalize(vec3(s.x, 2.0 * uTerrainSize / n.x, s.y));
}

void main() {
  vec3 n = normalAt(vPos.xz);
  float dist = length(vPos - uCamPos);
  float near = exp(-dist * 0.03);
  float n1 = fbm(vPos.xz * 0.35), n2 = fbm(vPos.xz * 2.3 + 40.0);
  float n3 = mix(0.5, vnoise(vPos.xz * 23.0), near);
  float slope = 1.0 - n.y;

  vec3 sand = mix(vec3(0.62, 0.48, 0.31), vec3(0.74, 0.61, 0.42), n2) * (0.88 + 0.24 * n3);
  vec3 grass = mix(vec3(0.085, 0.13, 0.03), vec3(0.2, 0.24, 0.07), n2 * 0.6 + n3 * 0.4) * (0.75 + 0.5 * n1);
  float strata = vnoise(vec2(vPos.y * 2.2 + n1 * 3.0, n1 * 2.0));
  vec3 rock = mix(vec3(0.16, 0.145, 0.125), vec3(0.34, 0.31, 0.27), strata * 0.6 + n2 * 0.4) * (0.8 + 0.4 * n3);
  float g = smoothstep(1.0, 2.1, vPos.y + (n1 - 0.5) * 1.8 + (n2 - 0.5) * 0.7);
  float r = smoothstep(0.17, 0.3, slope + (n2 - 0.5) * 0.12) * smoothstep(0.6, 2.0, vPos.y);
  vec3 albedo = mix(mix(sand, grass, g), rock, r);
  float rough = mix(mix(0.9, 0.95, g), 0.8, r);

  // Small bumps up close.
  vec2 e = vec2(0.06, 0.0);
  vec2 q = vPos.xz * 3.0;
  vec2 b = vec2(fbm(q - e.xy * 3.0) - fbm(q + e.xy * 3.0), fbm(q - e.yx * 3.0) - fbm(q + e.yx * 3.0));
  n = normalize(n + vec3(b.x, 0.0, b.y) * mix(0.5, 1.6, max(r, g * 0.8)) * near);

  // Sand the waves keep wet.
  float damp = 1.0 - smoothstep(uWaterLine, uWaterLine + 0.25, vPos.y + (n1 - 0.5) * 0.25);
  albedo *= mix(1.0, 0.5, damp * (1.0 - r));
  rough = mix(rough, 0.32, damp * 0.8);

  float sh = shadowAt(vPos, n);
  vec3 c = shade(albedo, rough, 0.03, n, vPos, sh);
  oColor = vec4(applyFog(c, vPos), 1.0);
}
