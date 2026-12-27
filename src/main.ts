import './style.css';
import { App } from './app/app';

const message = document.getElementById('message')!;
const canvas = document.getElementById('view') as HTMLCanvasElement;

function fail(text: string): void {
  message.textContent = text;
  message.hidden = false;
}

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  fail('The graphics card was reset. The page reloads as soon as it is back. If nothing happens, reload it yourself.');
});
canvas.addEventListener('webglcontextrestored', () => location.reload());

try {
  const app = new App(canvas, document.getElementById('ui')!);
  // Handle for tests and screenshots.
  (window as unknown as { ocean: App }).ocean = app;
  if (!new URLSearchParams(location.search).has('manual')) app.start();
} catch (e) {
  console.error(e);
  fail(e instanceof Error ? e.message.split('\n')[0]! : String(e));
}
