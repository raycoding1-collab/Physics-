import { clamp, type Vec3 } from './math';
import type { Body } from './physics/body';
import { GRAVITY, WIND_DIR, wavePoint, type WaveField, type WavePoint } from './waves';

export const WATER_DENSITY = 1025;
const AIR_DENSITY = 1.2;
/** Water dragged along with a moving body, as a share of the water it displaces. */
const ADDED_MASS = 0.45;

/** One small piece of a body: its centre, volume and half size, in the body frame. */
export interface FloatPoint { x: number; y: number; z: number; volume: number; hx: number; hy: number; hz: number }

export interface FloatOptions {
  points: FloatPoint[];
  /** Drag factor and area (m2) facing each body axis. */
  drag: Vec3; area: Vec3;
  /** Damping of slow motion, per second. */
  calm?: number;
}

/** What the water does to one body. Holds the latest result for foam, splashes and wetness. */
export class Floater {
  readonly points: FloatPoint[];
  private readonly drag: Vec3;
  private readonly area: Vec3;
  private readonly calm: number;
  private readonly volume: number;
  /** Share of the volume under water, 0..1. */
  submerged = 0;
  /** Speed against the water, m/s. */
  slip = 0;
  /** Downward speed into the water while entering it. */
  impact = 0;
  /** Change of the submerged share, per second. */
  rising = 0;
  /** Water surface at the body's centre. */
  readonly surface: WavePoint = wavePoint();
  private patch: WavePoint[] = [];

  constructor(readonly body: Body, o: FloatOptions) {
    this.points = o.points;
    this.drag = o.drag; this.area = o.area; this.calm = o.calm ?? 0.9;
    this.volume = o.points.reduce((s, p) => s + p.volume, 0);
  }

