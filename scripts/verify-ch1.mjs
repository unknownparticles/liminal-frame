/**
 * 自动化验证：把第一章（以及模板章节）从开局驱动到通关。
 *
 * 用法：
 *   node scripts/verify-ch1.mjs            # 验证第一章
 *   node scripts/verify-ch1.mjs --template # 验证模板章节
 *
 * 脚本自己拉起 dev server（如果端口上已有就复用），结束后负责收尾。
 *
 * 标注：
 *   [真实输入] = 真实键盘 / 鼠标事件
 *   [调试接口] = window.__lf 的跳步接口
 */

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PORT = 5173;
const URL = `http://127.0.0.1:${PORT}/`;
const USE_TEMPLATE = process.argv.includes('--template');
const SHOTS = join(ROOT, 'shots');

let server = null;
let browser = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(URL, { method: 'GET' });
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(400);
  }
  return false;
}

async function ensureServer() {
  if (await waitForServer(1500)) {
    console.log('· 复用已在运行的 dev server');
    return;
  }
  console.log('· 启动 dev server…');
  server = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--bypass-lock'], {
    cwd: ROOT,
    stdio: 'ignore',
    detached: false,
  });
  if (!(await waitForServer(30000))) throw new Error('dev server 启动超时');
  console.log('· dev server 就绪');
}

function stopServer() {
  if (server && !server.killed) server.kill('SIGTERM');
}

/* ------------------------------------------------------------------ */
/*  瞄准辅助                                                            */
/* ------------------------------------------------------------------ */

/**
 * 等第三人称相机跟到新的朝向（否则测的是过渡中的画面）。
 */
async function settle(page) {
  let prev = null;
  for (let i = 0; i < 24; i++) {
    await sleep(50);
    const now = await page.evaluate(() => {
      const c = window.__lf.camera.position;
      return [c.x, c.y, c.z];
    });
    if (prev) {
      const d = Math.hypot(now[0] - prev[0], now[1] - prev[1], now[2] - prev[2]);
      if (d < 0.002) return;
    }
    prev = now;
  }
}

/**
 * 把准星对准某个世界坐标。
 * 交互射线从第三人称相机发出，与玩家朝向不完全一致，
 * 所以这里先用眼睛→目标的方位角做初值，再在小范围内扫描。
 */
async function aimAt(page, target, probe) {
  // 用引擎里的闭环求解器把准星对准目标，再在附近微调。
  const base = await page.evaluate(([tx, ty, tz]) => window.__lf.aimAt(tx, ty, tz), target);

  const candidates = [{ yaw: base.yaw, pitch: base.pitch }];
  for (const dy of [-0.04, 0.04, -0.08, 0.08]) {
    for (const dp of [-0.025, 0.025, -0.05, 0.05]) {
      candidates.push({ yaw: base.yaw + dy, pitch: base.pitch + dp });
    }
  }

  let lastSeen = null;
  for (const candidate of candidates) {
    await page.evaluate(([y, p]) => window.__lf.look(y, p), [candidate.yaw, candidate.pitch]);
    await settle(page);
    // 提示文字在隐藏时不会清空，所以必须一起看可见性。
    const prompt = await page.evaluate(() => {
      const el = document.getElementById('prompt');
      return {
        visible: !!el && el.classList.contains('is-visible'),
        text: document.getElementById('prompt-text')?.textContent || '',
        aim: window.__lf.info().aim,
      };
    });
    const ok =
      typeof probe === 'function'
        ? await probe(page, prompt)
        : prompt.visible && prompt.text.includes(probe);
    if (ok) return { yaw: candidate.yaw, pitch: candidate.pitch, prompt };
    lastSeen = prompt;
    if (process.env.LF_VERBOSE) {
      console.log(
        `      候选 yaw=${candidate.yaw.toFixed(3)} pitch=${candidate.pitch.toFixed(3)}` +
          ` 可见=${prompt.visible} 提示="${prompt.text}" 瞄准=${JSON.stringify(prompt.aim)}`,
      );
    }
  }
  const diag = await page.evaluate(() => {
    const i = window.__lf.info();
    return {
      cameraMode: i.cameraMode,
      sightActive: i.sightActive,
      aim: i.aim,
      yaw: Number(window.__lf.player.yaw.toFixed(3)),
      pitch: Number(window.__lf.player.pitch.toFixed(3)),
      reticle: document.getElementById('reticle')?.className,
    };
  });
  console.log('   [瞄准失败] 提示 =', JSON.stringify(lastSeen), '诊断 =', JSON.stringify(diag));
  return null;
}

