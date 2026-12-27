in float vSide;
in float vPower;
uniform float uGlow;
out vec4 oColor;
void main() {
  float s = 1.0 - abs(vSide);
  oColor = vec4(vec3(0.72, 0.82, 1.0) * uGlow * vPower * (pow(s, 4.0) * 1.6 + s * 0.25), 0.0);
}
