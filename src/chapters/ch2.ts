/**
 * 第二章：THE ARCHIVE — 档案室
 * ---------------------------------------------------------------------------
 * 变奏：**关灯才看得清的窗** + **双照片接力**。
 *
 * 流程：
 *   拿起相机 → 关灯 → 拍下窗里的「书架」→ 贴到 A 墙 → 通道 A 打开 →
 *   进入第二间档案室 → 关灯 → 拍下窗里的「索引柜」→ 贴到 B 墙 → 通道 B 打开 → 尽头。
 *
 * 灯亮时拍出来的照片是废片（相纸上一片白），贴不到传送面上。
 * 「关灯才能显影」实现成「这张照片算不算数」：章节记录拍照时灯的状态，
 * 显影完成时把废片刷成白片并登记，贴放时用 `placementReject` 拦住。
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

/** 北墙朝向房间的那一面。 */
const WALL_Z = -4.5;
/** 窗洞：宽 1.8、高 2.7（y 0.3 → 3.0）。 */
const WIN_W = 1.8;
const WIN_H = 2.7;
const WIN_Y = 1.65;

class ArchiveWorld extends WorldBase {
  windowA!: PhotoSubject;
  windowB!: PhotoSubject;
  surfaceA!: PortalSurface;
  surfaceB!: PortalSurface;

  /** 灯是开还是关（决定照片算不算数）。 */
  private lit = true;
  /** 0 = 全暗，1 = 全亮（渐变用）。 */
  private lightLevel = 1;
  private roomLights: { light: THREE.Light; base: number; floor: number }[] = [];
  private panelColor = new THREE.Color();
  private panelBase = new THREE.Color();
  private panelMat!: THREE.MeshBasicMaterial;
  private windows: { veil: THREE.Mesh; lights: { light: THREE.PointLight; base: number }[] }[] = [];
  private safelights: { light: THREE.PointLight; base: number }[] = [];

  /** 灯亮时拍出来的废片。 */
  readonly blankIds = new Set<number>();

  constructor() {
    super();
    this.build();
  }

  get isLit() {
    return this.lit;
  }

  toggleLights() {
    this.lit = !this.lit;
    // 两个开关控制同一组灯，标签要一起更新。
    for (const id of ['lights-a', 'lights-b']) {
      const it = this.getInteractable(id);
      if (it) it.label = this.lit ? '关灯' : '开灯';
    }
    return this.lit;
  }

