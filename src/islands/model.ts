import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const red=0xee4226, gold=0xffb029, milk=0xfff9ea, dark=0x283c50, teal=0x148882
const materials = new Map<number,T.MeshStandardMaterial>()
const shapes = new Map<string,T.BufferGeometry>()
function geometry(id:string, create:()=>T.BufferGeometry){
  if (!shapes.has(id)) shapes.set(id,create())
  return shapes.get(id)!
}
export function group(parent:T.Object3D,x=0,y=0,z=0){
  const g=new T.Group()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}
export function piece(p:T.Object3D,geo:T.BufferGeometry,c:number,x:number,y:number,z:number){
  if(!materials.has(c)) materials.set(c,new T.MeshStandardMaterial({color:c,roughness:.85}))
  const m=new T.Mesh(geo,materials.get(c)!)
  m.position.set(x,y,z)
  m.castShadow=m.receiveShadow=true
  p.add(m)
  return m
}
export function box(p:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number,r=0){
  const geo=r?geometry([w,h,d,r].join(),()=>new RoundedBoxGeometry(w,h,d,2,r)):geometry('cube',()=>new T.BoxGeometry())
  const m=piece(p,geo,c,x,y,z)
  if(!r)m.scale.set(w,h,d)
  return m
}
export function oval(p:T.Object3D,c:number,x:number,y:number,z:number,w:number,h=w,d=w,facets=false){
  const m=piece(p,facets?geometry('rock',()=>new T.DodecahedronGeometry(1)):geometry('ball',()=>new T.SphereGeometry(1,24,16)),c,x,y,z)
  m.scale.set(w,h,d)
  return m
}
export function tube(p:T.Object3D,c:number,x:number,y:number,z:number,top:number,bottom:number,h:number,n=16){
  const m=piece(p,geometry('tube'+[top/bottom,n].join(),()=>new T.CylinderGeometry(top/bottom,1,1,n)),c,x,y,z)
  m.scale.set(bottom,h,bottom)
  return m
}
// Bake the non-moving scenery into a vertex-coloured mesh.
export function bake(root:T.Group){
  root.updateWorldMatrix(true,true)
  const inverse=root.matrixWorld.clone().invert()
  const parts:T.BufferGeometry[]=[]
  root.traverse(m=>{
    if(!(m instanceof T.Mesh))return
    const geo:T.BufferGeometry=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()
    geo.applyMatrix4(inverse.clone().multiply(m.matrixWorld))
    const colors=new Float32Array(geo.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3)m.material.color.toArray(colors,i)
    geo.setAttribute('color',new T.BufferAttribute(colors,3))
    geo.deleteAttribute('uv')
    parts.push(geo)
  })
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true}))
  mesh.castShadow=mesh.receiveShadow=true
  root.clear().add(mesh)
  return mesh
}

export function traveler(scene:T.Scene){
  const root=group(scene), hips=group(root,0,.66),body=group(hips),head=group(body,0,1.02)
  const white=0xfffdfa
  oval(body,white,0,.2,0,.43,.58,.36)
  oval(head,white,0,0,0,.5,.475,.48)
  for(const s of [-1,1])oval(head,dark,s*.145,.015,-.457,.038,.066,.024)
  oval(body,red,0,.597,0,.418,.142,.393)
  oval(body,0xff5827,0,.67,0,.398,.096,.38)
  oval(body,red,-.24,.62,.315,.13)
  const tails=[group(body,-.23,.63,.33),group(body,-.23,.6,.33)]
  tails.forEach((t,i)=>{
    box(t,red,0,0,.34-i*.11,.175,.065,.7-i*.22,.03)
    box(t,0xffb02e,0,0,.6-i*.22,.18,.068,.055,.02)
  })
  // A miniature leather camera satchel, with a recessed glass lens.
  for(const s of [-1,1])box(body,0x89442b,s*.22,.34,.258,.08,.39,.106,.035).rotation.z=s*.18
  box(body,0x713c2b,0,.18,.365,.58,.46,.29,.09)
  box(body,0xd17b39,0,.23,.408,.55,.32,.25,.063)
  box(body,dark,0,.2,.513,.48,.256,.09,.03)
  for(const [i,c] of [gold,dark,0x486d7b,0x132c40].entries())
    tube(body,c,0,.2,.565+i*.021,.147-.024*i,.147-.024*i,.048,24).rotation.x=Math.PI/2
  oval(body,milk,-.031,.236,.659,.019)
  box(body,gold,.155,.405,.4,.1,.055,.105,.02)
  const limbs=[-1,1].map(s=>{
    const leg=group(hips,.207*s,-.025), arm=group(body,.382*s,.443)
    oval(leg,white,0,-.244,0,.178,.35,.179)
    oval(leg,white,0,-.495,-.04,.184,.147,.224)
    oval(arm,white,.046*s,-.315,0,.148,.398,.156)
    oval(arm,white,.054*s,-.627,0,.157,.18,.163)
    return {s,arm,leg}
  })
  let phase=0,lean=0,squash=0
  return {root,animate(dt:number,t:number,v:T.Vector3,onGround:boolean,holding:boolean,landed:boolean){
    const speed=Math.min(1,Math.hypot(v.x,v.z)/4.8)
    phase+=dt*speed*10
    if(speed>.03)root.rotation.y+=Math.atan2(Math.sin(Math.atan2(-v.x,-v.z)-root.rotation.y),Math.cos(Math.atan2(-v.x,-v.z)-root.rotation.y))*(1-Math.exp(-14*dt))
    if(landed)squash=.22
    squash*=Math.exp(-10*dt)
    lean+=(-speed*.23-squash-lean)*(1-Math.exp(-9*dt))
    hips.position.y=.66+Math.abs(Math.sin(phase))*.086*speed-squash*.79
    body.rotation.x=lean;body.rotation.z=Math.sin(phase)*speed*.109
    head.rotation.z=-body.rotation.z*.72+.024*Math.sin(t*2)
    head.position.y=1.02+Math.sin(t*2.7)*.016
    for(const {s,arm,leg} of limbs){
      const stride=s*Math.sin(phase)*speed
      leg.rotation.x=onGround?stride*.78:s*.41+.2
      arm.rotation.x+=((holding?1.58:onGround?-stride*.74:.46)-arm.rotation.x)*(1-Math.exp(-14*dt))
      arm.rotation.z=s*(onGround?.13+.045*Math.cos(t*3):1.07)
    }
    tails.forEach((tail,i)=>tail.rotation.set(.53-speed*.52+.14*Math.sin(8*t+i),-.89+i*.39+.15*Math.sin(t*4),.3))
  }}
}
