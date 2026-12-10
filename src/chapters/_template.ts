/**
 * 章节模板 —— 最小可通关的一章。
 * ---------------------------------------------------------------------------
 * 这份文件是写新章节的起点，也是自动化验证里的「最小闭环」样本。
 * 它不进入章节列表（见 `src/chapters/index.ts`），只通过
 * `window.__lf.gotoId('template')` 加载。
 *
 * 流程：拿起相机 → 拍下镜子 → 把照片贴到胶带墙 → 走进通道 → 到达终点。
 *
 * 想看完整的预制件用法，请读 `docs/chapters.md`。
 */

import * as THREE from 'three';
import { WorldBase } from '../world-base';
import type {
  CameraPickup,
  ChapterContext,
  ChapterDefinition,
  ChapterScript,
  PhotoSubject,
  PortalSurface,
} from '../chapter';

class TemplateWorld extends WorldBase {
  subject!: PhotoSubject;
  surface!: PortalSurface;

  constructor() {
    super();
    this.build();
  }

  private build() {
    const m = this.mats;

    /* ---------------- 房间 ---------------- */

    // floor & ceiling
    this.addBox(8, 0.3, 8, 0, -0.15, 0, m.carpet, { tile: 3 });
    this.addBox(8, 0.2, 8, 0, 3.35, 0, m.ceiling, { tile: 2.6 });

    // north wall (mirror side)
    this.addBox(8, 3.35, 0.22, 0, 1.675, -4.06, m.wall, { tile: 2.2 });
    // west wall
    this.addBox(0.22, 3.35, 8, -4.06, 1.675, 0, m.wall, { tile: 2.2 });
    // south wall
    this.addBox(8, 3.35, 0.22, 0, 1.675, 4.06, m.wall, { tile: 2.2 });
    // east wall — split around the portal opening (z ∈ [-1, 1])
    this.addBox(0.22, 3.35, 3, 4.06, 1.675, -2.5, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.35, 3, 4.06, 1.675, 2.5, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.45, 2, 4.06, 3.175, 0, m.wall, { tile: 2.2 });

    /* ---------------- 走廊（通道之后） ---------------- */

    this.addBox(6, 0.22, 3, 7, -0.11, 0, m.carpet, { tile: 2.4, collider: false });
    this.addColliderOnly(6, 0.3, 3, 7, -0.15, 0);
    this.addBox(6, 3.1, 0.18, 7, 1.55, -1.5, m.wall, { tile: 2.1 });
    this.addBox(6, 3.1, 0.18, 7, 1.55, 1.5, m.wall, { tile: 2.1 });
    this.addBox(6, 0.16, 3, 7, 3.1, 0, m.ceiling, { tile: 2 });
    this.addBox(0.22, 3.35, 3, 10, 1.675, 0, m.wall, { tile: 2.2 });

    /* ---------------- 家具 ---------------- */

    // a table for the camera
    this.addBox(1.4, 0.08, 0.7, -2.2, 0.74, -2.4, m.wood, { tile: 1, cast: true });
    this.addColliderOnly(1.4, 0.78, 0.7, -2.2, 0.39, -2.4);
    for (const [lx, lz] of [[-0.6, -0.28], [0.6, -0.28], [-0.6, 0.28], [0.6, 0.28]]) {
      this.addBox(0.07, 0.7, 0.07, -2.2 + lx, 0.35, -2.4 + lz, m.woodDark, {
        tile: 0.6,
        collider: false,
        placeable: false,
      });
    }

    /* ---------------- 可拍摄主体（镜子） ---------------- */

    const mirror = this.createMirrorSubject({
      id: 'mirror',
      center: [0, 1.6, -3.95],
      width: 1.6,
      height: 2.8,
      plaque: { text: 'SERVICE MIRROR 001', y: 0.28 },
      kind: 'portal',
      label: 'THE TEMPLATE',
      subjectText: '发现异常',
      captureHint: '按 E 拍下',
    });
    this.subject = mirror.subject;

    /* ---------------- 传送面（胶带墙） ---------------- */

    this.surface = this.createPortalSurface({
      id: 'taped-wall',
      accepts: ['portal'],
      center: [4.06, 1.45, 0],
      width: 2,
      height: 2.9,
      normal: [-1, 0, 0],
      region: { min: [3.8, 0.1, -1.0], max: [4.2, 3.0, 1.0] },
      landingPoint: [4.005, 1.45, 0],
      landingWidth: 1.75,
      landingHeight: 2.63,
      frameOffset: -0.05,
      lightPosition: [5.6, 2.2, 0],
      ringPosition: [3.97, 1.45, 0],
      bodyHalf: [0.1, 1.45, 1.0],
      prompt: '贴上照片，打开通道',
      rejectPrompt: '请选中「异常」照片',
    });

    /* ---------------- 相机 ---------------- */

    this.cameraPickup = this.createCameraPickup({
      position: [-2.2, 0.79, -2.4],
      rotationY: -0.4,
      label: '拿起相机',
    });

    /* ---------------- 氛围与灯光 ---------------- */

    this.createDust({
      regions: [
        { min: [-3.8, 0.1, -3.8], max: [3.8, 3.0, 3.8], count: 260 },
        { min: [4.2, 0.1, -1.3], max: [9.8, 2.9, 1.3], count: 120 },
      ],
    });

    this.addLights([
      { type: 'hemisphere', sky: 0xc2cbc4, ground: 0x4e4438, intensity: 0.5 },
      { type: 'ambient', color: 0x9a917f, intensity: 0.3 },
      { type: 'point', color: 0xffc98e, intensity: 9, distance: 9, decay: 1.8, position: [0, 2.9, 0] },
      { type: 'point', color: 0xffc78f, intensity: 4, distance: 7, decay: 1.8, position: [7, 2.8, 0] },
      { type: 'point', color: 0xffca8c, intensity: 1.6, distance: 1.8, decay: 2, position: [-2.2, 1.1, -2.3] },
    ]);

    this.batchStaticBoxes();
  }
}

