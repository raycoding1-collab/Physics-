import { clamp, makeRng, type Vec3 } from './math';
import type { Heightfield } from './terrain';

/**
 * The one wave model. The shader gets `uniformsA/B` from here and evaluates the
 * same sum, so what you see is what the physics floats on.
 *
 * Wavelength, direction and speed never change. Weather only changes amplitude,
 * because changing the others at a large time value would make the sea jump.
 */
export const NUM_WAVES = 24;
export const GRAVITY = 9.81;
/** Direction the wind blows towards. */
export const WIND_DIR = (() => { const a = 1.95; return { x: Math.cos(a), z: Math.sin(a) }; })();
/** Upper bound on the summed steepness. Below 1 the surface can never fold over itself. */
export const MAX_STEEPNESS = 0.94;
/** Water depth scale over which waves flatten near the shore, and what is left at the waterline. */
export const SHOAL_DEPTH = 5;
export const SHOAL_MIN = 0.05;

const L_MIN = 4.4, L_MAX = 190;

/** Significant wave height in metres (the average of the highest third). */
export const significantHeight = (storm: number) => 0.3 + 5.7 * Math.pow(clamp(storm, 0, 1), 1.45);

export interface WavePoint {
  /** Surface position and water velocity there. */
  height: number;
  vx: number; vy: number; vz: number;
  /** Surface normal. */
  nx: number; ny: number; nz: number;
  /** How much the surface is bunched together, high on breaking crests. */
  squeeze: number;
  /** Rest coordinates of the surface point. Pass back in to speed up the next lookup. */
  rx: number; rz: number;
}
export const wavePoint = (): WavePoint => ({ height: 0, vx: 0, vy: 0, vz: 0, nx: 0, ny: 1, nz: 0, squeeze: 0, rx: NaN, rz: NaN });

/** Where the last evaluated particle is, and how its position changes with its rest position. */
const E = { x: 0, z: 0, a: 1, b: 0, c: 1 };

export class WaveField {
  time = 0;
  private readonly kx = new Float64Array(NUM_WAVES);
  private readonly kz = new Float64Array(NUM_WAVES);
  private readonly k = new Float64Array(NUM_WAVES);
  private readonly omega = new Float64Array(NUM_WAVES);
  private readonly phase0 = new Float64Array(NUM_WAVES);
  readonly amp = new Float64Array(NUM_WAVES);
  private readonly phase = new Float64Array(NUM_WAVES);
  /** Horizontal over vertical motion, 1 for a full Gerstner wave. */
  chop = 1;
  /** kx, kz, amplitude, phase. */
  readonly uniformsA = new Float32Array(NUM_WAVES * 4);
  /** Horizontal amplitude x and z, wavenumber, angular frequency. */
  readonly uniformsB = new Float32Array(NUM_WAVES * 4);

  constructor(readonly terrain: Heightfield | null = null) {
    const rnd = makeRng(7);
    const wind = Math.atan2(WIND_DIR.z, WIND_DIR.x);
    for (let i = 0; i < NUM_WAVES; i++) {
      const t = (i + (rnd() - 0.5) * 0.6) / (NUM_WAVES - 1);
      const k = (2 * Math.PI) / (L_MIN * Math.pow(L_MAX / L_MIN, clamp(t, 0, 1)));
      // Short waves fan out more than long ones. Alternate sides for an even spread.
      const spread = (1.15 - 0.75 * t) * (0.25 + 0.75 * rnd()) * (i % 2 ? 1 : -1);
      this.k[i] = k;
      this.kx[i] = k * Math.cos(wind + spread);
      this.kz[i] = k * Math.sin(wind + spread);
      this.omega[i] = Math.sqrt(GRAVITY * k);
      this.phase0[i] = rnd() * 2 * Math.PI;
    }
    this.set(0, 0);
  }

  /** Sets the moment in time and the sea state (0 calm to 1 violent storm). */
  set(time: number, storm: number): void {
    this.time = time;
    const s = clamp(storm, 0, 1);
    const peakL = 17 * Math.pow(108 / 17, Math.pow(s, 0.7));
    const wp = Math.sqrt((GRAVITY * 2 * Math.PI) / peakL);
    let energy = 0;
    for (let i = 0; i < NUM_WAVES; i++) {
      const r = wp / this.omega[i]!;
      const a2 = Math.pow(r, 5.2) * Math.exp(-1.25 * r * r * r * r);
      this.amp[i] = Math.sqrt(a2);
      energy += a2 / 2;
    }
    const scale = significantHeight(s) / (4 * Math.sqrt(energy));
    let steep = 0;
    for (let i = 0; i < NUM_WAVES; i++) {
      this.amp[i]! *= scale;
      steep += this.amp[i]! * this.k[i]!;
    }
    this.chop = Math.min(1.2, MAX_STEEPNESS / steep);
    const A = this.uniformsA, B = this.uniformsB;
    for (let i = 0; i < NUM_WAVES; i++) {
      const p = (this.phase0[i]! + this.omega[i]! * time) % (2 * Math.PI);
      this.phase[i] = p;
      const h = (this.chop * this.amp[i]!) / this.k[i]!;
      A[i * 4] = this.kx[i]!; A[i * 4 + 1] = this.kz[i]!; A[i * 4 + 2] = this.amp[i]!; A[i * 4 + 3] = p;
      B[i * 4] = h * this.kx[i]!; B[i * 4 + 1] = h * this.kz[i]!; B[i * 4 + 2] = this.k[i]!; B[i * 4 + 3] = this.omega[i]!;
    }
  }

