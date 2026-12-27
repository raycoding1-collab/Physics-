// Colour of the mist for every compass direction: a wide average of the low sky.
#include "common.glsl"
in vec2 vUv;
uniform sampler2D uSky;
uniform sampler2D uClouds;
out vec4 oColor;
void main() {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = -8; i <= 8; i++) for (int j = 0; j < 3; j++) {
    vec2 uv = vec2(vUv.x + float(i) * 0.018, 0.2 + 0.1 * float(j));
    float w = exp(-float(i * i) * 0.03);
    vec4 c = textureLod(uClouds, uv, 0.0);
    sum += w * (textureLod(uSky, uv, 0.0).rgb * c.a + c.rgb);
    total += w;
  }
  oColor = vec4(sum / total, 1.0);
}
