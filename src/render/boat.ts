import { BOAT, CABIN, deckAt, halfWidth, hullZ, keelAt } from '../sim/boat';
import { MAT, type MeshBuilder } from './mesh';

type V3 = [number, number, number];
const N = 40, M = 9;

/** Hull, deck, cabin and mast, lofted from the same outline the buoyancy uses. */
export function buildBoat(b: MeshBuilder): void {
  const at = (i: number, j: number, s: number): V3 => {
    const t = 1 - Math.pow(1 - i / N, 1.6), k = keelAt(t), d = deckAt(t), u = j / M;
    // Flare the sides out a little towards the deck.
    return [s * halfWidth(t, u) * (0.94 + 0.08 * u), k + (d - k) * u, hullZ(t)];
  };
  b.mat = MAT.paint;
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) for (const s of [1, -1]) {
    b.color = j < 4 ? [0.33, 0.055, 0.035] : j === 7 ? [0.04, 0.12, 0.2] : [0.78, 0.76, 0.7];
    const p = at(i, j, s), q = at(i + 1, j, s), r = at(i + 1, j + 1, s), o = at(i, j + 1, s);
    if (s > 0) b.quad(p, o, r, q); else b.quad(p, q, r, o);
  }
  // Transom.
  for (let j = 0; j < M; j++) {
    b.color = j < 4 ? [0.33, 0.055, 0.035] : [0.78, 0.76, 0.7];
    b.quad(at(0, j, -1), at(0, j + 1, -1), at(0, j + 1, 1), at(0, j, 1));
  }
  // Deck, slightly sunk behind a raised rim.
  const sink = 0.1;
  for (let i = 0; i < N; i++) {
    const a = at(i, M, 1), c = at(i + 1, M, 1), inset = 0.93;
    const p = (v: V3, x: number, dy: number): V3 => [v[0] * x, v[1] + dy, v[2]];
    b.mat = MAT.deck; b.color = [1, 1, 1];
    b.quad(p(a, -inset, -sink), p(c, -inset, -sink), p(c, inset, -sink), p(a, inset, -sink));
    b.mat = MAT.paint; b.color = [0.36, 0.2, 0.09];
    for (const s of [1, -1]) {
      const o0 = p(a, s * 1.03, 0.03), o1 = p(c, s * 1.03, 0.03), i0 = p(a, s * inset, 0.03), i1 = p(c, s * inset, 0.03);
      const d0 = p(a, s * inset, -sink), d1 = p(c, s * inset, -sink), u0 = p(a, s * 1.03, -0.05), u1 = p(c, s * 1.03, -0.05);
      if (s > 0) { b.quad(o0, i0, i1, o1); b.quad(i0, d0, d1, i1); b.quad(o0, o1, u1, u0); }
      else { b.quad(o0, o1, i1, i0); b.quad(i0, i1, d1, d0); b.quad(o0, u0, u1, o1); }
    }
  }
  // Cabin.
  const c = CABIN, y0 = BOAT.deck - 0.1, h = c.height, zm = (c.z0 + c.z1) / 2, hz = (c.z1 - c.z0) / 2, w = c.halfWidth;
  b.mat = MAT.paint; b.color = [0.8, 0.78, 0.72];
  b.box(0, y0 + h * 0.27, zm, w, h * 0.27, hz);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * (w - 0.05), y0 + h * 0.72, zm + z * (hz - 0.05), 0.05, h * 0.2, 0.05);
  b.box(0, y0 + h * 0.72, c.z0 + 0.05, 0.32, h * 0.2, 0.045);
  b.mat = MAT.glass; b.color = [0.03, 0.04, 0.05];
  b.box(0, y0 + h * 0.72, zm, w - 0.03, h * 0.19, hz - 0.03);
  b.mat = MAT.paint; b.color = [0.05, 0.19, 0.24];
  b.box(0, y0 + h * 0.95, zm, w + 0.12, 0.045, hz + 0.16);
  // Mast with a lamp, a small boom, rails, a hatch and a coiled rope.
  b.color = [0.42, 0.26, 0.12];
  b.tube([0, y0 + h, zm - 0.3], [0, y0 + h + 1.75, zm - 0.3], 0.045, 0.03, 8);
  b.tube([0, y0 + h + 0.35, zm - 0.3], [0, y0 + h + 0.95, c.z0 - 1.25], 0.03, 0.02, 6);
  b.color = [0.1, 0.1, 0.1];
  b.tube([0, y0 + h + 1.7, zm - 0.3], [0, deckAt(0.95), hullZ(0.95)], 0.008, 0.008, 4);
  b.tube([0, y0 + h + 1.7, zm - 0.3], [0, deckAt(0.02), hullZ(0.02)], 0.008, 0.008, 4);
  b.mat = MAT.lamp; b.color = [1, 0.8, 0.5];
  b.sphere([LAMP.x, LAMP.y, LAMP.z], 0.085, 2);
  b.mat = MAT.steel; b.color = [0.4, 0.4, 0.4];
  for (const s of [-1, 1]) {
    let last: V3 | null = null;
    for (const t of [0.68, 0.78, 0.88, 0.96]) {
      const x = s * halfWidth(t, 1) * 0.92, y = deckAt(t), z = hullZ(t);
      b.tube([x, y, z], [x, y + 0.42, z], 0.016, 0.016, 5);
      if (last) b.tube(last, [x, y + 0.42, z], 0.016, 0.016, 5);
      last = [x, y + 0.42, z];
    }
  }
  b.mat = MAT.paint; b.color = [0.5, 0.47, 0.4];
  b.box(0, deckAt(0.76) - 0.05, hullZ(0.76), 0.27, 0.07, 0.27);
  b.color = [0.78, 0.2, 0.05];
  for (let i = 0; i < 14; i++) {
    const a0 = (i / 14) * Math.PI * 2, a1 = ((i + 1) / 14) * Math.PI * 2;
    b.tube([w + 0.05, y0 + 0.4 + 0.2 * Math.cos(a0), zm + 0.2 * Math.sin(a0)], [w + 0.05, y0 + 0.4 + 0.2 * Math.cos(a1), zm + 0.2 * Math.sin(a1)], 0.05, 0.05, 6);
  }
}
const mastZ = (CABIN.z0 + CABIN.z1) / 2 - 0.3;
export const LAMP = { x: 0, y: BOAT.deck - 0.1 + CABIN.height + 1.82, z: mastZ };

export function buildBuoy(b: MeshBuilder): void {
  b.mat = MAT.paint; b.color = [0.75, 0.13, 0.03];
  b.sphere([0, 0, 0], 0.42, 3);
  b.color = [0.8, 0.78, 0.72];
  b.tube([0, -0.07, 0], [0, 0.07, 0], 0.427, 0.427, 28);
  b.mat = MAT.steel; b.color = [0.4, 0.4, 0.4];
  b.tube([0, 0.38, 0], [0, 0.6, 0], 0.03, 0.03, 8);
}