  /** How much of the open-sea wave height is left over this seabed. */
  shoal(x: number, z: number): number {
    if (!this.terrain) return 1;
    const depth = Math.max(0, -this.terrain.heightAt(x, z));
    return SHOAL_MIN + (1 - SHOAL_MIN) * (1 - Math.exp(-depth / SHOAL_DEPTH));
  }

  /** Where the water particle that rests at (x0, z0) is now. Same sum as waveOffset() in waves.glsl. */
  displace(x0: number, z0: number, out: Vec3): Vec3 {
    let dx = 0, dy = 0, dz = 0;
    for (let i = 0; i < NUM_WAVES; i++) {
      const kx = this.kx[i]!, kz = this.kz[i]!, a = this.amp[i]!;
      const th = kx * x0 + kz * z0 - this.phase[i]!;
      const s = Math.sin(th), h = (this.chop * a) / this.k[i]!;
      dx -= h * kx * s; dz -= h * kz * s; dy += a * Math.cos(th);
    }
    const f = this.shoal(x0, z0);
    out.x = x0 + dx * f; out.y = dy * f; out.z = z0 + dz * f;
    return out;
  }

  /**
   * Finds the surface directly above or below (x, z). Waves move water sideways,
   * so this searches for the particle that is there now.
   */
  sample(x: number, z: number, out: WavePoint, tolerance = 0.002): WavePoint {
    // Start from the last answer when it is still close.
    if (!(Math.abs(out.rx - x) < 12 && Math.abs(out.rz - z) < 12)) { out.rx = x; out.rz = z; }
    for (let n = 0; ; n++) {
      this.evaluate(out.rx, out.rz, out);
      const ex = x - E.x, ez = z - E.z;
      if (ex * ex + ez * ez < tolerance * tolerance || n > 40) return out;
      if (n < 4) {
        // Newton step, usually exact enough after one or two.
        const d = 1 / (E.a * E.c - E.b * E.b);
        out.rx += (E.c * ex - E.b * ez) * d; out.rz += (E.a * ez - E.b * ex) * d;
      } else {
        // Slower, but certain to converge while the steepness limit holds.
        out.rx += ex; out.rz += ez;
      }
    }
  }

  private evaluate(x0: number, z0: number, out: WavePoint): void {
    let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0;
    let xx = 0, xz = 0, zz = 0, yx = 0, yz = 0;
    for (let i = 0; i < NUM_WAVES; i++) {
      const kx = this.kx[i]!, kz = this.kz[i]!, a = this.amp[i]!, w = this.omega[i]!, h = (this.chop * a) / this.k[i]!;
      const th = kx * x0 + kz * z0 - this.phase[i]!;
      const s = Math.sin(th), c = Math.cos(th), hx = h * kx, hz = h * kz;
      x -= hx * s; z -= hz * s; y += a * c;
      vy += a * w * s; vx += hx * w * c; vz += hz * w * c;
      yx -= a * kx * s; yz -= a * kz * s;
      xx -= hx * kx * c; xz -= hx * kz * c; zz -= hz * kz * c;
    }
    const f = this.shoal(x0, z0);
    out.height = y * f;
    out.vx = vx * f; out.vy = vy * f; out.vz = vz * f;
    // Normal = dP/dz0 x dP/dx0.
    const ax = 1 + xx * f, ay = yx * f, az = xz * f, bx = xz * f, by = yz * f, bz = 1 + zz * f;
    const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
    const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    out.nx = nx * l; out.ny = ny * l; out.nz = nz * l;
    out.squeeze = 1 - ny;
    E.x = x0 + x * f; E.z = z0 + z * f; E.a = ax; E.b = az; E.c = bz;
  }

  /** Surface height at (x, z). */
  heightAt(x: number, z: number): number {
    return this.sample(x, z, this.scratch).height;
  }
  private readonly scratch = wavePoint();
}
