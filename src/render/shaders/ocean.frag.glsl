#include "common.glsl"
#include "lit.glsl"
#include "waves.glsl"
in vec3 vPos;
in vec2 vRest;
uniform sampler2D uSceneColor;
uniform sampler2D uSceneDepth;
uniform sampler2D uRipples;
uniform sampler2D uNoise;
uniform mat4 uView;
uniform float uDrift;
uniform float uStorm;
uniform float uFoamAmount;
uniform sampler2D uFoamMap;      // foam and ripples left by objects
uniform vec3 uFoamArea;          // centre x, z, size
out vec4 oColor;

// Unit-strength ripple slopes and their variance for one layer, turned to face downwind.
vec4 rippleLayer(vec2 p, float size, float speed, float turn) {
  vec2 w = uWindDir;
  float c = cos(turn), s = sin(turn);
  w = vec2(c * w.x - s * w.y, s * w.x + c * w.y);
  vec2 q = vec2(dot(p, w) - uDrift * speed, dot(p, vec2(-w.y, w.x)));
  vec4 t = texture(uRipples, q / size);
  vec2 sl = t.x * w + t.y * vec2(-w.y, w.x);
  return vec4(sl, max(t.z + t.w - dot(t.xy, t.xy), 0.0), 0.0);
}

#if SSR_STEPS > 0
// Follows the reflected ray through the depth image. Alpha is how much to trust the hit.
vec4 screenReflection(vec3 pos, vec3 dir, float dither) {
  float t = 0.3, dt = 0.45;
  t += dt * dither;
  for (int i = 0; i < SSR_STEPS; i++) {
    vec3 p = pos + dir * t;
    vec4 c = uViewProj * vec4(p, 1.0);
    if (c.w <= 0.0) break;
    vec2 uv = c.xy / c.w * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float z = textureLod(uSceneDepth, uv, 0.0).r;
    float gap = c.w - linearDepth(z);
    if (gap > 0.0 && gap < 0.5 + dt * 1.6 && z < 1.0 && worldFromDepth(uv, z).y > pos.y - 0.05) {
      // Refine between the last two steps.
      float a = t - dt, b = t;
      for (int k = 0; k < 4; k++) {
        float m = 0.5 * (a + b);
        vec4 cm = uViewProj * vec4(pos + dir * m, 1.0);
        vec2 um = cm.xy / cm.w * 0.5 + 0.5;
        if (cm.w > linearDepth(textureLod(uSceneDepth, um, 0.0).r)) { b = m; uv = um; } else a = m;
      }
      vec2 e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv);
      return vec4(textureLod(uSceneColor, uv, 0.0).rgb, e.x * e.y);
    }
    dt *= 1.24;
    t += dt;
  }
  return vec4(0.0);
}
#endif

