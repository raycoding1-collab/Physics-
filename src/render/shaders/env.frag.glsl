#include "sky.glsl"
in vec2 vUv;
out vec4 oColor;
void main() { oColor = vec4(skyAndClouds(domeDir(vUv), false), 1.0); }
