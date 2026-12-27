/** On-screen frame counter: average fps and the slowest frame over the last half second. */
export class Stats {
  private el = document.createElement('div');
  private frames = 0;
  private start = 0;
  private worst = 0;
  fps = 0;

  constructor(parent: HTMLElement) {
    this.el.className = 'stats';
    this.el.innerHTML = '<b>–</b> fps<span></span>';
    parent.append(this.el);
  }

  frame(now: number, dtMs: number, info: string): void {
    if (!this.start) this.start = now;
    this.frames++;
    this.worst = Math.max(this.worst, dtMs);
    const t = now - this.start;
    if (t < 500) return;
    this.fps = (this.frames * 1000) / t;
    this.el.querySelector('b')!.textContent = String(Math.round(this.fps));
    this.el.querySelector('span')!.textContent = `${this.worst.toFixed(0)} ms max · ${info}`;
    this.frames = 0; this.start = now; this.worst = 0;
  }
}
