import { describe, expect, test } from 'vitest';
import { Simulation, STEP } from '../../src/sim/simulation';
import { WaveField, wavePoint } from '../../src/sim/waves';
import { blendWeather, Weather, type WeatherState } from '../../src/sim/weather';

/** Largest believable change of each value within one 60 fps frame. */
const LIMITS: Partial<Record<keyof WeatherState, number>> = {
  storm: 0.007, wind: 0.35, cloudCover: 0.012, cloudDensity: 0.01, cloudDark: 0.015, rain: 0.018,
  fog: 0.00005, sunDim: 0.018, wet: 0.01, foam: 0.016,
  cloudX: 0.7, cloudZ: 0.7, drift: 0.05, rainX: 0.35, rainY: 0.25, rainZ: 0.35, sway: 0.05,
};

describe('storm slider', () => {
  test('nothing jumps, however fast the slider moves', () => {
    const w = new Weather(0), waves = new WaveField(null), pts = Array.from({ length: 60 }, () => wavePoint());
    let prev: WeatherState | null = null, heights: number[] = [], speeds: number[] = [];
    let t = 1000; // after a long run, when phase errors would show
    for (let frame = 0; frame < 60 * 60; frame++) {
      // Slams between ends, then wiggles.
      w.target = frame < 1800 ? (Math.floor(frame / 420) % 2 ? 0 : 1) : 0.5 + 0.5 * Math.sin(frame * 0.09);
      w.step(STEP); w.step(STEP); t += 2 * STEP;
      waves.set(t, w.state.storm);
      const h = pts.map((p, i) => waves.sample(i * 13.7, i * -9.1, p).height);
      if (prev) {
        for (const [k, limit] of Object.entries(LIMITS)) {
          const key = k as keyof WeatherState;
          expect(Math.abs(w.state[key] - prev[key]), key).toBeLessThan(limit);
        }
        const v = h.map((x, i) => (x - heights[i]!) * 60);
        v.forEach((x, i) => {
          expect(Math.abs(x)).toBeLessThan(9); // m/s
          if (speeds.length) expect(Math.abs(x - speeds[i]!)).toBeLessThan(0.8); // no kinks either
        });
        speeds = v;
      }
      heights = h;
      prev = { ...w.state };
    }
  });

  test('reaches both ends and passes smoothly through the drawing blend', () => {
    const w = new Weather(0);
    w.target = 1;
    for (let i = 0; i < 12 / STEP; i++) w.step(STEP);
    expect(w.state.storm).toBeGreaterThan(0.98);
    expect(w.state.rain).toBeGreaterThan(0.95);
    const a = { ...w.state }, b = { ...a, wind: a.wind + 2 };
    expect(blendWeather(a, b, 0.5, { ...a }).wind).toBeCloseTo(a.wind + 1, 9);
  });

  test('lightning stays below 3 flashes a second and never strikes in fair weather', () => {
    const count = (storm: number) => {
      const w = new Weather(storm), peaks: number[] = [];
      let a = 0, b = 0;
      for (let i = 0; i < 240 / STEP; i++) {
        w.step(STEP);
        const f = w.state.flash;
        if (b > a && b > f && b > 0.1) peaks.push(i * STEP);
        a = b; b = f;
      }
      return peaks;
    };
    const p = count(1);
    expect(p.length).toBeGreaterThan(20);
    p.forEach((t, i) => { if (i >= 2) expect(t - p[i - 2]!).toBeGreaterThan(1); });
    expect(count(0.4)).toEqual([]);
  });
});

test('10 simulated minutes of storm: no NaN, no runaway speeds', () => {
  const s = new Simulation(1);
  const kinds = ['crate', 'ball', 'plank', 'steel'] as const;
  let fastest = 0, spin = 0;
  for (let i = 0; i < 600 / STEP; i++) {
    // Keep throwing, some into the sea and some onto the beach.
    if (i % 1200 === 0) {
      const n = i / 1200;
      s.throwAt(kinds[n % 4]!, { x: 30, y: 8, z: 100 }, { x: 10 + (n % 7) * 4, y: 0, z: 40 + (n % 5) * 11 });
    }
    s.step();
    if (i % 3) continue;
    for (const b of s.world.bodies) {
      const v = Math.hypot(b.v.x, b.v.y, b.v.z), w = Math.hypot(b.w.x, b.w.y, b.w.z);
      // Spin is judged by how fast the surface moves: a small ball rolling at 20 m/s has to spin quickly.
      if (!(v < 45 && w * b.reach < 45 && Math.abs(b.p.y) < 60 && Math.abs(b.q.w) <= 1.000001)) throw new Error(`Body out of range at ${(i * STEP).toFixed(1)} s: speed ${v}, spin ${w}, y ${b.p.y}`);
      fastest = Math.max(fastest, v); spin = Math.max(spin, w);
    }
  }
  console.log(`fastest ${fastest.toFixed(1)} m/s, spin ${spin.toFixed(1)} rad/s, ${s.props.length} objects`);
  expect(s.time).toBeCloseTo(600, 1);
  expect(s.boat.r[4]!).toBeGreaterThan(0.3);
  expect(Math.hypot(s.boat.p.x - s.buoy.p.x, s.boat.p.z - s.buoy.p.z)).toBeLessThan(14);
});
