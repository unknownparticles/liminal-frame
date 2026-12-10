/**
 * 视觉回归：把第一章的几个机位重新拍一遍，和重构前的截图逐像素比对。
 *
 * 用法：node scripts/compare-visual.mjs
 * 需要 /tmp/s*.png 与 /tmp/t2-*.png 是重构前留下的参考图（可选，缺失就跳过）。
 */

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PORT = 5173;
const URL = `http://127.0.0.1:${PORT}/`;
const OUT = '/tmp/lf-compare';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 参考图 → 复现用的机位。 */
const SHOTS = [
  { ref: '/tmp/s2-room.png', name: 'room', wait: 6500, setup: null },
  {
    ref: '/tmp/s3-mirror.png',
    name: 'mirror',
    wait: 1200,
    setup: () => window.__lf.teleport(-2.5, 1.05, 1.1, 0, 0.02),
  },
  {
    ref: '/tmp/s7-place-aim.png',
    name: 'place-aim',
    wait: 1200,
    setup: () => window.__lf.teleport(4.6, 1.05, 0.5, -Math.PI / 2, -0.05),
  },
  {
    ref: '/tmp/s10-corridor.png',
    name: 'corridor',
    wait: 1200,
    setup: () => window.__lf.teleport(8.4, 1.05, 0.5, -Math.PI / 2, 0),
  },
  {
    ref: '/tmp/s11-stairs.png',
    name: 'stairs',
    wait: 1200,
    setup: () => window.__lf.teleport(13.2, 1.05, 3.4, -1.9, 0.05),
  },
  {
    ref: '/tmp/s12-stairview.png',
    name: 'stairview',
    wait: 1000,
    setup: () => window.__lf.view(13.0, 2.6, 7.6, 18.8, 2.3, -1.5),
  },
];

async function waitForServer(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(URL);
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(400);
  }
  return false;
}

async function main() {
  if (!(await waitForServer(1500))) {
    const server = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--bypass-lock'], {
      cwd: ROOT,
      stdio: 'ignore',
    });
    if (!(await waitForServer(30000))) throw new Error('dev server 启动超时');
    server.unref();
  }

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__lf);
  await page.click('#btn-start');
  await sleep(3000);

  const results = [];
  for (const shot of SHOTS) {
    if (shot.setup) {
      await page.evaluate(shot.setup);
      await sleep(shot.wait);
    } else {
      await sleep(shot.wait);
    }
    const file = join(OUT, `${shot.name}.png`);
    await page.screenshot({ path: file });
    results.push({ shot, file });
    console.log(`· 拍到 ${file}`);
  }

  // 用浏览器把两张图放进 canvas 做像素比对
  const diffPage = await browser.newPage();
  await diffPage.setContent('<canvas id="a"></canvas><canvas id="b"></canvas>');
  for (const { shot, file } of results) {
    if (!existsSync(shot.ref)) {
      console.log(`· 跳过 ${shot.name}（没有参考图 ${shot.ref}）`);
      continue;
    }
    const refB64 = readFileSync(shot.ref).toString('base64');
    const newB64 = readFileSync(file).toString('base64');
    const stat = await diffPage.evaluate(
      async ([a, b]) => {
        const load = (src) =>
          new Promise((res, rej) => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = rej;
            img.src = src;
          });
        const ia = await load(a);
        const ib = await load(b);
        const w = Math.min(ia.width, ib.width);
        const h = Math.min(ia.height, ib.height);
        const ca = document.getElementById('a');
        const cb = document.getElementById('b');
        ca.width = cb.width = w;
        ca.height = cb.height = h;
        const xa = ca.getContext('2d');
        const xb = cb.getContext('2d');
        xa.drawImage(ia, 0, 0);
        xb.drawImage(ib, 0, 0);
        const da = xa.getImageData(0, 0, w, h).data;
        const db = xb.getImageData(0, 0, w, h).data;
        let sum = 0;
        let max = 0;
        let over8 = 0;
        for (let i = 0; i < da.length; i += 4) {
          const d = (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3;
          sum += d;
          if (d > max) max = d;
          if (d > 8) over8++;
        }
        const n = da.length / 4;
        return { mean: sum / n, max, over8: (over8 / n) * 100 };
      },
      [`data:image/png;base64,${refB64}`, `data:image/png;base64,${newB64}`],
    );
    console.log(
      `  ${shot.name}: 平均差 ${stat.mean.toFixed(2)}/255 · 最大 ${stat.max.toFixed(0)} · 差异>8 的像素 ${stat.over8.toFixed(2)}%`,
    );
  }

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
