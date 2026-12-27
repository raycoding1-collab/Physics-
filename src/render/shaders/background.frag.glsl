#include "sky.glsl"
in vec2 vUv;
out vec4 oColor;
void main() {
  vec3 d = normalize(worldFromDepth(vUv, 0.9) - uCamPos);
  oColor = vec4(skyAndClouds(d, true), 1.0);
}
