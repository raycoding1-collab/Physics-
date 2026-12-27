// Writes freshly traced pixels into the sky map and keeps the rest.
uniform sampler2D uHistory;
uniform sampler2D uTrace;
uniform vec2 uCell;
uniform float uBlend;
out vec4 oColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  oColor = texelFetch(uHistory, p, 0);
  if ((p & 3) == ivec2(uCell)) oColor = mix(oColor, texelFetch(uTrace, p >> 2, 0), uBlend);
}
