/**
 * 抓一组固定机位的截图，用来和另一个版本做像素比对。
 * 兼容新旧两套调试接口（window.__lf / window.__liminal）。
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = 'http://127.0.0.1:5173/';
const OUT = process.argv[2] || '/tmp/lf-cap';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(OUT, { recursive: true });

const SHOTS = [
  { name: 'room', wait: 6000, setup: null },
  { name: 'mirror', wait: 1500, setup: (a) => a.teleport(-2.5, 1.05, 1.1, 0, 0.02) },
  { name: 'place-aim', wait: 1500, setup: (a) => a.teleport(4.6, 1.05, 0.5, -Math.PI / 2, -0.05) },
  { name: 'corridor', wait: 1500, setup: (a) => a.teleport(8.4, 1.05, 0.5, -Math.PI / 2, 0) },
  { name: 'stairs', wait: 1500, setup: (a) => a.teleport(13.2, 1.05, 3.4, -1.9, 0.05) },
  { name: 'stairview', wait: 1200, setup: (a) => a.view(13.0, 2.6, 7.6, 18.8, 2.3, -1.5) },
  { name: 'platform', wait: 1500, setup: (a) => a.teleport(15.1, 1.9, 6.6, Math.PI, 0) },
  { name: 'exit', wait: 1500, setup: (a) => a.teleport(23.6, 5.1, -1.55, -Math.PI / 2, 0) },
];

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!(window.__lf || window.__liminal));
await page.click('#btn-start');
await sleep(2500);

for (const shot of SHOTS) {
  if (shot.setup) {
    const body = shot.setup.toString().replace(/^\(a\) =>/, '').replace(/;$/, '');
    await page.evaluate((src) => {
      const api = window.__lf || window.__liminal;
      // eslint-disable-next-line no-new-func
      new Function('api', src.replace(/\ba\b/g, 'api'))(api);
    }, body);
  }
  await sleep(shot.wait);
  await page.screenshot({ path: `${OUT}/${shot.name}.png` });
  console.log(`· ${OUT}/${shot.name}.png`);
}

await browser.close();
