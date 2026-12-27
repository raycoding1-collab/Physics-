#include "common.glsl"
// Placeholder gradient until the sky step.
vec3 skyAndClouds(vec3 d) {
  float s = max(dot(d, uLightDir), 0.0);
  vec3 c = mix(vec3(1.5, 0.75, 0.38), vec3(0.16, 0.27, 0.5), pow(max(d.y, 0.0), 0.45));
  return c + vec3(1.2, 0.55, 0.2) * pow(s, 8.0);
}
