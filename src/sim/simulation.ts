import { boatFloatPoints, hullZ, makeBoat } from './boat';
import { Floater } from './buoyancy';
import { makeRng, normalize3, type Vec3 } from './math';
import { Prop, type ObjectKind } from './objects';
import { Body } from './physics/body';
import { World, type Rope } from './physics/world';
import { makeScenery, MOORING } from './scenery';
import { makeIsland } from './terrain';
import { WaveField, WIND_DIR } from './waves';
import { blendWeather, Weather, type WeatherState } from './weather';

export const STEP = 1 / 120;
const MAX_STEPS = 12;
export const MAX_PROPS = 60;

/** Something hit the water hard enough to throw spray. */
export interface Splash { x: number; y: number; z: number; vx: number; vy: number; vz: number; speed: number; size: number }

/** The whole world without any drawing. Runs in the browser and in plain Node. */
export class Simulation {
  readonly terrain = makeIsland();
  readonly scenery = makeScenery(this.terrain);
  readonly weather: Weather;
  /** Waves at the latest physics step. */
  readonly waves = new WaveField(this.terrain);
  readonly world = new World(this.terrain);
  readonly props: Prop[] = [];
  readonly boat: Body;
  readonly buoy: Body;
  readonly rope: Rope;
  readonly floaters = new Map<Body, Floater>();
  /** Splashes since the last call to takeSplashes(). */
  private splashes: Splash[] = [];
  private lastSplash = new Map<Body, number>();
  private readonly rnd = makeRng(99);
  time = 0;
  private rest = 0;
  private prevWeather: WeatherState;

  /** State blended to the moment being drawn. Objects and water both use it, so they line up. */
  readonly drawWaves = new WaveField(this.terrain);
  readonly drawWeather: WeatherState;
  drawTime = 0;
  alpha = 1;

