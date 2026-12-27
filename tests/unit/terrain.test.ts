import { expect, test } from 'vitest';
import { DEEP, makeIsland } from '../../src/sim/terrain';

const island = makeIsland();

test('island rises above the sea and drops to a deep seabed', () => {
  expect(Math.max(...island.data)).toBeGreaterThan(6);
  expect(island.heightAt(1000, -1000)).toBeCloseTo(-DEEP, 0);
});

test('lookup returns the stored values at grid points and unit normals between them', () => {
  const step = island.size / (island.res - 1);
  expect(island.heightAt((140 / 256 - 0.5) * island.size, (120 / 256 - 0.5) * island.size)).toBeCloseTo(island.data[120 * 257 + 140]!, 3);
  const n = { x: 0, y: 0, z: 0 };
  island.normalAt(step * 3.3, -step * 7.1, n);
  expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 6);
});
