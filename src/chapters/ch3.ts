/**
 * 第三章：THE SUNKEN HALL — 沉没大厅
 * ---------------------------------------------------------------------------
 * 变奏：**堆木箱拿相机** + **限时照片（会褪色）**。
 *
 * 流程：
 *   把木箱搬到东北角的高台边叠起来 → 跳上去拿相机 → 拍下镜子里「干燥的大厅」→
 *   照片开始褪色（24 秒）→ 抢在褪色前贴到西面的标记墙 → 通道打开 → 尽头。
 *
 * 「照片会褪色」不拦截引擎的显影流程：章节自己维护倒计时，
 * 往相纸画布上逐步叠一层相纸色（手持预览 / 幽灵预览 / 墙上的照片共用这张纹理，
 * 所以整条链路都会跟着褪色）。褪色完的照片留在相册里但贴不到传送面上。
 */

import * as THREE from 'three';
import { WorldBase } from '../world-base';
import type {
  ChapterContext,
  ChapterDefinition,
  ChapterScript,
  PhotoItem,
  PhotoSubject,
  PortalSurface,
} from '../chapter';

const WALL_Z = -5;
const LEDGE_TOP = 2.0;
/** 照片从显影完成到完全褪色的秒数。 */
const FADE_SECONDS = 24;

class HallWorld extends WorldBase {
  subject!: PhotoSubject;
  surface!: PortalSurface;

  private water!: THREE.Mesh;
  private waterBase = 0.2;
  /** 已经褪色的照片。 */
  readonly fadedIds = new Set<number>();

  constructor() {
    super({ background: 0x090b0c, fog: { color: 0x4c5a5c, density: 0.018 } });
    this.build();
  }

  /** 箱子是否已经叠起来（有一个箱子压在另一个上面）。 */
  get stacked() {
    return this.props.some((p) => p.id.startsWith('crate-') && p.body.position.y > 1.05);
  }

