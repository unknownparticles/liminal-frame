import { chromium } from 'playwright';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--ignore-gpu-blocklist','--enable-webgl'] });
const page = await browser.newPage({ viewport:{width:1000,height:600} });
await page.goto('http://127.0.0.1:5173/', { waitUntil:'networkidle' });
await page.waitForTimeout(1200);
await page.click('#btn-start');
await page.waitForTimeout(800);
const r = await page.evaluate(() => {
  const w = window.__liminal.level.world;
  const V = w.bodies[0].position.constructor;
  function cast(a,b,opts){ const out=[]; w.raycastAll(new V(...a), new V(...b), opts, r=>out.push({d:+r.distance.toFixed(3),p:[+r.hitPointWorld.x.toFixed(2),+r.hitPointWorld.y.toFixed(2),+r.hitPointWorld.z.toFixed(2)]})); return out; }
  return {
    down: cast([0,1.42,2.9],[0,-0.2,2.9],{collisionFilterMask:1}),
    south: cast([0,1.42,2.9],[-1.04,1.49,6.03]),
    southBack: cast([-1.04,1.49,6.03],[0,1.42,2.9]),
    southWallBodies: w.bodies.filter(b=>Math.abs(b.position.z-5.06)<0.01).map(b=>({pos:[b.position.x,b.position.y,b.position.z],he:[b.shapes[0].halfExtents.x,b.shapes[0].halfExtents.y,b.shapes[0].halfExtents.z],quat:[b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w],type:b.type,aabb:[b.aabb.lowerBound.z,b.aabb.upperBound.z]})),
  };
});
console.log(JSON.stringify(r,null,1));
await browser.close();
