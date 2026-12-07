import * as THREE from 'three';
import type { Level } from './level';
import type { Player } from './player';

export type PhotoKind = 'corridor' | 'plain';

export interface PhotoItem {
  id: number;
  kind: PhotoKind;
  label: string;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  url: string;
  index: number;
}

interface Placement {
  special: boolean;
  onPortalWall: boolean;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  object: THREE.Object3D;
}

interface PrintedPhoto {
  item: PhotoItem;
  mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>;
  from: THREE.Vector3;
  to: THREE.Vector3;
  rotation: THREE.Quaternion;
  surfaceRotation: THREE.Quaternion;
  elapsed: number;
}

const PAPER = '#e9e0cf';
const INK = '#4c4437';

function seededNoiseCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export class PhotoSystem {
  items: PhotoItem[] = [];
  selected = 0;
  max = 9;
  sizeScale = 1;
  rotation = 0;
  placement: Placement | null = null;
  hasCamera = false;
  placedCount = 0;
  readonly placedMeshes: THREE.Object3D[] = [];

  onPortalOpened?: () => void;
  onPortalComplete?: () => void;
  onPlaced?: (item: PhotoItem) => void;

  private level: Level;
  private player: Player;
  private ghost: THREE.Group;
  private ghostPlane: THREE.Mesh;
  private ghostOutline: THREE.LineLoop;
  private ghostGlow: THREE.Mesh;
  private heldPhoto: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private printedPhotos = new Map<THREE.Object3D, PrintedPhoto>();
  private captureRenderer: THREE.WebGLRenderer;
  private photoCam: THREE.PerspectiveCamera;
  private noise: HTMLCanvasElement;
  private nextId = 1;
  private portalSequence: {
    t: number;
    opened: boolean;
    group: THREE.Group;
    plane: THREE.Mesh;
    glow: THREE.Mesh;
    from: THREE.Vector3;
    to: THREE.Vector3;
    fromRotation: THREE.Quaternion;
    toRotation: THREE.Quaternion;
  } | null = null;
  private raycaster = new THREE.Raycaster();

  constructor(level: Level, player: Player) {
    this.level = level;
    this.player = player;
    this.noise = seededNoiseCanvas(256);

    // a second tiny renderer gives us a clean, correctly tone-mapped frame
    this.captureRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.captureRenderer.setSize(720, 720, false);
    this.captureRenderer.setPixelRatio(1);
    this.captureRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.captureRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.captureRenderer.toneMappingExposure = 1.06;
    this.captureRenderer.shadowMap.enabled = true;
    this.captureRenderer.shadowMap.type = THREE.PCFShadowMap;
    this.photoCam = new THREE.PerspectiveCamera(52, 1, 0.05, 100);

    // placement ghost
    this.ghost = new THREE.Group();
    const geo = new THREE.PlaneGeometry(0.4, 0.49);
    this.ghostPlane = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.ghostPlane.renderOrder = 12;
    this.ghost.add(this.ghostPlane);
    const pts: THREE.Vector3[] = [
      new THREE.Vector3(-0.2, -0.245, 0.004),
      new THREE.Vector3(0.2, -0.245, 0.004),
      new THREE.Vector3(0.2, 0.245, 0.004),
      new THREE.Vector3(-0.2, 0.245, 0.004),
    ];
    const outGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this.ghostOutline = new THREE.LineLoop(
      outGeo,
      new THREE.LineBasicMaterial({ color: 0xf0c69a, transparent: true, opacity: 0.9 }),
    );
    this.ghost.add(this.ghostOutline);
    this.ghostGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.66),
      new THREE.MeshBasicMaterial({
        color: 0xffc98e,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.ghostGlow.position.z = -0.006;
    this.ghost.add(this.ghostGlow);
    this.ghost.visible = false;
    this.ghost.renderOrder = 11;
    level.group.add(this.ghost);

    this.heldPhoto = new THREE.Mesh(
      new THREE.PlaneGeometry(0.18, 0.22),
      new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.heldPhoto.renderOrder = 30;
    this.heldPhoto.visible = false;
    player.camera.add(this.heldPhoto);
  }

  get selectedItem(): PhotoItem | null {
    return this.items[this.selected] ?? null;
  }

  get full() {
    return this.items.length >= this.max;
  }

  get thumbs() {
    return this.items.map((it, i) => ({ url: it.url, kind: it.kind, number: i + 1 }));
  }

  select(index: number) {
    if (index < 0 || index >= this.items.length) return;
    this.selected = index;
    this.refreshGhostTexture();
  }

  addItem(item: PhotoItem) {
    this.items.push(item);
    this.selected = this.items.length - 1;
    this.refreshGhostTexture();
  }

  removeSelected() {
    if (!this.items.length) return;
    this.items.splice(this.selected, 1);
    this.selected = Math.max(0, Math.min(this.selected, this.items.length - 1));
    this.refreshGhostTexture();
  }

  adjustSize(delta: number) {
    this.sizeScale = THREE.MathUtils.clamp(this.sizeScale + delta * 0.1, 0.62, 1.85);
    return this.sizeScale;
  }

  rotate(dir: number) {
    this.rotation = (this.rotation + dir * Math.PI / 12) % (Math.PI * 2);
  }

  clearPreview() {
    this.placement = null;
    this.ghost.visible = false;
    this.heldPhoto.visible = false;
  }

  private refreshGhostTexture() {
    const item = this.selectedItem;
    if (!item) {
      this.clearPreview();
      return;
    }
    (this.ghostPlane.material as THREE.MeshBasicMaterial).map = item.texture;
    (this.ghostPlane.material as THREE.MeshBasicMaterial).needsUpdate = true;
    this.heldPhoto.material.map = item.texture;
    this.heldPhoto.material.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /*  capture                                                           */
  /* ------------------------------------------------------------------ */

  capture(label: string, kind: PhotoKind): PhotoItem | null {
    if (this.full) return null;
    const camera = this.player.camera;
    camera.updateMatrixWorld();
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    camera.getWorldPosition(worldPos);
    camera.getWorldQuaternion(worldQuat);

    // match the square viewfinder crop shown by the DOM overlay
    const cropEl = document.querySelector<HTMLElement>('.vf-crop');
    let frac = 0.76;
    if (cropEl) {
      const r = cropEl.getBoundingClientRect();
      if (r.height > 10 && window.innerHeight > 10) frac = r.height / window.innerHeight;
    }
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const captureFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(vfov / 2) * frac));
    this.photoCam.fov = THREE.MathUtils.clamp(captureFov, 22, 60);
    this.photoCam.aspect = 1;
    this.photoCam.near = camera.near;
    this.photoCam.far = camera.far;
    this.photoCam.updateProjectionMatrix();
    this.photoCam.position.copy(worldPos);
    this.photoCam.quaternion.copy(worldQuat);
    this.photoCam.updateMatrixWorld();

    const vmVisible = this.player.viewModelVisible;
    this.player.setViewModelVisible(false);
    const meshVisible = this.player.mesh.visible;
    this.player.mesh.visible = false;
    this.clearPreview();

    let canvas: HTMLCanvasElement;
    try {
      this.captureRenderer.render(this.level.scene, this.photoCam);
      canvas = this.composePolaroid(this.captureRenderer.domElement, label);
    } finally {
      this.player.setViewModelVisible(vmVisible);
      this.player.mesh.visible = meshVisible;
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;

    const item: PhotoItem = {
      id: this.nextId++,
      kind,
      label,
      canvas,
      texture,
      url: canvas.toDataURL('image/jpeg', 0.82),
      index: this.items.length,
    };
    return item;
  }

  private composePolaroid(src: CanvasImageSource, label: string) {
    const W = 720;
    const H = 880;
    const IMG = 640;
    const X = 40;
    const Y = 40;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;

    // paper stock
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    const paperShade = ctx.createLinearGradient(0, 0, W, H);
    paperShade.addColorStop(0, 'rgba(255,255,255,0.16)');
    paperShade.addColorStop(0.45, 'rgba(210,198,175,0.03)');
    paperShade.addColorStop(1, 'rgba(120,106,84,0.14)');
    ctx.fillStyle = paperShade;
    ctx.fillRect(0, 0, W, H);

    // the exposure itself, with a gentle film grade
    ctx.save();
    const imgX = X;
    const imgY = Y;
    ctx.beginPath();
    ctx.rect(imgX, imgY, IMG, IMG);
    ctx.clip();
    ctx.filter = 'saturate(0.86) contrast(1.055) brightness(1.02) sepia(0.055)';
    ctx.drawImage(src, imgX, imgY, IMG, IMG);
    ctx.filter = 'none';

    // vignette inside the frame
    const vig = ctx.createRadialGradient(W / 2, Y + IMG / 2, IMG * 0.18, W / 2, Y + IMG / 2, IMG * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.72, 'rgba(20,16,10,0.05)');
    vig.addColorStop(1, 'rgba(12,9,6,0.4)');
    ctx.fillStyle = vig;
    ctx.fillRect(imgX, imgY, IMG, IMG);

    // warm highlight wash
    ctx.globalCompositeOperation = 'soft-light';
    const warm = ctx.createLinearGradient(0, Y, 0, Y + IMG);
    warm.addColorStop(0, 'rgba(255,214,160,0.24)');
    warm.addColorStop(0.5, 'rgba(255,230,190,0.03)');
    warm.addColorStop(1, 'rgba(90,120,110,0.1)');
    ctx.fillStyle = warm;
    ctx.fillRect(imgX, imgY, IMG, IMG);
    ctx.globalCompositeOperation = 'source-over';

    // grain
    ctx.globalAlpha = 0.11;
    ctx.globalCompositeOperation = 'overlay';
    ctx.drawImage(this.noise, imgX, imgY, IMG, IMG);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // image edge: a tiny dark inset and light bevel
    ctx.strokeStyle = 'rgba(24,20,15,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(imgX + 0.5, imgY + 0.5, IMG - 1, IMG - 1);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.strokeRect(imgX - 1, imgY - 1, IMG + 2, IMG + 2);

    // fibre texture on the paper
    ctx.globalAlpha = 0.06;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(this.noise, 0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // film-pack stripe
    ctx.fillStyle = 'rgba(196,87,59,0.75)';
    ctx.fillRect(0, 0, 6, H);

    // handwriting / metadata in the bottom border
    ctx.fillStyle = INK;
    ctx.font = 'italic 30px "Times New Roman", "Didot", serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, W / 2, 748);
    ctx.font = '10px "SFMono-Regular", "Courier New", monospace';
    ctx.fillStyle = 'rgba(76,68,55,0.62)';
    ctx.textAlign = 'left';
    ctx.fillText('LIMINAL 600', 40, 842);
    ctx.textAlign = 'right';
    ctx.fillText('11 · 09 · 1974   03:14', W - 40, 842);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(76,68,55,0.38)';
    ctx.font = '9px "SFMono-Regular", "Courier New", monospace';
    ctx.fillText('DO NOT SHAKE — DO NOT REMEMBER', W / 2, 862);
    // serial
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(76,68,55,0.34)';
    ctx.fillText(`NO. 043-${String(this.nextId).padStart(4, '0')}`, W - 40, 724);
    // slight corner wear
    ctx.fillStyle = 'rgba(120,104,80,0.12)';
    ctx.beginPath();
    ctx.arc(14, H - 12, 26, 0, 7);
    ctx.fill();

    return c;
  }

  /* ------------------------------------------------------------------ */
  /*  placement                                                         */
  /* ------------------------------------------------------------------ */

  private orientToSurface(obj: THREE.Object3D, normal: THREE.Vector3, cameraForward: THREE.Vector3) {
    const n = normal.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0);
    let upRef: THREE.Vector3;
    if (Math.abs(n.dot(up)) > 0.94) {
      upRef = new THREE.Vector3(cameraForward.x, 0, cameraForward.z);
      if (upRef.lengthSq() < 0.001) upRef.set(0, 0, -1);
      upRef.normalize();
    } else {
      upRef = up.clone().addScaledVector(n, -n.dot(up)).normalize();
    }
    const right = new THREE.Vector3().crossVectors(upRef, n).normalize();
    // keep a right-handed basis: right × up = normal
    const m = new THREE.Matrix4().makeBasis(right, upRef, n);
    obj.quaternion.setFromRotationMatrix(m);
  }

  update(dt: number, allowPlacement: boolean) {
    for (const photo of this.printedPhotos.values()) {
      if (photo.elapsed >= 0.48) continue;
      photo.elapsed = Math.min(0.48, photo.elapsed + dt);
      const progress = photo.elapsed / 0.48;
      const eased = 1 - Math.pow(1 - progress, 3);
      photo.mesh.position.lerpVectors(photo.from, photo.to, eased);
      photo.mesh.quaternion.slerpQuaternions(photo.rotation, photo.surfaceRotation, eased);
      photo.mesh.scale.setScalar(THREE.MathUtils.lerp(0.5, 1, eased));
      if (progress === 1) this.placedMeshes.push(photo.mesh);
    }
    // portal cinematic
    if (this.portalSequence) {
      const seq = this.portalSequence;
      seq.t += dt;
      const travel = 1 - Math.pow(1 - Math.min(1, seq.t / 0.55), 3);
      seq.group.position.lerpVectors(seq.from, seq.to, travel);
      seq.group.quaternion.slerpQuaternions(seq.fromRotation, seq.toRotation, travel);
      const grow = Math.min(1, Math.max(0, (seq.t - 0.35) / 0.9));
      const s = 0.08 + travel * 0.24 + (1 - Math.pow(1 - grow, 3)) * 0.68;
      seq.group.scale.set(s, s, 1);
      if (!seq.opened && seq.t >= 0.9) {
        seq.opened = true;
        this.level.openPortal();
        this.onPortalOpened?.();
      }
      if (seq.opened) {
        const fade = Math.min(1, Math.max(0, (seq.t - 1.0) / 1.25));
        (seq.plane.material as THREE.MeshBasicMaterial).opacity = 1 - fade;
        (seq.glow.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - fade) + 0.1;
        seq.glow.scale.setScalar(1 + fade * 1.8);
      }
      if (seq.t > 3.0) {
        this.level.group.remove(seq.group);
        this.portalSequence = null;
        this.onPortalComplete?.();
      }
      return;
    }

    const item = this.selectedItem;
    if (!allowPlacement || !this.hasCamera || !item) {
      this.clearPreview();
      return;
    }

    const cam = this.player.camera;
    const portrait = cam.aspect < 0.9;
    this.placement = null;
    this.heldPhoto.visible = true;
    this.heldPhoto.position.set(cam.aspect * (portrait ? 0.21 : 0.28), portrait ? -0.19 : -0.27, -0.78);
    this.heldPhoto.scale.setScalar(portrait ? 0.6 : 1);
    this.heldPhoto.rotation.set(-0.05, -0.13, this.rotation - 0.1);
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    cam.getWorldPosition(origin);
    cam.getWorldDirection(dir);
    this.raycaster.set(origin, dir);
    this.raycaster.far = 6.0;
    const hits = this.raycaster.intersectObjects(this.level.placeableMeshes, false);
    if (!hits.length) {
      this.ghost.visible = false;
      return;
    }
    const hit = hits[0];
    if (hit.object.userData.prop) {
      this.ghost.visible = false;
      return;
    }
    if (hit.distance < 0.35) {
      this.ghost.visible = false;
      return;
    }
    const normal = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
      : new THREE.Vector3(0, 1, 0);
    if (normal.dot(dir) > -0.05) {
      this.ghost.visible = false;
      return;
    }

    const isPortalStrip = hit.object.userData.portalStrip !== undefined;
    const onPortalWall =
      isPortalStrip ||
      (hit.point.x > 6.2 &&
        hit.point.x < 6.6 &&
        hit.point.z > -0.8 &&
        hit.point.z < 1.8 &&
        hit.point.y > 0.1 &&
        hit.point.y < 3.0);
    const special = onPortalWall && item.kind === 'corridor' && !this.level.portalOpen;

    if (special) {
      const point = new THREE.Vector3(6.415, 1.45, 0.5);
      const n = new THREE.Vector3(-1, 0, 0);
      this.ghost.position.copy(point);
      this.orientToSurface(this.ghost, n, dir);
      const s = 2.15 / 0.4;
      this.ghost.scale.set(s, (2.63 / 0.49), 1);
      (this.ghostOutline.material as THREE.LineBasicMaterial).color.set(0xffc98e);
      (this.ghostGlow.material as THREE.MeshBasicMaterial).opacity = 0.34;
      this.placement = { special: true, onPortalWall, point, normal: n, object: hit.object };
    } else {
      const point = hit.point.clone().addScaledVector(normal, 0.012);
      this.ghost.position.copy(point);
      this.orientToSurface(this.ghost, normal, dir);
      this.ghost.rotateZ(this.rotation);
      this.ghost.scale.set(this.sizeScale, this.sizeScale, 1);
      (this.ghostOutline.material as THREE.LineBasicMaterial).color.set(0xf0c69a);
      (this.ghostGlow.material as THREE.MeshBasicMaterial).opacity = 0.14;
      this.placement = { special: false, onPortalWall, point, normal, object: hit.object };
    }
    this.ghost.visible = true;
    // gentle float on the surface
    const pulse = 0.9 + Math.sin(performance.now() * 0.004) * 0.1;
    (this.ghostOutline.material as THREE.LineBasicMaterial).opacity = pulse;
    this.ghostGlow.rotation.z += dt * 0.1;
  }

  place(): 'portal' | 'placed' | 'none' {
    const item = this.selectedItem;
    if (!item || !this.placement) return 'none';
    if (this.placement.special) {
      this.startPortal(item);
      return 'portal';
    }
    this.placePlain(item, this.placement.point, this.placement.normal, this.sizeScale);
    this.removeSelected();
    this.clearPreview();
    this.placedCount++;
    this.onPlaced?.(item);
    return 'placed';
  }

  isPlacedPhoto(mesh: THREE.Object3D) {
    return this.printedPhotos.has(mesh);
  }

  pickUp(mesh: THREE.Object3D) {
    const photo = this.printedPhotos.get(mesh);
    if (!photo || this.full) return false;
    this.printedPhotos.delete(mesh);
    const index = this.placedMeshes.indexOf(mesh);
    if (index !== -1) this.placedMeshes.splice(index, 1);
    photo.mesh.removeFromParent();
    photo.mesh.geometry.dispose();
    for (const material of new Set(photo.mesh.material)) material.dispose();
    this.addItem(photo.item);
    return true;
  }

  private placePlain(item: PhotoItem, point: THREE.Vector3, normal: THREE.Vector3, scale: number) {
    const paper = new THREE.MeshStandardMaterial({ color: 0xe9e0cf, roughness: 0.92 });
    const front = new THREE.MeshStandardMaterial({ map: item.texture, roughness: 0.72 });
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.4 * scale, 0.49 * scale, 0.006),
      [paper, paper, paper, paper, front, paper],
    );
    const direction = this.player.camera.getWorldDirection(new THREE.Vector3());
    this.orientToSurface(mesh, normal, direction);
    mesh.rotateZ(this.rotation);
    const surfaceRotation = mesh.quaternion.clone();
    const from = this.heldPhoto.getWorldPosition(new THREE.Vector3());
    const rotation = this.heldPhoto.getWorldQuaternion(new THREE.Quaternion());
    mesh.position.copy(from);
    mesh.quaternion.copy(rotation);
    mesh.scale.setScalar(0.5);
    this.level.group.add(mesh);
    this.printedPhotos.set(mesh, { item, mesh, from, to: point, rotation, surfaceRotation, elapsed: 0 });
  }

  private startPortal(item: PhotoItem) {
    const from = this.heldPhoto.getWorldPosition(new THREE.Vector3());
    const to = new THREE.Vector3(6.415, 1.45, 0.5);
    const fromRotation = this.heldPhoto.getWorldQuaternion(new THREE.Quaternion());
    const toRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
    this.removeSelected();
    this.clearPreview();
    this.placedCount++;
    const group = new THREE.Group();
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 2.63),
      new THREE.MeshBasicMaterial({
        map: item.texture,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    group.add(plane);
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 3.0),
      new THREE.MeshBasicMaterial({
        color: 0xffd8a0,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    glow.position.z = -0.02;
    group.add(glow);
    group.position.copy(from);
    group.quaternion.copy(fromRotation);
    group.scale.set(0.08, 0.08, 1);
    this.level.group.add(group);
    this.portalSequence = { t: 0, opened: false, group, plane, glow, from, to, fromRotation, toRotation };
  }

  /** Called from the game when the player aims at the mirror. */
  detectMirrorSubject() {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.player.camera);
    this.raycaster.far = 12;
    const hits = this.raycaster.intersectObject(this.level.mirrorGlass, false);
    return hits.length > 0;
  }

  get portalInProgress() {
    return this.portalSequence !== null;
  }
}
