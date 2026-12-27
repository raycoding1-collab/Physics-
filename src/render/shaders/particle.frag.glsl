#include "common.glsl"
in vec2 vP;
in vec3 vWorld;
flat in vec4 vLight;
flat in float vSoft;
uniform sampler2D uSceneDepth;
uniform sampler2D uNoise;
out vec4 oColor;
void main() {
  float r = dot(vP, vP);
  if (r > 1.0) discard;
  float a;
  if (vSoft > 0.5) {
    a = pow(1.0 - r, 1.5) * smoothstep(0.25, 0.75, texture(uNoise, vP * 0.09 + vWorld.xz * 0.02).b + 0.2 * (1.0 - r));
  } else a = smoothstep(1.0, 0.4, r);
  // Blend out where it meets solid things.
  float gap = linearDepth(texture(uSceneDepth, gl_FragCoord.xy / uResolution).r) - linearDepth(gl_FragCoord.z);
  a *= vLight.a * smoothstep(0.0, mix(0.05, 0.6, vSoft), gap);
  oColor = vec4(applyFog(vLight.rgb, vWorld) * a, a);
}
