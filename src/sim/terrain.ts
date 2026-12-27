import { clamp, fbm2, smoothstep } from './math';

/** Anything the physics can stand on. */
export interface Ground {
  heightAt(x: number, z: number): number;
  /** Writes the unit surface normal into `out`. */
  normalAt(x: number, z: number, out: { x: number; y: number; z: number }): void;
}

/** Seabed depth far from the island, in metres. */
export const DEEP = 32;

/**
 * Square height grid with bilinear lookup. The same Float32Array is uploaded as
 * a texture, so the shaders read exactly the numbers the physics reads.
 */
export class Heightfield implements Ground {
  readonly data: Float32Array;
  constructor(
    readonly res: number,
    readonly size: number,
    fn: (x: number, z: number) => number,
  ) {
    this.data = new Float32Array(res * res);
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        this.data[j * res + i] = fn((i / (res - 1) - 0.5) * size, (j / (res - 1) - 0.5) * size);
      }
    }
  }

  heightAt(x: number, z: number): number {
    const n = this.res - 1;
    const u = clamp((x / this.size + 0.5) * n, 0, n - 0.0001);
    const v = clamp((z / this.size + 0.5) * n, 0, n - 0.0001);
    const i = Math.floor(u), j = Math.floor(v);
    const fu = u - i, fv = v - j;
    const k = j * this.res + i;
    const d = this.data;
    const a = d[k]! + (d[k + 1]! - d[k]!) * fu;
    const b = d[k + this.res]! + (d[k + this.res + 1]! - d[k + this.res]!) * fu;
    return a + (b - a) * fv;
  }

  normalAt(x: number, z: number, out: { x: number; y: number; z: number }): void {
    const e = this.size / (this.res - 1);
    const nx = this.heightAt(x - e, z) - this.heightAt(x + e, z);
    const nz = this.heightAt(x, z - e) - this.heightAt(x, z + e);
    const l = Math.hypot(nx, 2 * e, nz);
    out.x = nx / l; out.y = (2 * e) / l; out.z = nz / l;
  }
}

export function islandHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const nx = x / (r + 1e-6), nz = z / (r + 1e-6);
  const coast = 37 + 16 * (fbm2(nx * 1.7 + 5.2, nz * 1.7 + 1.3, 3) - 0.5)
    + 5 * (fbm2(x * 0.05 + 40, z * 0.05 + 11, 3) - 0.5);
  const d = coast - r; // metres inland, negative offshore
  if (d > 0) {
    const beach = 0.095 * d;
    const hill = smoothstep(9, 34, d);
    const rough = fbm2(x * 0.075 + 3, z * 0.075 + 8, 5);
    const crag = Math.pow(fbm2(x * 0.05 + 91, z * 0.05 + 23, 4), 2);
    return beach * (1 - 0.5 * hill) + hill * (3.2 + 6 * rough + 13 * crag);
  }
  const u = -d;
  const bumps = smoothstep(4, 40, u) * 3 * (fbm2(x * 0.04, z * 0.04, 4) - 0.5);
  const h = -(0.095 * u + 0.0026 * u * u) + bumps;
  // Ease into the flat deep seabed.
  return h > -DEEP + 6 ? h : -DEEP + 6 * Math.exp((h + DEEP - 6) / 6);
}

export const makeIsland = () => new Heightfield(257, 360, islandHeight);
