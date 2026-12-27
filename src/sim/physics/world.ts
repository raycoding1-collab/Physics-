import type { Vec3 } from '../math';
import type { Ground } from '../terrain';
import type { Body } from './body';
import { collide, collideGround, type Contact, type Manifold } from './collide';

const ITERATIONS = 12;
const RELAX = 4;
const SLOP = 0.004;         // overlap left alone, so resting contacts stay in touch
const MAX_PUSH = 2.5;       // fastest correction of deep overlaps, m/s
const ROLLING = 0.09;       // rolling resistance, about right for sand
const BOUNCE_SPEED = 1;     // slower impacts do not bounce

/** A rope: pulls only when stretched beyond its length. */
export interface Rope {
  a: Body; la: Vec3;
  /** Second body, or null for a fixed world point `lb`. */
  b: Body | null; lb: Vec3;
  length: number; stiffness: number; damping: number;
}

/**
 * Rigid bodies with an iterative contact solver. Each contact remembers its
 * impulse from the last step, which is what lets tall stacks settle.
 */
export class World {
  readonly bodies: Body[] = [];
  readonly ropes: Rope[] = [];
  gravity = 9.81;
  /** Adds other forces (water, wind) before contacts are solved. */
  forces: ((body: Body, dt: number) => void) | null = null;
  private cache = new Map<number, Contact[]>();
  manifolds: Manifold[] = [];

  constructor(readonly ground: Ground | null = null) {}

  add<T extends Body>(b: T): T { this.bodies.push(b); return b; }

