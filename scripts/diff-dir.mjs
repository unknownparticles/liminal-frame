/**
 * 逐像素比对两组截图（重构前 / 重构后）。
 * 用法：node scripts/diff-dir.mjs <beforeDir> <afterDir>
 */
import { chromium } from 'playwright';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [beforeDir, afterDir] = process.argv.slice(2);
if (!beforeDir || !afterDir) {
  console.error('用法: node scripts/diff-dir.mjs <beforeDir> <afterDir>');
  process.exit(1);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
await page.setContent('<canvas id="a"></canvas><canvas id="b"></canvas>');

const files = readdirSync(beforeDir).filter((f) => f.endsWith('.png'));
console.log('图名'.padEnd(16), '平均差', '  最大差', '  >8 的像素', '  >24 的像素');
for (const file of files) {
  const a = join(beforeDir, file);
  const b = join(afterDir, file);
  if (!existsSync(b)) {
    console.log(`${file} 缺少对照图`);
    continue;
  }
  const stat = await page.evaluate(
    async ([sa, sb]) => {
      const load = (src) =>
        new Promise((res, rej) => {
          const img = new Image();
          img.onload = () => res(img);
          img.onerror = rej;
          img.src = src;
        });
      const ia = await load(sa);
      const ib = await load(sb);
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
      let over24 = 0;
      for (let i = 0; i < da.length; i += 4) {
        const d =
          (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3;
        sum += d;
        if (d > max) max = d;
        if (d > 8) over8++;
        if (d > 24) over24++;
      }
      const n = da.length / 4;
      return { mean: sum / n, max, over8: (over8 / n) * 100, over24: (over24 / n) * 100 };
    },
    [
      `data:image/png;base64,${readFileSync(a).toString('base64')}`,
      `data:image/png;base64,${readFileSync(b).toString('base64')}`,
    ],
  );
  console.log(
    `${file.padEnd(16)} ${stat.mean.toFixed(2).padStart(6)} ${stat.max.toFixed(0).padStart(7)} ` +
      `${(stat.over8.toFixed(2) + '%').padStart(10)} ${(stat.over24.toFixed(2) + '%').padStart(11)}`,
  );
}
await browser.close();
