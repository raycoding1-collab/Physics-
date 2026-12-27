layout(location = 0) in vec4 iStamp;   // rest x, z, radius, ring (0 disc, 1 ring)
layout(location = 1) in vec2 iAdd;     // foam, ripple
uniform vec2 uCenter;
uniform float uSize;
out vec2 vP;
flat out vec3 vAdd;
void main() {
  vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAdd = vec3(iAdd, iStamp.w);
  gl_Position = vec4((iStamp.xy + vP * iStamp.z - uCenter) / uSize * 2.0, 0.0, 1.0);
}
