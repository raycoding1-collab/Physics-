import { expect, test } from 'vitest';
import { AutoQuality, RUNGS } from '../../src/app/autoQuality';

/** Runs a made-up machine. `cost` is the graphics time per level in ms. */
function run(auto: AutoQuality, cost: (level: number) => number, seconds: number, refresh = 60, timer = false): number {
  let changes = 0;
  const tick = 1000 / refresh;
  for (let t = 0; t < seconds * 1000;) {
    const gpu = cost(auto.level), ms = Math.max(1, Math.ceil(gpu / tick - 1e-6)) * tick;
    t += ms;
    if (auto.frame(ms, timer ? gpu : null)) changes++;
  }
  return changes;
}
const TOP = RUNGS.length - 1;

test('a fast machine climbs to the best level and stays', () => {
  for (const timer of [true, false]) {
    const a = new AutoQuality(60, 2);
    run(a, () => 5, 60, 60, timer);
    expect(a.level).toBe(TOP);
    expect(run(a, () => 5, 300, 60, timer)).toBe(0);
  }
});

test('a slow machine steps down until it reaches its target', () => {
  for (const timer of [true, false]) {
    const a = new AutoQuality(60, TOP), cost = (l: number) => 6 + 4 * l; // level 2 fits in 16.7 ms
    run(a, cost, 40, 60, timer);
    expect(a.level).toBeLessThanOrEqual(2);
    // Then it settles: at most a few attempts at more in ten minutes.
    expect(run(a, cost, 600, 60, timer)).toBeLessThan(16);
  }
});

test('a phone aims for 30 fps', () => {
  const a = new AutoQuality(30, 3), cost = (l: number) => 14 + 5 * l;
  run(a, cost, 60);
  expect(cost(a.level)).toBeLessThan(1000 / 30);
  expect(a.level).toBeGreaterThan(0);
});

test('a 30 or 50 Hz screen does not ruin the picture', () => {
  for (const hz of [30, 50]) {
    const a = new AutoQuality(60, TOP);
    run(a, () => 6, 60, hz);
    expect(a.level).toBe(TOP);
    expect(run(a, () => 6, 300, hz)).toBe(0);
  }
});

test('a hidden tab is ignored', () => {
  const a = new AutoQuality(60, TOP);
  for (let i = 0; i < 50; i++) expect(a.frame(5000, null)).toBe(false);
  expect(a.level).toBe(TOP);
});

test('even a hopelessly slow machine gets the cheapest level', () => {
  const a = new AutoQuality(60, 5);
  run(a, (l) => 300 + 60 * l, 40);
  expect(a.level).toBe(0);
});
