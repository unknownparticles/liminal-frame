import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({viewport:{width:1024,height:640}})
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForFunction(()=>window.islands)
  for(const [width,height] of [[390,844],[768,960],[1440,900]]){
    await page.setViewportSize({width,height})
    await page.keyboard.press('e')
    await page.waitForFunction(()=>document.querySelector('#count').textContent==='12 / 12',null,{timeout:3000})
    await page.keyboard.press('e')
    const pixels=await page.evaluate(()=>{
      const c=document.querySelector('#print')
      const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data
      const colors=new Set()
      for(let j=0;j<rgba.length;j+=404)colors.add(rgba[j]*256+rgba[j+1])
      return colors.size
    })
    assert(pixels>40,'Blank photograph')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)
    await page.screenshot({path:'shots/isles-'+width+'.png'})
  }
  for(let i=0;i<4;i++){
    const result=await page.evaluate(i=>{
      const api=window.islands
      api.load(i)
      function advance(sec){
        for(let j=0;j<Math.round(sec*90);j++)api.simulate(1/90)
      }
      function key(code,seconds=0){
        window.dispatchEvent(new KeyboardEvent('keydown',{code}))
        advance(seconds)
        window.dispatchEvent(new KeyboardEvent('keyup',{code}))
        advance(.25)
      }
      function place(x,y,z){
        const [clientX,clientY]=api.screen(x,y,z)
        const canvas=document.querySelector('#game')
        // Use a real, onscreen pointer location for the projection.
        if(clientX<0||clientX>innerWidth||clientY<0||clientY>innerHeight)throw Error('Out of view')
        canvas.onpointerdown({pointerId:1,clientX,clientY})
        canvas.onpointerup({pointerId:1,button:0,clientX,clientY})
        advance(.1)
        key('KeyE')
      }
      advance(.4)
      if(i!==1){
        key('KeyE');key('KeyE')
        if(i===3)key('KeyQ')
        place(i===3?4:0,0,-5)
      }
      if(i===3){
        key('KeyD',.77)
        key('KeyW',2.8)
        key('KeyE')
        key('KeyS',1.42)
        place(4,.8,-11.67)
      }
      if(i===1){
        key('KeyE')
        place(0,.7,-4.7)
      }
      if(i%2){
        if(!api.state().open)return api.state()
        key('KeyD',.29)
        key('KeyW',i===1?2.14:2.1)
        key('KeyA',.29)
      }
      key('KeyW',4.45)
      return api.state()
    },i)
    console.log(i+1,result)
    assert(result.won,'Exit not reached')
  }
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
