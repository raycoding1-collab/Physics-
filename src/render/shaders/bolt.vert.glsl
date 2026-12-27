layout(location = 0) in vec4 aPos;     // position, side
layout(location = 1) in vec4 aOther;   // other end of the segment, thickness
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec2 uResolution;
out float vSide;
out float vPower;
void main() {
  vec4 a = uViewProj * vec4(aPos.xyz, 1.0), b = uViewProj * vec4(aOther.xyz, 1.0);
  vec2 d = (b.xy / max(b.w, 0.1) - a.xy / max(a.w, 0.1)) * uResolution;
  vec2 n = normalize(vec2(-d.y, d.x) + 1e-5);
  float half_ = max(2.4, 2.6 * aOther.w * uResolution.y / max(a.w, 1.0)) * (0.5 + 0.5 * aOther.w);
  gl_Position = a + vec4(n * aPos.w * half_ / uResolution * 2.0 * a.w, 0.0, 0.0);
  vSide = aPos.w;
  vPower = aOther.w;
}
