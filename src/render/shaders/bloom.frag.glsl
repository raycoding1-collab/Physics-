in vec2 vUv;
uniform sampler2D uImage;
uniform float uUp;       // 0 = downsample, 1 = upsample
out vec4 oColor;
void main() {
  vec2 px = 1.0 / vec2(textureSize(uImage, 0));
  vec3 s = vec3(0.0);
  if (uUp < 0.5) {
    s += texture(uImage, vUv).rgb * 4.0;
    s += texture(uImage, vUv + px * vec2(-1, -1)).rgb + texture(uImage, vUv + px * vec2(1, -1)).rgb;
    s += texture(uImage, vUv + px * vec2(-1, 1)).rgb + texture(uImage, vUv + px * vec2(1, 1)).rgb;
    s /= 8.0;
    // Cap single hot pixels so sun glitter does not flicker.
    s = min(s, vec3(60.0));
  } else {
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
      s += texture(uImage, vUv + px * vec2(x, y)).rgb * float((2 - abs(x)) * (2 - abs(y)));
    s /= 16.0;
  }
  oColor = vec4(s, 0.5);
}
