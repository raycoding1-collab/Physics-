// Shared surface lighting: one directional light with shadows, plus light from the sky map.
uniform sampler2DShadow uShadowMap;
uniform mat4 uShadowMat;
uniform vec4 uLampPos;       // boat lamp position, brightness

vec3 lampLight(vec3 pos, vec3 n) {
  vec3 l = uLampPos.xyz - pos;
  float d2 = dot(l, l);
  return vec3(1.0, 0.62, 0.28) * uLampPos.w * (0.25 + 0.75 * sat(dot(n, l) / sqrt(d2 + 0.01))) / (d2 + 2.5);
}

float shadowAt(vec3 pos, vec3 n) {
  vec3 p = (uShadowMat * vec4(pos + n * 0.12, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  vec2 px = 1.0 / vec2(textureSize(uShadowMap, 0));
  float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    s += texture(uShadowMap, vec3(p.xy + vec2(x, y) * px * 1.2, p.z - 0.0006));
  s /= 9.0;
  vec2 e = abs(p.xy * 2.0 - 1.0);
  return mix(s, 1.0, smoothstep(0.85, 1.0, max(e.x, e.y)));
}

vec3 ambientAt(vec3 n) {
  // Wide blur of the sky, tinted by light bounced off the sea when facing down.
  vec3 up = envSample(normalize(vec3(n.x, max(n.y, 0.0) + 0.6, n.z)), 6.0);
  return 1.45 * mix(up * vec3(0.42, 0.48, 0.5), up, sat(n.y * 0.5 + 0.5));
}

vec3 shade(vec3 albedo, float rough, float f0, vec3 n, vec3 pos, float shadow) {
  vec3 v = normalize(uCamPos - pos);
  // Water fills the pores: darker and shinier.
  float wet = uWet * sat(n.y * 0.6 + 0.55);
  if (wet > 0.0) {
    // Drops landing on wet, upward-facing surfaces.
    vec2 r = rainRings(pos.xz * 1.7, uRain, length(uCamPos - pos)) * smoothstep(0.8, 0.97, n.y) * uWet * 0.35;
    n = normalize(n - vec3(r.x, 0.0, r.y));
  }
  albedo *= mix(1.0, 0.55, wet * smoothstep(0.1, 0.7, rough));
  rough = mix(rough, 0.16, wet * 0.8);
  f0 = max(f0, 0.022 * wet);
  float ndl = sat(dot(n, uLightDir)), ndv = sat(dot(n, v)) + 1e-3;
  vec3 h = normalize(uLightDir + v);
  float ndh = sat(dot(n, h)), a = rough * rough, a2 = a * a;
  float d = a2 / (PI * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0) + 1e-6);
  float k = a * 0.5 + 1e-3;
  float g = 0.25 / ((ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k));
  float fh = f0 + (1.0 - f0) * pow(1.0 - sat(dot(h, v)), 5.0);
  vec3 direct = uLightColor * shadow * ndl * (albedo / PI * (1.0 - fh) + min(d * g * fh, 40.0));
  float fv = f0 + (max(1.0 - rough, f0) - f0) * pow(1.0 - ndv, 5.0);
  vec3 r = reflect(-v, n);
  vec3 spec = envSample(r, rough * 6.0) * smoothstep(-0.4, 0.2, r.y);
  return direct + albedo * ambientAt(n) + spec * fv + albedo * (uFlash * (0.35 + 0.65 * sat(n.y)) + lampLight(pos, n));
}
