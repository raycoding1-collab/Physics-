#include "common.glsl"
#include "lit.glsl"
in vec3 vPos;
in vec3 vNormal;
in vec3 vColor;
in vec3 vLocal;
in vec3 vLocalN;
flat in vec3 vInfo;
flat in vec3 vScale;
uniform float uLamp;     // boat lamp brightness
out vec4 oColor;

// Keep ids in step with MAT in mesh.ts.
const int PAINT = 0, CRATE = 1, BALL = 2, STEEL = 3, PLANK = 4, BARK = 5, LEAF = 6, ROCK = 7, LAMP = 8, GLASS = 9, DECK = 10;

vec3 woodGrain(vec2 p, float seed, vec3 dark, vec3 light) {
  float g = vnoise(vec2(p.x * 3.0, p.y * 38.0) + seed) * 0.6 + vnoise(vec2(p.x * 9.0, p.y * 90.0) + seed) * 0.4;
  return mix(dark, light, g);
}

void main() {
  int m = int(vInfo.x + 0.5);
  float seed = vInfo.z;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uCamPos - vPos);
  if (dot(n, v) < 0.0 && m == LEAF) n = -n;
  vec3 albedo = vColor, emit = vec3(0.0);
  float rough = 0.6, f0 = 0.04, through = 0.0;

  if (m == CRATE || m == PLANK) {
    // Face coordinates in metres, long axis along x.
    vec3 a = abs(vLocalN), h = vScale;
    vec2 p, s;
    if (a.x > 0.5) { p = vLocal.zy; s = h.zy; } else if (a.y > 0.5) { p = vLocal.xz; s = h.xz; } else { p = vLocal.xy; s = h.xy; }
    if (m == PLANK && s.y > s.x) { p = p.yx; s = s.yx; }
    float boards = max(1.0, floor(s.y * 2.0 / 0.24 + 0.5));
    float row = (p.y / s.y * 0.5 + 0.5) * boards;
    float id = floor(row), edge = abs(fract(row) - 0.5) * 2.0;
    albedo = woodGrain(p, id * 7.3 + seed * 31.0, vec3(0.2, 0.115, 0.05), vec3(0.42, 0.27, 0.13));
    albedo *= 0.8 + 0.4 * hash12(vec2(id, seed * 57.0));
    float gap = smoothstep(0.9, 0.97, edge);
    if (m == CRATE) {
      vec2 e = s - abs(p);
      float d = min(e.x, e.y), fr = 0.1;
      // Frame around each face, plus one diagonal brace.
      vec2 dir = normalize(s);
      float brace = abs(p.x * dir.y - p.y * dir.x);
      bool frame = d < fr, onBrace = brace < fr * 0.6;
      if (frame || onBrace) {
        vec2 q = frame ? (e.x < e.y ? p.yx : p) : vec2(dot(p, dir), brace);
        albedo = woodGrain(q, seed * 13.0 + 3.0, vec3(0.16, 0.085, 0.035), vec3(0.34, 0.2, 0.09));
        gap = 0.0;
        // Nail heads in the corners.
        vec2 c = abs(p) - (s - fr * 0.5);
        if (dot(c, c) < 0.00016) { albedo = vec3(0.12); rough = 0.35; f0 = 0.4; }
      }
      float ao = frame ? smoothstep(0.0, 0.012, fr - d) : smoothstep(0.0, 0.05, d - fr) * 0.5 + 0.5;
      if (!frame) ao *= onBrace ? 1.0 : smoothstep(0.0, 0.04, brace - fr * 0.6) * 0.4 + 0.6;
      albedo *= mix(0.45, 1.0, ao);
    }
    albedo *= 1.0 - 0.75 * gap;
    rough = 0.78;
  } else if (m == BALL) {
    vec3 l = normalize(vLocal);
    float seg = fract(atan(l.z, l.x) / (2.0 * PI) * 3.0 + seed);
    albedo = seg < 0.5 ? vec3(0.85, 0.8, 0.72) : (fract(seed * 7.0) < 0.5 ? vec3(0.8, 0.09, 0.05) : vec3(0.05, 0.27, 0.6));
    if (abs(l.y) > 0.93) albedo = vec3(0.85, 0.8, 0.72);
    rough = 0.28;
  } else if (m == STEEL) {
    float rust = smoothstep(0.5, 0.75, fbm(vLocal.xy * 4.0 + vLocal.z * 3.0 + seed * 20.0));
    albedo = mix(vec3(0.07), vec3(0.22, 0.09, 0.035), rust);
    rough = mix(0.32, 0.8, rust);
    f0 = mix(0.5, 0.05, rust);
  } else if (m == BARK) {
    albedo *= 0.7 + 0.5 * smoothstep(0.2, 0.8, abs(fract(vLocal.y * 2.6) - 0.5) * 2.0);
    rough = 0.95;
  } else if (m == LEAF) {
    rough = 0.45; through = 0.55;
  } else if (m == ROCK) {
    float k = fbm(vPos.xz * 2.4 + vPos.y * 1.7);
    albedo *= 0.6 + 0.8 * k;
    // Weed and salt near the waterline.
    albedo = mix(albedo, vec3(0.05, 0.055, 0.025), (1.0 - smoothstep(0.1, 0.75, vPos.y + k * 0.4)) * 0.75);
    n = normalize(n + (vec3(vnoise(vPos.yz * 7.0), vnoise(vPos.zx * 7.0), vnoise(vPos.xy * 7.0)) - 0.5) * 0.5);
    rough = 0.8;
  } else if (m == DECK) {
    float row = vLocal.x / 0.16;
    albedo = woodGrain(vLocal.zx, floor(row), vec3(0.26, 0.17, 0.09), vec3(0.42, 0.3, 0.17));
    albedo *= 1.0 - 0.6 * smoothstep(0.86, 0.96, abs(fract(row) - 0.5) * 2.0);
    rough = 0.65;
  } else if (m == GLASS) {
    albedo = vec3(0.02, 0.03, 0.035); rough = 0.06; f0 = 0.06;
    emit = vec3(1.0, 0.55, 0.2) * uLamp * 0.35;
  } else if (m == LAMP) {
    emit = vec3(1.0, 0.72, 0.38) * (0.02 + uLamp * 6.0);
  } else {
    rough = 0.38;
  }

  // Objects fresh out of the water are darker and shinier even when it is not raining.
  float wet = vInfo.y;
  albedo *= mix(1.0, 0.55, wet * smoothstep(0.2, 0.7, rough));
  rough = mix(rough, 0.18, wet * 0.75);

  float sh = shadowAt(vPos, n);
  vec3 c = shade(albedo, rough, f0, n, vPos, sh) + emit;
  c += albedo * vec3(1.1, 1.25, 0.5) * uLightColor * sh * through * sat(-dot(n, uLightDir)) / PI;
  oColor = vec4(applyFog(c, vPos), 1.0);
}
