import { expect, test } from '@playwright/test';
import { finish, watch } from './watch';

test.use({ viewport: { width: 256, height: 160 } });

test('the picture never jumps while the storm slider is dragged from end to end', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/?manual&quality=low');
  await page.waitForFunction(() => 'ocean' in window, null, { timeout: 120_000 });
  const steps = await page.evaluate(async () => {
    const o = (window as any).ocean, gl = o.renderer.gl as WebGL2RenderingContext;
    // Real lightning flashes are meant to be sudden, so leave them out here.
    o.sim.weather.lightning = () => {};
    // A still camera high above the sea, where single waves average out.
    o.camera.setMode('fly');
    Object.assign(o.camera, { flyPos: { x: 60, y: 70, z: 190 }, yaw: 0.3, pitch: 0.12 });
    const shot = () => {
      o.draw();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), cells = new Float64Array(16);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // Average brightness of 4 x 4 areas: catches anything that pops.
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        cells[((y * 4 / h) | 0) * 4 + ((x * 4 / w) | 0)]! += ((px[i]! + px[i + 1]! + px[i + 2]!) / 3) * (16 / (w * h));
      }
      return cells;
    };
    for (let i = 0; i < 20; i++) o.update(0.05);
    let prev = shot();
    const out: number[] = [];
    // Three seconds up, two to settle, three down. Drawn 12 times a second.
    for (let f = 0; f < 96; f++) {
      const t = f / 12;
      o.state.storm = t < 3 ? t / 3 : t < 5 ? 1 : Math.max(0, 1 - (t - 5) / 3);
      for (let k = 0; k < 5; k++) o.update(1 / 60);
      const now = shot();
      out.push(Math.max(...now.map((v, i) => Math.abs(v - prev[i]!))));
      prev = now;
    }
    return { out, brightness: prev.reduce((a, b) => a + b) / 16 };
  });
  const sorted = [...steps.out].sort((a, b) => b - a);
  console.log('largest changes between drawn frames, of 255:', sorted.slice(0, 5).map((v) => v.toFixed(1)).join(' '), ' median', sorted[48]!.toFixed(1));
  expect(steps.brightness).toBeGreaterThan(15); // the picture is really there
  // Measured: 0.8 with the slider still, 4.6 for this sweep, 10.4 when the storm is made to jump by 0.2.
  expect(sorted[0]).toBeLessThan(7);
  await finish(page, problems);
});
