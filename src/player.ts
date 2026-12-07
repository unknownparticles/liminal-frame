import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Materials } from './materials';

export type PlayerMode = 'third' | 'first' | 'sight' | 'cinematic';

export interface PlayerInput {
  forward: number;
  right: number;
  jump: boolean;
  sprint: boolean;
  lookX: number;
  lookY: number;
}

const UP = new THREE.Vector3(0, 1, 0);

export class Player {
  body: CANNON.Body;
  mesh = new THREE.Group();
  camera: THREE.PerspectiveCamera;
  mode: PlayerMode = 'third';
  yaw = Math.PI;
  pitch = -0.08;
  grounded = false;
  frozen = false;
  eyeHeight = 1.22; // above body centre
  radius = 0.4;
  spawn = new THREE.Vector3(0, 1.1, 2.9);

  onFootstep?: (hard: boolean) => void;

  private world: CANNON.World;
  private mats: Materials;
  private cameraDist = 3.95;
  private currentDist = 3.95;
  private coyote = 0;
  private walkClock = 0;
  private landSquash = 0;
  private wasGrounded = true;
  private moveDir = new THREE.Vector3();
  private smoothYaw = Math.PI;
  private footPhase = 0;
  private stepTmp = new CANNON.RaycastResult();
  private groundResult = new CANNON.RaycastResult();
  private cameraResult = new CANNON.RaycastResult();
  private bob = 0;
  private viewModel: THREE.Group;
  private headGroup!: THREE.Group;
  private torsoGroup!: THREE.Group;
  private legL!: THREE.Group;
  private legR!: THREE.Group;
  private armL!: THREE.Group;
  private armR!: THREE.Group;
  private shadowBlob!: THREE.Mesh;
  private raycaster = new THREE.Raycaster();

