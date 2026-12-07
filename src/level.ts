import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterials, boxGeo, planeGeo, setShadow, type Materials } from './materials';
import { chalkTexture, dotTexture } from './textures';

export interface Prop {
  id: string;
  mesh: THREE.Group;
  body: CANNON.Body;
  grabbable: boolean;
  mass: number;
  name: string;
}

export interface Interactable {
  id: string;
  meshes: THREE.Object3D[];
  label: string;
  key: string;
  enabled: boolean;
  onInteract?: () => void;
}

interface DoorAnim {
  pivot: THREE.Group;
  body: CANNON.Body;
  closed: number;
  open: number;
  target: number;
  speed: number;
  angle: number;
}

const V = (x: number, y: number, z: number) => new CANNON.Vec3(x, y, z);

export class Level {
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
  portalPlugMeshes: THREE.Mesh[] = [];
  dust: THREE.Points | null = null;

  cameraPickup!: THREE.Group;
  cameraPickupBase = new THREE.Vector3();
  mirrorGlass!: THREE.Mesh;
  mirrorFrame!: THREE.Group;
  portalBody: CANNON.Body | null = null;
  portalOpen = false;
  portalOpenTime = -1;
  portalFlash = 0;
  portalRing: THREE.Mesh | null = null;
  portalLight!: THREE.PointLight;

  bridge!: THREE.Group;
  bridgeBody: CANNON.Body | null = null;
  bridgeFormed = false;
  bridgeTime = 0;
  bridgeGlow!: THREE.Mesh;

  sightPos = new THREE.Vector3(14.8, 2.9, 6.8);
  sightTarget = new THREE.Vector3(18.83, 2.9, -1.57);
  sightAnchor = new THREE.Vector3(14.8, 0, 6.8);
  markerA!: THREE.Mesh;
  markerB!: THREE.Mesh;
  markerTips: THREE.Mesh[] = [];
  sightGroup!: THREE.Group;

  exitOpened = false;
  exitDoorPivot!: THREE.Group;
  exitDoorBody: CANNON.Body | null = null;
  private exitGlow!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private exitLight!: THREE.PointLight;
  private exitPanels!: { left: THREE.Mesh; right: THREE.Mesh; ceiling: THREE.Mesh };
  staffDoorMesh!: THREE.Mesh;

  loopDoorPivot!: THREE.Group;
  loopDoorBody: CANNON.Body | null = null;
  loopDoor2Pivot!: THREE.Group;
  loopDoor2Body: CANNON.Body | null = null;
  loopDoorOpen = false;
  loopDoor2Open = false;

  private doors: DoorAnim[] = [];
  private staticBoxes: THREE.Mesh<THREE.BoxGeometry, THREE.Material>[] = [];
  private exitDoorBacking!: THREE.Mesh;
  private flickerLights: { light: THREE.Light; base: number; seed: number }[] = [];
  private animatedProps: { mesh: THREE.Group; base: THREE.Vector3; phase: number; amp: number }[] = [];
  private dustSeeds: Float32Array | null = null;
  private dustBase: Float32Array | null = null;
  private time = 0;

  // reusable
  private raycaster = new THREE.Raycaster();

  constructor() {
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

    this.scene.background = new THREE.Color(0x0c0b0a);
    this.scene.fog = new THREE.FogExp2(0x6c6558, 0.0125);
    this.scene.add(this.group);

    this.build();
  }

  /* ------------------------------------------------------------------ */
  /*  build                                                             */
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

  /* ---------------------------- helpers ---------------------------- */

  private staticBody(shape: CANNON.Shape, x: number, y: number, z: number, rotY = 0) {
    const body = new CANNON.Body({ mass: 0, material: this.matStatic, shape });
    body.position.set(x, y, z);
    if (rotY) body.quaternion.setFromEuler(0, rotY, 0);
    body.aabbNeedsUpdate = true;
    body.updateAABB();
    this.world.addBody(body);
    return body;
  }

