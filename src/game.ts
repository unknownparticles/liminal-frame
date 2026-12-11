import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Player } from './player';
import { PhotoSystem, type PhotoDoor, type PhotoItem } from './photos';
import { UI } from './ui';
import { Input } from './input';
import { AudioEngine } from './audio';
import { Narration } from './narration';
import { CHAPTERS, ALL_CHAPTERS } from './chapters';
import type {
  ChapterContext,
  ChapterDefinition,
  ChapterScript,
  ChapterWorld,
  Interactable,
  PhotoSubject,
  PortalSurface,
  Prop,
} from './chapter';

const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.58 },
    uGrain: { value: 0.045 },
    uAberration: { value: 0.85 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uAberration;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * 0.0011 * uAberration * (0.4 + r2 * 1.8);

      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;

      // Grade the linear scene before tone mapping and output conversion.
      col = pow(max(col, 0.0), vec3(0.965));
      col *= vec3(1.008, 1.0, 0.992);

      float vig = smoothstep(0.88, 0.2, length(d) * 1.22);
      col *= mix(1.0, vig, uVignette);

      float grain = hash(uv * vec2(1480.0, 920.0) + fract(uTime) * 37.0) - 0.5;
      col += grain * uGrain;

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

type GameState = 'menu' | 'playing' | 'paused' | 'ending' | 'complete';

interface AimTarget {
  kind: 'prop' | 'interactable' | 'photo' | 'blocked' | 'none';
  prop?: Prop;
  photo?: THREE.Object3D;
  interactable?: import('./chapter').Interactable;
  distance: number;
}

const PROGRESS_KEY = 'liminal-frame-progress';
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class Game {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private ui = new UI();
  private input: Input;
  private audio = new AudioEngine();
  private narration = new Narration(
    () => this.audio.ctx,
    (text, language) => this.ui.setNarrationCaption(text, language),
  );

  private state: GameState = 'menu';
  private started = false;
  private lastFrame = performance.now();
  private pixelBudget = this.ui.isTouch ? 600_000 : 800_000;
  private frameSamples = 0;
  private slowFrames = 0;
  private redraw = true;
  private elapsed = 0;
  private menuTime = 0;
  private time = 0;

  /* ---------------- chapter state ---------------- */

  private chapterIndex = 0;
  private chapterDef: ChapterDefinition = CHAPTERS[0];
  private script: ChapterScript = CHAPTERS[0].create().script;
  private world!: ChapterWorld;
  private player!: Player;
  private photos!: PhotoSystem;
  private chapterContext!: ChapterContext;
  private completed = new Set<number>();

  /* ---------------- gameplay state ---------------- */

  private stage = 0;
  private guideEnabled = true;
  private guidePoint = new THREE.Vector3();
  private subjectInFrame = false;
  private exposuresTotal = 0;

  private cameraMode = false;
  private capturePending = 0;
  private developing = 0;
  private pendingDevelopItem: PhotoItem | null = null;
  private lastDeveloped: PhotoItem | null = null;
  private developSounded = false;
  private lastShutter = 0;

  private grabbed: Prop | null = null;
  private aimTarget: AimTarget = { kind: 'none', distance: 0 };
  private aimTimer = 0;
  private interactMeshes: THREE.Object3D[] = [];
  private rayTargets: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();

  private sightActive = false;
  private sightAlign = 0;
  private sightT = 0;
  private sightLocked = false;
  private sightExit = 0;
  private sightTick = 0;
  private sightOffset = new THREE.Vector2();
  private sightRight = new THREE.Vector3();
  private sightNearMark = new THREE.Vector3();
  private sightFarMark = new THREE.Vector3();
  private sightLine = new THREE.Vector3();
  private sightOnLine = new THREE.Vector3();

  private interactCenters = new Map<Interactable, THREE.Vector3>();
  /** 刚退出相机 / 观测镜的一小段时间内，不要因为鼠标解锁而暂停。 */
  private suppressPauseUntil = 0;
  private endingCinematic = false;

  /** 自由模式：任何照片贴到任何墙上都会变成门。 */
  private freeMode = false;
  private doorCooldown = 0;
  private doorProbe = new THREE.Vector3();

  private shake = 0;
  private fovBoost = 0;
  private loopTeleporting = false;
  private portalCinematic = false;

  private endingT = 0;
  private endingStarted = false;
  private endingStart = new THREE.Vector3();
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private endingPhotos: { mesh: THREE.Mesh; base: THREE.Vector3; phase: number }[] = [];
  private endingScreenShown = false;
  private debugView = false;

  private menuCamPos = new THREE.Vector3(1.35, 1.78, 3.35);
  private menuCamLook = new THREE.Vector3(-2.5, 1.45, -5.0);
  private vpVec = new THREE.Vector3();

  private resizeFn = () => this.onResize();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 90);
    this.camera.position.copy(this.menuCamPos);

    this.input = new Input(canvas);

    // post pipeline
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.32,
      0.62,
      0.9,
    );
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(FilmShader);
    this.composer.addPass(this.grade);
    this.resizeRenderer();

    this.wireUI();
    this.ui.setNarrationLanguage(this.narration.language);
    this.wireInput();
    this.readProgress();

    this.loadChapter(0);
    this.ui.setMode('menu');
    this.camera.lookAt(this.menuCamLook);
    this.player.camera.updateProjectionMatrix();
    this.renderChapterList();

    window.addEventListener('resize', this.resizeFn);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    this.lastFrame = performance.now();
    this.animate();
    this.exposeDebug();
  }

  /* ------------------------------------------------------------------ */
  /*  chapter management                                                 */
  /* ------------------------------------------------------------------ */

  private loadChapter(index: number) {
    const clamped = Math.max(0, Math.min(CHAPTERS.length - 1, index));
    this.loadChapterDef(CHAPTERS[clamped]);
  }

  private loadChapterDef(def: ChapterDefinition) {
    this.teardownChapter();

    const { world, script } = def.create();
    this.chapterIndex = def.index;
    this.chapterDef = def;
    this.world = world;
    this.script = script;

    this.player = new Player(world.scene, world.world, world.mats, this.camera, world.matPlayer);
    this.player.setMode('cinematic');
    this.player.mesh.visible = false;

    const max = script.photo?.max ?? 9;
    this.photos = new PhotoSystem(world, this.player, {
      subjects: script.photoSubjects ?? [],
      surfaces: script.portalSurfaces ?? [],
      max,
      kindTags: script.photo?.kindTags ?? { plain: '普通' },
      serialPrefix: script.photo?.serialPrefix ?? '000',
      fallbackLabel: script.photo?.label ?? (() => 'LIMINAL FRAME'),
    });
    this.photos.freeMode = this.freeMode;
    // 照片系统 → 引擎的回调（贴到传送面后通道展开 / 演出收尾）
    this.photos.onPortalOpened = (surface) => this.onPortalOpened(surface);
    this.photos.onPortalComplete = (surface) => this.onPortalComplete(surface);

    this.renderPass.scene = world.scene;

    // reset per-chapter runtime state
    this.stage = 0;
    this.elapsed = 0;
    this.exposuresTotal = 0;
    this.sightActive = false;
    this.sightAlign = 0;
    this.sightLocked = false;
    this.grabbed = null;
    this.cameraMode = false;
    this.portalCinematic = false;
    this.loopTeleporting = false;
    this.endingStarted = false;
    this.endingScreenShown = false;
    this.endingT = 0;
    this.endingPhotos.length = 0;
    this.capturePending = 0;
    this.developing = 0;
    this.pendingDevelopItem = null;
    this.lastDeveloped = null;
    this.subjectInFrame = false;
    this.aimTarget = { kind: 'none', distance: 0 };
    this.rayTargets = [];
    this.interactMeshes = [];

    this.chapterContext = this.makeContext();
    this.narration.setNamespace(def.id, script.narration);
    this.audio.setMusic(script.musicId ?? def.musicId ?? null);

    this.ui.setChapter(`CHAPTER ${ROMAN[def.index] ?? def.index + 1}`, def.title, def.subtitle);
    this.ui.renderInventory([], 0, { hasCamera: false, max });
    this.ui.hideChapterComplete();
    this.buildRayTargets();
    this.wireInteractions();
    this.setStage(0);
    this.renderChapterList();

    const menu = script.menuCamera;
    if (menu) {
      this.menuCamPos.set(...menu.position);
      this.menuCamLook.set(...menu.look);
    }
  }

  private teardownChapter() {
    if (this.photos) this.photos.dispose();
    if (this.player) this.player.dispose();
    if (this.world) this.world.dispose();
  }

  private makeContext(): ChapterContext {
    const self = this;
    return {
      get player() {
        return self.player;
      },
      get world() {
        return self.world;
      },
      get stage() {
        return self.stage;
      },
      get isTouch() {
        return self.ui.isTouch;
      },
      get position() {
        return self.player.body.position;
      },
      get grabbed() {
        return self.grabbed;
      },
      audio: this.audio,
      photos: this.photos,
      setStage: (stage: number) => self.setStage(stage),
      toast: (text: string, duration?: number) => self.ui.toast(text, duration),
      fade: (active: boolean, instant?: boolean) => self.ui.fade(active, instant),
      teleport: (x: number, y: number, z: number, yaw?: number) => self.player.teleport(x, y, z, yaw),
      takeCamera: () => self.takeCamera(),
      enterSight: () => self.enterSight(),
      loopTeleport: (opts) => self.loopTeleport(opts),
      canUseSight: () => self.canUseSight(),
    };
  }

  private surfaceById(id?: string): PortalSurface | undefined {
    if (!id) return undefined;
    return (this.script.portalSurfaces ?? []).find((s) => s.id === id);
  }

  /* ------------------------------------------------------------------ */
  /*  setup                                                             */
  /* ------------------------------------------------------------------ */

  private wireUI() {
    this.ui.handlers = {
      onStart: () => this.startGame(),
      onFreeMode: () => this.startGame(true),
      onResume: () => this.resume(),
      onRestart: () => window.location.reload(),
      onSelectPhoto: (i) => {
        this.photos.select(i);
        this.ui.setSelected(this.photos.selected);
        this.audio.ui();
      },
      onMobileAction: (a) => this.mobileAction(a),
      onToggleGuide: () => this.toggleGuide(),
      onNarrationLanguage: (language) => this.narration.setLanguage(language),
      onStick: (x, y) => this.input.setMobile(x, y),
      onSelectChapter: (index) => this.selectChapter(index),
      onNextChapter: () => this.advanceChapter(),
    };
  }

  private wireInput() {
    this.input.onFirstInteraction = () => {
      this.audio.init();
    };
    this.input.onPointerLockChange = (locked) => {
      if (locked || this.state !== 'playing') return;
      if (this.sightActive) {
        this.exitSight();
        this.ui.toast('已离开观测镜。点一下画面继续。', 2600);
      } else if (this.cameraMode) {
        this.exitViewfinder();
        this.ui.toast('已放下相机。点一下画面继续。', 2600);
      } else if (performance.now() >= this.suppressPauseUntil &&
        !this.loopTeleporting && !this.portalCinematic && this.developing <= 0) {
        this.pause();
      }
    };
  }

  private wireInteractions() {
    for (const binding of this.script.interactions ?? []) {
      const interactable = this.world.getInteractable(binding.id);
      if (!interactable) continue;
      interactable.onInteract = () => binding.handle(this.chapterContext);
    }
  }

  private buildRayTargets() {
    const set = new Set<THREE.Object3D>();
    this.interactMeshes = [];
    this.interactCenters = new Map();
    for (const m of this.world.placeableMeshes) set.add(m);
    for (const it of this.world.interactables) {
      const box = new THREE.Box3();
      for (const root of it.meshes) {
        root.updateWorldMatrix(true, true);
        box.expandByObject(root);
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            this.interactMeshes.push(o);
            set.add(o);
          }
        });
      }
      if (!box.isEmpty()) this.interactCenters.set(it, box.getCenter(new THREE.Vector3()));
    }
    this.rayTargets = Array.from(set);
  }

  /**
   * 「够近就算」：准星没对准也没关系，只要人走到交互物附近、大致朝着它，
   * 就当作对准了——相机这类小物件靠精确瞄准很难点中。
   */
  private proximityInteractable(): { interactable: Interactable; distance: number } | null {
    const eye = this.player.eye;
    const facing = this.player.forward;
    let best: { interactable: Interactable; distance: number; score: number } | null = null;
    const to = new THREE.Vector3();
    for (const [it, center] of this.interactCenters) {
      if (!it.enabled) continue;
      to.subVectors(center, eye);
      const distance = to.length();
      if (distance > 2.7) continue;
      const dot = to.normalize().dot(facing);
      if (dot < 0.25) continue;
      const score = distance - dot * 1.3;
      if (!best || score < best.score) best = { interactable: it, distance, score };
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /*  progress                                                          */
  /* ------------------------------------------------------------------ */

  private readProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { completed?: number[] };
      for (const c of parsed.completed ?? []) this.completed.add(c);
    } catch {
      // storage disabled — the game still works, progress just isn't kept.
    }
  }

  private writeProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify({ completed: [...this.completed] }));
    } catch {
      // storage disabled — ignore.
    }
  }

  private isUnlocked(index: number) {
    if (index <= 0) return true;
    if (this.completed.has(index)) return true;
    return this.completed.has(index - 1);
  }

  private renderChapterList() {
    this.ui.renderChapterList(
      CHAPTERS.map((c) => ({
        index: c.index,
        num: `CHAPTER ${ROMAN[c.index] ?? c.index + 1}`,
        title: c.title,
        titleZh: c.titleZh,
        unlocked: this.isUnlocked(c.index),
        completed: this.completed.has(c.index),
        current: c.index === this.chapterIndex,
      })),
    );
  }

  private selectChapter(index: number) {
    if (!this.isUnlocked(index)) {
      this.audio.error();
      return;
    }
    if (index === this.chapterIndex && this.state === 'menu') return;
    this.loadChapter(index);
    this.ui.setMode('menu');
    this.camera.lookAt(this.menuCamLook);
    this.audio.ui();
  }

  /* ------------------------------------------------------------------ */
  /*  state                                                             */
  /* ------------------------------------------------------------------ */

  private startGame(free = false) {
    if (this.started) return;
    this.started = true;
    this.freeMode = free;
    this.photos.freeMode = free;
    this.ui.setModeBadge(free);
    this.audio.init();
    this.audio.startAmbient();
    this.beginPlay();
    if (free) {
      this.ui.toast('自由模式：任何照片贴到任何墙上，都会变成一扇通往照片里那个地方的门。', 6500);
    }
  }

  private setFreeMode(v: boolean) {
    this.freeMode = v;
    this.photos.freeMode = v;
    this.ui.setModeBadge(v);
    this.ui.toast(v
      ? '自由模式已开启：照片贴到墙上就是门。'
      : '自由模式已关闭：回到章节解谜。', 3600);
  }

  /** 自由模式：走进一扇照片门，回到拍下这张照片时站的地方。 */
  private enterDoor(door: PhotoDoor) {
    this.doorCooldown = 1.8;
    this.player.freeze(true);
    this.ui.fade(true);
    this.audio.loop();
    const pose = door.item.pose;
    window.setTimeout(() => {
      this.player.teleport(pose.position.x, pose.position.y - this.player.eyeHeight, pose.position.z);
      const dir = pose.direction;
      this.player.yaw = Math.atan2(-dir.x, -dir.z);
      this.player.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      this.ui.toast('你走进了照片里。', 2800);
    }, 420);
    window.setTimeout(() => {
      this.ui.fade(false);
      this.player.freeze(false);
    }, 950);
  }

  private beginPlay() {
    this.state = 'playing';
    this.ui.hideStart();
    this.ui.hideChapterComplete();
    this.ui.setMode('explore');
    const spawn = this.script.spawn;
    const card = this.script.titleCard;
    this.ui.showTitleCard(
      card?.story ? 3200 : 1050,
      card?.title ?? 'LIMINAL FRAME',
      card?.subtitle ?? this.chapterDef.title,
      card?.story,
    );
    this.player.teleport(spawn.position[0], spawn.position[1], spawn.position[2], spawn.yaw);
    this.player.pitch = spawn.pitch ?? -0.02;
    this.player.setMode('third');
    this.player.mesh.visible = true;
    this.player.freeze(false);
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.ui.fade(true, true);
    window.setTimeout(() => this.ui.fade(false), 80);
    if (!this.ui.isTouch) this.input.requestPointerLock();
    this.setStage(0);
    this.audio.setMuted(false);
  }

  private pause() {
    if (this.state !== 'playing') return;
    if (this.sightActive) this.exitSight();
    if (this.cameraMode) this.exitViewfinder();
    if (this.grabbed) this.releaseGrab();
    this.photos.clearPreview();
    this.state = 'paused';
    this.narration.stop();
    this.player.freeze(true);
    this.ui.setPrompt(null);
    this.ui.showPause({
      exposures: this.exposuresTotal,
      time: this.ui.formatTime(this.elapsed),
      objective: this.objectiveFor(this.stage).title,
    });
    this.input.exitPointerLock();
    this.audio.setMuted(true);
  }

  private resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hidePause();
    this.ui.setMode('explore');
    this.player.freeze(false);
    if (!this.ui.isTouch) this.input.requestPointerLock();
    this.audio.setMuted(false);
    this.audio.ui();
  }

  private setStage(stage: number) {
    if (stage < this.stage) return;
    if (stage !== this.stage) this.narration.onStage(stage);
    this.stage = stage;
    const { title, sub } = this.objectiveFor(stage);
    this.ui.setObjective(title, sub);
    this.script.onStage?.(stage, this.chapterContext);
  }

  private objectiveFor(stage: number): { title: string; sub: string } {
    const objectives = this.script.objectives ?? [];
    const source = objectives[stage] ?? objectives[objectives.length - 1];
    if (!source) return { title: '', sub: '' };
    if (typeof source === 'function') {
      return source({ stage, isTouch: this.ui.isTouch });
    }
    return { title: source.title, sub: source.sub ?? '' };
  }

  private toggleGuide() {
    if (this.state !== 'playing') return;
    this.guideEnabled = !this.guideEnabled;
    this.ui.setGuideEnabled(this.guideEnabled);
  }

  private updateGuideMarker() {
    const show = this.guideEnabled && this.state === 'playing' && !this.sightActive &&
      !this.portalCinematic && this.capturePending <= 0 && this.developing <= 0 &&
      (!this.cameraMode || (this.stage === 1 && !this.subjectInFrame));
    if (!show || !this.script.guide) {
      this.ui.hideGuideMarker();
      return;
    }

    const guide = this.script.guide(this.chapterContext);
    if (!guide) {
      this.ui.hideGuideMarker();
      return;
    }
    this.guidePoint.copy(guide.point);
    const label = guide.label;
    this.camera.updateMatrixWorld();
    const view = this.guidePoint.applyMatrix4(this.camera.matrixWorldInverse);
    const behind = view.z >= 0;
    const side = view.x < 0 ? -1 : 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    view.applyMatrix4(this.camera.projectionMatrix);
    const x = behind ? (side < 0 ? 0 : width) : (view.x + 1) * width * 0.5;
    const y = behind ? height * 0.5 : (1 - view.y) * height * 0.5 - 16;
    const margin = Math.min(72, width * 0.2);
    const top = height * 0.31;
    const bottom = height * 0.70;
    const arrow = x < margin ? '←' : x > width - margin ? '→' : y < top ? '↑' : y > bottom ? '↓' : '◆';
    this.ui.setGuideMarker(label, THREE.MathUtils.clamp(x, margin, width - margin),
      THREE.MathUtils.clamp(y, top, bottom), arrow);
  }

  /* ------------------------------------------------------------------ */
  /*  frame loop                                                        */
  /* ------------------------------------------------------------------ */

  private animate = () => {
    requestAnimationFrame(this.animate);
    const now = performance.now();
    const frameTime = now - this.lastFrame;
    this.lastFrame = now;
    if (document.hidden || (this.state === 'paused' && !this.redraw)) {
      this.input.endFrame();
      return;
    }
    if (this.state === 'playing') this.adjustRenderBudget(frameTime);
    const raw = Math.min(frameTime / 1000, 0.05);
    this.time += raw;
    if (this.grade) this.grade.uniforms.uTime.value = this.time;

    if (this.state === 'menu') {
      this.menuTime += raw;
      this.world.update(raw, this.menuTime);
      this.updateMenuCamera(raw);
    } else if (this.state === 'playing') {
      this.updatePlaying(raw);
    } else if (this.state === 'ending') {
      this.world.update(raw, this.time);
      this.updateEnding(raw);
    } else if (this.state === 'complete') {
      this.world.update(raw, this.time);
    }

    if (this.freeMode && this.state === 'playing' && this.photos.doors.length) {
      this.photos.renderDoorViews(this.renderer, this.world.scene, this.camera.position);
    }
    this.composer.render();
    this.redraw = false;
    this.input.endFrame();
  };

  private updateMenuCamera(dt: number) {
    const t = this.menuTime;
    const a = Math.sin(t * 0.06) * 0.55;
    this.camera.position.set(
      this.menuCamPos.x + Math.sin(t * 0.045) * 0.35,
      this.menuCamPos.y + Math.sin(t * 0.07) * 0.035,
      this.menuCamPos.z + Math.cos(t * 0.05) * 0.14,
    );
    const look = this.menuCamLook.clone();
    look.x += Math.sin(t * 0.04) * 0.16;
    look.y += Math.sin(t * 0.055) * 0.05;
    this.camera.lookAt(look);
    const fov = 46 + Math.sin(t * 0.03) * 1.2;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    void a;
  }

  /* ------------------------------------------------------------------ */
  /*  playing                                                           */
  /* ------------------------------------------------------------------ */

  private updatePlaying(dt: number) {
    this.elapsed += dt;

    // timed capture / development state
    if (this.capturePending > 0) {
      this.capturePending -= dt;
      if (this.capturePending <= 0) {
        this.exitViewfinder();
        if (this.pendingDevelopItem) {
          this.beginDevelop(this.pendingDevelopItem);
          this.pendingDevelopItem = null;
        }
      }
    }
    if (this.developing > 0) {
      this.developing -= dt;
      if (!this.developSounded && this.developing < 2.4) {
        this.developSounded = true;
        this.audio.develop();
      }
      if (this.developing <= 0) {
        this.developing = 0;
        this.player.freeze(false);
        this.onDevelopFinished();
      }
    }

    if (this.sightActive) {
      this.updateSight(dt);
      this.updateNarration(dt);
      this.world.update(dt, this.elapsed);
      this.ui.updateTime(this.elapsed);
      return;
    }

    this.handleActions(dt);

    if (this.cameraMode) {
      // subject detection in the viewfinder（几乎每帧都查，取景器反馈不滞后）
      this.aimTimer -= dt;
      if (this.aimTimer <= 0) {
        this.aimTimer = 0.03;
        const subject = this.photos.detectSubject();
        this.subjectInFrame = !!subject;
        const copy = this.script.viewfinder;
        const idleSubject = this.resolveCopy(copy?.idleSubject, '普通取景');
        const idleHint = this.resolveCopy(copy?.idleHint, this.ui.isTouch ? '点「拍照」' : '按 E 拍照');
        this.ui.setViewfinderSubject(subject ? subject.subjectText : idleSubject, !!subject);
        if (subject) {
          const foundHint = this.resolveCopy(copy?.foundHint, subject.captureHint);
          this.ui.setViewfinderHint(foundHint);
          this.ui.setViewfinderCount(this.photos.items.length, this.photos.max);
        } else {
          this.ui.setViewfinderHint(idleHint);
        }
      }
    }

    const frozenForCinematic = this.developing > 0 || this.capturePending > 0 || this.portalCinematic;
    const moveScale = frozenForCinematic ? 0 : 1;
    const pi = {
      forward: this.input.forward * (this.cameraMode ? 0.7 : 1) * moveScale,
      right: this.input.right * (this.cameraMode ? 0.7 : 1) * moveScale,
      jump: (this.input.pressed.has('Space') || this.input.mobileJump) && moveScale > 0,
      sprint: this.input.sprint && !this.cameraMode,
      lookX: this.input.lookX,
      lookY: this.input.lookY,
    };

    if (!this.debugView) {
      this.player.update(dt, pi);
    }

    if (this.grabbed) this.updateGrab(dt);
    this.world.world.step(1 / 60, dt, 4);
    this.world.update(dt, this.elapsed);

    if (this.freeMode) {
      this.doorCooldown = Math.max(0, this.doorCooldown - dt);
      if (this.doorCooldown <= 0 && !this.portalCinematic && this.developing <= 0 && !this.loopTeleporting) {
        const bp = this.player.body.position;
        const door = this.photos.doorTrigger(this.doorProbe.set(bp.x, bp.y, bp.z));
        if (door) this.enterDoor(door);
      }
    }

    const allowPlacement =
      !this.cameraMode &&
      !this.grabbed &&
      this.photos.hasCamera &&
      this.photos.items.length > 0 &&
      !this.portalCinematic &&
      this.developing <= 0 &&
      this.capturePending <= 0 &&
      this.state === 'playing';
    this.photos.update(dt, allowPlacement && !this.debugView);

    // wheel resizes the ghost
    if (this.input.wheel !== 0 && !this.cameraMode && !this.grabbed) {
      const s = this.photos.adjustSize(this.input.wheel);
      if (this.photos.placement) {
        this.ui.toast(`PHOTOGRAPH SIZE  ×${s.toFixed(2)}`, 900);
      }
    }

    this.scanAim(dt);
    this.updatePrompts(allowPlacement);
    this.script.update?.(dt, this.chapterContext);

    // camera feel：震动用平滑噪声 + 二次衰减，FOV 用指数回落，避免一帧一抖的生硬感
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.8);
      const s = this.shake * this.shake * 0.045;
      const t = this.elapsed;
      this.camera.position.x += Math.sin(t * 61.3) * s;
      this.camera.position.y += Math.sin(t * 47.9 + 1.7) * s;
      this.camera.rotation.z += Math.sin(t * 53.1 + 0.6) * s * 0.5;
    }
    if (this.fovBoost > 0) {
      this.fovBoost *= Math.exp(-dt * 5.5);
      if (this.fovBoost < 0.02) this.fovBoost = 0;
      if (!this.cameraMode) {
        this.camera.fov = 55 + this.fovBoost;
        this.camera.updateProjectionMatrix();
      }
    }

    this.ui.updateTime(this.elapsed);
    this.ui.setExposures(this.exposuresTotal);
    if (this.cameraMode) this.ui.setViewfinderCount(this.photos.items.length, this.photos.max);
    this.updateGuideMarker();
    this.updateNarration(dt);
    this.checkEndingTrigger();
  }

  private resolveCopy(
    value: string | ((ctx: ChapterContext, subject: PhotoSubject | null) => string) | undefined,
    fallback: string,
    subject?: PhotoSubject | null,
  ): string {
    if (value === undefined) return fallback;
    if (typeof value === 'function') return value(this.chapterContext, subject ?? null);
    return value;
  }

  private updateNarration(dt: number) {
    if (this.state !== 'playing') return;
    const position = this.player.body.position;
    const pickup = this.world.cameraPickup?.base;
    const distance = pickup
      ? Math.hypot(position.x - pickup.x, position.z - pickup.z)
      : Infinity;
    this.narration.update(dt, {
      stage: this.stage,
      cameraDistance: distance,
      activeInput: Math.abs(this.input.forward) + Math.abs(this.input.right) > 0.12 ||
        Math.abs(this.input.lookX) + Math.abs(this.input.lookY) > 0.5 ||
        this.input.clicked || this.input.pressed.size > 0 || this.input.mobileJump,
      sight: this.sightActive,
      busy: this.capturePending > 0 || this.developing > 0 || this.portalCinematic ||
        this.loopTeleporting || (this.sightActive && this.sightAlign > 0.05 && !this.sightLocked),
    });
  }

  private handleActions(dt: number) {
    if (this.input.pressed.has('KeyH')) this.toggleGuide();
    if (this.input.pressed.has('KeyF')) this.setFreeMode(!this.freeMode);
    if (this.input.pressed.has('Escape')) {
      if (this.cameraMode) {
        this.exitViewfinder();
      } else if (performance.now() >= this.suppressPauseUntil) {
        this.pause();
      }
      return;
    }
    if (this.input.pressed.has('KeyE')) {
      if (this.capturePending > 0 || this.developing > 0 || this.portalCinematic) return;
      if (this.cameraMode) this.capturePhoto();
      else this.enterViewfinder();
      return;
    }
    if (this.input.pressed.has('KeyG')) {
      if (this.capturePending > 0 || this.developing > 0 || this.portalCinematic) return;
      this.placePhoto();
      return;
    }
    for (let i = 0; i < 9; i++) {
      if (this.input.pressed.has(`Digit${i + 1}`)) {
        this.photos.select(i);
        this.ui.setSelected(this.photos.selected);
        this.audio.ui();
      }
    }
    if (this.input.pressed.has('KeyR') && this.photos.selectedItem && !this.cameraMode) {
      this.photos.rotate(this.input.sprint ? -1 : 1);
      this.audio.ui();
    }
    if (this.input.clicked && !this.cameraMode && this.capturePending <= 0 && this.developing <= 0) {
      this.onPrimary();
    }
    void dt;
  }

  private onPrimary() {
    if (this.grabbed) {
      this.releaseGrab();
      return;
    }
    if (this.aimTarget.kind === 'photo' && this.aimTarget.photo) {
      if (this.photos.pickUp(this.aimTarget.photo)) {
        this.ui.renderInventory(this.photos.thumbs, this.photos.selected, {
          hasCamera: true, max: this.photos.max,
        });
        this.audio.pickup();
      } else if (this.photos.full) {
        this.ui.toast('相册已满。先选一张普通照片贴到墙上，再拍下一张。');
      }
      return;
    }
    if (this.aimTarget.kind === 'prop' && this.aimTarget.prop) {
      this.grab(this.aimTarget.prop);
      return;
    }
    if (this.aimTarget.kind === 'interactable' && this.aimTarget.interactable?.enabled) {
      this.aimTarget.interactable.onInteract?.();
      return;
    }
    this.audio.error();
  }

  /* ------------------------------------------------------------------ */
  /*  camera / photos                                                   */
  /* ------------------------------------------------------------------ */

  private takeCamera() {
    if (this.photos.hasCamera) return;
    this.photos.hasCamera = true;
    this.world.cameraPickup?.take();
    this.audio.pickup();
    this.script.onCameraTaken?.(this.chapterContext);
    this.ui.renderInventory(this.photos.thumbs, this.photos.selected, { hasCamera: true, max: this.photos.max });
    const stage = this.script.stageEvents?.cameraTaken;
    if (stage !== undefined) this.setStage(stage);
    this.ui.setInteractionHintVisible(true);
    if (!this.ui.isTouch) this.input.requestPointerLock();
  }

  private enterViewfinder() {
    if (!this.photos.hasCamera) {
      this.audio.error();
      this.ui.toast('先拿相机。它就在亮着台灯的书桌上。', 3600);
      return;
    }
    if (this.photos.full) {
      this.audio.error();
      this.ui.toast('相册已满。先选一张普通照片贴到墙上，再拍下一张。', 3800);
      return;
    }
    this.cameraMode = true;
    this.subjectInFrame = false;
    this.photos.clearPreview();
    this.player.setMode('first');
    this.ui.showViewfinder(true);
    this.ui.setMode('viewfinder');
    this.ui.setViewfinderSubject(this.resolveCopy(this.script.viewfinder?.idleSubject, '普通取景'), false);
    this.ui.setViewfinderHint(this.resolveCopy(this.script.viewfinder?.idleHint, this.ui.isTouch ? '点「拍照」' : '按 E 拍照'));
    this.ui.setViewfinderCount(this.photos.items.length, this.photos.max);
    this.player.freeze(false);
    this.audio.ui();
  }

  private exitViewfinder() {
    if (!this.cameraMode) return;
    this.cameraMode = false;
    this.suppressPauseUntil = performance.now() + 450;
    this.player.setMode('third');
    this.ui.showViewfinder(false);
    this.ui.setMode('explore');
    this.ui.setReticle(false, true);
    this.audio.ui();
  }

  private capturePhoto() {
    if (!this.cameraMode || this.capturePending > 0) return;
    if (!this.photos.hasCamera) return;
    if (this.photos.full) {
      this.audio.error();
      this.ui.toast('相册已满，先放置一张照片。', 3200);
      return;
    }
    if (performance.now() - this.lastShutter < 400) return;
    this.lastShutter = performance.now();

    const subject = this.photos.detectSubject();
    const label = subject ? subject.label : this.script.photo?.label?.(this.player.body.position) ?? 'LIMINAL FRAME';
    const kind = subject ? subject.kind : 'plain';

    const item = this.photos.capture(label, kind);
    if (!item) return;
    this.photos.addItem(item);
    this.exposuresTotal++;
    this.ui.setExposures(this.exposuresTotal);
    this.ui.renderInventory(this.photos.thumbs, this.photos.selected, {
      hasCamera: true,
      max: this.photos.max,
    });
    this.ui.markNewPhoto();
    this.ui.setViewfinderCount(this.photos.items.length, this.photos.max);
    this.ui.flash();
    this.audio.shutter();
    this.shake = 0.5;
    this.fovBoost = 3;
    this.capturePending = 0.5;
    this.pendingDevelopItem = item;

    const copy = this.script.viewfinder;
    const captured = copy?.capturedSubject
      ? this.resolveCopy(copy.capturedSubject, '已拍照', subject)
      : subject ? subject.subjectText : '已拍照';
    this.ui.setViewfinderSubject(captured, !!subject);
    this.ui.setViewfinderHint(
      this.resolveCopy(copy?.developingHint, subject ? '正在冲印' : '正在显影…', subject),
    );
    this.audio.print();
  }

  private beginDevelop(item: PhotoItem) {
    this.player.freeze(true);
    this.developing = 3.0;
    this.developSounded = false;
    this.lastDeveloped = item;
    const labels = this.script.photo?.developLabels ?? {};
    const kindLabel = labels[item.kind] ?? this.script.photo?.kindTags?.[item.kind] ?? '普通照片';
    this.ui.showDevelop(item.canvas, kindLabel, '正在显影');
    this.audio.develop();
    this.audio.setMuted(false);
  }

  private onDevelopFinished() {
    const item = this.lastDeveloped;
    if (item) this.script.onPhotoDeveloped?.(item, this.chapterContext);
  }

  private placePhoto() {
    if (this.cameraMode || this.grabbed || this.capturePending > 0 ||
      this.developing > 0 || this.portalCinematic) return;
    if (!this.photos.hasCamera) {
      this.audio.error();
      return;
    }
    if (!this.photos.items.length) {
      this.audio.error();
      this.ui.toast('手里还没有照片。举起相机拍摄铜框镜子。', 3400);
      return;
    }
    if (!this.photos.placement) {
      this.audio.error();
      this.ui.toast('把准星对准墙面、地板或天花板，看到照片预览后再放置。', 2800);
      return;
    }
    const item = this.photos.selectedItem;
    const surfaceId = this.photos.placement.surfaceId;
    const result = this.photos.place();
    this.ui.renderInventory(this.photos.thumbs, this.photos.selected, {
      hasCamera: true,
      max: this.photos.max,
    });
    this.ui.setSelected(this.photos.selected);
    if (result === 'portal') {
      const surface = this.surfaceById(surfaceId);
      if (surface) this.startPortalCinematic(surface);
    } else if (result === 'door') {
      this.audio.door();
      this.ui.toast('照片成了门。走进去，就是照片里的地方。', 4200);
    } else if (result === 'placed') {
      this.audio.pickup();
      if (item) this.script.onPhotoPlaced?.(item, this.chapterContext, surfaceId);
    } else if (this.freeMode && this.photos.placement) {
      this.audio.error();
      this.ui.toast('这里开不了门：只能贴在墙上，而且墙上的门最多 8 扇。', 3200);
    }
  }

  private startPortalCinematic(surface: PortalSurface) {
    this.portalCinematic = true;
    this.player.freeze(true);
    this.ui.setPrompt(null);
    this.audio.ui();
    this.audio.peel();
    this.shake = 0.45;
    this.fovBoost = 4;
    this.script.onPortalStarting?.(surface, this.chapterContext);
  }

  private onPortalOpened(surface: PortalSurface) {
    this.audio.portal();
    this.shake = 0.7;
    this.fovBoost = 7;
    this.player.freeze(true);
    this.script.onPortalOpened?.(surface, this.chapterContext);
  }

  private onPortalComplete(surface: PortalSurface) {
    this.portalCinematic = false;
    this.player.freeze(false);
    this.photos.placement = null;
    this.ui.setPrompt(null);
    this.script.onPortalComplete?.(surface, this.chapterContext);
  }

  /* ------------------------------------------------------------------ */
  /*  aim / grab                                                        */
  /* ------------------------------------------------------------------ */

  private scanAim(dt: number) {
    this.aimTimer -= dt;
    if (this.aimTimer > 0) return;
    this.aimTimer = 0.075;
    if (this.cameraMode || this.sightActive) {
      this.aimTarget = { kind: 'none', distance: 0 };
      return;
    }
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.camera.getWorldPosition(origin);
    this.camera.getWorldDirection(dir);
    this.raycaster.set(origin, dir);
    // Allow for the spring arm behind the player when measuring interaction reach.
    this.raycaster.far = origin.distanceTo(this.player.eye) + 2;
    const hits = this.raycaster.intersectObjects(this.rayTargets, true);
    this.raycaster.intersectObjects(this.photos.placedMeshes, false, hits);
    this.aimTarget = { kind: 'none', distance: 0 };
    for (const h of hits) {
      const obj = h.object;
      if (this.photos.isPlacedPhoto(obj)) {
        this.aimTarget = { kind: 'photo', photo: obj, distance: h.distance };
        return;
      }
      const inter = obj.userData.interactable as import('./chapter').Interactable | undefined;
      const prop = obj.userData.prop as Prop | undefined;
      if (prop) {
        this.aimTarget = { kind: 'prop', prop, distance: h.distance };
        return;
      }
      if (inter) {
        if (inter.enabled) {
          this.aimTarget = { kind: 'interactable', interactable: inter, distance: h.distance };
        } else {
          this.aimTarget = { kind: 'blocked', distance: h.distance };
        }
        break;
      }
      // the first solid hit is not something we can use
      this.aimTarget = { kind: 'blocked', distance: h.distance };
      break;
    }
    if (this.aimTarget.kind === 'none' || this.aimTarget.kind === 'blocked') {
      const near = this.proximityInteractable();
      if (near) this.aimTarget = { kind: 'interactable', interactable: near.interactable, distance: near.distance };
    }
  }

  private updatePrompts(allowPlacement: boolean) {
    // 手持照片时始终显示「放置 / 旋转 / 缩放 / 举起相机」的按键标识
    this.ui.setPhotoKeys(
      this.state === 'playing' && !this.cameraMode && !this.sightActive &&
      this.developing <= 0 && !this.portalCinematic &&
      this.photos.hasCamera && !!this.photos.selectedItem,
    );
    if (this.cameraMode || this.sightActive || this.developing > 0 || this.portalCinematic) {
      this.ui.setPrompt(null);
      this.ui.setReticle(false, false);
      return;
    }
    if (this.grabbed) {
      this.ui.setPrompt(this.ui.isTouch ? '交互' : '左键', `放下${this.propLabel(this.grabbed)}`, false);
      this.ui.setReticle(true, true);
      return;
    }
    const t = this.aimTarget;
    const use = this.ui.isTouch ? '交互' : '左键';
    const placement = this.photos.placement;
    if (allowPlacement && placement?.special) {
      const surface = this.surfaceById(placement.surfaceId);
      const label = surface?.prompt ?? '贴上照片，打开通道';
      this.ui.setPrompt(this.ui.isTouch ? '放置' : 'G', label, true);
      this.ui.setReticle(true, true);
      return;
    }
    if (t.kind === 'photo') {
      this.ui.setPrompt(use, '取回照片');
      this.ui.setReticle(true, true);
      return;
    }
    if (t.kind === 'prop' && t.prop) {
      this.ui.setPrompt(use, `拿起${this.propLabel(t.prop)}`, false);
      this.ui.setReticle(true, true);
      return;
    }
    if (t.kind === 'interactable' && t.interactable) {
      let label = t.interactable.label;
      const sight = this.script.sight;
      if (sight && t.interactable.id === sight.interactableId) {
        if (sight.isComplete?.()) {
          this.ui.setPrompt(null);
          this.ui.setReticle(false, true);
          return;
        }
        if (!this.canUseSight()) {
          label = sight.lockedLabel ?? label;
        }
      }
      this.ui.setPrompt(use, label, !!sight && t.interactable.id === sight.interactableId);
      this.ui.setReticle(true, true);
      return;
    }
    if (allowPlacement && placement) {
      if (this.freeMode) {
        this.ui.setPrompt(this.ui.isTouch ? '放置' : 'G', '把照片贴成门 · 走进去就是照片里的地方', true);
        this.ui.setReticle(true, true);
        return;
      }
      const surface = this.surfaceById(placement.surfaceId);
      if (surface) {
        const reject = this.script.placementReject?.(this.chapterContext, surface);
        if (reject) {
          this.ui.setPrompt('相册', reject, true);
          this.ui.setReticle(true, true);
          return;
        }
      }
      const label = this.ui.isTouch ? '放置照片，可先旋转' : '放置照片 · R 旋转 · 滚轮缩放';
      this.ui.setPrompt(this.ui.isTouch ? '放置' : 'G', label);
      this.ui.setReticle(true, true);
      return;
    }
    this.ui.setPrompt(null);
    this.ui.setReticle(false, true);
  }

  private propLabel(prop: Prop) {
    return prop.id.startsWith('crate-') ? '木箱' : prop.id === 'chair' ? '木椅' : '物体';
  }

  private grab(prop: Prop) {
    if (!prop.grabbable) return;
    this.grabbed = prop;
    this.player.carrying = true;
    prop.body.wakeUp();
    prop.body.allowSleep = false;
    this.audio.pickup();
    this.ui.toast(`已拿起${this.propLabel(prop)}，再次交互即可放下。`, 1400);
  }

  private releaseGrab() {
    if (!this.grabbed) return;
    this.grabbed.body.allowSleep = true;
    this.grabbed = null;
    this.player.carrying = false;
    this.audio.ui();
  }

  /** 循环门传送：淡出 → 传送到别处 → 淡入。 */
  private loopTeleport(opts: {
    position: [number, number, number];
    yaw?: number;
    pitch?: number;
    hold?: number;
    toast?: string;
    onComplete?: () => void;
  }) {
    if (this.loopTeleporting) return;
    this.loopTeleporting = true;
    this.player.freeze(true);
    this.ui.fade(true);
    this.audio.loop();
    const hold = opts.hold ?? 600;
    window.setTimeout(() => {
      this.player.teleport(opts.position[0], opts.position[1], opts.position[2], opts.yaw);
      if (opts.pitch !== undefined) this.player.pitch = opts.pitch;
      if (opts.toast) this.ui.toast(opts.toast, 3800);
    }, hold);
    window.setTimeout(() => {
      this.ui.fade(false);
      this.player.freeze(false);
      this.loopTeleporting = false;
      opts.onComplete?.();
    }, hold + 650);
  }

  private updateGrab(dt: number) {
    const prop = this.grabbed;
    if (!prop) return;
    const eye = this.player.eye;
    const fwd = this.player.forward;
    const target = eye.clone().addScaledVector(fwd, 1.55);
    target.y -= 0.18;
    // keep the held object out of walls
    const from = new CANNON.Vec3(eye.x, eye.y, eye.z);
    const to = new CANNON.Vec3(target.x, target.y, target.z);
    let obstacleDistance = Infinity;
    this.world.world.raycastAll(
      from,
      to,
      { collisionFilterMask: 1, skipBackfaces: true },
      (hit) => {
        if (hit.body === prop.body || hit.distance >= obstacleDistance) return;
        obstacleDistance = hit.distance;
        const point = hit.hitPointWorld;
        target.set(point.x, point.y, point.z).addScaledVector(fwd, -0.16);
      },
    );
    const dx = target.x - prop.body.position.x;
    const dy = target.y - prop.body.position.y;
    const dz = target.z - prop.body.position.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 4.2) {
      this.releaseGrab();
      return;
    }
    const k = 10;
    let vx = dx * k;
    let vy = dy * k;
    let vz = dz * k;
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const max = 9;
    if (sp > max) {
      vx = (vx / sp) * max;
      vy = (vy / sp) * max;
      vz = (vz / sp) * max;
    }
    prop.body.velocity.set(vx, vy, vz);
    prop.body.angularVelocity.scale(0.82, prop.body.angularVelocity);
    prop.body.wakeUp();
    const pd = Math.hypot(
      this.player.body.position.x - prop.body.position.x,
      this.player.body.position.y - prop.body.position.y,
      this.player.body.position.z - prop.body.position.z,
    );
    if (pd < 0.2) {
      // fully overlapped — let go rather than explode
      this.releaseGrab();
    }
    void dt;
  }

  /* ------------------------------------------------------------------ */
  /*  sight                                                             */
  /* ------------------------------------------------------------------ */

  private canUseSight() {
    const sight = this.script.sight;
    if (!sight) return false;
    const feet = this.player.feet;
    const anchor = sight.anchor;
    return this.player.grounded && feet.y >= anchor[1] - 0.08 &&
      feet.z >= anchor[2] - 0.65 &&
      Math.hypot(feet.x - anchor[0], feet.z - anchor[2]) < 1.5;
  }

  private enterSight() {
    const sight = this.script.sight;
    if (!sight || this.sightActive) return;
    if (sight.stage !== undefined) this.setStage(sight.stage);
    this.photos.clearPreview();
    sight.onProgress?.(0, 0);
    this.sightActive = true;
    this.sightAlign = 0;
    this.sightT = 0;
    this.sightTick = 0;
    this.sightLocked = false;
    this.sightExit = 0;
    this.sightOffset.set(-0.34, 0.12);
    this.sightRight.subVectors(
      new THREE.Vector3(...sight.target),
      new THREE.Vector3(...sight.pos),
    ).cross(THREE.Object3D.DEFAULT_UP).normalize();
    this.player.freeze(true);
    this.player.setMode('sight');
    this.ui.setMode('sight');
    this.ui.showScope(true);
    this.ui.hideGuideMarker();
    this.ui.setPrompt(null);
    this.ui.setScope(1, 0, false);
    this.ui.setScopeFoot(this.ui.isTouch ? '拖动视角，把菱形移入圆环' : '缓慢移动鼠标，把菱形移入圆环');
    this.audio.sightStart();
  }

  private updateSight(dt: number) {
    const sight = this.script.sight;
    if (!sight) return;
    this.sightT += dt;
    const cam = this.camera;
    if (!this.sightLocked) {
      const x = this.input.lookX * 0.003 + this.input.right * dt * 0.38;
      const y = -this.input.lookY * 0.003 + this.input.forward * dt * 0.28;
      this.sightOffset.x = THREE.MathUtils.clamp(this.sightOffset.x + x, -0.6, 0.6);
      this.sightOffset.y = THREE.MathUtils.clamp(this.sightOffset.y + y, -0.3, 0.3);
    }

    const place = () => {
      cam.position.set(...sight.pos).addScaledVector(this.sightRight, this.sightOffset.x);
      cam.position.y += this.sightOffset.y;
      cam.fov = THREE.MathUtils.lerp(38, 31, clamp01(this.sightT / 1.2));
      cam.lookAt(new THREE.Vector3(...sight.target));
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    };
    /** 两个标记尖端在屏幕上的距离（0 = 完全重合）。 */
    const measure = () => {
      sight.markerTips[0]?.getWorldPosition(this.sightNearMark);
      sight.markerTips[1]?.getWorldPosition(this.sightFarMark);
      this.sightNearMark.project(cam);
      this.sightFarMark.project(cam);
      const a = this.sightNearMark;
      const b = this.sightFarMark;
      return Math.hypot((a.x - b.x) * cam.aspect, a.y - b.y);
    };

    place();
    let offset = measure();

    // 磁吸：两个标记尖端连成一条线。镜头越接近这条线，空间越主动把它拉过去，
    // 对齐后干脆吸死——不再要求玩家把像素级精度对准。
    const near = sight.markerTips[0];
    const far = sight.markerTips[1];
    if (near && far) {
      near.getWorldPosition(this.sightNearMark);
      far.getWorldPosition(this.sightFarMark);
      const line = this.sightLine.subVectors(this.sightFarMark, this.sightNearMark);
      const lenSq = line.lengthSq();
      if (lenSq > 1e-6) {
        const k = clamp01(this.sightOnLine.subVectors(cam.position, this.sightNearMark).dot(line) / lenSq);
        this.sightOnLine.copy(this.sightNearMark).addScaledVector(line, k);
        const tx = (this.sightOnLine.x - sight.pos[0]) * this.sightRight.x +
          (this.sightOnLine.z - sight.pos[2]) * this.sightRight.z;
        const ty = this.sightOnLine.y - sight.pos[1];
        const pull = this.sightLocked ? 7 : 3.4 * clamp01(1 - offset / 0.13);
        if (pull > 0) {
          const blend = 1 - Math.exp(-dt * pull);
          this.sightOffset.x = THREE.MathUtils.clamp(
            this.sightOffset.x + (tx - this.sightOffset.x) * blend, -0.6, 0.6);
          this.sightOffset.y = THREE.MathUtils.clamp(
            this.sightOffset.y + (ty - this.sightOffset.y) * blend, -0.3, 0.3);
          place();
          offset = measure();
        }
      }
    }

    const aligned = offset < 0.025;
    if (aligned) {
      this.sightAlign = Math.min(1, this.sightAlign + dt / 2.25);
    } else {
      this.sightAlign = Math.max(0, this.sightAlign - dt * 0.6);
    }
    // 空间随对齐进度连续变化（桥板一块块显形），而不是等进度条满了才突变
    sight.onProgress?.(this.sightAlign, clamp01(1 - offset / 0.14));
    this.sightTick -= dt;
    if (this.sightTick <= 0 && !this.sightLocked) {
      this.sightTick = 0.3;
      this.audio.alignTick(this.sightAlign);
    }
    this.ui.setScope(offset, this.sightAlign, aligned && this.sightAlign > 0.99);
    this.ui.setScopeMarkers(this.sightNearMark, this.sightFarMark);
    if (!this.sightLocked) {
      this.ui.setScopeFoot(aligned ? '保持不动，等待进度到 100%' :
        this.ui.isTouch ? '拖动视角，把菱形移入圆环' : '缓慢移动鼠标，把菱形移入圆环');
    }

    if (this.sightAlign >= 1 && !this.sightLocked) {
      this.sightLocked = true;
      sight.onAligned?.();
      this.audio.bridge();
      this.audio.alignTick(1);
      this.ui.setScopeFramed(true);
      this.ui.setScopeFoot('对齐完成，桥已出现');
      this.shake = 0.35;
      if (sight.alignedStage !== undefined) this.setStage(sight.alignedStage);
      if (sight.alignedToast) this.ui.toast(sight.alignedToast, 5200);
      this.sightExit = 2.4;
    }

    if (this.sightExit > 0) {
      this.sightExit -= dt;
      if (this.sightExit <= 0) this.exitSight();
    }

    if (this.input.pressed.has('Escape')) this.exitSight();
  }

  private exitSight() {
    if (!this.sightActive) return;
    if (!this.sightLocked) this.script.sight?.onProgress?.(0, 0);
    this.sightActive = false;
    this.suppressPauseUntil = performance.now() + 450;
    this.player.setMode('third');
    this.player.freeze(false);
    this.ui.showScope(false);
    this.ui.setMode('explore');
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.audio.ui();
  }

  /* ------------------------------------------------------------------ */
  /*  ending                                                            */
  /* ------------------------------------------------------------------ */

  private checkEndingTrigger() {
    if (this.state !== 'playing') return;
    const ending = this.script.ending;
    if (!ending?.trigger) return;
    if (ending.condition && !ending.condition(this.chapterContext)) return;
    const p = this.player.body.position;
    const { min, max } = ending.trigger;
    if (p.x >= min[0] && p.x <= max[0] &&
        p.y >= min[1] && p.y <= max[1] &&
        p.z >= min[2] && p.z <= max[2]) {
      this.startEnding();
    }
  }

  private isFinale() {
    const ending = this.script.ending;
    if (ending?.finale !== undefined) return ending.finale;
    return this.chapterIndex >= CHAPTERS.length - 1;
  }

  private startEnding() {
    if (this.endingStarted) return;
    this.endingStarted = true;
    this.state = 'ending';
    this.narration.stop();
    this.input.exitPointerLock();
    this.photos.clearPreview();
    this.endingT = 0;
    this.player.freeze(true);
    this.endingCinematic = !!this.script.ending?.cinematic;
    if (this.endingCinematic) {
      this.player.setMode('cinematic');
      this.player.mesh.visible = false;
      // 从玩家眼睛的位置起步：第三人称镜头在身后，直接飞向终点会穿过门框和墙
      const eye = this.player.eye;
      this.endingStart.set(eye.x, eye.y + 0.08, eye.z);
    } else {
      // 没有演出配置的章节：保持第三人称镜头和角色，别让角色凭空消失
      this.endingStart.copy(this.camera.position);
    }
    this.ui.setMode('ending');
    this.ui.hideHud();
    this.ui.setPrompt(null);
    document.getElementById('mobile')?.classList.add('is-hidden');
    this.audio.ending();
    this.shake = 0;
    this.spawnEndingPhotos();
  }

  private spawnEndingPhotos() {
    const items = this.photos.items.slice(0, 9);
    const cinematic = this.script.ending?.cinematic;
    const positions = cinematic?.photoSlots ?? [];
    // 没有预设槽位时不要生成——否则照片会全部堆在世界原点（穿进地板里）
    if (!positions.length) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const mat = new THREE.MeshBasicMaterial({
        map: item.texture,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.636), mat);
      const slot = positions[i % Math.max(1, positions.length)] ?? [0, 0, 0];
      mesh.position.set(slot[0], slot[1], slot[2]);
      mesh.rotation.set(Math.random() * 0.8 - 0.4, Math.random() * 1.4 - 0.7, Math.random() * 0.5 - 0.25);
      this.world.scene.add(mesh);
      this.endingPhotos.push({ mesh, base: mesh.position.clone(), phase: Math.random() * 10 });
    }
    // a few blank polaroids for the feeling of an unfinished album
    const blanks = cinematic?.blankPhotos ?? 5;
    for (let i = 0; i < blanks; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.62),
        new THREE.MeshBasicMaterial({
          color: 0xe9e0cf,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
        }),
      );
      const slot = positions[(i + 3) % Math.max(1, positions.length)] ?? [0, 0, 0];
      mesh.position.set(
        slot[0] + Math.random() * 1.8 - 0.9,
        slot[1] + Math.random() * 1.8 - 0.9,
        slot[2] + Math.random() * 2.4 - 1.2,
      );
      mesh.rotation.set(Math.random(), Math.random(), Math.random());
      this.world.scene.add(mesh);
      this.endingPhotos.push({ mesh, base: mesh.position.clone(), phase: Math.random() * 10 });
    }
  }

  private updateEnding(dt: number) {
    this.endingT += dt;
    const t = this.endingT;
    if (!this.endingCinematic) {
      // 章节收尾：镜头不动，角色留在原地，稍等一下就出结算
      if (t > 1.3 && !this.endingScreenShown) {
        this.endingScreenShown = true;
        this.completeChapter();
      }
      return;
    }
    const cinematic = this.script.ending?.cinematic;
    const duration = cinematic?.duration ?? 5.4;
    const k = clamp01(t / duration);
    const e = 1 - Math.pow(1 - k, 2.6);
    this.world.updateEndingCinematic?.(t, this.reducedMotion);
    // move from the threshold into the white
    const from = this.endingStart;
    const to = cinematic?.to ?? [from.x, from.y, from.z];
    const look = cinematic?.lookAt ?? [to[0], to[1], to[2]];
    this.camera.position.set(
      THREE.MathUtils.lerp(from.x, to[0], e),
      THREE.MathUtils.lerp(from.y, to[1], e) + (this.reducedMotion ? 0 : Math.sin(t * 0.7) * 0.03 * k),
      THREE.MathUtils.lerp(from.z, to[2], e),
    );
    this.camera.fov = THREE.MathUtils.lerp(cinematic?.fovStart ?? 55, cinematic?.fovEnd ?? 72, e);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(look[0], look[1], look[2]);
    if (!this.reducedMotion) this.camera.rotation.z += Math.sin(t * 0.55) * 0.012 * k;

    for (const p of this.endingPhotos) {
      const ph = p.phase + t;
      p.mesh.position.x = p.base.x + Math.sin(ph * 0.4) * 0.08;
      p.mesh.position.y = p.base.y + Math.sin(ph * 0.55) * 0.13;
      p.mesh.position.z = p.base.z + Math.cos(ph * 0.36) * 0.08;
      p.mesh.rotation.y += dt * 0.16;
      p.mesh.rotation.z = Math.sin(ph * 0.3) * 0.12;
    }

    if (t > 4.9 && !this.endingScreenShown) {
      this.endingScreenShown = true;
      this.completeChapter();
    }
  }

  /** 通关结算：标记进度、显示结算界面。 */
  private completeChapter() {
    this.completed.add(this.chapterIndex);
    this.writeProgress();
    this.renderChapterList();
    const ending = this.script.ending;
    if (this.isFinale()) {
      this.ui.showEnding({
        time: this.ui.formatTime(this.elapsed),
        exposures: this.exposuresTotal,
        placed: this.photos.placedCount,
        screen: ending?.screen,
      });
      return;
    }
    this.state = 'complete';
    this.ui.showChapterComplete({
      title: this.chapterDef.title,
      line: ending?.complete?.line ?? 'The room lets you go.',
      time: this.ui.formatTime(this.elapsed),
      exposures: this.exposuresTotal,
      placed: this.photos.placedCount,
      button: ending?.complete?.button ?? '继续',
      buttonSub: ending?.complete?.buttonSub ?? 'NEXT CHAPTER',
    });
  }

  /** 进入下一章。 */
  private advanceChapter() {
    const next = this.chapterIndex + 1;
    if (next >= CHAPTERS.length) {
      this.ui.hideChapterComplete();
      this.ui.showStart();
      this.state = 'menu';
      return;
    }
    this.ui.hideChapterComplete();
    this.loadChapter(next);
    this.beginPlay();
  }

  /* ------------------------------------------------------------------ */
  /*  misc                                                              */
  /* ------------------------------------------------------------------ */

  private mobileAction(a: string) {
    if (this.state === 'menu') {
      if (a === 'interact') this.startGame();
      return;
    }
    if (this.state === 'complete') {
      if (a === 'pause') this.advanceChapter();
      return;
    }
    if (this.state !== 'playing') return;
    if (this.sightActive) {
      if (a === 'pause') this.exitSight();
      return;
    }
    if (a !== 'pause' && (this.developing > 0 || this.capturePending > 0 || this.portalCinematic || this.loopTeleporting)) return;
    this.narration.onActivity();
    switch (a) {
      case 'jump':
        this.input.setMobileJump(true);
        break;
      case 'camera':
        if (this.cameraMode) this.exitViewfinder();
        else this.enterViewfinder();
        break;
      case 'shoot':
        if (this.cameraMode) this.capturePhoto();
        break;
      case 'place':
        this.placePhoto();
        break;
      case 'rotate':
        if (!this.cameraMode && this.photos.selectedItem) {
          this.photos.rotate(1);
          this.audio.ui();
        }
        break;
      case 'interact':
        if (!this.cameraMode) this.onPrimary();
        break;
      case 'pause':
        this.pause();
        break;
    }
  }

  private onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.resizeRenderer();
  }

  private resizeRenderer() {
    const { innerWidth, innerHeight, devicePixelRatio } = window;
    const ratio = Math.min(devicePixelRatio || 1, this.ui.isTouch ? 1 : 1.25);
    const scale = Math.min(ratio, Math.sqrt(this.pixelBudget / (innerWidth * innerHeight)));
    const width = Math.max(1, Math.floor(innerWidth * scale));
    const height = Math.max(1, Math.floor(innerHeight * scale));
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    // The bloom pass downsamples this resolution again before blurring.
    this.bloom.setSize(Math.max(2, width * 0.6), Math.max(2, height * 0.6));
    this.redraw = true;
  }

  private adjustRenderBudget(frameTime: number) {
    if (this.pixelBudget <= 360_000 || frameTime > 500) return;
    this.frameSamples++;
    if (frameTime > 23) this.slowFrames++;
    if (this.frameSamples < 45) return;
    if (this.slowFrames >= 17) {
      this.pixelBudget = Math.max(360_000, Math.floor(this.pixelBudget * 0.76));
      this.resizeRenderer();
    }
    this.frameSamples = 0;
    this.slowFrames = 0;
  }

  /* ------------------------------------------------------------------ */
  /*  debug API                                                         */
  /* ------------------------------------------------------------------ */

  private exposeDebug() {
    const self = this;
    const api = {
      version: 2,
      chapters: () =>
        CHAPTERS.map((c) => ({
          id: c.id,
          index: c.index,
          title: c.title,
          titleZh: c.titleZh,
          unlocked: this.isUnlocked(c.index),
          completed: this.completed.has(c.index),
        })),
      current: () => this.chapterIndex,
      goto: (index: number) => {
        this.loadChapter(index);
        if (!this.started) {
          this.started = true;
          this.audio.init();
          this.audio.startAmbient();
        }
        this.beginPlay();
      },
      gotoId: (id: string) => {
        const def = ALL_CHAPTERS.find((c) => c.id === id);
        if (!def) return false;
        this.loadChapterDef(def);
        if (!this.started) {
          this.started = true;
          this.audio.init();
          this.audio.startAmbient();
        }
        this.beginPlay();
        return true;
      },
      setStage: (n: number) => this.setStage(n),
      completeChapter: () => {
        if (this.state === 'playing') this.startEnding();
        else this.completeChapter();
      },
      start: () => this.startGame(),
      info: () => ({
        state: this.state,
        chapter: this.chapterIndex,
        chapterId: this.chapterDef.id,
        stage: this.stage,
        pos: { x: this.player.body.position.x, y: this.player.body.position.y, z: this.player.body.position.z },
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        hasCamera: this.photos.hasCamera,
        cameraMode: this.cameraMode,
        inventory: this.photos.items.map((i) => ({ kind: i.kind, label: i.label })),
        selected: this.photos.selected,
        portalOpen: (this.script.portalSurfaces ?? []).map((s) => s.isOpen()),
        sightActive: this.sightActive,
        sightAlign: this.sightAlign,
        exposures: this.exposuresTotal,
        placed: this.photos.placedCount,
        placement: this.photos.placement
          ? { special: this.photos.placement.special, surfaceId: this.photos.placement.surfaceId }
          : null,
        aim: { kind: this.aimTarget.kind, distance: this.aimTarget.distance, label: this.aimTarget.interactable?.label },
        elapsed: this.elapsed,
      }),
      teleport: (x: number, y: number, z: number, yaw?: number, pitch?: number) => {
        this.player.teleport(x, y, z, yaw);
        if (pitch !== undefined) this.player.pitch = pitch;
      },
      look: (yaw: number, pitch: number) => {
        this.player.yaw = yaw;
        this.player.pitch = pitch;
      },
      /**
       * 求解「让准星对准某个世界坐标」的 yaw / pitch。
       * 用闭环迭代：每帧量一次相机实际朝向，再修正角度，
       * 这样第三人称弹簧臂的收缩也会被自动补偿。
       */
      aimAt: async (x: number, y: number, z: number) => {
        const player = self.player;
        const cam = self.camera;
        const target = new THREE.Vector3(x, y, z);
        const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
        for (let iter = 0; iter < 10; iter++) {
          await frame();
          await frame();
          const C = cam.position.clone();
          const L = cam.getWorldDirection(new THREE.Vector3());
          const w = target.clone().sub(C);
          const distance = w.length();
          const desired = w.clone().normalize();
          if (distance < 0.01) break;
          const wantYaw = Math.atan2(-desired.x, -desired.z);
          const wantPitch = Math.asin(THREE.MathUtils.clamp(desired.y, -1, 1));
          let dy = wantYaw - player.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          const dp = wantPitch - player.pitch;
          // 已经对准了就不要再抖
          if (Math.abs(dy) < 0.004 && Math.abs(dp) < 0.004) break;
          player.yaw += dy;
          player.pitch = THREE.MathUtils.clamp(player.pitch + dp, -0.72, 1.05);
          void L;
        }
        return { yaw: player.yaw, pitch: player.pitch };
      },
      view: (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
        this.debugView = true;
        this.player.mode = 'cinematic';
        this.player.mesh.visible = false;
        this.camera.position.set(x, y, z);
        this.camera.lookAt(tx, ty, tz);
        this.camera.fov = 55;
        this.camera.updateProjectionMatrix();
      },
      viewEnd: () => {
        this.debugView = false;
        this.player.setMode('third');
        this.player.mesh.visible = true;
      },
      viewfinder: (on: boolean) => {
        if (on) this.enterViewfinder();
        else this.exitViewfinder();
      },
      shoot: () => this.capturePhoto(),
      place: () => this.placePhoto(),
      interact: () => this.onPrimary(),
      takeCamera: () => this.takeCamera(),
      openPortal: () => {
        for (const s of this.script.portalSurfaces ?? []) s.open();
        this.photos.placement = null;
      },
      sight: () => this.enterSight(),
      formBridge: () => {
        const sight = this.script.sight;
        if (!sight) return;
        sight.onAligned?.();
        if (sight.alignedStage !== undefined) this.setStage(sight.alignedStage);
        if (sight.alignedToast) this.ui.toast(sight.alignedToast, 5200);
        this.exitSight();
      },
      openExit: () => {
        const exit = this.world.getInteractable('exit');
        if (exit) exit.enabled = true;
      },
      finish: () => this.startEnding(),
      skipDevelop: () => {
        this.developing = 0;
        this.player.freeze(false);
        this.ui.hideDevelop();
        this.onDevelopFinished();
      },
      select: (i: number) => {
        this.photos.select(i);
        this.ui.setSelected(i);
      },
      audio: this.audio,
      camera: this.camera,
      get world() {
        return self.world;
      },
      get player() {
        return self.player;
      },
      get photos() {
        return self.photos;
      },
      ui: this.ui,
    };
    const target = window as unknown as { __lf: typeof api; __liminal: typeof api };
    target.__lf = api;
    target.__liminal = api;
  }
}
