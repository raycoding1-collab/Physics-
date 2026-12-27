layout(location = 0) in vec2 aPos;
uniform mat4 uMat;
uniform sampler2D uHeight;
uniform float uTerrainSize;
out vec3 vPos;
void main() {
  // Vertices sit on the height texels, so the mesh matches the physics grid.
  ivec2 n = textureSize(uHeight, 0);
  float h = texelFetch(uHeight, ivec2(aPos), 0).r;
  vec2 xz = (aPos / vec2(n - 1) - 0.5) * uTerrainSize;
  vPos = vec3(xz.x, h, xz.y);
  gl_Position = uMat * vec4(vPos, 1.0);
}
