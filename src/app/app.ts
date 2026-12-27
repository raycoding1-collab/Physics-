import { GpuTimer } from '../render/gpuTimer';
import { QUALITY, type QualityName } from '../render/quality';
import { Renderer } from '../render/renderer';
import { daylight } from '../sim/daylight';
import { clamp } from '../sim/math';
import { Simulation } from '../sim/simulation';
import { AutoQuality } from './autoQuality';
import { Camera } from './camera';
import { attachInput } from './input';
import { Panel, type PanelState } from './panel';
import { Stats } from './stats';

/** Length of a day when the cycle runs. */
const DAY_SECONDS = 240;

export class App {
  readonly camera = new Camera();
  readonly state: PanelState = { storm: 0, hour: 17.7, cycle: false, object: 'crate', camera: 'orbit', quality: 'auto' };
  readonly sim: Simulation;
  readonly renderer: Renderer;
  readonly panel: Panel;
  private stats: Stats;
  private readonly auto: AutoQuality;
  private readonly timer: GpuTimer;
  private quality: QualityName;
  private scale = 1;
  private last = 0;
  private frameTime = 0;
  private readonly calmMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private canvas: HTMLCanvasElement, ui: HTMLElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This page needs WebGL2, which this browser does not offer.');
    const params = new URLSearchParams(location.search);
    const num = (k: string, d: number) => (params.has(k) && isFinite(+params.get(k)!) ? +params.get(k)! : d);
    this.state.storm = clamp(num('storm', 0), 0, 1);
    this.state.hour = clamp(num('hour', this.state.hour), 0, 24);
    const q = params.get('quality');
    if (q && q in QUALITY) this.state.quality = q as QualityName;
    // Phones and tablets start lower and aim for 30 fps.
    const phone = window.matchMedia('(pointer: coarse)').matches;
    this.auto = new AutoQuality(phone ? 30 : 60, phone ? 2 : 5);
    this.quality = this.wanted().quality;
    this.scale = this.wanted().scale;

    this.sim = new Simulation(this.state.storm);
    this.renderer = new Renderer(gl, this.sim.terrain, this.sim.scenery, QUALITY[this.quality]);
    this.timer = new GpuTimer(gl);
    this.stats = new Stats(ui);
    this.panel = new Panel(ui, this.state, () => {
      this.camera.setMode(this.state.camera);
      this.applyQuality();
    });
    attachInput(canvas, this.camera, (x, y) => this.throwFrom(x, y));
  }

  private wanted(): { quality: QualityName; scale: number } {
    return this.state.quality === 'auto' ? this.auto.rung : { quality: this.state.quality, scale: 1 };
  }

  private applyQuality(): void {
    const w = this.wanted();
    this.scale = w.scale;
    if (w.quality === this.quality) return;
    this.quality = w.quality;
    this.renderer.setQuality(QUALITY[w.quality]);
  }

  start(): void {
    const loop = (now: number) => {
      if (this.renderer.gl.isContextLost()) return;
      requestAnimationFrame(loop);
      const dtMs = this.last ? now - this.last : 16;
      this.last = now;
      this.update(Math.min(dtMs / 1000, 0.1));
      this.timer.begin();
      this.draw();
      const gpuMs = this.timer.end();
      if (this.state.quality === 'auto' && this.auto.frame(dtMs, gpuMs)) this.applyQuality();
      this.stats.frame(now, dtMs, `${this.renderer.width}×${this.renderer.height} · ${this.quality}`);
    };
    requestAnimationFrame(loop);
  }

  /** Throws the chosen object at whatever is under a point of the window. */
  throwFrom(px: number, py: number): void {
    const c = this.canvas, v = this.camera.view(c.clientWidth / c.clientHeight);
    const t = Math.tan(v.fovY / 2), sx = ((px / c.clientWidth) * 2 - 1) * t * v.aspect, sy = (1 - (py / c.clientHeight) * 2) * t;
    const dir = {
      x: v.forward.x + v.right.x * sx + v.up.x * sy,
      y: v.forward.y + v.right.y * sx + v.up.y * sy,
      z: v.forward.z + v.right.z * sx + v.up.z * sy,
    };
    const reach = 70, l = Math.hypot(dir.x, dir.y, dir.z);
    const at = (d: number) => ({ x: v.pos.x + (dir.x / l) * d, y: v.pos.y + (dir.y / l) * d, z: v.pos.z + (dir.z / l) * d });
    // Aimed at the sky or far away: a long throw in that direction.
    const target = this.sim.pick(v.pos, dir, reach) ?? { ...at(38), y: 0 };
    const from = at(1.6);
    from.x += v.right.x * 0.35 - v.up.x * 0.3; from.y -= v.up.y * 0.3; from.z += v.right.z * 0.35 - v.up.z * 0.3;
    this.sim.throwAt(this.state.object, from, target);
  }

  update(dt: number): void {
    this.frameTime += dt;
    if (this.state.cycle) {
      this.state.hour = (this.state.hour + (dt * 24) / DAY_SECONDS) % 24;
      this.panel.sync();
    }
    this.sim.weather.target = this.state.storm;
    this.sim.advance(dt);
    this.camera.track(this.sim.boat.p, dt);
    this.camera.update(dt, (x, z) => Math.max(this.sim.terrain.heightAt(x, z), this.sim.drawWaves.heightAt(x, z)) + 0.7);
  }

  /** Lets slowly refreshed parts of the picture catch up. Used for screenshots. */
  settle(): void { this.renderer.sky.pending = 48; }

  draw(): void {
    const c = this.canvas;
    const cssW = c.clientWidth || 1, cssH = c.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min(1, Math.sqrt(QUALITY[this.quality].maxPixels / (cssW * cssH * dpr * dpr))) * this.scale;
    const w = Math.max(2, Math.round(cssW * dpr * scale)), h = Math.max(2, Math.round(cssH * dpr * scale));
    if (w !== this.renderer.width || h !== this.renderer.height) {
      c.width = w; c.height = h;
      this.renderer.resize(w, h);
    }
    const weather = this.sim.drawWeather;
    this.renderer.render({
      view: this.camera.view(this.renderer.width / this.renderer.height), dt: this.frameTime, sim: this.sim, flashScale: this.calmMotion.matches ? 0.3 : 1,
      light: daylight(this.state.hour, weather.sunDim, weather.cloudDark),
    });
    this.frameTime = 0;
  }
}
