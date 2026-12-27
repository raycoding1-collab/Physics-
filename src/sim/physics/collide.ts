import type { Ground } from '../terrain';
import type { Body } from './body';

/** Contacts are found slightly before surfaces touch, which keeps resting contacts from flickering. */
export const MARGIN = 0.02;

export interface Contact {
  /** World position. */
  x: number; y: number; z: number;
  /** Positive when overlapping. */
  depth: number;
  /** Position in body A's frame, used to recognise the contact in the next step. */
  lx: number; ly: number; lz: number;
  /** Impulses kept from step to step. */
  jn: number; jt: number; ju: number;
  /** Solver scratch. */
  rax: number; ray: number; raz: number; rbx: number; rby: number; rbz: number;
  mn: number; mt: number; mu: number; vn0: number;
}

/** Contacts between two bodies, or a body and the ground (b = null). The normal points from b to a. */
export interface Manifold {
  a: Body; b: Body | null;
  nx: number; ny: number; nz: number;
  points: Contact[];
}

function add(m: Manifold, x: number, y: number, z: number, depth: number): void {
  m.points.push({ x, y, z, depth, lx: 0, ly: 0, lz: 0, jn: 0, jt: 0, ju: 0, rax: 0, ray: 0, raz: 0, rbx: 0, rby: 0, rbz: 0, mn: 0, mt: 0, mu: 0, vn0: 0 });
}
const manifold = (a: Body, b: Body | null, nx: number, ny: number, nz: number): Manifold => ({ a, b, nx, ny, nz, points: [] });

export function collide(a: Body, b: Body): Manifold | null {
  const dx = a.c.x - b.c.x, dy = a.c.y - b.c.y, dz = a.c.z - b.c.z, r = a.reach + b.reach + MARGIN;
  if (dx * dx + dy * dy + dz * dz > r * r) return null;
  if (a.shape.sphere && b.shape.sphere) return sphereSphere(a, b);
  if (a.shape.sphere) return sphereBox(a, b, false);
  if (b.shape.sphere) return sphereBox(b, a, true);
  return boxBox(a, b);
}

function sphereSphere(a: Body, b: Body): Manifold | null {
  let x = a.c.x - b.c.x, y = a.c.y - b.c.y, z = a.c.z - b.c.z;
  const d = Math.hypot(x, y, z), ra = a.shape.half.x, rb = b.shape.half.x;
  if (d > ra + rb + MARGIN) return null;
  if (d < 1e-6) { x = 0; y = 1; z = 0; } else { x /= d; y /= d; z /= d; }
  const m = manifold(a, b, x, y, z), k = (rb + d - ra) / 2;
  add(m, b.c.x + x * k, b.c.y + y * k, b.c.z + z * k, ra + rb - d);
  return m;
}

function sphereBox(s: Body, b: Body, flip: boolean): Manifold | null {
  const R = b.r, h = b.shape.half, rad = s.shape.half.x;
  const x = s.c.x - b.c.x, y = s.c.y - b.c.y, z = s.c.z - b.c.z;
  const lx = R[0]! * x + R[3]! * y + R[6]! * z, ly = R[1]! * x + R[4]! * y + R[7]! * z, lz = R[2]! * x + R[5]! * y + R[8]! * z;
  let cx = Math.max(-h.x, Math.min(h.x, lx)), cy = Math.max(-h.y, Math.min(h.y, ly)), cz = Math.max(-h.z, Math.min(h.z, lz));
  let nx = lx - cx, ny = ly - cy, nz = lz - cz, d = Math.hypot(nx, ny, nz), depth: number;
  if (d > rad + MARGIN) return null;
  if (d > 1e-6) { nx /= d; ny /= d; nz /= d; depth = rad - d; } else {
    // Centre is inside the box: leave through the nearest face.
    const ex = h.x - Math.abs(lx), ey = h.y - Math.abs(ly), ez = h.z - Math.abs(lz);
    nx = ny = nz = 0;
    if (ex <= ey && ex <= ez) { nx = lx < 0 ? -1 : 1; cx = nx * h.x; d = ex; } else if (ey <= ez) { ny = ly < 0 ? -1 : 1; cy = ny * h.y; d = ey; } else { nz = lz < 0 ? -1 : 1; cz = nz * h.z; d = ez; }
    depth = rad + d;
  }
  const wx = R[0]! * nx + R[1]! * ny + R[2]! * nz, wy = R[3]! * nx + R[4]! * ny + R[5]! * nz, wz = R[6]! * nx + R[7]! * ny + R[8]! * nz;
  const px = b.c.x + R[0]! * cx + R[1]! * cy + R[2]! * cz, py = b.c.y + R[3]! * cx + R[4]! * cy + R[5]! * cz, pz = b.c.z + R[6]! * cx + R[7]! * cy + R[8]! * cz;
  const m = flip ? manifold(b, s, -wx, -wy, -wz) : manifold(s, b, wx, wy, wz);
  add(m, px, py, pz, depth);
  return m;
}

