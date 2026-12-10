/**
 * 第四章：THE LAST FRAME — 最后一帧（终章）
 * ---------------------------------------------------------------------------
 * 变奏：**循环门** + **观测镜**，最后一张照片贴到红门上。
 *
 * 世界直接复用第一章的 `Level`（ROOM 043 + 走廊 + 楼梯大厅），只加两样东西：
 *   - 顶层平台边的一面镜子（「最后一帧」的唯一拍摄主体）
 *   - 封在红门前面的一层墙纸（传送面，只接受「终帧」照片）
 *
 * 流程：
 *   拿起相机 → 打开南面的门 → 门厅里的红门把你送进楼梯大厅（循环门）→
 *   搬木箱上观测平台 → 观测镜连出桥 → 上楼拍下平台边的镜子 →
 *   把「终帧」照片贴到红门上 → 墙纸剥落，红门打开 → 白光 → 终局。
 */

import * as THREE from 'three';
import { Level } from '../level';
import type {
  ChapterContext,
  ChapterDefinition,
  ChapterScript,
  PhotoSubject,
  PortalSurface,
} from '../chapter';

class FinaleWorld extends Level {
  lastMirror!: PhotoSubject;
  doorSurface!: PortalSurface;

  constructor() {
    super();
    // 循环门的外门改成朝房间里开：默认朝门厅里开，会挡住门厅里看向红门的视线。
    const outer = this.doors[0];
    if (outer) outer.open = 1.52;
    this.buildFinale();
  }

  private buildFinale() {
    const m = this.mats;

    // the inner door of the vestibule is red: give it its own prompt so the two doors are told apart
    const inner = this.getInteractable('loopdoor2');
    if (inner) inner.label = '打开红门';

    // a standing mirror at the north edge of the exit landing
    const mirror = this.createMirrorSubject({
      id: 'last-mirror',
      center: [23.75, 5.95, -2.93],
      width: 0.9,
      height: 2.2,
      kind: 'final',
      label: 'THE LAST FRAME',
      subjectText: '发现最后一帧',
      captureHint: '按 E 拍下最后一帧',
      plaque: { text: 'FRAME 036', y: 4.76, width: 0.36, zOffset: 0.02 },
      smudges: { count: 8, xSpread: 0.6, yMin: 5.0, ySpan: 1.9 },
    });
    this.lastMirror = mirror.subject;

    // what the mirror shows: the room you started in, seen from its door
    this.buildStartRoomDiorama();

    // wallpaper sealed over the red door: only the last frame opens it
    this.doorSurface = this.createPortalSurface({
      id: 'last-frame',
      accepts: ['final'],
      center: [24.16, 5.75, -1.55],
      width: 1.16,
      height: 2.2,
      depth: 0.04,
      strips: 10,
      normal: [-1, 0, 0],
      region: { min: [23.9, 4.7, -2.2], max: [24.3, 6.9, -0.9] },
      landingPoint: [24.1, 5.75, -1.55],
      landingWidth: 1.0,
      landingHeight: 2.0,
      frameOffset: -0.05,
      lightPosition: [25.6, 6.4, -1.55],
      ringPosition: [24.05, 5.75, -1.55],
      bodyHalf: [0.08, 1.1, 0.58],
      prompt: '把「终帧」照片贴到红门上',
      rejectPrompt: '请选中「终帧」照片',
    });

    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xd8cba6, roughness: 0.9 });
    for (const [ty, tz, rot] of [
      [6.85, -2.13, 0.3],
      [6.85, -0.97, -0.4],
      [4.68, -2.13, -0.2],
      [4.68, -0.97, 0.5],
    ] as [number, number, number][]) {
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.2, 0.09), tapeMat);
      tape.position.set(24.13, ty, tz);
      tape.rotation.x = rot;
      this.group.add(tape);
    }
  }

  /** 镜子里是出发的那间房：地毯、书桌、台灯、绿门。只能透过镜面看到，没有碰撞。 */
  private buildStartRoomDiorama() {
    const m = this.mats;
    const g = new THREE.Group();
    const x1 = 22.75;
    const x2 = 24.35;
    const zNear = -2.96;
    const zFar = -4.9;
    const y0 = 5.05;
    const y1 = 7.1;
    const w = x2 - x1;
    const d = zNear - zFar;
    const h = y1 - y0;
    const cx = (x1 + x2) / 2;
    const cy = (y0 + y1) / 2;
    const cz = (zNear + zFar) / 2;
    const opt = { collider: false, placeable: false, group: g, cast: false, tile: 1.6 };

    this.addBox(w + 0.24, 0.1, d, cx, y0 - 0.05, cz, m.carpet, opt);
    this.addBox(0.12, h, d, x1, cy, cz, m.wall, opt);
    this.addBox(0.12, h, d, x2, cy, cz, m.wall, opt);
    this.addBox(w + 0.24, 0.1, d, cx, y1 + 0.05, cz, m.ceiling, opt);
    this.addBox(w + 0.24, h, 0.12, cx, cy, zFar, m.wall, opt);
    // 镜面两侧的墙面，把镜框围起来
    this.addBox(0.5, h, 0.05, 23.0, cy, -2.99, m.wall, opt);
    this.addBox(0.1, h, 0.05, 24.3, cy, -2.99, m.wall, opt);

    // rug
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 1.4),
      new THREE.MeshStandardMaterial({ map: m.carpet.map, color: 0x8e5b48, roughness: 1 }),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(23.6, y0 + 0.012, -3.9);
    g.add(rug);

    // desk, lamp and the camera that was left there
    this.addBox(0.9, 0.05, 0.5, 23.3, y0 + 0.72, -4.5, m.woodDark, opt);
    this.addBox(0.05, 0.7, 0.46, 22.88, y0 + 0.35, -4.5, m.woodDark, opt);
    this.addBox(0.05, 0.7, 0.46, 23.72, y0 + 0.35, -4.5, m.woodDark, opt);
    this.addBox(0.06, 0.2, 0.06, 23.1, y0 + 0.85, -4.5, m.black, opt);
    this.addBox(0.2, 0.12, 0.14, 23.1, y0 + 0.99, -4.5, m.lampWarm, opt);
    this.addBox(0.14, 0.09, 0.08, 23.45, y0 + 0.79, -4.44, m.black, opt);
    const deskLamp = new THREE.PointLight(0xffc78f, 5, 3.4, 2);
    deskLamp.position.set(23.1, y0 + 0.95, -4.3);
    g.add(deskLamp);

    // the green door you walked in through
    this.addBox(0.86, 2.0, 0.06, 23.9, y0 + 1.0, zFar + 0.09, m.greenPaint, opt);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m.brass);
    knob.position.set(23.58, y0 + 1.0, zFar + 0.14);
    g.add(knob);

    // bed
    this.addBox(0.7, 0.4, 1.5, 24.0, y0 + 0.2, -3.75, m.fabric, opt);
    this.addBox(0.5, 0.1, 0.3, 24.0, y0 + 0.45, -4.3, m.cream, opt);

    // ceiling light
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), m.lampWarm);
    panel.rotation.x = Math.PI / 2;
    panel.position.set(23.6, y1 - 0.01, -3.9);
    g.add(panel);
    const ceilingLight = new THREE.PointLight(0xffd9a8, 8, 4.6, 2);
    ceilingLight.position.set(23.6, y1 - 0.25, -3.9);
    g.add(ceilingLight);

    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.receiveShadow = true;
        mesh.castShadow = false;
      }
    });
    this.group.add(g);
  }
}

