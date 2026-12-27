import { makeRng, noise2, type Vec3 } from '../sim/math';
import type { Palm, Rock } from '../sim/scenery';
import type { GL } from './gl';

/** Material ids. Keep in step with object.frag.glsl. */
export const MAT = {
  paint: 0, crate: 1, ball: 2, steel: 3, plank: 4, bark: 5, leaf: 6, rock: 7, lamp: 8, glass: 9, deck: 10,
} as const;

type V3 = [number, number, number];
const STRIDE = 11; // position 3, normal 3, colour 3, material, sway

/** Collects triangles, then uploads them as one vertex buffer. */
export class MeshBuilder {
  private v: number[] = [];
  color: V3 = [1, 1, 1];
  mat: number = MAT.paint;
  sway = 0;
  /** Optional transform applied to positions (and by rotation to normals). */
  xf: ((p: V3) => V3) | null = null;

  get vertexCount(): number { return this.v.length / STRIDE; }

  private push(p: V3, n: V3, sway = this.sway): void {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], this.color[0], this.color[1], this.color[2], this.mat, sway);
  }

  tri(a: V3, b: V3, c: V3, n?: V3, sa?: number, sb?: number, sc?: number): void {
    if (this.xf) { a = this.xf(a); b = this.xf(b); c = this.xf(c); n = undefined; }
    const m = n ?? faceNormal(a, b, c);
    this.push(a, m, sa); this.push(b, m, sb); this.push(c, m, sc);
  }

  /** Smooth-shaded triangle with a normal per corner. */
  triN(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3): void { this.push(a, na); this.push(b, nb); this.push(c, nc); }

  quad(a: V3, b: V3, c: V3, d: V3): void { this.tri(a, b, c); this.tri(a, c, d); }

  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void {
    const p = (sx: number, sy: number, sz: number): V3 => [cx + sx * hx, cy + sy * hy, cz + sz * hz];
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1));
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1));
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1));
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1));
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1));
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1));
  }

  /** Tapered tube from a to b. */
  tube(a: V3, b: V3, ra: number, rb: number, sides: number, swayA = 0, swayB = 0): void {
    const d = norm(sub(b, a));
    const u = norm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d));
    const w = cross(d, u);
    const ring = (c: V3, r: number, t: number): [V3, V3] => {
      const ca = Math.cos(t), sa = Math.sin(t);
      const n: V3 = [u[0] * ca + w[0] * sa, u[1] * ca + w[1] * sa, u[2] * ca + w[2] * sa];
      return [[c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n];
    };
    for (let i = 0; i < sides; i++) {
      const t0 = (i / sides) * Math.PI * 2, t1 = ((i + 1) / sides) * Math.PI * 2;
      const [a0, n0] = ring(a, ra, t0), [a1, n1] = ring(a, ra, t1);
      const [b0] = ring(b, rb, t0), [b1] = ring(b, rb, t1);
      this.push(a0, n0, swayA); this.push(a1, n1, swayA); this.push(b1, n1, swayB);
      this.push(a0, n0, swayA); this.push(b1, n1, swayB); this.push(b0, n0, swayB);
    }
  }

  /** Subdivided icosahedron. `shape` can push points in or out. */
  sphere(c: V3, r: number, detail: number, shape?: (n: V3) => number): void {
    const t = (1 + Math.sqrt(5)) / 2;
    const p = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(norm);
    let f: [V3, V3, V3][] = ([[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4],
      [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5],
      [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] as const).map(([a, b, d]) => [p[a]!, p[b]!, p[d]!]);
    for (let k = 0; k < detail; k++) {
      f = f.flatMap(([a, b, d]) => {
        const ab = norm(mid(a, b)), bd = norm(mid(b, d)), da = norm(mid(d, a));
        return [[a, ab, da], [ab, b, bd], [da, bd, d], [ab, bd, da]] as [V3, V3, V3][];
      });
    }
    const at = (n: V3): V3 => {
      const k = r * (shape ? shape(n) : 1);
      return [c[0] + n[0] * k, c[1] + n[1] * k, c[2] + n[2] * k];
    };
    for (const [a, b, d] of f) {
      if (shape) this.tri(at(a), at(b), at(d));
      else this.triN(at(a), at(b), at(d), a, b, d);
    }
  }

  build(gl: GL): Mesh { return new Mesh(gl, new Float32Array(this.v)); }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = 1 / Math.hypot(a[0], a[1], a[2]); return [a[0] * l, a[1] * l, a[2] * l]; };
const faceNormal = (a: V3, b: V3, c: V3): V3 => norm(cross(sub(b, a), sub(c, a)));

/** Instance layout: position + wetness, quaternion, scale + seed. */
export const INSTANCE_FLOATS = 12;

export class Mesh {
  readonly vao: WebGLVertexArrayObject;
  private readonly count: number;
  private readonly instances: WebGLBuffer;
  private capacity = 1;

  constructor(private readonly gl: GL, data: Float32Array) {
    this.count = data.length / STRIDE;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const sizes = [3, 3, 3, 2];
    let o = 0;
    sizes.forEach((s, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, s, gl.FLOAT, false, STRIDE * 4, o);
      o += s * 4;
    });
    this.instances = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0]), gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(4 + i);
      gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(4 + i, 1);
    }
    gl.bindVertexArray(null);
  }

  setInstances(data: Float32Array, count: number): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    if (count > this.capacity) {
      this.capacity = Math.max(count, 64);
      gl.bufferData(gl.ARRAY_BUFFER, this.capacity * INSTANCE_FLOATS * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * INSTANCE_FLOATS);
  }

  draw(instances = 1): void {
    if (instances < 1) return;
    this.gl.bindVertexArray(this.vao);
    this.gl.drawArraysInstanced(this.gl.TRIANGLES, 0, this.count, instances);
  }
}