const H = (b: Body): [number, number, number] => [b.shape.half.x, b.shape.half.y, b.shape.half.z];
/** Column i of the rotation matrix: the box's own axis in world space. */
const axis = (b: Body, i: number): [number, number, number] => [b.r[i]!, b.r[3 + i]!, b.r[6 + i]!];
type V = [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function boxBox(a: Body, b: Body): Manifold | null {
  const A: V[] = [axis(a, 0), axis(a, 1), axis(a, 2)], B: V[] = [axis(b, 0), axis(b, 1), axis(b, 2)];
  const ha = H(a), hb = H(b);
  const d: V = [b.c.x - a.c.x, b.c.y - a.c.y, b.c.z - a.c.z];
  const C: number[][] = A.map((u) => B.map((v) => dot(u, v)));
  const abs = C.map((r) => r.map((x) => Math.abs(x) + 1e-9));

  let face = -Infinity, faceAxis = -1;
  for (let i = 0; i < 3; i++) {
    const s = Math.abs(dot(d, A[i]!)) - ha[i]! - hb[0] * abs[i]![0]! - hb[1] * abs[i]![1]! - hb[2] * abs[i]![2]!;
    if (s > MARGIN) return null;
    if (s > face) { face = s; faceAxis = i; }
  }
  for (let j = 0; j < 3; j++) {
    const s = Math.abs(dot(d, B[j]!)) - hb[j]! - ha[0] * abs[0]![j]! - ha[1] * abs[1]![j]! - ha[2] * abs[2]![j]!;
    if (s > MARGIN) return null;
    // Slightly prefer A's faces, so the choice does not flip between steps.
    if (s > face + 0.002) { face = s; faceAxis = 3 + j; }
  }
  let edge = -Infinity, ei = 0, ej = 0, en: V = [0, 0, 0];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const u = A[i]!, v = B[j]!;
    let n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (l < 0.05) continue; // nearly parallel: a face axis covers it
    n = [n[0] / l, n[1] / l, n[2] / l];
    let ra = 0, rb = 0;
    for (let k = 0; k < 3; k++) { ra += ha[k]! * Math.abs(dot(A[k]!, n)); rb += hb[k]! * Math.abs(dot(B[k]!, n)); }
    const s = Math.abs(dot(d, n)) - ra - rb;
    if (s > MARGIN) return null;
    if (s > edge) { edge = s; ei = i; ej = j; en = n; }
  }

  // Edge contact only when clearly shallower than the best face.
  if (edge > face + 0.01) {
    if (dot(d, en) < 0) en = [-en[0], -en[1], -en[2]]; // from a to b
    const pa: V = [a.c.x, a.c.y, a.c.z], pb: V = [b.c.x, b.c.y, b.c.z];
    for (let k = 0; k < 3; k++) {
      if (k !== ei) { const s = Math.sign(dot(A[k]!, en)) * ha[k]!; for (let m = 0; m < 3; m++) pa[m]! += A[k]![m]! * s; }
      if (k !== ej) { const s = -Math.sign(dot(B[k]!, en)) * hb[k]!; for (let m = 0; m < 3; m++) pb[m]! += B[k]![m]! * s; }
    }
    // Closest points of the two edge lines.
    const u = A[ei]!, v = B[ej]!, w: V = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const uv = dot(u, v), q = 1 - uv * uv, su = dot(u, w), sv = dot(v, w);
    const s = (su - uv * sv) / q, t = (uv * su - sv) / q;
    const m = manifold(a, b, -en[0], -en[1], -en[2]);
    add(m, (pa[0] + u[0] * s + pb[0] + v[0] * t) / 2, (pa[1] + u[1] * s + pb[1] + v[1] * t) / 2, (pa[2] + u[2] * s + pb[2] + v[2] * t) / 2, -edge);
    return m;
  }

  // Face contact: clip the other box's facing side against this face's outline.
  const refIsA = faceAxis < 3, ref = refIsA ? a : b, inc = refIsA ? b : a;
  const RA = refIsA ? A : B, RI = refIsA ? B : A, hr = refIsA ? ha : hb, hi = refIsA ? hb : ha, k = faceAxis % 3;
  const toInc = refIsA ? 1 : -1;
  const sgn = dot(d, RA[k]!) * toInc < 0 ? -1 : 1;
  const n: V = [RA[k]![0] * sgn, RA[k]![1] * sgn, RA[k]![2] * sgn];
  let f = 0, best = -1;
  for (let i = 0; i < 3; i++) { const v = Math.abs(dot(RI[i]!, n)); if (v > best) { best = v; f = i; } }
  const fs = dot(RI[f]!, n) > 0 ? -1 : 1, f1 = (f + 1) % 3, f2 = (f + 2) % 3;
  const c: V = [inc.c.x - ref.c.x, inc.c.y - ref.c.y, inc.c.z - ref.c.z];
  let poly: V[] = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([s, t]) => [0, 1, 2].map((m) =>
    c[m]! + RI[f]![m]! * fs * hi[f]! + RI[f1]![m]! * s * hi[f1]! + RI[f2]![m]! * t * hi[f2]!) as V);
  for (const e of [(k + 1) % 3, (k + 2) % 3]) for (const s of [1, -1]) {
    const out: V[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
      const dp = dot(p, RA[e]!) * s - hr[e]!, dq = dot(q, RA[e]!) * s - hr[e]!;
      if (dp <= 0) out.push(p);
      if (dp < 0 !== dq < 0 && dp !== dq) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
      }
    }
    poly = out;
  }
  const m = refIsA ? manifold(a, b, -n[0], -n[1], -n[2]) : manifold(a, b, n[0], n[1], n[2]);
  for (const p of poly) {
    const depth = hr[k]! - dot(p, n);
    if (depth > -MARGIN) add(m, ref.c.x + p[0] + (n[0] * depth) / 2, ref.c.y + p[1] + (n[1] * depth) / 2, ref.c.z + p[2] + (n[2] * depth) / 2, depth);
  }
  if (m.points.length > 4) reduce(m);
  return m.points.length ? m : null;
}

