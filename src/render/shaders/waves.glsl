// Gerstner wave sum. Mirrors src/sim/waves.ts and is checked against it by a test.
uniform vec4 uWaveA[NUM_WAVES];   // kx, kz, amplitude, phase
uniform vec4 uWaveB[NUM_WAVES];   // horizontal amplitude x, z, wavenumber, angular frequency
uniform sampler2D uHeight;        // island and seabed height
uniform float uTerrainSize;

float seabed(vec2 xz) {
  vec2 n = vec2(textureSize(uHeight, 0) - 1);
  vec2 g = clamp((xz / uTerrainSize + 0.5) * n, vec2(0.0), n - 0.001);
  ivec2 i = ivec2(floor(g));
  vec2 f = g - vec2(i);
  float a = mix(texelFetch(uHeight, i, 0).r, texelFetch(uHeight, i + ivec2(1, 0), 0).r, f.x);
  float b = mix(texelFetch(uHeight, i + ivec2(0, 1), 0).r, texelFetch(uHeight, i + ivec2(1, 1), 0).r, f.x);
  return mix(a, b, f.y);
}
float shoal(vec2 rest) {
  float depth = max(0.0, -seabed(rest));
  return SHOAL_MIN + (1.0 - SHOAL_MIN) * (1.0 - exp(-depth / SHOAL_DEPTH));
}

// Waves too short for the mesh or pixel spacing fade out. Spacing 0 keeps them all.
float waveKeep(float k, float spacing) { return 1.0 - smoothstep(0.7, 1.7, k * spacing); }

vec3 waveOffset(vec2 rest, float spacing) {
  vec3 d = vec3(0.0);
  for (int i = 0; i < NUM_WAVES; i++) {
    vec4 a = uWaveA[i], b = uWaveB[i];
    float th = dot(a.xy, rest) - a.w;
    float w = waveKeep(b.z, spacing), s = sin(th);
    d += w * vec3(-b.x * s, a.z * cos(th), -b.y * s);
  }
  return d * shoal(rest);
}

struct WaveShape { vec3 normal; float squeeze; float lost; };

// Exact normal, how much the surface is squeezed together (crests), and slope variance lost to filtering.
WaveShape waveShape(vec2 rest, float spacing) {
  vec3 dx = vec3(0.0), dz = vec3(0.0);
  float lost = 0.0;
  for (int i = 0; i < NUM_WAVES; i++) {
    vec4 a = uWaveA[i], b = uWaveB[i];
    float th = dot(a.xy, rest) - a.w;
    float w = waveKeep(b.z, spacing), s = sin(th) * w, c = cos(th) * w;
    dx -= vec3(b.x * c, a.z * s, b.y * c) * a.x;
    dz -= vec3(b.x * c, a.z * s, b.y * c) * a.y;
    lost += (1.0 - w * w) * a.z * a.z * b.z * b.z * 0.5;
  }
  float f = shoal(rest);
  dx = dx * f + vec3(1.0, 0.0, 0.0);
  dz = dz * f + vec3(0.0, 0.0, 1.0);
  WaveShape o;
  o.normal = normalize(cross(dz, dx));
  o.squeeze = 1.0 - (dx.x * dz.z - dx.z * dz.x);
  o.lost = lost * f * f;
  return o;
}
