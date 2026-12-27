layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aMat;    // material id, sway weight
layout(location = 4) in vec4 iPos;    // position, wetness
layout(location = 5) in vec4 iRot;    // quaternion
layout(location = 6) in vec4 iScale;  // scale, seed
uniform mat4 uMat;
uniform vec2 uWindDir;
uniform float uWind;
uniform float uSway;                  // sway phase, integrated so gusts never make it skip
out vec3 vPos;
out vec3 vNormal;
out vec3 vColor;
out vec3 vLocal;
out vec3 vLocalN;
flat out vec3 vInfo;                  // material, wetness, seed
flat out vec3 vScale;

vec3 rotate(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

vec3 windSway(vec3 p, float w) {
  float gust = sin(uSway * 0.9 + p.x * 0.13 + p.z * 0.11) * 0.5 + 0.5;
  float flutter = sin(uSway * 4.3 + p.x * 1.7 + p.y * 2.3 + p.z * 1.9);
  float bend = 0.0011 * uWind * uWind * (0.55 + 0.45 * gust) + 0.008 * uWind * (gust - 0.5);
  vec3 d = vec3(uWindDir.x, 0.0, uWindDir.y) * bend;
  d.y = -0.35 * bend * bend - 0.05 * bend;
  d += vec3(uWindDir.y, 0.55, -uWindDir.x) * flutter * (0.012 + 0.0045 * uWind) * w;
  return p + d * w;
}

void main() {
  vec3 l = aPos * iScale.xyz;
  vLocal = l;
  vLocalN = aNormal;
  vScale = iScale.xyz;
  vec3 p = rotate(iRot, l) + iPos.xyz;
  if (aMat.y > 0.0) p = windSway(p, aMat.y);
  vPos = p;
  vNormal = rotate(iRot, normalize(aNormal / iScale.xyz));
  vColor = aColor;
  vInfo = vec3(aMat.x, iPos.w, iScale.w);
  gl_Position = uMat * vec4(p, 1.0);
}