  /** 把一张废片刷成白片（相纸色）。 */
  blankPhoto(item: PhotoItem) {
    const ctx = item.canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = 'rgba(236,229,212,0.93)';
    ctx.fillRect(0, 0, item.canvas.width, item.canvas.height);
    item.texture.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /*  build                                                              */
  /* ------------------------------------------------------------------ */

  private build() {
    this.buildRoomA();
    this.buildCorridor(8.2);
    this.buildRoomB();
    this.buildCorridor(20.4);
    this.buildEndRoom();
    this.buildFurniture();
    this.buildSwitches();
    this.buildLights();
    this.buildAtmosphere();
    this.batchStaticBoxes();
  }

  /* ------------------------------ 第一间 ------------------------------ */

  private buildRoomA() {
    const m = this.mats;

    this.addBox(12, 0.3, 9, 0, -0.15, 0, m.carpet, { tile: 3, cast: false });
    this.addBox(12, 0.2, 9, 0, 3.5, 0, m.ceiling, { tile: 2.6 });

    // north wall — window A opening x[-4.4, -2.6]
    this.addBox(1.6, 3.4, 0.22, -5.2, 1.7, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addBox(8.6, 3.4, 0.22, 1.7, 1.7, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addBox(WIN_W, 0.4, 0.22, -3.5, 3.2, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addBox(WIN_W, 0.3, 0.22, -3.5, 0.15, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addColliderOnly(WIN_W, WIN_H, 0.1, -3.5, WIN_Y, WALL_Z - 0.08);

    // south / west
    this.addBox(12, 3.4, 0.22, 0, 1.7, 4.61, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 9, -6.11, 1.7, 0, m.wall, { tile: 2.2 });

    // east wall — split around portal A (z ∈ [-1, 1])
    this.addBox(0.22, 3.4, 3.5, 6.11, 1.7, -2.75, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 3.5, 6.11, 1.7, 2.75, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.5, 2, 6.11, 3.15, 0, m.wall, { tile: 2.2 });

    // baseboards
    for (const [w, x, z] of [
      [11.8, 0, WALL_Z + 0.02],
      [11.8, 0, 4.48],
    ] as [number, number, number][]) {
      this.addBox(w, 0.14, 0.035, x, 0.07, z, m.woodDark, {
        collider: false,
        placeable: false,
        cast: false,
        tile: 1.2,
      });
    }

    // the window itself + what is behind it
    const a = this.buildWindow({
      id: 'window-a',
      cx: -3.5,
      kind: 'shelf',
      label: 'THE STACKS',
      subjectText: '发现书架',
      captureHint: '按 E 拍下书架',
      plaque: 'OBSERVATION WINDOW A',
      furnish: (g, cx) => this.furnishStacks(g, cx),
    });
    this.windowA = a.subject;

    // portal A
    this.surfaceA = this.createPortalSurface({
      id: 'archive-a',
      accepts: ['shelf'],
      center: [6.06, 1.45, 0],
      width: 2,
      height: 2.9,
      normal: [-1, 0, 0],
      region: { min: [5.8, 0.1, -1.0], max: [6.2, 3.0, 1.0] },
      landingPoint: [6.005, 1.45, 0],
      landingWidth: 1.75,
      landingHeight: 2.63,
      frameOffset: -0.05,
      lightPosition: [7.6, 2.2, 0],
      ringPosition: [5.97, 1.45, 0],
      bodyHalf: [0.1, 1.45, 1.0],
      prompt: '贴上书架照片，打开通道',
      rejectPrompt: '请选中「书架」照片',
    });

    // tape + sign above portal A
    this.tapeMark(5.99, 2.9, -1.0, 0.3);
    this.tapeMark(5.99, 2.9, 1.0, -0.4);
    this.tapeMark(5.99, 0.04, -1.0, -0.2);
    this.tapeMark(5.99, 0.04, 1.0, 0.5);
    const signTex = this.textTexture('A — STACKS', {
      w: 512,
      h: 110,
      color: '#2b2419',
      bg: '#c9b98f',
      size: 44,
    });
    this.addSign(signTex, 0.62, 0.14, 5.97, 3.12, 0, -Math.PI / 2, { bg: m.brass });
  }

  /* ------------------------------ 第二间 ------------------------------ */

  private buildRoomB() {
    const m = this.mats;

    this.addBox(8, 0.3, 9, 14.2, -0.15, 0, m.carpet, { tile: 3, cast: false });
    this.addBox(8, 0.2, 9, 14.2, 3.5, 0, m.ceiling, { tile: 2.6 });

    // west wall — corridor opening z[-1.5, 1.5]
    this.addBox(0.22, 3.4, 3, 10.09, 1.7, -3, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 3, 10.09, 1.7, 3, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.3, 3, 10.09, 3.25, 0, m.wall, { tile: 2.2 });

    // north wall — window B opening x[15.1, 16.9]
    this.addBox(4.9, 3.4, 0.22, 12.65, 1.7, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addBox(1.3, 3.4, 0.22, 17.55, 1.7, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addBox(WIN_W, 0.4, 0.22, 16, 3.2, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addBox(WIN_W, 0.3, 0.22, 16, 0.15, WALL_Z - 0.11, m.wall, { tile: 2.2 });
    this.addColliderOnly(WIN_W, WIN_H, 0.1, 16, WIN_Y, WALL_Z - 0.08);

    // south
    this.addBox(8, 3.4, 0.22, 14.2, 1.7, 4.61, m.wall, { tile: 2.2 });

    // east wall — split around portal B (z ∈ [-1, 1])
    this.addBox(0.22, 3.4, 3.5, 18.31, 1.7, -2.75, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 3.5, 18.31, 1.7, 2.75, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.5, 2, 18.31, 3.15, 0, m.wall, { tile: 2.2 });

    const b = this.buildWindow({
      id: 'window-b',
      cx: 16,
      kind: 'index',
      label: 'THE INDEX',
      subjectText: '发现索引柜',
      captureHint: '按 E 拍下索引柜',
      plaque: 'OBSERVATION WINDOW B',
      furnish: (g, cx) => this.furnishIndex(g, cx),
    });
    this.windowB = b.subject;

    this.surfaceB = this.createPortalSurface({
      id: 'archive-b',
      accepts: ['index'],
      center: [18.26, 1.45, 0],
      width: 2,
      height: 2.9,
      normal: [-1, 0, 0],
      region: { min: [18.0, 0.1, -1.0], max: [18.4, 3.0, 1.0] },
      landingPoint: [18.205, 1.45, 0],
      landingWidth: 1.75,
      landingHeight: 2.63,
      frameOffset: -0.05,
      lightPosition: [19.8, 2.2, 0],
      ringPosition: [18.17, 1.45, 0],
      bodyHalf: [0.1, 1.45, 1.0],
      prompt: '贴上索引照片，打开通道',
      rejectPrompt: '请选中「索引」照片',
    });

    this.tapeMark(18.19, 2.9, -1.0, 0.3);
    this.tapeMark(18.19, 2.9, 1.0, -0.4);
    this.tapeMark(18.19, 0.04, -1.0, -0.2);
    this.tapeMark(18.19, 0.04, 1.0, 0.5);
    const signTex = this.textTexture('B — INDEX', {
      w: 512,
      h: 110,
      color: '#2b2419',
      bg: '#c9b98f',
      size: 44,
    });
    this.addSign(signTex, 0.62, 0.14, 18.17, 3.12, 0, -Math.PI / 2, { bg: m.brass });
  }

  /* ------------------------------ 通道 ------------------------------ */

  private buildCorridor(cx: number) {
    const m = this.mats;
    const len = 4;
    this.addBox(len, 0.22, 3, cx, -0.11, 0, m.carpet, { tile: 2.4, collider: false });
    this.addColliderOnly(len, 0.3, 3, cx, -0.15, 0);
    this.addBox(len, 3.1, 0.18, cx, 1.55, -1.5, m.wallCool, { tile: 2.1 });
    this.addBox(len, 3.1, 0.18, cx, 1.55, 1.5, m.wallCool, { tile: 2.1 });
    this.addBox(len, 0.16, 3, cx, 3.18, 0, m.ceiling, { tile: 2 });
    // a dim strip that stays on — the corridor is always navigable
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.26), m.lampWarm);
    panel.rotation.x = Math.PI / 2;
    panel.position.set(cx, 3.09, 0);
    this.group.add(panel);
    const light = new THREE.PointLight(0xffc78f, 3.2, 5.2, 1.8);
    light.position.set(cx, 2.8, 0);
    this.group.add(light);
  }

  /* ------------------------------ 尽头 ------------------------------ */

  private buildEndRoom() {
    const m = this.mats;
    const cx = 25.4;
    this.addBox(6, 0.3, 6, cx, -0.15, 0, m.wood, { tile: 2.2, cast: false });
    this.addBox(6, 0.2, 6, cx, 3.5, 0, m.ceiling, { tile: 2.6 });
    // west wall — corridor opening z[-1.5, 1.5]
    this.addBox(0.22, 3.4, 1.5, 22.29, 1.7, -2.25, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 1.5, 22.29, 1.7, 2.25, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.3, 3, 22.29, 3.25, 0, m.wall, { tile: 2.2 });
    this.addBox(6, 3.4, 0.22, cx, 1.7, -3.11, m.wall, { tile: 2.2 });
    this.addBox(6, 3.4, 0.22, cx, 1.7, 3.11, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.4, 6, 28.51, 1.7, 0, m.wall, { tile: 2.2 });

    // a reading desk with a lamp: the last thing in the archive
    this.addBox(1.7, 0.07, 0.8, 27.2, 0.76, 0, m.wood, { tile: 1.1, cast: true, collider: false });
    this.addColliderOnly(1.7, 0.8, 0.8, 27.2, 0.4, 0);
    for (const [lx, lz] of [
      [-0.74, -0.32],
      [0.74, -0.32],
      [-0.74, 0.32],
      [0.74, 0.32],
    ]) {
      this.addBox(0.07, 0.74, 0.07, 27.2 + lx, 0.37, lz, m.woodDark, {
        tile: 0.7,
        collider: false,
        placeable: false,
      });
    }
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.2, 20, 1, true), m.greenPaint);
    shade.position.set(27.5, 1.06, 0.1);
    this.group.add(shade);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), m.brass);
    stem.position.set(27.5, 0.93, 0.1);
    this.group.add(stem);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), m.lampWarm);
    bulb.position.set(27.5, 1.0, 0.1);
    this.group.add(bulb);
    const lamp = new THREE.PointLight(0xffc384, 3.4, 4.2, 1.8);
    lamp.position.set(27.4, 1.2, 0.1);
    this.group.add(lamp);
    this.flickerLights.push({ light: lamp, base: 3.4, seed: 5.5 });

    const endTex = this.textTexture('END OF ARCHIVE', {
      w: 1024,
      h: 140,
      color: '#2b2419',
      bg: '#c9b98f',
      size: 54,
    });
    this.addSign(endTex, 1.6, 0.22, 28.38, 2.4, 0, -Math.PI / 2, { bg: m.brass });
  }

