/**
 * 自动化验证：把第二、三、四章从开局驱动到通关。
 *
 * 用法：
 *   node scripts/verify-chapters.mjs            # 验证 ch2 ch3 ch4
 *   node scripts/verify-chapters.mjs ch3        # 只验证某一章
 *
 * 截图写到 `shots/<章节 id>/`，不会覆盖第一章的截图。
 * 标注：[真实输入] = 真实键盘 / 鼠标事件；[调试接口] = window.__lf 的跳步接口。
 * 无头浏览器的帧率不稳定，所以等待一律「等到状态成立」而不是固定时长。
 */

import { join } from 'node:path';
import {
  aimAt,
  click,
  closePage,
  makeStep,
  openPage,
  readToast,
  screens,
  shotsDir,
  sleep,
  waitDevelop,
  waitFor,
  waitPortal,
  waitScreen,
} from './lib/harness.mjs';

const want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const chapters = want.length ? want : ['ch2', 'ch3', 'ch4'];

const RUNS = { ch2: runArchive, ch3: runHall, ch4: runFinale };

let page;
let errors;
const failures = [];

function expect(cond, message) {
  if (!cond) throw new Error(`断言失败：${message}`);
}

const info = () => page.evaluate(() => window.__lf.info());

async function shootAt(target, subjectText, { shot } = {}) {
  await page.keyboard.press('KeyE'); // [真实输入] 举起相机
  await sleep(700);
  const hit = await aimAt(page, target, (_p, prompt) => prompt.subject.includes(subjectText));
  expect(!!hit, `取景器没有对准主体「${subjectText}」`);
  if (shot) await page.screenshot({ path: shot });
  await sleep(250);
  await page.keyboard.press('KeyE'); // [真实输入] 拍照
  await sleep(200);
  await waitDevelop(page);
}

async function placeAt(target, promptText, { shot } = {}) {
  const hit = await aimAt(page, target, (_p, prompt) => prompt.visible && prompt.text.includes(promptText));
  expect(!!hit, `没能把准星对准放置点（期望提示「${promptText}」）`);
  if (shot) await page.screenshot({ path: shot });
  await page.keyboard.press('KeyG'); // [真实输入] 放置
  await sleep(1200);
  if (shot) await page.screenshot({ path: shot.replace('.png', '-opening.png') });
  await waitPortal(page);
}

async function start(id) {
  await page.evaluate((chapterId) => window.__lf.gotoId(chapterId), id); // [调试接口]
  await sleep(1500);
  const dir = shotsDir(id);
  await page.screenshot({ path: join(dir, '00-spawn.png') });
  return { dir, step: makeStep(page) };
}

async function useSwitch(target, label) {
  const hit = await aimAt(page, target, label);
  expect(!!hit, `没能把准星对准开关（期望提示「${label}」）`);
  await click(page);
  await sleep(600);
}

/* ------------------------------------------------------------------ */
/*  第二章：档案室                                                       */
/* ------------------------------------------------------------------ */