  constructor(storm = 0) {
    this.weather = new Weather(storm);
    this.prevWeather = { ...this.weather.state };
    this.drawWeather = { ...this.weather.state };
    this.waves.set(0, storm);
    for (const r of this.scenery.rocks) {
      this.world.add(new Body({ shape: { half: { x: r.r, y: r.r, z: r.r }, sphere: true }, position: r, density: 0 }));
    }
    // The boat hangs downwind of a moored buoy.
    const at = (d: number, y: number): Vec3 => ({ x: MOORING.x + WIND_DIR.x * d, y, z: MOORING.z + WIND_DIR.z * d });
    const h0 = (d: number) => this.waves.heightAt(at(d, 0).x, at(d, 0).z);
    this.buoy = this.world.add(new Body({ shape: { half: { x: 0.42, y: 0.42, z: 0.42 }, sphere: true }, position: at(0, h0(0)), density: 330 }));
    this.floaters.set(this.buoy, Floater.forBody(this.buoy));
    this.boat = this.world.add(makeBoat(at(9.4, h0(9.4))));
    const yaw = Math.atan2(-WIND_DIR.x, -WIND_DIR.z) + 0.25;
    this.boat.setRotation(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
    this.floaters.set(this.boat, new Floater(this.boat, {
      points: boatFloatPoints(), drag: { x: 1.1, y: 1.2, z: 0.16 }, area: { x: 3.4, y: 12, z: 1.4 }, calm: 0.7,
    }));
    this.rope = {
      a: this.boat, la: { x: 0, y: 0.75, z: hullZ(0.96) }, b: this.buoy, lb: { x: 0, y: 0.3, z: 0 },
      length: 6, stiffness: 5000, damping: 1500,
    };
    this.world.ropes.push(this.rope);
    this.world.forces = (b, dt) => this.push(b, dt);
    this.placeStack(8, 32);
    this.blend(1);
  }

  /** Water and wind on every body, plus the buoy's anchor. */
  private push(b: Body, dt: number): void {
    const f = this.floaters.get(b);
    if (!f) return;
    const before = f.submerged;
    f.apply(this.waves, this.weather.state.wind, dt);
    if (b === this.buoy) {
      const dx = MOORING.x - b.p.x, dz = MOORING.z - b.p.z, d = Math.hypot(dx, dz), over = d - 0.8;
      if (over > 0) b.impulse(((dx / d) * over * 5000 - b.v.x * 900) * dt, 0, ((dz / d) * over * 5000 - b.v.z * 900) * dt, b.p.x, b.p.y, b.p.z);
    }
    if (b === this.boat) {
      // Bow or side slamming into a wave.
      const slam = f.surface.vy - b.v.y, tip = b.toWorld({ x: 0, y: 0.1, z: hullZ(0.9) }, { x: 0, y: 0, z: 0 });
      if (slam > 1.5 && f.rising > 0.12 && this.time - (this.lastSplash.get(b) ?? -9) > 1.2) {
        this.lastSplash.set(b, this.time);
        this.splashes.push({ x: tip.x, y: tip.y, z: tip.z, vx: b.v.x, vy: 0, vz: b.v.z, speed: 3 + slam * 2.5, size: 1.1 });
      }
      return;
    }
    if (f.impact > 1.6 && this.time - (this.lastSplash.get(b) ?? -9) > (before < 0.04 ? 0.12 : 0.5)) {
      this.lastSplash.set(b, this.time);
      this.splashes.push({ x: b.c.x, y: f.surface.height, z: b.c.z, vx: b.v.x, vy: b.v.y, vz: b.v.z, speed: f.impact, size: Math.min(b.reach, 1.6) });
      if (this.splashes.length > 40) this.splashes.shift();
    }
  }

  takeSplashes(): Splash[] {
    const s = this.splashes;
    this.splashes = [];
    return s;
  }

  /** Five crates stacked on the beach. */
  private placeStack(x: number, z: number): void {
    const n = { x: 0, y: 1, z: 0 };
    this.terrain.normalAt(x, z, n);
    const y = this.terrain.heightAt(x, z);
    // Shortest rotation from straight up to the ground's normal.
    const l = Math.sqrt(2 * (1 + n.y));
    for (let i = 0; i < 5; i++) {
      const h = 0.503 + i * 1.001;
      const b = this.addProp('crate', { x: x + n.x * h, y: y + n.y * h, z: z + n.z * h });
      // Tilt to the ground, after a small twist so it looks stacked by hand.
      const a = ((i * 7) % 5 - 2) * 0.05, qx = n.z / l, qz = -n.x / l, qw = l / 2, s = Math.sin(a), c = Math.cos(a);
      b.setRotation(qx * c - qz * s, qw * s, qz * c + qx * s, qw * c);
    }
  }

  private addProp(kind: ObjectKind, p: Vec3): Prop {
    const b = new Prop(kind, p, this.rnd());
    this.props.push(b);
    this.world.add(b);
    this.floaters.set(b, Floater.forBody(b));
    // Over the limit, the oldest one fades out.
    if (this.props.filter((o) => !o.dying).length > MAX_PROPS) this.props.find((o) => !o.dying)!.dying = true;
    return b;
  }

  /** Throws an object from `from` so that it lands on `target`. */
  throwAt(kind: ObjectKind, from: Vec3, target: Vec3): Prop {
    const dx = target.x - from.x, dy = target.y - from.y, dz = target.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    const t = Math.min(1.7, Math.max(0.35, dist / 20));
    const b = this.addProp(kind, from);
    b.v.x = dx / t; b.v.z = dz / t;
    b.v.y = dy / t + 0.5 * this.world.gravity * t;
    const r = () => this.rnd() - 0.5;
    b.setRotation(r(), r(), r(), 0.6);
    const s = kind === 'plank' ? 3 : 7;
    b.w.x = r() * s; b.w.y = r() * s; b.w.z = r() * s;
    return b;
  }

  /** First point where a ray meets the ground or the water, or null for the sky. */
  pick(o: Vec3, dir: Vec3, reach: number): Vec3 | null {
    const d = normalize3(dir);
    let prev = 0;
    const above = (t: number) => {
      const x = o.x + d.x * t, z = o.z + d.z * t;
      return o.y + d.y * t - Math.max(this.terrain.heightAt(x, z), this.waves.heightAt(x, z));
    };
    for (let t = 0.5; t < reach; t += Math.max(0.4, t * 0.03)) {
      if (above(t) > 0) { prev = t; continue; }
      let a = prev, b = t;
      for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (above(m) > 0) a = m; else b = m; }
      return { x: o.x + d.x * b, y: o.y + d.y * b, z: o.z + d.z * b };
    }
    return null;
  }

  /** Advances by real time in fixed steps and leaves the remainder for the next call. */
  advance(dt: number): void {
    this.rest += dt;
    let n = 0;
    while (this.rest >= STEP) {
      if (n++ >= MAX_STEPS) { this.rest = 0; break; } // too slow to keep up: slow down time instead
      this.step();
      this.rest -= STEP;
    }
    this.blend(this.rest / STEP);
  }

  step(): void {
    Object.assign(this.prevWeather, this.weather.state);
    this.time += STEP;
    this.weather.step(STEP);
    this.waves.set(this.time, this.weather.state.storm);
    this.world.step(STEP);
    for (let i = this.props.length - 1; i >= 0; i--) {
      const b = this.props[i]!;
      if (Math.hypot(b.p.x, b.p.z) > 900) b.dying = true;
      if (b.dying && (b.life -= STEP / 0.6) <= 0) {
        this.props.splice(i, 1);
        this.world.remove(b);
        this.floaters.delete(b);
        this.lastSplash.delete(b);
      }
      const under = this.floaters.get(b)?.submerged ?? 0;
      b.wet += ((under > 0.02 ? 1 : 0) - b.wet) * STEP * (under > 0.02 ? 6 : 0.05);
    }
  }

  private blend(alpha: number): void {
    this.alpha = alpha;
    this.drawTime = this.time + (alpha - 1) * STEP;
    blendWeather(this.prevWeather, this.weather.state, alpha, this.drawWeather);
    this.drawWaves.set(this.drawTime, this.drawWeather.storm);
  }
}
