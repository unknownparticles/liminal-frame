/**
 * 共享世界基类（WorldBase）
 * ---------------------------------------------------------------------------
 * 把第一章 level.ts 里的「通用搭建能力」抽出来：
 *   - 物理世界与材质初始化
 *   - 通用搭建辅助（addBox / addSign / addSconce / addColliderOnly …）
 *   - 道具工厂（木箱、木椅、书本…）
 *   - 可复用预制件（相机拾取物、可拍摄主体、传送面、观测镜、桥、出口门、
 *     循环门、氛围尘埃、灯光）
 *
 * 每个预制件都是参数化的，第一章直接用它们建关，所以第一章的画面与手感
 * 与重构前完全一致。
 */

import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterials, boxGeo, planeGeo, type Materials } from './materials';
import { dotTexture } from './textures';
import type {
  CameraPickup,
  Interactable,
  PhotoKind,
  PhotoSubject,
  PortalRegion,
  PortalSurface,
  Prop,
  SightDefinition,
} from './chapter';

const V = (x: number, y: number, z: number) => new CANNON.Vec3(x, y, z);

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 柔和的圆形光晕贴图（传送面打开时用）。 */
function haloTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 门动画。 */
export interface DoorAnim {
  pivot: THREE.Group;
  body: CANNON.Body | null;
  closed: number;
  open: number;
  target: number;
  speed: number;
  angle: number;
}

/** 灯光描述。 */
export type LightSpec =
  | {
      type: 'point';
      color: number;
      intensity: number;
      distance: number;
      decay?: number;
      position: [number, number, number];
      shadow?: boolean;
      flicker?: { base: number; seed: number };
    }
  | {
      type: 'spot';
      color: number;
      intensity: number;
      distance: number;
      angle: number;
      penumbra: number;
      decay?: number;
      position: [number, number, number];
      target: [number, number, number];
      shadow?: boolean;
      shadowMapSize?: number;
      shadowBias?: number;
      shadowNormalBias?: number;
      shadowNear?: number;
      shadowFar?: number;
      flicker?: { base: number; seed: number };
    }
  | { type: 'hemisphere'; sky: number; ground: number; intensity: number }
  | { type: 'ambient'; color: number; intensity: number };

/** 相机拾取物参数。 */
export interface CameraPickupOptions {
  id?: string;
  position: [number, number, number];
  rotationY?: number;
  label?: string;
  key?: string;
  /** 提示灯相对相机的偏移。 */
  glowOffset?: [number, number, number];
}

/** 可拍摄主体（镜子）参数。 */
export interface MirrorSubjectOptions {
  id: string;
  /** 镜面中心 [x, y, z]。 */
  center: [number, number, number];
  width: number;
  height: number;
  /** 框条厚度。 */
  thickness?: number;
  /** 框条进深。 */
  depth?: number;
  /** 铭牌。 */
  plaque?: { text: string; y: number; width?: number; height?: number; zOffset?: number };
  kind: PhotoKind;
  label: string;
  subjectText: string;
  captureHint: string;
  /** 玻璃上的灰尘斑点分布。 */
  smudges?: { count?: number; xSpread?: number; yMin?: number; ySpan?: number };
}

/** 传送面参数。 */
export interface PortalSurfaceOptions {
  id: string;
  accepts: PhotoKind[];
  /** 墙面中心 [x, y, z]。 */
  center: [number, number, number];
  /** 洞口宽度（沿 Z）。 */
  width: number;
  /** 洞口高度。 */
  height: number;
  /** 封堵条的厚度（视觉）。 */
  depth?: number;
  /** 封堵条数量。 */
  strips?: number;
  /** 朝向玩家一侧的法线。 */
  normal?: [number, number, number];
  /** 命中区域。 */
  region?: PortalRegion;
  /** 照片落点。 */
  landingPoint?: [number, number, number];
  landingWidth?: number;
  landingHeight?: number;
  /** 铜框相对墙面的偏移。 */
  frameOffset?: number;
  /** 通道打开后点亮的灯。 */
  lightPosition?: [number, number, number];
  /** 光环位置。 */
  ringPosition?: [number, number, number];
  /** 物理封堵体半尺寸。 */
  bodyHalf?: [number, number, number];
  prompt?: string;
  rejectPrompt?: string;
}

/** 观测镜参数。 */
export interface SightOptions {
  id?: string;
  /** 三脚架落脚点。 */
  anchor: [number, number, number];
  /** 镜筒位置。 */
  eye: [number, number, number];
  /** 观测目标。 */
  target: [number, number, number];
  label?: string;
  plaque?: { text: string; yOffset?: number; zOffset?: number; width?: number; height?: number };
  /** 提示灯强度。 */
  glowIntensity?: number;
}

/** 观测标记参数。 */
export interface SightMarkersOptions {
  a: [number, number, number];
  b: [number, number, number];
  /** 尖端相对标记的高度。 */
  tipOffset?: number;
  /** 标记下方的挂牌。 */
  tags?: [string, string];
}

/** 桥参数。 */
export interface BridgeOptions {
  a: [number, number, number];
  b: [number, number, number];
  /** 桥面宽度。 */
  width?: number;
  /** 碰撞体半宽（沿桥宽方向）。 */
  bodyHalfWidth?: number;
}

/** 出口门参数。 */
export interface ExitDoorOptions {
  /** 门中心 [x, y, z]（y 是门槛高度）。 */
  center: [number, number, number];
  /** 门扇宽度。 */
  width?: number;
  /** 门后白色房间的中心。 */
  voidCenter?: [number, number, number];
  /** 白色房间的尺寸。 */
  voidSize?: [number, number, number];
  interactableId?: string;
  label?: string;
  exitSign?: string;
}

/** 循环门参数。 */
export interface LoopDoorOptions {
  /** 外门铰链 [x, z]。 */
  hinge: [number, number];
  /** 内门铰链 [x, z]。 */
  hinge2: [number, number];
  /** 门宽。 */
  width?: number;
  /** 门厅范围。 */
  vestibule?: { min: [number, number, number]; max: [number, number, number] };
  interactableId?: string;
  interactableId2?: string;
  label?: string;
}

/** 尘埃分布区域。 */
export interface DustRegion {
  min: [number, number, number];
  max: [number, number, number];
  count: number;
}

/** 尘埃参数。 */
export interface DustOptions {
  regions: DustRegion[];
  size?: number;
  opacity?: number;
  color?: number;
}

export class WorldBase {
  readonly scene = new THREE.Scene();
  readonly world = new CANNON.World({ gravity: new CANNON.Vec3(0, -19.6, 0) });
  readonly group = new THREE.Group();
  readonly mats: Materials;
  readonly matStatic = new CANNON.Material('static');
  readonly matProp = new CANNON.Material('prop');
  readonly matPlayer = new CANNON.Material('player');

  props: Prop[] = [];
  propMeshes: THREE.Object3D[] = [];
  interactables: Interactable[] = [];
  placeableMeshes: THREE.Object3D[] = [];
  /** 相机拾取物（章节里有相机时存在）。 */
  cameraPickup?: CameraPickup;

  protected staticBoxes: THREE.Mesh<THREE.BoxGeometry, THREE.Material>[] = [];
  protected flickerLights: { light: THREE.Light; base: number; seed: number }[] = [];
  protected animatedProps: { mesh: THREE.Group; base: THREE.Vector3; phase: number; amp: number }[] = [];
  protected doors: DoorAnim[] = [];
  /** 预制件注册进来的每帧回调。 */
  protected tickers: ((dt: number, t: number) => void)[] = [];
  protected time = 0;

