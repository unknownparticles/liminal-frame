/**
 * Particle VFX System (three.quarks) for LIMINAL FRAME v4.
 * Procedural canvas sprite textures + matte clay / warm sunlit particles.
 */
import * as THREE from './vendor/three.module.js';
import {
  BatchedRenderer,
  ParticleSystem,
  ConstantValue,
  IntervalValue,
  ConstantColor,
  ColorRange,
  SphereEmitter,
  ConeEmitter,
  SizeOverLife,
  ColorOverLife,
  PiecewiseBezier,
  Bezier,
  Gradient,
  RenderMode,
  Vector4,
  ApplyForce,
  Vector3 as QVector3,
} from './vendor/three.quarks.esm.js';
import { PALETTE } from './palette.js';
import { matteMat } from './geometry.js';

function hexToV4(hex, a = 1) {
  const c = new THREE.Color(hex);
  return new Vector4(c.r, c.g, c.b, a);
}

function makeSpriteTex(drawFn, size = 64) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class VFXManager {
  constructor(scene) {
    this.scene = scene;
    this.batchRenderer = new BatchedRenderer();
    this.scene.add(this.batchRenderer);
    this.transient = [];
    this.persistent = [];

    this.texGlow = makeSpriteTex((ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });

    this.texDust = makeSpriteTex((ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.65, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });

    this.texChip = makeSpriteTex((ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(s * 0.2, s * 0.2, s * 0.6, s * 0.6, s * 0.14);
      ctx.fill();
    });
  }

  _spawnTransient(sys, pos, ttl = 1.6) {
    sys.emitter.position.copy(pos);
    this.scene.add(sys.emitter);
    this.batchRenderer.addSystem(sys);
    this.transient.push({ sys, ttl });
  }

  burstDust(pos, count = 24) {
    const sys = new ParticleSystem({
      duration: 0.2, looping: false,
      startLife: new IntervalValue(0.45, 0.95),
      startSpeed: new IntervalValue(1.0, 2.8),
      startSize: new IntervalValue(0.22, 0.55),
      startColor: new ColorRange(hexToV4(PALETTE.creamLight, 0.32), hexToV4(PALETTE.creamDark, 0.25)),
      worldSpace: true,
      emissionOverTime: new ConstantValue(0),
      emissionBursts: [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0.01, probability: 1 }],
      shape: new ConeEmitter({ radius: 0.6, angle: 1.25 }),
      material: new THREE.MeshBasicMaterial({ map: this.texDust, transparent: true, depthWrite: false }),
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.4, 0.9, 1.15, 1.3), 0]])),
        new ColorOverLife(new Gradient([[new THREE.Vector3(1, 1, 1), 0], [new THREE.Vector3(1, 1, 1), 1]], [[0.7, 0], [0, 1]])),
      ],
    });
    this._spawnTransient(sys, pos, 1.3);
  }

  burstCutDebris(pos, count = 28) {
    this.cutChips ??= [];
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mats = [
      matteMat(PALETTE.cuttableWall, { roughness: 0.95, flatShading: true }),
      matteMat(PALETTE.plinth, { roughness: 0.95, flatShading: true }),
    ];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mats[i % 2]);
      const size = 0.025 + Math.random() * 0.045;
      mesh.position.copy(pos).add(new THREE.Vector3(
        (Math.random()-0.5)*1.5, (Math.random()-0.5)*1.4, (Math.random()-0.5)*0.4
      ));
      mesh.scale.set(size*1.3, size*0.8, size);
      mesh.rotation.set(Math.random()*3, Math.random()*3, Math.random()*3);
      this.scene.add(mesh);
      this.cutChips.push({
        mesh, baseScale: mesh.scale.clone(), age: 0,
        life: 0.65 + Math.random()*0.45,
        vel: new THREE.Vector3((Math.random()-0.5)*2.4, -0.3+Math.random()*1.3, (Math.random()-0.5)*2.4),
        ground: pos.y,
      });
    }
    const dustPos = pos.clone();
    dustPos.y -= 0.8;
    this.burstDust(dustPos, 10);
  }

  burstSparkle(pos, colorHex = PALETTE.accentGold, count = 26) {
    const sys = new ParticleSystem({
      duration: 0.2, looping: false,
      startLife: new IntervalValue(0.5, 1.1),
      startSpeed: new IntervalValue(1.2, 3.6),
      startSize: new IntervalValue(0.12, 0.28),
      startColor: new ColorRange(hexToV4(colorHex, 1), hexToV4(0xfff7dc, 0.9)),
      worldSpace: true,
      emissionOverTime: new ConstantValue(0),
      emissionBursts: [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0.01, probability: 1 }],
      shape: new SphereEmitter({ radius: 0.35, thickness: 1 }),
      material: new THREE.MeshBasicMaterial({ map: this.texGlow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.8, 0.4, 0), 0]])),
      ],
    });
    this._spawnTransient(sys, pos, 1.4);
  }

  addAmbientMotes(centerPos) {
    const sys = new ParticleSystem({
      duration: 6, looping: true,
      startLife: new IntervalValue(3.5, 6.0),
      startSpeed: new IntervalValue(0.25, 0.7),
      startSize: new IntervalValue(0.08, 0.18),
      startColor: new ConstantColor(hexToV4(0xf8f3e8, 0.48)),
      worldSpace: true,
      emissionOverTime: new ConstantValue(8),
      shape: new SphereEmitter({ radius: 26, thickness: 1 }),
      material: new THREE.MeshBasicMaterial({ map: this.texGlow, transparent: true, depthWrite: false }),
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new ApplyForce(new QVector3(0.35, 0.06, 0.12), new ConstantValue(1)),
        new ColorOverLife(new Gradient([[new THREE.Vector3(1, 1, 1), 0], [new THREE.Vector3(1, 1, 1), 1]], [[0, 0], [0.5, 0.3], [0, 1]])),
      ],
    });
    sys.emitter.position.copy(centerPos);
    this.scene.add(sys.emitter);
    this.batchRenderer.addSystem(sys);
    this.persistent.push(sys);
  }

  clearCutDebris() {
    const geos = new Set();
    for (const c of this.cutChips || []) {
      this.scene.remove(c.mesh);
      geos.add(c.mesh.geometry);
    }
    for (const g of geos) g.dispose();
    this.cutChips = [];
  }

  update(dt) {
    if (this.cutChips) {
      for (let i=this.cutChips.length-1;i>=0;i--) {
        const c=this.cutChips[i];
        c.age+=dt;
        c.vel.y-=12*dt;
        c.mesh.position.addScaledVector(c.vel,dt);
        c.mesh.rotation.x+=dt*7;
        c.mesh.rotation.z+=dt*5;
        const fade=Math.min(1,Math.max(0,(c.life-c.age)/0.25));
        c.mesh.scale.copy(c.baseScale).multiplyScalar(fade);
        if(c.age>=c.life) {
          this.scene.remove(c.mesh);
          this.cutChips.splice(i,1);
        }
        if(c.age>=c.life && !this.cutChips.some(other=>other.mesh.geometry===c.mesh.geometry)) c.mesh.geometry.dispose();
      }
    }
    this.batchRenderer.update(dt);
    for (let i = this.transient.length - 1; i >= 0; i--) {
      this.transient[i].ttl -= dt;
      if (this.transient[i].ttl <= 0) {
        const { sys } = this.transient[i];
        this.batchRenderer.deleteSystem(sys);
        this.scene.remove(sys.emitter);
        this.transient.splice(i, 1);
      }
    }
  }
}
