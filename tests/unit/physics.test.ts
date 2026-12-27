import { describe, expect, test } from 'vitest';
import { Body } from '../../src/sim/physics/body';
import { World } from '../../src/sim/physics/world';
import type { Ground } from '../../src/sim/terrain';

const DT = 1 / 120;
const slope = (g: number): Ground => ({
  heightAt: (x) => x * g,
  normalAt: (_x, _z, o) => { const l = Math.hypot(1, g); o.x = -g / l; o.y = 1 / l; o.z = 0; },
});
const box = (x: number, y: number, z: number, h = 0.5, extra = {}) =>
  new Body({ shape: { half: { x: h, y: h, z: h }, sphere: false }, position: { x, y, z }, density: 500, ...extra });
const ball = (x: number, y: number, z: number, r = 0.5, extra = {}) =>
  new Body({ shape: { half: { x: r, y: r, z: r }, sphere: true }, position: { x, y, z }, density: 500, ...extra });
const run = (w: World, seconds: number, each?: () => void) => { for (let i = 0; i < seconds / DT; i++) { w.step(DT); each?.(); } };
const speed = (b: Body) => Math.hypot(b.v.x, b.v.y, b.v.z) + Math.hypot(b.w.x, b.w.y, b.w.z);

describe('stacking', () => {
  test('a stack of 5 boxes stays standing for 10 seconds', () => {
    const w = new World(slope(0));
    // Small gaps and offsets, as if stacked by hand.
    const stack = [0, 1, 2, 3, 4].map((i) => w.add(box(0.02 * (i % 2), 0.5 + i * 1.01, -0.015 * (i % 3))));
    const start = stack.map((b) => ({ ...b.p }));
    run(w, 10);
    stack.forEach((b, i) => {
      expect(Math.hypot(b.p.x - start[i]!.x, b.p.z - start[i]!.z)).toBeLessThan(0.02);
      expect(b.p.y).toBeCloseTo(0.5 + i, 1);
      expect(b.r[4]!).toBeGreaterThan(0.999); // still upright
      expect(speed(b)).toBeLessThan(0.01);
    });
  });

  test('a stack also holds on a beach-like slope', () => {
    const w = new World(slope(0.095)), a = Math.atan(0.095);
    const stack = [0, 1, 2, 3, 4].map((i) => {
      const h = 0.5 + i, b = w.add(box(-Math.sin(a) * h, Math.cos(a) * h, 0));
      b.setRotation(0, 0, Math.sin(a / 2), Math.cos(a / 2));
      return b;
    });
    const x = stack[4]!.p.x;
    run(w, 10);
    expect(Math.abs(stack[4]!.p.x - x)).toBeLessThan(0.05);
    expect(stack[4]!.p.y).toBeGreaterThan(4.3);
  });

  test('a stack hit by a heavy ball falls over', () => {
    const w = new World(slope(0));
    const stack = [0, 1, 2, 3, 4].map((i) => w.add(box(0, 0.5 + i, 0)));
    w.add(ball(-6, 3, 0, 0.5, { density: 3000 })).v.x = 15;
    run(w, 4);
    expect(stack[4]!.p.y).toBeLessThan(3);
  });
});

describe('contacts', () => {
  test('friction decides whether a box slides down a slope', () => {
    const place = (friction: number) => {
      const w = new World(slope(0.4)), a = Math.atan(0.4), b = w.add(box(-Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0, 0.5, { friction }));
      b.setRotation(0, 0, Math.sin(a / 2), Math.cos(a / 2));
      run(w, 2);
      return b.p.x;
    };
    expect(place(0.7)).toBeGreaterThan(-0.25);
    // Free sliding distance: g (sin a - mu cos a) t^2 / 2 along the slope.
    const a = Math.atan(0.4), s = 0.5 * 9.81 * (Math.sin(a) - 0.1 * Math.cos(a)) * 4;
    expect(-place(0.1) / (s * Math.cos(a) + Math.sin(a) * 0.5)).toBeCloseTo(1, 1);
  });

  test('a ball bounces to the height its bounciness allows', () => {
    const w = new World(slope(0)), b = w.add(ball(0, 3.5, 0, 0.5, { bounce: 0.6 }));
    let hit = false, top = 0;
    run(w, 1.6, () => { if (b.p.y < 0.52) hit = true; if (hit) top = Math.max(top, b.p.y - 0.5); });
    expect(top).toBeGreaterThan(3 * 0.36 * 0.85);
    expect(top).toBeLessThan(3 * 0.36 * 1.1);
  });

  test('momentum is kept when bodies collide in free space', () => {
    const w = new World(); w.gravity = 0;
    const a = w.add(box(-2, 0.3, 0.1)), b = w.add(box(2, 0, 0)), c = w.add(ball(0, 1.6, 0));
    a.v.x = 6; b.v.x = -3; c.v.y = -2; a.w.y = 2;
    const total = () => [a, b, c].reduce((s, o) => [s[0]! + o.mass * o.v.x, s[1]! + o.mass * o.v.y, s[2]! + o.mass * o.v.z], [0, 0, 0]);
    const before = total();
    run(w, 3);
    total().forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 6));
    expect(a.v.x).toBeLessThan(5);
  });

  test('a pile dropped in a heap comes to rest without sinking into the ground', () => {
    const w = new World(slope(0));
    for (let i = 0; i < 24; i++) {
      const b = w.add(i % 3 ? box((i % 4) * 0.7, 1 + i * 0.6, ((i * 7) % 3) * 0.6, 0.4) : ball((i % 4) * 0.6, 1 + i * 0.6, 0.4, 0.4));
      b.setRotation(Math.sin(i), Math.cos(i * 2), 0.3, 1);
    }
    run(w, 12);
    for (const b of w.bodies) {
      expect(b.p.y).toBeGreaterThan(0.36);
      expect(Math.hypot(b.v.x, b.v.y, b.v.z)).toBeLessThan(b.shape.sphere ? 1.5 : 0.1);
    }
  });
});
