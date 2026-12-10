/**
 * 第一章：ROOM 043 — THE MISSING EXIT（失真的出口）
 * ---------------------------------------------------------------------------
 * 世界在 `src/level.ts`，这一章的「脚本」在这里：
 * 阶段目标文案、指引点、每帧触发、交互物接线、照片主体、传送面、结局。
 *
 * 文案与重构前逐字一致。
 */

import * as THREE from 'three';
import { Level } from '../level';
import type { ChapterDefinition, ChapterContext, ChapterScript } from '../chapter';

export const chapter1: ChapterDefinition = {
  id: 'ch1',
  index: 0,
  title: 'THE MISSING EXIT',
  titleZh: '失真的出口',
  subtitle: 'ROOM 043 · 03:14',
  subtitleZh: '房间 043 · 03:14',
  musicId: 'ch1',

  create() {
    const world = new Level();
    const script = buildScript(world);
    return { world, script };
  },
};

function buildScript(world: Level): ChapterScript {
  /* ---------------- 阶段目标文案 ---------------- */

  const objectives = [
    (ctx: { stage: number; isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return { title: '拿起相机', sub: `走到亮着台灯的书桌前，对准桌上的相机，${interact}。` };
    },
    (ctx: { stage: number; isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '拍下铜框镜子里的走廊',
        sub: touch ? '点「相机」，对准镜子，看到「发现异常走廊」后点「拍照」。' :
          '按 E 举起相机，将镜子移到准星中央。看到「发现异常走廊」后再按 E 拍照。',
      };
    },
    (ctx: { stage: number; isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '把走廊照片贴到标记墙上',
        sub: touch ? '选中「走廊」照片，对准绿色 EXIT 牌下贴着胶带的墙，点「放置」。' :
          '选中「走廊」照片，对准绿色 EXIT 牌下贴着胶带的墙，按 G 放置。',
      };
    },
    () => ({ title: '走进照片打开的通道', sub: '穿过刚打开的墙面。' }),
    () => ({ title: '走到走廊尽头', sub: '一直往前，进入有两段断开楼梯的大厅。' }),
    (ctx: { stage: number; isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '借木箱跳上观测平台',
        sub: touch ? '点「交互」抓取和放下木箱。搬到矮平台边，先跳上箱子，再跳上平台。' :
          '左键抓取和放下木箱。搬到矮平台边，按空格先跳上箱子，再跳上平台。',
      };
    },
    (ctx: { stage: number; isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return { title: '用观测镜连接两段楼梯', sub: `站在平台上，对准三脚架${interact}。把菱形移入圆环并保持不动。` };
    },
    () => ({ title: '沿楼梯和新桥前往红门', sub: '回到地面，从第一段楼梯上去，过斜桥后继续上楼。' }),
    (ctx: { stage: number; isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return { title: '打开红门', sub: `走近红门，对准门板${interact}。` };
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
        point.copy(world.mirrorGlass.position);
        return { point, label: '铜框镜子' };
      case 2:
        point.set(6.36, 1.5, 0.5);
        return { point, label: '贴胶带的墙' };
      case 3:
        point.set(6.7, 1.45, 0.5);
        return { point, label: '走廊入口' };
      case 4:
        point.set(12.5, 1.45, 0.5);
        return { point, label: '走廊尽头' };
      case 5: {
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
      case 6:
        point.copy(world.sightPos);
        return { point, label: '观测镜' };
      case 7: {
        if (p.x >= 18.6 && p.z < -0.6 && p.y > 2.7) {
          point.set(23.1, 5, -1.55);
          return { point, label: '第二段楼梯' };
        }
        if (p.y > 1.9 && p.x > 15) {
          point.set(18.2, 2.9, -0.05);
          return { point, label: '新出现的斜桥' };
        }
        point.set(13.45, 0.62, 1.4);
        return { point, label: '第一段楼梯' };
      }
      default:
        point.set(24.22, 5.65, -1.55);
        return { point, label: ctx.stage === 8 ? '红门' : '出口' };
    }
  };

  /* ---------------- 每帧触发（阶段推进） ---------------- */

  const update = (_dt: number, ctx: ChapterContext) => {
    const p = ctx.position;
    if (world.portalOpen && p.x > 7.15 && ctx.stage < 4) {
      ctx.setStage(4);
      ctx.toast('沿走廊走到底。', 3600);
    }
    if (p.x > 12.75 && ctx.stage >= 4 && ctx.stage < 5) {
      ctx.setStage(5);
      ctx.toast('右边的矮平台上有一台观测镜。', 4200);
    }
    if (ctx.stage === 5 && ctx.canUseSight()) ctx.setStage(6);
    if (world.bridgeFormed && ctx.stage < 6) {
      ctx.setStage(7);
    }
    if (world.bridgeFormed && p.x > 23.0 && p.y > 4.2) {
      if (ctx.stage < 7) ctx.setStage(7);
      if (ctx.stage < 8) {
        ctx.setStage(8);
        ctx.toast('走近红门，看到开门提示后交互。', 3600);
      }
    }
  };

  /* ---------------- 观测镜 ---------------- */

  const sight = {
    anchor: [world.sightAnchor.x, world.sightAnchor.y, world.sightAnchor.z] as [number, number, number],
    pos: [world.sightPos.x, world.sightPos.y, world.sightPos.z] as [number, number, number],
    target: [world.sightTarget.x, world.sightTarget.y, world.sightTarget.z] as [number, number, number],
    markerTips: world.markerTips,
    interactableId: 'sight',
    stage: 6,
    alignedStage: 7,
    alignedToast: '走上第一段楼梯，穿过新出现的桥。',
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
    spawn: { position: [0, 1.15, 2.9] as [number, number, number], yaw: -0.32, pitch: -0.02 },
    objectives,
    guide,
    update,

    onStage: (stage: number) => {
      if (stage === 7) world.setExitEnabled(true);
    },

    /* ---------------- 交互物接线 ---------------- */

    interactions: [
      {
        id: 'camera',
        handle: (ctx) => {
          ctx.takeCamera();
        },
      },
      {
        id: 'loopdoor',
        handle: (ctx) => {
          if (!world.loopDoorOpen) {
            world.useLoopDoor();
            ctx.audio.door();
            ctx.toast('THE DOOR OPENS INTO A SMALL DARK PLACE.', 3200);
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
            position: [1.8, 1.05, 3.55],
            yaw: 0,
            pitch: -0.02,
            toast: 'YOU NEVER LEFT.',
            onComplete: () => world.closeLoopDoor2(),
          });
        },
      },
      {
        id: 'staffdoor',
        handle: (ctx) => {
          ctx.audio.error();
          ctx.toast('LOCKED. THE HANDLE IS WARM.', 3000);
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
          if (!world.bridgeFormed) {
            ctx.audio.error();
            ctx.toast('NOT YET. THE STAIRS HAVE NOT AGREED.', 3000);
            return;
          }
          if (world.exitOpened) return;
          world.openExit();
          ctx.audio.door();
          ctx.setStage(9);
          ctx.toast('红门打开了。走进门后的白光。', 4600);
          const exit = world.getInteractable('exit');
          if (exit) exit.enabled = false;
        },
      },
    ],

    /* ---------------- 照片 ---------------- */

    photoSubjects: [world.photoSubject],
    portalSurfaces: [world.portalSurface],

    photo: {
      label: (position) => {
        if (position.x > 23) return 'THE OTHER SIDE';
        if (position.x > 12.5) return 'THE STAIRWELL';
        if (position.x > 6.5) return 'THE CORRIDOR';
        return 'ROOM 043';
      },
      serialPrefix: '043',
      max: 9,
      kindTags: { corridor: '走廊', plain: '普通' },
      developLabels: { corridor: '异常走廊', plain: '普通照片' },
    },

    viewfinder: {
      idleSubject: (ctx) => (ctx.stage === 1 ? '对准铜框镜子' : '普通取景'),
      idleHint: (ctx) => (ctx.stage === 1 ? '把铜框镜子移到准星中央' : ctx.isTouch ? '点「拍照」' : '按 E 拍照'),
      foundHint: (ctx) => (ctx.isTouch ? '点「拍照」捕捉走廊' : '按 E 拍下走廊'),
      capturedSubject: (_ctx, subject) => (subject ? '走廊已拍下' : '已拍照'),
      developingHint: (_ctx, subject) => (subject ? '正在冲印走廊照片' : '正在显影…'),
    },

    placementReject: (ctx, surface) => {
      if (ctx.stage !== 2) return null;
      return surface.rejectPrompt ?? null;
    },

    onCameraTaken: (ctx) => {
      ctx.toast('已拿到相机。去拍铜框镜子里的走廊。', 4200);
    },

    stageEvents: { cameraTaken: 1 },

    onPhotoDeveloped: (item, ctx) => {
      const hasCorridor = ctx.photos.items.some((p) => p.kind === 'corridor');
      ctx.toast(
        ctx.stage === 1 && !hasCorridor
          ? '这是普通照片。对准铜框镜子，等到出现「发现异常走廊」再拍。'
          : '照片已显影。',
        4200,
      );
      if (item.kind === 'corridor' && ctx.stage < 2) {
        ctx.setStage(2);
        ctx.toast('走廊照片已选中。对准 EXIT 牌下的胶带墙。', 3400);
      }
    },

    onPhotoPlaced: (item, ctx, surfaceId) => {
      const movedCorridor = item.kind === 'corridor';
      const onWall = surfaceId === 'portal';
      if (ctx.stage === 2 && onWall && !movedCorridor) {
        ctx.toast('普通照片已贴好。选中「走廊」照片才能打开通道。', 4100);
      } else if (ctx.stage === 2 && movedCorridor) {
        ctx.toast('走廊照片贴在了这里。对准照片交互取回，再贴到 EXIT 牌下的胶带墙上。', 4100);
      } else {
        ctx.toast('照片已贴好。对准照片交互可取回。', 4100);
      }
    },

    onPortalStarting: (_surface, ctx) => {
      ctx.toast('墙面正在打开…', 2600);
      if (ctx.stage < 2) ctx.setStage(2);
    },

    onPortalOpened: (_surface, ctx) => {
      ctx.setStage(3);
      ctx.toast('门开了。走进照片里的走廊。', 4200);
    },

    onPortalComplete: (_surface, ctx) => {
      ctx.toast('沿走廊往前，看看尽头有什么。', 4600);
      window.setTimeout(() => {
        ctx.toast('通道是你自己贴出来的。任何表面都能贴照片——多拍几张，试着把别处也贴到墙上。', 5200);
      }, 4800);
    },

    /* ---------------- 观测镜 ---------------- */

    sight,

    /* ---------------- 旁白 ---------------- */

    narration: {
      idle: (stage, sight) => {
        if (sight) return 'idle-sight';
        if (stage === 0) return 'idle-room';
        if (stage === 1) return 'idle-camera';
        if (stage === 2) return 'idle-photo';
        if (stage === 5 || stage === 6) return 'idle-stairs';
        return 'idle-late';
      },
      proximity: { near: 'camera-near', away: 'camera-away' },
    },

    /* ---------------- 结局 ---------------- */

    ending: {
      trigger: { min: [24.9, 4.2, -100] as [number, number, number], max: [100, 100, 100] as [number, number, number] },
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
        kicker: 'ROOM 043 — NO LONGER FOUND',
        title: 'THE MISSING<br /><i>EXIT</i>',
        line: 'You did not find the way out.<br />You made one.',
        quote: '“THE WORLD IS NOT WHAT YOU SEE.<br />IT IS WHAT YOU PUT ON THE WALL.”',
        button: 'RETURN TO ROOM 043',
        buttonSub: 'it will not be exactly the same',
      },
      complete: {
        line: '门在你身后合上了。',
        button: '继续',
        buttonSub: 'NEXT CHAPTER',
      },
    },

    titleCard: { title: 'LIMINAL FRAME', subtitle: 'THE MISSING EXIT', story: '043 房的出口被墙纸封死了。相机里拍到的那条走廊，也许是唯一的门。' },
  };
}
