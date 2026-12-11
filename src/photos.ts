import * as THREE from 'three';
import type { ChapterWorld, PhotoSubject, PortalSurface } from './chapter';
import type { Player } from './player';

/**
 * 照片种类。章节可以自由扩展（'corridor' / 'plain' 只是第一章的两个），
 * 但 'plain' 保留为「没有拍到任何主体」的默认种类。
 */
export type PhotoKind = 'corridor' | 'plain' | (string & {});

export interface PhotoItem {
  id: number;
  kind: PhotoKind;
  label: string;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  url: string;
  index: number;
  /** 拍下这张照片时的机位（自由模式里，门就通向这里）。 */
  pose: { position: THREE.Vector3; direction: THREE.Vector3; fov: number };
}

/** 自由模式里的「照片门」：贴在墙上，门后是照片里的那个地方。 */
export interface PhotoDoor {
  id: number;
  item: PhotoItem;
  group: THREE.Group;
  quad: THREE.Mesh;
  staticMat: THREE.MeshBasicMaterial;
  liveMat: THREE.MeshBasicMaterial | null;
  target: THREE.WebGLRenderTarget | null;
  camera: THREE.PerspectiveCamera;
  center: THREE.Vector3;
  normal: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  width: number;
  height: number;
  elapsed: number;
}

const DOOR_WIDTH = 1.1;
const DOOR_HEIGHT = 2.0;
const MAX_DOORS = 8;

/** 照片系统的配置（由章节脚本提供）。 */
export interface PhotoSystemConfig {
  /** 本章的可拍摄主体。 */
  subjects: PhotoSubject[];
  /** 本章的传送面。 */
  surfaces: PortalSurface[];
  /** 相册容量。 */
  max: number;
  /** 照片种类在相册里显示的短标签。 */
  kindTags: Record<string, string>;
  /** 相纸序列号前缀。 */
  serialPrefix: string;
  /** 没拍到主体时的照片标签。 */
  fallbackLabel: (position: THREE.Vector3) => string;
}

export interface Placement {
  /** 是否会触发传送面。 */
  special: boolean;
  /** 命中的传送面 id。 */
  surfaceId?: string;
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

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);

/**
 * 贴在墙上的照片：像光圈一样从中心向外打开，
 * 照片里的画面「显影」成它背后的真实空间（而不是整张一起淡出）。
 */
