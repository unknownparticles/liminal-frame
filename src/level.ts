import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { WorldBase, type LightSpec } from './world-base';
import { chalkTexture } from './textures';
import type { Interactable, PhotoSubject, PortalSurface, Prop, SightDefinition } from './chapter';

const V = (x: number, y: number, z: number) => new CANNON.Vec3(x, y, z);

/**
 * 第一章：ROOM 043 — 失真的出口。
 *
 * 世界本身继承 `WorldBase`（通用搭建能力 + 可复用预制件），
 * 这一层只负责「这一章的房间长什么样」，机制全部走预制件。
 */
export class Level extends WorldBase {
  mirrorGlass!: THREE.Mesh;
  mirrorFrame!: THREE.Group;
  staffDoorMesh!: THREE.Mesh;

  /** 观测镜相关（第一章的具体坐标）。 */
  sightPos = new THREE.Vector3(14.8, 2.9, 6.8);
  sightTarget = new THREE.Vector3(18.83, 2.9, -1.57);
  sightAnchor = new THREE.Vector3(14.8, 0, 6.8);
  markerTips: THREE.Mesh[] = [];

  /** 可拍摄主体（铜框镜子）。 */
  photoSubject!: PhotoSubject;
  /** 传送面（EXIT 牌下的胶带墙）。 */
  portalSurface!: PortalSurface;

  private bridgeHandle!: ReturnType<WorldBase['createBridge']>;
  private exitHandle!: ReturnType<WorldBase['createExitDoor']>;
  private loopHandle!: ReturnType<WorldBase['createLoopDoor']>;
  private sightDefinition!: SightDefinition;

  constructor() {
    super();
    this.build();
  }

  /* ------------------------------------------------------------------ */
  /*  状态                                                                */
  /* ------------------------------------------------------------------ */

  get portalOpen() {
    return this.portalSurface.isOpen();
  }

  get bridgeFormed() {
    return this.bridgeHandle.formed;
  }

  get exitOpened() {
    return this.exitHandle.opened;
  }

  get loopDoorOpen() {
    return this.loopHandle.open;
  }

  get loopDoor2Open() {
    return this.loopHandle.open2;
  }

  get cameraPickupBase() {
    return this.cameraPickup?.base ?? new THREE.Vector3();
  }

  /* ------------------------------------------------------------------ */
  /*  build                                                               */
  /* ------------------------------------------------------------------ */

  private build() {
    this.buildHotelRoom();
    this.buildMirrorWorld();
    this.buildPortalWall();
    this.buildLoopDoor();
    this.buildCorridor();
    this.buildStairRoom();
    this.buildProps();
    this.buildAtmosphere();
    this.buildLights();
    this.batchStaticBoxes();
  }

  /* ---------------------------- hotel room ---------------------------- */

  private buildHotelRoom() {
    const m = this.mats;

    // shell
    this.addBox(13.2, 0.3, 10.2, 0, -0.15, 0, m.carpet, { tile: 3.2, cast: false });
    this.addBox(13.2, 0.16, 10.2, 0, 3.43, 0, m.ceiling, { tile: 2.6, collider: true });

    // baseboards (visual only)
    const skirt = (w: number, x: number, z: number) => {
      this.addBox(w, 0.14, 0.035, x, 0.07, z, m.woodDark, {
        collider: false,
        placeable: false,
        cast: false,
        tile: 1.2,
      });
    };
    skirt(12.8, 0, -4.93);
    skirt(12.8, 0, 4.93);
    skirt(9.8, -6.43, 0);
    skirt(9.8, 6.43, 0);

    // north wall — mirror opening x[-3.3,-1.7], y[0.24,3.0]
    this.addBox(3.4, 3.35, 0.22, -5.0, 1.675, -5.06, m.wall, { tile: 2.2 });
    this.addBox(8.4, 3.35, 0.22, 2.5, 1.675, -5.06, m.wall, { tile: 2.2 });
    this.addBox(1.6, 0.42, 0.22, -2.5, 3.21, -5.06, m.wall, { tile: 2.2 });
    this.addBox(1.6, 0.24, 0.22, -2.5, 0.12, -5.06, m.wall, { tile: 2.2 });
    this.addColliderOnly(1.6, 2.76, 0.1, -2.5, 1.62, -5.04);

    // east wall — the missing exit opening sits at z[0.5] and is plugged separately
    this.addBox(0.22, 3.35, 4.3, 6.56, 1.675, -2.85, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.35, 3.3, 6.56, 1.675, 3.35, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.45, 2.4, 6.56, 3.175, 0.5, m.wall, { tile: 2.2 });

    // west wall — window opening z[-3.0,-1.0], y[1.05,2.76]
    this.addBox(0.22, 3.35, 2.0, -6.56, 1.675, -4.0, m.wall, { tile: 2.2 });
    this.addBox(0.22, 3.35, 6.0, -6.56, 1.675, 2.0, m.wall, { tile: 2.2 });
    this.addBox(0.22, 1.05, 2.0, -6.56, 0.525, -2.0, m.wall, { tile: 2.2 });
    this.addBox(0.22, 0.59, 2.0, -6.56, 3.055, -2.0, m.wall, { tile: 2.2 });

    // south wall — loop door opening x[1.27,2.33], h 2.2
    this.addBox(7.77, 3.35, 0.22, -2.615, 1.675, 5.06, m.wall, { tile: 2.2 });
    this.addBox(4.17, 3.35, 0.22, 4.415, 1.675, 5.06, m.wall, { tile: 2.2 });
    this.addBox(1.06, 1.15, 0.22, 1.8, 2.775, 5.06, m.wall, { tile: 2.2 });

    this.buildWindow();
    this.buildTrim();
    this.buildCeilingLights();
    this.buildFurniture();
    this.buildMirrorFrame();
    this.buildWallDetails();
  }

  private buildTrim() {
    const m = this.mats;
    const y = 0.98;
    const rail = (w: number, d: number, x: number, z: number) =>
      this.addBox(w, 0.045, d, x, y, z, m.woodDark, {
        collider: false,
        placeable: false,
        tile: 1,
      });
    // north wall, interrupted by the mirror
    rail(3.1, 0.035, -4.98, -4.92);
    rail(8.05, 0.035, 2.52, -4.92);
    // south wall, interrupted by the loop door
    rail(7.6, 0.035, -2.62, 4.92);
    rail(4.0, 0.035, 4.42, 4.92);
    // west wall under the window
    rail(0.035, 9.8, -6.42, 0);
    // east wall, interrupted by the missing exit
    rail(0.035, 4.2, 6.42, -2.86);
    rail(0.035, 3.2, 6.42, 3.36);
    // crown moulding
    const crown = (w: number, d: number, x: number, z: number) =>
      this.addBox(w, 0.07, d, x, 3.29, z, m.woodDark, {
        collider: false,
        placeable: false,
        tile: 1,
      });
    crown(13.0, 0.05, 0, -4.9);
    crown(13.0, 0.05, 0, 4.9);
    crown(0.05, 9.8, -6.4, 0);
    crown(0.05, 9.8, 6.4, 0);
  }

