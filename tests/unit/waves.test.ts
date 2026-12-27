import { describe, expect, test } from 'vitest';
import { makeIsland } from '../../src/sim/terrain';
import { MAX_STEEPNESS, NUM_WAVES, significantHeight, WaveField, wavePoint } from '../../src/sim/waves';

const waves = new WaveField(makeIsland());

describe('waves', () => {
  test.each([0, 0.5, 1])('surface lookup lands exactly above the asked point at storm %s', (storm) => {
    const p = wavePoint(), q = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 1500; i++) {
      waves.set(i * 0.37, storm);
      const x = Math.sin(i * 12.9) * 200, z = Math.cos(i * 7.7) * 200;
      p.rx = NaN;
      waves.sample(x, z, p);
      waves.displace(p.rx, p.rz, q);
      expect(Math.hypot(q.x - x, q.z - z)).toBeLessThan(0.004);
      expect(Math.abs(q.y - p.height)).toBeLessThan(1e-9);
    }
  });

  test('velocity and normal match finite differences', () => {
    const p = wavePoint(), a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
    const open = new WaveField(null);
    for (let i = 0; i < 50; i++) {
      const x = i * 13.1, z = -i * 7.3, t = 5 + i, e = 1e-4;
      open.set(t, 1); open.sample(x, z, p, 1e-9);
      const { rx, rz } = p;
      open.displace(rx, rz, b); open.set(t - e, 1); open.displace(rx, rz, a);
      expect((b.y - a.y) / e).toBeCloseTo(p.vy, 2);
      expect((b.x - a.x) / e).toBeCloseTo(p.vx, 2);
      open.set(t, 1);
      const h = (dx: number, dz: number) => open.sample(x + dx, z + dz, wavePoint(), 1e-9).height;
      expect((h(e, 0) - h(-e, 0)) / (2 * e)).toBeCloseTo(-p.nx / p.ny, 2);
      expect((h(0, e) - h(0, -e)) / (2 * e)).toBeCloseTo(-p.nz / p.ny, 2);
    }
  });

  test('measured wave height matches the target sea state', () => {
    const open = new WaveField(null);
    for (const storm of [0, 0.5, 1]) {
      let sum = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) {
        if (i % 50 === 0) open.set(i, storm);
        sum += open.displace((i * 17.3) % 4000, (i * 31.7) % 4000, { x: 0, y: 0, z: 0 }).y ** 2;
      }
      expect(4 * Math.sqrt(sum / n) / significantHeight(storm)).toBeCloseTo(1, 1);
    }
  });

  test('steepness stays below the folding limit at every storm level', () => {
    for (let s = 0; s <= 1; s += 0.02) {
      waves.set(3, s);
      let steep = 0;
      for (let i = 0; i < NUM_WAVES; i++) steep += Math.hypot(waves.uniformsB[i * 4]!, waves.uniformsB[i * 4 + 1]!) * waves.uniformsB[i * 4 + 2]!;
      expect(steep).toBeLessThanOrEqual(MAX_STEEPNESS + 1e-5);
    }
  });
});