  /* ------------------------------ 窗 + 窗后的房间 ------------------------------ */

  private buildWindow(opts: {
    id: string;
    cx: number;
    kind: string;
    label: string;
    subjectText: string;
    captureHint: string;
    plaque: string;
    furnish: (g: THREE.Group, cx: number) => void;
  }) {
    const m = this.mats;
    const { cx } = opts;

    const mirror = this.createMirrorSubject({
      id: opts.id,
      center: [cx, WIN_Y, WALL_Z - 0.02],
      width: WIN_W,
      height: WIN_H,
      kind: opts.kind,
      label: opts.label,
      subjectText: opts.subjectText,
      captureHint: opts.captureHint,
      plaque: { text: opts.plaque, y: 0.2, width: 0.62 },
      smudges: { count: 10 },
    });

    // a dark veil right behind the glass: opaque while the room lights are on
    const veil = new THREE.Mesh(
      new THREE.PlaneGeometry(WIN_W - 0.08, WIN_H - 0.08),
      new THREE.MeshBasicMaterial({ color: 0x060505, transparent: true, opacity: 0.97 }),
    );
    veil.position.set(cx, WIN_Y, WALL_Z - 0.26);
    this.group.add(veil);

    // the room behind the glass (only ever seen through the window)
    const g = new THREE.Group();
    const z0 = WALL_Z - 0.3;
    const depth = 5.0;
    const zc = z0 - depth / 2;
    this.addBox(2.6, 0.2, depth, cx, 0.2, zc, m.carpet, { tile: 2.4, collider: false, group: g, cast: false });
    this.addBox(0.16, 2.9, depth, cx - 1.3, 1.65, zc, m.wallCool, { tile: 2, collider: false, group: g });
    this.addBox(0.16, 2.9, depth, cx + 1.3, 1.65, zc, m.wallCool, { tile: 2, collider: false, group: g });
    this.addBox(2.6, 0.15, depth, cx, 3.05, zc, m.ceiling, { tile: 2, collider: false, group: g });
    this.addBox(2.6, 2.9, 0.16, cx, 1.65, z0 - depth, m.wallCool, { tile: 2, collider: false, group: g });
    opts.furnish(g, cx);
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.receiveShadow = true;
        mesh.castShadow = false;
      }
    });
    this.group.add(g);

    const lights: { light: THREE.PointLight; base: number }[] = [];
    for (const [lz, base] of [
      [z0 - 1.5, 5.5],
      [z0 - 3.6, 5.5],
    ] as [number, number][]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.24), m.lampWarm);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(cx, 2.95, lz);
      g.add(panel);
      const light = new THREE.PointLight(0xffd9a8, 0, 5.5, 1.6);
      light.position.set(cx, 2.6, lz);
      this.group.add(light);
      lights.push({ light, base });
    }

    this.windows.push({ veil, lights });
    return mirror;
  }

  /** 窗 A 后面：一排排书架。 */
  private furnishStacks(g: THREE.Group, cx: number) {
    const m = this.mats;
    const z0 = WALL_Z - 0.3;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const z = z0 - 1.0 - i * 1.5;
        const x = cx + side * 0.95;
        this.addBox(0.5, 2.4, 1.2, x, 1.5, z, m.woodDark, {
          tile: 0.9,
          collider: false,
          group: g,
        });
        for (let s = 0; s < 4; s++) {
          const y = 0.62 + s * 0.52;
          this.addBox(0.44, 0.03, 1.12, x - side * 0.05, y, z, m.wood, {
            tile: 0.6,
            collider: false,
            placeable: false,
            group: g,
          });
          // archive boxes
          for (let b = 0; b < 3; b++) {
            const mat = [m.paper, m.cream, m.redPaint][(s + b + i) % 3];
            this.addBox(0.3, 0.3, 0.3, x - side * 0.08, y + 0.17, z - 0.36 + b * 0.36, mat, {
              tile: 0.5,
              collider: false,
              placeable: false,
              group: g,
            });
          }
        }
      }
    }
    // a rolling ladder in the middle of the aisle
    this.addBox(0.5, 0.05, 0.05, cx, 0.36, z0 - 2.2, m.brass, { collider: false, placeable: false, group: g });
    for (const sx of [-0.22, 0.22]) {
      this.addBox(0.04, 2.5, 0.04, cx + sx, 1.55, z0 - 2.2, m.brass, {
        collider: false,
        placeable: false,
        group: g,
      });
    }
  }

  /** 窗 B 后面：一整面索引柜。 */
  private furnishIndex(g: THREE.Group, cx: number) {
    const m = this.mats;
    const z0 = WALL_Z - 0.3;
    const zBack = z0 - 4.2;
    this.addBox(2.3, 2.5, 0.5, cx, 1.55, zBack, m.wood, { tile: 0.9, collider: false, group: g });
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        const x = cx - 0.95 + c * 0.38;
        const y = 0.58 + r * 0.38;
        this.addBox(0.33, 0.31, 0.04, x, y, zBack + 0.26, m.woodDark, {
          tile: 0.4,
          collider: false,
          placeable: false,
          group: g,
        });
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), m.brass);
        knob.position.set(x, y, zBack + 0.3);
        g.add(knob);
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.06), m.paper);
        tag.position.set(x, y + 0.08, zBack + 0.285);
        g.add(tag);
      }
    }
    // a card tray left open on a small table
    this.addBox(0.9, 0.06, 0.5, cx, 1.0, z0 - 2.1, m.wood, { tile: 0.7, collider: false, group: g });
    for (const [lx, lz] of [
      [-0.38, -0.2],
      [0.38, -0.2],
      [-0.38, 0.2],
      [0.38, 0.2],
    ]) {
      this.addBox(0.05, 0.7, 0.05, cx + lx, 0.65, z0 - 2.1 + lz, m.woodDark, {
        tile: 0.5,
        collider: false,
        placeable: false,
        group: g,
      });
    }
    this.addBox(0.34, 0.1, 0.24, cx, 1.08, z0 - 2.1, m.paper, {
      tile: 0.4,
      collider: false,
      placeable: false,
      group: g,
    });
  }

  /* ------------------------------ 家具 ------------------------------ */

  private buildFurniture() {
    const m = this.mats;

    // reading table with the camera (room A, by the south wall)
    const tx = -3.5;
    const tz = 3.2;
    this.addBox(1.6, 0.07, 0.8, tx, 0.76, tz, m.wood, { tile: 1.1, cast: true, collider: false });
    this.addColliderOnly(1.6, 0.8, 0.8, tx, 0.4, tz);
    for (const [lx, lz] of [
      [-0.7, -0.32],
      [0.7, -0.32],
      [-0.7, 0.32],
      [0.7, 0.32],
    ]) {
      this.addBox(0.07, 0.74, 0.07, tx + lx, 0.37, tz + lz, m.woodDark, {
        tile: 0.7,
        collider: false,
        placeable: false,
      });
    }
    this.addBox(0.34, 0.02, 0.44, tx + 0.45, 0.805, tz - 0.05, m.paper, {
      tile: 0.5,
      collider: false,
      placeable: false,
      cast: false,
      rotY: 0.14,
    });

    this.cameraPickup = this.createCameraPickup({
      position: [tx - 0.1, 0.8, tz],
      rotationY: 0.35,
      label: '拿起相机',
    });

    // a chair the player can knock around
    const chair = this.createChair();
    chair.body.position.set(tx + 0.1, 0.47, tz - 0.85);
    chair.body.quaternion.setFromEuler(0, Math.PI + 0.25, 0);
    chair.mesh.position.copy(chair.body.position as unknown as THREE.Vector3);
    chair.mesh.quaternion.set(
      chair.body.quaternion.x,
      chair.body.quaternion.y,
      chair.body.quaternion.z,
      chair.body.quaternion.w,
    );
    this.addProp(chair);

    // bookcases along the south walls
    this.bookcase(-0.4, 4.3);
    this.bookcase(1.6, 4.3);
    this.bookcase(4.2, 4.3);
    this.bookcase(11.6, 4.3);
    this.bookcase(13.6, 4.3);
    this.bookcase(15.6, 4.3);

    // a low filing cabinet in room B
    this.addBox(1.3, 0.9, 0.5, 11.3, 0.45, -3.9, m.wood, { tile: 0.9, cast: true });
    for (let i = 0; i < 3; i++) {
      this.addBox(1.2, 0.22, 0.03, 11.3, 0.2 + i * 0.27, -3.64, m.woodDark, {
        tile: 0.5,
        collider: false,
        placeable: false,
      });
    }

    // framed "no photographs" notice
    const notice = this.textTexture('NO PHOTOGRAPHS\nWITHOUT LIGHT', {
      w: 512,
      h: 220,
      color: '#3c3325',
      bg: '#d9cfae',
      size: 40,
    });
    this.addSign(notice, 0.8, 0.34, 3.2, 2.1, WALL_Z + 0.02, 0, { bg: m.brass });
  }

  private bookcase(x: number, z: number, w = 1.7, h = 2.3) {
    const m = this.mats;
    this.addBox(w, h, 0.38, x, h / 2, z, m.woodDark, { tile: 1, cast: true });
    for (let i = 0; i < 4; i++) {
      const y = 0.34 + i * 0.5;
      this.addBox(w - 0.1, 0.035, 0.3, x, y, z - 0.06, m.wood, {
        tile: 0.6,
        collider: false,
        placeable: false,
      });
      // rows of ledgers
      let bx = x - w / 2 + 0.12;
      let k = 0;
      while (bx < x + w / 2 - 0.2) {
        const bw = 0.07 + ((i * 7 + k * 5) % 4) * 0.025;
        const bh = 0.26 + ((i * 3 + k * 11) % 5) * 0.022;
        const mat = [m.paper, m.cream, m.redPaint, m.greenPaint][(i + k) % 4];
        this.addBox(bw, bh, 0.22, bx + bw / 2, y + 0.02 + bh / 2, z - 0.08, mat, {
          tile: 0.4,
          collider: false,
          placeable: false,
          cast: false,
        });
        bx += bw + 0.012;
        k++;
      }
    }
  }

  private tapeMark(x: number, y: number, z: number, rot: number) {
    const tape = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.2, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xd8cba6, roughness: 0.9 }),
    );
    tape.position.set(x, y, z);
    tape.rotation.x = rot;
    this.group.add(tape);
  }

  /* ------------------------------ 开关 ------------------------------ */

  private buildSwitches() {
    const m = this.mats;
    const make = (id: string, x: number) => {
      const g = new THREE.Group();
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.03), m.cream);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.1, 0.05), m.brass);
      lever.position.set(0, 0.02, 0.035);
      g.add(plate, lever);
      g.position.set(x, 1.35, WALL_Z + 0.02);
      this.group.add(g);
      this.registerInteractable(id, [g], '关灯');
      const tex = this.textTexture('LIGHTS', { w: 256, h: 64, color: '#2b2419', bg: '#c9b98f', size: 34 });
      this.addSign(tex, 0.26, 0.065, x, 1.58, WALL_Z + 0.02, 0, { bg: m.brass });
      // darkroom safelight above the switch: only glows when the room is dark
      const safe = new THREE.PointLight(0xff3a22, 0, 5.5, 1.7);
      safe.position.set(x, 2.35, WALL_Z + 0.45);
      this.group.add(safe);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), m.lampRed);
      bulb.position.set(x, 2.35, WALL_Z + 0.06);
      this.group.add(bulb);
      this.safelights.push({ light: safe, base: 2.4 });
    };
    make('lights-a', 0.5);
    make('lights-b', 13.2);
  }

  /* ------------------------------ 灯光 ------------------------------ */

  private buildLights() {
    const hemi = new THREE.HemisphereLight(0xc2cbc4, 0x4e4438, 0.5);
    this.scene.add(hemi);
    this.roomLights.push({ light: hemi, base: 0.5, floor: 0.16 });
    const amb = new THREE.AmbientLight(0x9a917f, 0.26);
    this.scene.add(amb);
    this.roomLights.push({ light: amb, base: 0.26, floor: 0.2 });

    this.panelMat = this.mats.lampWarm.clone();
    this.panelBase.copy(this.panelMat.color);

    const ceiling = (x: number, z: number, seed: number) => {
      const frame = this.addBox(1.7, 0.05, 0.46, x, 3.38, z, this.mats.iron, {
        collider: false,
        placeable: false,
        tile: 1,
      });
      frame.castShadow = false;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.34), this.panelMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, 3.35, z);
      this.group.add(panel);
      const light = new THREE.PointLight(0xffc98e, 8, 9, 1.7);
      light.position.set(x, 2.95, z);
      this.group.add(light);
      this.roomLights.push({ light, base: 8, floor: 0.03 });
      void seed;
    };
    ceiling(-3, 0, 1);
    ceiling(3, 0, 2);
    ceiling(12.2, 0, 3);
    ceiling(16.2, 0, 4);

    // one soft shadow light over each room
    for (const x of [0, 14.2]) {
      const spot = new THREE.SpotLight(0xffd9ad, 16, 14, 1.0, 0.85, 1.3);
      spot.position.set(x, 3.25, 0.3);
      spot.target.position.set(x + 0.8, 0, 1.2);
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.bias = -0.0012;
      spot.shadow.normalBias = 0.02;
      spot.shadow.camera.near = 0.5;
      spot.shadow.camera.far = 12;
      this.group.add(spot, spot.target);
      this.roomLights.push({ light: spot, base: 16, floor: 0.02 });
    }

    // end room stays lit
    const end = new THREE.PointLight(0xffcf9a, 5, 8, 1.8);
    end.position.set(25.4, 2.9, 0);
    this.group.add(end);

    this.tickers.push((dt) => this.updateLights(dt));
    this.updateLights(1);
  }

  private updateLights(dt: number) {
    const target = this.lit ? 1 : 0;
    this.lightLevel += (target - this.lightLevel) * Math.min(1, dt * 3.4);
    if (Math.abs(target - this.lightLevel) < 0.002) this.lightLevel = target;
    const k = this.lightLevel;
    const dark = 1 - k;

    for (const r of this.roomLights) {
      r.light.intensity = r.base * (r.floor + (1 - r.floor) * k);
    }
    this.panelColor.copy(this.panelBase).multiplyScalar(0.07 + 0.93 * k);
    this.panelMat.color.copy(this.panelColor);

    for (const w of this.windows) {
      // 灯亮时黑幕盖住窗后的房间；灯灭后黑幕褪去，窗后亮起来。
      (w.veil.material as THREE.MeshBasicMaterial).opacity = 0.97 * k;
      w.veil.visible = k > 0.004;
      for (const l of w.lights) l.light.intensity = l.base * dark;
    }
    for (const s of this.safelights) s.light.intensity = s.base * dark;
  }

  private buildAtmosphere() {
    this.createDust({
      regions: [
        { min: [-5.8, 0.1, -4.3], max: [5.8, 3.2, 4.3], count: 320 },
        { min: [10.4, 0.1, -4.3], max: [18.0, 3.2, 4.3], count: 240 },
        { min: [22.6, 0.1, -2.8], max: [28.2, 3.2, 2.8], count: 120 },
      ],
    });
  }
}

