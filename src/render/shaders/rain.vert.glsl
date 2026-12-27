#include "common.glsl"
#include "lit.glsl"
uniform vec3 uBox;          // box width, height, streak width
uniform vec3 uRainOffset;   // distance fallen, wrapped to the box
uniform vec3 uRainVel;
uniform float uSeed;
out float vAcross;
out vec3 vColor;
out float vAlpha;
float h(float n) { return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
void main() {
  float id = float(gl_InstanceID);
  vec3 size = uBox.xyx;
  vec3 p = vec3(h(id), h(id + 0.31), h(id + 0.67)) * size + uRainOffset;
  // Keep the drop in the box around the camera.
  p = uCamPos + mod(p - uCamPos, size) - size * 0.5;
  vec3 dir = normalize(uRainVel);
  float len = (0.32 + 0.3 * h(id + 0.13)) * (uBox.x > 20.0 ? 1.9 : 1.0);
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec3 toCam = uCamPos - p;
  float dist = length(toCam);
  vec3 side = normalize(cross(dir, toCam));
  // Never thinner than about a pixel; fade instead.
  float want = uBox.z, px = dist * 1.1 / uResolution.y, w = max(want, px);
  p += dir * len * (c.y - 0.5) + side * w * (c.x - 0.5);
  vAcross = c.x * 2.0 - 1.0;
  // Each drop appears at its own rain strength, so rain thickens gradually.
  float on = smoothstep(0.0, 0.12, uRain - h(id + 0.83) * 0.9);
  float edge = 1.0 - smoothstep(0.38, 0.5, max(abs(toCam.x), abs(toCam.z)) / size.x);
  vAlpha = on * edge * smoothstep(0.6, 2.0, dist) * min(1.0, want / px) * 0.42;
  vColor = ambientAt(vec3(0, 1, 0)) * 1.15 + uFlash + lampLight(p, normalize(toCam)) * 0.8;
  gl_Position = vAlpha <= 0.001 ? vec4(2.0, 2.0, 2.0, 1.0) : uViewProj * vec4(p, 1.0);
}
