import './style.css';
import { Game } from './game';

const canvas = document.getElementById('game') as HTMLCanvasElement;

// wait a tick so fonts/layout are in place before measuring the viewfinder crop
requestAnimationFrame(() => {
  try {
    new Game(canvas);
  } catch (err) {
    console.error('[LIMINAL FRAME] boot failure', err);
    const el = document.createElement('pre');
    el.style.cssText =
      'position:fixed;inset:0;z-index:9999;background:#0b0a09;color:#e9e2d2;padding:40px;font:12px/1.6 monospace;white-space:pre-wrap';
    el.textContent = `LIMINAL FRAME failed to boot:\n\n${(err as Error)?.stack ?? err}`;
    document.body.appendChild(el);
  }
});
