import { QUALITY, type QualityName } from '../render/quality';
import { Renderer } from '../render/renderer';
import { daylight } from '../sim/daylight';
import { clamp } from '../sim/math';
import { Simulation } from '../sim/simulation';
import { Camera } from './camera';
import { attachInput } from './input';
import { Panel, type PanelState } from './panel';
import { Stats } from './stats';

/** Length of a day when the cycle runs. */
const DAY_SECONDS = 240;

export class App {
  readonly camera = new Camera();
  readonly state: PanelState = { storm: 0, hour: 17.7, cycle: false, camera: 'orbit' };
  readonly sim: Simulation;
  readonly renderer: Renderer;
  readonly panel: Panel;
  private stats: Stats;
  private quality: QualityName = 'high';
  private last = 0;

  constructor(private canvas: HTMLCanvasElement, ui: HTMLElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This page needs WebGL2, which this browser does not offer.');
    const params = new URLSearchParams(location.search);
    const num = (k: string, d: number) => (params.has(k) && isFinite(+params.get(k)!) ? +params.get(k)! : d);
    this.state.storm = clamp(num('storm', 0), 0, 1);
    this.state.hour = clamp(num('hour', this.state.hour), 0, 24);
    const q = params.get('quality');
    if (q && q in QUALITY) this.quality = q as QualityName;

    this.sim = new Simulation(this.state.storm);
    this.renderer = new Renderer(gl, this.sim.terrain, this.sim.scenery, QUALITY[this.quality]);
    this.stats = new Stats(ui);
    this.panel = new Panel(ui, this.state, () => this.camera.setMode(this.state.camera));
    attachInput(canvas, this.camera, () => {});
  }

  start(): void {
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const dtMs = this.last ? now - this.last : 16;
      this.last = now;
      this.update(Math.min(dtMs / 1000, 0.1));
      this.draw();
      this.stats.frame(now, dtMs, `${this.renderer.width}×${this.renderer.height}`);
    };
    requestAnimationFrame(loop);
  }

  update(dt: number): void {
    if (this.state.cycle) {
      this.state.hour = (this.state.hour + (dt * 24) / DAY_SECONDS) % 24;
      this.panel.sync();
    }
    this.sim.weather.target = this.state.storm;
    this.sim.advance(dt);
    this.camera.update(dt, (x, z) => Math.max(this.sim.terrain.heightAt(x, z), this.sim.drawWaves.heightAt(x, z)) + 0.7);
  }

  /** Lets slowly refreshed parts of the picture catch up. Used for screenshots. */
  settle(): void { this.renderer.sky.pending = 48; }

  draw(): void {
    const c = this.canvas;
    const cssW = c.clientWidth || 1, cssH = c.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min(1, Math.sqrt(QUALITY[this.quality].maxPixels / (cssW * cssH * dpr * dpr)));
    const w = Math.max(2, Math.round(cssW * dpr * scale)), h = Math.max(2, Math.round(cssH * dpr * scale));
    if (w !== this.renderer.width || h !== this.renderer.height) {
      c.width = w; c.height = h;
      this.renderer.resize(w, h);
    }
    const weather = this.sim.drawWeather;
    this.renderer.render({
      view: this.camera.view(this.renderer.width / this.renderer.height), time: this.sim.drawTime, waves: this.sim.drawWaves, weather,
      light: daylight(this.state.hour, weather.sunDim, weather.cloudDark),
    });
  }
}
