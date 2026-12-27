in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uBloomAmount;
uniform float uTime;
out vec4 oColor;

// Filmic curve (Stephen Hill's ACES fit).
vec3 tonemap(vec3 c) {
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  vec3 c = texture(uScene, vUv).rgb;
  c = mix(c, texture(uBloom, vUv).rgb, uBloomAmount);
  vec2 q = vUv - 0.5;
  c *= uExposure * (1.0 - dot(q, q) * 0.45);
  c = pow(tonemap(c), vec3(1.0 / 2.2));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  // Luma in alpha for the antialiasing pass.
  oColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114)));
}
