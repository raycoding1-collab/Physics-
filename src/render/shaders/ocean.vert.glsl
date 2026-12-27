#include "waves.glsl"
layout(location = 0) in vec2 aGrid;   // angle step, ring
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uSegments;
uniform float uRings;
out vec3 vPos;
out vec2 vRest;
void main() {
  // Polar grid around the camera. Spacing grows with distance, so detail follows the view without seams.
  float step = 6.28318530718 / uSegments;
  float r = aGrid.y < 0.5 ? 0.0 : 0.25 * exp((aGrid.y - 1.0) * step);
  if (aGrid.y > uRings - 0.5) r = 55000.0;
  float a = aGrid.x * step;
  vRest = uCamPos.xz + r * vec2(cos(a), sin(a));
  vPos = vec3(vRest.x, 0.0, vRest.y) + waveOffset(vRest, r * step);
  gl_Position = uViewProj * vec4(vPos, 1.0);
}
