import type { QualityName } from '../render/quality';

export interface Rung { quality: QualityName; scale: number }

/** From cheapest to best. Resolution changes first because it is the least visible. */
export const RUNGS: readonly Rung[] = [
  { quality: 'low', scale: 0.7 }, { quality: 'low', scale: 0.85 }, { quality: 'low', scale: 1 },
  { quality: 'medium', scale: 0.85 }, { quality: 'medium', scale: 1 },
  { quality: 'high', scale: 0.85 }, { quality: 'high', scale: 1 },
];

const WINDOW = 1000;   // ms averaged before judging
const SETTLE = 1000;   // ms ignored after a change, while things rebuild
const FIRST_WAIT = 5000, MAX_WAIT = 160_000;

/**
 * Picks a quality level from measured frame times. Knows nothing about the
 * browser, so it can be tested with made-up numbers.
 */
export class AutoQuality {
  level: number;
  private budget: number;
  private skip = 2000;
  private time = 0; private frames = 0; private gpu = 0; private gpuFrames = 0;
  private last = 0;
  private slow = 0;
  private good = 0;
  private wait = FIRST_WAIT;
  private sinceRaise = Infinity;
  /** Frame time and level before the latest run of drops. */
  private before: { ms: number; level: number; drops: number } | null = null;

  /** `targetFps` is 60 on a laptop, 30 on a phone. */
  constructor(private targetFps: number, start: number) {
    this.level = start;
    this.budget = 1000 / targetFps;
  }

  get rung(): Rung { return RUNGS[this.level]!; }

  /** Feed one frame. `gpuMs` is null where the browser cannot measure it. Returns true when the level changed. */
  frame(ms: number, gpuMs: number | null): boolean {
    // One long gap is a hidden tab or a hiccup. Several in a row are a slow scene.
    const alone = this.last <= 250;
    this.last = ms;
    if (ms > 2500 || (ms > 400 && alone)) { this.clear(); return false; }
    this.sinceRaise += ms;
    if (this.skip > 0) { this.skip -= ms; return false; }
    this.time += ms; this.frames++;
    if (gpuMs !== null) { this.gpu += gpuMs; this.gpuFrames++; }
    if (this.time < WINDOW) return false;
    const avg = this.time / this.frames, gpu = this.gpuFrames ? this.gpu / this.gpuFrames : null, span = this.time;
    this.clear();
    return this.judge(avg, gpu, span);
  }

  private judge(avg: number, gpu: number | null, span: number): boolean {
    const wanted = 1000 / this.targetFps;
    // A display cap that was accepted earlier has gone away.
    if (this.budget > wanted && avg < this.budget * 0.75) this.budget = Math.max(wanted, avg);

    // Lower quality that does not help means the screen or the processor sets
    // the pace. Then keep the better picture.
    if (this.before && this.before.drops >= 2) {
      const { ms, level } = this.before;
      this.before = null;
      if (avg > ms * 0.94) {
        this.budget = Math.max(this.budget, avg);
        return this.move(level);
      }
    }

    if (avg > this.budget * 1.15 && (gpu === null || gpu > this.budget * 0.6)) {
      this.good = 0;
      this.slow++;
      const far = avg > this.budget * 1.8;
      if ((this.slow < 2 && !far) || this.level === 0) return false;
      // Falling back right after a raise: wait longer before trying again.
      if (this.sinceRaise < 8000) this.wait = Math.min(MAX_WAIT, this.wait * 2);
      this.before ??= { ms: avg, level: this.level, drops: 0 };
      this.before.drops++;
      return this.move(Math.max(0, this.level - (far ? 2 : 1)));
    }
    this.slow = 0;
    if (avg <= this.budget * 1.15) this.before = null;

    // With a 60 Hz screen a fast and a very fast scene look the same, so
    // without a graphics timer the only way to know is to try.
    const room = gpu !== null ? gpu < this.budget * 0.55 && avg < this.budget * 1.08
      : avg < this.budget * (this.targetFps >= 60 ? 1.08 : 0.7);
    this.good = room ? this.good + span : 0;
    if (this.good < this.wait || this.level === RUNGS.length - 1) return false;
    this.sinceRaise = 0;
    return this.move(this.level + 1);
  }

  private move(level: number): boolean {
    this.good = 0; this.slow = 0; this.skip = SETTLE;
    if (level === this.level) return false;
    this.level = level;
    return true;
  }

  private clear(): void { this.time = this.frames = this.gpu = this.gpuFrames = 0; }
}