  constructor(opts: { background?: number; fog?: { color: number; density: number } } = {}) {
    this.mats = createMaterials();
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    (this.world.solver as CANNON.GSSolver).iterations = 14;
    this.world.allowSleep = true;
    this.world.defaultContactMaterial.friction = 0.4;
    this.world.defaultContactMaterial.restitution = 0;
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.matStatic, this.matProp, { friction: 0.55, restitution: 0.02 }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.matProp, this.matProp, { friction: 0.5, restitution: 0.02 }),
    );
    this.world.addContactMaterial(
      // The player controller already accelerates and brakes horizontal motion.
      new CANNON.ContactMaterial(this.matPlayer, this.matStatic, { friction: 0, restitution: 0 }),
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.matPlayer, this.matProp, { friction: 0, restitution: 0 }),
    );

    this.scene.background = new THREE.Color(opts.background ?? 0x0c0b0a);
    this.scene.fog = new THREE.FogExp2(opts.fog?.color ?? 0x6c6558, opts.fog?.density ?? 0.0125);
    this.scene.add(this.group);

    this.applyEnvironment();
  }

  /* ------------------------------------------------------------------ */
  /*  environment                                                        */
  /* ------------------------------------------------------------------ */

  /** 通用环境贴图：暖顶光 + 一侧冷光。 */
  protected applyEnvironment() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#d9cfbb');
    g.addColorStop(0.38, '#b7ad99');
    g.addColorStop(0.52, '#6c6457');
    g.addColorStop(0.72, '#3b352d');
    g.addColorStop(1, '#191612');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    // soft warm sources near the ceiling
    for (let i = 0; i < 5; i++) {
      const x = 90 + i * 215;
      const y = 120 + (i % 2) * 28;
      const rad = ctx.createRadialGradient(x, y, 4, x, y, 92);
      rad.addColorStop(0, 'rgba(255,224,175,0.85)');
      rad.addColorStop(1, 'rgba(255,224,175,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(x - 100, y - 100, 200, 200);
    }
    // a cool wash on one side
    const cool = ctx.createRadialGradient(860, 250, 10, 860, 250, 260);
    cool.addColorStop(0, 'rgba(170,205,210,0.28)');
    cool.addColorStop(1, 'rgba(170,205,210,0)');
    ctx.fillStyle = cool;
    ctx.fillRect(600, 0, 424, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.scene.environment = tex;
    this.scene.environmentIntensity = 0.48;
  }

  /* ------------------------------------------------------------------ */
  /*  通用搭建辅助                                                        */
  /* ------------------------------------------------------------------ */

  protected staticBody(shape: CANNON.Shape, x: number, y: number, z: number, rotY = 0) {
    const body = new CANNON.Body({ mass: 0, material: this.matStatic, shape });
    body.position.set(x, y, z);
    if (rotY) body.quaternion.setFromEuler(0, rotY, 0);
    body.aabbNeedsUpdate = true;
    body.updateAABB();
    this.world.addBody(body);
    return body;
  }

  protected addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    opts: {
      rotY?: number;
      tile?: number;
      collider?: boolean;
      cast?: boolean;
      receive?: boolean;
      placeable?: boolean;
      group?: THREE.Group;
      name?: string;
      movable?: boolean;
    } = {},
  ) {
    const mesh = new THREE.Mesh(boxGeo(w, h, d, opts.tile ?? 2.2), material);
    mesh.position.set(x, y, z);
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    mesh.castShadow = opts.cast ?? false;
    mesh.receiveShadow = opts.receive ?? true;
    if (opts.name) mesh.name = opts.name;
    (opts.group ?? this.group).add(mesh);
    if (!opts.movable && !material.transparent) this.staticBoxes.push(mesh);
    if (opts.collider !== false) {
      this.staticBody(new CANNON.Box(V(w / 2, h / 2, d / 2)), x, y, z, opts.rotY ?? 0);
    }
    if (opts.placeable !== false) {
      this.placeableMeshes.push(mesh);
    }
    return mesh;
  }

  protected batchStaticBoxes() {
    this.group.updateMatrixWorld(true);
    const batches = new Map<string, typeof this.staticBoxes>();
    for (const mesh of this.staticBoxes) {
      const { elements } = mesh.matrixWorld;
      const cell = Math.floor((elements[12] + 7) / 8);
      const key = `${cell}/${mesh.material.id}/${mesh.castShadow}/${mesh.receiveShadow}`;
      const batch = batches.get(key);
      if (batch) batch.push(mesh);
      else batches.set(key, [mesh]);
    }
    for (const meshes of batches.values()) {
      if (meshes.length < 2) continue;
      const parts = meshes.map(mesh => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
      const geometry = mergeGeometries(parts);
      for (const part of parts) part.dispose();
      if (!geometry) continue;
      const first = meshes[0];
      const merged = new THREE.Mesh(geometry, first.material);
      merged.castShadow = first.castShadow;
      merged.receiveShadow = first.receiveShadow;
      this.group.add(merged);
      // Keep the original surfaces as raycast targets for interaction and photographs.
      for (const mesh of meshes) mesh.visible = false;
    }
    this.staticBoxes.length = 0;
  }

  protected addColliderOnly(w: number, h: number, d: number, x: number, y: number, z: number) {
    return this.staticBody(new CANNON.Box(V(w / 2, h / 2, d / 2)), x, y, z);
  }

  protected addPlane(
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rotX: number,
    rotY: number,
    material: THREE.Material,
    tile = 2.2,
  ) {
    const mesh = new THREE.Mesh(planeGeo(w, h, tile), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, 0);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  protected textTexture(text: string, opts: { w?: number; h?: number; color?: string; bg?: string; size?: number; font?: string } = {}) {
    const w = opts.w ?? 512;
    const h = opts.h ?? 128;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    if (opts.bg) {
      ctx.fillStyle = opts.bg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = opts.color ?? '#e8dfcd';
    ctx.font = opts.font ?? `${opts.size ?? 46}px "SFMono-Regular", "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  protected addSign(
    texture: THREE.Texture,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    opts: { label?: string; emissive?: boolean; bg?: THREE.Material } = {},
  ) {
    const g = new THREE.Group();
    if (opts.bg) {
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.025), opts.bg);
      g.add(back);
    }
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
    );
    mesh.position.z = 0.016;
    g.add(mesh);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.group.add(g);
    return g;
  }

  protected addSconce(x: number, y: number, z: number, rotY: number, color = 0xffd3a0, intensity = 6) {
    const g = new THREE.Group();
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.16), this.mats.brass);
    bracket.position.z = 0.08;
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.22, 16, 1, true), this.mats.brass);
    shade.position.set(0, 0.05, 0.18);
    shade.rotation.x = Math.PI / 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), this.mats.lampWarm);
    bulb.position.set(0, 0.04, 0.24);
    g.add(bracket, shade, bulb);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.group.add(g);
    const light = new THREE.PointLight(color, intensity, 5, 1.8);
    light.position.set(x, y, z);
    this.group.add(light);
    return light;
  }

  /** 注册一个交互物，并把 userData 打到所有子网格上。 */
  protected registerInteractable(
    id: string,
    meshes: THREE.Object3D[],
    label: string,
    opts: { key?: string; enabled?: boolean } = {},
  ): Interactable {
    const interactable: Interactable = {
      id,
      meshes,
      label,
      key: opts.key ?? 'LMB',
      enabled: opts.enabled ?? true,
    };
    for (const root of meshes) {
      root.traverse((o) => {
        o.userData.interactable = interactable;
      });
    }
    this.interactables.push(interactable);
    return interactable;
  }

  getInteractable(id: string) {
    return this.interactables.find((i) => i.id === id);
  }

  /* ------------------------------------------------------------------ */
  /*  道具工厂                                                            */
  /* ------------------------------------------------------------------ */

  protected addProp(p: { mesh: THREE.Group; body: CANNON.Body; id: string; grabbable: boolean; mass: number; name: string }) {
    const prop: Prop = { ...p };
    (prop.mesh as THREE.Group).userData.prop = prop;
    prop.mesh.traverse((o) => (o.userData.prop = prop));
    this.props.push(prop);
    this.propMeshes.push(prop.mesh);
    this.placeableMeshes.push(prop.mesh);
    return prop;
  }

  /** 木箱。size = 边长（米）。 */
  protected createCrate(size: number, opts: { id?: string } = {}): Prop {
    const m = this.mats;
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), m.wood);
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);
    const frameMat = m.woodDark;
    const t = size * 0.07;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(t, size + 0.01, t), frameMat);
        post.position.set(sx * (size / 2 - t / 2), 0, sz * (size / 2 - t / 2));
        g.add(post);
      }
    }
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(size, t, t), frameMat);
        rail.position.set(0, sy * (size / 2 - t / 2), sz * (size / 2 - t / 2));
        g.add(rail);
      }
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(t, t, size), frameMat);
        rail.position.set(sx * (size / 2 - t / 2), sy * (size / 2 - t / 2), 0);
        g.add(rail);
      }
    }
    const body = new CANNON.Body({
      mass: size * 22,
      material: this.matProp,
      shape: new CANNON.Box(V(size / 2, size / 2, size / 2)),
      linearDamping: 0.22,
      angularDamping: 0.5,
    });
    body.sleepSpeedLimit = 0.2;
    body.sleepTimeLimit = 0.5;
    body.aabbNeedsUpdate = true;
    this.world.addBody(body);
    body.updateAABB();
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.group.add(g);
    return {
      mesh: g,
      body,
      id: opts.id ?? `crate-${size}`,
      grabbable: true,
      mass: size * 22,
      name: 'CRATE',
    };
  }

  /** 木椅。 */
  protected createChair(opts: { id?: string } = {}): Prop {
    const m = this.mats;
    const g = new THREE.Group();
    const bodyMat = m.wood;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.48), bodyMat);
    seat.castShadow = true;
    seat.receiveShadow = true;
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.07), bodyMat);
    back.position.set(0, 0.33, -0.205);
    back.castShadow = true;
    g.add(back);
    // back slats
    for (const sy of [0.18, 0.32, 0.46]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.02), m.woodDark);
      slat.position.set(0, sy, -0.245);
      g.add(slat);
    }
    for (const [lx, lz] of [
      [-0.21, -0.19],
      [0.21, -0.19],
      [-0.21, 0.19],
      [0.21, 0.19],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.055), m.woodDark);
      leg.position.set(lx, -0.25, lz);
      leg.castShadow = true;
      g.add(leg);
    }
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    const body = new CANNON.Body({ mass: 7, material: this.matProp, linearDamping: 0.25, angularDamping: 0.5 });
    body.addShape(new CANNON.Box(V(0.25, 0.035, 0.24)), new CANNON.Vec3(0, 0, 0));
    body.addShape(new CANNON.Box(V(0.25, 0.31, 0.035)), new CANNON.Vec3(0, 0.33, -0.205));
    body.addShape(new CANNON.Box(V(0.03, 0.22, 0.03)), new CANNON.Vec3(-0.21, -0.25, -0.19));
    body.addShape(new CANNON.Box(V(0.03, 0.22, 0.03)), new CANNON.Vec3(0.21, -0.25, -0.19));
    body.addShape(new CANNON.Box(V(0.03, 0.22, 0.03)), new CANNON.Vec3(-0.21, -0.25, 0.19));
    body.addShape(new CANNON.Box(V(0.03, 0.22, 0.03)), new CANNON.Vec3(0.21, -0.25, 0.19));
    body.sleepSpeedLimit = 0.15;
    body.sleepTimeLimit = 0.6;
    body.aabbNeedsUpdate = true;
    this.world.addBody(body);
    body.updateAABB();
    this.group.add(g);
    return { mesh: g, body, id: opts.id ?? 'chair', grabbable: true, mass: 7, name: 'WOODEN CHAIR' };
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：相机拾取物                                                   */
  /* ------------------------------------------------------------------ */

  protected createCameraPickup(opts: CameraPickupOptions): CameraPickup {
    const m = this.mats;
    const cam = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.16), m.black);
    body.position.y = 0.11;
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.04), m.iron);
    front.position.set(0, 0.11, 0.1);
    const lensBody = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.08, 18), m.black);
    lensBody.rotation.x = Math.PI / 2;
    lensBody.position.set(0, 0.11, 0.15);
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.01, 8, 20), m.brass);
    lensRing.rotation.y = 0;
    lensRing.position.set(0, 0.11, 0.19);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.282, 0.05, 0.05), m.lampRed);
    stripe.position.set(0, 0.2, 0.06);
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.05), m.cream);
    flash.position.set(0.07, 0.245, 0.05);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 26), m.woodDark);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0, 0, -0.02);
    cam.add(body, front, lensBody, lensRing, stripe, flash, strap);
    const [x, y, z] = opts.position;
    const ry = opts.rotationY ?? -0.5;
    cam.position.set(x, y, z);
    cam.rotation.set(0, ry, 0);
    this.group.add(cam);

    // subtle prompt glow
    const go = opts.glowOffset ?? [0, 0.27, 0.11];
    const glow = new THREE.PointLight(0xffca8c, 1.4, 1.6, 2);
    glow.position.set(x + go[0], y + go[1], z + go[2]);
    this.group.add(glow);
    this.flickerLights.push({ light: glow, base: 1.4, seed: 14.7 });

    // 看不见的抓手：让「拿起相机」不需要精确瞄准（相机本体只有二十多厘米）
    const grab = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.5, 0.72),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    grab.position.set(0, 0.2, 0);
    cam.add(grab);

    const interactable = this.registerInteractable(opts.id ?? 'camera', [cam], opts.label ?? '拿起相机');

    const base = cam.position.clone();
    this.tickers.push((_dt, t) => {
      if (!cam.visible) return;
      cam.position.y = base.y + Math.sin(t * 1.7) * 0.012;
      cam.rotation.y = ry + Math.sin(t * 0.5) * 0.06;
    });

    return {
      base,
      mesh: cam,
      take() {
        cam.visible = false;
        interactable.enabled = false;
        grab.raycast = () => {};
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：可拍摄主体（镜子）                                            */
  /* ------------------------------------------------------------------ */

  protected createMirrorSubject(opts: MirrorSubjectOptions): {
    group: THREE.Group;
    glass: THREE.Mesh;
    subject: PhotoSubject;
  } {
    const m = this.mats;
    const [cx, cy, z] = opts.center;
    const w = opts.width;
    const h = opts.height;
    const t = opts.thickness ?? 0.11;
    const d = opts.depth ?? 0.09;

    const g = new THREE.Group();
    const frameMat = m.brass;
    // frame bars
    const bars: [number, number, number, number, number, number][] = [
      [t, h, d, cx - w / 2, cy, z],
      [t, h, d, cx + w / 2, cy, z],
      [w + t, t, d, cx, cy + h / 2, z],
      [w + t, t * 0.8, d, cx, cy - h / 2, z],
    ];
    for (const [bw, bh, bd, x, y, zz] of bars) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), frameMat);
      bar.position.set(x, y, zz);
      bar.castShadow = true;
      g.add(bar);
    }
    // inner lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w - t, 0.035, 0.1), m.woodDark);
    lip.position.set(cx, cy + h / 2 - 0.06, z + 0.005);
    g.add(lip);
    this.group.add(g);

    // glass
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - t, h - t), m.glass);
    glass.position.set(cx, cy, z + 0.02);
    glass.material = m.glass.clone();
    const glassMat = glass.material as THREE.MeshPhysicalMaterial;
    glassMat.transmission = 0;
    glassMat.opacity = 0.14;
    glassMat.roughness = 0.12;
    glassMat.metalness = 0.35;
    glassMat.color = new THREE.Color(0xa8b8ac);
    this.group.add(glass);

    // smudges / dust specks on the glass
    const smudge = opts.smudges ?? {};
    const smudgeCount = smudge.count ?? 14;
    const smudgeSpread = smudge.xSpread ?? w - 0.42;
    const smudgeYMin = smudge.yMin ?? cy - h / 2 + 0.1;
    const smudgeYSpan = smudge.ySpan ?? h - 0.2;
    for (let i = 0; i < smudgeCount; i++) {
      const s = new THREE.Mesh(
        new THREE.CircleGeometry(0.012 + Math.random() * 0.03, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }),
      );
      s.position.set(
        cx + (Math.random() - 0.5) * smudgeSpread,
        smudgeYMin + Math.random() * smudgeYSpan,
        z + 0.025,
      );
      this.group.add(s);
    }

    if (opts.plaque) {
      const plaqueTex = this.textTexture(opts.plaque.text, {
        w: 512,
        h: 96,
        color: '#3c3325',
        bg: '#c7b58f',
        size: 34,
        font: '34px "Times New Roman", serif',
      });
      this.addSign(
        plaqueTex,
        opts.plaque.width ?? 0.42,
        opts.plaque.height ?? 0.08,
        cx,
        opts.plaque.y,
        z + (opts.plaque.zOffset ?? 0.09),
        0,
        { bg: m.brass },
      );
    }

    const subject: PhotoSubject = {
      id: opts.id,
      mesh: glass,
      kind: opts.kind,
      label: opts.label,
      subjectText: opts.subjectText,
      captureHint: opts.captureHint,
    };
    return { group: g, glass, subject };
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：传送面                                                       */
  /* ------------------------------------------------------------------ */

  protected createPortalSurface(opts: PortalSurfaceOptions): PortalSurface {
    const self = this;
    const m = this.mats;
    const [cx, cy, cz] = opts.center;
    const width = opts.width;
    const height = opts.height;
    const depth = opts.depth ?? 0.05;
    const stripCount = opts.strips ?? 12;
    const normal = new THREE.Vector3(...(opts.normal ?? [-1, 0, 0])).normalize();
    const stripW = width / stripCount;
    const plugMeshes: THREE.Mesh[] = [];
    const plugPivots: THREE.Group[] = [];
    const plugMats: THREE.MeshStandardMaterial[] = [];
    // 铰链轴：绕它转会把封堵条的下沿朝玩家一侧掀出去
    const hingeAxis = new THREE.Vector3().crossVectors(normal, new THREE.Vector3(0, 1, 0));
    if (hingeAxis.lengthSq() < 1e-4) hingeAxis.set(0, 0, 1);
    hingeAxis.normalize();

    for (let i = 0; i < stripCount; i++) {
      const z = cz - width / 2 + stripW * (i + 0.5);
      const geo = boxGeo(depth, height, stripW, 2.2);
      const mat = m.wall.clone();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.portalSurface = opts.id;
      mesh.userData.portalStrip = i;
      mesh.userData.basePos = new THREE.Vector3(cx, cy, z);
      // 支点放在上沿：打开时像墙纸一样从顶部掀开，而不是整块掉下来
      const pivot = new THREE.Group();
      pivot.position.set(cx, cy + height / 2, z);
      mesh.position.set(0, -height / 2, 0);
      pivot.add(mesh);
      this.group.add(pivot);
      plugMeshes.push(mesh);
      plugPivots.push(pivot);
      plugMats.push(mat);
      this.placeableMeshes.push(mesh);
    }

    const half = opts.bodyHalf ?? [0.1, height / 2, width / 2];
    let body: CANNON.Body | null = this.staticBody(new CANNON.Box(V(half[0], half[1], half[2])), cx, cy, cz);

    // reveal frame: thin brass threshold and a light that wakes up on opening
    const light = new THREE.PointLight(0xffc78f, 0, 7, 1.8);
    const lp = opts.lightPosition ?? [cx + 1.53, cy + 0.75, cz];
    light.position.set(lp[0], lp[1], lp[2]);
    this.group.add(light);

    const frame = new THREE.Group();
    const t = 0.055;
    const frameMat = m.brass;
    const fx = cx + (opts.frameOffset ?? -0.05);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.09, height, t), frameMat);
    left.position.set(fx, cy, cz - width / 2 - t / 2);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.09, height, t), frameMat);
    right.position.set(fx, cy, cz + width / 2 + t / 2);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.09, t, width + t * 2), frameMat);
    top.position.set(fx, cy + height / 2, cz);
    frame.add(left, right, top);
    frame.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = false;
    });
    this.group.add(frame);

    let opened = false;
    let openTime = 0;
    const rings: { mesh: THREE.Mesh; delay: number; grow: number }[] = [];
    let halo: THREE.Mesh | null = null;

    // 每条封堵条的节奏：从照片落点向外依次掀开（中间先开，两侧后开）
    const landingZ = (opts.landingPoint ?? [cx, cy, cz])[2];
    const halfSpan = Math.max(0.001, width / 2);
    const strips = plugMeshes.map((_mesh, i) => {
      const z = cz - width / 2 + stripW * (i + 0.5);
      const fromCentre = Math.min(1, Math.abs(z - landingZ) / halfSpan);
      return {
        pivot: plugPivots[i],
        mat: plugMats[i],
        baseY: cy + height / 2,
        baseZ: z,
        delay: fromCentre * 0.55 + Math.random() * 0.07,
        swing: 1.05 + Math.random() * 0.35,
        twist: (Math.random() - 0.5) * 0.4,
        done: false,
      };
    });
    const ringPoint = opts.ringPosition ?? [cx - 0.09, cy, cz];
    const facing = new THREE.Vector3(0, 0, 1);

    const landingPoint = opts.landingPoint ?? [
      cx + normal.x * 0.055,
      cy,
      cz + normal.z * 0.055,
    ];

    const surface: PortalSurface = {
      id: opts.id,
      accepts: opts.accepts,
      region: opts.region,
      landing: {
        point: landingPoint,
        normal: [normal.x, normal.y, normal.z],
        width: opts.landingWidth ?? width - 0.25,
        height: opts.landingHeight ?? height - 0.27,
      },
      isOpen: () => opened,
      open() {
        if (opened) return;
        opened = true;
        openTime = self.time;
        if (body) {
          self.world.removeBody(body);
          body = null;
        }
        for (const s of strips) {
          s.mat.transparent = true;
          s.mat.emissive.set(0xffb469);
          s.mat.emissiveIntensity = 0;
          s.mat.needsUpdate = true;
        }
        // 三道错开的光环
        const specs: [number, number, number, number][] = [
          [0, 9, 0.3, 0.335],
          [0.16, 6.5, 0.3, 0.322],
          [0.34, 4.2, 0.3, 0.312],
        ];
        for (const [delay, grow, inner, outer] of specs) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(inner, outer, 64),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color(0xffd9a0).multiplyScalar(2.2),
              transparent: true,
              opacity: 0,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          ring.position.set(ringPoint[0], ringPoint[1], ringPoint[2]);
          ring.quaternion.setFromUnitVectors(facing, normal);
          self.group.add(ring);
          rings.push({ mesh: ring, delay, grow });
        }
        // 从洞口里漫出来的一团光
        halo = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({
            map: haloTexture(),
            color: 0xffd9a0,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        halo.position.set(ringPoint[0], ringPoint[1], ringPoint[2]);
        halo.quaternion.setFromUnitVectors(facing, normal);
        self.group.add(halo);
      },
      prompt: opts.prompt,
      rejectPrompt: opts.rejectPrompt,
    };

    this.tickers.push((_dt, t) => {
      if (!opened) return;
      const openT = t - openTime;
      for (const s of strips) {
        if (s.done) continue;
        const local = openT - s.delay;
        // 预兆：松开之前先变暖、微微鼓起
        const warm = clamp01((local + 0.3) / 0.3);
        const k = clamp01(local / 0.95);
        if (k <= 0) {
          s.mat.emissiveIntensity = warm * 0.55;
          s.pivot.position.set(
            cx + normal.x * warm * 0.018,
            s.baseY,
            s.baseZ + normal.z * warm * 0.018,
          );
          continue;
        }
        // 掀开：绕上沿向外转，同时下沉、淡出
        const e = 1 - Math.pow(1 - k, 2.6);
        s.pivot.quaternion.setFromAxisAngle(hingeAxis, e * s.swing);
        s.pivot.rotateY(s.twist * e);
        s.pivot.position.set(
          cx + normal.x * (0.018 + e * 0.05),
          s.baseY - e * e * 0.16,
          s.baseZ + normal.z * (0.018 + e * 0.05),
        );
        s.mat.emissiveIntensity = (0.55 + 0.25 * warm) * (1 - k);
        s.mat.opacity = 1 - THREE.MathUtils.smoothstep(k, 0.15, 0.85);
        if (k >= 1) {
          s.done = true;
          s.pivot.visible = false;
        }
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        const k = clamp01((openT - r.delay) / 1.15);
        r.mesh.scale.setScalar(1 + (1 - Math.pow(1 - k, 2.2)) * r.grow);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.pow(1 - k, 1.6);
        if (k >= 1) {
          self.group.remove(r.mesh);
          r.mesh.geometry.dispose();
          (r.mesh.material as THREE.Material).dispose();
          rings.splice(i, 1);
        }
      }
      if (halo) {
        const k = clamp01(openT / 1.7);
        const size = (opts.landingWidth ?? width - 0.25) * (0.6 + 2.6 * (1 - Math.pow(1 - k, 2)));
        halo.scale.set(size, size * 1.15, 1);
        (halo.material as THREE.MeshBasicMaterial).opacity = 0.5 * Math.pow(1 - k, 1.5);
        if (k >= 1) {
          self.group.remove(halo);
          halo.geometry.dispose();
          const mat = halo.material as THREE.MeshBasicMaterial;
          mat.map?.dispose();
          mat.dispose();
          halo = null;
        }
      }
      // 灯是「醒过来」的，不是一帧跳亮
      const ramp = 1 - Math.pow(1 - clamp01(openT / 0.55), 3);
      const settle = Math.max(0.2, 1 - Math.max(0, openT - 0.55) * 0.25);
      light.intensity = 9 * ramp * settle + Math.sin(t * 3) * 0.4 * ramp;
    });

    return surface;
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：观测镜 + 标记 + 桥                                            */
  /* ------------------------------------------------------------------ */

  protected createSight(opts: SightOptions): {
    definition: SightDefinition;
    group: THREE.Group;
  } {
    const m = this.mats;
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.12, 18), m.iron);
    base.position.set(0, 0.06, 0);
    g.add(base);
    // three legs
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 1.7, 6), m.brass);
      leg.position.set(Math.cos(a) * 0.22, 0.9, Math.sin(a) * 0.22);
      leg.rotation.z = Math.cos(a) * 0.16;
      leg.rotation.x = -Math.sin(a) * 0.16;
      g.add(leg);
    }
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.55, 10), m.brass);
    post.position.set(0, 1.03, 0);
    g.add(post);
    // sight body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.62), m.iron);
    body.position.set(0, 1.78, 0);
    g.add(body);
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 16), m.black);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(0, 1.8, 0.33);
    g.add(eye);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.14, 18), m.brass);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 1.78, -0.38);
    g.add(lens);
    const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.062, 18), m.lampCool);
    lensGlass.position.set(0, 1.78, -0.451);
    lensGlass.rotation.y = Math.PI;
    g.add(lensGlass);
    // sight tube pointing at the stairs
    const dir = new THREE.Vector3(
      opts.target[0] - opts.eye[0],
      opts.target[1] - opts.eye[1],
      opts.target[2] - opts.eye[2],
    );
    g.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI;
    g.position.set(opts.anchor[0], opts.anchor[1], opts.anchor[2]);
    this.group.add(g);

    const plaque = opts.plaque;
    if (plaque) {
      const plaqueTex = this.textTexture(plaque.text, {
        w: 768,
        h: 96,
        color: '#3c3325',
        bg: '#c7b58f',
        size: 28,
      });
      this.addSign(
        plaqueTex,
        plaque.width ?? 0.62,
        plaque.height ?? 0.08,
        opts.anchor[0],
        opts.anchor[1] + (plaque.yOffset ?? 1.28),
        opts.anchor[2] + (plaque.zOffset ?? 0.26),
        0.0,
        { bg: m.brass },
      );
    }
    // small lamp on sight to make it discoverable
    const glow = new THREE.PointLight(0xffd7a0, opts.glowIntensity ?? 2.4, 2.6, 2);
    glow.position.set(opts.anchor[0], opts.anchor[1] + 1.8, opts.anchor[2] + 0.4);
    this.group.add(glow);
    this.flickerLights.push({ light: glow, base: opts.glowIntensity ?? 2.4, seed: 30.2 });

    const interactable = this.registerInteractable(
      opts.id ?? 'sight',
      [g],
      opts.label ?? '使用观测镜',
    );

    const definition: SightDefinition = {
      anchor: opts.anchor,
      pos: opts.eye,
      target: opts.target,
      markerTips: [],
      interactableId: interactable.id,
    };
    return { definition, group: g };
  }

  protected createSightMarkers(opts: SightMarkersOptions): {
    markerA: THREE.Mesh;
    markerB: THREE.Mesh;
    tips: THREE.Mesh[];
  } {
    const m = this.mats;
    const markerGeo = new THREE.CylinderGeometry(0.022, 0.03, 0.35, 8);
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xc9a46a,
      metalness: 0.9,
      roughness: 0.3,
      emissive: 0x3a2208,
      emissiveIntensity: 0.4,
    });
    const markerA = new THREE.Mesh(markerGeo, markerMat);
    markerA.position.set(opts.a[0], opts.a[1], opts.a[2]);
    const markerB = new THREE.Mesh(markerGeo, markerMat);
    markerB.position.set(opts.b[0], opts.b[1], opts.b[2]);
    this.group.add(markerA, markerB);
    const tips: THREE.Mesh[] = [];
    const tipOffset = opts.tipOffset ?? 0.18;
    for (const pos of [markerA, markerB]) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), m.lampWarm);
      tip.position.copy(pos.position).add(new THREE.Vector3(0, tipOffset, 0));
      this.group.add(tip);
      tips.push(tip);
    }
    if (opts.tags) {
      const [tagA, tagB] = opts.tags;
      const texA = this.textTexture(tagA, { w: 64, h: 64, color: '#20180e', bg: '#c9a46a', size: 40 });
      const texB = this.textTexture(tagB, { w: 64, h: 64, color: '#20180e', bg: '#c9a46a', size: 40 });
      this.addSign(texA, 0.1, 0.1, opts.a[0], opts.a[1] - 0.205, opts.a[2] + 0.08, 0);
      this.addSign(texB, 0.1, 0.1, opts.b[0], opts.b[1] - 0.205, opts.b[2] + 0.08, 0);
    }
    // marker tips pulse
    this.tickers.push((_dt, t) => {
      const pulse = 0.55 + Math.sin(t * 2.6) * 0.45;
      for (const tip of tips) {
        (tip.material as THREE.MeshBasicMaterial).opacity = 1;
        tip.scale.setScalar(0.9 + pulse * 0.25);
      }
    });
    return { markerA, markerB, tips };
  }

  protected createBridge(opts: BridgeOptions): {
    group: THREE.Group;
    formed: boolean;
    form(): boolean;
    /** 预览：按对齐进度（0..1）让踏步从两段楼梯的端头伸出来、彼此靠拢。 */
    preview(progress: number): void;
  } {
    const a = new THREE.Vector3(...opts.a);
    const b = new THREE.Vector3(...opts.b);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const len = a.distanceTo(b);
    const angle = Math.atan2(-(b.z - a.z), b.x - a.x);
    const width = opts.width ?? 1.25;
    const g = new THREE.Group();

    // 缺口用「楼梯踏步」补上：和楼梯同一种混凝土 + 铜包边。
    // 预览时踏步从两段楼梯的端头伸出来、彼此靠拢，对齐后接成一段完整的楼梯——
    // 不是凭空长出一块块木板。
    const count = Math.max(6, Math.min(12, Math.round(len / 0.36)));
    const step = len / count;
    const treadGeo = new THREE.BoxGeometry(step * 0.96, 0.16, width);
    const noseGeo = new THREE.BoxGeometry(0.03, 0.022, width);
    interface Tread {
      group: THREE.Group;
      mat: THREE.MeshStandardMaterial;
      noseMat: THREE.MeshStandardMaterial;
      homeX: number;
      fromX: number;
      edge: number;
    }
    const treads: Tread[] = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xc9bfae,
        roughness: 0.86,
        metalness: 0.02,
        emissive: 0x8a5a2a,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0,
      });
      const noseMat = this.mats.brass.clone();
      noseMat.transparent = true;
      noseMat.opacity = 0;
      const stepGroup = new THREE.Group();
      const tread = new THREE.Mesh(treadGeo, mat);
      tread.receiveShadow = true;
      const nose = new THREE.Mesh(noseGeo, noseMat);
      nose.position.set(-step / 2 + 0.015, 0.091, 0);
      stepGroup.add(tread, nose);
      const homeX = -len / 2 + step * (i + 0.5);
      const fromLeft = i < count / 2;
      stepGroup.position.set(homeX, -0.08, 0);
      g.add(stepGroup);
      treads.push({
        group: stepGroup,
        mat,
        noseMat,
        homeX,
        fromX: fromLeft ? -len / 2 : len / 2,
        edge: Math.min(i, count - 1 - i) / Math.max(1, (count - 1) / 2),
      });
    }

    const edgeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd9a0).multiplyScalar(1.8),
      transparent: true,
      opacity: 0,
    });
    for (const s of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.025), edgeMat);
      edge.position.set(0, 0.018, s * (width / 2 - 0.005));
      g.add(edge);
    }
    // 两段楼梯互相「够」着对方的那道光线：进度越高越亮
    const threadMat = new THREE.MeshBasicMaterial({
      color: 0xffe2b0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const thread = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.07), threadMat);
    thread.rotation.x = -Math.PI / 2;
    thread.position.y = 0.03;
    g.add(thread);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(len, 1.4),
      new THREE.MeshBasicMaterial({
        color: 0xffd9a0,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.14;
    g.add(glow);
    g.position.copy(mid);
    g.rotation.y = angle;
    g.visible = false;
    this.group.add(g);

    let formed = false;
    let formTime = 0;
    let progress = 0;
    let settled = false;
    let bridgeBody: CANNON.Body | null = null;

    const form = () => {
      if (formed) return false;
      formed = true;
      formTime = this.time;
      progress = 1;
      g.visible = true;
      const body = new CANNON.Body({
        mass: 0,
        material: this.matStatic,
        shape: new CANNON.Box(V(len / 2, 0.06, opts.bodyHalfWidth ?? width / 2 + 0.005)),
      });
      body.position.set(mid.x, a.y - 0.06, mid.z);
      body.quaternion.setFromEuler(0, angle, 0);
      body.aabbNeedsUpdate = true;
      body.updateAABB();
      this.world.addBody(body);
      bridgeBody = body;
      return true;
    };

    const preview = (value: number) => {
      if (formed) return;
      progress = clamp01(value);
    };

    this.tickers.push((_dt, t) => {
      if (!formed) {
        g.visible = progress > 0.002;
        if (!g.visible) return;
        for (const tr of treads) {
          const local = clamp01((progress - tr.edge * 0.6) / 0.4);
          const e = 1 - Math.pow(1 - local, 3);
          tr.mat.opacity = e;
          tr.noseMat.opacity = e;
          tr.mat.emissiveIntensity = 0.45 * (1 - e) + 0.04;
          // 从楼梯端头「伸」出来：越靠近中间，越晚出发
          tr.group.position.x = tr.fromX + (tr.homeX - tr.fromX) * e;
          tr.group.position.y = -0.08 + (1 - e) * 0.06;
        }
        edgeMat.opacity = 0.45 * progress;
        threadMat.opacity = 0.5 * progress * (1 - 0.4 * progress);
        (glow.material as THREE.MeshBasicMaterial).opacity = 0.08 * progress;
        return;
      }
      if (settled) return;
      // 锁定：踏步从两端向中间依次落定，接成一段完整的楼梯
      const age = t - formTime;
      const k = Math.min(1, age / 1.9);
      for (const [i, tr] of treads.entries()) {
        const w = clamp01((age - tr.edge * 0.5) / 0.5);
        const dip = Math.sin(Math.PI * w) * 0.03 * (1 - w);
        tr.mat.opacity = 1;
        tr.noseMat.opacity = 1;
        tr.mat.emissiveIntensity = 0.4 * (1 - w) + 0.04;
        tr.group.position.x = tr.homeX;
        tr.group.position.y = -0.08 - dip;
      }
      edgeMat.opacity = 0.8 * (1 - k * 0.4);
      threadMat.opacity = Math.max(0, 0.5 * (1 - k * 2.2));
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.24 * Math.max(0, 1 - k * 1.4);
      if (k >= 1) {
        settled = true;
        for (const tr of treads) {
          tr.mat.transparent = false;
          tr.mat.opacity = 1;
          tr.mat.emissiveIntensity = 0.04;
          tr.mat.needsUpdate = true;
          tr.noseMat.transparent = false;
          tr.noseMat.opacity = 1;
          tr.noseMat.needsUpdate = true;
          tr.group.position.set(tr.homeX, -0.08, 0);
        }
      }
    });

    void bridgeBody;
    return {
      group: g,
      get formed() {
        return formed;
      },
      form,
      preview,
    };
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：出口门 + 结局演出                                            */
  /* ------------------------------------------------------------------ */

  protected createExitDoor(opts: ExitDoorOptions): {
    pivot: THREE.Group;
    opened: boolean;
    open(): void;
    updateCinematic(time: number, reducedMotion: boolean): void;
    interactable: Interactable;
  } {
    const self = this;
    const m = this.mats;
    const [x, y, z] = opts.center;
    const w = opts.width ?? 1.1;
    const voidCenter = opts.voidCenter ?? [x + 1.83, y + 1.475, z];
    const [vsx, vsy, vsz] = opts.voidSize ?? [3.4, 2.95, 3.8];

    // reveal
    const backing = this.addBox(0.1, 2.15, 1.5, x + 0.08, y + 1.075, z, m.ceiling, {
      collider: false,
      placeable: false,
      movable: true,
      tile: 1,
    });
    // door frame
    this.addBox(0.14, 2.3, 0.1, x, y + 1.1, z - 0.64, m.woodDark, {
      collider: false,
      placeable: false,
      tile: 0.7,
    });
    this.addBox(0.14, 2.3, 0.1, x, y + 1.1, z + 0.64, m.woodDark, {
      collider: false,
      placeable: false,
      tile: 0.7,
    });
    this.addBox(0.14, 0.1, 1.35, x, y + 2.25, z, m.woodDark, {
      collider: false,
      placeable: false,
      tile: 0.7,
    });
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z - 0.58);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.12, w), m.redPaint);
    panel.position.set(0, 1.06, w / 2);
    panel.castShadow = true;
    pivot.add(panel);
    const inset = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.7, 0.7), m.woodDark);
    inset.position.set(-0.04, 1.4, w / 2);
    pivot.add(inset);
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), m.brass);
    handle.position.set(-0.07, 1.02, w - 0.12);
    pivot.add(handle);
    this.group.add(pivot);
    let doorBody: CANNON.Body | null = this.staticBody(
      new CANNON.Box(V(0.06, 1.06, w / 2)),
      x,
      y + 1.06,
      z,
    );

    // EXIT sign
    if (opts.exitSign) {
      const exitTex = this.textTexture(opts.exitSign, {
        w: 512,
        h: 140,
        color: '#ffd8a0',
        bg: '#4a1c16',
        size: 60,
      });
      this.addSign(exitTex, 0.95, 0.26, x - 0.06, y + 2.5, z, Math.PI / 2, { bg: m.brass });
    }

    // a small white room behind the door. It is the other side of the photograph.
    const voidG = new THREE.Group();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xefe9dd, roughness: 0.92 });
    const whiteWall = new THREE.MeshStandardMaterial({
      color: 0xfffdf8,
      roughness: 0.6,
      emissive: 0xfff4de,
      emissiveIntensity: 0.35,
    });
    // floor
    this.addBox(vsx, 0.3, vsz, voidCenter[0], voidCenter[1] - 1.625, voidCenter[2], whiteMat, {
      tile: 2,
      collider: false,
      cast: false,
      group: voidG,
    });
    this.addColliderOnly(vsx, 0.3, vsz, voidCenter[0], voidCenter[1] - 1.625, voidCenter[2]);
    // side walls
    const left = this.addBox(vsx, vsy, 0.18, voidCenter[0], voidCenter[1], voidCenter[2] - vsz / 2 - 0.1, whiteMat, {
      tile: 2,
      collider: false,
      movable: true,
      group: voidG,
    });
    this.addColliderOnly(vsx, vsy, 0.18, voidCenter[0], voidCenter[1], voidCenter[2] - vsz / 2 - 0.1);
    const right = this.addBox(vsx, vsy, 0.18, voidCenter[0], voidCenter[1], voidCenter[2] + vsz / 2 - 0.1, whiteMat, {
      tile: 2,
      collider: false,
      movable: true,
      group: voidG,
    });
    this.addColliderOnly(vsx, vsy, 0.18, voidCenter[0], voidCenter[1], voidCenter[2] + vsz / 2 - 0.1);
    // far wall
    this.addBox(0.2, vsy, vsz, voidCenter[0] + vsx / 2 + 0.1, voidCenter[1], voidCenter[2], whiteMat, {
      tile: 2,
      collider: false,
      group: voidG,
    });
    this.addColliderOnly(0.2, vsy, vsz, voidCenter[0] + vsx / 2 + 0.1, voidCenter[1], voidCenter[2]);
    // ceiling
    const ceiling = this.addBox(vsx, 0.18, vsz, voidCenter[0], voidCenter[1] + vsy / 2 + 0.09, voidCenter[2], whiteMat, {
      tile: 2,
      collider: false,
      movable: true,
      group: voidG,
    });
    this.addColliderOnly(vsx, 0.18, vsz, voidCenter[0], voidCenter[1] + vsy / 2 + 0.09, voidCenter[2]);
    const white = new THREE.Mesh(
      new THREE.PlaneGeometry(vsx, vsy - 0.15),
      new THREE.MeshBasicMaterial({ color: 0xfffaf0 }),
    );
    white.position.set(voidCenter[0] + vsx / 2 - 0.02, voidCenter[1], voidCenter[2]);
    white.rotation.y = -Math.PI / 2;
    voidG.add(white);
    const exitLight = new THREE.PointLight(0xfff3dc, 0, 9, 1.4);
    exitLight.position.set(voidCenter[0] - 0.3, voidCenter[1] + 0.075, voidCenter[2] + 0.05);
    voidG.add(exitLight);
    this.group.add(voidG);

    let opened = false;
    const interactable = this.registerInteractable(
      opts.interactableId ?? 'exit',
      [pivot],
      opts.label ?? '打开红门',
      { enabled: false },
    );

    const exitHandle = {
      pivot,
      get opened() {
        return opened;
      },
      open() {
        if (opened) return;
        opened = true;
        pivot.rotation.y = 0;
        backing.visible = false;
        if (doorBody) {
          self.world.removeBody(doorBody);
          doorBody = null;
        }
        white.visible = true;
        exitLight.intensity = 14;
      },
      updateCinematic(time: number, reducedMotion: boolean) {
        const unfold = THREE.MathUtils.smoothstep(time, 0.45, 3.6);
        const light = THREE.MathUtils.smoothstep(time, 1.2, 4.5);
        if (!reducedMotion) {
          left.position.z = voidCenter[2] - vsz / 2 - 0.1 - 1.6 * unfold;
          right.position.z = voidCenter[2] + vsz / 2 - 0.1 + 1.6 * unfold;
          left.rotation.x = 0.62 * unfold;
          right.rotation.x = -0.62 * unfold;
          ceiling.position.y = voidCenter[1] + vsy / 2 + 0.09 + 1.15 * unfold;
          ceiling.rotation.z = 0.24 * unfold;
        }
        exitLight.intensity = 14 + 33 * light;
        white.material.color.setRGB(1 + 1.25 * light, 0.96 + 1.14 * light, 0.9 + light);
      },
      interactable,
    };

    // slow, impossible-feeling swing once opened
    self.tickers.push((dt) => {
      if (opened) {
        pivot.rotation.y += (1.45 - pivot.rotation.y) * Math.min(1, dt * 2.0);
      }
    });

    return exitHandle;
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：循环门                                                       */
  /* ------------------------------------------------------------------ */

  protected createLoopDoor(opts: LoopDoorOptions): {
    pivot: THREE.Group;
    pivot2: THREE.Group;
    open: boolean;
    open2: boolean;
    useDoor(): void;
    useDoor2(): void;
    closeDoor2(): void;
  } {
    const self = this;
    const m = this.mats;
    const w = opts.width ?? 1.04;
    const vest = opts.vestibule;

    if (vest) {
      const [x0, y0, z0] = vest.min;
      const [x1, y1, z1] = vest.max;
      this.addBox(0.2, y1 - y0, z1 - z0, x0, (y0 + y1) / 2, (z0 + z1) / 2, m.wallCool, {
        tile: 2,
        collider: false,
      });
      this.addBox(0.2, y1 - y0, z1 - z0, x1, (y0 + y1) / 2, (z0 + z1) / 2, m.wallCool, {
        tile: 2,
        collider: false,
      });
      this.addBox(x1 - x0, y1 - y0, 0.2, (x0 + x1) / 2, (y0 + y1) / 2, z1, m.wallCool, {
        tile: 2,
        collider: false,
      });
      this.addBox(x1 - x0, 0.16, z1 - z0, (x0 + x1) / 2, y1, (z0 + z1) / 2, m.ceiling, {
        tile: 2,
        collider: false,
      });
      this.addBox(x1 - x0, 0.2, z1 - z0, (x0 + x1) / 2, y0, (z0 + z1) / 2, m.carpet, {
        tile: 1.5,
      });
      // the vestibule is a real little room: walls you cannot walk through
      this.addColliderOnly(0.2, y1 - y0, z1 - z0, x1, (y0 + y1) / 2, (z0 + z1) / 2);
      this.addColliderOnly(x1 - x0, y1 - y0, 0.2, (x0 + x1) / 2, (y0 + y1) / 2, z1);
      // west wall
      this.addColliderOnly(0.2, y1 - y0, z1 - z0, x0, (y0 + y1) / 2, (z0 + z1) / 2);
      const vlight = new THREE.PointLight(0xffb979, 2.2, 2.5, 1.8);
      vlight.position.set((x0 + x1) / 2, y1 - 0.75, (z0 + z1) / 2);
      this.group.add(vlight);
    }

    const mkDoor = (hingeX: number, hingeZ: number, dir: number, color: THREE.Material) => {
      const pivot = new THREE.Group();
      pivot.position.set(hingeX, 0, hingeZ);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 2.16, 0.07), color);
      panel.position.set(dir * (w / 2), 1.08, 0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      // panels & handle
      const inset = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.62, 0.01), m.woodDark);
      inset.position.set(dir * (w / 2), 1.5, -0.045);
      const inset2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.62, 0.01), m.woodDark);
      inset2.position.set(dir * (w / 2), 0.7, -0.045);
      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), m.brass);
      handle.position.set(dir * (w - 0.12), 1.03, -0.08);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.02), m.brass);
      plate.position.set(dir * (w - 0.12), 1.03, -0.06);
      pivot.add(panel, inset, inset2, handle, plate);
      this.group.add(pivot);
      return pivot;
    };

    const pivot = mkDoor(opts.hinge[0], opts.hinge[1], 1, m.greenPaint);
    let body: CANNON.Body | null = this.staticBody(
      new CANNON.Box(V(w / 2, 1.08, 0.06)),
      opts.hinge[0] + w / 2,
      1.08,
      opts.hinge[1],
    );
    const pivot2 = mkDoor(opts.hinge2[0], opts.hinge2[1], 1, m.redPaint);
    let body2: CANNON.Body | null = this.staticBody(
      new CANNON.Box(V(w / 2, 1.08, 0.06)),
      opts.hinge2[0] + w / 2,
      1.08,
      opts.hinge2[1],
    );

    this.doors.push({
      pivot,
      body,
      closed: 0,
      open: -1.52,
      target: 0,
      speed: 3.2,
      angle: 0,
    });
    this.doors.push({
      pivot: pivot2,
      body: body2,
      closed: 0,
      open: 1.52,
      target: 0,
      speed: 3.2,
      angle: 0,
    });

    // door frame
    for (const [x, fw] of [
      [opts.hinge[0] - 0.03, 0.08],
      [opts.hinge[0] + w + 0.05, 0.08],
    ] as [number, number][]) {
      this.addBox(fw, 2.3, 0.12, x, 1.15, opts.hinge[1] + 0.03, m.woodDark, {
        collider: false,
        placeable: false,
        tile: 0.8,
      });
    }
    this.addBox(w + 0.16, 0.09, 0.12, opts.hinge[0] + w / 2, 2.3, opts.hinge[1] + 0.03, m.woodDark, {
      collider: false,
      placeable: false,
      tile: 0.8,
    });

    this.registerInteractable(opts.interactableId ?? 'loopdoor', [pivot], opts.label ?? '打开门');
    this.registerInteractable(opts.interactableId2 ?? 'loopdoor2', [pivot2], opts.label ?? '打开门');

    let open = false;
    let open2 = false;
    return {
      pivot,
      pivot2,
      get open() {
        return open;
      },
      get open2() {
        return open2;
      },
      useDoor() {
        if (!open) {
          open = true;
          const d = self.doors[0];
          d.target = d.open;
          if (body) {
            self.world.removeBody(body);
            body = null;
            d.body = null;
          }
        }
      },
      useDoor2() {
        if (!open2) {
          open2 = true;
          const d = self.doors[1];
          d.target = d.open;
          if (body2) {
            self.world.removeBody(body2);
            body2 = null;
            d.body = null;
          }
        }
      },
      closeDoor2() {
        open2 = false;
        self.doors[1].target = self.doors[1].closed;
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /*  预制件：氛围与灯光                                                   */
  /* ------------------------------------------------------------------ */

  protected createDust(opts: DustOptions): THREE.Points {
    const total = opts.regions.reduce((sum, r) => sum + r.count, 0);
    const pos = new Float32Array(total * 3);
    const base = new Float32Array(total * 3);
    const seeds = new Float32Array(total);
    let i = 0;
    for (const region of opts.regions) {
      for (let k = 0; k < region.count && i < total; k++, i++) {
        pos[i * 3] = region.min[0] + Math.random() * (region.max[0] - region.min[0]);
        pos[i * 3 + 1] = region.min[1] + Math.random() * (region.max[1] - region.min[1]);
        pos[i * 3 + 2] = region.min[2] + Math.random() * (region.max[2] - region.min[2]);
        base[i * 3] = pos[i * 3];
        base[i * 3 + 1] = pos[i * 3 + 1];
        base[i * 3 + 2] = pos[i * 3 + 2];
        seeds[i] = Math.random() * 100;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: opts.size ?? 0.022,
      map: dotTexture(),
      color: opts.color ?? 0xffe3b8,
      transparent: true,
      opacity: opts.opacity ?? 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.group.add(points);

    this.tickers.push((_dt, t) => {
      const attr = points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let j = 0; j < arr.length / 3; j++) {
        const s = seeds[j];
        arr[j * 3] = base[j * 3] + Math.sin(t * 0.12 + s) * 0.16;
        arr[j * 3 + 1] = base[j * 3 + 1] + Math.sin(t * 0.07 + s * 2.3) * 0.28;
        arr[j * 3 + 2] = base[j * 3 + 2] + Math.cos(t * 0.1 + s * 1.7) * 0.16;
      }
      attr.needsUpdate = true;
    });
    return points;
  }

  /** 批量添加灯光（自动处理闪烁注册）。 */
  protected addLights(specs: LightSpec[]) {
    for (const spec of specs) {
      if (spec.type === 'ambient') {
        this.scene.add(new THREE.AmbientLight(spec.color, spec.intensity));
      } else if (spec.type === 'hemisphere') {
        this.scene.add(new THREE.HemisphereLight(spec.sky, spec.ground, spec.intensity));
      } else if (spec.type === 'point') {
        const light = new THREE.PointLight(spec.color, spec.intensity, spec.distance, spec.decay ?? 2);
        light.position.set(...spec.position);
        if (spec.shadow) light.castShadow = true;
        this.group.add(light);
        if (spec.flicker) this.flickerLights.push({ light, base: spec.flicker.base, seed: spec.flicker.seed });
      } else {
        const light = new THREE.SpotLight(
          spec.color,
          spec.intensity,
          spec.distance,
          spec.angle,
          spec.penumbra,
          spec.decay ?? 2,
        );
        light.position.set(...spec.position);
        light.target.position.set(...spec.target);
        if (spec.shadow) {
          light.castShadow = true;
          light.shadow.mapSize.set(spec.shadowMapSize ?? 1024, spec.shadowMapSize ?? 1024);
          light.shadow.bias = spec.shadowBias ?? -0.0012;
          light.shadow.normalBias = spec.shadowNormalBias ?? 0.02;
          light.shadow.camera.near = spec.shadowNear ?? 0.5;
          light.shadow.camera.far = spec.shadowFar ?? 12;
        }
        this.group.add(light, light.target);
        if (spec.flicker) this.flickerLights.push({ light, base: spec.flicker.base, seed: spec.flicker.seed });
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  每帧 & 释放                                                          */
  /* ------------------------------------------------------------------ */

  update(dt: number, _elapsed: number) {
    this.time += dt;
    const t = this.time;

    // door animations
    for (const d of this.doors) {
      const target = d.target;
      d.angle += (target - d.angle) * Math.min(1, dt * 4.4);
      d.pivot.rotation.y = d.angle;
    }

    // light flicker
    for (const f of this.flickerLights) {
      const n =
        Math.sin(t * 2.3 + f.seed) * 0.5 +
        Math.sin(t * 11.7 + f.seed * 3.7) * 0.22 +
        Math.sin(t * 31.0 + f.seed * 1.3) * 0.07;
      f.light.intensity = f.base * (1 + n * 0.028);
    }

    // props sync
    for (const p of this.props) {
      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
    }

    // slow sway of hanging signs
    for (const a of this.animatedProps) {
      if (a.amp === 0) continue;
      a.mesh.rotation.z = Math.sin(t * 0.9 + a.phase) * 0.06 * a.amp;
    }

    // prefab tickers
    for (const tick of this.tickers) tick(dt, t);
  }

  /** 释放 Three 资源与物理体。切换章节时调用。 */
  dispose() {
    for (const body of this.world.bodies.slice()) {
      this.world.removeBody(body);
    }
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const obj = o as THREE.Object3D & {
        isMesh?: boolean;
        isLine?: boolean;
        isPoints?: boolean;
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (!obj.isMesh && !obj.isLine && !obj.isPoints) return;
      if (obj.geometry) geometries.add(obj.geometry);
      const mat = obj.material;
      if (Array.isArray(mat)) {
        for (const m of mat) if (m) materials.add(m);
      } else if (mat) {
        materials.add(mat);
      }
    });
    for (const m of materials) {
      for (const key of Object.keys(m)) {
        const value = (m as unknown as Record<string, unknown>)[key];
        if (value && (value as THREE.Texture).isTexture) textures.add(value as THREE.Texture);
      }
      m.dispose();
    }
    for (const g of geometries) g.dispose();
    for (const t of textures) t.dispose();
    if (this.scene.environment && (this.scene.environment as THREE.Texture).isTexture) {
      (this.scene.environment as THREE.Texture).dispose();
    }
    this.scene.clear();
    this.props.length = 0;
    this.propMeshes.length = 0;
    this.interactables.length = 0;
    this.placeableMeshes.length = 0;
  }
}