  /** 把一张照片往相纸色里褪。alpha = 0 原图，1 全白。 */
  fadePhoto(item: PhotoItem, source: HTMLCanvasElement | null, alpha: number) {
    const ctx = item.canvas.getContext('2d');
    if (!ctx) return;
    if (source) ctx.drawImage(source, 0, 0);
    if (alpha > 0) {
      ctx.fillStyle = `rgba(233,224,207,${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, item.canvas.width, item.canvas.height);
    }
    item.texture.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /*  build                                                              */
  /* ------------------------------------------------------------------ */

  private build() {
    this.buildHall();
    this.buildMirrorWorld();
    this.buildLedge();
    this.buildPortal();
    this.buildCorridor();
    this.buildEndRoom();
    this.buildProps();
    this.buildWater();
    this.buildLights();
    this.buildAtmosphere();
    this.batchStaticBoxes();
  }

  private buildHall() {
    const m = this.mats;
    const h = 6.5;

    this.addBox(20, 0.3, 10, 2, -0.15, 0, m.concrete, { tile: 3.4, collider: false, cast: false });
    this.addColliderOnly(20, 0.34, 10, 2, -0.17, 0);
    this.addBox(20, 0.2, 10, 2, h + 0.1, 0, m.ceiling, { tile: 3.2, collider: false });
    this.addColliderOnly(20, 0.2, 10, 2, h + 0.2, 0);

    // north wall — mirror opening x[1.1, 2.9], y[0.3, 3.1]
    this.addBox(9.1, h, 0.24, -3.45, h / 2, WALL_Z - 0.12, m.concrete, { tile: 3 });
    this.addBox(9.1, h, 0.24, 7.45, h / 2, WALL_Z - 0.12, m.concrete, { tile: 3 });
    this.addBox(1.8, h - 3.1, 0.24, 2, 3.1 + (h - 3.1) / 2, WALL_Z - 0.12, m.concrete, { tile: 3 });
    this.addBox(1.8, 0.3, 0.24, 2, 0.15, WALL_Z - 0.12, m.concrete, { tile: 3 });
    this.addColliderOnly(1.8, 2.8, 0.1, 2, 1.7, WALL_Z - 0.08);

    // south wall with tall windows
    this.addBox(20, h, 0.24, 2, h / 2, 5.12, m.concrete, { tile: 3 });
    for (let i = 0; i < 4; i++) {
      const wx = -5 + i * 4.6;
      const pane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 3.2),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(0xb9d2d4).multiplyScalar(1.35),
          transparent: true,
          opacity: 0.9,
        }),
      );
      pane.position.set(wx, 4.3, 4.98);
      pane.rotation.y = Math.PI;
      this.group.add(pane);
      for (const [bw, bh, bx, by] of [
        [1.7, 0.1, 0, 1.65],
        [1.7, 0.1, 0, -1.65],
        [0.1, 3.3, -0.8, 0],
        [0.1, 3.3, 0.8, 0],
        [0.06, 3.3, 0, 0],
        [1.6, 0.06, 0, 0.3],
      ] as [number, number, number, number][]) {
        this.addBox(bw, bh, 0.1, wx + bx, 4.3 + by, 4.95, m.iron, {
          collider: false,
          placeable: false,
          tile: 0.6,
        });
      }
    }

    // west wall — split around the portal (z ∈ [-1, 1])
    this.addBox(0.24, h, 4, -8.12, h / 2, -3, m.concrete, { tile: 3 });
    this.addBox(0.24, h, 4, -8.12, h / 2, 3, m.concrete, { tile: 3 });
    this.addBox(0.24, h - 2.9, 2, -8.12, 2.9 + (h - 2.9) / 2, 0, m.concrete, { tile: 3 });

    // east wall
    this.addBox(0.24, h, 10, 12.12, h / 2, 0, m.concrete, { tile: 3 });

    // columns standing in the water
    for (const [cx, cz] of [
      [-4.4, -3.3],
      [-4.4, 3.3],
      [4.6, 3.3],
    ] as [number, number][]) {
      const col = this.addBox(0.7, h, 0.7, cx, h / 2, cz, m.concrete, { tile: 2, cast: true });
      col.castShadow = true;
      this.addBox(0.96, 0.3, 0.96, cx, 0.15, cz, m.concrete, { tile: 1.5, collider: false, placeable: false });
      this.addBox(0.96, 0.26, 0.96, cx, h - 0.5, cz, m.concrete, { tile: 1.5, collider: false, placeable: false });
    }

    // painted floor text
    const tex = this.textTexture('THE WATER REMEMBERS', {
      w: 1024,
      h: 128,
      color: '#c8d2cf',
      size: 36,
    });
    const paint = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 0.58),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.42 }),
    );
    paint.rotation.x = -Math.PI / 2;
    paint.rotation.z = Math.PI / 2;
    paint.position.set(-1.2, 0.012, 1.4);
    this.group.add(paint);
  }

  /** 镜子里的大厅：还没有被水淹的时候。 */
  private buildMirrorWorld() {
    const m = this.mats;
    const g = new THREE.Group();
    const cx = 2;
    const z0 = WALL_Z - 0.3;
    const depth = 7.4;
    const zc = z0 - depth / 2;
    const hh = 3.1;

    this.addBox(2.7, 0.24, depth, cx, 0.18, zc, m.wood, { tile: 2.2, collider: false, group: g, cast: false });
    this.addBox(0.18, hh, depth, cx - 1.35, hh / 2 + 0.3, zc, m.wall, { tile: 2, collider: false, group: g });
    this.addBox(0.18, hh, depth, cx + 1.35, hh / 2 + 0.3, zc, m.wall, { tile: 2, collider: false, group: g });
    this.addBox(2.7, 0.15, depth, cx, hh + 0.3, zc, m.ceiling, { tile: 2, collider: false, group: g });
    this.addBox(2.7, hh, 0.18, cx, hh / 2 + 0.3, z0 - depth, m.wall, { tile: 2, collider: false, group: g });

    // a dry rug, a chair, a standing lamp
    const rugMat = new THREE.MeshStandardMaterial({ map: m.carpet.map, color: 0x8a5a48, roughness: 1 });
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 6.2), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(cx, 0.315, zc);
    g.add(rug);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), m.woodDark);
    seat.position.set(cx - 0.6, 0.78, z0 - 4.4);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.07), m.woodDark);
    back.position.set(cx - 0.6, 1.1, z0 - 4.62);
    g.add(seat, back);
    for (const [lx, lz] of [
      [-0.21, -0.2],
      [0.21, -0.2],
      [-0.21, 0.2],
      [0.21, 0.2],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.05), m.woodDark);
      leg.position.set(cx - 0.6 + lx, 0.53, z0 - 4.4 + lz);
      g.add(leg);
    }
    const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.26, 18, 1, true), m.cream);
    lampShade.position.set(cx + 0.75, 1.9, z0 - 5.6);
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 8), m.brass);
    lampStem.position.set(cx + 0.75, 1.2, z0 - 5.6);
    g.add(lampShade, lampStem);

    // ceiling panels + lights
    for (let i = 0; i < 3; i++) {
      const z = z0 - 1.3 - i * 2.4;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.26), m.lampWarm);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(cx, hh + 0.29, z);
      g.add(panel);
      const spot = new THREE.SpotLight(0xffc78f, 20, 6.2, 0.85, 0.85, 1.4);
      spot.position.set(cx, hh + 0.2, z);
      spot.target.position.set(cx, 0.3, z);
      g.add(spot, spot.target);
    }
    const warm = new THREE.PointLight(0xffc98e, 4.5, 4, 1.8);
    warm.position.set(cx + 0.75, 1.85, z0 - 5.4);
    g.add(warm);

    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.receiveShadow = true;
        mesh.castShadow = false;
      }
    });
    this.group.add(g);

    const mirror = this.createMirrorSubject({
      id: 'mirror',
      center: [cx, 1.7, WALL_Z - 0.02],
      width: 1.8,
      height: 2.8,
      kind: 'hall',
      label: 'THE DRY HALL',
      subjectText: '发现干燥的大厅',
      captureHint: '按 E 拍下大厅',
      plaque: { text: 'BEFORE THE WATER', y: 0.16, width: 0.5 },
      smudges: { count: 12, xSpread: 1.3, yMin: 0.4, ySpan: 2.3 },
    });
    this.subject = mirror.subject;
  }

  /** 东北角的高台：相机在上面，需要叠箱子才上得去。 */
  private buildLedge() {
    const m = this.mats;
    this.addBox(3.4, LEDGE_TOP, 3.6, 10.3, LEDGE_TOP / 2, -3.2, m.concrete, { tile: 2.2, cast: true });
    this.addBox(0.12, 0.06, 3.6, 8.58, LEDGE_TOP + 0.02, -3.2, m.brass, {
      collider: false,
      placeable: false,
      tile: 0.6,
    });
    this.addBox(3.4, 0.06, 0.12, 10.3, LEDGE_TOP + 0.02, -1.42, m.brass, {
      collider: false,
      placeable: false,
      tile: 0.6,
    });
    // a low table with the camera
    this.addBox(0.8, 0.72, 0.62, 10.9, LEDGE_TOP + 0.36, -3.9, m.wood, { tile: 0.8, cast: true });
    this.addBox(0.86, 0.04, 0.68, 10.9, LEDGE_TOP + 0.74, -3.9, m.woodDark, {
      tile: 0.8,
      collider: false,
      placeable: false,
    });
    const signTex = this.textTexture('↑  THE CAMERA IS UP HERE', {
      w: 1024,
      h: 120,
      color: '#c8d2cf',
      size: 34,
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 0.36),
      new THREE.MeshBasicMaterial({ map: signTex, transparent: true, opacity: 0.45 }),
    );
    sign.position.set(8.59, 1.25, -3.2);
    sign.rotation.y = -Math.PI / 2;
    this.group.add(sign);

    this.cameraPickup = this.createCameraPickup({
      position: [10.9, LEDGE_TOP + 0.76, -3.9],
      rotationY: -2.2,
      label: '拿起相机',
      glowOffset: [0, 0.27, 0.0],
    });
  }

  private buildPortal() {
    const m = this.mats;
    this.surface = this.createPortalSurface({
      id: 'hall-wall',
      accepts: ['hall'],
      center: [-8.02, 1.45, 0],
      width: 2,
      height: 2.9,
      normal: [1, 0, 0],
      region: { min: [-8.2, 0.1, -1.0], max: [-7.8, 3.0, 1.0] },
      landingPoint: [-7.965, 1.45, 0],
      landingWidth: 1.75,
      landingHeight: 2.63,
      frameOffset: 0.05,
      lightPosition: [-9.6, 2.2, 0],
      ringPosition: [-7.93, 1.45, 0],
      bodyHalf: [0.1, 1.45, 1.0],
      prompt: '贴上大厅照片，打开通道',
      rejectPrompt: '请选中「大厅」照片',
    });

    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xd8cba6, roughness: 0.9 });
    for (const [ty, tz, rot] of [
      [2.9, -1.0, 0.3],
      [2.9, 1.0, -0.4],
      [0.04, -1.0, -0.2],
      [0.04, 1.0, 0.5],
    ] as [number, number, number][]) {
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.2, 0.09), tapeMat);
      tape.position.set(-7.99, ty, tz);
      tape.rotation.x = rot;
      this.group.add(tape);
    }
    const tex = this.textTexture('E X I T  ←', {
      w: 512,
      h: 160,
      color: '#e9e0c8',
      bg: '#26352c',
      size: 62,
    });
    this.addSign(tex, 1.15, 0.36, -7.97, 3.25, 0, Math.PI / 2, { bg: m.brass });
  }

  private buildCorridor() {
    const m = this.mats;
    const cx = -10.2;
    this.addBox(4, 0.22, 3, cx, -0.11, 0, m.concrete, { tile: 2.4, collider: false });
    this.addColliderOnly(4, 0.3, 3, cx, -0.15, 0);
    this.addBox(4, 3.1, 0.18, cx, 1.55, -1.5, m.concrete, { tile: 2.1 });
    this.addBox(4, 3.1, 0.18, cx, 1.55, 1.5, m.concrete, { tile: 2.1 });
    this.addBox(4, 0.16, 3, cx, 3.18, 0, m.ceiling, { tile: 2 });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.26), m.lampWarm);
    panel.rotation.x = Math.PI / 2;
    panel.position.set(cx, 3.09, 0);
    this.group.add(panel);
    const light = new THREE.PointLight(0xffc78f, 3.6, 5.4, 1.8);
    light.position.set(cx, 2.8, 0);
    this.group.add(light);
  }

  /** 通道尽头的干燥房间。 */
  private buildEndRoom() {
    const m = this.mats;
    const cx = -15.2;
    this.addBox(6, 0.3, 6, cx, -0.15, 0, m.wood, { tile: 2.2, cast: false });
    this.addBox(6, 0.2, 6, cx, 3.5, 0, m.ceiling, { tile: 2.6 });
    // east wall — corridor opening z[-1.5, 1.5]
    this.addBox(0.22, 3.4, 1.5, -12.29, 1.7, -2.25, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 1.5, -12.29, 1.7, 2.25, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.3, 3, -12.29, 3.25, 0, m.wall, { tile: 2.2 });
    this.addBox(6, 3.4, 0.22, cx, 1.7, -3.11, m.wall, { tile: 2.2 });
    this.addBox(6, 3.4, 0.22, cx, 1.7, 3.11, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 6, -18.31, 1.7, 0, m.wall, { tile: 2.2 });

    // a dry window with daylight behind it
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1d6).multiplyScalar(1.5) }),
    );
    pane.position.set(-18.18, 1.95, 0);
    pane.rotation.y = Math.PI / 2;
    this.group.add(pane);
    for (const [bw, bh, bz, by] of [
      [0.08, 1.7, 0, 0],
      [1.9, 0.08, 0, 0.8],
      [1.9, 0.08, 0, -0.8],
      [0.08, 1.7, -0.9, 0],
      [0.08, 1.7, 0.9, 0],
      [0.05, 1.6, 0, 0],
    ] as [number, number, number, number][]) {
      this.addBox(0.1, bh, bw, -18.16, 1.95 + by, bz, m.woodDark, {
        collider: false,
        placeable: false,
        tile: 0.6,
      });
    }
    const day = new THREE.PointLight(0xfff0d2, 7, 9, 1.6);
    day.position.set(-17.4, 2.1, 0);
    this.group.add(day);

    const tex = this.textTexture('THE WATER STOPS HERE', {
      w: 1024,
      h: 120,
      color: '#3c3325',
      bg: '#c7b58f',
      size: 44,
    });
    this.addSign(tex, 1.5, 0.18, cx, 2.75, -2.98, 0, { bg: m.brass });

    const chair = this.createChair({ id: 'chair-end' });
    chair.body.position.set(-16.6, 0.47, 1.4);
    chair.body.quaternion.setFromEuler(0, -1.1, 0);
    chair.mesh.position.copy(chair.body.position as unknown as THREE.Vector3);
    chair.mesh.quaternion.set(
      chair.body.quaternion.x,
      chair.body.quaternion.y,
      chair.body.quaternion.z,
      chair.body.quaternion.w,
    );
    this.addProp(chair);
  }

  private buildProps() {
    const place = (id: string, size: number, x: number, z: number, rot: number) => {
      const crate = this.createCrate(size, { id });
      crate.body.position.set(x, size / 2 + 0.02, z);
      crate.body.quaternion.setFromEuler(0, rot, 0);
      crate.mesh.position.copy(crate.body.position as unknown as THREE.Vector3);
      crate.mesh.quaternion.set(
        crate.body.quaternion.x,
        crate.body.quaternion.y,
        crate.body.quaternion.z,
        crate.body.quaternion.w,
      );
      this.addProp(crate);
      return crate;
    };
    place('crate-a', 0.8, -3.0, 1.9, 0.1);
    place('crate-b', 0.8, -1.4, 3.2, -0.25);
    place('crate-c', 0.52, -2.2, -2.0, 0.4);
  }

  private buildWater() {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(20, 10, 20, 10), this.mats.water);
    water.rotation.x = -Math.PI / 2;
    water.position.set(2, this.waterBase, 0);
    water.receiveShadow = true;
    this.group.add(water);
    this.water = water;
    this.tickers.push((_dt, t) => {
      water.position.y = this.waterBase + Math.sin(t * 0.55) * 0.012;
    });
  }

  private buildLights() {
    this.addLights([
      { type: 'hemisphere', sky: 0xa9c0c4, ground: 0x2f3a3c, intensity: 0.5 },
      { type: 'ambient', color: 0x8a9a9c, intensity: 0.24 },
      {
        type: 'spot',
        color: 0xcfe6ea,
        intensity: 60,
        distance: 26,
        angle: 0.95,
        penumbra: 0.9,
        decay: 1.2,
        position: [1.5, 6.2, 4.4],
        target: [1.0, 0, -1.0],
        shadow: true,
        shadowMapSize: 1024,
        shadowBias: -0.0012,
        shadowNormalBias: 0.02,
        shadowNear: 0.5,
        shadowFar: 16,
      },
      { type: 'point', color: 0x9fc4cf, intensity: 9, distance: 14, decay: 1.7, position: [-5.5, 4.6, 0.5] },
      { type: 'point', color: 0xffc78f, intensity: 5, distance: 7, decay: 1.8, position: [10.4, 3.6, -3.2] },
      { type: 'point', color: 0xffc78f, intensity: 4, distance: 9, decay: 1.8, position: [-10.2, 2.6, 0] },
    ]);
  }

  private buildAtmosphere() {
    this.createDust({
      regions: [
        { min: [-7.8, 0.3, -4.8], max: [11.8, 6.2, 4.8], count: 420 },
        { min: [-18, 0.2, -2.8], max: [-12.5, 3.2, 2.8], count: 110 },
      ],
      color: 0xd8ecee,
      opacity: 0.36,
    });
  }
}

export const chapter3: ChapterDefinition = {
  id: 'ch3',
  index: 2,
  title: 'THE SUNKEN HALL',
  titleZh: '沉没大厅',
  subtitle: 'ONE FRAME · TWENTY-FOUR SECONDS',
  subtitleZh: '一张照片，二十四秒',
  musicId: 'ch3',

  create() {
    const world = new HallWorld();
    const script = buildScript(world);
    return { world, script };
  },
};

interface Fading {
  item: PhotoItem;
  source: HTMLCanvasElement;
  remaining: number;
  alpha: number;
}

function buildScript(world: HallWorld): ChapterScript {
  /* ---------------- 褪色计时 ---------------- */

  const fading: Fading[] = [];
  let saidStacked = false;
  /** 最近一次 update 里「相册里还有一张没褪色的大厅照片」。 */
  let hasHall = false;

  const validHall = (ctx: ChapterContext) =>
    ctx.photos.items.some((item) => item.kind === 'hall' && !world.fadedIds.has(item.id));

  const startFade = (item: PhotoItem) => {
    const source = document.createElement('canvas');
    source.width = item.canvas.width;
    source.height = item.canvas.height;
    source.getContext('2d')?.drawImage(item.canvas, 0, 0);
    fading.push({ item, source, remaining: FADE_SECONDS, alpha: 0 });
  };

  const stopFading = () => {
    fading.length = 0;
  };

  const stepFade = (dt: number, ctx: ChapterContext) => {
    for (let i = fading.length - 1; i >= 0; i--) {
      const f = fading[i];
      f.remaining -= dt;
      const k = THREE.MathUtils.clamp(1 - f.remaining / FADE_SECONDS, 0, 1);
      // 前 35% 几乎不动，之后越来越快
      const alpha = k < 0.35 ? 0 : Math.pow((k - 0.35) / 0.65, 1.5) * 0.95;
      if (Math.abs(alpha - f.alpha) > 0.004) {
        f.alpha = alpha;
        world.fadePhoto(f.item, f.source, alpha);
      }
      if (f.remaining <= 0) {
        // 种类改成 'faded'，这样传送面不会把它当成有效照片。
        f.item.kind = 'faded';
        world.fadedIds.add(f.item.id);
        world.fadePhoto(f.item, f.source, 0.95);
        fading.splice(i, 1);
        ctx.audio.error();
        ctx.toast('照片褪色了。回镜子前再拍一张。', 4200);
      }
    }
  };

  /* ---------------- 阶段目标文案 ---------------- */

  const objectives = [
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '爬上高台，拿相机',
        sub: touch
          ? '点「交互」抓取和放下木箱。把两个木箱叠在东北角高台边，先跳上箱子，再跳上高台。'
          : '左键抓取和放下木箱。把两个木箱叠在东北角高台边，按空格先跳上箱子，再跳上高台。',
      };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '拍下镜子里干燥的大厅',
        sub: touch
          ? '下到水面，走到北墙的镜子前。点「相机」对准镜子，点「拍照」。'
          : '下到水面，走到北墙的镜子前。按 E 举起相机对准镜子，再按 E 拍照。',
      };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      if (!hasHall) {
        return {
          title: '照片褪色了，重新拍一张',
          sub: touch
            ? '回到北墙的镜子前，点「相机」对准镜子，点「拍照」。'
            : '回到北墙的镜子前，按 E 举起相机对准镜子，再按 E 拍照。',
        };
      }
      return {
        title: '抢在褪色前贴到标记墙',
        sub: touch
          ? '照片显影后就开始褪色。选中「大厅」照片，对准西面墙上的胶带，点「放置」。'
          : '照片显影后就开始褪色。选中「大厅」照片，对准西面墙上的胶带，按 G 放置。',
      };
    },
    () => ({ title: '走进通道', sub: '穿过刚打开的墙面。' }),
    () => ({ title: '走到尽头', sub: '门后的房间是干的。' }),
  ];

  /* ---------------- 指引点 ---------------- */

  const guide = (ctx: ChapterContext) => {
    const point = new THREE.Vector3();
    switch (ctx.stage) {
      case 0: {
        if (ctx.grabbed) {
          point.set(8.2, 1.2, -3.2);
          return { point, label: '高台边' };
        }
        if (!world.stacked) {
          let best = null;
          let bestDist = Infinity;
          for (const prop of world.props) {
            if (!prop.id.startsWith('crate-')) continue;
            const d = Math.hypot(prop.body.position.x - ctx.position.x, prop.body.position.z - ctx.position.z);
            if (d < bestDist) {
              bestDist = d;
              best = prop;
            }
          }
          if (best) {
            point.set(best.body.position.x, best.body.position.y + 0.55, best.body.position.z);
            return { point, label: '木箱' };
          }
        }
        point.copy(world.cameraPickup?.base ?? new THREE.Vector3(10.9, LEDGE_TOP + 0.76, -3.9));
        point.y += 0.26;
        return { point, label: '相机' };
      }
      case 1:
        point.copy(world.subject.mesh.position);
        return { point, label: '镜子' };
      case 2:
        point.set(-7.95, 1.5, 0);
        return { point, label: '贴胶带的墙' };
      case 3:
        point.set(-8.9, 1.45, 0);
        return { point, label: '通道入口' };
      default:
        point.set(-15.4, 1.3, 0);
        return { point, label: '尽头' };
    }
  };

  /* ---------------- 每帧触发 ---------------- */

  const update = (dt: number, ctx: ChapterContext) => {
    const p = ctx.position;
    if (ctx.stage === 0 && !saidStacked && world.stacked) {
      saidStacked = true;
      ctx.toast('叠好了。先跳上箱子，再跳上高台。', 3600);
    }
    if (world.surface.isOpen() && p.x < -8.9 && ctx.stage < 3) {
      ctx.setStage(3);
      ctx.toast('通道开了。', 3200);
    }
    if (p.x < -12.9 && ctx.stage < 4) ctx.setStage(4);
    hasHall = validHall(ctx);
    stepFade(dt, ctx);
  };

  return {
    spawn: { position: [-5.2, 1.15, 0.2] as [number, number, number], yaw: -Math.PI / 2, pitch: -0.04 },
    objectives,
    guide,
    update,

    interactions: [
      { id: 'camera', handle: (ctx) => ctx.takeCamera() },
    ],

    photoSubjects: [world.subject],
    portalSurfaces: [world.surface],

    photo: {
      label: (position) => {
        if (position.x < -12) return 'THE DRY ROOM';
        if (position.x < -8) return 'THE DRAIN';
        if (position.y > 2.6) return 'THE LEDGE';
        return 'THE SUNKEN HALL';
      },
      serialPrefix: '045',
      max: 5,
      kindTags: { hall: '大厅', faded: '褪色', plain: '普通' },
      developLabels: { hall: '干燥大厅', faded: '褪色的照片', plain: '普通照片' },
    },

    viewfinder: {
      idleSubject: (ctx) => (ctx.stage === 1 ? '对准北墙的镜子' : '普通取景'),
      idleHint: (ctx) => (ctx.stage === 1 ? '把镜子移到准星中央' : ctx.isTouch ? '点「拍照」' : '按 E 拍照'),
      foundHint: (ctx) => (ctx.isTouch ? '点「拍照」捕捉大厅' : '按 E 拍下大厅'),
      capturedSubject: (_ctx, subject) => (subject ? '大厅已拍下' : '已拍照'),
      developingHint: (_ctx, subject) => (subject ? '正在冲印大厅照片' : '正在显影…'),
    },

    placementReject: (ctx, surface) => {
      const item = ctx.photos.selectedItem;
      if (item && world.fadedIds.has(item.id)) return '这张照片已经褪色了。重新拍一张。';
      return surface.rejectPrompt ?? null;
    },

    onCameraTaken: (ctx) => {
      ctx.toast('已拿到相机。跳下去，拍北墙那面镜子。', 4200);
    },

    stageEvents: { cameraTaken: 1 },

    onPhotoDeveloped: (item, ctx) => {
      if (item.kind === 'hall') {
        startFade(item);
        if (ctx.stage < 2) ctx.setStage(2);
        ctx.toast('照片开始褪色了。快去西面的胶带墙。', 3800);
      } else {
        ctx.toast('这是普通照片。对准北墙的镜子再拍一次。', 4000);
      }
    },

    onPhotoPlaced: (_item, ctx) => {
      ctx.toast('照片已贴好。对准照片交互可取回。', 3600);
    },

    onPortalStarting: (_surface, ctx) => {
      stopFading();
      ctx.toast('墙面正在打开…', 2600);
    },

    onPortalOpened: (_surface, ctx) => {
      ctx.setStage(3);
      ctx.toast('赶上了。走进通道。', 4000);
    },

    onPortalComplete: (_surface, ctx) => {
      ctx.toast('水声停了。往前看看。', 3800);
    },

    narration: {
      idle: (stage) => {
        if (stage === 0) return 'idle-hall';
        if (stage === 1) return 'idle-mirror';
        if (stage === 2) return hasHall ? 'idle-fade' : 'idle-mirror';
        return 'idle-late';
      },
      proximity: { near: 'camera-near', away: 'camera-away' },
    },

    ending: {
      trigger: { min: [-18.2, -1, -3] as [number, number, number], max: [-14.8, 4, 3] as [number, number, number] },
      complete: {
        line: '水退到了门外。',
        button: '继续',
        buttonSub: 'NEXT CHAPTER',
      },
    },

    titleCard: { title: 'LIMINAL FRAME', subtitle: 'THE SUNKEN HALL', story: '大厅沉在水下，照片会褪色。抢在水退之前，把干燥的大厅贴到西墙上。' },
  };
}
