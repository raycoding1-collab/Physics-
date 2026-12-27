import { smoothstep, type Vec3 } from './math';
import { Body } from './physics/body';
import type { FloatPoint } from './buoyancy';

/**
 * The boat's shape, shared by its buoyancy and its drawing. The origin is the
 * centre of mass, +z is the bow, sizes are in metres.
 */
export const BOAT = { length: 6.6, beam: 2.3, keel: -0.42, deck: 0.62, mass: 2700 };
export const CABIN = { z0: -1.0, z1: 1.0, halfWidth: 0.72, height: 1.45 };

/** Deck height along the hull; t runs from 0 at the stern to 1 at the bow. */
export const deckAt = (t: number) => BOAT.deck + 0.42 * Math.pow(Math.max(0, t - 0.35) / 0.65, 2) + 0.06 * (1 - t);
export const keelAt = (t: number) => BOAT.keel + 0.75 * Math.pow(Math.max(0, t - 0.6) / 0.4, 2.2);
/** Half width at height `u` (0 keel, 1 deck). */
export function halfWidth(t: number, u: number): number {
  const plan = (0.82 + 0.18 * smoothstep(0, 0.35, t)) * (1 - Math.pow(Math.max(0, t - 0.4) / 0.6, 2.3));
  const fullness = 0.34 + 0.5 * smoothstep(0.45, 1, t);
  return (BOAT.beam / 2) * plan * Math.pow(Math.max(u, 0), fullness);
}

/** Hull stations sit so that the centre of mass is right above the centre of buoyancy, or the boat would nose down. */
const SHIFT = (() => {
  let v = 0, vz = 0;
  for (let i = 0; i < 200; i++) {
    const t = (i + 0.5) / 200, k = keelAt(t), d = deckAt(t);
    for (let y = k + 0.01; y < Math.min(0, d); y += 0.02) {
      const w = halfWidth(t, (y - k) / (d - k));
      v += w; vz += w * (t - 0.5) * BOAT.length;
    }
  }
  return -vz / v;
})();
/** Position along the boat for t = 0 (stern) to 1 (bow). */
export const hullZ = (t: number) => (t - 0.5) * BOAT.length + SHIFT;

export function boatFloatPoints(): FloatPoint[] {
  const pts: FloatPoint[] = [];
  const nz = 9, ny = 4, dz = BOAT.length / nz;
  for (let i = 0; i < nz; i++) {
    const t = (i + 0.5) / nz, z = hullZ(t), k = keelAt(t), h = (deckAt(t) - k) / ny;
    for (let j = 0; j < ny; j++) {
      const w = halfWidth(t, (j + 0.5) / ny);
      if (w < 0.05) continue;
      for (const s of [-0.5, 0.5]) {
        pts.push({ x: s * w, y: k + (j + 0.5) * h, z, volume: w * h * dz, hx: w / 2, hy: h / 2, hz: dz / 2 });
      }
    }
  }
  // The closed cabin floats too. High up, it is what turns the boat back over after a capsize.
  const c = CABIN, hz = (c.z1 - c.z0) / 4;
  for (const s of [-0.5, 0.5]) for (const zz of [c.z0 + hz, c.z1 - hz]) for (const yy of [0.25, 0.75]) {
    pts.push({
      x: s * c.halfWidth, y: BOAT.deck + yy * c.height, z: zz, volume: c.halfWidth * (c.height / 2) * hz * 2,
      hx: c.halfWidth / 2, hy: c.height / 4, hz,
    });
  }
  return pts;
}

export function makeBoat(position: Vec3): Body {
  const half = { x: BOAT.beam / 2 - 0.08, y: 0.5, z: BOAT.length / 2 - 0.35 };
  return new Body({ shape: { half, sphere: false, offset: { x: 0, y: 0.12, z: hullZ(0.48) } }, position, density: 1, mass: BOAT.mass, friction: 0.35, bounce: 0.05 });
}
