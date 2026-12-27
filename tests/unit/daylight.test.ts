import { expect, test } from 'vitest';
import { daylight } from '../../src/sim/daylight';

test('light and exposure change gradually over the whole day, including the sun to moon handover', () => {
  const pick = (h: number) => {
    const d = daylight(h, 1, 0);
    return [d.lightColor.x, d.lightColor.y, d.lightColor.z, d.cloudLight.x, d.cloudLight.y, d.cloudLight.z, d.exposure, d.night];
  };
  let prev = pick(0);
  for (let h = 0; h <= 24; h += 1 / 600) {
    const now = pick(h);
    now.forEach((v, i) => {
      expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(v - prev[i]!)).toBeLessThan(0.3);
    });
    prev = now;
  }
});

test('the light only changes direction while it is dark', () => {
  let prev = daylight(0, 1, 0);
  for (let h = 0; h <= 24; h += 1 / 600) {
    const now = daylight(h, 1, 0);
    const a = prev.lightDir, b = now.lightDir;
    if (a.x * b.x + a.y * b.y + a.z * b.z < 0.99) expect(now.lightColor.x + prev.lightColor.x).toBeLessThan(0.001);
    prev = now;
  }
});
