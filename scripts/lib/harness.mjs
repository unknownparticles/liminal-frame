/**
 * 自动化验证的公共部分：dev server、浏览器、瞄准辅助。
 *
 * 标注约定：
 *   [真实输入] = 真实键盘 / 鼠标事件
 *   [调试接口] = window.__lf 的跳步接口（传送、强制对齐……）
 */

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(__dirname, '..', '..');
export const PORT = 5173;
export const URL = `http://127.0.0.1:${PORT}/`;

let server = null;
let browser = null;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

export async function ensureServer() {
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

export function stopServer() {
  if (server && !server.killed) server.kill('SIGTERM');
}

export async function openPage({ width = 1600, height = 900 } = {}) {
  await ensureServer();
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal'],
  });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.stack || e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`);
  });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__lf, null, { timeout: 20000 });
  await sleep(1500);
  return { page, errors };
}

export async function closePage() {
  if (browser) await browser.close();
  stopServer();
  await sleep(300);
}

export function shotsDir(chapterId) {
  const dir = join(ROOT, 'shots', chapterId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 等第三人称相机跟到新的朝向（否则测的是过渡中的画面）。 */
export async function settle(page) {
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
 * 所以这里先用引擎的闭环求解器做初值，再在小范围内扫描。
 */
export async function aimAt(page, target, probe) {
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
    const prompt = await page.evaluate(() => {
      const el = document.getElementById('prompt');
      return {
        visible: !!el && el.classList.contains('is-visible'),
        text: document.getElementById('prompt-text')?.textContent || '',
        subject: document.getElementById('vf-subject')?.textContent || '',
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
      pos: i.pos,
      yaw: Number(window.__lf.player.yaw.toFixed(3)),
      pitch: Number(window.__lf.player.pitch.toFixed(3)),
    };
  });
  console.log('   [瞄准失败] 提示 =', JSON.stringify(lastSeen), '诊断 =', JSON.stringify(diag));
  return null;
}

/** 统一的步骤打印。 */
export function makeStep(page) {
  return async (label, fn) => {
    process.stdout.write(`· ${label} … `);
    await fn();
    const s = await page.evaluate(() => window.__lf.info());
    console.log(
      `stage=${s.stage} pos=(${s.pos.x.toFixed(2)}, ${s.pos.y.toFixed(2)}, ${s.pos.z.toFixed(2)})` +
        ` 相册=[${s.inventory.map((i) => i.kind).join(',')}]`,
    );
    return s;
  };
}

/** 真实鼠标点击（按下 + 抬起 → 引擎识别为一次交互）。 */
export async function click(page) {
  await page.mouse.click(800, 450);
}

/** 读屏幕提示（可见性 + 文案）。 */
export function readPrompt(page) {
  return page.evaluate(() => {
    const el = document.getElementById('prompt');
    return {
      visible: !!el && el.classList.contains('is-visible'),
      text: document.getElementById('prompt-text')?.textContent || '',
    };
  });
}

/** 读 toast 文案。 */
export function readToast(page) {
  return page.evaluate(() => document.querySelector('#toast span')?.textContent || '');
}

/**
 * 轮询直到页面里的谓词成立。
 * 无头浏览器的帧率不稳定（引擎把每帧 dt 上限钳在 0.05s），
 * 所以等待一律用「等到状态成立」而不是固定时长。
 */
export async function waitFor(page, predicate, { timeout = 30000, label = '条件', arg } = {}) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(predicate, arg)) return true;
    if (Date.now() - t0 > timeout) throw new Error(`等待超时：${label}`);
    await sleep(150);
  }
}

/** 等显影流程结束（显影期间玩家被冻结）。 */
export async function waitDevelop(page) {
  await waitFor(page, () => window.__lf.player.frozen === true, { timeout: 6000, label: '快门' });
  await waitFor(page, () => window.__lf.player.frozen === false, { timeout: 40000, label: '显影' });
  await sleep(250);
}

/** 等传送面演出结束。 */
export async function waitPortal(page) {
  await sleep(400);
  await waitFor(page, () => !window.__lf.photos.portalInProgress, { timeout: 60000, label: '通道演出' });
  await sleep(250);
}

/** 等结算界面出现（章节完成或终局）。 */
export async function waitScreen(page) {
  await waitFor(
    page,
    () =>
      !document.getElementById('screen-ending')?.classList.contains('is-hidden') ||
      !document.getElementById('screen-chapter-complete')?.classList.contains('is-hidden'),
    { timeout: 60000, label: '结算界面' },
  );
  await sleep(600);
}

/** 结局界面 / 章节完成界面是否显示。 */
export function screens(page) {
  return page.evaluate(() => ({
    ending: !document.getElementById('screen-ending')?.classList.contains('is-hidden'),
    complete: !document.getElementById('screen-chapter-complete')?.classList.contains('is-hidden'),
  }));
}
