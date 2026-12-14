import * as T from 'three'
import {bake,box,dark,gold,group,milk,oval,red,teal,tube} from './model'

export function landscape(scene:T.Scene,index:number){
  let seed=27+index
  function rand(){seed=seed*16807%2147483647;return seed/2147483647}
  const stone=0xe7daca,green=[0x82c054,0x77bb68,0x4da877,0x318974]
  const fixed=group(scene),sky=group(scene),moving=group(scene)
  const spin:T.Group[]=[],float:T.Group[]=[]
  const skyColor=[0x59b9ee,0x69c9df,0x8baee9,0xf9ac83][index]
  scene.fog=new T.FogExp2(0xfff9ee,.014)
  const dome=new T.Mesh(new T.SphereGeometry(155,36,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{blue:{value:new T.Color(skyColor)}},
    vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 p;uniform vec3 blue;void main(){
      vec3 d=normalize(p);
      vec3 c=mix(vec3(.91,.965,.98),blue,smoothstep(-.23,.24,d.y));
      c=mix(c,vec3(.41,.75,.96),smoothstep(.15,.68,-d.y));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  }))
  scene.add(dome)
  scene.add(new T.HemisphereLight(0xfffaff,0xd2deff,1.75))
  const sun=new T.DirectionalLight(index===3?0xffd698:0xffefd6,2.04)
  sun.position.set(-17,27,13)
  sun.target.position.set(0,0,-7)
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-23,right:23,bottom:-22,top:22,far:90})
  sun.shadow.normalBias=.025;sun.shadow.bias=-.00018;sun.shadow.radius=3
  scene.add(sun,sun.target)
  for(let i=0;i<85;i++){
    const a=i*2.4,r=22+rand()*64
    const g=group(sky,r*Math.sin(a),i%4===0?3+rand()*11:-9-rand()*12,r*Math.cos(a)-8)
    for(let j=0;j<8;j++)oval(g,0xffffff,(j-4)*1.9,rand()*2,rand()*3,3.9,1.3+rand()*2,3,true)
  }
  function tree(p:T.Group,x:number,y:number,z:number,s:number){
    const g=group(p,x,y,z);g.scale.setScalar(s)
    tube(g,0x996347,0,.77,0,.095,.16,1.54,8)
    oval(g,green[3],0,1.85,0,.63,1.47,.63,true)
    oval(g,green[2],-.03,2.49,.02,.52,1.07,.52,true)
  }
  function rock(p:T.Group,x:number,y:number,z:number,w:number,d:number){
    const g=group(p,x,y,z)
    box(g,stone,0,-1.31,0,w-.24,2.3,d-.24,.16)
    box(g,0xfff7e7,0,-.26,0,w,.48,d,.12)
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      const radius=1.5+rand()*2.9
      oval(g,i%3?0xd8cabd:0xc8c0b8,Math.sin(a)*w*.31,-radius-1.15-rand()*.95,Math.cos(a)*d*.32,w*.22,radius,d*.23,true)
    }
    oval(g,0xccbbb1,0,-3.7,0,w*.45,3.9,d*.45,true)
    return g
  }
  function mill(p:T.Group,x:number,y:number,z:number,s:number){
    const g=group(p,x,y,z);g.scale.setScalar(s);g.rotation.y=-.33
    tube(g,milk,0,3,0,1.42,2.11,6)
    tube(g,red,0,6.94,0,.08,1.86,2.1)
    tube(g,0xb54731,0,5.93,0,1.85,1.85,.28)
    for(const i of [-1,1])box(g,teal,i*.73,2.7,1.57,.45,1,.2)
    const rotor=group(moving)
    g.updateWorldMatrix(true,false);rotor.position.copy(g.localToWorld(new T.Vector3(0,5,2.12)))
    rotor.scale.copy(g.getWorldScale(new T.Vector3()));rotor.rotation.y=-.33
    for(let i=0;i<4;i++){
      const blade=group(rotor);blade.rotation.z=i*Math.PI/2
      box(blade,0x805136,0,2.25,0,.158,4.65,.15)
      box(blade,milk,.56,2.92,0,.98,3.32,.09)
      box(blade,red,.56,4.26,.01,1,.33,.11)
      for(let j=0;j<5;j++)box(blade,0xbd9062,.55,1.27+j*.7,.062,1.13,.055,.05)
    }
    oval(rotor,gold,0,0,.14,.4)
    bake(rotor);spin.push(rotor)
  }
  for(let i=0;i<17;i++){
    const a=i*2.4,r=34+rand()*40
    const g=rock(sky,Math.sin(a)*r,-6+rand()*8,Math.cos(a)*r-9,9,9)
    tree(g,2,0,-2,2)
    if(i%3===0)mill(g,-1,0,0,1.2)
    else for(let j=0;j<4;j++)box(g,milk,j*1.7-3,0,0,1.6,5+rand()*15,3)
  }
  const wind=rock(fixed,13.2,1.1,-12.8,8,7)
  tree(wind,-2.8,0,1.1,1.1);tree(wind,2.3,0,1.6,.72)
  if(index===0)mill(wind,.1,0,0,1.06)
  if(index===1||index===3){
    const tower=group(wind)
    tower.scale.setScalar(index===3?1.12:.82)
    for(let i=0;i<6;i++)
      tube(tower,i%2?milk:red,0,.69+i*1.38,0,2-.155*(i+1),2-.155*i,1.38)
    tube(tower,dark,0,8.35,0,1.68,1.64,.22)
    tube(tower,gold,0,9.25,0,1,1,1.6)
    tube(tower,red,0,10.56,0,.06,1.58,1.18)
    for(let i=0;i<10;i++){
      const bar=group(tower);bar.rotation.y=i*Math.PI/5
      box(bar,dark,0,9.25,1,.12,1.7,.12)
      box(bar,dark,0,8.78,1.58,.07,.76,.07)
    }
    tube(tower,dark,0,9.12,0,1.63,1.63,.046)
    box(tower,teal,0,1.12,1.87,.95,2.24,.26,.09)
  }
  if(index===2){
    for(let i=0;i<3;i++)for(const z of [-1.8,1.8]){
      const x=(i-1)*2.74
      tube(wind,milk,x,3.7,z,.46,.58,7.4,10)
      for(const y of [.24,7.25])box(wind,stone,x,y,z,1.42,.48,1.42)
    }
    box(wind,milk,0,7.84,0,7.8,.78,5.4)
    box(wind,teal,0,8.31,0,8.12,.23,5.69)
  }
  const aqueduct=group(fixed,-21,0,-21)
  aqueduct.rotation.y=.65
  for(let i=-1;i<3;i++){
    box(aqueduct,milk,i*6,-2,0,1.55,13,2.8)
    box(aqueduct,stone,i*6,4.2,0,2,.6,3.1)
    if(i<2){
      box(aqueduct,milk,i*6+3,5,0,6.1,1.05,2.9)
      for(let j=0;j<12;j++){
        const arch=group(aqueduct,i*6+3,1.88,0)
        arch.rotation.z=(j+.5)*Math.PI/12
        box(arch,milk,2.65,0,0,1,.715,2.7)
      }
    }
  }
  for(const [x,y,z,s] of [[-12.8,7.4,-14,1],[8,9,-35,.59],[-28,10,13,.84],[25,6,19,1]]){
    const g=group(moving,x,y,z);float.push(g);g.scale.setScalar(s)
    const stripe=new T.SphereGeometry(1,24,16).toNonIndexed()
    const attr=stripe.attributes.position
    for(let j=0;j<attr.count;j++){
      const f=1+attr.getY(j)*.25
      attr.setXYZ(j,attr.getX(j)*f*1.86,attr.getY(j)*2.38,attr.getZ(j)*f*1.86)
    }
    const colors=new Float32Array(attr.count*3)
    for(let j=0;j<attr.count;j+=3){
      const angle=Math.atan2(attr.getZ(j)+attr.getZ(j+1)+attr.getZ(j+2),attr.getX(j)+attr.getX(j+1)+attr.getX(j+2))
      const c=new T.Color(Math.floor(angle*6/Math.PI)%2?milk:(s<.8?teal:red))
      for(let k=j;k<j+3;k++)c.toArray(colors,k*3)
    }
    stripe.setAttribute('color',new T.BufferAttribute(colors,3))
    const balloon=new T.Mesh(stripe,new T.MeshStandardMaterial({vertexColors:true}))
    g.add(balloon)
    tube(g,gold,0,-2.02,0,1,.53,.53)
    box(g,0xa65c33,0,-3.45,0,.9,.68,.87)
    for(const sign of [-1,1])tube(g,dark,sign*.35,-2.7,0,.033,.033,1.12)
    g.userData.y=y
  }
  function garden(g:T.Group,x:number,z:number,s:number){
    const bed=group(g,x,0,z);bed.scale.setScalar(s)
    for(let i=0;i<10;i++){
      oval(bed,green[i%4],rand()*2-1,rand()*.26,rand()*1.8-1,.48,.3+rand()*.58,.56,true)
    }
    for(let i=0;i<20;i++){
      const fx=rand()*3.7-1.85,fz=rand()*3.7-1.85,h=.21+rand()*.34
      tube(bed,teal,fx,h/2,fz,.017,.022,h,5)
      oval(bed,[gold,milk,red][i%3],fx,h,fz,.109,.108,.096,true)
    }
  }
  function flag(g:T.Group,x:number,z:number){
    tube(g,0x975533,x,1.19,z,.035,.066,2.48,8)
    oval(g,gold,x,2.5,z,.095)
    const cloth=group(g,x,2.15,z)
    for(let j=0;j<8;j++)box(cloth,red,.065+j*.12,Math.sin(j*.65)*.04,Math.sin(j*.8)*.085,.135,.52-j*.059,.078)
  }
  function island(x:number,y:number,z:number,w:number,d:number,start=false){
    const g=rock(fixed,x,y,z,w,d)
    for(let i=0;i<w;i+=2)for(let j=0;j<d;j+=2)
      box(g,[0xfff4dd,0xf9ecd8,0xfeeeda,0xfff4e2][Math.floor(rand()*4)],i-w/2+1,-.068,j-d/2+1,1.989,.14,1.989,.035)
    for(const sign of [-1,1]){
      const side=sign*(w/2-1.32)
      tree(g,side,0,start?1.1:-1.8,sign>0?1.22:.94)
      garden(g,side,start?1.1:-1.8,1.14)
      garden(g,side,start?-d/2+1:d/2-1,.68)
      if(start){
        for(let j=0;j<5;j++){
          box(g,stone,side+sign*.64,.39,-2+j*1.48,.5,.8,.54,.05)
          box(g,milk,side+sign*.64,.84,-2+j*1.48,.65,.16,.66,.04)
        }
        box(g,milk,side+sign*.64,.49,.96,.28,.35,6)
      }
      flag(g,sign*2.02,start?-d/2+.28:d/2-.28)
    }
    return g
  }
  function exit(x:number,y:number,z:number){
    const g=group(fixed,x,y,z)
    for(const s of [-1,1]){
      box(g,red,s*1.48,1.96,0,.53,3.96,.85,.08)
      box(g,0xc9321c,s*1.48,.22,0,.76,.46,1.1,.05)
      box(g,gold,s*1.48,3.43,0,.62,.19,.92)
    }
    box(g,red,0,4,0,3.58,.61,.91,.09)
    box(g,milk,0,4.4,0,3.88,.25,1.06,.045)
    const door=group(moving,x,y,z)
    box(door,teal,0,1.84,0,2.49,3.68,.25)
    for(let j=-3;j<=3;j++)box(door,0x216665,j*.34,1.84,.13,.037,3.68,.04)
    box(door,gold,0,1.75,.23,.69,.69,.16,.035).rotation.z=Math.PI/4
    const light=new T.Mesh(new T.PlaneGeometry(2.48,3.67),new T.MeshBasicMaterial({color:0xfffef5,side:T.DoubleSide}))
    light.position.set(x,y+1.83,z-.26);scene.add(light)
    return door
  }
  function finish(){
    bake(fixed);const far=bake(sky);far.castShadow=far.receiveShadow=false
    return (dt:number,time:number,camera:T.Camera)=>{
      dome.position.copy(camera.position)
      spin.forEach(r=>r.rotation.z+=.29*dt)
      float.forEach((g,i)=>g.position.y=g.userData.y+.48*Math.sin(time*.47+i))
    }
  }
  return {island,exit,finish,fixed}
}
