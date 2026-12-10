/**
 * 定向回归：第一章拍照后的取景器文案必须与重构前一致。
 *   - 拍到铜框镜子 → 标题「走廊已拍下」/ 提示「正在冲印走廊照片」
 *   - 拍到空墙     → 标题「已拍照」/ 提示「正在显影…」
 *
 * 用法：node scripts/check-viewfinder-copy.mjs
 */
import { chromium } from 'playwright';

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__lf, null, { timeout: 20000 });

await page.evaluate(() => window.__lf.gotoId('ch1'));
await page.waitForTimeout(600);

// 拿相机
await page.evaluate(() => window.__lf.takeCamera());
await page.waitForTimeout(200);

// 举起相机
await page.evaluate(() => window.__lf.viewfinder(true));
await page.waitForTimeout(300);

const read = () =>
  page.evaluate(() => ({
    subject: document.getElementById('vf-subject')?.textContent ?? '',
    hint: document.getElementById('vf-hint')?.textContent ?? '',
  }));

/**
 * 取景器的实时更新每 0.09s 会覆盖一次文案（重构前后都是如此），
 * 所以必须在 shoot() 的同一个同步调用里读取拍摄瞬间的值。
 */
const shootAndRead = () =>
  page.evaluate(() => {
    window.__lf.shoot();
    return {
      subject: document.getElementById('vf-subject')?.textContent ?? '',
      hint: document.getElementById('vf-hint')?.textContent ?? '',
    };
  });

// --- 1) 拍到镜子 ---
await page.evaluate(() => window.__lf.teleport(-2.5, 0.4, -1.6, 0, 0));
await page.waitForTimeout(200);
await page.evaluate(() => window.__lf.aimAt(-2.5, 1.55, -3.95));
await page.waitForTimeout(200);
const beforeMirror = await read();
const afterMirror = await shootAndRead();

// 第一拍之后引擎会在 0.5s 后退出取景器并进入 3 秒显影，
// 所以要跳过显影并重新进入取景器，才能拍第二张。
await page.waitForTimeout(700);
await page.evaluate(() => window.__lf.skipDevelop());
await page.waitForTimeout(200);
await page.evaluate(() => window.__lf.viewfinder(true));
await page.waitForTimeout(300);
await page.evaluate(() => window.__lf.teleport(0, 0.4, 0, Math.PI, 0));
await page.waitForTimeout(300);
await page.evaluate(() => window.__lf.aimAt(0, 1.6, 3.9));
await page.waitForTimeout(200);
const aimInfo = await page.evaluate(() => {
  const cam = window.__lf.camera;
  const dir = cam.getWorldDirection(new cam.position.constructor());
  return {
    camPos: { x: +cam.position.x.toFixed(2), y: +cam.position.y.toFixed(2), z: +cam.position.z.toFixed(2) },
    dir: { x: +dir.x.toFixed(3), y: +dir.y.toFixed(3), z: +dir.z.toFixed(3) },
    yaw: +window.__lf.player.yaw.toFixed(3),
    cameraMode: window.__lf.info().cameraMode,
  };
});
console.log('第二次瞄准状态 :', JSON.stringify(aimInfo));
const afterEmpty = await shootAndRead();

console.log('镜子在框时   :', JSON.stringify(beforeMirror));
console.log('拍完镜子     :', JSON.stringify(afterMirror));
console.log('拍完空墙     :', JSON.stringify(afterEmpty));
console.log('页面错误     :', errors.length ? errors.join(' | ') : '(无)');

const ok =
  afterMirror.subject === '走廊已拍下' &&
  afterMirror.hint === '正在冲印走廊照片' &&
  afterEmpty.subject === '已拍照' &&
  afterEmpty.hint === '正在显影…';

console.log(ok ? '\n✓ 取景器文案与重构前一致' : '\n✗ 取景器文案与重构前不一致');
await browser.close();
process.exit(ok ? 0 : 1);