async function runArchive() {
  const { dir, step } = await start('ch2');

  await step('走向阅览桌', async () => {
    await page.evaluate(() => window.__lf.teleport(-3.6, 1.15, 1.5, Math.PI, -0.2));
    await sleep(800);
  });

  await step('拿起相机 [真实输入]', async () => {
    const hit = await aimAt(page, [-3.6, 0.9, 3.2], '拿起相机');
    expect(!!hit, '没能把准星对准桌上的相机');
    await click(page);
    await sleep(800);
  });
  expect((await info()).stage === 1, '拿到相机后应进入阶段 1');

  // 灯亮时拍 → 废片
  await step('灯亮时拍窗（应得到废片）', async () => {
    await page.evaluate(() => window.__lf.teleport(-3.5, 1.15, -1.8, 0, 0));
    await sleep(800);
    await shootAt([-3.5, 1.65, -4.5], '发现书架', { shot: join(dir, '01-window-lit.png') });
  });
  const blankToast = await readToast(page);
  console.log(`   toast：「${blankToast}」`);
  expect(blankToast.includes('太亮了'), '灯亮时拍照应提示「太亮了」');
  await page.screenshot({ path: join(dir, '02-blank-photo.png') });

  await step('废片贴不上墙', async () => {
    await page.evaluate(() => {
      window.__lf.select(0);
      window.__lf.teleport(5.0, 1.15, 0, -Math.PI / 2, -0.02);
    });
    await sleep(800);
    const hit = await aimAt(page, [5.95, 1.45, 0], (_p, prompt) => prompt.visible && prompt.text.includes('废片'));
    expect(!!hit, '废片对准胶带墙时应提示「废片」');
  });

  await step('关灯 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(0.5, 1.15, -3.3, 0, 0));
    await sleep(800);
    await useSwitch([0.5, 1.35, -4.48], '关灯');
    await sleep(1500);
  });
  expect(await page.evaluate(() => window.__lf.world.isLit === false), '灯应该是灭的');
  await page.screenshot({ path: join(dir, '03-lights-off.png') });

  await step('关灯后拍窗', async () => {
    await page.evaluate(() => window.__lf.teleport(-3.5, 1.15, -1.8, 0, 0));
    await sleep(800);
    await shootAt([-3.5, 1.65, -4.5], '发现书架', { shot: join(dir, '04-window-dark.png') });
  });
  expect((await info()).stage === 2, '书架照片显影后应进入阶段 2');

  await step('贴到 A 墙 [真实输入]', async () => {
    await page.evaluate(() => {
      const lf = window.__lf;
      lf.select(lf.photos.items.length - 1);
      lf.teleport(5.0, 1.15, 0, -Math.PI / 2, -0.02);
    });
    await sleep(800);
    await placeAt([5.95, 1.45, 0], '打开通道', { shot: join(dir, '05-wall-a.png') });
  });
  expect(await page.evaluate(() => window.__lf.world.surfaceA.isOpen()), '通道 A 应已打开');

  await step('走进第二间档案室', async () => {
    await page.evaluate(() => window.__lf.teleport(11.6, 1.15, 0, -Math.PI / 2, 0));
    await sleep(900);
  });
  expect((await info()).stage === 4, '进入第二间后应进入阶段 4');

  await step('第二间的灯开关（开 → 关）[真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(13.2, 1.15, -3.3, 0, 0));
    await sleep(800);
    // 两间房共用一组灯：第一间关灯后，这间的开关显示「开灯」。
    await useSwitch([13.2, 1.35, -4.48], '开灯');
    expect(await page.evaluate(() => window.__lf.world.isLit === true), '第二个开关应能开灯');
    await sleep(600);
    await useSwitch([13.2, 1.35, -4.48], '关灯');
    expect(await page.evaluate(() => window.__lf.world.isLit === false), '第二个开关应能关灯');
    await sleep(1500);
  });

  await step('拍下索引柜', async () => {
    await page.evaluate(() => window.__lf.teleport(16, 1.15, -1.8, 0, 0));
    await sleep(800);
    await shootAt([16, 1.65, -4.5], '发现索引柜', { shot: join(dir, '06-window-b.png') });
  });
  expect((await info()).stage === 5, '索引照片显影后应进入阶段 5');

  await step('贴到 B 墙 [真实输入]', async () => {
    await page.evaluate(() => {
      const lf = window.__lf;
      lf.select(lf.photos.items.length - 1);
      lf.teleport(17.2, 1.15, 0, -Math.PI / 2, -0.02);
    });
    await sleep(800);
    await placeAt([18.15, 1.45, 0], '打开通道', { shot: join(dir, '07-wall-b.png') });
  });
  expect(await page.evaluate(() => window.__lf.world.surfaceB.isOpen()), '通道 B 应已打开');

  await step('走到尽头', async () => {
    await page.evaluate(() => window.__lf.teleport(26.2, 1.15, 0, -Math.PI / 2, 0));
    await sleep(1500);
    await page.screenshot({ path: join(dir, '08-ending.png') });
    await waitScreen(page);
  });
  await page.screenshot({ path: join(dir, '09-complete.png') });
  const shown = await screens(page);
  expect(shown.complete, '第二章应显示章节完成界面');
  expect((await info()).exposures >= 2, '第二章应至少拍过两张照片');
}

/* ------------------------------------------------------------------ */
/*  第三章：沉没大厅                                                     */
/* ------------------------------------------------------------------ */

