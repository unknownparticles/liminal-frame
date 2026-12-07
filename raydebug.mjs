import { chromium } from 'playwright';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--ignore-gpu-blocklist','--enable-webgl'] });
const page = await browser.newPage({ viewport:{width:1200,height:700} });
await page.goto('http://127.0.0.1:5173/', { waitUntil:'networkidle' });
await page.waitForTimeout(1500);
await page.click('#btn-start');
await page.waitForTimeout(1500);
console.log(await page.evaluate(() => {
  const api = window.__liminal; const level = api.level; const w = level.world;
  const V = w.bodies[0].position.constructor;
  const from = new V(0,1.42,2.9), to = new V(-1.04,1.49,6.03);
  const hits = [];
  w.raycastAll(from,to,{collisionFilterMask:1, skipBackfaces:true}, (r)=>{ hits.push({d:r.distance, p:{x:r.hitPointWorld.x,y:r.hitPointWorld.y,z:r.hitPointWorld.z}, n:{x:r.hitNormalWorld.x,y:r.hitNormalWorld.y,z:r.hitNormalWorld.z}}); });
  const near = w.bodies.filter(b=>Math.abs(b.position.z-5.06)<0.5).map(b=>({mass:b.mass,pos:{x:b.position.x,y:b.position.y,z:b.position.z}, shapes:b.shapes.map(s=>s.halfExtents?{x:s.halfExtents.x,y:s.halfExtents.y,z:s.halfExtents.z}:s.type)}));
  const cam = api.player.camera;
  return { hits, nearCount: near.length, near: near.slice(0,6), camPos: {x:cam.position.x,y:cam.position.y,z:cam.position.z}, playerPos: api.player.body.position, camDist: api.player.currentDist, mode: api.player.mode, bodies: w.bodies.length };
}));
await page.screenshot({path:'/tmp/ray-room.png'});
await browser.close();
