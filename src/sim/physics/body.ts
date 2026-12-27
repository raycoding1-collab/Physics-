import type { Vec3 } from '../math';

export interface Shape {
  /** Box half sizes, or the radius three times for a sphere. */
  half: Vec3;
  sphere: boolean;
  /** Collider centre relative to the centre of mass, in the body's own frame. */
  offset?: Vec3;
}

export interface BodyOptions {
  shape: Shape;
  position: Vec3;
  /** kg per cubic metre. 0 makes the body immovable. */
  density: number;
  /** Overrides the mass that follows from density and shape. */
  mass?: number;
  friction?: number;
  bounce?: number;
}

let nextId = 1;

export class Body {
  readonly id = nextId++;
  readonly shape: Shape;
  readonly mass: number;
  readonly invMass: number;
  readonly volume: number;
  /** Diagonal inertia in the body frame. */
  readonly inertia: Vec3;
  friction: number;
  bounce: number;

  readonly p: Vec3;
  readonly v: Vec3 = { x: 0, y: 0, z: 0 };
  readonly w: Vec3 = { x: 0, y: 0, z: 0 };
  readonly q = { x: 0, y: 0, z: 0, w: 1 };
  /** Rotation matrix, row-major, and world-space inverse inertia. */
  readonly r = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  readonly invI = new Float64Array(9);
  /** Collider centre in world space. */
  readonly c: Vec3 = { x: 0, y: 0, z: 0 };
  /** Radius of a sphere around the collider. */
  readonly reach: number;

  readonly prevP: Vec3;
  readonly prevQ = { x: 0, y: 0, z: 0, w: 1 };

  constructor(o: BodyOptions) {
    const h = o.shape.half;
    this.shape = o.shape;
    this.volume = o.shape.sphere ? (4 / 3) * Math.PI * h.x ** 3 : 8 * h.x * h.y * h.z;
    this.mass = o.mass ?? o.density * this.volume;
    this.invMass = this.mass > 0 ? 1 / this.mass : 0;
    const m = this.mass;
    this.inertia = o.shape.sphere
      ? { x: 0.4 * m * h.x * h.x, y: 0.4 * m * h.x * h.x, z: 0.4 * m * h.x * h.x }
      : { x: (m / 3) * (h.y * h.y + h.z * h.z), y: (m / 3) * (h.x * h.x + h.z * h.z), z: (m / 3) * (h.x * h.x + h.y * h.y) };
    this.friction = o.friction ?? 0.6;
    this.bounce = o.bounce ?? 0.1;
    this.p = { ...o.position };
    this.prevP = { ...o.position };
    this.reach = o.shape.sphere ? h.x : Math.hypot(h.x, h.y, h.z);
    this.refresh();
  }

  setRotation(x: number, y: number, z: number, w: number): void {
    Object.assign(this.q, { x, y, z, w });
    this.refresh();
    Object.assign(this.prevQ, this.q);
  }

  /** Recomputes everything derived from the rotation. */
  refresh(): void {
    const q = this.q, l = 1 / Math.hypot(q.x, q.y, q.z, q.w);
    q.x *= l; q.y *= l; q.z *= l; q.w *= l;
    const { x, y, z, w } = q, r = this.r;
    r[0] = 1 - 2 * (y * y + z * z); r[1] = 2 * (x * y - w * z); r[2] = 2 * (x * z + w * y);
    r[3] = 2 * (x * y + w * z); r[4] = 1 - 2 * (x * x + z * z); r[5] = 2 * (y * z - w * x);
    r[6] = 2 * (x * z - w * y); r[7] = 2 * (y * z + w * x); r[8] = 1 - 2 * (x * x + y * y);
    if (this.invMass) {
      const a = 1 / this.inertia.x, b = 1 / this.inertia.y, c = 1 / this.inertia.z, I = this.invI;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        I[i * 3 + j] = r[i * 3]! * a * r[j * 3]! + r[i * 3 + 1]! * b * r[j * 3 + 1]! + r[i * 3 + 2]! * c * r[j * 3 + 2]!;
      }
    }
    const o = this.shape.offset, p = this.p;
    if (o) {
      this.c.x = p.x + r[0]! * o.x + r[1]! * o.y + r[2]! * o.z;
      this.c.y = p.y + r[3]! * o.x + r[4]! * o.y + r[5]! * o.z;
      this.c.z = p.z + r[6]! * o.x + r[7]! * o.y + r[8]! * o.z;
    } else { this.c.x = p.x; this.c.y = p.y; this.c.z = p.z; }
  }

  /** Body-frame point to world space. */
  toWorld(l: Vec3, out: Vec3): Vec3 {
    const r = this.r;
    out.x = this.p.x + r[0]! * l.x + r[1]! * l.y + r[2]! * l.z;
    out.y = this.p.y + r[3]! * l.x + r[4]! * l.y + r[5]! * l.z;
    out.z = this.p.z + r[6]! * l.x + r[7]! * l.y + r[8]! * l.z;
    return out;
  }

  /** Adds momentum at a world point. */
  impulse(jx: number, jy: number, jz: number, x: number, y: number, z: number): void {
    const m = this.invMass, v = this.v;
    v.x += jx * m; v.y += jy * m; v.z += jz * m;
    const rx = x - this.p.x, ry = y - this.p.y, rz = z - this.p.z;
    this.spin(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
  }

  /** Adds angular momentum. */
  spin(tx: number, ty: number, tz: number): void {
    const I = this.invI, w = this.w;
    w.x += I[0]! * tx + I[1]! * ty + I[2]! * tz;
    w.y += I[3]! * tx + I[4]! * ty + I[5]! * tz;
    w.z += I[6]! * tx + I[7]! * ty + I[8]! * tz;
  }

  integrate(dt: number): void {
    const { p, q, v, w } = this;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    const h = dt / 2, { x, y, z, w: s } = q;
    q.x += h * (w.x * s + w.y * z - w.z * y);
    q.y += h * (w.y * s + w.z * x - w.x * z);
    q.z += h * (w.z * s + w.x * y - w.y * x);
    q.w += h * (-w.x * x - w.y * y - w.z * z);
    this.refresh();
  }
}