export const chapter2: ChapterDefinition = {
  id: 'ch2',
  index: 1,
  title: 'THE ARCHIVE',
  titleZh: '档案室',
  subtitle: 'TWO WINDOWS · ONE DARK ROOM',
  subtitleZh: '两扇窗，一间暗房',
  musicId: 'ch2',

  create() {
    const world = new ArchiveWorld();
    const script = buildScript(world);
    return { world, script };
  },
};

function buildScript(world: ArchiveWorld): ChapterScript {
  /* ---------------- 阶段目标文案 ---------------- */

  const objectives = [
    (ctx: { isTouch: boolean }) => {
      const interact = ctx.isTouch ? '点「交互」' : '按鼠标左键';
      return { title: '拿起相机', sub: `走到南墙边的阅览桌前，对准桌上的相机，${interact}。` };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '关灯，拍下窗里的书架',
        sub: touch
          ? '对准北墙的灯开关，点「交互」关灯。玻璃后面亮起来后，点「相机」对准窗，点「拍照」。'
          : '对准北墙的灯开关，按鼠标左键关灯。玻璃后面亮起来后，按 E 举起相机对准窗，再按 E 拍照。',
      };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '把书架照片贴到标记墙上',
        sub: touch
          ? '选中「书架」照片，对准东面墙上的胶带，点「放置」。'
          : '选中「书架」照片，对准东面墙上的胶带，按 G 放置。',
      };
    },
    () => ({ title: '走进通道', sub: '穿过刚打开的墙面，进入第二间档案室。' }),
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '关灯，拍下窗里的索引柜',
        sub: touch
          ? '这间房的灯开关也在北墙。关灯后点「相机」对准窗，点「拍照」。'
          : '这间房的灯开关也在北墙。关灯后按 E 举起相机对准窗，再按 E 拍照。',
      };
    },
    (ctx: { isTouch: boolean }) => {
      const touch = ctx.isTouch;
      return {
        title: '把索引照片贴到第二面标记墙',
        sub: touch
          ? '选中「索引」照片，对准这间房东面墙上的胶带，点「放置」。'
          : '选中「索引」照片，对准这间房东面墙上的胶带，按 G 放置。',
      };
    },
    () => ({ title: '走进通道', sub: '第二张照片打开的墙面。' }),
    () => ({ title: '走到尽头', sub: '一直往前。' }),
  ];

  /* ---------------- 指引点 ---------------- */

  const guide = (ctx: ChapterContext) => {
    const point = new THREE.Vector3();
    switch (ctx.stage) {
      case 0:
        point.copy(world.cameraPickup?.base ?? new THREE.Vector3(-3.6, 0.8, 3.2));
        point.y += 0.26;
        return { point, label: '相机' };
      case 1:
        if (world.isLit) {
          point.set(0.5, 1.4, WALL_Z + 0.1);
          return { point, label: '灯的开关' };
        }
        point.copy(world.windowA.mesh.position);
        return { point, label: '窗' };
      case 2:
        point.set(5.95, 1.5, 0);
        return { point, label: '贴胶带的墙' };
      case 3:
        point.set(6.8, 1.45, 0);
        return { point, label: '通道入口' };
      case 4:
        if (world.isLit) {
          point.set(13.2, 1.4, WALL_Z + 0.1);
          return { point, label: '灯的开关' };
        }
        point.copy(world.windowB.mesh.position);
        return { point, label: '窗' };
      case 5:
        point.set(18.15, 1.5, 0);
        return { point, label: '贴胶带的墙' };
      case 6:
        point.set(19.0, 1.45, 0);
        return { point, label: '通道入口' };
      default:
        point.set(26.4, 1.3, 0);
        return { point, label: '尽头' };
    }
  };

  /* ---------------- 每帧触发 ---------------- */

  const update = (_dt: number, ctx: ChapterContext) => {
    const p = ctx.position;
    if (world.surfaceA.isOpen() && p.x > 10.9 && ctx.stage < 4) {
      ctx.setStage(4);
      ctx.toast('第二间档案室。灯的开关在北墙。', 4200);
    }
    if (world.surfaceB.isOpen() && p.x > 22.9 && ctx.stage < 7) {
      ctx.setStage(7);
      ctx.toast('快到了。', 3200);
    }
  };

  /* ---------------- 灯开关 ---------------- */

  const toggle = (ctx: ChapterContext) => {
    const on = world.toggleLights();
    ctx.audio.ui();
    ctx.toast(on ? '灯亮了。玻璃后面又黑了。' : '灯灭了。玻璃后面亮起来了。', 3000);
  };

  return {
    spawn: { position: [-3.5, 1.15, 0.6] as [number, number, number], yaw: Math.PI, pitch: -0.06 },
    objectives,
    guide,
    update,

    interactions: [
      { id: 'camera', handle: (ctx) => ctx.takeCamera() },
      { id: 'lights-a', handle: (ctx) => toggle(ctx) },
      { id: 'lights-b', handle: (ctx) => toggle(ctx) },
    ],

    photoSubjects: [world.windowA, world.windowB],
    portalSurfaces: [world.surfaceA, world.surfaceB],

    photo: {
      label: (position) => {
        if (position.x > 22) return 'THE END';
        if (position.x > 18) return 'CORRIDOR B';
        if (position.x > 10) return 'THE STACKS';
        if (position.x > 6) return 'CORRIDOR A';
        return 'THE ARCHIVE';
      },
      serialPrefix: '044',
      max: 6,
      kindTags: { shelf: '书架', index: '索引', blank: '废片', plain: '普通' },
      developLabels: { shelf: '书架', index: '索引柜', blank: '废片', plain: '普通照片' },
    },

    viewfinder: {
      idleSubject: (ctx) => (ctx.stage === 1 || ctx.stage === 4 ? '对准北面的窗' : '普通取景'),
      idleHint: (ctx) => {
        if (ctx.stage !== 1 && ctx.stage !== 4) return ctx.isTouch ? '点「拍照」' : '按 E 拍照';
        return world.isLit ? '先关灯，玻璃后面才有东西' : '把窗移到准星中央';
      },
      foundHint: (ctx) => (ctx.isTouch ? '点「拍照」' : '按 E 拍下'),
      capturedSubject: (_ctx, subject) => (subject ? `${subject.label} 已拍下` : '已拍照'),
      developingHint: (_ctx, subject) => (subject ? '正在冲印照片' : '正在显影…'),
    },

    placementReject: (ctx, surface) => {
      const item = ctx.photos.selectedItem;
      if (item && world.blankIds.has(item.id)) return '这是废片。重新拍一张。';
      return surface.rejectPrompt ?? null;
    },

    onCameraTaken: (ctx) => {
      ctx.toast('已拿到相机。先找到灯的开关。', 4200);
    },

    stageEvents: { cameraTaken: 1 },

    onPhotoDeveloped: (item, ctx) => {
      if (world.isLit) {
        // 灯亮时拍的：废片。种类改成 'blank'，这样传送面不会把它当成有效照片。
        item.kind = 'blank';
        world.blankIds.add(item.id);
        world.blankPhoto(item);
        ctx.audio.error();
        ctx.toast('太亮了。相纸上什么都没有。', 4200);
        return;
      }
      if (item.kind === 'shelf') {
        if (ctx.stage < 2) ctx.setStage(2);
        ctx.toast('书架照片已显影。对准东面墙上的胶带。', 3800);
      } else if (item.kind === 'index') {
        if (ctx.stage < 5) ctx.setStage(5);
        ctx.toast('索引照片已显影。对准这间房东面墙上的胶带。', 3800);
      } else {
        ctx.toast('这是普通照片。关着灯对准北面的窗再拍一次。', 4200);
      }
    },

    onPhotoPlaced: (_item, ctx) => {
      ctx.toast('照片已贴好。对准照片交互可取回。', 3800);
    },

    onPortalStarting: (_surface, ctx) => {
      ctx.toast('墙面正在打开…', 2600);
    },

    onPortalOpened: (surface, ctx) => {
      if (surface.id === 'archive-a') {
        ctx.setStage(3);
        ctx.toast('门开了。走进第二间档案室。', 4200);
      } else {
        ctx.setStage(6);
        ctx.toast('第二道门开了。', 4200);
      }
    },

    onPortalComplete: (_surface, ctx) => {
      ctx.toast('往前看看。', 3600);
    },

    narration: {
      idle: (stage) => {
        if (stage === 0) return 'idle-room';
        if (stage === 1) return world.isLit ? 'idle-lights' : 'idle-dark';
        if (stage === 2) return 'idle-photo';
        if (stage === 4) return world.isLit ? 'idle-stacks' : 'idle-dark';
        return 'idle-late';
      },
      proximity: { near: 'camera-near', away: 'camera-away' },
    },

    ending: {
      trigger: { min: [25.6, -1, -3] as [number, number, number], max: [28.4, 4, 3] as [number, number, number] },
      complete: {
        line: '档案室在你身后合上了。',
        button: '继续',
        buttonSub: 'NEXT CHAPTER',
      },
    },

    titleCard: { title: 'LIMINAL FRAME', subtitle: 'THE ARCHIVE', story: '档案室的窗只在关灯后才显出对面的房间。把它拍下来，贴到墙上。' },
  };
}