  /** Splits a box or sphere into cells: 27 for blocks, more along the long side of planks. */
  static forBody(b: Body): Floater {
    const h = b.shape.half, pts: FloatPoint[] = [];
    if (b.shape.sphere) {
      const r = h.x;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        if (Math.abs(i) + Math.abs(j) + Math.abs(k) === 3) continue;
        const s = r * 0.6;
        pts.push({ x: i * s, y: j * s, z: k * s, volume: 0, hx: s / 2, hy: s / 2, hz: s / 2 });
      }
      for (const p of pts) p.volume = b.volume / pts.length;
      const a = Math.PI * r * r;
      return new Floater(b, { points: pts, drag: { x: 0.5, y: 0.6, z: 0.5 }, area: { x: a, y: a, z: a } });
    }
    const n = (s: number) => clamp(Math.round((2 * s) / 0.34), 1, 9);
    const nx = n(h.x), ny = n(h.y), nz = n(h.z);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      pts.push({
        x: h.x * ((2 * i + 1) / nx - 1), y: h.y * ((2 * j + 1) / ny - 1), z: h.z * ((2 * k + 1) / nz - 1),
        volume: b.volume / (nx * ny * nz), hx: h.x / nx, hy: h.y / ny, hz: h.z / nz,
      });
    }
    return new Floater(b, { points: pts, drag: { x: 1.05, y: 1.15, z: 1.05 }, area: { x: 4 * h.y * h.z, y: 4 * h.x * h.z, z: 4 * h.x * h.y } });
  }

  /** Applies gravity, buoyancy, water drag and wind for one step. */
  apply(waves: WaveField, wind: number, dt: number): void {
    const b = this.body, m = b.mass, R = b.r, c = b.c, s = this.surface;
    waves.sample(c.x, c.z, s, 0.01);
    let sub = 0, slip = 0;
    const F = { x: 0, y: -m * GRAVITY, z: 0 }, T = { x: 0, y: 0, z: 0 };
    const before = this.submerged;
    if (c.y - b.reach * 1.6 < s.height + 1.5) {
      const h = b.shape.half, o = b.shape.sphere;
      const ex = o ? h.x : Math.abs(R[0]!) * h.x + Math.abs(R[1]!) * h.y + Math.abs(R[2]!) * h.z;
      const ez = o ? h.x : Math.abs(R[6]!) * h.x + Math.abs(R[7]!) * h.y + Math.abs(R[8]!) * h.z;
      // Exact surface at a few spots under the body, blended in between.
      const nx = clamp(Math.ceil((2 * ex) / 0.9), 1, 7), nz = clamp(Math.ceil((2 * ez) / 0.9), 1, 7);
      const x0 = c.x - ex, z0 = c.z - ez, sx = (2 * ex) / nx, sz = (2 * ez) / nz;
      while (this.patch.length < (nx + 1) * (nz + 1)) this.patch.push(wavePoint());
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) waves.sample(x0 + i * sx, z0 + j * sz, this.patch[j * (nx + 1) + i]!, 0.01);
      const drift = 0.018 * wind;
      const area = this.area, drag = this.drag;
      for (const p of this.points) {
        const rx = R[0]! * p.x + R[1]! * p.y + R[2]! * p.z, ry = R[3]! * p.x + R[4]! * p.y + R[5]! * p.z, rz = R[6]! * p.x + R[7]! * p.y + R[8]! * p.z;
        const u = clamp((b.p.x + rx - x0) / sx, 0, nx - 1e-6), v = clamp((b.p.z + rz - z0) / sz, 0, nz - 1e-6);
        const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * (nx + 1) + i;
        const A = this.patch[k]!, B = this.patch[k + 1]!, C = this.patch[k + nx + 1]!, D = this.patch[k + nx + 2]!;
        const wa = (1 - fu) * (1 - fv), wb = fu * (1 - fv), wc = (1 - fu) * fv, wd = fu * fv;
        const depth = A.height * wa + B.height * wb + C.height * wc + D.height * wd - (b.p.y + ry);
        const half = Math.abs(R[3]!) * p.hx + Math.abs(R[4]!) * p.hy + Math.abs(R[5]!) * p.hz;
        const f = clamp(0.5 + depth / (2 * half), 0, 1);
        if (f <= 0) continue;
        sub += p.volume * f;
        // Wave motion fades with depth.
        const fade = Math.exp(-0.12 * Math.max(0, depth));
        const ny = A.ny * wa + B.ny * wb + C.ny * wc + D.ny * wd;
        const lift = WATER_DENSITY * GRAVITY * p.volume * f;
        // Pressure pushes along the surface normal, so things slide down wave faces.
        let fx = lift * fade * (A.nx * wa + B.nx * wb + C.nx * wc + D.nx * wd) / ny;
        let fy = lift;
        let fz = lift * fade * (A.nz * wa + B.nz * wb + C.nz * wc + D.nz * wd) / ny;

        const vx = b.v.x + b.w.y * rz - b.w.z * ry - fade * (A.vx * wa + B.vx * wb + C.vx * wc + D.vx * wd) - drift * fade * WIND_DIR.x;
        const vy = b.v.y + b.w.z * rx - b.w.x * rz - fade * (A.vy * wa + B.vy * wb + C.vy * wc + D.vy * wd);
        const vz = b.v.z + b.w.x * ry - b.w.y * rx - fade * (A.vz * wa + B.vz * wb + C.vz * wc + D.vz * wd) - drift * fade * WIND_DIR.z;
        const speed = Math.hypot(vx, vy, vz);
        const part = (p.volume / this.volume) * f;
        slip += speed * part;
        // Drag along each body axis, so a hull slides forward more easily than sideways.
        const q = 0.5 * WATER_DENSITY * speed * part, lin = this.calm * WATER_DENSITY * p.volume * f;
        const most = (0.4 * m * (p.volume / this.volume)) / dt; // never enough to reverse the motion in one step
        const lx = -(R[0]! * vx + R[3]! * vy + R[6]! * vz) * Math.min(most, q * drag.x * area.x + lin);
        const ly = -(R[1]! * vx + R[4]! * vy + R[7]! * vz) * Math.min(most, q * drag.y * area.y + lin);
        const lz = -(R[2]! * vx + R[5]! * vy + R[8]! * vz) * Math.min(most, q * drag.z * area.z + lin * (drag.z / drag.x));
        fx += R[0]! * lx + R[1]! * ly + R[2]! * lz;
        fy += R[3]! * lx + R[4]! * ly + R[5]! * lz;
        fz += R[6]! * lx + R[7]! * ly + R[8]! * lz;

        F.x += fx; F.y += fy; F.z += fz;
        T.x += ry * fz - rz * fy; T.y += rz * fx - rx * fz; T.z += rx * fy - ry * fx;
      }
    }
    this.submerged = sub / this.volume;
    this.slip = slip;
    const entering = (this.submerged - before) / dt;
    this.rising = entering;
    this.impact = entering > 1.5 ? Math.max(0, Math.hypot(b.v.x - s.vx, b.v.y - s.vy, b.v.z - s.vz)) : 0;

    // Wind on whatever is above the water.
    const ax = WIND_DIR.x * wind - b.v.x, az = WIND_DIR.z * wind - b.v.z, ay = -b.v.y;
    const a = Math.hypot(ax, ay, az) * 0.5 * AIR_DENSITY * (1 - this.submerged) * (this.area.x + this.area.y + this.area.z) / 3;
    F.x += a * ax; F.y += a * ay; F.z += a * az;
    const cx = c.x - b.p.x, cy = c.y - b.p.y, cz = c.z - b.p.z;
    T.x += a * (cy * az - cz * ay); T.y += a * (cz * ax - cx * az); T.z += a * (cx * ay - cy * ax);

    const heavier = m / (m + ADDED_MASS * WATER_DENSITY * sub);
    const k = (dt * heavier) / m;
    b.v.x += F.x * k; b.v.y += F.y * k; b.v.z += F.z * k;
    b.spin(T.x * dt * heavier, T.y * dt * heavier, T.z * dt * heavier);
  }
}
