// Takes screenshots with the real app in headless Chromium.
// Usage: node scripts/shots.mjs [outDir] [name:query ...]   e.g. calm:storm=0
// Extra query keys: t = seconds to simulate first, w/h = viewport, cam = x,y,z,yaw,pitch,dist
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const [out = 'shots', ...rest] = process.argv.slice(2);
const list = rest.length ? rest : ['calm:storm=0', 'medium:storm=0.5', 'storm:storm=1'];
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0 }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
// Stop at the first page that breaks instead of waiting for it.
const die = (e) => { console.error(String(e).slice(0, 1500)); process.exit(1); };
const shoot = async (item) => {
  const i = item.indexOf(':');
  const name = item.slice(0, i), q = new URLSearchParams(item.slice(i + 1));
  const page = await browser.newPage({ viewport: { width: +(q.get('w') ?? 1280), height: +(q.get('h') ?? 720) } });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${name}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => die(`[${name}] page error: ${e.message}`));
  page.on('response', (r) => r.status() >= 500 && die(`[${name}] ${r.url()} failed`));
  if (!q.has('quality')) q.set('quality', 'high');
  await page.goto(`${url}?manual&${q}`);
  await page.waitForFunction(() => window.ocean || !document.getElementById('message').hidden, null, { timeout: 40000 });
  await page.evaluate(({ t, cam, js }) => {
    const o = window.ocean;
    if (cam) {
      const [x, y, z, yaw, pitch, dist] = cam.split(',').map(Number);
      Object.assign(o.camera, { yaw, pitch, dist, follow: false }); o.camera.target = { x, y, z }; o.camera.snap();
    }
    for (let s = 0; s < t; s += 0.05) o.update(0.05);
    if (js) new Function('o', js)(o);
    o.settle?.();
    o.draw();
  }, { t: +(q.get('t') ?? 12), cam: q.get('cam'), js: q.get('js') });
  await page.screenshot({ path: `${out}/${name}.png`, timeout: 120000 });
  await page.close();
};
// Two at a time: software rendering uses every core it gets.
const queue = [...list];
await Promise.all([0, 1].map(async () => { while (queue.length) await shoot(queue.shift()).catch(die); }));
await browser.close();
await server.close();
