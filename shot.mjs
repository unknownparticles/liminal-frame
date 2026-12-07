import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist','--enable-webgl','--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', m => { if (m.type()!=='debug') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => logs.push(`[pageerror] ${e.stack || e.message}`));
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(3500);
await page.screenshot({ path: '/tmp/s1-start.png' });
await page.click('#btn-start');
await page.waitForTimeout(6500);
await page.screenshot({ path: '/tmp/s2-room.png' });
console.log('room:', JSON.stringify(await page.evaluate(()=>window.__liminal.info())));
// go to mirror
await page.evaluate(()=>{ window.__liminal.teleport(-2.5,1.05,1.1,0,0.02); });
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/s3-mirror.png' });
// take camera
await page.evaluate(()=>window.__liminal.takeCamera());
await page.waitForTimeout(800);
await page.evaluate(()=>window.__liminal.camera(true));
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/s4-viewfinder.png' });
console.log('vf:', JSON.stringify(await page.evaluate(()=>window.__liminal.info())));
// capture
await page.evaluate(()=>window.__liminal.shoot());
await page.waitForTimeout(450);
await page.screenshot({ path: '/tmp/s5-flash.png' });
await page.waitForTimeout(1400);
await page.screenshot({ path: '/tmp/s6-develop.png' });
await page.waitForTimeout(2600);
console.log('after capture:', JSON.stringify(await page.evaluate(()=>window.__liminal.info())));
// position at east wall aiming at the portal
await page.evaluate(()=>{ window.__liminal.teleport(4.6,1.05,0.5,-Math.PI/2,-0.05); });
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/s7-place-aim.png' });
console.log('aim:', JSON.stringify(await page.evaluate(()=>window.__liminal.info())));
await page.evaluate(()=>window.__liminal.place());
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/s8-portal.png' });
await page.waitForTimeout(2600);
await page.screenshot({ path: '/tmp/s9-portal-open.png' });
console.log('portal:', JSON.stringify(await page.evaluate(()=>window.__liminal.info())));
// corridor
await page.evaluate(()=>{ window.__liminal.teleport(8.4,1.05,0.5,-Math.PI/2,0.0); });
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/s10-corridor.png' });
// stair room overview
await page.evaluate(()=>{ window.__liminal.teleport(13.2,1.05,3.4,-1.9,0.05); });
await page.waitForTimeout(1200);
await page.screenshot({ path: '/tmp/s11-stairs.png' });
await page.evaluate(()=>{ window.__liminal.view(13.0,2.6,7.6, 18.8,2.3,-1.5); });
await page.waitForTimeout(1000);
await page.screenshot({ path: '/tmp/s12-stairview.png' });
console.log('LOGS:', logs.slice(0,40).join('\n'));
await browser.close();
