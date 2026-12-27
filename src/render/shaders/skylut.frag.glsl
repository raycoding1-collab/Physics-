#include "common.glsl"
#include "atmosphere.glsl"
in vec2 vUv;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec2 uPower;   // sun, moon
out vec4 oColor;
void main() {
  vec3 d = domeDir(vUv);
  vec3 c = scatter(d, uSunDir, uPower.x) + scatter(d, uMoonDir, uPower.y) * vec3(0.8, 0.95, 1.2);
  // Faint glow of the night sky itself.
  c += vec3(0.0011, 0.0016, 0.0028);
  oColor = vec4(c, 1.0);
}
