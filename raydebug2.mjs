import { chromium } from 'playwright';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--ignore-gpu-blocklist','--enable-webgl'] });
const page = await browser.newPage({ viewport:{width:1000,height:600} });
await page.goto('http://127.0.0.1:5173/', { waitUntil:'networkidle' });
await page.waitForTimeout(1200);
await page.click('#btn-start');
await page.waitForTimeout(1000);
console.log(JSON.stringify(await page.evaluate(() => {
  const w = window.__liminal.level.world;
  const V = w.bodies[0].position.constructor;
  function cast(a,b,opts){ const out=[]; w.raycastAll(new V(...a), new V(...b), opts, r=>out.push({d:+r.distance.toFixed(3),p:{x:+r.hitPointWorld.x.toFixed(2),y:+r.hitPointWorld.y.toFixed(2),z:+r.hitPointWorld.z.toFixed(2)},n:{x:+r.hitNormalWorld.x.toFixed(2),y:+r.hitNormalWorld.y.toFixed(2),z:+r.hitNormalWorld.z.toFixed(2)}})); return out; }
  const near = w.bodies.filter(b=>b.position.z>4.5).map(b=>({pos:[b.position.x,b.position.y,b.position.z], group:b.collisionFilterGroup, mask:b.collisionFilterMask, shapes:b.shapes.map(s=>({type:s.type,he:s.halfExtents?[s.halfExtents.x,s.halfExtents.y,s.halfExtents.z]:null}))}));
  return {
    down: cast([0,1.42,2.9],[0,-0.2,2.9], {collisionFilterMask:1}),
    downNoOpts: cast([0,1.42,2.9],[0,-0.2,2.9]),
    southNoOpts: cast([0,1.42,2.9],[-1.04,1.49,6.03]),
    southBack: cast([-1.04,1.49,6.03],[0,1.42,2.9]),
    fwd: cast([0,1.2,3.8],[0,1.2,5.5]),
    near,
    groups: [...new Set(w.bodies.map(b=>b.collisionFilterGroup+':'+b.collisionFilterMask))],
  };
}), null, 1));
await browser.close();
