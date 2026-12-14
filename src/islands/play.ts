import './screen.css'
import * as T from 'three'
import {createIcons,createElement,ArrowBigUp,RotateCcw,Pause,RotateCw,X,Undo2,Camera,Focus,Hand,Box,ImagePlus,Volume2,VolumeX,Play,ArrowRight} from 'lucide'
import {AudioEngine} from '../audio'
import {traveler} from './model'
import {level,titles,V} from './puzzles'
import {narrator,postcard} from './story'

const byId=(id:string)=>document.getElementById(id)!
const canvas=byId('game') as HTMLCanvasElement,dialog=document.querySelector('dialog')!
const primary=byId('primary'),finder=byId('finder'),print=byId('print') as HTMLCanvasElement
createIcons({icons:{ArrowBigUp,RotateCcw,Pause,RotateCw,X,Undo2}})
const audio=new AudioEngine()
const story=narrator(audio)
let muted=localStorage.getItem('isle-mute')==='1'
function volume(){
  byId('sound').replaceChildren(createElement(muted?VolumeX:Volume2))
  byId('sound').title=muted?'打开声音':'静音'
  story.mute(muted)
}
function begin(){
  if(!audio.ctx){audio.init();volume()}
  story.unlock()
}
addEventListener('pointerdown',begin)
addEventListener('keydown',begin)
byId('sound').onclick=()=>{muted=!muted;localStorage.setItem('isle-mute',muted?'1':'0');volume()}
volume()
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false})
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
const camera=new T.PerspectiveCamera(56,1,.055,210)
function resize(){
  renderer.setPixelRatio(Math.min(1.65,devicePixelRatio))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
  camera.fov=camera.aspect<.85?76:55
  camera.updateProjectionMatrix()
}
resize();addEventListener('resize',resize)
const keys=new Set<string>(),stick=new T.Vector2()
const pos=new V(),v=new V(),ray=new T.Raycaster()
let yaw=0,pitch=.275,ground=true,coyote=0,buffer=0,camY=0,time=0,walk=0
let index=0,unlocked=Number(localStorage.getItem('isle-unlocked'))||0,won=false
let map:ReturnType<typeof level>,actor:ReturnType<typeof traveler>
let mode:'walk'|'frame'|'project'|'hold'='walk'
let preview=new T.Group(),removeCopy:(()=>void)|undefined
const selection=new T.Vector2(),target=new V(),origin=new V()
const ghost=new T.MeshStandardMaterial({color:0x40ffcb,transparent:true,opacity:.54,depthWrite:false})
let relative=0,edge=0,originalSize=0,valid=true,quarter=0,timeout=0
let returnYaw=0,returnPitch=0
const clamp=T.MathUtils.clamp
const flash=()=>byId('flash').animate([{opacity:.92},{opacity:0}],{duration:320})
function say(s:string){
  clearTimeout(timeout);byId('message').textContent=s
  timeout=window.setTimeout(()=>byId('message').textContent='',1850)
}
function respawn(){
  cancel()
  pos.set(0,0,5.1);v.set(0,0,0);camY=yaw=0;pitch=.275;ground=true;buffer=0
}
function load(i:number){
  if(map){
    map.scene.traverse(o=>{
      if(o instanceof T.Mesh){
        o.geometry.dispose()
        if(o.userData.postcard)o.material.map.dispose()
        if(!Array.isArray(o.material))o.material.dispose()
      }
      if(o instanceof T.DirectionalLight)o.shadow.dispose()
    })
    map.world.bodies.length=0
  }
  index=i;mode='walk';won=false;removeCopy=undefined
  map=level(i);actor=traveler(map.scene);preview=new T.Group()
  dialog.close();byId('num').textContent='0'+(i+1)
  document.querySelector('h1')!.textContent=titles[i]
  const image=byId('postcard') as HTMLImageElement
  image.src=postcard(i);image.alt=titles[i]
  dialog.querySelector('figcaption')!.textContent='0'+(i+1)+'  '+titles[i]
  story.enter(i)
  byId('message').textContent=''
  respawn();audio.setMusic('ch'+(index+1));flash()
}
function menu(win=false){
  freeLook=false
  if(document.pointerLockElement===canvas)document.exitPointerLock()
  won=win;keys.clear();stick.set(0,0)
  dialog.querySelector('h2')!.textContent=win?(index===3?'群岛已连成一片':'抵达彼岸'):'旅途暂停'
  if(!win)story.pause()
  if(win){
    story.complete(index===3)
    unlocked=Math.max(unlocked,Math.min(3,index+1))
    localStorage.setItem('isle-unlocked',String(unlocked));audio.ending()
  }
  byId('levels').replaceChildren(...titles.map((title,i)=>{
    const b=document.createElement('button')
    b.textContent='0'+(i+1);b.disabled=i>unlocked;b.title=title
    b.classList.toggle('selected',i===index);b.onclick=()=>load(i)
    return b
  }))
  byId('resume').replaceChildren(createElement(win?ArrowRight:Play),win?(index===3?'重新出发':titles[index+1]):'继续')
  dialog.showModal()
}
byId('resume').onclick=()=>won?load((index+1)%4):dialog.close()
dialog.oncancel=e=>{if(won)e.preventDefault()}
dialog.onclose=()=>{if(!dialog.open&&!won)story.resume()}
byId('pause').onclick=()=>menu()
byId('reset').onclick=()=>load(index)
function cancel(){
  if(mode==='frame'){yaw=returnYaw;pitch=returnPitch;follow()}
  if(mode==='hold')map.drop(origin,originalSize)
  if(mode==='project')preview.removeFromParent()
  mode='walk'
}
function undo(){
  if(removeCopy){removeCopy();removeCopy=undefined;preview.removeFromParent();audio.ui()}
}
byId('cancel').onclick=cancel
byId('undo').onclick=undo
function turn(){if(mode==='project'){quarter=(quarter+1)%4;audio.ui();aim()}}
byId('turn').onclick=turn
const project=(p:T.Vector3)=>{
  const ndc=p.clone().project(camera)
  return new T.Vector2((ndc.x+1)*innerWidth/2,(1-ndc.y)*innerHeight/2)
}
function frame(){
  const w=Math.min(innerWidth*.81,innerHeight*.59),h=w*.78
  const x=clamp(selection.x,w/2+5,innerWidth-w/2-5)-w/2
  const y=clamp(selection.y,h/2+5,innerHeight-h/2-5)-h/2
  Object.assign(finder.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
  const parts=map.planks.filter(m=>{
    const p=m.getWorldPosition(new V())
    if(p.clone().project(camera).z>1)return false
    const q=project(p)
    return q.x>=x&&q.x<=x+w&&q.y>=y&&q.y<=y+h
  })
  byId('count').textContent=parts.length+' / '+map.planks.length
  return {x,y,w,h,parts}
}
function capture(){
  const {x,y,w,h,parts}=frame()
  if(!parts.length){say('画面里没有木板');return}
  renderer.render(map.scene,camera)
  const r=renderer.getPixelRatio()
  print.width=w*r;print.height=h*r
  print.getContext('2d')!.drawImage(canvas,x*r,y*r,w*r,h*r,0,0,print.width,print.height)
  preview=new T.Group()
  for(const part of parts){
    const m=part.clone()
    m.position.copy(part.userData.center);m.userData.original=part.material
    m.material=ghost;m.castShadow=false;preview.add(m)
  }
  map.scene.add(preview);quarter=0;mode='project'
  yaw=returnYaw;pitch=returnPitch;follow()
  selection.copy(project(new V(pos.x,0,pos.z-8)))
  audio.shutter();flash();aim()
}
function aim(){
  ray.setFromCamera(new T.Vector2(selection.x/innerWidth*2-1,1-selection.y/innerHeight*2),camera)
  const {direction,origin:eye}=ray.ray
  if(mode==='project'){
    const distance=clamp(eye.y/Math.max(.05,-direction.y),2,32)
    target.copy(eye).addScaledVector(direction,distance);target.y=0
    if(Math.abs(target.z-map.anchor.z)<1.18)target.z=map.anchor.z
    if(Math.abs(target.x-map.anchor.x)<.58)target.x=map.anchor.x
    preview.position.copy(target)
    preview.rotation.y=map.source.rotation.y+quarter*Math.PI/2
    preview.updateMatrixWorld()
    valid=preview.children.every(m=>{
      const p=m.getWorldPosition(new V())
      return !(Math.abs(pos.x-p.x)<1.62&&Math.abs(pos.z-p.z)<.59&&p.y>pos.y+.1&&p.y<pos.y+2.35)
    })
    ghost.color.setHex(valid?0x28dba5:0xff4433)
  }else if(mode==='hold'){
    // The cube subtends a constant angle. Solve for the distance where its bottom touches the floor.
    let dist=clamp(eye.y/Math.max(.02,relative*.5-direction.y),.42/relative,3.65/relative)
    const pad=map.plate.clone(),padDistance=pad.distanceTo(eye)
    pad.y=relative*padDistance/2
    const snap=project(pad).distanceTo(selection)<Math.min(innerHeight,innerWidth)*.054
      &&pad.clone().project(camera).z<1
    if(snap)dist=clamp(pad.distanceTo(eye),.42/relative,3.65/relative)
    edge=relative*dist
    target.copy(eye).addScaledVector(direction,dist)
    target.y=Math.max(edge*.5,target.y)
    if(snap)target.set(pad.x,edge*.5,pad.z)
    map.block.position.copy(target);map.block.scale.setScalar(edge)
    valid=Math.hypot(pos.x-target.x,pos.z-target.z)>edge*.71+.38
  }
}
function nearBlock(){return map.weight&&map.block.position.distanceTo(pos)<4.6}
function action(){
  if(dialog.open)return
  if(mode==='frame'){capture();return}
  if(mode==='project'){
    aim()
    if(!valid){say('落点被挡住了');return}
    const along=Math.abs(Math.cos(preview.rotation.y))>.5
    const clears=preview.children.map(m=>{
      const part=m as T.Mesh
      part.material=part.userData.original;part.castShadow=true
      const p=part.getWorldPosition(new V())
      return map.solid(p.x,p.y,p.z,along?3:2/3,.44,along?2/3:3)
    })
    removeCopy=()=>clears.forEach(fn=>fn())
    mode='walk';audio.bridge();flash();return
  }
  if(mode==='hold'){
    aim()
    if(!valid){say('离自己太近了');return}
    map.drop(target,edge);audio.pickup();mode='walk'
    if(target.distanceTo(map.plate)<1.3&&edge<1.38)say('重量不足')
    return
  }
  if(nearBlock()){
    origin.copy(map.block.position);originalSize=map.size
    relative=originalSize/camera.position.distanceTo(origin)
    selection.copy(project(origin));map.lift();mode='hold';audio.pickup();aim()
  }else if(map.across&&!removeCopy){
    mode='frame';returnYaw=yaw;returnPitch=pitch
    const focus=map.source.position
    yaw=Math.atan2(pos.x-focus.x,pos.z-focus.z);pitch=index===2?.17:.32
    follow()
    selection.copy(project(focus));audio.ui()
  }
}
primary.onclick=action
let previous=''
function hud(){
  const state=mode==='walk'?(nearBlock()?'grab':map.across&&!removeCopy?'photo':''):mode
  if(previous!==state){
    previous=state
    primary.hidden=!state
    const labels={grab:[Hand,'拿起'],photo:[Camera,'取景'],frame:[Focus,'拍照'],project:[ImagePlus,'显影'],hold:[Box,'放下']} as const
    if(state){
      const [icon,text]=labels[state]
      primary.replaceChildren(createElement(icon),text)
    }
  }
  byId('turn').hidden=print.hidden=mode!=='project'
  byId('cancel').hidden=mode==='walk'
  byId('undo').hidden=!removeCopy||mode!=='walk'
  finder.hidden=mode!=='frame'
  if(mode==='frame')frame()
  if(mode==='hold')primary.lastChild!.textContent='放下  '+(edge/.84).toFixed(1)+'×'
}
function move(dt:number){
  const key=(k:string)=>Number(keys.has(k))
  const x=key('KeyD')-key('KeyA')+stick.x,z=key('KeyS')-key('KeyW')+stick.y
  const input=new V(x,0,z).clampLength(0,1).applyAxisAngle(new V(0,1,0),yaw)
  if(mode==='walk'){
    yaw+=(key('ArrowLeft')-key('ArrowRight'))*dt*1.85
    pitch=clamp(pitch+dt*(key('ArrowDown')-key('ArrowUp')),-.08,.98)
  }else{
    selection.x=clamp(selection.x+dt*370*(key('ArrowRight')-key('ArrowLeft')),0,innerWidth)
    selection.y=clamp(selection.y+dt*370*(key('ArrowDown')-key('ArrowUp')),0,innerHeight)
  }
  const speed=keys.has('ShiftLeft')?7:5.2
  v.x=T.MathUtils.damp(v.x,input.x*speed,ground?16:7,dt)
  v.z=T.MathUtils.damp(v.z,input.z*speed,ground?16:7,dt)
  coyote=ground?.11:coyote-dt
  if(buffer>0&&coyote>0){
    v.y=7.35;buffer=coyote=0;ground=false;audio.ui()
  }
  buffer-=dt
  const before=ground
  const boxes=map.active?[...map.floors,map.bounds]:map.floors
  function inside(b:T.Box3){
    return pos.x>b.min.x-.24&&pos.x<b.max.x+.24&&pos.z>b.min.z-.24&&pos.z<b.max.z+.24
  }
  for(const axis of ['x','z'] as const){
    const old=pos[axis];pos[axis]+=dt*v[axis]
    for(const b of boxes)if(inside(b)&&pos.y+1.97>b.min.y&&b.max.y>pos.y+(ground?.36:.013)){
      pos[axis]=old;v[axis]=0;break
    }
  }
  v.y-=21*dt
  const foot=pos.y
  pos.y+=v.y*dt;ground=false
  for(const b of boxes)if(inside(b)){
    if(v.y<=0&&foot+(before?.36:.015)>=b.max.y&&pos.y<=b.max.y){
      pos.y=b.max.y;ground=true;v.y=0
    }else if(v.y>0&&foot+1.97<=b.min.y&&pos.y+1.97>b.min.y){pos.y=b.min.y-1.97;v.y=0}
  }
  if(pos.y < -6){respawn();flash();story.cue(7)}
  if(removeCopy&&ground&&pos.z < -1.5&&pos.z > -8.6&&pos.x > -2)story.cue(5)
  actor.root.position.copy(pos)
  actor.animate(dt,time,v,ground,mode!=='walk',!before&&ground)
  if(ground){
    walk+=Math.hypot(v.x,v.z)*dt
    if(walk>1.58||!before){audio.footstep(!before);walk=0}
  }
  camY=T.MathUtils.damp(camY,Math.max(-1,pos.y),9,dt)
  follow()
  if(mode==='hold'||mode==='project')aim()
  if(Math.abs(pos.x-map.end.x)<1.23&&Math.abs(pos.z-map.end.z)<.68&&pos.y>=map.end.y-.03){
    if(map.open)menu(true)
    else{pos.z=map.end.z+.7;say('红色压盘还缺一点重量')}
  }
}
function follow(){
  const length=camera.aspect<.85?8.35:7.12
  const center=new V(pos.x,camY+1.94,pos.z)
  camera.rotation.set(-pitch,yaw,0,'YXZ')
  camera.position.copy(center).add(new V(0,.64,length).applyQuaternion(camera.quaternion))
  camera.updateMatrixWorld()
}
let drag:{x:number,y:number,id:number,moved:boolean}|undefined
const locked=()=>document.pointerLockElement===canvas
let freeLook=false
function useFreeLook(){freeLook=!dialog.open&&document.hasFocus()&&!locked()}
function look(dx:number,dy:number,orbit:boolean){
  if(mode==='walk'||orbit){
    yaw-=dx*.004;pitch=clamp(pitch+dy*.0035,-.08,.98)
  }else{
    selection.x=clamp(selection.x+dx,0,innerWidth)
    selection.y=clamp(selection.y+dy,0,innerHeight)
  }
}
document.addEventListener('pointerlockchange',()=>{drag=undefined;freeLook=false})
document.addEventListener('pointerlockerror',useFreeLook)
document.addEventListener('mousemove',e=>{
  if(!dialog.open&&(locked()||(freeLook&&e.target===canvas&&!drag)))
    look(e.movementX,e.movementY,!!(e.buttons&2))
})
document.addEventListener('mousedown',e=>{
  if(!locked()||dialog.open)return
  if(e.button===0)action()
})
canvas.onpointerdown=e=>{
  if(locked())return
  canvas.setPointerCapture(e.pointerId)
  drag={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false}
}
canvas.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(Math.abs(dx)+Math.abs(dy)>1)drag.moved=true
  look(dx,dy,e.buttons===2)
  drag.x=e.clientX;drag.y=e.clientY
}
canvas.onpointerup=e=>{
  if(drag&&!drag.moved&&e.button===0){
    if(freeLook&&e.pointerType==='mouse')action()
    else if(mode!=='walk'){selection.set(e.clientX,e.clientY);aim()}
    else if(e.pointerType==='mouse'){
      try { canvas.requestPointerLock()?.catch(useFreeLook) } catch { useFreeLook() }
    }else if(nearBlock()||map.across&&!removeCopy)action()
  }
  drag=undefined
}
canvas.onpointercancel=()=>drag=undefined
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{
  if(mode==='hold'||mode==='project')selection.y+=Math.sign(e.deltaY)*12
  else pitch=clamp(pitch+Math.sign(e.deltaY)*.06,-.08,.98)
}
const pad=byId('stick')
function joystick(e:PointerEvent){
  const b=pad.getBoundingClientRect()
  stick.set(e.clientX-b.x-b.width/2,e.clientY-b.y-b.height/2).divideScalar(32).clampLength(0,1)
  pad.firstElementChild!.setAttribute('style','transform:translate('+stick.x*30+'px,'+stick.y*30+'px)')
}
pad.onpointerdown=e=>{if(!pad.hasPointerCapture(e.pointerId)){pad.setPointerCapture(e.pointerId);joystick(e)}}
pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))joystick(e)}
function releaseStick(){stick.set(0,0);pad.firstElementChild!.removeAttribute('style')}
pad.onlostpointercapture=releaseStick
byId('jump').onpointerdown=()=>buffer=.16
addEventListener('keydown',e=>{
  if(dialog.open||e.metaKey||e.ctrlKey||e.altKey)return
  if(e.code==='Space')e.preventDefault()
  keys.add(e.code)
  if(e.repeat)return
  switch(e.code){
    case 'Space':buffer=.16;break
    case 'KeyE':action();break
    case 'KeyQ':turn();break
    case 'KeyZ':if(mode==='walk')undo();break
    case 'KeyR':load(index);break
    case 'Escape':
      if(locked()){document.exitPointerLock();break}
      if(freeLook){freeLook=false;break}
      e.preventDefault();if(mode==='walk')menu();else cancel();break
  }
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>{keys.clear();releaseStick();drag=undefined;freeLook=false})
load(0)
let previousTime=performance.now()
function simulate(dt:number){
  if(!dialog.open){
    time+=dt
    const open=map.open
    map.tick(dt,time,camera)
    if(open!==map.open){
      audio.door()
      if(map.open)story.cue(6)
    }
    move(dt)
  }
}
function loop(now:number){
  const dt=clamp((now-previousTime)/1000,.001,.06);previousTime=now
  if(!dialog.open){
    const steps=Math.ceil(dt*90)
    for(let i=0;i<steps;i++)simulate(dt/steps)
    hud();renderer.render(map.scene,camera)
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
if(import.meta.env.DEV)Object.assign(window,{islands:{load,simulate,
  screen:(x:number,y:number,z:number)=>project(new V(x,y,z)).toArray(),
  state:()=>({index,mode,pos:pos.toArray(),open:map.open,edge,block:map.block.position.toArray(),plate:project(map.plate).toArray(),target:target.toArray(),copy:!!removeCopy,won})}})