async function runHall() {
  const { dir, step } = await start('ch3');

  await step('把两个木箱叠到高台边 [调试接口摆位]', async () => {
    await page.evaluate(() => {
      const w = window.__lf.world;
      const put = (id, x, y, z) => {
        const p = w.props.find((prop) => prop.id === id);
        p.body.position.set(x, y, z);
        p.body.quaternion.set(0, 0, 0, 1);
        p.body.velocity.set(0, 0, 0);
        p.body.angularVelocity.set(0, 0, 0);
        p.body.wakeUp();
      };
      put('crate-a', 8.18, 0.42, -3.2);
      put('crate-b', 8.18, 1.24, -3.2);
    });
    await waitFor(page, () => window.__lf.world.stacked === true, { timeout: 8000, label: '木箱叠稳' });
    await sleep(1500);
  });
  const stack = await page.evaluate(() => {
    const w = window.__lf.world;
    return {
      stacked: w.stacked,
      a: w.props.find((p) => p.id === 'crate-a').body.position.y,
      b: w.props.find((p) => p.id === 'crate-b').body.position.y,
    };
  });
  console.log(`   叠放结果：stacked=${stack.stacked} a.y=${stack.a.toFixed(2)} b.y=${stack.b.toFixed(2)}`);
  expect(stack.stacked && stack.b > 1.1, '两个木箱应能稳定叠在一起');
  await page.screenshot({ path: join(dir, '01-crates.png') });

  await step('从箱子上跳上高台 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(8.18, 2.05, -3.2, -Math.PI / 2, 0));
    await waitFor(page, () => window.__lf.player.grounded === true, { timeout: 6000, label: '落到箱子上' });
    await click(page); // 让焦点回到画布
    await sleep(200);
    await page.keyboard.down('KeyW'); // [真实输入]
    await page.keyboard.press('Space'); // [真实输入]
    await waitFor(
      page,
      () => {
        const p = window.__lf.player.body.position;
        return p.x > 8.95 && p.y > 2.3 && window.__lf.player.grounded;
      },
      { timeout: 8000, label: '跳上高台' },
    ).catch(async (err) => {
      await page.keyboard.up('KeyW');
      throw err;
    });
    await page.keyboard.up('KeyW');
    await sleep(300);
  });
  const onLedge = (await info()).pos;
  console.log(`   跳跃结果：pos=(${onLedge.x.toFixed(2)}, ${onLedge.y.toFixed(2)}, ${onLedge.z.toFixed(2)})`);
  expect(onLedge.y > 2.3 && onLedge.x > 8.9, '应能从叠好的箱子上跳上高台');

  await step('拿起相机 [真实输入]', async () => {
    const hit = await aimAt(page, [10.9, 2.9, -3.9], '拿起相机');
    expect(!!hit, '没能把准星对准高台上的相机');
    await click(page);
    await sleep(800);
  });
  expect((await info()).stage === 1, '拿到相机后应进入阶段 1');

  await step('拍下镜子', async () => {
    await page.evaluate(() => window.__lf.teleport(2, 1.15, -1.6, 0, 0));
    await sleep(900);
    await shootAt([2, 1.7, -5.02], '发现干燥的大厅', { shot: join(dir, '02-mirror.png') });
  });
  expect((await info()).stage === 2, '大厅照片显影后应进入阶段 2');

  await step('等照片褪色（24 秒游戏时间）', async () => {
    await waitFor(page, () => window.__lf.world.fadedIds.size === 1, { timeout: 150000, label: '照片褪色' });
    await sleep(300);
  });
  const fadeToast = await readToast(page);
  console.log(`   toast：「${fadeToast}」`);
  expect(fadeToast.includes('褪色'), '褪色后应提示「照片褪色了」');
  await page.screenshot({ path: join(dir, '03-faded.png') });

  await step('褪色的照片贴不上墙', async () => {
    await page.evaluate(() => window.__lf.teleport(-6.8, 1.15, 0, Math.PI / 2, -0.02));
    await sleep(800);
    const hit = await aimAt(page, [-7.95, 1.45, 0], (_p, prompt) => prompt.visible && prompt.text.includes('褪色'));
    expect(!!hit, '褪色照片对准胶带墙时应提示「褪色」');
  });

  await step('重新拍一张', async () => {
    await page.evaluate(() => window.__lf.teleport(2, 1.15, -1.6, 0, 0));
    await sleep(900);
    await shootAt([2, 1.7, -5.02], '发现干燥的大厅', {});
  });

  await step('抢在褪色前贴到西墙 [真实输入]', async () => {
    await page.evaluate(() => {
      const lf = window.__lf;
      lf.select(lf.photos.items.length - 1);
      lf.teleport(-6.8, 1.15, 0, Math.PI / 2, -0.02);
    });
    await sleep(800);
    await placeAt([-7.95, 1.45, 0], '打开通道', { shot: join(dir, '04-wall.png') });
  });
  expect(await page.evaluate(() => window.__lf.world.surface.isOpen()), '通道应已打开');

  await step('走进通道到尽头', async () => {
    await page.evaluate(() => window.__lf.teleport(-10.5, 1.15, 0, Math.PI / 2, 0));
    await sleep(900);
    await page.evaluate(() => window.__lf.teleport(-16, 1.15, 0, Math.PI / 2, 0));
    await sleep(1500);
    await page.screenshot({ path: join(dir, '05-ending.png') });
    await waitScreen(page);
  });
  await page.screenshot({ path: join(dir, '06-complete.png') });
  const shown = await screens(page);
  expect(shown.complete, '第三章应显示章节完成界面');
}

/* ------------------------------------------------------------------ */
/*  第四章：最后一帧                                                     */
/* ------------------------------------------------------------------ */