  constructor(
    scene: THREE.Scene,
    world: CANNON.World,
    mats: Materials,
    camera: THREE.PerspectiveCamera,
    playerMaterial: CANNON.Material,
  ) {
    this.world = world;
    this.mats = mats;
    this.camera = camera;
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();

    this.body = new CANNON.Body({
      mass: 62,
      material: playerMaterial,
      shape: new CANNON.Sphere(this.radius),
      fixedRotation: true,
      linearDamping: 0,
      angularDamping: 1,
    });
    this.body.collisionFilterGroup = 2;
    this.body.collisionFilterMask = 1;
    this.body.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
    this.body.allowSleep = false;
    this.body.updateMassProperties();
    world.addBody(this.body);

    this.buildModel();
    scene.add(this.mesh);
    this.viewModel = this.buildViewModel();
    camera.add(this.viewModel);
    scene.add(camera);

    this.mesh.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  /* ------------------------------------------------------------------ */

  private buildModel() {
    const m = this.mats;
    const root = this.mesh;

    // shadow blob (cheap, helps grounding even with shadow maps)
    const blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.012;
    blob.scale.set(1, 0.72, 1);
    root.add(blob);
    this.shadowBlob = blob;

    // torso
    const torso = new THREE.Group();
    const chest = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.6, 0.29, 4, 0.08), m.coat);
    chest.position.y = 0.34;
    chest.castShadow = true;
    torso.add(chest);
    const hips = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.24, 0.27, 4, 0.06), m.trouser);
    hips.position.y = -0.04;
    torso.add(hips);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.17), m.cream);
    collar.position.set(0, 0.64, 0.03);
    torso.add(collar);
    // long coat seam
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.5, 0.01), m.trouser);
    seam.position.set(0, 0.28, 0.151);
    seam.material = new THREE.MeshStandardMaterial({ color: 0x8f8778, roughness: 1 });
    torso.add(seam);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.01), m.trouser);
    pocket.position.set(0.11, 0.18, 0.15);
    torso.add(pocket);
    torso.position.y = 1.0;
    root.add(torso);
    this.torsoGroup = torso;

    // head
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.33, 0.27, 5, 0.11), m.skin);
    skull.position.y = 0.18;
    skull.castShadow = true;
    head.add(skull);
    // a faint mannequin seam instead of a face
    const headSeam = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.0035, 4, 28), m.trouser);
    headSeam.rotation.x = Math.PI / 2;
    headSeam.position.y = 0.22;
    head.add(headSeam);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.12, 10), m.skin);
    neck.position.y = 0.0;
    head.add(neck);
    head.position.y = 1.44;
    root.add(head);
    this.headGroup = head;

    // legs
    const makeLeg = (side: number) => {
      const g = new THREE.Group();
      const thigh = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.44, 0.18, 3, 0.055), m.trouser);
      thigh.position.y = -0.2;
      thigh.castShadow = true;
      g.add(thigh);
      const shin = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.38, 0.16, 3, 0.05), m.trouser);
      shin.position.y = -0.58;
      shin.castShadow = true;
      g.add(shin);
      const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.13, 0.32, 3, 0.05), m.shoe);
      shoe.position.set(0, -0.78, 0.05);
      shoe.castShadow = true;
      g.add(shoe);
      g.position.set(side * 0.14, 0.86, 0);
      root.add(g);
      return g;
    };
    this.legL = makeLeg(-1);
    this.legR = makeLeg(1);

    // arms
    const makeArm = (side: number) => {
      const g = new THREE.Group();
      const upper = new THREE.Mesh(new RoundedBoxGeometry(0.145, 0.38, 0.16, 3, 0.055), m.coat);
      upper.position.y = -0.18;
      upper.castShadow = true;
      g.add(upper);
      const fore = new THREE.Mesh(new RoundedBoxGeometry(0.125, 0.3, 0.14, 3, 0.045), m.coat);
      fore.position.y = -0.49;
      fore.castShadow = true;
      g.add(fore);
      const hand = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.16, 0.14, 3, 0.05), m.skin);
      hand.position.y = -0.7;
      g.add(hand);
      g.position.set(side * 0.285, 1.27, 0);
      g.rotation.z = side * 0.06;
      root.add(g);
      return g;
    };
    this.armL = makeArm(-1);
    this.armR = makeArm(1);

    // chest camera
    const cam = new THREE.Group();
    const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.1), m.black);
    const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 14), m.iron);
    camLens.rotation.x = Math.PI / 2;
    camLens.position.z = 0.07;
    const camStripe = new THREE.Mesh(new THREE.BoxGeometry(0.182, 0.035, 0.03), m.lampRed);
    camStripe.position.y = 0.055;
    cam.add(camBody, camLens, camStripe);
    cam.position.set(0.02, 1.19, 0.17);
    cam.rotation.x = -0.1;
    root.add(cam);
    // strap
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 5, 24, Math.PI), m.woodDark);
    strap.position.set(0, 1.36, 0.08);
    strap.rotation.z = Math.PI;
    root.add(strap);
  }

  private buildViewModel() {
    const m = this.mats;
    const g = new THREE.Group();
    // camera body
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.22, 0.18, 3, 0.03), m.black);
    body.castShadow = false;
    g.add(body);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.17, 0.02), m.iron);
    face.position.z = 0.095;
    g.add(face);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.08, 20), m.black);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0.0, 0.0, 0.15);
    g.add(lens);
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.069, 0.008, 8, 22), m.brass);
    lensRing.position.set(0, 0, 0.19);
    g.add(lensRing);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.302, 0.045, 0.03), m.lampRed);
    stripe.position.set(0, 0.1, 0.09);
    g.add(stripe);
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.03), m.cream);
    flash.position.set(0.08, 0.125, 0.09);
    g.add(flash);
    // hands
    const handMat = m.skin;
    const handL = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.16, 0.12, 3, 0.035), handMat);
    handL.position.set(-0.18, -0.13, 0.02);
    handL.rotation.z = 0.35;
    g.add(handL);
    const handR = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.16, 0.12, 3, 0.035), handMat);
    handR.position.set(0.2, -0.1, 0.02);
    handR.rotation.z = -0.4;
    g.add(handR);
    const sleeveL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.3, 8), m.coat);
    sleeveL.position.set(-0.25, -0.3, 0.02);
    sleeveL.rotation.z = 0.55;
    g.add(sleeveL);
    const sleeveR = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.3, 8), m.coat);
    sleeveR.position.set(0.3, -0.28, 0.02);
    sleeveR.rotation.z = -0.62;
    g.add(sleeveR);

    g.position.set(0.34, -0.36, -0.62);
    g.rotation.set(0.03, -0.16, 0.02);
    g.visible = false;
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    return g;
  }

  /* ------------------------------------------------------------------ */

  get viewModelVisible() {
    return this.viewModel.visible;
  }

  setViewModelVisible(v: boolean) {
    this.viewModel.visible = v;
  }

  setMode(mode: PlayerMode) {
    this.mode = mode;
    const first = mode === 'first';
    this.mesh.visible = !first && mode !== 'cinematic';
    this.viewModel.visible = first;
    if (mode === 'third') {
      this.camera.fov = 57;
      this.camera.updateProjectionMatrix();
      if (!this.camera.parent) {
        // camera is parented to scene elsewhere
      }
    } else if (first) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
  }

  freeze(v: boolean) {
    this.frozen = v;
    if (v) {
      this.body.velocity.x = 0;
      this.body.velocity.z = 0;
    }
  }

  get feet() {
    return new THREE.Vector3(
      this.body.position.x,
      this.body.position.y - this.radius,
      this.body.position.z,
    );
  }

  get eye() {
    return new THREE.Vector3(
      this.body.position.x,
      this.body.position.y + this.eyeHeight,
      this.body.position.z,
    );
  }

  get forward(): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  get forwardFlat() {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  teleport(x: number, y: number, z: number, yaw?: number) {
    this.body.position.set(x, y, z);
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    if (yaw !== undefined) {
      this.yaw = yaw;
      this.smoothYaw = yaw;
    }
    this.currentDist = this.cameraDist;
    this.updateCamera(0, true);
  }

  addLook(dx: number, dy: number) {
    const sens = 0.0024;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.72, 1.05);
  }

  private rayGround() {
    const from = new CANNON.Vec3(this.body.position.x, this.body.position.y - 0.08, this.body.position.z);
    const to = new CANNON.Vec3(this.body.position.x, this.body.position.y - this.radius - 0.22, this.body.position.z);
    this.groundResult.reset();
    this.world.raycastClosest(from, to, { collisionFilterMask: 1, skipBackfaces: true }, this.groundResult);
    if (this.groundResult.hasHit) {
      return { hit: true, y: this.groundResult.hitPointWorld.y, normalY: this.groundResult.hitNormalWorld.y };
    }
    return { hit: false, y: 0, normalY: 0 };
  }

  private stepAssist(dir: THREE.Vector3) {
    if (!this.grounded || dir.lengthSq() < 0.01) return;
    const feetY = this.body.position.y - this.radius;
    const ahead = 0.58;
    const px = this.body.position.x + dir.x * ahead;
    const pz = this.body.position.z + dir.z * ahead;
    const from = new CANNON.Vec3(px, feetY + 0.55, pz);
    const to = new CANNON.Vec3(px, feetY - 0.12, pz);
    this.stepTmp.reset();
    this.world.raycastClosest(from, to, { collisionFilterMask: 1, skipBackfaces: true }, this.stepTmp);
    if (!this.stepTmp.hasHit) return;
    if (this.stepTmp.hitNormalWorld.y < 0.65) return;
    const surfaceY = this.stepTmp.hitPointWorld.y;
    const rise = surfaceY - feetY;
    if (rise > 0.08 && rise <= 0.34) {
      // check headroom before committing
      const headFrom = new CANNON.Vec3(px, surfaceY + 0.3, pz);
      const headTo = new CANNON.Vec3(px, surfaceY + 1.5, pz);
      const headRes = new CANNON.RaycastResult();
      this.world.raycastClosest(headFrom, headTo, { collisionFilterMask: 1, skipBackfaces: true }, headRes);
      if (!headRes.hasHit) {
        this.body.position.y = surfaceY + this.radius + 0.025;
        this.body.velocity.y = Math.max(0, this.body.velocity.y);
      }
    }
  }

  update(dt: number, input: PlayerInput) {
    if (this.mode === 'sight' || this.mode === 'cinematic') {
      // Game drives the camera in these modes
      this.updateModel(dt, 0, new THREE.Vector3());
      if (this.mode === 'cinematic') this.mesh.visible = false;
      return;
    }

    const canMove = !this.frozen;
    this.addLook(input.lookX, input.lookY);

    const f = canMove ? input.forward : 0;
    const r = canMove ? input.right : 0;
    const flat = this.forwardFlat;
    const right = new THREE.Vector3(-flat.z, 0, flat.x);
    const wish = new THREE.Vector3().addScaledVector(flat, f).addScaledVector(right, r);
    if (wish.lengthSq() > 1) wish.normalize();
    const moving = wish.lengthSq() > 0.01;
    const speed = this.mode === 'first' ? 2.6 : input.sprint ? 5.2 : 3.55;

    const g = this.rayGround();
    this.grounded = g.hit && g.normalY > 0.45;
    if (this.grounded) this.coyote = 0.12;
    else this.coyote = Math.max(0, this.coyote - dt);

    const accel = this.grounded ? 13 : 3.4;
    const targetX = wish.x * speed;
    const targetZ = wish.z * speed;
    const blend = 1 - Math.exp(-accel * dt);
    this.body.velocity.x += (targetX - this.body.velocity.x) * blend;
    this.body.velocity.z += (targetZ - this.body.velocity.z) * blend;

    if (this.grounded && !moving) {
      const damp = Math.exp(-14 * dt);
      this.body.velocity.x *= damp;
      this.body.velocity.z *= damp;
    }

    if (this.grounded && moving) {
      this.stepAssist(wish);
    }

    // jump
    if (canMove && input.jump && this.coyote > 0) {
      this.body.velocity.y = 6.35;
      this.grounded = false;
      this.coyote = 0;
      this.landSquash = 0;
    }
    // stick to the ground a bit when descending slopes/steps
    if (this.grounded && this.body.velocity.y < 0) {
      this.body.velocity.y *= 0.72;
    }

    // landing
    if (this.grounded && !this.wasGrounded) {
      this.landSquash = 1;
      if (this.body.velocity.y < -5) this.onFootstep?.(true);
    }
    this.wasGrounded = this.grounded;
    this.landSquash = Math.max(0, this.landSquash - dt * 4.5);

    // out-of-bounds safety
    if (this.body.position.y < -3 || Math.abs(this.body.position.x) > 40 || Math.abs(this.body.position.z) > 30) {
      this.body.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
      this.body.velocity.set(0, 0, 0);
    }

    this.updateModel(dt, this.mode === 'first' ? 0.15 : speed, wish);
    this.updateCamera(dt);

    // footstep audio triggers
    if (this.grounded && moving) {
      this.footPhase += dt * (input.sprint ? 10.5 : 7.6);
      if (this.footPhase > Math.PI) {
        this.footPhase -= Math.PI;
        this.onFootstep?.(false);
      }
    }
  }

  private updateModel(dt: number, speed: number, wish: THREE.Vector3) {
    const feet = this.feet;
    this.mesh.position.copy(feet);
    this.mesh.scale.set(1, 1 - this.landSquash * 0.06, 1);

    // facing
    let targetYaw = this.smoothYaw;
    if (this.mode === 'first') {
      targetYaw = this.yaw;
    } else if (wish.lengthSq() > 0.02) {
      targetYaw = Math.atan2(-wish.x, -wish.z);
    } else if (!this.frozen) {
      targetYaw = this.yaw;
    }
    let diff = targetYaw - this.smoothYaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.smoothYaw += diff * Math.min(1, dt * 10);
    this.mesh.rotation.y = this.smoothYaw + Math.PI;

    // locomotion
    const speedFactor = this.mode === 'first' ? 0 : Math.min(1, speed / 3.55);
    const run = Math.min(1, Math.hypot(this.body.velocity.x, this.body.velocity.z) / 3.6);
    this.walkClock += dt * (4.2 + run * 7.0);
    const sw = Math.sin(this.walkClock);
    const sw2 = Math.sin(this.walkClock * 2);
    if (this.grounded) {
      this.legL.rotation.x = sw * 0.62 * run;
      this.legR.rotation.x = -sw * 0.62 * run;
      this.armL.rotation.x = -sw * 0.42 * run;
      this.armR.rotation.x = sw * 0.42 * run;
      this.armL.rotation.z = 0.06 + Math.sin(this.walkClock * 0.5) * 0.02;
      this.armR.rotation.z = -0.06;
    } else {
      this.legL.rotation.x += (-0.35 - this.legL.rotation.x) * Math.min(1, dt * 6);
      this.legR.rotation.x += (0.25 - this.legR.rotation.x) * Math.min(1, dt * 6);
      this.armL.rotation.x += (-0.5 - this.armL.rotation.x) * Math.min(1, dt * 5);
      this.armR.rotation.x += (-0.5 - this.armR.rotation.x) * Math.min(1, dt * 5);
    }
    this.bob += (Math.sin(this.walkClock * 2) * 0.012 * run - this.bob) * Math.min(1, dt * 10);
    const breathe = Math.sin(this.walkClock * 0.35) * 0.004;
    this.torsoGroup.position.y = 1.0 + this.bob + breathe;
    this.headGroup.position.y = 1.44 + this.bob + breathe * 0.7;
    this.torsoGroup.rotation.z = Math.sin(this.walkClock) * 0.018 * run;
    this.torsoGroup.rotation.x = this.landSquash * 0.08 + (this.mode === 'first' ? 0 : 0);
    if (this.mode === 'first') {
      this.headGroup.rotation.x = 0;
    } else {
      this.headGroup.rotation.x = this.pitch * 0.35;
      this.headGroup.rotation.y = -this.smoothYaw * 0; // keep neutral
    }

    // viewmodel motion
    if (this.viewModel.visible || this.mode === 'first') {
      const vm = this.viewModel;
      vm.position.set(
        0.34 + Math.sin(this.walkClock) * 0.006 * run,
        -0.36 + Math.sin(this.walkClock * 2) * 0.005 * run - this.landSquash * 0.03,
        -0.62,
      );
      vm.rotation.z = 0.02 + Math.sin(this.walkClock * 0.5) * 0.008;
    }

    // shadow blob & fake contact shadow
    const g = this.rayGround();
    const groundY = g.hit ? g.y : feet.y;
    const h = Math.max(0, feet.y - groundY);
    this.shadowBlob.position.y = 0.012 + (groundY - feet.y);
    (this.shadowBlob.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.28 - h * 0.2);
    this.shadowBlob.visible = this.grounded && h < 1.2;
  }

  private updateCamera(dt: number, snap = false) {
    if (this.mode === 'third') {
      const pivot = new THREE.Vector3(
        this.body.position.x,
        this.body.position.y + 1.1,
        this.body.position.z,
      );
      const dir = this.forward;
      const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
      const shoulder = 0.52;
      const shoulderLift = 0.22;
      const desiredPos = pivot
        .clone()
        .addScaledVector(dir, -this.cameraDist)
        .addScaledVector(right, shoulder)
        .addScaledVector(UP, shoulderLift);

      // collision — the spring arm slides in when architecture gets in the way
      const from = new CANNON.Vec3(pivot.x, pivot.y, pivot.z);
      const to = new CANNON.Vec3(desiredPos.x, desiredPos.y, desiredPos.z);
      this.cameraResult.reset();
      this.world.raycastClosest(from, to, { collisionFilterMask: 1, skipBackfaces: true }, this.cameraResult);
      let dist = this.cameraDist;
      if (this.cameraResult.hasHit) {
        dist = Math.max(0.7, (this.cameraResult.distance ?? this.cameraDist) - 0.28);
      }
      const targetDist = dist;
      this.currentDist += (targetDist - this.currentDist) * (snap ? 1 : Math.min(1, dt * (targetDist < this.currentDist ? 22 : 6)));
      const pos = pivot
        .clone()
        .addScaledVector(dir, -this.currentDist)
        .addScaledVector(right, shoulder)
        .addScaledVector(UP, shoulderLift);
      pos.y = Math.max(pos.y, 0.42);
      const look = pivot
        .clone()
        .addScaledVector(dir, 5.2)
        .addScaledVector(right, shoulder)
        .addScaledVector(UP, 0.06);
      this.camera.position.copy(pos);
      this.camera.lookAt(look);
      // subtle drift for a handheld documentary feel
      if (!snap) {
        this.camera.position.x += Math.sin(this.walkClock * 0.33) * 0.006;
        this.camera.position.y += Math.sin(this.walkClock * 0.51) * 0.005;
      }
      // don't let the player's back swallow the camera
      const close = this.currentDist < 1.75;
      this.mesh.visible = !close && this.mode === 'third';
      this.camera.fov += (57 - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    } else if (this.mode === 'first') {
      const eye = this.eye;
      this.camera.position.copy(eye);
      const dir = this.forward;
      this.camera.lookAt(eye.clone().add(dir));
      this.camera.fov += (52 - this.camera.fov) * Math.min(1, dt * 9);
      this.camera.updateProjectionMatrix();
    }
  }

  setSightCamera(pos: THREE.Vector3, target: THREE.Vector3, fov = 34) {
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** Ray from screen centre into the scene. */
  aimRay(): THREE.Ray {
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    return new THREE.Ray(origin, dir);
  }

  getAimDistance(maxDist: number, objects: THREE.Object3D[]): { obj: THREE.Object3D; point: THREE.Vector3; normal: THREE.Vector3; distance: number } | null {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = maxDist;
    const hits = this.raycaster.intersectObjects(objects, true);
    if (!hits.length) return null;
    const h = hits[0];
    const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : UP.clone();
    return { obj: h.object, point: h.point.clone(), normal, distance: h.distance };
  }
}