const IRIS_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const IRIS_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform float reveal;
  uniform float rim;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(map, vUv);
    float d = distance(vUv, vec2(0.5)) * 1.4142;
    float r = reveal * 1.35;
    // 1 = 还是照片，0 = 已经露出真实空间
    float mask = smoothstep(r - 0.22, r, d);
    float edge = exp(-pow((d - r) / 0.07, 2.0)) * rim;
    vec3 col = tex.rgb * mask + vec3(1.0, 0.82, 0.55) * edge;
    float alpha = clamp(mask + edge * 0.9, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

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
  max: number;
  sizeScale = 1;
  rotation = 0;
  placement: Placement | null = null;
  hasCamera = false;
  placedCount = 0;
  readonly placedMeshes: THREE.Object3D[] = [];

  onPortalOpened?: (surface: PortalSurface) => void;
  onPortalComplete?: (surface: PortalSurface) => void;
  onPlaced?: (item: PhotoItem) => void;

  /** 自由模式：任何照片贴到任何墙面都会变成门。 */
  freeMode = false;
  readonly doors: PhotoDoor[] = [];
  private nextDoorId = 1;
  private doorScratch = new THREE.Vector3();

  private world: ChapterWorld;
  private player: Player;
  private config: PhotoSystemConfig;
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
    material: THREE.ShaderMaterial;
    glow: THREE.Mesh;
    from: THREE.Vector3;
    to: THREE.Vector3;
    fromRotation: THREE.Quaternion;
    toRotation: THREE.Quaternion;
    surface: PortalSurface;
  } | null = null;
  private raycaster = new THREE.Raycaster();
  private disposed = false;

  constructor(world: ChapterWorld, player: Player, config: PhotoSystemConfig) {
    this.world = world;
    this.player = player;
    this.config = config;
    this.max = config.max;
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
    world.group.add(this.ghost);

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
    return this.items.map((it, i) => ({
      url: it.url,
      kind: it.kind,
      number: i + 1,
      tag: this.config.kindTags[it.kind] ?? '普通',
    }));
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
      this.captureRenderer.render(this.world.scene, this.photoCam);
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
      pose: {
        position: worldPos.clone(),
        direction: new THREE.Vector3(0, 0, -1).applyQuaternion(worldQuat).normalize(),
        fov: this.photoCam.fov,
      },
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
    ctx.fillText(`NO. ${this.config.serialPrefix}-${String(this.nextId).padStart(4, '0')}`, W - 40, 724);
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

  /** 找到被射线命中的传送面（网格标记或区域判定）。 */
  private findSurface(object: THREE.Object3D, point: THREE.Vector3): PortalSurface | null {
    const tagged = object.userData.portalSurface as string | undefined;
    if (tagged) {
      const found = this.config.surfaces.find((s) => s.id === tagged);
      if (found) return found;
    }
    for (const surface of this.config.surfaces) {
      if (surface.mesh && surface.mesh === object) return surface;
      const region = surface.region;
      if (!region) continue;
      if (
        point.x > region.min[0] && point.x < region.max[0] &&
        point.y > region.min[1] && point.y < region.max[1] &&
        point.z > region.min[2] && point.z < region.max[2]
      ) {
        return surface;
      }
    }
    return null;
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
      const t = seq.t;
      // 从手里飞到墙上：带一点弧线，贴墙时已经减速
      const travel = 1 - Math.pow(1 - Math.min(1, t / 0.62), 3);
      seq.group.position.lerpVectors(seq.from, seq.to, travel);
      seq.group.position.y += Math.sin(Math.PI * travel) * 0.07;
      seq.group.quaternion.slerpQuaternions(seq.fromRotation, seq.toRotation, travel);
      // 贴稳之后鼓到洞口大小
      const grow = smooth(clamp01((t - 0.35) / 0.95));
      const s = 0.08 + travel * 0.24 + grow * 0.68;
      seq.group.scale.set(s, s, 1);
      if (!seq.opened && t >= 0.9) {
        seq.opened = true;
        seq.surface.open();
        this.onPortalOpened?.(seq.surface);
      }
      if (seq.opened) {
        // 光圈式揭示：照片从中心向外打开，背后的空间「显影」出来
        seq.material.uniforms.reveal.value = smooth(clamp01((t - 1.05) / 1.4));
        seq.material.uniforms.rim.value = Math.sin(Math.PI * clamp01((t - 0.95) / 1.9));
        const fade = clamp01((t - 1.0) / 1.5);
        (seq.glow.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - fade);
        seq.glow.scale.setScalar(1 + fade * 1.8);
      }
      if (t > 3.2) {
        this.world.group.remove(seq.group);
        seq.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) mat.dispose();
        });
        this.portalSequence = null;
        this.onPortalComplete?.(seq.surface);
      }
      return;
    }

    // 照片门：从相纸大小鼓到门洞大小
    for (const door of this.doors) {
      if (door.elapsed >= 1.2) continue;
      door.elapsed += dt;
      const e = 1 - Math.pow(1 - clamp01(door.elapsed / 0.8), 3);
      door.quad.scale.set(
        THREE.MathUtils.lerp(0.4 / door.width, 1, e),
        THREE.MathUtils.lerp(0.49 / door.height, 1, e),
        1,
      );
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
    const hits = this.raycaster.intersectObjects(this.world.placeableMeshes, false);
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

    const surface = this.findSurface(hit.object, hit.point);
    const surfaceId = surface?.id;
    const special = !!surface && surface.accepts.includes(item.kind) && !surface.isOpen();

    if (special && surface) {
      const landing = surface.landing;
      const point = new THREE.Vector3(...landing.point);
      const n = new THREE.Vector3(...landing.normal);
      this.ghost.position.copy(point);
      this.orientToSurface(this.ghost, n, dir);
      const s = landing.width / 0.4;
      this.ghost.scale.set(s, landing.height / 0.49, 1);
      (this.ghostOutline.material as THREE.LineBasicMaterial).color.set(0xffc98e);
      (this.ghostGlow.material as THREE.MeshBasicMaterial).opacity = 0.34;
      this.placement = { special: true, surfaceId, point, normal: n, object: hit.object };
    } else {
      const point = hit.point.clone().addScaledVector(normal, 0.012);
      this.ghost.position.copy(point);
      this.orientToSurface(this.ghost, normal, dir);
      this.ghost.rotateZ(this.rotation);
      this.ghost.scale.set(this.sizeScale, this.sizeScale, 1);
      (this.ghostOutline.material as THREE.LineBasicMaterial).color.set(0xf0c69a);
      (this.ghostGlow.material as THREE.MeshBasicMaterial).opacity = 0.14;
      this.placement = { special: false, surfaceId, point, normal, object: hit.object };
    }
    this.ghost.visible = true;
    // gentle float on the surface
    const pulse = 0.9 + Math.sin(performance.now() * 0.004) * 0.1;
    (this.ghostOutline.material as THREE.LineBasicMaterial).opacity = pulse;
    this.ghostGlow.rotation.z += dt * 0.1;
  }

  place(): 'portal' | 'placed' | 'door' | 'none' {
    const item = this.selectedItem;
    if (!item || !this.placement) return 'none';
    if (this.placement.special) {
      const surface = this.config.surfaces.find((s) => s.id === this.placement?.surfaceId);
      if (!surface) return 'none';
      this.startPortal(item, surface);
      return 'portal';
    }
    if (this.freeMode) {
      // 只在接近竖直的墙面上开门；地板和天花板仍然按普通贴放处理
      const door = Math.abs(this.placement.normal.y) < 0.5
        ? this.startDoor(item, this.placement.point, this.placement.normal)
        : null;
      if (!door) return 'none';
      this.removeSelected();
      this.clearPreview();
      this.placedCount++;
      this.onPlaced?.(item);
      return 'door';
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
    this.world.group.add(mesh);
    this.printedPhotos.set(mesh, { item, mesh, from, to: point, rotation, surfaceRotation, elapsed: 0 });
  }

  private startPortal(item: PhotoItem, surface: PortalSurface) {
    const from = this.heldPhoto.getWorldPosition(new THREE.Vector3());
    const landing = surface.landing;
    const to = new THREE.Vector3(...landing.point);
    const fromRotation = this.heldPhoto.getWorldQuaternion(new THREE.Quaternion());
    const n = new THREE.Vector3(...landing.normal);
    const yaw = landing.rotation ?? Math.atan2(n.x, n.z);
    const toRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.removeSelected();
    this.clearPreview();
    this.placedCount++;
    const group = new THREE.Group();
    const material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: item.texture },
        reveal: { value: 0 },
        rim: { value: 0 },
      },
      vertexShader: IRIS_VERTEX,
      fragmentShader: IRIS_FRAGMENT,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(landing.width, landing.height), material);
    group.add(plane);
    const glowSize = landing.glowSize ?? [landing.width + 0.25, landing.height + 0.37];
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(glowSize[0], glowSize[1]),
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
    this.world.group.add(group);
    this.portalSequence = { t: 0, opened: false, group, plane, material, glow, from, to, fromRotation, toRotation, surface };
  }

  /**
   * 自由模式：把照片贴成一扇门。门从脚下的地面立起来，门后是拍下这张照片时站的地方。
   * 墙面太斜（地板 / 天花板）或门太多时返回 null。
   */
  private startDoor(item: PhotoItem, point: THREE.Vector3, normal: THREE.Vector3): PhotoDoor | null {
    if (this.doors.length >= MAX_DOORS) return null;
    const n = normal.clone().normalize();
    const floorY = Math.max(this.player.feet.y, point.y - 2.4);
    const center = new THREE.Vector3(
      point.x + n.x * 0.03,
      floorY + 0.02 + DOOR_HEIGHT / 2,
      point.z + n.z * 0.03,
    );

    const group = new THREE.Group();
    const staticMat = new THREE.MeshBasicMaterial({ map: item.texture, toneMapped: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_WIDTH, DOOR_HEIGHT), staticMat);
    quad.scale.set(0.4 / DOOR_WIDTH, 0.49 / DOOR_HEIGHT, 1);
    group.add(quad);

    const brass = this.world.mats.brass;
    const t = 0.05;
    const top = new THREE.Mesh(new THREE.BoxGeometry(DOOR_WIDTH + t * 2, t, 0.06), brass);
    top.position.set(0, DOOR_HEIGHT / 2 + t / 2, 0.01);
    const left = new THREE.Mesh(new THREE.BoxGeometry(t, DOOR_HEIGHT, 0.06), brass);
    left.position.set(-DOOR_WIDTH / 2 - t / 2, 0, 0.01);
    const right = new THREE.Mesh(new THREE.BoxGeometry(t, DOOR_HEIGHT, 0.06), brass);
    right.position.set(DOOR_WIDTH / 2 + t / 2, 0, 0.01);
    group.add(top, left, right);

    const direction = this.player.camera.getWorldDirection(new THREE.Vector3());
    this.orientToSurface(group, n, direction);
    group.position.copy(center);
    this.world.group.add(group);

    const camera = new THREE.PerspectiveCamera(item.pose.fov, DOOR_WIDTH / DOOR_HEIGHT, 0.05, 60);
    camera.position.copy(item.pose.position);
    camera.lookAt(item.pose.position.clone().add(item.pose.direction));
    camera.updateMatrixWorld();

    const door: PhotoDoor = {
      id: this.nextDoorId++,
      item,
      group,
      quad,
      staticMat,
      liveMat: null,
      target: null,
      camera,
      center,
      normal: n,
      right: new THREE.Vector3(1, 0, 0).applyQuaternion(group.quaternion),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(group.quaternion),
      width: DOOR_WIDTH,
      height: DOOR_HEIGHT,
      elapsed: 0,
    };
    this.doors.push(door);
    return door;
  }

  /** 玩家是否正贴在一扇照片门上（贴上去就算走进门里）。 */
  doorTrigger(p: THREE.Vector3): PhotoDoor | null {
    for (const d of this.doors) {
      if (d.elapsed < 1.0) continue;
      const rel = this.doorScratch.subVectors(p, d.center);
      const along = rel.dot(d.normal);
      if (along < -0.3 || along > 0.62) continue;
      if (Math.abs(rel.dot(d.right)) > d.width / 2 + 0.1) continue;
      const v = rel.dot(d.up);
      if (v < -d.height / 2 - 0.3 || v > d.height / 2 + 0.2) continue;
      return d;
    }
    return null;
  }

  /**
   * 自由模式：把门后的地方实时渲染到门上（每帧最多两扇，其余显示静态照片）。
   * 渲染时先藏起所有门，避免把门自己的贴图再画进门里。
   */
  renderDoorViews(renderer: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.Vector3) {
    if (!this.doors.length) return;
    const live = new Set(
      this.doors
        .map((d) => ({ d, dist: d.center.distanceTo(from) }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 2)
        .map((r) => r.d),
    );
    const autoUpdate = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const hidden: THREE.Object3D[] = [];
    for (const d of this.doors) {
      if (d.group.visible) {
        d.group.visible = false;
        hidden.push(d.group);
      }
    }
    for (const d of this.doors) {
      if (!live.has(d) || d.elapsed < 1.0) {
        if (d.quad.material !== d.staticMat) d.quad.material = d.staticMat;
        continue;
      }
      if (!d.target || !d.liveMat) {
        d.target = new THREE.WebGLRenderTarget(320, 576);
        d.liveMat = new THREE.MeshBasicMaterial({ map: d.target.texture });
      }
      renderer.setRenderTarget(d.target);
      renderer.render(scene, d.camera);
      renderer.setRenderTarget(null);
      const liveMat = d.liveMat;
      if (d.quad.material !== liveMat) d.quad.material = liveMat;
    }
    for (const o of hidden) o.visible = true;
    renderer.shadowMap.autoUpdate = autoUpdate;
  }

  /** 取景器里是否对准了某个可拍摄主体（返回最近的一个）。 */
  detectSubject(): PhotoSubject | null {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.player.camera);
    this.raycaster.far = 12;
    let best: PhotoSubject | null = null;
    let bestDistance = Infinity;
    for (const subject of this.config.subjects) {
      const hits = this.raycaster.intersectObject(subject.mesh, false);
      if (hits.length && hits[0].distance < bestDistance) {
        bestDistance = hits[0].distance;
        best = subject;
      }
    }
    return best;
  }

  get portalInProgress() {
    return this.portalSequence !== null;
  }

  /** 释放渲染器与纹理（切换章节时调用）。 */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const photo of this.printedPhotos.values()) {
      photo.mesh.removeFromParent();
      photo.mesh.geometry.dispose();
      for (const material of new Set(photo.mesh.material)) material.dispose();
    }
    this.printedPhotos.clear();
    this.placedMeshes.length = 0;
    for (const item of this.items) {
      item.texture.dispose();
    }
    this.items.length = 0;
    this.ghost.removeFromParent();
    this.ghostOutline.geometry.dispose();
    (this.ghostOutline.material as THREE.Material).dispose();
    this.ghostPlane.geometry.dispose();
    (this.ghostPlane.material as THREE.Material).dispose();
    this.ghostGlow.geometry.dispose();
    (this.ghostGlow.material as THREE.Material).dispose();
    this.heldPhoto.removeFromParent();
    this.heldPhoto.geometry.dispose();
    (this.heldPhoto.material as THREE.Material).dispose();
    for (const door of this.doors) {
      door.group.removeFromParent();
      door.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
      });
      door.staticMat.dispose();
      door.liveMat?.dispose();
      door.target?.dispose();
    }
    this.doors.length = 0;
    if (this.portalSequence) {
      this.portalSequence.group.removeFromParent();
      this.portalSequence = null;
    }
    this.captureRenderer.dispose();
  }
}