async function runFinale() {
  const { dir, step } = await start('ch4');

  await step('拿起相机 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(3.82, 1.15, -2.75, 0, -0.2));
    await sleep(800);
    const hit = await aimAt(page, [3.82, 0.9, -4.31], '拿起相机');
    expect(!!hit, '没能把准星对准桌上的相机');
    await click(page);
    await sleep(800);
  });

  await step('打开南面的门 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(1.8, 1.15, 3.4, Math.PI, 0));
    await sleep(800);
    const hit = await aimAt(page, [1.8, 1.1, 5.08], '打开门');
    expect(!!hit, '没能把准星对准南面的门');
    await click(page);
    await sleep(1200);
  });
  expect(await page.evaluate(() => window.__lf.world.loopDoorOpen), '外门应已打开');
  await page.screenshot({ path: join(dir, '01-door.png') });

  await step('打开门厅里的红门 → 循环门传送 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.teleport(1.8, 1.15, 5.9, Math.PI, 0));
    await sleep(800);
    const hit = await aimAt(page, [1.8, 1.1, 6.78], '打开红门');
    expect(!!hit, '没能把准星对准门厅里的红门');
    await click(page);
    await waitFor(page, () => window.__lf.info().pos.x > 12.6, { timeout: 20000, label: '循环门传送' });
    await sleep(800);
  });
  const hall = await info();
  expect(hall.stage === 2 && hall.pos.x > 12.6, '循环门应把玩家送进楼梯大厅');
  await page.screenshot({ path: join(dir, '02-hall.png') });

  await step('上观测平台，用观测镜 [真实输入 + 调试接口对齐]', async () => {
    await page.evaluate(() => window.__lf.teleport(16.0, 1.9, 6.4, Math.PI, 0));
    await sleep(1200);
    const hit = await aimAt(page, [14.8, 2.93, 6.8], '使用观测镜');
    expect(!!hit, '没能把准星对准观测镜');
    await click(page);
    await sleep(1300);
    await page.screenshot({ path: join(dir, '03-sight.png') });
    await page.evaluate(() => window.__lf.formBridge()); // [调试接口]
    await sleep(1500);
  });
  expect(await page.evaluate(() => window.__lf.world.bridgeFormed), '桥应已成形');

  await step('上顶层平台，拍下镜子', async () => {
    await page.evaluate(() => window.__lf.teleport(23.7, 5.1, -1.6, 0, 0));
    await sleep(1000);
    await shootAt([23.75, 5.95, -2.93], '发现最后一帧', { shot: join(dir, '04-last-mirror.png') });
  });
  expect((await info()).stage === 5, '终帧照片显影后应进入阶段 5');

  await step('把终帧照片贴到红门上 [真实输入]', async () => {
    await page.evaluate(() => window.__lf.look(-Math.PI / 2, 0));
    await sleep(400);
    await placeAt([24.1, 5.75, -1.55], '贴到红门上', { shot: join(dir, '05-door.png') });
  });
  expect(await page.evaluate(() => window.__lf.world.exitOpened), '红门应已打开');

  await step('走进白光', async () => {
    await page.evaluate(() => window.__lf.teleport(25.4, 5.2, -1.55, -Math.PI / 2, 0));
    await sleep(1500);
    await page.screenshot({ path: join(dir, '06-ending.png') });
    await waitScreen(page);
  });
  await page.screenshot({ path: join(dir, '07-finale.png') });
  const shown = await screens(page);
  expect(shown.ending, '第四章应显示终局界面');
}

/* ------------------------------------------------------------------ */

try {
  ({ page, errors } = await openPage());
  const fps = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let n = 0;
        const t0 = performance.now();
        const tick = () => {
          n++;
          if (performance.now() - t0 > 2000) resolve(Math.round((n * 1000) / (performance.now() - t0)));
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  console.log(`· 无头浏览器帧率 ≈ ${fps} fps`);
  for (const id of chapters) {
    const run = RUNS[id];
    if (!run) throw new Error(`没有 ${id} 的验证流程`);
    console.log(`\n=== ${id} ===`);
    try {
      await run();
      console.log(`✓ ${id} 通过`);
    } catch (err) {
      failures.push(`${id}: ${err.message || err}`);
      console.error(`✗ ${id} 失败：${err.message || err}`);
      await page.screenshot({ path: join(shotsDir(id), 'zz-failure.png') }).catch(() => {});
    }
  }
  console.log('\n--- 页面错误 ---');
  console.log(errors.length ? errors.join('\n') : '(无)');
  if (errors.length) failures.push(`页面错误 ${errors.length} 条`);
  if (failures.length) {
    console.log('\n✗ 验证失败：\n  ' + failures.join('\n  '));
    process.exitCode = 1;
  } else {
    console.log('\n✓ 全部通过');
  }
} catch (err) {
  console.error('\n✗ 验证中断：', err.message || err);
  process.exitCode = 1;
} finally {
  await closePage();
}
