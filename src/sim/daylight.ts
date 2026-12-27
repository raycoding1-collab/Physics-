import { lerp, normalize3, smoothstep, type Vec3 } from './math';

/** Sun, moon, their colours and the camera exposure for a time of day. */
export interface Daylight {
  sunDir: Vec3;
  moonDir: Vec3;
  /** The one light that casts shadows: the sun, or the moon at night. */
  lightDir: Vec3;
  lightColor: Vec3;
  /** Same light as seen up at the clouds, which stay lit a little longer after sunset. */
  cloudLight: Vec3;
  exposure: number;
  night: number;
}

export const SUN_POWER = 20;
export const MOON_POWER = 0.32;

// Same atmosphere as atmosphere.glsl.
const R = 6.36e6;
const RAYLEIGH = [5.8e-6, 13.5e-6, 33.1e-6], MIE = 6.5e-6, OZONE = [1.0e-6, 3.1e-6, 0.12e-6];

/** Share of light left after passing through the air towards a body at sin(elevation) = y. */
function transmittance(y: number, altitude: number): Vec3 {
  const n = 24, top = 60000, r0 = R + altitude;
  const b = r0 * y;
  const len = -b + Math.sqrt(b * b + (R + top) ** 2 - r0 * r0);
  let dr = 0, dm = 0, dz = 0;
  for (let i = 0; i < n; i++) {
    // More samples near the ground, where the air is.
    const t0 = len * (i / n) ** 2, t1 = len * ((i + 1) / n) ** 2, t = (t0 + t1) / 2;
    const h = Math.max(0, Math.sqrt(r0 * r0 + t * t + 2 * b * t) - R);
    dr += Math.exp(-h / 8000) * (t1 - t0);
    dm += Math.exp(-h / 1200) * (t1 - t0);
    dz += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * (t1 - t0);
  }
  const f = (i: number) => Math.exp(-(RAYLEIGH[i]! * dr + MIE * dm + OZONE[i]! * dz));
  return { x: f(0), y: f(1), z: f(2) };
}

export function daylight(hour: number, sunDim: number, cloudDark: number): Daylight {
  const a = ((hour - 6) / 12) * Math.PI;
  const sunDir = normalize3({ x: Math.sin(a) * 0.35, y: Math.sin(a) * 0.94, z: Math.cos(a) });
  const moonDir = normalize3({ x: -sunDir.x + 0.3, y: -sunDir.y * 0.8 + 0.12, z: -sunDir.z });
  const y = sunDir.y;
  // Both lights are out when one hands over to the other, so the switch cannot be seen.
  const useSun = y > -0.05;
  const up = useSun ? smoothstep(-0.02, 0.012, y) : smoothstep(-0.06, -0.17, y) * smoothstep(-0.02, 0.1, moonDir.y);
  const dir = useSun ? sunDir : moonDir;
  const lightDir = dir.y < 0.015 ? normalize3({ ...dir, y: 0.015 }) : dir;
  const power = useSun ? SUN_POWER : MOON_POWER;
  const low = transmittance(Math.max(dir.y, 0), 5), high = transmittance(Math.max(dir.y, -0.02), 2200);
  const highUp = useSun ? smoothstep(-0.05, 0.0, y) : up;
  const tint = useSun ? { x: 1, y: 1, z: 1 } : { x: 0.72, y: 0.86, z: 1.15 };
  const scale = (t: Vec3, k: number): Vec3 => ({ x: t.x * tint.x * k, y: t.y * tint.y * k, z: t.z * tint.z * k });

  const night = smoothstep(0.02, -0.16, y);
  const day = smoothstep(-0.02, 0.45, y);
  // The eye adapts, but only part of the way: nights stay dark, storms stay gloomy.
  let exposure = lerp(lerp(1.15, 0.42, Math.sqrt(day)), 5.5, night * night);
  exposure *= lerp(1, 2.8, cloudDark * (1 - night * 0.5));
  return {
    sunDir, moonDir, lightDir,
    lightColor: scale(low, power * up * sunDim),
    cloudLight: scale(high, power * highUp),
    exposure, night,
  };
}
