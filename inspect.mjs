import { chromium } from 'playwright';
const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--ignore-gpu-blocklist','--enable-webgl'] });
const page = await browser.newPage({ viewport:{width:1600,height:900} });
await page.goto('http://127.0.0.1:5173/', { waitUntil:'networkidle' });
await page.waitForTimeout(2500);
console.log(await page.evaluate(() => {
  const t = document.getElementById('title-card');
  const cs = getComputedStyle(t);
  return { text: t.outerHTML, opacity: cs.opacity, visibility: cs.visibility, display: cs.display, zIndex: cs.zIndex, elements: [...document.querySelectorAll('*')].filter(e=>e.textContent?.trim()==='LIMINAL FRAME' ).map(e=>e.tagName+'.'+e.className) };
}));
await page.evaluate(() => { const t=document.getElementById('title-card'); t.style.display='none'; });
await page.waitForTimeout(500);
await page.screenshot({ path:'/tmp/lf-start2.png' });
await browser.close();
