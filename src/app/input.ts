import type { Camera } from './camera';

const TAP_MOVE = 8; // px
const TAP_TIME = 350; // ms

/** Mouse, touch and keyboard. A short press without movement counts as a throw. */
export function attachInput(canvas: HTMLCanvasElement, camera: Camera, onTap: (x: number, y: number) => void): void {
  interface P { x: number; y: number; sx: number; sy: number; t: number; button: number; moved: boolean }
  const pointers = new Map<number, P>();
  let gesture = false; // two fingers were down during this touch

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (pointers.size === 0) gesture = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, button: e.button, moved: false });
    if (pointers.size > 1) gesture = true;
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < TAP_MOVE) return;
    p.moved = true;
    if (pointers.size === 1) {
      if (p.button === 2 || p.button === 1 || e.shiftKey) camera.pan(dx, dy);
      else if (!gesture) camera.rotate(dx, dy);
    } else if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(p.x - other.x, p.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 10 && after > 10) camera.zoom(before / after);
      camera.pan(dx * 0.5, dy * 0.5);
    }
    p.x = e.clientX; p.y = e.clientY;
  });

  const end = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (p && e.type === 'pointerup' && !p.moved && !gesture && p.button === 0 && e.timeStamp - p.t < TAP_TIME) onTap(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
    camera.zoom(Math.exp(Math.max(-150, Math.min(150, px)) * 0.0012));
  }, { passive: false });

  const keys = new Set<string>();
  const apply = () => {
    const on = (...c: string[]) => (c.some((k) => keys.has(k)) ? 1 : 0);
    camera.move.x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    camera.move.z = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    camera.move.y = on('KeyE') - on('KeyQ');
    camera.move.fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Leave arrow keys to a focused slider.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    keys.add(e.code); apply();
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); apply(); });
  window.addEventListener('blur', () => { keys.clear(); apply(); });
}