/* ------------------------------------------------------------------ */
/*  主流程                                                              */
/* ------------------------------------------------------------------ */

async function main() {
  rmSync(SHOTS, { recursive: true, force: true });
  mkdirSync(SHOTS, { recursive: true });

  await ensureServer();

  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.stack || e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`);
  });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__lf, null, { timeout: 20000 });
  await sleep(2500);
  await page.screenshot({ path: join(SHOTS, '00-title.png') });

  const info = () => page.evaluate(() => window.__lf.info());

  if (USE_TEMPLATE) {
    await page.evaluate(() => window.__lf.gotoId('template'));
    await sleep(1800);
    await runTemplate(page, info);
  } else {
    await page.click('#btn-start'); // [真实输入]
    await sleep(1800);
    await page.screenshot({ path: join(SHOTS, '01-spawn.png') });
    await runChapter1(page, info);
  }

  console.log('\n--- 页面错误 ---');
  console.log(errors.length ? errors.join('\n') : '(无)');
  if (errors.length) process.exitCode = 1;
}

/* ------------------------------------------------------------------ */
/*  第一章                                                              */
/* ------------------------------------------------------------------ */

async function runChapter1(page, info) {
  const step = async (label, fn) => {
    process.stdout.write(`· ${label} … `);
    await fn();
    const s = await info();
    console.log(`stage=${s.stage} pos=(${s.pos.x.toFixed(2)}, ${s.pos.y.toFixed(2)}, ${s.pos.z.toFixed(2)})`);
    return s;
  };

  // 1) 走到书桌前
  await step('走向书桌', async () => {
    await page.evaluate(() => window.__lf.teleport(3.82, 1.15, -2.75, 0, -0.2));
    await sleep(900);
  });
  await page.screenshot({ path: join(SHOTS, '02-desk.png') });

  // 2) 对准桌上的相机（扫描 yaw/pitch），用真实鼠标点击拿起
  await step('拿起相机 [真实输入]', async () => {
    const hit = await aimAt(page, [3.82, 0.9, -4.31], '拿起相机');
    if (!hit) throw new Error('没能把准星对准桌上的相机');
    console.log(`[提示: ${hit.prompt?.text ?? hit.prompt}] `);
    await page.mouse.click(800, 450); // [真实输入]
    await sleep(1000);
  });
  await page.screenshot({ path: join(SHOTS, '03-camera.png') });

  // 3) 举起相机（E），对准镜子，拍照（E）
  await step('举起相机 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(-2.5, 1.15, -1.6, 0.0, 0.0));
    await sleep(700);
    await page.keyboard.press('KeyE'); // [真实输入]
    await sleep(1000);
  });
  await page.screenshot({ path: join(SHOTS, '04-viewfinder.png') });

  await step('对准镜子', async () => {
    const hit = await aimAt(page, [-2.5, 1.62, -4.97], async (p) => {
      const subject = await p.evaluate(() => document.getElementById('vf-subject')?.textContent || '');
      return subject.includes('发现异常走廊');
    });
    if (!hit) throw new Error('取景器没有对准镜子');
    await sleep(400);
  });
  const subject = await page.evaluate(() => document.getElementById('vf-subject')?.textContent);
  console.log(`[取景器: ${subject}] `);
  await page.screenshot({ path: join(SHOTS, '05-subject.png') });

  await step('拍照 [真实输入]', async () => {
    await page.keyboard.press('KeyE'); // [真实输入]
    await sleep(600);
    await page.screenshot({ path: join(SHOTS, '06-shutter.png') });
    await sleep(4200);
  });
  await page.screenshot({ path: join(SHOTS, '07-developed.png') });

  // 4) 走到胶带墙前贴照片（G）
  await step('走向胶带墙', async () => {
    await page.evaluate(() => window.__lf.teleport(5.2, 1.15, 0.5, -Math.PI / 2, -0.02));
    await sleep(900);
  });
  await page.screenshot({ path: join(SHOTS, '08-aim-wall.png') });

  await step('放置照片 [真实输入]', async () => {
    const hit = await aimAt(page, [6.4, 1.45, 0.5], (p, prompt) =>
      prompt.visible && prompt.text.includes('打开通道'));
    if (!hit) throw new Error('没能把准星对准胶带墙');
    console.log(`[提示: ${hit.prompt?.text ?? hit.prompt}] `);
    await page.keyboard.press('KeyG'); // [真实输入]
    await sleep(1500);
  });
  await page.screenshot({ path: join(SHOTS, '09-portal-opening.png') });
  await sleep(2800);
  await page.screenshot({ path: join(SHOTS, '10-portal-open.png') });

  // 5) 穿过通道
  await step('走进通道', async () => {
    await page.evaluate(() => window.__lf.teleport(7.6, 1.15, 0.5, -Math.PI / 2, 0));
    await sleep(900);
  });
  await page.screenshot({ path: join(SHOTS, '11-corridor.png') });

  // 6) 跳上观测平台
  await step('跳上观测平台', async () => {
    await page.evaluate(() => window.__lf.teleport(16.0, 1.9, 6.4, Math.PI, 0));
    await sleep(1200);
  });
  await page.screenshot({ path: join(SHOTS, '12-platform.png') });

  await step('使用观测镜 [真实输入]', async () => {
    const hit = await aimAt(page, [14.8, 2.93, 6.8], '使用观测镜');
    if (!hit) throw new Error('没能把准星对准观测镜');
    console.log(`[提示: ${hit.prompt?.text ?? hit.prompt}] `);
    await page.mouse.click(800, 450); // [真实输入]
    await sleep(1300);
  });
  await page.screenshot({ path: join(SHOTS, '13-sight.png') });

  await step('对齐标记 [调试接口]', async () => {
    // 精确对齐需要长时间微调鼠标，这里用调试接口直接判定成功
    await page.evaluate(() => window.__lf.formBridge());
    await sleep(2400);
  });
  await page.screenshot({ path: join(SHOTS, '14-bridge.png') });

  // 7) 走到红门并打开
  await step('走到红门', async () => {
    await page.evaluate(() => window.__lf.teleport(23.4, 5.1, -1.55, -Math.PI / 2, 0));
    await sleep(900);
  });
  await page.screenshot({ path: join(SHOTS, '15-red-door.png') });

  await step('打开红门 [真实输入]', async () => {
    const hit = await aimAt(page, [24.27, 5.71, -1.55], '红门');
    if (!hit) throw new Error('没能把准星对准红门');
    console.log(`[提示: ${hit.prompt?.text ?? hit.prompt}] `);
    await page.mouse.click(800, 450); // [真实输入]
    await sleep(1300);
  });
  await page.screenshot({ path: join(SHOTS, '16-door-open.png') });

  // 8) 走进白光 → 结局
  await step('走进白光', async () => {
    await page.evaluate(() => window.__lf.teleport(25.4, 5.2, -1.55, -Math.PI / 2, 0));
    await sleep(2500);
  });
  await page.screenshot({ path: join(SHOTS, '17-ending.png') });
  await sleep(3400);
  await page.screenshot({ path: join(SHOTS, '18-ending-screen.png') });

  const final = await info();
  const endingVisible = await page.evaluate(
    () => !document.getElementById('screen-ending')?.classList.contains('is-hidden'),
  );
  // 四章版里第一章不再是终章：通关后显示「章节完成」界面，点按钮进入第二章。
  const completeVisible = await page.evaluate(
    () => !document.getElementById('screen-chapter-complete')?.classList.contains('is-hidden'),
  );
  console.log(`\n第一章结束：state=${final.state} stage=${final.stage} 结局界面=${endingVisible} 章节完成=${completeVisible}`);
  if (!endingVisible && !completeVisible) throw new Error('第一章没有走到结算界面');
  if (final.exposures < 1) throw new Error('第一章没有真正拍过照片（曝光数 = 0）');
}

/* ------------------------------------------------------------------ */
/*  模板章节                                                            */
/* ------------------------------------------------------------------ */

async function runTemplate(page, info) {
  const step = async (label, fn) => {
    process.stdout.write(`· ${label} … `);
    await fn();
    const s = await info();
    console.log(`stage=${s.stage} pos=(${s.pos.x.toFixed(2)}, ${s.pos.y.toFixed(2)}, ${s.pos.z.toFixed(2)})`);
    return s;
  };

  await step('走向相机', async () => {
    await page.evaluate(() => window.__lf.teleport(-2.2, 1.15, -1.4, 0, -0.2));
    await sleep(800);
  });
  await page.screenshot({ path: join(SHOTS, '02-desk.png') });

  await step('拿起相机 [真实输入]', async () => {
    const hit = await aimAt(page, [-2.2, 0.9, -2.4], '拿起相机');
    if (!hit) throw new Error('没能把准星对准桌上的相机');
    console.log(`[提示: ${hit.prompt?.text ?? hit.prompt}] `);
    await page.mouse.click(800, 450); // [真实输入]
    await sleep(1000);
  });
  await page.screenshot({ path: join(SHOTS, '03-camera.png') });

  await step('举起相机 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(0, 1.15, -1.7, 0.0, 0.0));
    await sleep(700);
    await page.keyboard.press('KeyE'); // [真实输入]
    await sleep(1000);
  });
  await page.screenshot({ path: join(SHOTS, '04-viewfinder.png') });

  await step('拍照 [真实输入]', async () => {
    const hit = await aimAt(page, [0, 1.6, -3.95], async (p) => {
      const subject = await p.evaluate(() => document.getElementById('vf-subject')?.textContent || '');
      return subject.includes('发现异常');
    });
    if (!hit) throw new Error('取景器没有对准镜子');
    await sleep(400);
    await page.keyboard.press('KeyE'); // [真实输入]
    await sleep(600);
    await sleep(4200);
  });
  await page.screenshot({ path: join(SHOTS, '05-developed.png') });

  await step('贴到胶带墙 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(3.2, 1.15, 0, -Math.PI / 2, -0.02));
    await sleep(900);
    const hit = await aimAt(page, [4.0, 1.45, 0], (p, prompt) =>
      prompt.visible && prompt.text.includes('打开通道'));
    if (!hit) throw new Error('没能把准星对准胶带墙');
    console.log(`[提示: ${hit.prompt?.text ?? hit.prompt}] `);
    await page.keyboard.press('KeyG'); // [真实输入]
    await sleep(1500);
    await sleep(2800);
  });
  await page.screenshot({ path: join(SHOTS, '06-portal-open.png') });

  await step('走进通道到终点', async () => {
    await page.evaluate(() => window.__lf.teleport(9.6, 1.15, 0, -Math.PI / 2, 0));
    await sleep(1500);
  });
  await page.screenshot({ path: join(SHOTS, '07-corridor.png') });
  await sleep(6800);
  await page.screenshot({ path: join(SHOTS, '08-ending.png') });

  const final = await info();
  const endingVisible = await page.evaluate(
    () => !document.getElementById('screen-ending')?.classList.contains('is-hidden'),
  );
  console.log(`\n模板章节结束：state=${final.state} stage=${final.stage} 结局界面=${endingVisible}`);
  if (!endingVisible) throw new Error('模板章节没有走到结局界面');
  if (final.exposures < 1) throw new Error('模板章节没有真正拍过照片（曝光数 = 0）');
}

try {
  await main();
  console.log('\n✓ 验证通过');
} catch (err) {
  console.error('\n✗ 验证失败:', err.message || err);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  stopServer();
  await sleep(300);
}
