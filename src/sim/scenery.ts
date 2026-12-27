import { makeRng } from './math';
import type { Heightfield } from './terrain';

/** Fixed scenery that both the renderer and the collision world need to know about. */
export interface Rock { x: number; y: number; z: number; r: number; seed: number }
export interface Palm { x: number; y: number; z: number; height: number; lean: number; yaw: number; seed: number }
export interface Scenery { rocks: Rock[]; palms: Palm[] }

/** Where the boat is moored, and where the opening camera looks. */
export const MOORING = { x: 28, z: 78 };

export function makeScenery(terrain: Heightfield): Scenery {
  const rnd = makeRng(20);
  const n = { x: 0, y: 1, z: 0 };
  const palms: Palm[] = [];
  const rocks: Rock[] = [];

  for (let tries = 0; tries < 4000 && palms.length < 19; tries++) {
    const x = (rnd() - 0.5) * 110, z = (rnd() - 0.5) * 100;
    terrain.normalAt(x, z, n);
    const h = terrain.heightAt(x, z);
    if (h < 1.0 || h > 8 || n.y < 0.86) continue;
    if (palms.some((p) => Math.hypot(p.x - x, p.z - z) < 4.2)) continue;
    // Palms lean towards the open sea.
    palms.push({
      x, y: h, z,
      height: 5.5 + rnd() * 3.5,
      lean: 0.10 + rnd() * 0.22,
      yaw: Math.atan2(z, x) + (rnd() - 0.5) * 1.2,
      seed: rnd() * 1000,
    });
  }

  for (let tries = 0; tries < 4000 && rocks.length < 24; tries++) {
    const x = (rnd() - 0.5) * 130, z = (rnd() - 0.5) * 120;
    const h = terrain.heightAt(x, z);
    if (h < -2.2 || h > 2.6) continue;
    const r = 0.5 + 1.9 * rnd() * rnd();
    if (rocks.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r)) continue;
    if (palms.some((p) => Math.hypot(p.x - x, p.z - z) < r + 1)) continue;
    // Keep the landing beach in front of the camera mostly clear.
    if (z > 20 && Math.abs(x - 14) < 14 && rnd() < 0.8) continue;
    rocks.push({ x, y: h + r * 0.15, z, r, seed: rnd() * 1000 });
  }
  return { rocks, palms };
}
