#include "common.glsl"
uniform sampler2D uSky;       // clear air
uniform sampler2D uClouds;    // light, transmittance
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec2 uPower;
uniform float uNight;
uniform vec4 uStrike;         // direction of the latest lightning, brightness

vec4 cloudAt(vec3 d) {
  // Soft 4-tap filter hides the map's pixels.
  vec2 uv = domeUv(d), px = 0.7 / vec2(textureSize(uClouds, 0));
  return 0.25 * (textureLod(uClouds, uv + px * vec2(0.5, 0.25), 0.0) + textureLod(uClouds, uv + px * vec2(-0.25, 0.5), 0.0)
    + textureLod(uClouds, uv + px * vec2(-0.5, -0.25), 0.0) + textureLod(uClouds, uv + px * vec2(0.25, -0.5), 0.0));
}

vec3 stars(vec3 d) {
  vec3 a = abs(d);
  vec2 q = a.y > a.x && a.y > a.z ? d.xz / a.y : (a.x > a.z ? d.yz / a.x + 3.0 : d.xy / a.z + 7.0);
  vec2 g = q * 90.0, i = floor(g), r = hash22(i);
  if (hash12(i + 0.5) > 0.16) return vec3(0.0);
  float m = pow(hash12(i + 9.5), 6.0), w = 0.75 + 0.25 * sin(uTime * (2.0 + 5.0 * r.x) + r.y * 40.0);
  float s = smoothstep(0.14, 0.0, length(fract(g) - 0.15 - 0.7 * r));
  return mix(vec3(1.0, 0.8, 0.6), vec3(0.7, 0.85, 1.0), r.y) * s * (0.03 + 0.5 * m) * w;
}

/** Everything above the horizon. `sharp` adds the sun, moon and stars themselves. */
vec3 skyAndClouds(vec3 d, bool sharp) {
  d.y = max(d.y, 0.0);
  d = normalize(d);
  vec3 c = textureLod(uSky, domeUv(d), 0.0).rgb;
  vec4 cl = cloudAt(d);
  if (sharp) {
    c += stars(d) * uNight * smoothstep(0.0, 0.25, d.y);
    float ms = dot(d, uMoonDir);
    if (ms > 0.9996) {
      vec3 u = normalize(cross(vec3(0, 1, 0), uMoonDir)), w = cross(uMoonDir, u);
      vec2 p = vec2(dot(d, u), dot(d, w)) / 0.0155;
      float r2 = dot(p, p);
      float maria = 0.62 + 0.5 * fbm(p * 2.2 + 4.0);
      c = mix(c, vec3(0.6, 0.62, 0.6) * maria * (0.35 + uNight), smoothstep(1.0, 0.93, r2) * smoothstep(-0.03, 0.02, uMoonDir.y));
    }
    float disc = smoothstep(0.99990, 0.99994, dot(d, uSunDir));
    c += disc * uLightColor * 45.0 * step(0.0, uSunDir.y + 0.02) * (1.0 - uNight);
  }
  c = c * cl.a + cl.rgb;
  // Lightning lights the clouds from inside, brightest near the strike.
  float near = max(dot(d, normalize(uStrike.xyz)), 0.0);
  float body = (1.0 - cl.a) * (0.55 + 0.9 * vnoise(d.xz / (d.y + 0.25) * 2.2 + uStrike.xz * 9.0));
  c += vec3(0.62, 0.74, 1.0) * uStrike.w * body * (0.22 + 2.6 * pow(near, 14.0) + 0.7 * pow(near, 3.0));
  // Mist along the horizon, coloured by the sky around it.
  float haze = 1.0 - exp(-uFog * 83.0 / (d.y + 0.006) * 0.4);
  return mix(c, fogColor(d), haze);
}