  private buildWindow() {
    const m = this.mats;
    // recessed reveal
    this.addBox(0.3, 1.71, 0.1, -6.55, 1.905, -3.0, m.plaster, { collider: false, tile: 1.2 });
    this.addBox(0.3, 1.71, 0.1, -6.55, 1.905, -1.0, m.plaster, { collider: false, tile: 1.2 });
    this.addBox(0.3, 0.1, 2.0, -6.55, 2.76, -2.0, m.plaster, { collider: false, tile: 1.2 });
    // sill
    this.addBox(0.32, 0.09, 2.2, -6.52, 1.06, -2.0, m.wood, { tile: 1.2 });
    // glass
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.62), m.glass);
    glass.position.set(-6.47, 1.9, -2.0);
    glass.rotation.y = Math.PI / 2;
    this.group.add(glass);
    // mullions
    for (const yy of [1.9]) {
      this.addBox(0.05, 0.05, 1.95, -6.45, yy, -2.0, m.woodDark, { collider: false, tile: 0.6 });
    }
    this.addBox(0.05, 1.66, 0.05, -6.45, 1.9, -2.0, m.woodDark, { collider: false, tile: 0.6 });
    // wall outside
    this.addBox(0.4, 3.2, 3.4, -7.5, 1.6, -2.0, m.brick, { collider: false, tile: 1.2 });
    this.addBox(0.1, 1.2, 0.6, -7.29, 1.5, -2.0, m.brick, { collider: false, tile: 0.8 });
    // faint cold spill, and a cool wash into the room
    const l = new THREE.PointLight(0x7f9aa4, 3.2, 3.4, 1.8);
    l.position.set(-7.0, 1.9, -2.0);
    this.group.add(l);
    const windowWash = new THREE.SpotLight(0xa9cbd4, 13, 11, 0.7, 0.95, 1.4);
    windowWash.position.set(-6.1, 2.1, -2.0);
    windowWash.target.position.set(1.5, 0.3, 1.4);
    windowWash.castShadow = false;
    this.group.add(windowWash, windowWash.target);
    // a little dead plant on the sill
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 12), m.redPaint);
    pot.position.set(-6.3, 1.16, -2.62);
    this.group.add(pot);
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.05), m.greenPaint);
      leaf.position.set(-6.3 + (i - 2) * 0.015, 1.3 + i * 0.015, -2.62 + (i - 2) * 0.02);
      leaf.rotation.z = (i - 2) * 0.3;
      this.group.add(leaf);
    }
  }

  private buildCeilingLights() {
    const m = this.mats;
    const positions: [number, number, number][] = [
      [-3.3, 1.1, 0],
      [0.3, -1.2, 1],
      [3.9, 2.1, 2],
    ];
    for (const [x, z, seed] of positions) {
      // recessed panel
      const frame = this.addBox(1.7, 0.05, 0.46, x, 3.33, z, m.iron, {
        collider: false,
        placeable: false,
        tile: 1,
      });
      frame.castShadow = false;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.34), m.lampWarm);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, 3.3, z);
      this.group.add(panel);
      const l = new THREE.PointLight(0xffc98e, 8, 8.5, 1.7);
      l.position.set(x, 2.95, z);
      l.castShadow = false;
      this.group.add(l);
      this.flickerLights.push({ light: l, base: 8, seed: seed * 2.7 + 1 });
    }
    // sconce over the mirror
    this.addSconce(-2.5, 3.06, -4.97, 0, 0xffcf99, 2.6);
  }

  private buildFurniture() {
    const m = this.mats;

    // ---------------- bed ----------------
    const bed = new THREE.Group();
    this.addBox(2.2, 0.34, 3.0, 0, 0.34, 0, m.woodDark, {
      tile: 1.2,
      cast: true,
      collider: false,
      group: bed,
    });
    const mattress = this.addBox(2.06, 0.3, 2.86, 0, 0.66, 0, m.cream, {
      tile: 1.2,
      cast: true,
      collider: false,
      group: bed,
    });
    mattress.castShadow = true;
    // blanket
    this.addBox(2.08, 0.1, 1.8, 0, 0.85, 0.42, m.fabric, {
      tile: 1.4,
      cast: true,
      collider: false,
      group: bed,
    });
    // pillows
    for (const px of [-0.52, 0.52]) {
      const p = this.addBox(0.78, 0.2, 0.46, px, 0.9, -0.94, m.cream, {
        tile: 1,
        cast: true,
        collider: false,
        group: bed,
        rotY: 0.04 * px,
      });
      p.rotation.z = px * 0.03;
    }
    // headboard
    this.addBox(0.12, 1.4, 3.02, -1.16, 0.9, 0, m.woodDark, { tile: 0.9, cast: true, collider: false, group: bed });
    bed.position.set(-5.05, 0, 1.7);
    this.group.add(bed);
    this.addColliderOnly(2.2, 1.0, 3.0, -5.05, 0.5, 1.7);
    this.addColliderOnly(0.14, 1.4, 3.02, -6.21, 0.9, 1.7);

    // nightstand
    this.addBox(0.56, 0.52, 0.5, -3.55, 0.26, 0.28, m.wood, { tile: 0.8, cast: true });
    this.addBox(0.6, 0.04, 0.54, -3.55, 0.54, 0.28, m.woodDark, { tile: 0.8, cast: true, collider: false });
    // little lamp
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.05, 16), m.brass);
    lampBase.position.set(-3.55, 0.58, 0.28);
    this.group.add(lampBase);
    const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8), m.brass);
    lampStem.position.set(-3.55, 0.72, 0.28);
    this.group.add(lampStem);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.2, 20, 1, true), m.cream);
    shade.position.set(-3.55, 0.9, 0.28);
    this.group.add(shade);
    const bedside = new THREE.PointLight(0xffca91, 2.6, 3.4, 1.8);
    bedside.position.set(-3.55, 0.92, 0.28);
    this.group.add(bedside);
    this.flickerLights.push({ light: bedside, base: 2.6, seed: 8.2 });

    // book on nightstand
    for (let i = 0; i < 2; i++) {
      this.addBox(0.24, 0.035, 0.17, -3.47, 0.585 + i * 0.04, 0.42 - i * 0.012, m.redPaint, {
        tile: 0.4,
        collider: false,
        cast: true,
        rotY: 0.18 - i * 0.2,
      });
    }

    // ---------------- desk ----------------
    const desk = new THREE.Group();
    this.addBox(2.5, 0.07, 0.78, 0, 0.76, 0, m.wood, { tile: 1.1, cast: true, collider: false, group: desk });
    for (const [lx, lz] of [
      [-1.14, -0.32],
      [1.14, -0.32],
      [-1.14, 0.32],
      [1.14, 0.32],
    ]) {
      this.addBox(0.07, 0.74, 0.07, lx, 0.37, lz, m.woodDark, {
        tile: 0.7,
        collider: false,
        cast: true,
        group: desk,
      });
    }
    this.addBox(0.9, 0.1, 0.62, -0.62, 0.67, 0, m.woodDark, {
      tile: 0.8,
      collider: false,
      cast: true,
      group: desk,
    });
    desk.position.set(3.65, 0, -4.35);
    this.group.add(desk);
    this.addColliderOnly(2.5, 0.8, 0.78, 3.65, 0.4, -4.35);

    // desk details
    this.addBox(0.3, 0.02, 0.42, 4.25, 0.805, -4.47, m.paper, {
      tile: 0.5,
      collider: false,
      placeable: false,
      cast: false,
      rotY: 0.12,
    });
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.043, 0.11, 14), m.cream);
    cup.position.set(3.1, 0.85, -4.56);
    cup.castShadow = true;
    this.group.add(cup);
    // desk lamp
    const dl = new THREE.Group();
    const dbase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.035, 16), m.iron);
    const darm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 8), m.iron);
    darm.position.set(0, 0.27, 0.02);
    darm.rotation.x = 0.24;
    const dshade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.16, 18, 1, true), m.greenPaint);
    dshade.position.set(0, 0.55, -0.1);
    dshade.rotation.x = 0.2;
    const dbulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m.lampWarm);
    dbulb.position.set(0, 0.5, -0.1);
    dl.add(dbase, darm, dshade, dbulb);
    dl.position.set(3.0, 0.81, -4.6);
    this.group.add(dl);
    const deskLight = new THREE.PointLight(0xffc384, 3.2, 3.0, 1.8);
    deskLight.position.set(3.0, 1.3, -4.45);
    this.group.add(deskLight);
    this.flickerLights.push({ light: deskLight, base: 3.2, seed: 3.3 });

    // camera pickup — built in buildProps

    // ---------------- dresser + TV ----------------
    const dresser = new THREE.Group();
    this.addBox(1.9, 0.72, 0.56, 0, 0.36, 0, m.wood, { tile: 1, cast: true, collider: false, group: dresser });
    for (let i = 0; i < 3; i++) {
      this.addBox(0.56, 0.16, 0.03, -0.62 + i * 0.62, 0.48, 0.29, m.woodDark, {
        tile: 0.5,
        collider: false,
        cast: true,
        group: dresser,
      });
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), m.brass);
      knob.position.set(-0.62 + i * 0.62, 0.48, 0.32);
      dresser.add(knob);
    }
    dresser.position.set(-1.3, 0, 4.6);
    this.group.add(dresser);
    this.addColliderOnly(1.9, 0.74, 0.62, -1.3, 0.37, 4.6);

    // old television
    const tv = new THREE.Group();
    this.addBox(0.94, 0.68, 0.62, 0, 0.34, 0, m.woodDark, { tile: 0.8, cast: true, collider: false, group: tv });
    this.addBox(0.8, 0.5, 0.03, 0, 0.38, 0.315, m.black, { tile: 0.5, collider: false, group: tv });
    const screenMat = new THREE.MeshBasicMaterial({ color: 0x7fa7ac });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), screenMat);
    screen.position.set(0, 0.4, 0.335);
    tv.add(screen);
    for (const sx of [-0.4, 0.4]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.55, 4), m.iron);
      ant.position.set(sx * 0.6, 0.95, -0.1);
      ant.rotation.z = sx * 0.7;
      tv.add(ant);
    }
    tv.position.set(-1.3, 0.74, 4.55);
    this.group.add(tv);
    const tvLight = new THREE.PointLight(0x7fb8c2, 1.2, 3.2, 2);
    tvLight.position.set(-1.3, 1.35, 3.95);
    this.group.add(tvLight);
    this.flickerLights.push({ light: tvLight, base: 1.2, seed: 12.5 });
    this.animatedProps.push({ mesh: tv, base: tv.position.clone(), phase: 0, amp: 0 });

    // ---------------- armchair ----------------
    const chair = new THREE.Group();
    this.addBox(0.92, 0.36, 0.82, 0, 0.42, 0, m.fabric, { tile: 0.9, cast: true, collider: false, group: chair });
    this.addBox(0.92, 0.66, 0.18, 0, 0.72, -0.32, m.fabric, { tile: 0.8, cast: true, collider: false, group: chair });
    for (const sx of [-0.44, 0.44]) {
      this.addBox(0.16, 0.34, 0.78, sx, 0.65, 0, m.fabric, { tile: 0.7, cast: true, collider: false, group: chair });
    }
    this.addBox(0.8, 0.14, 0.66, 0, 0.57, 0.02, m.cream, { tile: 0.7, cast: true, collider: false, group: chair });
    chair.position.set(4.75, 0, 2.3);
    chair.rotation.y = -0.72;
    this.group.add(chair);
    this.addColliderOnly(0.98, 1.05, 0.9, 4.75, 0.52, 2.3);

    // suitcase by the bed
    this.addBox(0.72, 0.24, 0.48, -4.1, 0.12, 4.25, m.redPaint, { tile: 0.7, cast: true });
    this.addBox(0.74, 0.03, 0.1, -4.1, 0.26, 4.25, m.brass, { tile: 0.4, collider: false, cast: false });

    // rug
    const rugMat = new THREE.MeshStandardMaterial({
      map: m.carpet.map,
      color: 0x8a6353,
      roughness: 1,
    });
    const rug = this.addPlane(5.0, 3.4, 2.1, 0.012, 1.3, -Math.PI / 2, 0, rugMat, 2.6);
    rug.rotation.z = 0.02;

    // ---------------- framed art ----------------
    const art1 = this.addBox(0.9, 0.14, 0.8, 0.9, 2.25, 4.94, m.woodDark, { collider: false, cast: false, tile: 0.5 });
    art1.rotation.z = 0.0;
    const pic1 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.0), m.paintings[0]);
    pic1.position.set(0.9, 2.25, 4.925);
    pic1.rotation.y = Math.PI;
    this.group.add(pic1);
    this.addBox(1.16, 1.06, 0.055, 0.9, 2.25, 4.96, m.woodDark, {
      collider: false,
      cast: false,
      placeable: false,
      tile: 0.5,
    });
    // crooked frame near the mirror
    const crooked = new THREE.Group();
    const cf = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.9, 0.05), m.brass);
    const cp = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.8), m.paintings[1]);
    cp.position.z = 0.03;
    crooked.add(cf, cp);
    crooked.position.set(0.95, 1.95, -4.93);
    crooked.rotation.z = 0.075;
    this.group.add(crooked);
    // desk-side line art
    const art2 = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.6), m.paintings[2]);
    art2.position.set(5.1, 2.15, -4.92);
    this.group.add(art2);
    this.addBox(0.95, 0.7, 0.05, 5.1, 2.15, -4.94, m.woodDark, {
      collider: false,
      cast: false,
      placeable: false,
      tile: 0.5,
    });

    // clock at 3:14
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 32), m.cream);
    clockFace.rotation.x = Math.PI / 2;
    clockFace.position.set(-3.3, 2.5, 4.94);
    this.group.add(clockFace);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 8, 32), m.brass);
    rim.position.set(-3.3, 2.5, 4.9);
    this.group.add(rim);
    const handMat = m.black;
    const hour = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.1, 0.008), handMat);
    hour.position.set(-3.3, 2.53, 4.88);
    hour.rotation.z = -Math.PI / 2 + 0.06;
    this.group.add(hour);
    const minute = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.15, 0.008), handMat);
    minute.position.set(-3.3, 2.56, 4.88);
    minute.rotation.z = -Math.PI / 2 + 1.46;
    this.group.add(minute);

    // phone on the nightstand
    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.18), m.black);
    phone.position.set(-3.55, 0.61, 0.16);
    phone.castShadow = true;
    this.group.add(phone);
  }

  private buildMirrorFrame() {
    const mirror = this.createMirrorSubject({
      id: 'mirror',
      center: [-2.5, 1.62, -4.97],
      width: 1.72,
      height: 2.9,
      plaque: { text: 'SERVICE MIRROR 043', y: 0.3 },
      kind: 'corridor',
      label: 'THE CORRIDOR',
      subjectText: '发现异常走廊',
      captureHint: '按 E 拍下走廊',
      smudges: { count: 14, xSpread: 1.3, yMin: 0.35, ySpan: 2.4 },
    });
    this.mirrorFrame = mirror.group;
    this.mirrorGlass = mirror.glass;
    this.photoSubject = mirror.subject;
  }

  private buildWallDetails() {
    const m = this.mats;

    // the missing exit: pencil outline + masking tape + an EXIT sign that points at nothing
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xd8cba6, roughness: 0.9 });
    const pencil = new THREE.MeshBasicMaterial({ color: 0x6d6252, transparent: true, opacity: 0.55 });
    // outline strips (very thin boxes on the plug face)
    const zs = 0.5;
    const xx = 6.44;
    const outline: [number, number, number, number, number][] = [
      [0.012, 2.86, 0.006, -0.72, 1.45],
      [0.012, 2.86, 0.006, 0.72, 1.45],
      [0.012, 0.006, 1.44, 0, 0.03],
      [0.012, 0.006, 1.44, 0, 2.87],
    ];
    for (const [w, h, d, zOff, y] of outline) {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pencil);
      o.position.set(xx, y, zs + zOff);
      o.rotation.x = 0;
      this.group.add(o);
    }
    // tape marks
    for (const [ty, tz, rot] of [
      [2.9, -0.72, 0.3],
      [2.9, 1.72, -0.4],
      [0.02, -0.72, -0.2],
      [0.02, 1.72, 0.5],
    ] as [number, number, number][]) {
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.2, 0.09), tapeMat);
      tape.position.set(6.43, ty, tz);
      tape.rotation.x = rot;
      this.group.add(tape);
    }
    // EXIT sign above the missing door
    const exitTex = this.textTexture('E X I T  ↓', {
      w: 512,
      h: 160,
      color: '#e9e0c8',
      bg: '#26352c',
      size: 62,
    });
    this.addSign(exitTex, 1.15, 0.36, 6.42, 3.12, 0.5, -Math.PI / 2, { bg: m.brass });

    // room number by the loop door
    const numTex = this.textTexture('0 4 3', {
      w: 512,
      h: 200,
      color: '#2b2419',
      bg: '#c9b98f',
      size: 120,
      font: '120px "Times New Roman", serif',
    });
    this.addSign(numTex, 0.4, 0.16, 2.95, 2.28, 4.92, Math.PI, { bg: m.brass });

    // "do not disturb" — hung and slowly turning
    const dndTex = this.textTexture('DO NOT\nDISTURB', {
      w: 256,
      h: 360,
      color: '#5a4a35',
      bg: '#e5dcc6',
      size: 32,
    });
    const dnd = this.addSign(dndTex, 0.3, 0.42, 1.45, 1.55, 4.9, Math.PI, { bg: m.brass });
    dnd.position.y = 1.55;
    this.animatedProps.push({ mesh: dnd, base: dnd.position.clone(), phase: 0.2, amp: 1 });

    // coat hook and hat near the loop door
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), m.brass);
    hook.position.set(0.8, 1.72, 4.93);
    hook.rotation.x = Math.PI / 2;
    this.group.add(hook);

    // skirting around the loop door interior
    this.addBox(0.06, 2.16, 0.06, 1.27, 1.08, 5.14, m.woodDark, { collider: false, placeable: false, tile: 0.6 });
    this.addBox(0.06, 2.16, 0.06, 2.33, 1.08, 5.14, m.woodDark, { collider: false, placeable: false, tile: 0.6 });

    // wall text in the stair room
    const wallText = chalkTexture('ALL EXITS ARE SUBJECT TO OBSERVATION', 1024, 128);
    const wt = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 0.78),
      new THREE.MeshBasicMaterial({ map: wallText, transparent: true, opacity: 0.5 }),
    );
    wt.position.set(19.0, 5.85, -5.32);
    this.group.add(wt);
  }

  /* --------------------------- the mirror world --------------------------- */

  private buildMirrorWorld() {
    const m = this.mats;
    const g = new THREE.Group();
    const x1 = -3.75;
    const x2 = -1.25;
    const zNear = -5.1;
    const zFar = -12.6;
    const glassH = 2.96;

    this.addBox(2.5, 0.24, 7.5, -2.5, -0.12, -8.85, m.carpet, {
      tile: 2.4,
      collider: false,
      group: g,
      cast: false,
    });
    this.addBox(0.18, glassH, 7.5, x1, glassH / 2, -8.85, m.wallCool, {
      tile: 2,
      collider: false,
      group: g,
    });
    this.addBox(0.18, glassH, 7.5, x2, glassH / 2, -8.85, m.wallCool, {
      tile: 2,
      collider: false,
      group: g,
    });
    this.addBox(2.5, 0.15, 7.5, -2.5, glassH, -8.85, m.ceiling, {
      tile: 2,
      collider: false,
      group: g,
    });
    this.addBox(2.5, glassH, 0.18, -2.5, glassH / 2, zFar, m.wallCool, {
      tile: 2,
      collider: false,
      group: g,
    });
    // runner
    const runnerMat = new THREE.MeshStandardMaterial({ map: m.carpet.map, color: 0x8e5b48, roughness: 1 });
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 6.9), runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(-2.5, 0.014, -8.9);
    g.add(runner);

    // ceiling strips
    for (let i = 0; i < 3; i++) {
      const z = -6.3 - i * 2.6;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.26), m.lampWarm);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(-2.5, 2.94, z);
      g.add(panel);
      const spot = new THREE.SpotLight(0xffc78f, 20, 6.2, 0.85, 0.85, 1.4);
      spot.position.set(-2.5, 2.9, z);
      spot.target.position.set(-2.5, 0, z);
      g.add(spot, spot.target);
    }
    // end door — red, with a sliver of light
    const endDoor = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.1, 0.08), m.redPaint);
    endDoor.position.set(-2.5, 1.05, zFar + 0.12);
    g.add(endDoor);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m.brass);
    knob.position.set(-2.13, 1.05, zFar + 0.18);
    g.add(knob);
    const exitTex = this.textTexture('EXIT', {
      w: 256,
      h: 96,
      color: '#2a1c16',
      bg: '#d4c49d',
      size: 44,
    });
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.14),
      new THREE.MeshBasicMaterial({ map: exitTex }),
    );
    sign.position.set(-2.5, 2.45, zFar + 0.19);
    g.add(sign);
    const red = new THREE.PointLight(0xff5e3a, 3.2, 2.6, 2);
    red.position.set(-2.5, 2.3, zFar + 0.4);
    g.add(red);
    // chair silhouette
    const ch = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.44), m.woodDark);
    seat.position.y = 0.45;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.06), m.woodDark);
    back.position.set(0, 0.73, -0.19);
    ch.add(seat, back);
    for (const [lx, lz] of [
      [-0.19, -0.18],
      [0.19, -0.18],
      [-0.19, 0.18],
      [0.19, 0.18],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), m.woodDark);
      leg.position.set(lx, 0.22, lz);
      ch.add(leg);
    }
    ch.position.set(-2.85, 0, -11.7);
    ch.rotation.y = 0.5;
    g.add(ch);

    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.receiveShadow = true;
        mesh.castShadow = false;
      }
    });
    this.group.add(g);

    // no collision inside the diorama — it is only ever seen through the glass
  }

  /* --------------------------- portal plug --------------------------- */

  private buildPortalWall() {
    this.portalSurface = this.createPortalSurface({
      id: 'portal',
      accepts: ['corridor'],
      center: [6.47, 1.45, 0.5],
      width: 2.4,
      height: 2.9,
      normal: [-1, 0, 0],
      region: { min: [6.2, 0.1, -0.8], max: [6.6, 3.0, 1.8] },
      landingPoint: [6.415, 1.45, 0.5],
      landingWidth: 2.15,
      landingHeight: 2.63,
      frameOffset: -0.05,
      lightPosition: [8.0, 2.2, 0.5],
      ringPosition: [6.38, 1.45, 0.5],
      bodyHalf: [0.1, 1.45, 1.2],
      prompt: '贴上走廊照片，打开通道',
      rejectPrompt: '请选中「走廊」照片',
    });
  }

  /* --------------------------- loop door --------------------------- */

  private buildLoopDoor() {
    this.loopHandle = this.createLoopDoor({
      hinge: [1.27, 5.08],
      hinge2: [1.27, 6.78],
      width: 1.04,
      vestibule: { min: [0.66, 0, 5.15], max: [2.94, 3.35, 6.86] },
      interactableId: 'loopdoor',
      interactableId2: 'loopdoor2',
      label: '打开门',
    });
  }

  /* --------------------------- corridor --------------------------- */

  private buildCorridor() {
    const m = this.mats;
    const x1 = 6.7;
    const x2 = 12.5;
    const z1 = -1.0;
    const z2 = 2.0;
    const h = 3.1;

    // floor
    this.addBox(x2 - x1, 0.22, z2 - z1, (x1 + x2) / 2, -0.11, 0.5, m.carpet, {
      tile: 2.6,
      collider: false,
    });
    this.addColliderOnly(x2 - x1, 0.3, z2 - z1, (x1 + x2) / 2, -0.15, 0.5);
    const runnerMat = new THREE.MeshStandardMaterial({ map: m.carpet.map, color: 0x8a5a48, roughness: 1 });
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1 - 0.5, 1.15), runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.rotation.z = Math.PI / 2;
    runner.position.set((x1 + x2) / 2, 0.006, 0.5);
    this.group.add(runner);

    // side walls
    this.addBox(x2 - x1, h, 0.18, (x1 + x2) / 2, h / 2, z1, m.wall, { tile: 2.1 });
    this.addBox(x2 - x1, h, 0.18, (x1 + x2) / 2, h / 2, z2, m.wall, { tile: 2.1 });
    this.addBox(x2 - x1, 0.16, z2 - z1, (x1 + x2) / 2, h, 0.5, m.ceiling, {
      tile: 2,
      collider: true,
    });

    // baseboards
    this.addBox(x2 - x1, 0.14, 0.03, (x1 + x2) / 2, 0.07, z1 + 0.1, m.woodDark, {
      collider: false,
      placeable: false,
      tile: 1,
    });
    this.addBox(x2 - x1, 0.14, 0.03, (x1 + x2) / 2, 0.07, z2 - 0.1, m.woodDark, {
      collider: false,
      placeable: false,
      tile: 1,
    });

    // ceiling lights
    for (let i = 0; i < 3; i++) {
      const x = 7.8 + i * 1.9;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.3), m.lampWarm);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, 3.085, 0.5);
      this.group.add(panel);
      const light = new THREE.PointLight(0xffc78f, 4.2, 5.6, 1.8);
      light.position.set(x, 2.85, 0.5);
      this.group.add(light);
      this.flickerLights.push({ light, base: 4.2, seed: 4 + i * 3.1 });
    }

    // framed pictures every few metres
    for (let i = 0; i < 4; i++) {
      const x = 7.7 + i * 1.45;
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.68), m.paintings[i % 3]);
      const side = i % 2 === 0 ? z1 + 0.1 : z2 - 0.1;
      pic.position.set(x, 1.65 + (i % 2) * 0.12, side);
      pic.rotation.y = side < 0 ? 0 : Math.PI;
      this.group.add(pic);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.76, 0.045), m.brass);
      fr.position.set(x, 1.65 + (i % 2) * 0.12, side + (side < 0 ? -0.01 : 0.01));
      this.group.add(fr);
    }

    // staff door on the north side
    this.staffDoorMesh = this.addBox(1.0, 2.15, 0.06, 9.6, 1.075, 2.06, m.redPaint, {
      collider: false,
      placeable: false,
      tile: 0.8,
    });
    this.addBox(1.1, 0.06, 0.12, 9.6, 2.2, 2.08, m.woodDark, { collider: false, placeable: false, tile: 0.6 });
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), m.brass);
    handle.position.set(9.2, 1.05, 2.01);
    this.group.add(handle);
    const staffTex = this.textTexture('STAFF ONLY', {
      w: 256,
      h: 64,
      color: '#2b2419',
      bg: '#c9b98f',
      size: 30,
    });
    this.addSign(staffTex, 0.32, 0.08, 9.6, 1.72, 1.99, Math.PI, { bg: m.brass });

    // side table with an old phone
    this.addBox(0.5, 0.7, 0.34, 11.5, 0.35, 1.72, m.wood, { tile: 0.6, cast: true });
    const tel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.16), m.black);
    tel.position.set(11.5, 0.77, 1.68);
    tel.castShadow = true;
    this.group.add(tel);
    const tel2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.19, 8), m.iron);
    tel2.rotation.z = Math.PI / 2;
    tel2.position.set(11.5, 0.85, 1.68);
    this.group.add(tel2);

    // luggage cart with one lonely suitcase
    this.addBox(0.9, 0.06, 0.5, 7.2, 0.76, -0.55, m.brass, { tile: 0.6, cast: true });
    for (const [lx, lz] of [
      [7.2 - 0.38, -0.55 - 0.18],
      [7.2 + 0.38, -0.55 - 0.18],
      [7.2 - 0.38, -0.55 + 0.18],
      [7.2 + 0.38, -0.55 + 0.18],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), m.brass);
      leg.position.set(lx, 0.36, lz);
      this.group.add(leg);
    }
    this.addBox(0.5, 0.36, 0.32, 7.2, 0.97, -0.55, m.fabric, { tile: 0.5, cast: true });

    // little "rooms 044–048" plaque at the entrance
    const roomsTex = this.textTexture('044 — 048', {
      w: 512,
      h: 100,
      color: '#3c3325',
      bg: '#c7b58f',
      size: 40,
      font: '40px "Times New Roman", serif',
    });
    this.addSign(roomsTex, 0.5, 0.1, 6.76, 2.3, 1.82, -Math.PI / 2, { bg: m.brass });

    // reveal lighting on the far side of the (currently closed) portal
    const corridorFill = new THREE.PointLight(0xffc78f, 3.2, 8, 1.9);
    corridorFill.position.set(10.2, 2.5, 0.5);
    this.group.add(corridorFill);

    // rug transition at the corridor mouth
    this.addBox(0.35, 0.02, 2.6, 6.72, 0.01, 0.5, m.woodDark, { collider: false, placeable: false, tile: 0.6 });
  }

  /* --------------------------- stair room --------------------------- */

  private buildStairRoom() {
    const m = this.mats;
    const x1 = 12.5;
    const x2 = 24.4;
    const z1 = -5.4;
    const z2 = 8.4;
    const h = 9.6;
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;

    // floor
    this.addBox(x2 - x1, 0.3, z2 - z1, cx, -0.15, cz, m.concrete, { tile: 3.4, collider: false });
    this.addColliderOnly(x2 - x1, 0.34, z2 - z1, cx, -0.17, cz);
    // subtle floor grid inlays
    for (let i = 1; i < 4; i++) {
      this.addBox(0.025, 0.006, z2 - z1 - 0.4, x1 + ((x2 - x1) / 4) * i, 0.004, cz, m.iron, {
        collider: false,
        placeable: false,
        tile: 0.5,
      });
    }

    // west wall (with corridor opening)
    this.addBox(0.2, h, 6.4, x1, h / 2, 5.2, m.concrete, { tile: 3 });
    this.addBox(0.2, h, 1.4, x1, h / 2, -4.7, m.concrete, { tile: 3 });
    this.addBox(0.2, h - 3.1, 3.0, x1, 3.1 + (h - 3.1) / 2, 0.5, m.concrete, { tile: 3 });
    // expose corridor walls flush
    this.addBox(0.12, 3.1, 0.2, x1 + 0.06, 1.55, -1.06, m.wall, { tile: 2 });
    this.addBox(0.12, 3.1, 0.2, x1 + 0.06, 1.55, 2.06, m.wall, { tile: 2 });

    // north wall
    this.addBox(x2 - x1, h, 0.24, cx, h / 2, z1, m.concrete, { tile: 3 });
    // south wall
    this.addBox(x2 - x1, h, 0.24, cx, h / 2, z2, m.concrete, { tile: 3 });
    // east wall — split around the exit doorway
    this.addBox(0.24, h, 3.27, x2, h / 2, -3.765, m.concrete, { tile: 3 });
    this.addBox(0.24, h, 9.37, x2, h / 2, 3.715, m.concrete, { tile: 3 });
    this.addBox(0.24, 4.65, 1.16, x2, 2.325, -1.55, m.concrete, { tile: 3 });
    this.addBox(0.24, 2.7, 1.16, x2, 8.25, -1.55, m.concrete, { tile: 3 });
    // ceiling
    this.addBox(x2 - x1, 0.2, z2 - z1, cx, h, cz, m.ceiling, { tile: 3.2, collider: false });
    this.addColliderOnly(x2 - x1, 0.2, z2 - z1, cx, h + 0.1, cz);

    // tall windows on the north wall
    for (let i = 0; i < 3; i++) {
      const wx = 16.0 + i * 3.4;
      const wy = 6.7;
      const ww = 1.7;
      const wh = 3.1;
      const frame = new THREE.Group();
      const bars = [
        [ww + 0.16, 0.12, 0.18, 0, wh / 2 + 0.08, 0],
        [ww + 0.16, 0.12, 0.18, 0, -wh / 2 - 0.08, 0],
        [0.12, wh, 0.18, -ww / 2 - 0.08, 0, 0],
        [0.12, wh, 0.18, ww / 2 + 0.08, 0, 0],
        [0.06, wh, 0.12, 0, 0, 0],
        [ww, 0.06, 0.12, 0, 0.2, 0],
      ];
      for (const [bw, bh, bd, bx, by, bz] of bars) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m.iron);
        bar.position.set(bx, by, bz);
        frame.add(bar);
      }
      const pane = new THREE.Mesh(
        new THREE.PlaneGeometry(ww, wh),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(0xc9d8d4).multiplyScalar(1.4),
          transparent: true,
          opacity: 0.92,
        }),
      );
      pane.position.z = 0.02;
      frame.add(pane);
      frame.position.set(wx, wy, z1 + 0.13);
      this.group.add(frame);
      // light shaft proxy
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(2.8, 9.6, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xdce7e1,
          transparent: true,
          opacity: 0.022,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(wx - 1.2, 5.2, z1 + 4.0);
      beam.rotation.z = 0.28;
      beam.rotation.x = -0.16;
      this.group.add(beam);
    }

    // columns at the north edge
    for (let i = 0; i < 3; i++) {
      const px = 15.2 + i * 3.6;
      const pz = -4.65;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 8.4, 12), m.concrete);
      col.position.set(px, 4.2, pz);
      col.castShadow = true;
      col.receiveShadow = true;
      this.group.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.92), m.concrete);
      cap.position.set(px, 8.25, pz);
      this.group.add(cap);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.3, 0.92), m.concrete);
      base.position.set(px, 0.15, pz);
      this.group.add(base);
      this.staticBody(new CANNON.Box(V(0.4, 4.2, 0.4)), px, 4.2, pz);
    }

    // hanging industrial lamps
    for (let i = 0; i < 2; i++) {
      const lx = 16.5 + i * 4.6;
      const lz = 2.0 - i * 3.0;
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.2, 4), m.iron);
      cable.position.set(lx, 8.1, lz);
      this.group.add(cable);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.44, 24, 1, true), m.iron);
      shade.position.set(lx, 6.95, lz);
      this.group.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), m.lampWarm);
      bulb.position.set(lx, 6.83, lz);
      this.group.add(bulb);
      const light = new THREE.PointLight(0xffc385, 30, 16, 1.6);
      light.position.set(lx, 6.7, lz);
      this.group.add(light);
      this.flickerLights.push({ light, base: 30, seed: 20 + i * 5 });
    }

    // the observation platform — needs a crate to climb
    const platTop = 1.15;
    this.addBox(3.8, platTop, 2.1, 15.1, platTop / 2, 7.2, m.concrete, {
      tile: 2.2,
      collider: false,
      cast: true,
    });
    this.addColliderOnly(3.8, platTop, 2.1, 15.1, platTop / 2, 7.2);
    // platform edge trim
    this.addBox(3.9, 0.06, 0.12, 15.1, platTop + 0.02, 6.16, m.brass, {
      collider: false,
      placeable: false,
      tile: 0.6,
    });
    // low railing (does not block the sight)
    for (let i = 0; i < 5; i++) {
      const rx = 13.4 + i * 0.85;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), m.brass);
      post.position.set(rx, platTop + 0.36, 6.18);
      this.group.add(post);
    }
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 3.5, 6), m.brass);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(15.1, platTop + 0.72, 6.18);
    this.group.add(rail);

    // sight tripod + eyepiece
    this.buildSight(platTop);

    // stair flight 1
    this.buildFlight(13.0, 17.4, 1.4, 0.0, 2.55, 11, 1.45);
    // landing
    this.addBox(1.7, 0.2, 1.5, 19.15, 2.45, -1.55, m.concrete, {
      tile: 1.8,
      collider: false,
      cast: true,
    });
    this.addColliderOnly(1.7, 0.2, 1.5, 19.15, 2.45, -1.55);
    // flight 2
    this.buildFlight(19.95, 23.35, -1.55, 2.55, 4.65, 10, 1.45);
    // exit landing
    this.addBox(1.3, 0.26, 3.0, 23.8, 4.52, -1.55, m.concrete, {
      tile: 1.8,
      collider: false,
      cast: true,
    });
    this.addColliderOnly(1.3, 0.26, 3.0, 23.8, 4.52, -1.55);
    // railings on the exit landing
    for (const side of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.8, 6), m.brass);
      r.rotation.x = Math.PI / 2;
      r.position.set(23.18, 5.55, -1.55);
      this.group.add(r);
    }
    this.addBox(0.06, 1.0, 3.0, 23.17, 5.1, -1.55, m.iron, { collider: false, placeable: false, tile: 0.8 });
    // vertical bars
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.9, 5), m.brass);
      bar.position.set(23.17, 5.12, -3.0 + i * 0.95);
      this.group.add(bar);
    }

    // bridge — invisible until the parallax sight locks
    this.buildBridge();

    // markers, tags
    const markers = this.createSightMarkers({
      a: [17.42, 2.725, 1.4],
      b: [18.85, 2.725, -1.57],
      tags: ['A', 'B'],
    });
    this.markerTips = markers.tips;
    this.sightDefinition.markerTips = markers.tips;

    // exit door + frame
    this.buildExitDoor();

    // floating impossible slabs (decor)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 1.6), m.concrete);
    slab.position.set(19.8, 7.4, -2.4);
    slab.rotation.set(0.12, 0.4, -0.22);
    slab.castShadow = true;
    this.group.add(slab);
    const slab2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 3.6), m.concrete);
    slab2.position.set(21.2, 6.1, 3.4);
    slab2.rotation.set(-0.2, -0.5, 0.08);
    slab2.castShadow = true;
    this.group.add(slab2);

    // floor arrows / observation paint
    const obsTex = this.textTexture('OBSERVATION POINT', {
      w: 512,
      h: 96,
      color: '#c8bda6',
      size: 30,
    });
    const obs = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.32),
      new THREE.MeshBasicMaterial({ map: obsTex, transparent: true, opacity: 0.4 }),
    );
    obs.rotation.x = -Math.PI / 2;
    obs.rotation.z = Math.PI;
    obs.position.set(14.8, 0.012, 5.2);
    this.group.add(obs);

    // painted arrow toward the stairs
    const arrowTex = this.textTexture('↑  THE STAIRS DO NOT MEET', {
      w: 1024,
      h: 128,
      color: '#bdb39e',
      size: 34,
    });
    const arrow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.44),
      new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, opacity: 0.35 }),
    );
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.z = Math.PI;
    arrow.position.set(15.6, 0.012, 4.0);
    this.group.add(arrow);
  }

  private buildFlight(
    xStart: number,
    xEnd: number,
    z: number,
    yStart: number,
    yEnd: number,
    steps: number,
    width: number,
  ) {
    const m = this.mats;
    const depth = (xEnd - xStart) / steps;
    const rise = (yEnd - yStart) / steps;
    for (let i = 0; i < steps; i++) {
      const top = yStart + rise * (i + 1);
      const x = xStart + depth * (i + 0.5);
      // solid block from floor for the first flight, floating wedge for the second
      const bottom = i === 0 ? yStart : top - 0.28;
      const h = top - bottom;
      this.addBox(depth + 0.01, h, width, x, bottom + h / 2, z, m.concrete, {
        tile: 1.5,
        cast: true,
        collider: false,
      });
      this.addColliderOnly(depth + 0.01, h, width, x, bottom + h / 2, z);
      // brass nose strip
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.02, width), m.brass);
      nose.position.set(x + depth / 2 - 0.012, top + 0.01, z);
      this.group.add(nose);
    }
  }

  private buildSight(platTop: number) {
    this.sightAnchor.set(14.8, platTop, 6.8);
    const sight = this.createSight({
      id: 'sight',
      anchor: [this.sightAnchor.x, this.sightAnchor.y, this.sightAnchor.z],
      eye: [this.sightPos.x, this.sightPos.y, this.sightPos.z],
      target: [this.sightTarget.x, this.sightTarget.y, this.sightTarget.z],
      label: '使用观测镜',
      plaque: { text: 'PARALLAX SIGHT  /  DO NOT ADJUST' },
    });
    this.sightDefinition = sight.definition;
  }

  private buildBridge() {
    this.bridgeHandle = this.createBridge({
      a: [17.42, 2.55, 1.4],
      b: [18.85, 2.55, -1.57],
      width: 1.25,
      bodyHalfWidth: 0.63,
    });
  }

  private buildExitDoor() {
    this.exitHandle = this.createExitDoor({
      center: [24.27, 4.65, -1.55],
      width: 1.1,
      voidCenter: [26.1, 6.125, -1.55],
      voidSize: [3.4, 2.95, 3.8],
      interactableId: 'exit',
      label: '打开红门',
      exitSign: 'E X I T',
    });
  }

  /* --------------------------- props --------------------------- */

  private buildProps() {
    const m = this.mats;

    // camera on the desk
    this.cameraPickup = this.createCameraPickup({
      position: [3.82, 0.83, -4.31],
      rotationY: -0.5,
      label: '拿起相机',
    });

    // dynamic wooden chair at the desk
    const chair = this.createChair();
    chair.body.position.set(3.9, 0.47, -3.52);
    chair.mesh.position.copy(chair.body.position as unknown as THREE.Vector3);
    chair.mesh.rotation.y = 0.2;
    chair.body.quaternion.setFromEuler(0, 0.2, 0);
    this.addProp(chair);

    // dynamic crate in the stair room
    const crate = this.createCrate(0.7);
    crate.body.position.set(14.5, 0.37, 5.15);
    crate.mesh.position.copy(crate.body.position as unknown as THREE.Vector3);
    this.addProp(crate);

    // second small crate near the corridor so the player learns to move things
    const crate2 = this.createCrate(0.52);
    crate2.body.position.set(7.3, 0.28, 1.45);
    crate2.mesh.position.copy(crate2.body.position as unknown as THREE.Vector3);
    this.addProp(crate2);

    // a loose book
    const book = new THREE.Group();
    const bm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.34), m.redPaint);
    book.add(bm);
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.32), m.paper);
    pages.position.y = 0.001;
    book.add(pages);
    const bBody = new CANNON.Body({
      mass: 1.4,
      material: this.matProp,
      shape: new CANNON.Box(V(0.14, 0.045, 0.18)),
      linearDamping: 0.2,
      angularDamping: 0.3,
    });
    bBody.position.set(-3.35, 0.09, 2.0);
    bBody.aabbNeedsUpdate = true;
    this.world.addBody(bBody);
    bBody.updateAABB();
    book.position.copy(bBody.position as unknown as THREE.Vector3);
    book.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.group.add(book);
    this.props.push({ id: 'book', mesh: book, body: bBody, grabbable: true, mass: 1.4, name: 'BOOK' });
    this.propMeshes.push(book);

    // staff door interactable
    const staffInteract = this.registerInteractable('staffdoor', [this.staffDoorMesh], '试试门把手');
    void staffInteract;
  }

  /* --------------------------- atmosphere --------------------------- */

  private buildAtmosphere() {
    this.createDust({
      regions: [
        { min: [-6.3, 0.1, -4.8], max: [6.3, 3.2, 4.8], count: 430 },
        { min: [6.8, 0.1, -0.9], max: [12.3, 3.0, 1.9], count: 160 },
        { min: [12.7, 0.1, -5.2], max: [24.2, 8.9, 8.2], count: 240 },
        { min: [-3.6, 0.1, -12.4], max: [-1.4, 2.9, -5.2], count: 70 },
      ],
    });
  }

  private buildLights() {
    const specs: LightSpec[] = [
      { type: 'hemisphere', sky: 0xc2cbc4, ground: 0x4e4438, intensity: 0.5 },
      { type: 'ambient', color: 0x9a917f, intensity: 0.26 },
      // main soft shadow light for the room
      {
        type: 'spot',
        color: 0xffd9ad,
        intensity: 20,
        distance: 16,
        angle: 1.0,
        penumbra: 0.85,
        decay: 1.3,
        position: [0.5, 3.2, 0.2],
        target: [1.5, 0, 1.5],
        shadow: true,
        shadowMapSize: 1024,
        shadowBias: -0.0012,
        shadowNormalBias: 0.02,
        shadowNear: 0.5,
        shadowFar: 12,
        flicker: { base: 20, seed: 77.1 },
      },
      // stair room cold daylight from the tall windows
      {
        type: 'spot',
        color: 0xbcd6dc,
        intensity: 55,
        distance: 26,
        angle: 0.9,
        penumbra: 0.9,
        decay: 1.2,
        position: [17.5, 7.0, -5.0],
        target: [17.0, 0, 2.4],
        shadow: false,
      },
      { type: 'point', color: 0x9fc4cf, intensity: 10, distance: 15, decay: 1.7, position: [22.0, 7.5, -3.0] },
      // warm room bounce in the stair hall
      { type: 'point', color: 0xffc78f, intensity: 10, distance: 14, decay: 1.8, position: [16.0, 3.2, 1.0] },
      // long shadows through the corridor
      {
        type: 'spot',
        color: 0xffc78f,
        intensity: 10,
        distance: 7,
        angle: 0.9,
        penumbra: 0.9,
        decay: 1.6,
        position: [9.6, 2.9, 0.5],
        target: [9.6, 0, 0.5],
        shadow: false,
      },
    ];
    this.addLights(specs);
  }

  /* ------------------------------------------------------------------ */
  /*  interactions                                                          */
  /* ------------------------------------------------------------------ */

  openPortal() {
    this.portalSurface.open();
  }

  formBridge() {
    return this.bridgeHandle.form();
  }

  /** 观测镜对齐过程中：让桥随进度逐块显形（0..1）。 */
  previewBridge(progress: number) {
    this.bridgeHandle.preview(progress);
  }

  openExit() {
    this.exitHandle.open();
  }

  /** 终局演出：门后的白光房间展开。 */
  updateEndingCinematic(time: number, reducedMotion: boolean) {
    this.exitHandle.updateCinematic(time, reducedMotion);
  }

  setExitEnabled(v: boolean) {
    const i = this.getInteractable('exit');
    if (i) i.enabled = v;
  }

  useLoopDoor() {
    this.loopHandle.useDoor();
  }

  useLoopDoor2() {
    this.loopHandle.useDoor2();
  }

  closeLoopDoor2() {
    this.loopHandle.closeDoor2();
  }

  resetCameraPickup() {
    this.cameraPickup?.take();
  }

  get isLoopTriggered() {
    return this.loopHandle.open;
  }
}

export type { Interactable, Prop };