  remove(b: Body): void {
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  step(dt: number): void {
    for (const b of this.bodies) {
      Object.assign(b.prevP, b.p);
      Object.assign(b.prevQ, b.q);
      if (!b.invMass) continue;
      if (this.forces) this.forces(b, dt);
      else b.v.y -= this.gravity * dt;
    }
    for (const r of this.ropes) this.pull(r, dt);

    this.findContacts();
    // Impact speeds first: stored impulses would otherwise look like impacts and make stacks bounce.
    for (const m of this.manifolds) this.prepare(m);
    for (const m of this.manifolds) this.warmStart(m);
    for (let i = 0; i < ITERATIONS; i++) for (const m of this.manifolds) this.solve(m, dt, true);
    for (const b of this.bodies) if (b.invMass) b.integrate(dt);
    for (const m of this.manifolds) this.roll(m);
    // Take out the extra speed that pushing overlaps apart added.
    for (let i = 0; i < RELAX; i++) for (const m of this.manifolds) this.solve(m, dt, false);
  }

  private findContacts(): void {
    const list: Manifold[] = [], n = this.bodies.length;
    for (let i = 0; i < n; i++) {
      const a = this.bodies[i]!;
      if (a.invMass && this.ground) collideGround(a, this.ground, list);
      for (let j = i + 1; j < n; j++) {
        const b = this.bodies[j]!;
        if (!a.invMass && !b.invMass) continue;
        const m = collide(a, b);
        if (m) list.push(m);
      }
    }
    // Carry impulses over from contacts that were there last step.
    const next = new Map<number, Contact[]>();
    for (const m of list) {
      const key = m.a.id * 1048576 + (m.b ? m.b.id : 0), old = this.cache.get(key), R = m.a.r, p = m.a.p;
      for (const c of m.points) {
        const x = c.x - p.x, y = c.y - p.y, z = c.z - p.z;
        c.lx = R[0]! * x + R[3]! * y + R[6]! * z;
        c.ly = R[1]! * x + R[4]! * y + R[7]! * z;
        c.lz = R[2]! * x + R[5]! * y + R[8]! * z;
        if (!old) continue;
        let best = 0.0016, hit: Contact | null = null; // within 4 cm
        for (const o of old) {
          const d = (o.lx - c.lx) ** 2 + (o.ly - c.ly) ** 2 + (o.lz - c.lz) ** 2;
          if (d < best) { best = d; hit = o; }
        }
        if (hit) { c.jn = hit.jn; c.jt = hit.jt; c.ju = hit.ju; }
      }
      const same = next.get(key);
      if (same) same.push(...m.points); else next.set(key, [...m.points]);
    }
    this.cache = next;
    this.manifolds = list;
  }

  private prepare(m: Manifold): void {
    const { a, b, nx, ny, nz } = m;
    tangents(m);
    for (const c of m.points) {
      c.rax = c.x - a.p.x; c.ray = c.y - a.p.y; c.raz = c.z - a.p.z;
      if (b) { c.rbx = c.x - b.p.x; c.rby = c.y - b.p.y; c.rbz = c.z - b.p.z; }
      c.mn = 1 / effective(a, b, c, nx, ny, nz);
      c.mt = 1 / effective(a, b, c, T.x, T.y, T.z);
      c.mu = 1 / effective(a, b, c, U.x, U.y, U.z);
      relative(a, b, c);
      c.vn0 = rel.x * nx + rel.y * ny + rel.z * nz;
    }
  }

  private warmStart(m: Manifold): void {
    const { a, b, nx, ny, nz } = m;
    tangents(m);
    for (const c of m.points) {
      apply(a, b, c, nx * c.jn + T.x * c.jt + U.x * c.ju, ny * c.jn + T.y * c.jt + U.y * c.ju, nz * c.jn + T.z * c.jt + U.z * c.ju);
    }
  }

  private solve(m: Manifold, dt: number, correct: boolean): void {
    const { a, b, nx, ny, nz } = m;
    const friction = b ? Math.sqrt(a.friction * b.friction) : a.friction;
    const bounce = b ? Math.max(a.bounce, b.bounce) : a.bounce;
    tangents(m);
    for (const c of m.points) {
      // Friction first, limited by the current normal force.
      relative(a, b, c);
      const vt = rel.x * T.x + rel.y * T.y + rel.z * T.z, vu = rel.x * U.x + rel.y * U.y + rel.z * U.z;
      let jt = c.jt - vt * c.mt, ju = c.ju - vu * c.mu;
      const lim = friction * c.jn, l = Math.hypot(jt, ju);
      if (l > lim) { const k = lim / l; jt *= k; ju *= k; }
      const dtj = jt - c.jt, duj = ju - c.ju;
      c.jt = jt; c.ju = ju;
      apply(a, b, c, T.x * dtj + U.x * duj, T.y * dtj + U.y * duj, T.z * dtj + U.z * duj);

      relative(a, b, c);
      const vn = rel.x * nx + rel.y * ny + rel.z * nz;
      let want = 0;
      if (c.depth < 0) want = c.depth / dt; // may still close this gap
      else if (correct) want = Math.min(((c.depth - SLOP) * 0.2) / dt, MAX_PUSH);
      if (want < 0 && c.depth >= 0) want = 0;
      if (c.vn0 < -BOUNCE_SPEED && c.depth > -0.005) want = Math.max(want, -bounce * c.vn0);
      const jn = Math.max(0, c.jn + (want - vn) * c.mn), d = jn - c.jn;
      c.jn = jn;
      apply(a, b, c, nx * d, ny * d, nz * d);
    }
  }

  /** Balls lose spin where they press into the surface, so they do not roll forever. */
  private roll(m: Manifold): void {
    for (const s of [m.a, m.b]) {
      if (!s || !s.shape.sphere || !s.invMass) continue;
      const w = Math.hypot(s.w.x, s.w.y, s.w.z);
      if (w < 1e-6) continue;
      const loss = (ROLLING * s.shape.half.x * m.points[0]!.jn) / s.inertia.x;
      const k = Math.max(0, 1 - loss / w);
      s.w.x *= k; s.w.y *= k; s.w.z *= k;
    }
  }

  private pull(r: Rope, dt: number): void {
    const p = r.a.toWorld(r.la, P1), q = r.b ? r.b.toWorld(r.lb, P2) : r.lb;
    let x = q.x - p.x, y = q.y - p.y, z = q.z - p.z;
    const l = Math.hypot(x, y, z), over = l - r.length;
    if (over <= 0) return;
    x /= l; y /= l; z /= l;
    const vel = (b: Body, w: Vec3) => {
      const rx = w.x - b.p.x, ry = w.y - b.p.y, rz = w.z - b.p.z;
      return (b.v.x + b.w.y * rz - b.w.z * ry) * x + (b.v.y + b.w.z * rx - b.w.x * rz) * y + (b.v.z + b.w.x * ry - b.w.y * rx) * z;
    };
    const closing = vel(r.a, p) - (r.b ? vel(r.b, q) : 0);
    const j = Math.max(0, r.stiffness * over - r.damping * closing) * dt;
    r.a.impulse(x * j, y * j, z * j, p.x, p.y, p.z);
    if (r.b) r.b.impulse(-x * j, -y * j, -z * j, q.x, q.y, q.z);
  }
}

const T = { x: 0, y: 0, z: 0 }, U = { x: 0, y: 0, z: 0 }, rel = { x: 0, y: 0, z: 0 };
const P1 = { x: 0, y: 0, z: 0 }, P2 = { x: 0, y: 0, z: 0 };

/** Two directions along the surface. Depends only on the normal, so stored friction stays valid. */
function tangents(m: Manifold): void {
  const { nx, ny, nz } = m;
  if (Math.abs(nx) < 0.6) { const l = 1 / Math.hypot(ny, nz); T.x = 0; T.y = nz * l; T.z = -ny * l; } else { const l = 1 / Math.hypot(nx, ny); T.x = -ny * l; T.y = nx * l; T.z = 0; }
  U.x = ny * T.z - nz * T.y; U.y = nz * T.x - nx * T.z; U.z = nx * T.y - ny * T.x;
}

function arm(b: Body, rx: number, ry: number, rz: number, x: number, y: number, z: number): number {
  const cx = ry * z - rz * y, cy = rz * x - rx * z, cz = rx * y - ry * x, I = b.invI;
  return b.invMass + cx * (I[0]! * cx + I[1]! * cy + I[2]! * cz) + cy * (I[3]! * cx + I[4]! * cy + I[5]! * cz) + cz * (I[6]! * cx + I[7]! * cy + I[8]! * cz);
}
const effective = (a: Body, b: Body | null, c: Contact, x: number, y: number, z: number) =>
  arm(a, c.rax, c.ray, c.raz, x, y, z) + (b && b.invMass ? arm(b, c.rbx, c.rby, c.rbz, x, y, z) : 0);

/** Speed of a relative to b at the contact. */
function relative(a: Body, b: Body | null, c: Contact): void {
  const v = a.v, w = a.w;
  rel.x = v.x + w.y * c.raz - w.z * c.ray; rel.y = v.y + w.z * c.rax - w.x * c.raz; rel.z = v.z + w.x * c.ray - w.y * c.rax;
  if (b) {
    const s = b.v, t = b.w;
    rel.x -= s.x + t.y * c.rbz - t.z * c.rby; rel.y -= s.y + t.z * c.rbx - t.x * c.rbz; rel.z -= s.z + t.x * c.rby - t.y * c.rbx;
  }
}

function apply(a: Body, b: Body | null, c: Contact, x: number, y: number, z: number): void {
  if (a.invMass) push(a, x, y, z, c.rax, c.ray, c.raz);
  if (b && b.invMass) push(b, -x, -y, -z, c.rbx, c.rby, c.rbz);
}
function push(b: Body, x: number, y: number, z: number, rx: number, ry: number, rz: number): void {
  const m = b.invMass;
  b.v.x += x * m; b.v.y += y * m; b.v.z += z * m;
  b.spin(ry * z - rz * y, rz * x - rx * z, rx * y - ry * x);
}