void main() {
  vec2 suv = gl_FragCoord.xy / uResolution;
  vec3 toCam = uCamPos - vPos;
  float dist = length(toCam);
  vec3 v = toCam / dist;
  float spacing = max(length(dFdx(vRest)), length(dFdy(vRest)));

  WaveShape wave = waveShape(vRest, spacing * 1.5);
  float bed = seabed(vPos.xz);
  float column = vPos.y - bed;                    // water depth straight down

  // --- Fine ripples, stronger in gusty patches and in wind ---
  float patches = texture(uNoise, vRest * 0.0031 + uDrift * 0.0006 * uWindDir).r;
  patches = mix(0.45, 1.35, smoothstep(0.3, 0.7, patches));
  float mss = (0.0022 + 0.0026 * uWind) * mix(patches, 1.0, uStorm);
  mss *= mix(0.35, 1.0, smoothstep(0.0, 2.0, column));
  vec4 r1 = rippleLayer(vRest, 23.0, 1.7, 0.35), r2 = rippleLayer(vRest, 8.3, 1.0, -0.3), r3 = rippleLayer(vRest, 2.9, 0.6, 0.1), r4 = rippleLayer(vRest, 1.07, 0.35, -0.6);
  vec2 slope = (r1.xy * 0.5 + r2.xy * 0.5 + r3.xy * 0.55 + r4.xy * 0.45) * sqrt(mss * 0.5);
  float lost = (r1.z * 0.25 + r2.z * 0.25 + r3.z * 0.3 + r4.z * 0.2) * mss * 0.5 + wave.lost;

  slope += rainRings(vPos.xz, uRain, dist);
  lost += 0.004 * uRain * smoothstep(8.0, 40.0, dist);   // far rings just roughen the surface

  // Foam and rings around objects.
  vec2 muv = (vRest - uFoamArea.xy) / uFoamArea.z + 0.5, mpx = 1.0 / vec2(textureSize(uFoamMap, 0));
  vec4 local = vec4(0.0);
  if (all(greaterThan(muv, vec2(0.0))) && all(lessThan(muv, vec2(1.0)))) {
    local = texture(uFoamMap, muv);
    vec2 rs = vec2(texture(uFoamMap, muv + vec2(mpx.x, 0.0)).g - texture(uFoamMap, muv - vec2(mpx.x, 0.0)).g,
      texture(uFoamMap, muv + vec2(0.0, mpx.y)).g - texture(uFoamMap, muv - vec2(0.0, mpx.y)).g) / (2.0 * mpx * uFoamArea.z);
    slope += clamp(rs, -0.6, 0.6);
  }

  vec3 n = wave.normal;
  n = normalize(n + vec3(-slope.x, 0.0, -slope.y) * n.y);
  // Never face away from the viewer: that reads as black holes on distant waves.
  float nv = dot(n, v);
  if (nv < 0.02) n = normalize(n + v * (0.02 - nv));
  float ndv = max(dot(n, v), 0.02);

  float alpha2 = clamp(2.0 * lost + 0.0012, 0.0012, 0.5);   // roughness^2 from everything too small to see
  float sigma = sqrt(alpha2);

  // --- What lies below, bent by the surface ---
  float zHere = linearDepth(gl_FragCoord.z);
  float zBack = linearDepth(texture(uSceneDepth, suv).r);
  vec2 bend = (uView * vec4(n - vec3(0, 1, 0), 0.0)).xy;
  float thick = max(zBack - zHere, 0.0);
  vec2 ruv = suv + bend * 0.45 * min(thick, 3.0) / max(zHere, 1.0) * vec2(uResolution.y / uResolution.x, 1.0);
  ruv = clamp(ruv, vec2(0.001), vec2(0.999));
  float zr = texture(uSceneDepth, ruv).r;
  if (linearDepth(zr) < zHere) { ruv = suv; zr = texture(uSceneDepth, suv).r; }
  vec3 below = texture(uSceneColor, ruv).rgb;
  vec3 floorPos = worldFromDepth(ruv, min(zr, 0.99999));
  float path = zr >= 1.0 ? 200.0 : length(floorPos - vPos);
  float down = zr >= 1.0 ? 200.0 : max(vPos.y - floorPos.y, 0.0);

  float shadow = shadowAt(vPos + vec3(0.0, 0.05, 0.0), vec3(0, 1, 0));
  vec3 sunIn = uLightColor * max(uLightDir.y, 0.0) * mix(0.35, 1.0, shadow);
  vec3 skyIn = envSample(vec3(0.0, 1.0, 0.0), 6.0);

  // Sand and foam stirred up near the shore and in storms make the water milkier.
  float murk = mix(0.0, 1.0, uStorm) * mix(1.0, 0.25, smoothstep(0.0, 12.0, column));
  vec3 absorb = mix(vec3(0.42, 0.085, 0.06), vec3(0.55, 0.3, 0.28), murk);
  vec3 body = mix(vec3(0.006, 0.045, 0.06), vec3(0.035, 0.07, 0.072), uStorm * 0.6 + murk * 0.4);
  vec3 trans = exp(-absorb * (path + down * 0.6));
  // Light focused by ripples onto the seabed.
  float caustic = texture(uNoise, floorPos.xz * 0.11 + uDrift * 0.012).a * texture(uNoise, floorPos.xz * 0.083 - uDrift * 0.015).a;
  below *= 1.0 + caustic * 2.2 * smoothstep(0.05, 0.6, down) * exp(-down * 0.35) * (1.0 - uStorm) * shadow * min(1.0, uLightColor.r * 0.2);
  vec3 scatterLight = sunIn / PI * 0.9 + skyIn + uFlash * 0.4;
  vec3 color = below * trans + body * scatterLight * (1.0 - trans);

  // Light shining through thin wave tops towards the viewer.
  float lift = max(vPos.y, 0.0) / (1.0 + 4.0 * uStorm);
  float back = pow(sat(dot(v, -normalize(vec3(uLightDir.x, 0.15, uLightDir.z)))), 3.0);
  float tilt = sat(0.9 - n.y) * 3.0 + 0.15;
  color += vec3(0.012, 0.11, 0.085) * uLightColor * back * lift * tilt * 0.35 * shadow;

  // --- Reflection ---
  vec3 h = reflect(-v, n);
  // A rough patch of sea reflects, on average, sky from higher up.
  h.y = max(h.y, 0.0) + sigma * 0.45 * (1.0 - ndv);
  h = normalize(h);
  vec3 refl = envSample(h, 0.6 + sigma * 7.5);
#if SSR_STEPS > 0
  if (dist < 400.0) {
    vec3 rd = reflect(-v, normalize(mix(wave.normal, n, 0.6)));
    rd.y = max(rd.y, 0.03);
    vec4 hit = screenReflection(vPos, normalize(rd), hash12(gl_FragCoord.xy));
    refl = mix(refl, hit.rgb, hit.a * (1.0 - smoothstep(0.1, 0.45, sigma)));
  }
#endif
  // Mean Fresnel reflection of a rough sea (Bruneton et al. 2010).
  float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
  color = mix(color, refl, fresnel);

  // --- Sun glitter ---
  vec3 hv = normalize(uLightDir + v);
  float ndh = max(dot(n, hv), 0.0), ndl = max(dot(n, uLightDir), 0.0);
  float a2 = max(alpha2, 0.0025);
  float d = a2 / (PI * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0));
  float fh = 0.02 + 0.98 * pow(1.0 - max(dot(hv, v), 0.0), 5.0);
  float vis = 0.25 / (mix(ndl, 1.0, sigma * 0.5) * mix(ndv, 1.0, sigma * 0.5) + 0.02);
  color += uLightColor * shadow * min(d * fh * vis * ndl, 60.0);

  // The boat's lamp on the water.
  vec3 ll = uLampPos.xyz - vPos;
  float ld2 = dot(ll, ll);
  vec3 lh = normalize(normalize(ll) + v);
  float lndh = max(dot(n, lh), 0.0), la2 = max(alpha2, 0.004);
  float ls = la2 / (PI * pow(lndh * lndh * (la2 - 1.0) + 1.0, 2.0)) * (0.02 + 0.98 * pow(1.0 - max(dot(lh, v), 0.0), 5.0));
  color += vec3(1.0, 0.62, 0.28) * uLampPos.w * min(ls * 0.6, 8.0) / (ld2 * 0.12 + 1.0) * 0.5;

  // --- Foam ---
  vec2 fuv = vRest + slope * 0.4;
  float lace = texture(uNoise, fuv * 0.13).a * 0.6 + texture(uNoise, fuv * 0.047 + 0.3).a * 0.4;
  float fine = texture(uNoise, fuv * 0.61 + uDrift * 0.01).b;
  // Crests: where waves bunch the surface together.
  float crest = smoothstep(mix(0.24, 0.06, uStorm), mix(0.6, 0.3, uStorm), wave.squeeze) * smoothstep(0.05, 0.4, uStorm);
  // Long streaks blown downwind.
  vec2 wp = vec2(dot(fuv, uWindDir) * 0.016, dot(fuv, vec2(-uWindDir.y, uWindDir.x)) * 0.11);
  float streak = smoothstep(0.52, 0.8, texture(uNoise, wp).r) * uFoamAmount * 0.55;
  // Shore: a line at the edge, plus bands that roll in.
  float edge = 1.0 - smoothstep(0.0, 0.3 + 0.5 * uStorm, column);
  float shoreZone = 1.0 - smoothstep(0.2, 1.8 + 4.5 * uStorm, column);
  float band = sin(column * mix(5.0, 1.6, uStorm) + uTime * 0.9 + texture(uNoise, vPos.xz * 0.02).r * 6.0) * 0.5 + 0.5;
  float shore = max(edge * 0.9, shoreZone * (0.18 + 0.62 * pow(band, 3.0)));
  // A thin line where anything pokes through the surface.
  float touch = (1.0 - smoothstep(0.0, 0.35, thick)) * 0.65 * step(0.6, column);
  float amount = sat(max(max(crest, shore), max(streak, touch)) + local.r * 0.85);
  float foam = smoothstep(1.0 - amount, 1.35 - amount * 0.75, lace * 0.75 + fine * 0.45) * smoothstep(0.0, 0.08, amount);
  foam = mix(foam, amount * 0.55, smoothstep(0.15, 1.2, spacing));   // average it out far away
  vec3 fn = normalize(n + vec3(0.0, 0.6, 0.0));
  vec3 foamLight = uLightColor * shadow * (sat(dot(fn, uLightDir)) * 0.85 + 0.1) / PI + ambientAt(fn) + uFlash + lampLight(vPos, fn);
  color = mix(color, vec3(0.86, 0.9, 0.92) * foamLight, foam * 0.92);

  // Fade in at the very edge so the sea does not cut into the beach.
  color = mix(below, color, smoothstep(0.0, 0.06, max(thick, column * 0.6)));

  oColor = vec4(applyFog(color, vPos), 1.0);
}
