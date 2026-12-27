// Small wind ripples as slopes: rg = slope, ba = slope squared (kept so blurred mips know their roughness).
// Built from sine waves that repeat over the texture. The +u axis points downwind.
in vec2 vUv;
out vec4 oColor;
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
void main() {
  vec2 s = vec2(0.0);
  float power = 0.0;
  for (int i = 0; i < 90; i++) {
    float n = float(i);
    float f = 3.0 * pow(20.0, (n + h1(n)) / 90.0);
    float a = (h1(n + 100.0) + h1(n + 200.0) + h1(n + 300.0) - 1.5) * 1.5;
    vec2 k = floor(f * vec2(cos(a), sin(a)) + 0.5);
    float slope = pow(max(length(k), 1.0), -0.1);
    float ph = 6.2831853 * (dot(k, vUv) + h1(n + 400.0));
    // Slightly peaked crests.
    s += normalize(k + 1e-4) * slope * (cos(ph) + 0.25 * cos(2.0 * ph));
    power += slope * slope * 0.53;
  }
  s /= sqrt(power * 0.5);
  oColor = vec4(s, s * s);
}