export const chapter4: ChapterDefinition = {
  id: 'ch4',
  index: 3,
  title: 'THE LAST FRAME',
  titleZh: '最后一帧',
  subtitle: 'THE DOOR WAS IN THE ROOM ALL ALONG',
  subtitleZh: '门一直都在房间里',
  musicId: 'ch4',

  create() {
    const world = new FinaleWorld();
    const script = buildScript(world);
    return { world, script };
  },
};

function buildScript(world: FinaleWorld): ChapterScript {
  /* ---------------- 阶段目标文案 ---------------- */

  const objectives = [
    (ctx: { isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return { title: '拿起相机', sub: `相机还在书桌上。走过去，对准它，${interact}。` };
    },
    (ctx: { isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return {
        title: '打开南面的门',
        sub: `东面的墙已经封死了，只剩南面那扇门。对准门板${interact}，走进小门厅，再打开里面的红门。`,
      };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '借木箱跳上观测平台',
        sub: touch
          ? '点「交互」抓取和放下木箱。搬到矮平台边，先跳上箱子，再跳上平台。'
          : '左键抓取和放下木箱。搬到矮平台边，按空格先跳上箱子，再跳上平台。',
      };
    },
    (ctx: { isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return { title: '用观测镜连接两段楼梯', sub: `站在平台上，对准三脚架${interact}。把菱形移入圆环并保持不动。` };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '拍下红门旁的镜子',
        sub: touch
          ? '从第一段楼梯上去，过斜桥，再上第二段楼梯。点「相机」对准平台边的镜子，点「拍照」。'
          : '从第一段楼梯上去，过斜桥，再上第二段楼梯。按 E 举起相机对准平台边的镜子，再按 E 拍照。',
      };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '把「终帧」照片贴到红门上',
        sub: touch
          ? '红门被一层墙纸封着。选中「终帧」照片，对准红门，点「放置」。'
          : '红门被一层墙纸封着。选中「终帧」照片，对准红门，按 G 放置。',
      };
    },
    () => ({ title: '穿过红门', sub: '往前走进门后的白光。' }),
  ];

  /* ---------------- 指引点 ---------------- */

  const guide = (ctx: ChapterContext) => {
    const point = new THREE.Vector3();
    const p = ctx.player.body.position;
    switch (ctx.stage) {
      case 0:
        point.copy(world.cameraPickupBase);
        point.y += 0.26;
        return { point, label: '相机' };
      case 1:
        if (!world.loopDoorOpen) {
          point.set(1.8, 1.1, 5.0);
          return { point, label: '南面的门' };
        }
        point.set(1.8, 1.1, 6.7);
        return { point, label: '门厅里的红门' };
      case 2: {
        const crate = world.props.find((prop) => prop.id === 'crate-0.7')?.body.position;
        if (ctx.canUseSight()) {
          point.copy(world.sightPos);
          return { point, label: '观测镜' };
        }
        if (crate && ctx.grabbed?.id !== 'crate-0.7' && (crate.z < 5.32 || crate.x < 13.1 || crate.x > 17)) {
          point.set(crate.x, crate.y + 0.55, crate.z);
          return { point, label: '木箱' };
        }
        point.set(14.8, 1.38, 6.26);
        return { point, label: '观测平台' };
      }
      case 3:
        point.copy(world.sightPos);
        return { point, label: '观测镜' };
      case 4: {
        if (p.x >= 22.9 && p.y > 4.2) {
          point.copy(world.lastMirror.mesh.position);
          return { point, label: '镜子' };
        }
        if (p.y > 1.9 && p.x > 15) {
          point.set(18.2, 2.9, -0.05);
          return { point, label: '新出现的斜桥' };
        }
        point.set(13.45, 0.62, 1.4);
        return { point, label: '第一段楼梯' };
      }
      case 5:
        point.set(24.1, 5.75, -1.55);
        return { point, label: '红门' };
      default:
        point.set(25.2, 5.6, -1.55);
        return { point, label: '出口' };
    }
  };

  /* ---------------- 每帧触发 ---------------- */

  const update = (_dt: number, ctx: ChapterContext) => {
    const p = ctx.position;
    if (ctx.stage === 2 && ctx.canUseSight()) ctx.setStage(3);
    if (world.bridgeFormed && ctx.stage < 4) ctx.setStage(4);
    if (world.bridgeFormed && p.x > 22.9 && p.y > 4.2 && ctx.stage < 4) ctx.setStage(4);
  };

  /* ---------------- 观测镜 ---------------- */

  const sight = {
    anchor: [world.sightAnchor.x, world.sightAnchor.y, world.sightAnchor.z] as [number, number, number],
    pos: [world.sightPos.x, world.sightPos.y, world.sightPos.z] as [number, number, number],
    target: [world.sightTarget.x, world.sightTarget.y, world.sightTarget.z] as [number, number, number],
    markerTips: world.markerTips,
    interactableId: 'sight',
    stage: 3,
    alignedStage: 4,
    alignedToast: '桥连上了。上楼——红门旁边多了一面镜子。',
    lockedLabel: '先跳上观测平台',
    lockedToast: '把木箱搬到矮平台边，先跳上箱子，再跳上平台。',
    alreadyToast: 'THE ROOM HAS ALREADY AGREED.',
    isComplete: () => world.bridgeFormed,
    onProgress: (align: number) => {
      world.previewBridge(align);
    },
    onAligned: () => {
      world.formBridge();
    },
  };

  return {
    spawn: { position: [1.6, 1.15, 1.4] as [number, number, number], yaw: Math.PI, pitch: -0.02 },
    objectives,
    guide,
    update,

    interactions: [
      {
        id: 'camera',
        handle: (ctx) => ctx.takeCamera(),
      },
      {
        id: 'loopdoor',
        handle: (ctx) => {
          if (!world.loopDoorOpen) {
            world.useLoopDoor();
            ctx.audio.door();
            ctx.toast('门开了。里面是一个很小的门厅。', 3200);
          } else {
            world.closeLoopDoor2();
            ctx.audio.door();
          }
        },
      },
      {
        id: 'loopdoor2',
        handle: (ctx) => {
          if (!world.loopDoor2Open) {
            world.useLoopDoor2();
            ctx.audio.door();
          }
          ctx.loopTeleport({
            position: [13.6, 1.15, 0.5],
            yaw: -Math.PI / 2,
            pitch: 0,
            hold: 700,
            toast: '门后不是走廊。是楼梯。',
            onComplete: () => {
              world.closeLoopDoor2();
              ctx.setStage(2);
            },
          });
        },
      },
      {
        id: 'sight',
        handle: (ctx) => {
          if (sight.isComplete()) {
            ctx.toast(sight.alreadyToast, 2400);
            return;
          }
          if (!ctx.canUseSight()) {
            ctx.audio.error();
            ctx.toast(sight.lockedToast, 3800);
            return;
          }
          ctx.enterSight();
        },
      },
      {
        id: 'exit',
        handle: (ctx) => {
          ctx.audio.error();
          ctx.toast('门被墙纸封着。得先贴上一张照片。', 3000);
        },
      },
    ],

    photoSubjects: [world.lastMirror],
    portalSurfaces: [world.doorSurface],

    photo: {
      label: (position) => {
        if (position.x > 23) return 'THE LANDING';
        if (position.x > 12.5) return 'THE STAIRWELL';
        if (position.x > 6.5) return 'THE CORRIDOR';
        return 'ROOM 043';
      },
      serialPrefix: '046',
      max: 3,
      kindTags: { final: '终帧', plain: '普通' },
      developLabels: { final: '最后一帧', plain: '普通照片' },
    },

    viewfinder: {
      idleSubject: (ctx) => (ctx.stage === 4 ? '对准平台边的镜子' : '普通取景'),
      idleHint: (ctx) => (ctx.stage === 4 ? '把镜子移到准星中央' : ctx.isTouch ? '点「拍照」' : '按 E 拍照'),
      foundHint: (ctx) => (ctx.isTouch ? '点「拍照」捕捉最后一帧' : '按 E 拍下最后一帧'),
      capturedSubject: (_ctx, subject) => (subject ? '最后一帧已拍下' : '已拍照'),
      developingHint: (_ctx, subject) => (subject ? '正在冲印最后一帧' : '正在显影…'),
    },

    placementReject: (_ctx, surface) => (surface.id === 'last-frame' ? surface.rejectPrompt ?? null : null),

    onCameraTaken: (ctx) => {
      ctx.toast('已拿到相机。房间里唯一没走过的，是南面那扇门。', 4600);
    },

    stageEvents: { cameraTaken: 1 },

    onPhotoDeveloped: (item, ctx) => {
      if (item.kind === 'final') {
        if (ctx.stage < 5) ctx.setStage(5);
        ctx.toast('最后一帧显影了。把它贴到红门上。', 3800);
      } else {
        ctx.toast('这是普通照片。红门旁边那面镜子才是要拍的。', 4200);
      }
    },

    onPhotoPlaced: (_item, ctx) => {
      ctx.toast('照片已贴好。对准照片交互可取回。', 3800);
    },

    onPortalStarting: (_surface, ctx) => {
      ctx.toast('照片盖住了红门。墙纸正在剥落…', 2800);
    },

    onPortalOpened: (_surface, ctx) => {
      world.openExit();
      ctx.setStage(6);
      ctx.toast('红门开了。', 4200);
    },

    onPortalComplete: (_surface, ctx) => {
      ctx.toast('往前走。门后是白光。', 4200);
    },

    sight,

    narration: {
      idle: (stage, inSight) => {
        if (inSight) return 'idle-sight';
        if (stage === 0) return 'idle-room';
        if (stage === 1) return 'idle-door';
        if (stage === 2) return 'idle-stairs';
        if (stage === 4) return 'idle-mirror';
        if (stage === 5) return 'idle-last';
        return 'idle-late';
      },
      proximity: { near: 'camera-near', away: 'camera-away' },
    },

    ending: {
      trigger: { min: [24.9, 4.2, -100] as [number, number, number], max: [100, 100, 100] as [number, number, number] },
      condition: () => world.exitOpened,
      cinematic: {
        to: [25.6, 6.15, -1.55],
        lookAt: [27.6, 6.0, -1.55],
        fovStart: 55,
        fovEnd: 72,
        duration: 5.4,
        blankPhotos: 5,
        photoSlots: [
          [25.3, 6.5, -0.9],
          [25.8, 5.3, -2.2],
          [26.3, 6.6, -1.2],
          [26.7, 5.1, -2.5],
          [25.1, 5.6, -2.6],
          [26.5, 6.1, 0.1],
          [27.0, 5.8, -1.7],
          [25.6, 6.8, -1.7],
          [26.9, 6.9, -0.7],
        ],
      },
      screen: {
        kicker: 'ROOM 043 — YOU NEVER LEFT',
        title: 'THE LAST<br /><i>FRAME</i>',
        line: 'The door opened onto the room you started in.<br />It always does.',
        quote: '“EVERY EXIT IS A PHOTOGRAPH<br />OF THE ROOM YOU LEFT.”',
        button: 'RETURN TO ROOM 043',
        buttonSub: 'the camera is still warm',
      },
      complete: {
        line: '门后是同一个房间。',
        button: '继续',
        buttonSub: 'NEXT CHAPTER',
      },
    },

    titleCard: { title: 'LIMINAL FRAME', subtitle: 'THE LAST FRAME', story: '门后还是门。走到最后一帧，你会回到出发的那间房。' },
  };
}