export function buildPalms(b: MeshBuilder, palms: Palm[]): void {
  for (const p of palms) {
    const rnd = makeRng(Math.floor(p.seed * 97));
    const dx = Math.cos(p.yaw), dz = Math.sin(p.yaw);
    const segs = 7;
    // The trunk curves: it leans out early, then straightens towards the light.
    const at = (t: number): V3 => {
      const out = p.height * p.lean * (1.7 * t - 0.7 * t * t);
      return [p.x + dx * out, p.y - 0.3 + (p.height + 0.3) * t, p.z + dz * out];
    };
    b.mat = MAT.bark;
    b.color = [0.33, 0.25, 0.17];
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      b.tube(at(t0), at(t1), 0.21 - 0.09 * t0, 0.19 - 0.09 * t1, 7, t0 * t0 * 0.35, t1 * t1 * 0.35);
    }
    const top = at(1);
    b.color = [0.2, 0.13, 0.06];
    b.mat = MAT.bark;
    b.sway = 0.35;
    for (let i = 0; i < 4; i++) {
      const a = rnd() * 6.28;
      b.sphere([top[0] + Math.cos(a) * 0.2, top[1] - 0.22, top[2] + Math.sin(a) * 0.2], 0.13, 1);
    }
    b.mat = MAT.leaf;
    const fronds = 13 + Math.floor(rnd() * 4);
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * Math.PI * 2 + rnd() * 0.4;
      const layer = i % 3;
      const len = 2.5 + rnd() * 0.9;
      const lift = [0.95, 0.45, 0.02][layer]! + rnd() * 0.25;
      const shade = 0.75 + rnd() * 0.45;
      b.color = [0.085 * shade, 0.19 * shade, 0.045 * shade];
      frond(b, top, a, len, lift);
    }
    b.sway = 0;
  }
}

/** A drooping spine with a row of leaflets on each side. */
function frond(b: MeshBuilder, base: V3, angle: number, len: number, lift: number): void {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const n = 11;
  const spine = (t: number): V3 => {
    const out = len * t * (1 - 0.16 * t);
    const y = lift * len * 0.55 * t - len * 0.62 * t * t;
    return [base[0] + ca * out, base[1] + y, base[2] + sa * out];
  };
  const sway = (t: number): number => 0.35 + 0.75 * t;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, tm = (i + 0.35) / n;
    const p0 = spine(t0), p1 = spine(t1);
    const w = 0.62 * Math.sin(Math.PI * Math.min(1, 0.16 + t0 * 0.86));
    for (const s of [-1, 1]) {
      const tip = spine(Math.min(1, tm + 0.17));
      const e: V3 = [tip[0] - sa * s * w, tip[1] - 0.42 * w, tip[2] + ca * s * w];
      const q: V3 = [p0[0] + (p1[0] - p0[0]) * 0.9, p0[1] + (p1[1] - p0[1]) * 0.9, p0[2] + (p1[2] - p0[2]) * 0.9];
      if (s > 0) b.tri(p0, e, q, undefined, sway(t0), sway(t1) + 0.15, sway(t1));
      else b.tri(p0, q, e, undefined, sway(t0), sway(t1), sway(t1) + 0.15);
    }
  }
}

export function buildRocks(b: MeshBuilder, rocks: Rock[]): void {
  b.mat = MAT.rock;
  for (const r of rocks) {
    const g = 0.75 + (r.seed % 1) * 0.4;
    b.color = [0.21 * g, 0.195 * g, 0.175 * g];
    const s = r.seed;
    b.sphere([r.x, r.y, r.z], r.r, r.r > 1.2 ? 3 : 2, (n) =>
      1 + 0.16 * noise2(n[0] * 1.6 + s, n[2] * 1.6 + n[1] * 1.3 - s) + 0.07 * noise2(n[0] * 4 - s, n[1] * 4 + n[2] * 3.1));
  }
}

/** Unit cube and unit sphere for thrown objects. Instances scale them to size. */
export function buildUnit(b: MeshBuilder, mat: number, sphere: boolean): void {
  b.mat = mat;
  if (sphere) b.sphere([0, 0, 0], 1, 3);
  else b.box(0, 0, 0, 1, 1, 1);
}

/** Collects instance data: position + wetness, quaternion, scale + seed. */
export class Batch {
  data = new Float32Array(16 * INSTANCE_FLOATS);
  count = 0;
  constructor(readonly mesh: Mesh) {}
  begin(): void { this.count = 0; }
  add(p: Vec3, q: { x: number; y: number; z: number; w: number }, s: Vec3, wet: number, seed: number): void {
    const o = this.count++ * INSTANCE_FLOATS;
    if (o + INSTANCE_FLOATS > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    this.data.set([p.x, p.y, p.z, wet, q.x, q.y, q.z, q.w, s.x, s.y, s.z, seed], o);
  }
  upload(): void { if (this.count) this.mesh.setInstances(this.data, this.count); }
  draw(): void { this.mesh.draw(this.count); }
}
