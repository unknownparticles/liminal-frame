import * as T from 'three'
import * as C from 'cannon-es'
import {box,tube,bake,group,gold,red,dark,milk,teal} from './model'
import {landscape} from './scenery'
import {postcard} from './story'

export const titles=['风起栈桥','远近之间','逆光长阶','最后的航线']
export const V=T.Vector3
export function level(index:number){
  const scene=new T.Scene()
  const {island,fixed,exit,finish}=landscape(scene,index)
  const world=new C.World({gravity:new C.Vec3(0,-21,0)})
  const floors:T.Box3[]=[]
  function solid(x:number,y:number,z:number,w:number,h:number,d:number){
    const bounds=new T.Box3().setFromCenterAndSize(new V(x,y-h/2,z),new V(w,h,d))
    const body=new C.Body({position:new C.Vec3(x,y-h/2,z),shape:new C.Box(new C.Vec3(w/2,h/2,d/2))})
    world.addBody(body);floors.push(bounds)
    return ()=>{
      world.removeBody(body)
      floors.splice(floors.indexOf(bounds),1)
    }
  }
  const stairs=index===2,weight=index%2===1,across=index!==1
  const height=stairs?3.6:0, offset=index===3?4:0
  const end=new V(offset,height,across?-15:-8)
  island(0,0,5,12,12,true)
  solid(0,0,5,12,4,12)
  // Keep the fourth island's east approach clear for the rotated bridge.
  const side=index===3?-1:1
  const easel=group(fixed,side*4.25,0,2.1)
  easel.rotation.y=-side*.35
  for(const x of [-.72,.72])box(easel,0x965631,x,.64,0,.13,1.28,.15)
  box(easel,0x984a29,0,1.45,0,2.37,1.68,.16,.045)
  box(easel,milk,0,1.45,.084,2.3,1.61,.035)
  solid(easel.position.x,2.29,2.1,2.28,2.29,.65)
  const texture=new T.TextureLoader().load(postcard(index))
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  const image=new T.Mesh(new T.PlaneGeometry(2.12,1.414),new T.MeshBasicMaterial({map:texture}))
  image.position.copy(easel.localToWorld(new V(0,1.47,.106)))
  image.rotation.y=easel.rotation.y
  image.userData.postcard=true
  scene.add(image)
  island(end.x,height,end.z,12,12)
  solid(end.x,height,end.z,12,5,12)
  if(!across){
    box(fixed,milk,0,-.24,-1.5,12,.48,1)
    solid(0,0,-1.5,12,.48,1)
  }
  for(const s of [-1,1]){
    solid(s*5.32,.92,5.96,.58,1,6.3)
    solid(s*4.68,3.6,6.1,.85,3.6,.85)
    solid(offset+s*4.68,height+3.6,end.z-1.8,.85,3.6,.85)
    solid(offset+s*1.48,height+4,end.z,.56,4,.86)
  }
  const door=exit(end.x,height,end.z)
  const anchor=new V(offset,0,-5)
  const source=group(scene,-7.64,0,-5)
  const planks:T.Mesh[]=[]
  if(across){
    const n=12
    for(let i=0;i<n;i++){
      const h=stairs?.30*(i+1):.045
      const segment=group(source,0,h,4-(i+.5)*8/n)
      box(segment,[0xffba39,0xffad20,0xffc04d][i%3],0,-.119,0,3,.238,.646,.035)
      for(const s of [-1,1]){
        box(segment,0x985225,s*1.08,-.335,0,.28,.25,.68)
        tube(segment,0x8d5d39,s*1.25,.008,0,.052,.052,.018,8)
        if(i%3===0||i===11){
          box(segment,0xab602c,s*1.44,.25,0,.18,1.15,.18,.03)
          box(segment,milk,s*1.44,.66,0,.21,.14,.21,.015)
          box(segment,red,s*1.44,.82,0,.23,.19,.23,.03)
        }
      }
      if(i===0||i===11)box(segment,milk,0,.008,0,2.15,.016,.103)
      const mesh=bake(segment)
      mesh.userData.center=segment.position
      planks.push(mesh)
    }
    if(index===3)source.rotation.y=Math.PI/2
    source.updateMatrixWorld()
    for(const mesh of planks){
      const p=mesh.getWorldPosition(new V())
      solid(p.x,p.y,p.z,index===3?.67:3,.43,index===3?3:.67)
    }
  }
  const plate=new V(offset,0,index===1?-4.7:-11.67)
  const block=group(scene)
  const pad=group(scene,plate.x,0,plate.z)
  const start=new V(index===1?-.82:3.92,.42,index===1?2.9:-9.96)
  let size=.84, body:C.Body|undefined
  function drop(pos:T.Vector3,edge:number){
    if(body)world.removeBody(body)
    size=edge;block.scale.setScalar(size);block.position.copy(pos)
    body=new C.Body({mass:Math.pow(size,3),fixedRotation:true,position:new C.Vec3(pos.x,pos.y,pos.z),
      shape:new C.Box(new C.Vec3(size/2,size/2,size/2))})
    world.addBody(body)
  }
  function lift(){
    if(body)world.removeBody(body)
    body=undefined
  }
  const marks:T.Mesh[]=[]
  const ready=new T.MeshStandardMaterial({color:0x57ffb5,emissive:0x197555})
  const idle=new T.MeshStandardMaterial({color:milk})
  if(weight){
    if(index===3)start.x=2.1
    tube(fixed,dark,plate.x,.048,plate.z,1.42,1.49,.096,32)
    tube(pad,red,0,.126,0,1.22,1.26,.115,32)
    for(let i=0;i<12;i++){
      const tick=group(pad);tick.rotation.y=i*Math.PI/6
      marks.push(box(tick,milk,0,.191,1.07,.108,.022,.216))
    }
    box(pad,milk,0,.19,0,.58,.03,.58).rotation.y=Math.PI/4
    box(block,gold,0,0,0,1,1,1,.067)
    for(let i=0;i<6;i++){
      const face=group(block)
      if(i<4)face.rotation.y=i*Math.PI/2
      else face.rotation.x=i===4?Math.PI/2:-Math.PI/2
      box(face,0xed7815,0,0,.497,.8,.8,.02,.009)
      box(face,gold,0,0,.51,.69,.69,.015)
      box(face,milk,0,0,.53,.34,.34,.025).rotation.z=Math.PI/4
    }
    drop(start,size)
  }
  const animate=finish()
  const obstacle=new T.Box3()
  let pressed=false,progress=0
  return {scene,world,end,anchor,plate,source,planks,floors,weight,across,solid,drop,lift,block,
    get size(){return size},get active(){return !!body},get open(){return !weight||pressed},
    get bounds(){return obstacle.setFromCenterAndSize(block.position,new V(size,size,size))},
    tick(dt:number,time:number,camera:T.Camera){
      animate(dt,time,camera)
      world.step(1/90,dt,7)
      if(body){
        block.position.set(body.position.x,body.position.y,body.position.z)
        if(block.position.y < -9)drop(start,.84)
      }
      const p=block.position
      const centered=Math.hypot(p.x-plate.x,p.z-plate.z)<1.12
      const fraction=centered?Math.min(1,(block.scale.x/1.38)**3):0
      marks.forEach((m,i)=>m.material=i<Math.floor(fraction*12)?ready:idle)
      pressed=!!body&&fraction===1&&Math.abs(p.y-size/2)<.08
      pad.position.y=pressed?-.095:0
      progress=T.MathUtils.damp(progress,!weight||pressed?1:0,7,dt)
      door.scale.y=Math.max(.001,1-progress)
      door.position.y=height+3.68*progress
    }}
}
