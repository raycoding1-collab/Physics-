// Ray-marches the cloud layer for one pixel in every 4x4 block of the sky map.
#include "common.glsl"
in vec2 vUv;
uniform sampler3D uNoise3;
uniform sampler2D uSky;
uniform vec2 uMapSize;
uniform vec2 uCell;           // which pixel of each 4x4 block
uniform float uFrame;
uniform vec3 uCloudLight;
uniform vec4 uCloud;          // drift x, z, cover, density
uniform float uCloudDark;
out vec4 oColor;              // light, transmittance

const float RP = 6.36e6;
const float BASE = 850.0;
const float TOP = 2900.0;

float remap(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }

float density(vec3 p, float h, bool fine) {
  vec2 q = p.xz - uCloud.xy;
  // Broad pattern that decides where clouds stand.
  float big = textureLod(uNoise3, vec3(q / 14000.0, 0.37), 0.0).r * 0.65 + textureLod(uNoise3, vec3(q.yx / 5200.0, 0.71), 0.0).r * 0.35;
  float cover = clamp((big - 0.48) * 1.5 + uCloud.z * 1.15 - 0.2, 0.0, 1.0);
  // Flat bases, rounded tops. A full storm layer reaches higher.
  float tall = mix(0.3, 1.0, cover * cover);
  float shape = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(tall * 0.35, tall, h));
  vec4 n = textureLod(uNoise3, vec3(q.x, p.y * 1.3, q.y) / 3900.0, 0.0);
  float d = remap(n.r * shape, 0.8 - 0.78 * cover, 1.0) * mix(0.6, 1.0, cover);
  if (d <= 0.0) return 0.0;
  if (fine) {
    vec4 e = textureLod(uNoise3, vec3(q.x, p.y - uCloud.y * 0.1, q.y) / 830.0, 0.0);
    float w = e.g * 0.6 + e.b * 0.4;
    d = remap(d, mix(1.0 - w, w, clamp(h * 4.0, 0.0, 1.0)) * 0.42, 1.0);
  }
  return d * uCloud.w;
}

float hg(float mu, float g) { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5)); }

void main() {
  vec2 px = floor(gl_FragCoord.xy) * 4.0 + uCell;
  vec3 dir = domeDir((px + 0.5) / uMapSize);
  float jitter = fract(hash12(px + 0.5) + uFrame * 0.618034);
  // Entry and exit of the layer around a round planet.
  vec3 o = vec3(uCamPos.x, RP, uCamPos.z);
  float b = RP * dir.y;
  float t0 = -b + sqrt(b * b + 2.0 * RP * BASE + BASE * BASE);
  float t1 = -b + sqrt(b * b + 2.0 * RP * TOP + TOP * TOP);
  t1 = min(t1, t0 + 11000.0);
  float dt = (t1 - t0) / float(CLOUD_STEPS);

  vec3 skyUp = textureLod(uSky, vec2(0.0, 0.9), 0.0).rgb;
  vec3 skyHere = textureLod(uSky, vec2(vUv.x, 0.45), 0.0).rgb;
  vec3 ambient = mix(skyUp, skyHere, 0.45);
  ambient = mix(ambient, vec3(dot(ambient, vec3(0.3, 0.5, 0.2))) * vec3(0.92, 0.99, 1.05), uCloudDark * 0.75);
  float mu = dot(dir, uLightDir);
  float phase = mix(hg(mu, 0.72), hg(mu, -0.2), 0.45);
  float sigma = 0.026;

  vec3 light = vec3(0.0);
  float trans = 1.0;
  for (int i = 0; i < CLOUD_STEPS; i++) {
    float t = t0 + (float(i) + jitter) * dt;
    vec3 p = dir * t;
    float up = p.y + dot(p.xz, p.xz) / (2.0 * RP);     // height above the curved sea
    float h = (up - BASE) / (TOP - BASE);
    vec3 q = vec3(uCamPos.x + p.x, up, uCamPos.z + p.z);
    float d = density(q, h, true);
    if (d < 0.002) continue;
    // Optical depth towards the light.
    float od = 0.0, s = 60.0, tl = 0.0;
    for (int k = 0; k < 5; k++) {
      tl += s;
      vec3 pl = q + uLightDir * tl;
      float hl = (pl.y - BASE) / (TOP - BASE);
      if (hl > 1.0) break;
      od += density(pl, max(hl, 0.0), false) * s;
      s *= 1.7;
    }
    od *= sigma;
    // Two octaves of scattering: the second is softer and reaches deeper.
    float beam = exp(-od) * phase + exp(-od * 0.22) * 0.32 * mix(phase, 1.0 / (4.0 * PI), 0.6);
    beam *= 1.0 - 0.6 * exp(-d * 9.0) * (0.5 - 0.5 * mu);
    float belly = smoothstep(0.3, 0.75, textureLod(uNoise3, vec3((q.xz - uCloud.xy) / 5200.0, 0.19), 0.0).r);
    float gloom = mix(0.55 + 0.6 * h, mix(0.2, 0.75, belly) + 0.5 * h * h, uCloudDark);
    vec3 src = uCloudLight * beam * 2.6 * mix(1.0, 0.25, uCloudDark) + ambient * gloom * 0.95;
    float stepT = exp(-d * sigma * dt);
    light += trans * (1.0 - stepT) * src;
    trans *= stepT;
    if (trans < 0.01) { trans = 0.0; break; }
  }
  // Air between here and the cloud.
  float air = exp(-t0 / 38000.0);
  vec3 sky = textureLod(uSky, vUv, 0.0).rgb;
  light = mix(sky * (1.0 - trans) * mix(1.0, 0.3, uCloudDark), light, air);
  oColor = vec4(light, trans);
}
