#include "common.glsl"
#include "lit.glsl"
layout(location = 0) in vec4 iPos;    // position, size
layout(location = 1) in vec4 iVel;    // velocity, opacity (negative = soft mist)
out vec2 vP;
out vec3 vWorld;
flat out vec4 vLight;
flat out float vSoft;
void main() {
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vSoft = step(iVel.w, 0.0);
  vec3 toCam = normalize(uCamPos - iPos.xyz);
  // Droplets stretch along their motion across the screen.
  vec3 along = iVel.xyz - toCam * dot(iVel.xyz, toCam);
  float sp = length(along);
  vec3 u = vSoft > 0.5 || sp < 0.2 ? normalize(cross(vec3(0, 1, 0), toCam)) : along / sp;
  vec3 w = cross(toCam, u);
  float stretch = vSoft > 0.5 ? 1.0 : 1.0 + min(sp * 0.22, 3.0);
  vWorld = iPos.xyz + (u * vP.x * stretch + w * vP.y) * iPos.w;
  float back = pow(sat(dot(-toCam, uLightDir)), 6.0);
  vec3 l = uLightColor * shadowAt(iPos.xyz, vec3(0, 1, 0)) * (0.16 + 0.9 * back) + ambientAt(vec3(0, 1, 0)) * 0.95 + uFlash;
  vLight = vec4(l * 0.85, abs(iVel.w));
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
