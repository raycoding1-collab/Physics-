in vec2 vP;
flat in vec3 vAdd;
out vec4 oColor;
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float disc = 1.0 - smoothstep(0.35, 1.0, r), ring = exp(-pow((r - 0.62) / 0.2, 2.0));
  oColor = vec4(vAdd.x * mix(disc, ring, vAdd.z), vAdd.y * (disc - 0.32 * ring), 0.0, 0.0);
}
