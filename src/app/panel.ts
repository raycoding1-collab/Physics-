import type { ObjectKind } from '../sim/objects';
import type { QualityName } from '../render/quality';
import type { CameraMode } from './camera';

export interface PanelState {
  storm: number;
  hour: number;
  cycle: boolean;
  object: ObjectKind;
  camera: CameraMode;
  quality: QualityName | 'auto';
}

const clock = (h: number) => {
  const m = Math.floor(h * 60 + 0.5) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const stormName = (s: number) => (s < 0.12 ? 'Calm' : s < 0.35 ? 'Breezy' : s < 0.6 ? 'Rough' : s < 0.85 ? 'Storm' : 'Violent storm');

/** The control panel. Reads and writes a plain state object. */
export class Panel {
  readonly root = document.createElement('div');
  private syncs: (() => void)[] = [];

  constructor(parent: HTMLElement, private state: PanelState, private onChange: () => void) {
    this.root.className = 'panel';
    parent.append(this.root);
    this.slider('storm', 'Storm', 0, 1, 0.001, () => stormName(state.storm), 'storm');
    this.slider('hour', 'Time of day', 0, 24, 0.01, () => clock(state.hour));
    this.check('cycle', 'Run day and night');
    this.choice('object', 'Click or tap throws', [['crate', 'Crate'], ['ball', 'Ball'], ['plank', 'Plank'], ['steel', 'Steel']]);
    this.choice('camera', 'Camera', [['orbit', 'Orbit'], ['fly', 'Fly']]);
    this.choice('quality', 'Quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]);
    this.hint();
    this.toggle();
    this.sync();
  }

  private hint(): void {
    const p = document.createElement('p'), touch = window.matchMedia('(pointer: coarse)').matches;
    p.className = 'hint';
    this.root.append(p);
    this.syncs.push(() => {
      const fly = this.state.camera === 'fly';
      p.textContent = touch
        ? fly ? 'Drag to look, pinch to fly forward or back, two fingers to slide.' : 'Drag to turn, pinch to zoom, two fingers to move.'
        : fly ? 'Drag to look, W A S D to move, E and Q for up and down, Shift for faster.' : 'Drag to turn, scroll to zoom, right-drag to move.';
    });
  }

  /** On small screens only the storm slider shows until the rest is asked for. */
  private toggle(): void {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'more';
    const set = (open: boolean) => {
      this.root.classList.toggle('closed', !open);
      b.setAttribute('aria-expanded', String(open));
      b.textContent = open ? 'Fewer controls' : 'More controls';
    };
    b.addEventListener('click', () => set(this.root.classList.contains('closed')));
    this.root.append(b);
    set(!window.matchMedia('(max-width: 640px), (max-height: 520px)').matches);
  }

  /** Updates the controls after the state changed elsewhere. */
  sync(): void { this.syncs.forEach((f) => f()); }

  private row(cls = ''): HTMLElement {
    const r = document.createElement('div');
    r.className = `row ${cls}`;
    this.root.append(r);
    return r;
  }

  private slider(key: 'storm' | 'hour', name: string, min: number, max: number, step: number, text: () => string, cls = ''): void {
    const row = this.row(cls);
    row.innerHTML = `<label for="c-${key}"><span>${name}</span><output for="c-${key}"></output></label>
      <input type="range" id="c-${key}" min="${min}" max="${max}" step="${step}">`;
    const input = row.querySelector('input')!, out = row.querySelector('output')!;
    input.addEventListener('input', () => { this.state[key] = +input.value; this.sync(); this.onChange(); });
    this.syncs.push(() => {
      const t = text();
      if (document.activeElement !== input || +input.value !== this.state[key]) input.value = String(this.state[key]);
      if (out.textContent !== t) { out.textContent = t; input.setAttribute('aria-valuetext', t); }
    });
  }

  /** Checkbox added to the previous row. */
  private check(key: 'cycle', name: string): void {
    const label = document.createElement('label');
    label.className = 'check';
    label.innerHTML = `<input type="checkbox" id="c-${key}">${name}`;
    const input = label.querySelector('input')!;
    input.addEventListener('change', () => { this.state[key] = input.checked; this.onChange(); });
    this.syncs.push(() => { input.checked = this.state[key]; });
    this.root.lastElementChild!.append(label);
  }

  private choice<K extends 'camera' | 'object' | 'quality'>(key: K, name: string, options: [PanelState[K], string][]): void {
    const row = this.row();
    row.innerHTML = `<div class="label" id="l-${key}">${name}</div><div class="seg" role="group" aria-labelledby="l-${key}"></div>`;
    const seg = row.querySelector('.seg')!;
    for (const [value, label] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset['value'] = String(value);
      b.addEventListener('click', () => { this.state[key] = value; this.sync(); this.onChange(); });
      this.syncs.push(() => b.setAttribute('aria-pressed', String(this.state[key] === value)));
      seg.append(b);
    }
  }
}
