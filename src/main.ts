import './style.css';
import { App } from './app/app';

const message = document.getElementById('message')!;
const canvas = document.getElementById('view') as HTMLCanvasElement;

function fail(text: string): void {
  message.textContent = text;
  message.hidden = false;
}

try {
  const app = new App(canvas, document.getElementById('ui')!);
  // Handle for tests and screenshots.
  (window as unknown as { ocean: App }).ocean = app;
  if (!new URLSearchParams(location.search).has('manual')) app.start();
} catch (e) {
  console.error(e);
  fail(e instanceof Error ? e.message.split('\n')[0]! : String(e));
}
