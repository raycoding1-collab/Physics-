in float vAcross;
in vec3 vColor;
in float vAlpha;
out vec4 oColor;
void main() {
  float a = vAlpha * (1.0 - vAcross * vAcross);
  oColor = vec4(vColor * a, a);
}
