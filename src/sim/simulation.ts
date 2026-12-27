import { makeRng, normalize3, type Vec3 } from './math';
import { Prop, type ObjectKind } from './objects';
import { Body } from './physics/body';
import { World } from './physics/world';
import { makeScenery } from './scenery';
import { makeIsland } from './terrain';
import { WaveField } from './waves';
import { blendWeather, Weather, type WeatherState } from './weather';

export const STEP = 1 / 120;
const MAX_STEPS = 12;
export const MAX_PROPS = 60;

/** The whole world without any drawing. Runs in the browser and in plain Node. */
export class Simulation {
  readonly terrain = makeIsland();
  readonly scenery = makeScenery(this.terrain);
  readonly weather: Weather;
  /** Waves at the latest physics step. */
  readonly waves = new WaveField(this.terrain);
  readonly world = new World(this.terrain);
  readonly props: Prop[] = [];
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
    this.placeStack(8, 32);
    this.blend(1);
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
      b.setRotation(n.z / l, 0, -n.x / l, l / 2);
    }
  }

  private addProp(kind: ObjectKind, p: Vec3): Prop {
    const b = new Prop(kind, p, this.rnd());
    this.props.push(b);
    this.world.add(b);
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
      if (b.dying && (b.life -= STEP / 0.6) <= 0) { this.props.splice(i, 1); this.world.remove(b); }
    }
  }

  private blend(alpha: number): void {
    this.alpha = alpha;
    this.drawTime = this.time + (alpha - 1) * STEP;
    blendWeather(this.prevWeather, this.weather.state, alpha, this.drawWeather);
    this.drawWaves.set(this.drawTime, this.drawWeather.storm);
  }
}