export const templateChapter: ChapterDefinition = {
  id: 'template',
  index: 1,
  title: 'TEMPLATE ROOM',
  titleZh: '模板房间',
  subtitle: 'A MINIMAL COMPLETE CHAPTER',
  subtitleZh: '一个最小可通关的章节',
  musicId: 'template',

  create() {
    const world = new TemplateWorld();
    const script = buildTemplateScript(world);
    return { world, script };
  },
};

function buildTemplateScript(world: TemplateWorld): ChapterScript {
  const guide = (ctx: ChapterContext) => {
    const point = new THREE.Vector3();
    switch (ctx.stage) {
      case 0:
        point.copy(world.cameraPickup?.base ?? new THREE.Vector3(-2.2, 0.79, -2.4));
        point.y += 0.26;
        return { point, label: '相机' };
      case 1:
        point.copy(world.subject.mesh.position);
        return { point, label: '镜子' };
      case 2:
        point.set(3.95, 1.5, 0);
        return { point, label: '胶带墙' };
      case 3:
        point.set(4.6, 1.45, 0);
        return { point, label: '通道入口' };
      default:
        point.set(9.4, 1.45, 0);
        return { point, label: '走廊尽头' };
    }
  };

  const update = (_dt: number, ctx: ChapterContext) => {
    if (world.surface.isOpen() && ctx.position.x > 4.6 && ctx.stage < 3) {
      ctx.setStage(3);
      ctx.toast('通道开了。走过去。', 3600);
    }
    if (ctx.position.x > 8.6 && ctx.stage < 4) {
      ctx.setStage(4);
    }
  };

  return {
    spawn: { position: [0, 1.15, 2.6] as [number, number, number], yaw: Math.PI, pitch: -0.02 },
    objectives: [
      () => ({ title: '拿起相机', sub: '走到角落的小桌前，对准桌上的相机，按鼠标左键。' }),
      () => ({ title: '拍下镜子里的异常', sub: '按 E 举起相机，把镜子移到准星中央，看到「发现异常」后再按 E 拍照。' }),
      () => ({ title: '把照片贴到胶带墙', sub: '选中「异常」照片，对准东面墙上的胶带，按 G 放置。' }),
      () => ({ title: '走进照片打开的通道', sub: '穿过刚打开的墙面。' }),
      () => ({ title: '走到走廊尽头', sub: '一直往前。' }),
    ],
    guide,
    update,

    interactions: [
      { id: 'camera', handle: (ctx) => ctx.takeCamera() },
    ],

    photoSubjects: [world.subject],
    portalSurfaces: [world.surface],

    photo: {
      label: () => 'TEMPLATE',
      serialPrefix: '000',
      max: 6,
      kindTags: { portal: '异常', plain: '普通' },
      developLabels: { portal: '异常照片', plain: '普通照片' },
    },

    viewfinder: {
      idleSubject: (ctx) => (ctx.stage === 1 ? '对准镜子' : '普通取景'),
      idleHint: (ctx) => (ctx.stage === 1 ? '把镜子移到准星中央' : '按 E 拍照'),
      foundHint: (ctx) => (ctx.isTouch ? '点「拍照」' : '按 E 拍下'),
      capturedSubject: (_ctx, subject) => (subject ? '已拍下' : '已拍照'),
      developingHint: (_ctx, subject) => (subject ? '正在冲印照片' : '正在显影…'),
    },

    placementReject: (_ctx, surface) => surface.rejectPrompt ?? null,

    onCameraTaken: (ctx) => {
      ctx.toast('已拿到相机。去拍那面镜子。', 4000);
    },

    onPhotoDeveloped: (item, ctx) => {
      ctx.toast(item.kind === 'portal' ? '照片已显影。对准东面的胶带墙。' : '这是普通照片。对准镜子再拍一次。', 4000);
      if (item.kind === 'portal' && ctx.stage < 2) ctx.setStage(2);
    },

    onPhotoPlaced: (_item, ctx) => {
      ctx.toast('照片已贴好。对准照片交互可取回。', 3800);
    },

    onPortalStarting: (_surface, ctx) => {
      ctx.toast('墙面正在打开…', 2400);
      if (ctx.stage < 2) ctx.setStage(2);
    },

    onPortalOpened: (_surface, ctx) => {
      ctx.setStage(3);
      ctx.toast('门开了。走进照片里的走廊。', 4000);
    },

    onPortalComplete: (_surface, ctx) => {
      ctx.toast('沿走廊往前看看。', 4000);
    },

    stageEvents: { cameraTaken: 1 },

    narration: {
      idle: (stage) => (stage === 0 ? 'idle-room' : 'idle-late'),
    },

    ending: {
      trigger: { min: [9.2, -5, -5] as [number, number, number], max: [20, 20, 5] as [number, number, number] },
      finale: true,
      cinematic: {
        to: [9.6, 1.6, 0],
        lookAt: [12, 1.5, 0],
        fovStart: 55,
        fovEnd: 68,
        duration: 4.2,
        blankPhotos: 3,
        photoSlots: [
          [9.4, 2.0, -0.4],
          [9.8, 1.2, 0.3],
          [10.2, 1.9, -0.2],
        ],
      },
      screen: {
        kicker: 'TEMPLATE ROOM — FOUND',
        title: 'A MINIMAL<br /><i>CHAPTER</i>',
        line: 'One room. One photograph.<br />One way through.',
        quote: '“COPY THIS FILE AND BUILD<br />YOUR OWN ROOM.”',
        button: 'PLAY IT AGAIN',
        buttonSub: 'the template never changes',
      },
    },

    titleCard: { title: 'LIMINAL FRAME', subtitle: 'TEMPLATE ROOM' },
  };
}
