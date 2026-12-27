// Single scattering through a round atmosphere, with a small term for light bounced more than once.
const float RG = 6.36e6;
const float RT = 6.42e6;
const vec3 B_RAY = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const float B_MIE = 5.5e-6;
const float B_MIE_EXT = 6.5e-6;
const vec3 B_OZONE = vec3(1.0e-6, 3.1e-6, 0.12e-6);

vec3 airDensity(float h) {
  return vec3(exp(-h / 8000.0), exp(-h / 1200.0), max(0.0, 1.0 - abs(h - 25000.0) / 15000.0));
}
float exitDistance(vec3 p, vec3 d, float r) {
  float b = dot(p, d), c = dot(p, p) - r * r, q = b * b - c;
  return q < 0.0 ? -1.0 : -b + sqrt(q);
}
vec3 extinction(vec3 depth) { return exp(-(B_RAY * depth.x + B_MIE_EXT * depth.y + B_OZONE * depth.z)); }

vec3 lightAt(vec3 p, vec3 l) {
  float len = exitDistance(p, l, RT);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float a = float(i) / 7.0, b = float(i + 1) / 7.0;
    a *= a * len; b *= b * len;
    sum += airDensity(max(length(p + l * (a + b) * 0.5) - RG, 0.0)) * (b - a);
  }
  // The planet's shadow, with a soft edge.
  float c = dot(normalize(p), l), hor = -sqrt(max(0.0, 1.0 - RG * RG / dot(p, p)));
  return extinction(sum) * smoothstep(hor - 0.02, hor + 0.01, c);
}

vec3 scatter(vec3 dir, vec3 l, float power) {
  vec3 o = vec3(0.0, RG + 20.0, 0.0);
  float len = exitDistance(o, dir, RT);
  float mu = dot(dir, l);
  float pr = 3.0 / (16.0 * 3.14159265) * (1.0 + mu * mu);
  const float g = 0.78;
  float pm = 3.0 / (8.0 * 3.14159265) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  vec3 depth = vec3(0.0), sum = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    float a = float(i) / 24.0, b = float(i + 1) / 24.0;
    a *= a * len; b *= b * len;
    vec3 p = o + dir * (a + b) * 0.5;
    vec3 d = airDensity(max(length(p) - RG, 0.0));
    vec3 here = d * (b - a);
    vec3 t = extinction(depth + here * 0.5);
    depth += here;
    vec3 s = lightAt(p, l);
    vec3 many = (s * 0.7 + 0.3 * dot(s, vec3(0.3333))) * 0.07;
    sum += t * (s * (B_RAY * here.x * pr + B_MIE * here.y * pm) + many * (B_RAY * here.x + B_MIE * here.y));
  }
  return sum * power;
}