/** Keeps the four contacts that span the largest area, starting from the deepest. */
function reduce(m: Manifold): void {
  const pts = m.points, keep: Contact[] = [];
  const d2 = (a: Contact, b: Contact) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  const take = (score: (c: Contact) => number) => {
    let best = -Infinity, pick = 0;
    pts.forEach((c, i) => { const s = score(c); if (s > best) { best = s; pick = i; } });
    keep.push(pts.splice(pick, 1)[0]!);
  };
  take((c) => c.depth);
  take((c) => d2(c, keep[0]!));
  const side = (c: Contact) => {
    const [a, b] = keep as [Contact, Contact];
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    return (uy * vz - uz * vy) * m.nx + (uz * vx - ux * vz) * m.ny + (ux * vy - uy * vx) * m.nz;
  };
  take(side);
  take((c) => -side(c));
  m.points = keep;
}

const gn = { x: 0, y: 1, z: 0 };

/** One manifold per touching point, because the ground's slope differs between them. */
export function collideGround(a: Body, ground: Ground, out: Manifold[]): void {
  const h = a.shape.half, c = a.c;
  const test = (x: number, y: number, z: number, r: number) => {
    const g = ground.heightAt(x, z);
    if (y - r - g > MARGIN * 3) return;
    ground.normalAt(x, z, gn);
    const depth = r - (y - g) * gn.y;
    if (depth < -MARGIN) return;
    const m = manifold(a, null, gn.x, gn.y, gn.z);
    add(m, x - gn.x * r, y - gn.y * r, z - gn.z * r, depth);
    out.push(m);
  };
  if (a.shape.sphere) { test(c.x, c.y, c.z, h.x); return; }
  const R = a.r;
  // Corners, plus points along the edges of long boxes so they cannot straddle a bump.
  const nx = Math.max(1, Math.ceil(h.x / 0.7)), ny = Math.max(1, Math.ceil(h.y / 0.7)), nz = Math.max(1, Math.ceil(h.z / 0.7));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (let k = 0; k <= nz; k++) {
    const ends = +(i === 0 || i === nx) + +(j === 0 || j === ny) + +(k === 0 || k === nz);
    if (ends < 2) continue;
    const x = h.x * ((2 * i) / nx - 1), y = h.y * ((2 * j) / ny - 1), z = h.z * ((2 * k) / nz - 1);
    test(c.x + R[0]! * x + R[1]! * y + R[2]! * z, c.y + R[3]! * x + R[4]! * y + R[5]! * z, c.z + R[6]! * x + R[7]! * y + R[8]! * z, 0);
  }
}
