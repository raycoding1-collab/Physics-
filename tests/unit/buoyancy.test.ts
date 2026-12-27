import { describe, expect, test } from 'vitest';
import { boatFloatPoints, makeBoat } from '../../src/sim/boat';
import { Floater, WATER_DENSITY } from '../../src/sim/buoyancy';
import { Body } from '../../src/sim/physics/body';
import { World } from '../../src/sim/physics/world';
import { WaveField, wavePoint } from '../../src/sim/waves';

const DT = 1 / 120;

/** Open water. `flat` removes the waves altogether. */
function pool(flat: boolean, storm = 0, wind = 0) {
  const waves = new WaveField(null), world = new World(), floats = new Map<Body, Floater>();
  if (flat) waves.sample = (_x, _z, o) => Object.assign(o, wavePoint());
  let t = 0;
  world.forces = (b, dt) => floats.get(b)!.apply(waves, wind, dt);
  return {
    waves,
    add(b: Body, f = Floater.forBody(b)) { world.add(b); floats.set(b, f); return f; },
    run(seconds: number, each?: (t: number) => void) {
      for (let i = 0; i < seconds / DT; i++) { t += DT; if (!flat) waves.set(t, storm); world.step(DT); each?.(t); }
    },
  };
}
const crate = (density: number, y = 1.5) => new Body({ shape: { half: { x: 0.5, y: 0.5, z: 0.5 }, sphere: false }, position: { x: 0, y, z: 0 }, density });

describe('floating', () => {
  test.each([0.25, 0.5, 0.8])('a crate at %s of water density floats with that share of its volume under water', (ratio) => {
    const p = pool(true), b = crate(WATER_DENSITY * ratio);
    b.setRotation(0.1, 0.05, 0.2, 1);
    const f = p.add(b);
    p.run(25);
    let sum = 0, n = 0;
    p.run(5, () => { sum += f.submerged; n++; });
    expect(sum / n).toBeGreaterThan(ratio - 0.05);
    expect(sum / n).toBeLessThan(ratio + 0.05);
    expect(Math.hypot(b.v.x, b.v.y, b.v.z)).toBeLessThan(0.02); // and has come to rest
  });

  test('a half-density crate also rides real waves about half submerged', () => {
    const p = pool(false, 0.4), f = p.add(crate(WATER_DENSITY / 2));
    p.run(10);
    let sum = 0, n = 0;
    p.run(40, () => { sum += f.submerged; n++; });
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.07);
  });

  test('dense objects sink and light balls float high', () => {
    const p = pool(true), steel = crate(4000);
    p.add(steel);
    const ball = new Body({ shape: { half: { x: 0.45, y: 0.45, z: 0.45 }, sphere: true }, position: { x: 5, y: 2, z: 0 }, density: 55 });
    const f = p.add(ball);
    p.run(12);
    expect(steel.p.y).toBeLessThan(-10);
    expect(f.submerged).toBeLessThan(0.12);
    expect(ball.p.y).toBeGreaterThan(0.2);
  });

  test('objects follow the surface and drift with wind and waves', () => {
    const p = pool(false, 0.6, 14), b = crate(WATER_DENSITY / 2, 0);
    p.add(b);
    p.run(5);
    let worst = 0;
    p.run(40, () => { worst = Math.max(worst, Math.abs(b.p.y - p.waves.heightAt(b.p.x, b.p.z))); });
    expect(worst).toBeLessThan(0.8);
    expect(Math.hypot(b.p.x, b.p.z)).toBeGreaterThan(8);
  });
});

describe('boat', () => {
  const launch = (p: ReturnType<typeof pool>) => {
    const b = makeBoat({ x: 0, y: 0, z: 0 });
    const f = new Floater(b, { points: boatFloatPoints(), drag: { x: 1.1, y: 1.2, z: 0.16 }, area: { x: 3.4, y: 12, z: 1.4 }, calm: 0.7 });
    p.add(b, f);
    return { b, f };
  };

  test('floats level with its deck well clear of the water', () => {
    const p = pool(true), { b, f } = launch(p);
    p.run(15);
    expect(b.r[4]!).toBeGreaterThan(0.995);
    expect(f.submerged).toBeLessThan(0.5);
    expect(b.p.y + 0.6).toBeGreaterThan(0.35);
  });

  test('rights itself after being turned upside down', () => {
    const p = pool(false, 0.3), { b } = launch(p);
    b.setRotation(0, 0, Math.sin(1.5), Math.cos(1.5));
    p.run(25);
    expect(b.r[4]!).toBeGreaterThan(0.8);
  });
});