  private addBox(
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

  private batchStaticBoxes() {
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

  private addColliderOnly(w: number, h: number, d: number, x: number, y: number, z: number) {
    this.staticBody(new CANNON.Box(V(w / 2, h / 2, d / 2)), x, y, z);
  }

  private addPlane(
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

  private textTexture(text: string, opts: { w?: number; h?: number; color?: string; bg?: string; size?: number; font?: string } = {}) {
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

  private addSign(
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

  private addSconce(x: number, y: number, z: number, rotY: number, color = 0xffd3a0, intensity = 6) {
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

  /* --------------------------- hotel room --------------------------- */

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
    this.scene.add(windowWash, windowWash.target);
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
    const m = this.mats;
    const g = new THREE.Group();
    const frameMat = m.brass;
    const w = 1.72;
    const h = 2.9;
    const cx = -2.5;
    const cy = 1.62;
    const z = -4.97;
    const t = 0.11;
    // frame bars
    const bars: [number, number, number, number, number, number][] = [
      [t, h, 0.09, cx - w / 2, cy, z],
      [t, h, 0.09, cx + w / 2, cy, z],
      [w + t, t, 0.09, cx, cy + h / 2, z],
      [w + t, t * 0.8, 0.09, cx, cy - h / 2, z],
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
    this.mirrorFrame = g;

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
    this.mirrorGlass = glass;

    // smudges / dust specks on the glass
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Mesh(
        new THREE.CircleGeometry(0.012 + Math.random() * 0.03, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }),
      );
      s.position.set(cx + (Math.random() - 0.5) * 1.3, 0.35 + Math.random() * 2.4, z + 0.025);
      this.group.add(s);
    }

    // plaque
    const plaqueTex = this.textTexture('SERVICE MIRROR 043', {
      w: 512,
      h: 96,
      color: '#3c3325',
      bg: '#c7b58f',
      size: 34,
      font: '34px "Times New Roman", serif',
    });
    this.addSign(plaqueTex, 0.42, 0.08, -2.5, 0.3, -4.88, 0, { bg: m.brass });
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
    const m = this.mats;
    const wallpaperStrip = m.wall.clone();
    const strips = 12;
    const totalZ = 2.4;
    const height = 2.9;
    const centerY = 1.45;
    const stripW = totalZ / strips;
    const x = 6.47;
    for (let i = 0; i < strips; i++) {
      const z = -0.7 + stripW * (i + 0.5);
      const geo = boxGeo(0.05, height, stripW, 2.2);
      const mesh = new THREE.Mesh(geo, wallpaperStrip);
      mesh.position.set(x, centerY, z);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.userData.portalStrip = i;
      mesh.userData.basePos = mesh.position.clone();
      this.group.add(mesh);
      this.portalPlugMeshes.push(mesh);
      this.placeableMeshes.push(mesh);
    }
    this.portalBody = this.staticBody(
      new CANNON.Box(V(0.1, height / 2, totalZ / 2)),
      x,
      centerY,
      0.5,
    );

    // reveal frame: thin brass threshold and a light that wakes up on opening
    this.portalLight = new THREE.PointLight(0xffc78f, 0, 7, 1.8);
    this.portalLight.position.set(8.0, 2.2, 0.5);
    this.group.add(this.portalLight);

    const frame = new THREE.Group();
    const t = 0.055;
    const frameMat = m.brass;
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.09, height, t), frameMat);
    left.position.set(6.42, centerY, -0.7 - t / 2);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.09, height, t), frameMat);
    right.position.set(6.42, centerY, 1.7 + t / 2);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.09, t, 2.4 + t * 2), frameMat);
    top.position.set(6.42, height, 0.5);
    frame.add(left, right, top);
    frame.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = false;
    });
    this.group.add(frame);
    (frame as THREE.Group).visible = true;
  }

  /* --------------------------- loop door --------------------------- */

  private buildLoopDoor() {
    const m = this.mats;
    // vestibule behind the south door
    this.addBox(0.2, 3.35, 1.7, 0.66, 1.675, 6.0, m.wallCool, { tile: 2, collider: false });
    this.addBox(0.2, 3.35, 1.7, 2.94, 1.675, 6.0, m.wallCool, { tile: 2, collider: false });
    this.addBox(2.5, 3.35, 0.2, 1.8, 1.675, 6.86, m.wallCool, { tile: 2, collider: false });
    this.addBox(2.5, 0.16, 1.8, 1.8, 3.34, 6.0, m.ceiling, { tile: 2, collider: false });
    this.addBox(2.5, 0.2, 1.8, 1.8, -0.05, 6.0, m.carpet, { tile: 1.5, collider: false });
    // keep the player inside the room until the door is actually opened
    this.addColliderOnly(0.16, 3.35, 1.7, 1.76, 1.675, 6.05);
    // little ceiling lamp in the vestibule
    const vlight = new THREE.PointLight(0xffb979, 2.2, 2.5, 1.8);
    vlight.position.set(1.8, 2.6, 6.2);
    this.group.add(vlight);

    // first door, hinged at x=1.27
    const mkDoor = (hingeX: number, hingeZ: number, dir: 1, color: THREE.Material, w = 1.04) => {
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

    this.loopDoorPivot = mkDoor(1.27, 5.08, 1, m.greenPaint, 1.04);
    this.loopDoorBody = this.staticBody(new CANNON.Box(V(0.52, 1.08, 0.06)), 1.8, 1.08, 5.08);
    this.loopDoor2Pivot = mkDoor(1.27, 6.78, 1, m.redPaint, 1.04);
    this.loopDoor2Body = this.staticBody(new CANNON.Box(V(0.52, 1.08, 0.06)), 1.8, 1.08, 6.78);
    this.loopDoor2Pivot.visible = true;
    this.doors.push({
      pivot: this.loopDoorPivot,
      body: this.loopDoorBody,
      closed: 0,
      open: -1.52,
      target: 0,
      speed: 3.2,
      angle: 0,
    });
    this.doors.push({
      pivot: this.loopDoor2Pivot,
      body: this.loopDoor2Body,
      closed: 0,
      open: 1.52,
      target: 0,
      speed: 3.2,
      angle: 0,
    });

    // door frame
    for (const [x, w] of [
      [1.24, 0.08],
      [2.36, 0.08],
    ] as [number, number][]) {
      this.addBox(w, 2.3, 0.12, x, 1.15, 5.11, m.woodDark, { collider: false, placeable: false, tile: 0.8 });
    }
    this.addBox(1.2, 0.09, 0.12, 1.8, 2.3, 5.11, m.woodDark, { collider: false, placeable: false, tile: 0.8 });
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
    const markerGeo = new THREE.CylinderGeometry(0.022, 0.03, 0.35, 8);
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xc9a46a,
      metalness: 0.9,
      roughness: 0.3,
      emissive: 0x3a2208,
      emissiveIntensity: 0.4,
    });
    this.markerA = new THREE.Mesh(markerGeo, markerMat);
    this.markerA.position.set(17.42, 2.725, 1.4);
    this.markerB = new THREE.Mesh(markerGeo, markerMat);
    this.markerB.position.set(18.85, 2.725, -1.57);
    this.group.add(this.markerA, this.markerB);
    for (const pos of [this.markerA, this.markerB]) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), m.lampWarm);
      tip.position.copy(pos.position).add(new THREE.Vector3(0, 0.18, 0));
      this.group.add(tip);
      this.markerTips.push(tip);
    }
    // tags beneath the markers
    const tagA = this.textTexture('A', { w: 64, h: 64, color: '#20180e', bg: '#c9a46a', size: 40 });
    const tagB = this.textTexture('B', { w: 64, h: 64, color: '#20180e', bg: '#c9a46a', size: 40 });
    this.addSign(tagA, 0.1, 0.1, 17.42, 2.52, 1.48, 0);
    this.addSign(tagB, 0.1, 0.1, 18.85, 2.52, -1.49, 0);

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
    const dir = new THREE.Vector3().subVectors(this.sightTarget, this.sightPos);
    g.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI;
    this.sightAnchor.y = platTop;
    g.position.copy(this.sightAnchor);
    this.group.add(g);
    this.sightGroup = g;

    // plaque on the tripod
    const plaqueTex = this.textTexture('PARALLAX SIGHT  /  DO NOT ADJUST', {
      w: 768,
      h: 96,
      color: '#3c3325',
      bg: '#c7b58f',
      size: 28,
    });
    this.addSign(plaqueTex, 0.62, 0.08, this.sightAnchor.x, platTop + 1.28, this.sightAnchor.z + 0.26, 0.0, {
      bg: m.brass,
    });
    // small lamp on sight to make it discoverable
    const glow = new THREE.PointLight(0xffd7a0, 2.4, 2.6, 2);
    glow.position.set(this.sightAnchor.x, platTop + 1.8, this.sightAnchor.z + 0.4);
    this.group.add(glow);
    this.flickerLights.push({ light: glow, base: 2.4, seed: 30.2 });
  }

  private buildBridge() {
    const m = this.mats;
    const a = new THREE.Vector3(17.42, 2.55, 1.4);
    const b = new THREE.Vector3(18.85, 2.55, -1.57);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const len = a.distanceTo(b);
    const angle = Math.atan2(-(b.z - a.z), b.x - a.x);
    const g = new THREE.Group();
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xe5d9bf,
      roughness: 0.45,
      metalness: 0.1,
      emissive: 0x8a5a2a,
      emissiveIntensity: 0.0,
      transparent: true,
      opacity: 0,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.11, 1.25), deckMat);
    deck.position.y = -0.055;
    g.add(deck);
    const edgeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffd9a0).multiplyScalar(1.8),
      transparent: true,
      opacity: 0,
    });
    for (const s of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.025), edgeMat);
      edge.position.set(0, 0.018, s * 0.62);
      g.add(edge);
    }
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
    this.bridge = g;
    this.bridgeGlow = glow;
    // remember material for animation
    (this.bridge as THREE.Group).userData = { deck, edgeMat, deckMat };
  }

  private buildExitDoor() {
    const m = this.mats;
    const x = 24.27;
    const z = -1.55;
    const y = 4.65;
    // reveal
    this.exitDoorBacking = this.addBox(0.1, 2.15, 1.5, x + 0.08, y + 1.075, z, m.ceiling, {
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
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.12, 1.1), m.redPaint);
    panel.position.set(0, 1.06, 0.55);
    panel.castShadow = true;
    pivot.add(panel);
    const inset = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.7, 0.7), m.woodDark);
    inset.position.set(-0.04, 1.4, 0.55);
    pivot.add(inset);
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), m.brass);
    handle.position.set(-0.07, 1.02, 0.98);
    pivot.add(handle);
    this.group.add(pivot);
    this.exitDoorPivot = pivot;
    this.exitDoorBody = this.staticBody(new CANNON.Box(V(0.06, 1.06, 0.55)), x, y + 1.06, z);

    // EXIT sign
    const exitTex = this.textTexture('E X I T', {
      w: 512,
      h: 140,
      color: '#ffd8a0',
      bg: '#4a1c16',
      size: 60,
    });
    this.addSign(exitTex, 0.95, 0.26, x - 0.06, y + 2.5, z, Math.PI / 2, { bg: m.brass });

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
    this.addBox(3.4, 0.3, 3.8, 26.1, 4.5, -1.55, whiteMat, {
      tile: 2,
      collider: false,
      cast: false,
      group: voidG,
    });
    this.addColliderOnly(3.4, 0.3, 3.8, 26.1, 4.5, -1.55);
    // side walls
    const left = this.addBox(3.4, 2.95, 0.18, 26.1, 6.125, -3.45, whiteMat, {
      tile: 2,
      collider: false,
      movable: true,
      group: voidG,
    });
    this.addColliderOnly(3.4, 2.95, 0.18, 26.1, 6.125, -3.45);
    const right = this.addBox(3.4, 2.95, 0.18, 26.1, 6.125, 0.35, whiteMat, {
      tile: 2,
      collider: false,
      movable: true,
      group: voidG,
    });
    this.addColliderOnly(3.4, 2.95, 0.18, 26.1, 6.125, 0.35);
    // far wall
    this.addBox(0.2, 2.95, 3.8, 27.8, 6.125, -1.55, whiteMat, {
      tile: 2,
      collider: false,
      group: voidG,
    });
    this.addColliderOnly(0.2, 2.95, 3.8, 27.8, 6.125, -1.55);
    // ceiling
    const ceiling = this.addBox(3.4, 0.18, 3.8, 26.1, 7.55, -1.55, whiteMat, {
      tile: 2,
      collider: false,
      movable: true,
      group: voidG,
    });
    this.addColliderOnly(3.4, 0.18, 3.8, 26.1, 7.55, -1.55);
    const white = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.8),
      new THREE.MeshBasicMaterial({ color: 0xfffaf0 }),
    );
    white.position.set(27.68, 6.1, -1.55);
    white.rotation.y = -Math.PI / 2;
    voidG.add(white);
    const exitLight = new THREE.PointLight(0xfff3dc, 0, 9, 1.4);
    exitLight.position.set(26.4, 6.2, -1.5);
    voidG.add(exitLight);
    this.group.add(voidG);
    this.exitGlow = white;
    this.exitLight = exitLight;
    this.exitPanels = { left, right, ceiling };
  }

  /* --------------------------- props --------------------------- */

  private buildProps() {
    const m = this.mats;

    // camera on the desk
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
    cam.position.set(3.82, 0.83, -4.31);
    cam.rotation.set(0, -0.5, 0);
    this.group.add(cam);
    this.cameraPickup = cam;
    this.cameraPickupBase.copy(cam.position);
    // subtle prompt glow
    const glow = new THREE.PointLight(0xffca8c, 1.4, 1.6, 2);
    glow.position.set(3.82, 1.1, -4.2);
    this.group.add(glow);
    this.flickerLights.push({ light: glow, base: 1.4, seed: 14.7 });

    const cameraInteract: Interactable = {
      id: 'camera',
      meshes: [cam],
      label: 'TAKE THE CAMERA',
      key: 'LMB',
      enabled: true,
    };
    cam.traverse((o) => {
      o.userData.interactable = cameraInteract;
    });
    this.interactables.push(cameraInteract);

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

    // doors & sight interactables
    const loopInteract: Interactable = {
      id: 'loopdoor',
      meshes: [this.loopDoorPivot],
      label: 'OPEN THE DOOR',
      key: 'LMB',
      enabled: true,
    };
    this.loopDoorPivot.traverse((o) => (o.userData.interactable = loopInteract));
    this.interactables.push(loopInteract);

    const loop2Interact: Interactable = {
      id: 'loopdoor2',
      meshes: [this.loopDoor2Pivot],
      label: 'OPEN THE DOOR',
      key: 'LMB',
      enabled: true,
    };
    this.loopDoor2Pivot.traverse((o) => (o.userData.interactable = loop2Interact));
    this.interactables.push(loop2Interact);

    const staffInteract: Interactable = {
      id: 'staffdoor',
      meshes: [this.staffDoorMesh],
      label: 'TRY THE HANDLE',
      key: 'LMB',
      enabled: true,
    };
    this.staffDoorMesh.userData.interactable = staffInteract;
    this.interactables.push(staffInteract);

    const sightInteract: Interactable = {
      id: 'sight',
      meshes: [this.sightGroup],
      label: 'LOOK THROUGH THE SIGHT',
      key: 'LMB',
      enabled: true,
    };
    this.sightGroup.traverse((o) => (o.userData.interactable = sightInteract));
    this.interactables.push(sightInteract);

    const exitInteract: Interactable = {
      id: 'exit',
      meshes: [this.exitDoorPivot],
      label: 'OPEN THE EXIT',
      key: 'LMB',
      enabled: false,
    };
    this.exitDoorPivot.traverse((o) => (o.userData.interactable = exitInteract));
    this.interactables.push(exitInteract);
  }

  private createChair(): { mesh: THREE.Group; body: CANNON.Body; id: string; grabbable: boolean; mass: number; name: string } {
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
    return { mesh: g, body, id: 'chair', grabbable: true, mass: 7, name: 'WOODEN CHAIR' };
  }

  private createCrate(size: number) {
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
      id: `crate-${size}`,
      grabbable: true,
      mass: size * 22,
      name: 'CRATE',
    };
  }

  private addProp(p: { mesh: THREE.Group; body: CANNON.Body; id: string; grabbable: boolean; mass: number; name: string }) {
    const prop: Prop = { ...p };
    (prop.mesh as THREE.Group).userData.prop = prop;
    prop.mesh.traverse((o) => (o.userData.prop = prop));
    this.props.push(prop);
    this.propMeshes.push(prop.mesh);
    this.placeableMeshes.push(prop.mesh);
  }

  /* --------------------------- atmosphere --------------------------- */

  private buildAtmosphere() {
    const count = 900;
    const pos = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // distribute across rooms
      let x = 0;
      let y = 0;
      let z = 0;
      if (i < 430) {
        x = -6.3 + Math.random() * 12.6;
        y = 0.1 + Math.random() * 3.1;
        z = -4.8 + Math.random() * 9.6;
      } else if (i < 590) {
        x = 6.8 + Math.random() * 5.5;
        y = 0.1 + Math.random() * 2.9;
        z = -0.9 + Math.random() * 2.8;
      } else if (i < 830) {
        x = 12.7 + Math.random() * 11.5;
        y = 0.1 + Math.random() * 8.8;
        z = -5.2 + Math.random() * 13.4;
      } else {
        x = -3.6 + Math.random() * 2.2;
        y = 0.1 + Math.random() * 2.8;
        z = -12.4 + Math.random() * 7.2;
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
      seeds[i] = Math.random() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.022,
      map: dotTexture(),
      color: 0xffe3b8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.group.add(points);
    this.dust = points;
    this.dustBase = base;
    this.dustSeeds = seeds;
  }

  private buildLights() {
    const hemi = new THREE.HemisphereLight(0xc2cbc4, 0x4e4438, 0.5);
    this.scene.add(hemi);
    const ambient = new THREE.AmbientLight(0x9a917f, 0.26);
    this.scene.add(ambient);

    // main soft shadow light for the room
    const key = new THREE.SpotLight(0xffd9ad, 20, 16, 1.0, 0.85, 1.3);
    key.position.set(0.5, 3.2, 0.2);
    key.target.position.set(1.5, 0, 1.5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    this.scene.add(key, key.target);
    this.flickerLights.push({ light: key, base: 20, seed: 77.1 });

    // stair room cold daylight from the tall windows
    const cool = new THREE.SpotLight(0xbcd6dc, 55, 26, 0.9, 0.9, 1.2);
    cool.position.set(17.5, 7.0, -5.0);
    cool.target.position.set(17.0, 0, 2.4);
    cool.castShadow = false;
    this.scene.add(cool, cool.target);

    const cool2 = new THREE.PointLight(0x9fc4cf, 10, 15, 1.7);
    cool2.position.set(22.0, 7.5, -3.0);
    this.scene.add(cool2);

    // warm room bounce in the stair hall
    const hallFill = new THREE.PointLight(0xffc78f, 10, 14, 1.8);
    hallFill.position.set(16.0, 3.2, 1.0);
    this.scene.add(hallFill);

    // long shadows through the corridor
    const corridorSpot = new THREE.SpotLight(0xffc78f, 10, 7, 0.9, 0.9, 1.6);
    corridorSpot.position.set(9.6, 2.9, 0.5);
    corridorSpot.target.position.set(9.6, 0, 0.5);
    this.scene.add(corridorSpot, corridorSpot.target);
  }

  /* ------------------------------------------------------------------ */
  /*  interactions                                                      */
  /* ------------------------------------------------------------------ */

  getInteractable(id: string) {
    return this.interactables.find((i) => i.id === id);
  }

  useLoopDoor() {
    if (!this.loopDoorOpen) {
      this.loopDoorOpen = true;
      const d = this.doors[0];
      d.target = d.open;
      if (this.loopDoorBody) {
        this.world.removeBody(this.loopDoorBody);
        this.loopDoorBody = null;
      }
    }
  }

  useLoopDoor2() {
    if (!this.loopDoor2Open) {
      this.loopDoor2Open = true;
      const d = this.doors[1];
      d.target = d.open;
      if (this.loopDoor2Body) {
        this.world.removeBody(this.loopDoor2Body);
        this.loopDoor2Body = null;
      }
    }
  }

  closeLoopDoor2() {
    this.loopDoor2Open = false;
    const d = this.doors[1];
    d.target = d.closed;
  }

  openExit() {
    if (this.exitOpened) return;
    this.exitOpened = true;
    this.exitDoorPivot.rotation.y = 0;
    this.exitDoorBacking.visible = false;
    if (this.exitDoorBody) {
      this.world.removeBody(this.exitDoorBody);
      this.exitDoorBody = null;
    }
    this.exitGlow.visible = true;
    this.exitLight.intensity = 14;
    this.animatedProps.push({
      mesh: this.exitDoorPivot as unknown as THREE.Group,
      base: this.exitDoorPivot.position.clone(),
      phase: 0,
      amp: 0,
    });
  }

  updateExitCinematic(time: number, reducedMotion: boolean) {
    const unfold = THREE.MathUtils.smoothstep(time, 0.45, 3.6);
    const light = THREE.MathUtils.smoothstep(time, 1.2, 4.5);
    const { left, right, ceiling } = this.exitPanels;
    if (!reducedMotion) {
      left.position.z = -3.45 - 1.6 * unfold;
      right.position.z = 0.35 + 1.6 * unfold;
      left.rotation.x = 0.62 * unfold;
      right.rotation.x = -0.62 * unfold;
      ceiling.position.y = 7.55 + 1.15 * unfold;
      ceiling.rotation.z = 0.24 * unfold;
    }
    this.exitLight.intensity = 14 + 33 * light;
    this.exitGlow.material.color.setRGB(1 + 1.25 * light, 0.96 + 1.14 * light, 0.9 + light);
  }

  openPortal() {
    if (this.portalOpen) return false;
    this.portalOpen = true;
    this.portalOpenTime = this.time;
    this.portalFlash = 1;
    if (this.portalBody) {
      this.world.removeBody(this.portalBody);
      this.portalBody = null;
    }
    // strips start falling
    this.portalPlugMeshes.forEach((mesh, i) => {
      mesh.userData.falling = true;
      mesh.userData.delay = i * 0.045;
      mesh.userData.vel = new THREE.Vector3((Math.random() - 0.5) * 0.35, -0.6, (Math.random() - 0.5) * 0.35);
      mesh.userData.angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 3,
      );
    });
    this.portalLight.intensity = 9;
    // expanding ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.34, 48),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xffd9a0).multiplyScalar(2.4),
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.position.set(6.38, 1.45, 0.5);
    ring.rotation.y = Math.PI / 2;
    this.group.add(ring);
    this.portalRing = ring;
    return true;
  }

  formBridge() {
    if (this.bridgeFormed) return false;
    this.bridgeFormed = true;
    this.bridgeTime = this.time;
    this.bridge.visible = true;
    const a = new THREE.Vector3(17.42, 2.55, 1.4);
    const b = new THREE.Vector3(18.85, 2.55, -1.57);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const len = a.distanceTo(b);
    const angle = Math.atan2(-(b.z - a.z), b.x - a.x);
    const body = new CANNON.Body({
      mass: 0,
      material: this.matStatic,
      shape: new CANNON.Box(V(len / 2, 0.06, 0.63)),
    });
    body.position.set(mid.x, 2.49, mid.z);
    body.quaternion.setFromEuler(0, angle, 0);
    body.aabbNeedsUpdate = true;
    body.updateAABB();
    this.world.addBody(body);
    this.bridgeBody = body;
    return true;
  }

  setExitEnabled(v: boolean) {
    const i = this.getInteractable('exit');
    if (i) i.enabled = v;
  }

  get isLoopTriggered() {
    return this.loopDoorOpen;
  }

  /* ------------------------------------------------------------------ */
  /*  per-frame                                                         */
  /* ------------------------------------------------------------------ */

  update(dt: number, elapsed: number) {
    this.time += dt;
    const t = this.time;

    // door animations
    for (const d of this.doors) {
      const target = d.target;
      d.angle += (target - d.angle) * Math.min(1, dt * 4.4);
      d.pivot.rotation.y = d.angle;
    }

    // exit door — a slow, impossible-feeling swing
    if (this.exitOpened) {
      this.exitDoorPivot.rotation.y += (1.45 - this.exitDoorPivot.rotation.y) * Math.min(1, dt * 2.0);
    }

    // light flicker
    for (const f of this.flickerLights) {
      const n =
        Math.sin(t * 2.3 + f.seed) * 0.5 +
        Math.sin(t * 11.7 + f.seed * 3.7) * 0.22 +
        Math.sin(t * 31.0 + f.seed * 1.3) * 0.07;
      f.light.intensity = f.base * (1 + n * 0.028);
    }

    // camera pickup bobbing
    if (this.cameraPickup.visible) {
      this.cameraPickup.position.y = this.cameraPickupBase.y + Math.sin(t * 1.7) * 0.012;
      this.cameraPickup.rotation.y = -0.5 + Math.sin(t * 0.5) * 0.06;
    }

    // props sync
    for (const p of this.props) {
      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
    }

    // portal strips
    if (this.portalOpen) {
      const openT = t - this.portalOpenTime;
      for (const mesh of this.portalPlugMeshes) {
        if (!mesh.userData.falling) continue;
        if (openT < mesh.userData.delay) continue;
        const vel = mesh.userData.vel as THREE.Vector3;
        const ang = mesh.userData.angVel as THREE.Vector3;
        vel.y -= dt * 11;
        mesh.position.addScaledVector(vel, dt);
        mesh.rotation.x += ang.x * dt;
        mesh.rotation.y += ang.y * dt;
        mesh.rotation.z += ang.z * dt;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (openT > 1.3) {
          mat.transparent = true;
          mat.opacity = Math.max(0, 1 - (openT - 1.3) * 0.9);
        }
        if (mesh.position.y < -1.2) mesh.visible = false;
      }
      if (this.portalRing) {
        const k = Math.min(1, openT / 1.1);
        this.portalRing.scale.setScalar(1 + k * 10);
        (this.portalRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - k));
        if (k >= 1) {
          this.group.remove(this.portalRing);
          this.portalRing = null;
        }
      }
      this.portalLight.intensity = 9 * Math.max(0.2, 1 - openT * 0.25) + Math.sin(t * 3) * 0.4;
      this.portalFlash = Math.max(0, this.portalFlash - dt * 0.7);
    }

    // bridge materialisation
    if (this.bridgeFormed && this.bridge.visible) {
      const age = t - this.bridgeTime;
      const k = Math.min(1, age / 1.9);
      const ease = 1 - Math.pow(1 - k, 3);
      const { deck, edgeMat, deckMat } = this.bridge.userData as {
        deck: THREE.Mesh;
        edgeMat: THREE.MeshBasicMaterial;
        deckMat: THREE.MeshStandardMaterial;
      };
      this.bridge.scale.set(Math.max(0.025, ease), 1, 1);
      deckMat.opacity = Math.min(1, k * 1.6);
      deckMat.emissiveIntensity = 0.55 * (1 - k) + 0.05;
      edgeMat.opacity = 0.9 * (1 - k * 0.35);
      (this.bridgeGlow.material as THREE.MeshBasicMaterial).opacity = 0.28 * Math.max(0, 1 - k);
      if (k >= 1) {
        deckMat.transparent = false;
        deckMat.opacity = 1;
      }
    }

    // marker tips pulse
    const pulse = 0.55 + Math.sin(t * 2.6) * 0.45;
    for (const tip of this.markerTips) {
      (tip.material as THREE.MeshBasicMaterial).opacity = 1;
      tip.scale.setScalar(0.9 + pulse * 0.25);
    }

    // dust
    if (this.dust && this.dustBase && this.dustSeeds) {
      const attr = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        const s = this.dustSeeds[i];
        arr[i * 3] = this.dustBase[i * 3] + Math.sin(t * 0.12 + s) * 0.16;
        arr[i * 3 + 1] = this.dustBase[i * 3 + 1] + Math.sin(t * 0.07 + s * 2.3) * 0.28;
        arr[i * 3 + 2] = this.dustBase[i * 3 + 2] + Math.cos(t * 0.1 + s * 1.7) * 0.16;
      }
      attr.needsUpdate = true;
    }

    // slow sway of hanging signs
    for (const a of this.animatedProps) {
      if (a.amp === 0) continue;
      a.mesh.rotation.z = Math.sin(t * 0.9 + a.phase) * 0.06 * a.amp;
    }
  }

  resetCameraPickup() {
    this.cameraPickup.visible = false;
    const i = this.getInteractable('camera');
    if (i) i.enabled = false;
  }
}
