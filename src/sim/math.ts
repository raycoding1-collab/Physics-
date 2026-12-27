/** Small math helpers shared by simulation and rendering. No browser APIs. */

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface Vec3 { x: number; y: number; z: number }
export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const length3 = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
export const normalize3 = (v: Vec3): Vec3 => {
  const l = length3(v) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/** Small, fast, seedable random generator (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1. */
export function noise2(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  return lerp(
    lerp(hash2(ix, iz), hash2(ix + 1, iz), u),
    lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), u),
    v,
  );
}

export function fbm2(x: number, z: number, octaves: number): number {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x, z);
    norm += amp;
    amp *= 0.5;
    // Rotate between octaves to hide the lattice.
    const nx = x * 1.6 + z * 1.2 + 17.3;
    z = -x * 1.2 + z * 1.6 + 9.1;
    x = nx;
  }
  return sum / norm;
}
