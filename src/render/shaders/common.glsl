const float PI = 3.14159265359;

uniform mat4 uViewProj;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec2 uResolution;
uniform vec2 uClip;          // near, far
uniform float uTime;
uniform vec3 uLightDir;      // towards the sun or moon
uniform vec3 uLightColor;
uniform sampler2D uEnvMap;   // sky and clouds, upper hemisphere, mipmapped
uniform sampler2D uHaze;      // mist colour by compass direction
uniform float uFog;          // extinction per metre
uniform float uWet;          // 0 dry, 1 soaked
uniform float uRain;
uniform vec2 uWindDir;
uniform float uWind;         // m/s
uniform vec3 uFlash;         // lightning light

float sat(float x) { return clamp(x, 0.0, 1.0); }
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.7; a *= 0.5; }
  return s / 0.9375;
}

// Sky dome mapping: u = azimuth, v = sqrt(elevation), so the horizon gets more pixels.
vec2 domeUv(vec3 d) {
  float el = asin(clamp(d.y, 0.0, 1.0)) / (0.5 * PI);
  return vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, sqrt(el));
}
vec3 domeDir(vec2 uv) {
  float el = uv.y * uv.y * 0.5 * PI, az = (uv.x - 0.5) * 2.0 * PI;
  return vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
}
vec3 envSample(vec3 d, float lod) { return textureLod(uEnvMap, domeUv(d), lod).rgb; }

vec3 fogColor(vec3 dir) { return textureLod(uHaze, vec2(atan(dir.z, dir.x) / (2.0 * PI) + 0.5, 0.5), 0.0).rgb; }
vec3 applyFog(vec3 c, vec3 pos) {
  vec3 v = pos - uCamPos;
  float d = length(v);
  // Mist thins out with height.
  float h = max(0.5 * (pos.y + uCamPos.y), 0.0);
  float t = exp(-d * uFog * exp(-h * 0.012));
  return mix(fogColor(v / d), c, t);
}

float linearDepth(float z) {
  float n = uClip.x, f = uClip.y;
  return 2.0 * n * f / (f + n - (z * 2.0 - 1.0) * (f - n));
}
vec3 worldFromDepth(vec2 uv, float z) {
  vec4 p = uInvViewProj * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
