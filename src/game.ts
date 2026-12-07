import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Level, type Prop } from './level';
import { Player } from './player';
import { PhotoSystem, type PhotoItem } from './photos';
import { UI } from './ui';
import { Input } from './input';
import { AudioEngine } from './audio';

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

type GameState = 'menu' | 'playing' | 'paused' | 'ending';

interface AimTarget {
  kind: 'prop' | 'interactable' | 'photo' | 'blocked' | 'none';
  prop?: Prop;
  photo?: THREE.Object3D;
  interactable?: import('./level').Interactable;
  distance: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (v: number) => 1 - Math.pow(1 - v, 3);

export class Game {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private level: Level;
  private player: Player;
  private photos: PhotoSystem;
  private ui = new UI();
  private input: Input;
  private audio = new AudioEngine();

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

  private stage = 0;
  private hintAt = 0;
  private hintCount = 0;
  private exposuresTotal = 0;

  private cameraMode = false;
  private capturePending = 0;
  private developing = 0;
  private pendingDevelopItem: PhotoItem | null = null;
  private developSounded = false;
  private developingShown = false;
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

  private shake = 0;
  private fovBoost = 0;
  private loopTeleporting = false;
  private portalCinematic = false;

  private endingT = 0;
  private endingStarted = false;
  private endingStart = new THREE.Vector3();
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private endingPhotos: { mesh: THREE.Mesh; base: THREE.Vector3; phase: number }[] = [];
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

    this.level = new Level();
    this.applyEnvironment();

    this.player = new Player(this.level.scene, this.level.world, this.level.mats, this.camera, this.level.matPlayer);
    this.player.setMode('cinematic');
    this.player.mesh.visible = false;

    this.photos = new PhotoSystem(this.level, this.player);
    this.input = new Input(canvas);

    // post pipeline
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.level.scene, this.camera));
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
    this.wireInput();
    this.wireInteractions();
    this.buildRayTargets();

    this.ui.setMode('menu');
    this.ui.setObjective('WAKE UP.', 'Something in the room is still moving.');
    this.ui.renderInventory([], 0, { hasCamera: false, max: 9 });
    this.camera.lookAt(this.menuCamLook);
    this.player.camera.updateProjectionMatrix();

    window.addEventListener('resize', this.resizeFn);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    // capture / shutter
    this.photos.onPortalOpened = () => this.onPortalOpened();
    this.photos.onPortalComplete = () => this.onPortalComplete();
    this.photos.onPlaced = () => this.onPhotoPlaced();

    this.lastFrame = performance.now();
    this.animate();
    if (import.meta.env.DEV) this.exposeDebug();
  }

  /* ------------------------------------------------------------------ */
  /*  setup                                                             */
  /* ------------------------------------------------------------------ */

  private applyEnvironment() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#d9cfbb');
    g.addColorStop(0.38, '#b7ad99');
    g.addColorStop(0.52, '#6c6457');
    g.addColorStop(0.72, '#3b352d');
    g.addColorStop(1, '#191612');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    // soft warm sources near the ceiling
    for (let i = 0; i < 5; i++) {
      const x = 90 + i * 215;
      const y = 120 + (i % 2) * 28;
      const rad = ctx.createRadialGradient(x, y, 4, x, y, 92);
      rad.addColorStop(0, 'rgba(255,224,175,0.85)');
      rad.addColorStop(1, 'rgba(255,224,175,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(x - 100, y - 100, 200, 200);
    }
    // a cool wash on one side
    const cool = ctx.createRadialGradient(860, 250, 10, 860, 250, 260);
    cool.addColorStop(0, 'rgba(170,205,210,0.28)');
    cool.addColorStop(1, 'rgba(170,205,210,0)');
    ctx.fillStyle = cool;
    ctx.fillRect(600, 0, 424, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.level.scene.environment = tex;
    this.level.scene.environmentIntensity = 0.48;
  }

  private wireUI() {
    this.ui.handlers = {
      onStart: () => this.startGame(),
      onResume: () => this.resume(),
      onRestart: () => window.location.reload(),
      onSelectPhoto: (i) => {
        this.photos.select(i);
        this.ui.setSelected(this.photos.selected);
        this.audio.ui();
      },
      onMobileAction: (a) => this.mobileAction(a),
      onStick: (x, y) => this.input.setMobile(x, y),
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
      } else if (this.cameraMode) {
        this.exitViewfinder();
      } else if (!this.loopTeleporting && !this.portalCinematic && this.developing <= 0) {
        this.pause();
      }
    };
  }

  private wireInteractions() {
    const cam = this.level.getInteractable('camera');
    if (cam) cam.onInteract = () => this.takeCamera();
    const loop = this.level.getInteractable('loopdoor');
    if (loop) loop.onInteract = () => this.useLoopDoor();
    const loop2 = this.level.getInteractable('loopdoor2');
    if (loop2) loop2.onInteract = () => this.useLoopDoor2();
    const staff = this.level.getInteractable('staffdoor');
    if (staff)
      staff.onInteract = () => {
        this.audio.error();
        this.ui.toast('LOCKED. THE HANDLE IS WARM.', 3000);
      };
    const sight = this.level.getInteractable('sight');
    if (sight) sight.onInteract = () => this.trySight();
    const exit = this.level.getInteractable('exit');
    if (exit) exit.onInteract = () => this.openExit();
  }

  private buildRayTargets() {
    const set = new Set<THREE.Object3D>();
    for (const m of this.level.placeableMeshes) set.add(m);
    for (const it of this.level.interactables) {
      for (const root of it.meshes) {
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            this.interactMeshes.push(o);
            set.add(o);
          }
        });
      }
    }
    this.rayTargets = Array.from(set);
  }

  /* ------------------------------------------------------------------ */
  /*  state                                                             */
  /* ------------------------------------------------------------------ */

  private startGame() {
    if (this.started) return;
    this.started = true;
    this.audio.init();
    this.audio.startAmbient();
    this.state = 'playing';
    this.ui.hideStart();
    this.ui.setMode('explore');
    this.ui.showTitleCard(3000);
    this.player.teleport(0, 1.15, 2.9, -0.32);
    this.player.pitch = -0.02;
    this.player.setMode('third');
    this.player.mesh.visible = true;
    this.player.freeze(false);
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.ui.fade(true, true);
    window.setTimeout(() => this.ui.fade(false), 80);
    if (!this.ui.isTouch) this.input.requestPointerLock();
    this.setStage(0, 'WAKE UP.', 'Find something that can see.');
    this.audio.setMuted(false);
  }

  private pause() {
    if (this.state !== 'playing') return;
    if (this.sightActive) this.exitSight();
    if (this.cameraMode) this.exitViewfinder();
    if (this.grabbed) this.releaseGrab();
    this.photos.clearPreview();
    this.state = 'paused';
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

  private setStage(n: number, title?: string, sub?: string) {
    if (n < this.stage) return;
    this.stage = n;
    const o = this.objectiveFor(n);
    this.ui.setObjective(title ?? o.title, sub ?? o.sub);
    this.hintAt = this.elapsed + 30;
    this.hintCount = 0;
    if (n === 7) this.level.setExitEnabled(true);
  }

  private objectiveFor(stage: number): { title: string; sub: string } {
    switch (stage) {
      case 0:
        return { title: 'WAKE UP.', sub: 'Find something that can see.' };
      case 1:
        return {
          title: 'THE MIRROR IS WRONG.',
          sub: 'Raise the camera with E. Photograph the corridor that should not be there.',
        };
      case 2:
        return {
          title: 'PUT THE CORRIDOR WHERE THE EXIT SHOULD BE.',
          sub: 'The east wall is marked with tape. Aim there, then press G.',
        };
      case 3:
        return { title: 'WALK INTO THE PHOTOGRAPH.', sub: 'The wall is only wallpaper now.' };
      case 4:
        return {
          title: 'FIND THE STAIRS THAT DO NOT MEET.',
          sub: 'Two landings, one impossible gap. Look for a higher point of view.',
        };
      case 5:
        return {
          title: 'CHANGE YOUR HEIGHT. CHANGE THE VIEW.',
          sub: 'The crate is not furniture. Push it to the observation platform and climb.',
        };
      case 6:
        return {
          title: 'ALIGN THE TWO LANDINGS.',
          sub: 'Adjust the parallax sight until the two markers overlap. Then hold still.',
        };
      case 7:
        return { title: 'THE IMPOSSIBLE BRIDGE IS REAL.', sub: 'Climb to the red door.' };
      case 8:
        return { title: 'THE EXIT.', sub: 'Open it.' };
      case 9:
        return { title: 'STEP INTO THE WHITE.', sub: '' };
      default:
        return { title: 'KEEP LOOKING.', sub: '' };
    }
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
      this.level.update(raw, this.menuTime);
      this.updateMenuCamera(raw);
    } else if (this.state === 'playing') {
      this.updatePlaying(raw);
    } else if (this.state === 'ending') {
      this.level.update(raw, this.time);
      this.updateEnding(raw);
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
      this.level.update(dt, this.elapsed);
      this.ui.updateTime(this.elapsed);
      return;
    }

    this.handleActions(dt);

    if (this.cameraMode) {
      // subject detection in the viewfinder
      this.aimTimer -= dt;
      if (this.aimTimer <= 0) {
        this.aimTimer = 0.09;
        const isMirror = this.photos.detectMirrorSubject();
        this.ui.setViewfinderSubject(isMirror ? 'SUBJECT: IMPOSSIBLE CORRIDOR' : 'NO SUBJECT', isMirror);
        if (isMirror) {
          this.ui.setViewfinderHint(this.ui.isTouch ? 'TAP SHOOT TO EXPOSE' : 'PRESS E — EXPOSE');
          this.ui.setViewfinderCount(this.photos.items.length, 9);
        } else {
          this.ui.setViewfinderHint('AIM AT SOMETHING IMPOSSIBLE');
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
    } else {
      // no player update while inspecting
    }

    if (this.grabbed) this.updateGrab(dt);
    this.level.world.step(1 / 60, dt, 4);
    this.level.update(dt, this.elapsed);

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
    this.updateStages();
    this.updateDoorTriggers();
    this.updateHints();

    // camera feel
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.8);
      const s = this.shake * 0.045;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.rotation.z += (Math.random() - 0.5) * s * 0.6;
    }
    if (this.fovBoost > 0) {
      this.fovBoost = Math.max(0, this.fovBoost - dt * 9);
      if (!this.cameraMode) {
        this.camera.fov = 55 + this.fovBoost;
        this.camera.updateProjectionMatrix();
      }
    }

    this.ui.updateTime(this.elapsed);
    this.ui.setExposures(this.exposuresTotal);
    if (this.cameraMode) this.ui.setViewfinderCount(this.photos.items.length, 9);
    this.checkEndingTrigger();
  }

  private handleActions(dt: number) {
    if (this.input.pressed.has('Escape')) {
      if (this.cameraMode) {
        this.exitViewfinder();
      } else {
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
        this.ui.toast('THE FILM PACK IS FULL. PLACE A PHOTOGRAPH FIRST.');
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
    this.level.resetCameraPickup();
    this.audio.pickup();
    this.ui.toast('A POLAROID 600. STILL WARM.', 4200);
    this.ui.renderInventory(this.photos.thumbs, this.photos.selected, { hasCamera: true, max: 9 });
    this.setStage(1);
    this.ui.setObjective(
      'THE MIRROR IS WRONG.',
      this.ui.isTouch ? 'Tap Camera, aim at the mirror, then tap Shoot.' :
        'Press E to raise the camera. Aim at the mirror and press E again.',
    );
    this.ui.setInteractionHintVisible(true);
    if (!this.ui.isTouch) this.input.requestPointerLock();
  }

  private enterViewfinder() {
    if (!this.photos.hasCamera) {
      this.audio.error();
      this.ui.toast('YOU NEED A CAMERA. THE DESK LAMP IS STILL ON.', 3600);
      return;
    }
    if (this.photos.full) {
      this.audio.error();
      this.ui.toast('THE FILM PACK IS FULL. PLACE A PHOTOGRAPH FIRST.', 3800);
      return;
    }
    this.cameraMode = true;
    this.photos.clearPreview();
    this.player.setMode('first');
    this.ui.showViewfinder(true);
    this.ui.setMode('viewfinder');
    this.ui.setViewfinderSubject('NO SUBJECT', false);
    this.ui.setViewfinderHint('AIM AT SOMETHING IMPOSSIBLE');
    this.ui.setViewfinderCount(this.photos.items.length, 9);
    this.player.freeze(false);
    this.audio.ui();
  }

  private exitViewfinder() {
    if (!this.cameraMode) return;
    this.cameraMode = false;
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
      this.ui.toast('THE FILM PACK IS FULL.', 3200);
      return;
    }
    if (performance.now() - this.lastShutter < 400) return;
    this.lastShutter = performance.now();

    const isMirror = this.photos.detectMirrorSubject();
    const pos = this.player.body.position;
    let label = 'ROOM 043';
    if (isMirror) label = 'THE CORRIDOR';
    else if (pos.x > 23) label = 'THE OTHER SIDE';
    else if (pos.x > 12.5) label = 'THE STAIRWELL';
    else if (pos.x > 6.5) label = 'THE CORRIDOR';
    if (isMirror) label = 'THE CORRIDOR';

    const item = this.photos.capture(label, isMirror ? 'corridor' : 'plain');
    if (!item) return;
    this.photos.addItem(item);
    this.exposuresTotal++;
    this.ui.setExposures(this.exposuresTotal);
    this.ui.renderInventory(this.photos.thumbs, this.photos.selected, {
      hasCamera: true,
      max: 9,
    });
    this.ui.markNewPhoto();
    this.ui.setViewfinderCount(this.photos.items.length, 9);
    this.ui.flash();
    this.audio.shutter();
    this.shake = 0.5;
    this.fovBoost = 3;
    this.capturePending = 0.5;
    this.pendingDevelopItem = item;

    this.ui.setViewfinderSubject(isMirror ? 'SUBJECT CAPTURED' : 'EXPOSED', isMirror);
    this.ui.setViewfinderHint(isMirror ? 'THE CORRIDOR IS IN THE CAMERA' : 'DEVELOPING…');
    this.audio.print();
  }

  private beginDevelop(item: PhotoItem) {
    this.player.freeze(true);
    this.developing = 3.0;
    this.developSounded = false;
    this.ui.showDevelop(item.canvas, item.kind === 'corridor' ? 'THE CORRIDOR' : 'EXPOSURE', 'POLAROID 600 · DO NOT SHAKE');
    this.audio.develop();
    this.audio.setMuted(false);
  }

  private onDevelopFinished() {
    this.ui.toast('A PHOTOGRAPH. DO NOT SHAKE.', 3000);
    if (this.photos.items.some((p) => p.kind === 'corridor') && this.stage < 2) {
      this.setStage(2, 'PUT THE CORRIDOR WHERE THE EXIT SHOULD BE.',
        this.ui.isTouch ? 'Aim at the tape on the east wall, then tap Place.' :
          'The east wall is marked with tape. Aim there, then press G.');
      this.ui.toast('THE PHOTOGRAPH IS STILL WARM.', 3400);
    }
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
      this.ui.toast('NO PHOTOGRAPHS. RAISE THE CAMERA WITH E.', 3400);
      return;
    }
    if (!this.photos.placement) {
      this.audio.error();
      this.ui.toast('AIM AT A WALL, FLOOR OR CEILING.', 2800);
      return;
    }
    const result = this.photos.place();
    this.ui.renderInventory(this.photos.thumbs, this.photos.selected, {
      hasCamera: true,
      max: 9,
    });
    this.ui.setSelected(this.photos.selected);
    if (result === 'portal') {
      this.startPortalCinematic();
    } else if (result === 'placed') {
      this.audio.pickup();
      this.ui.toast('A LITTLE PIECE OF THE WORLD, STUCK TO THE WALL.', 3200);
    }
  }

  private startPortalCinematic() {
    this.portalCinematic = true;
    this.player.freeze(true);
    this.ui.setPrompt(null);
    this.ui.toast('THE WALL REMEMBERS.', 2600);
    this.audio.ui();
    this.shake = 0.9;
    this.fovBoost = 5;
    if (this.stage < 2) this.setStage(2);
  }

  private onPortalOpened() {
    this.audio.portal();
    this.shake = 1.1;
    this.fovBoost = 8;
    this.player.freeze(true);
    this.setStage(3, 'WALK INTO THE PHOTOGRAPH.', 'The wall is only wallpaper now.');
    this.ui.toast('THE ROOM HAS A NEW DOOR.', 4200);
  }

  private onPortalComplete() {
    this.portalCinematic = false;
    this.player.freeze(false);
    this.ui.toast('THE CORRIDOR WAS ALWAYS THERE. YOU JUST PUT IT BACK.', 4600);
    this.photos.placement = null;
    this.ui.setPrompt(null);
  }

  private onPhotoPlaced() {
    // handled by placePhoto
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
      const inter = obj.userData.interactable as import('./level').Interactable | undefined;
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
        return;
      }
      // the first solid hit is not something we can use
      this.aimTarget = { kind: 'blocked', distance: h.distance };
      return;
    }
  }

  private updatePrompts(allowPlacement: boolean) {
    if (this.cameraMode || this.sightActive || this.developing > 0 || this.portalCinematic) {
      this.ui.setPrompt(null);
      this.ui.setReticle(false, false);
      return;
    }
    if (this.grabbed) {
      this.ui.setPrompt(this.ui.isTouch ? 'USE' : 'LMB', `DROP ${this.grabbed.name}`, false);
      this.ui.setReticle(true, true);
      return;
    }
    const t = this.aimTarget;
    const use = this.ui.isTouch ? 'USE' : 'LMB';
    if (t.kind === 'photo') {
      this.ui.setPrompt(use, 'PICK UP PHOTOGRAPH');
      this.ui.setReticle(true, true);
      return;
    }
    if (t.kind === 'prop' && t.prop) {
      this.ui.setPrompt(use, `GRAB ${t.prop.name}`, false);
      this.ui.setReticle(true, true);
      return;
    }
    if (t.kind === 'interactable' && t.interactable) {
      let label = t.interactable.label;
      if (t.interactable.id === 'sight') {
        if (this.level.bridgeFormed) {
          this.ui.setPrompt(null);
          this.ui.setReticle(false, true);
          return;
        }
        if (!this.canUseSight()) {
          label = 'CLIMB ONTO THE OBSERVATION PLATFORM';
        }
      }
      this.ui.setPrompt(this.ui.isTouch ? use : t.interactable.key, label, t.interactable.id === 'sight');
      this.ui.setReticle(true, true);
      return;
    }
    if (allowPlacement && this.photos.placement) {
      const special = this.photos.placement.special;
      const label = special ? 'PLACE THE CORRIDOR' :
        this.ui.isTouch ? 'PLACE PHOTOGRAPH · ROTATE TO ADJUST' : 'PLACE PHOTOGRAPH · R ROTATES · WHEEL RESIZES';
      this.ui.setPrompt(this.ui.isTouch ? 'PLACE' : 'G', label, special);
      this.ui.setReticle(true, true);
      return;
    }
    this.ui.setPrompt(null);
    this.ui.setReticle(false, true);
  }

  private grab(prop: Prop) {
    if (!prop.grabbable) return;
    this.grabbed = prop;
    this.player.carrying = true;
    prop.body.wakeUp();
    prop.body.allowSleep = false;
    this.audio.pickup();
    this.ui.toast(`${prop.name} — LMB TO DROP`, 1400);
  }

  private releaseGrab() {
    if (!this.grabbed) return;
    this.grabbed.body.allowSleep = true;
    this.grabbed = null;
    this.player.carrying = false;
    this.audio.ui();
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
    this.level.world.raycastAll(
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
  /*  doors / stages                                                    */
  /* ------------------------------------------------------------------ */

  private useLoopDoor() {
    if (!this.level.loopDoorOpen) {
      this.level.useLoopDoor();
      this.audio.door();
      this.ui.toast('THE DOOR OPENS INTO A SMALL DARK PLACE.', 3200);
    } else {
      this.level.closeLoopDoor2();
      this.audio.door();
    }
  }

  private useLoopDoor2() {
    if (this.loopTeleporting) return;
    this.level.useLoopDoor2();
    this.audio.door();
    this.loopTeleporting = true;
    this.player.freeze(true);
    this.ui.fade(true);
    this.audio.loop();
    window.setTimeout(() => {
      this.player.teleport(1.8, 1.05, 3.55, 0);
      this.player.pitch = -0.02;
      this.ui.toast('YOU NEVER LEFT.', 3800);
    }, 600);
    window.setTimeout(() => {
      this.ui.fade(false);
      this.player.freeze(false);
      this.loopTeleporting = false;
      this.level.closeLoopDoor2();
    }, 1250);
  }

  private updateDoorTriggers() {
    // nothing continuous for now; doors are driven by interaction
  }

  private updateStages() {
    const p = this.player.body.position;
    if (this.stage === 0 && !this.photos.hasCamera) {
      // camera stage advances on pickup
    }
    if (this.level.portalOpen && p.x > 7.15 && this.stage < 4) {
      this.setStage(4, 'FIND THE STAIRS THAT DO NOT MEET.', 'Two landings, one impossible gap. Look for a higher point of view.');
      this.ui.toast('THE CORRIDOR SMELLS OF OLD CARPET.', 3600);
    }
    if (p.x > 12.75 && this.stage >= 4 && this.stage < 5) {
      this.setStage(5, 'CHANGE YOUR HEIGHT. CHANGE THE VIEW.', 'The crate is not furniture. Push it to the observation platform and climb.');
      this.ui.toast('SOMETHING IN HERE IS WAITING TO BE LOOKED AT.', 4200);
    }
    if (this.level.bridgeFormed && this.stage < 6) {
      this.setStage(7, 'THE IMPOSSIBLE BRIDGE IS REAL.', 'Climb to the red door.');
    }
    if (this.level.bridgeFormed && p.x > 23.0 && p.y > 4.2) {
      if (this.stage < 7) this.setStage(7);
      if (this.stage < 8) {
        this.setStage(8, 'THE EXIT.', 'Open it.');
        this.ui.toast('THE DOOR WAS ALWAYS UP HERE.', 3600);
      }
    }
  }

  private updateHints() {
    if (this.elapsed < this.hintAt || this.hintCount >= 3) return;
    if (this.portalCinematic || this.developing > 0 || this.cameraMode) {
      this.hintAt = this.elapsed + 25;
      return;
    }
    const hints: Record<number, string> = {
      0: 'THE DESK LAMP IS ON. SOMETHING WAS LEFT BESIDE IT.',
      1: 'PRESS E TO RAISE THE CAMERA. THE MIRROR IS ON THE NORTH WALL.',
      2: 'THE MARKED WALL IS BESIDE THE EXIT SIGN. AIM AT THE TAPE AND PRESS G.',
      3: 'THE PHOTOGRAPH MADE A DOOR. WALK EAST.',
      4: 'THE CORRIDOR ENDS IN A ROOM WITH TWO STAIRCASES THAT REFUSE TO MEET.',
      5: 'PUSH THE CRATE TO THE OBSERVATION PLATFORM. JUMP ON IT, THEN ONTO THE PLATFORM.',
      6: 'STAND AT THE TRIPOD ON THE PLATFORM. PRESS LMB TO LOOK THROUGH IT.',
      7: 'THE BRIDGE CONNECTS THE TWO LANDINGS. CLIMB THE SECOND FLIGHT.',
      8: 'THE RED DOOR IS OPEN. STEP INTO THE WHITE.',
    };
    const h = hints[this.stage];
    if (h) {
      this.ui.toast(h, 6200);
      this.hintCount++;
      this.hintAt = this.elapsed + 48;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  sight                                                             */
  /* ------------------------------------------------------------------ */

  private canUseSight() {
    const feet = this.player.feet;
    const anchor = this.level.sightAnchor;
    return this.player.grounded && feet.y >= anchor.y - 0.08 &&
      feet.z >= anchor.z - 0.65 &&
      Math.hypot(feet.x - anchor.x, feet.z - anchor.z) < 1.5;
  }

  private trySight() {
    if (this.level.bridgeFormed) {
      this.ui.toast('THE ROOM HAS ALREADY AGREED.', 2400);
      return;
    }
    if (!this.canUseSight()) {
      this.audio.error();
      this.ui.toast('THE SIGHT IS TOO HIGH. FIND SOMETHING TO STAND ON.', 3800);
      return;
    }
    this.enterSight();
  }

  private enterSight() {
    if (this.sightActive) return;
    this.setStage(6);
    this.photos.clearPreview();
    this.sightActive = true;
    this.sightAlign = 0;
    this.sightT = 0;
    this.sightTick = 0;
    this.sightLocked = false;
    this.sightExit = 0;
    this.sightOffset.set(-0.34, 0.12);
    this.sightRight.subVectors(this.level.sightTarget, this.level.sightPos)
      .cross(THREE.Object3D.DEFAULT_UP).normalize();
    this.player.freeze(true);
    this.player.setMode('sight');
    this.ui.setMode('sight');
    this.ui.showScope(true);
    this.ui.setPrompt(null);
    this.ui.setScope(1, 0, false);
    this.ui.setScopeFoot(this.ui.isTouch ? 'DRAG TO OVERLAP THE MARKERS' : 'MOVE THE MOUSE TO OVERLAP THE MARKERS');
    this.audio.sightStart();
  }

  private updateSight(dt: number) {
    this.sightT += dt;
    const cam = this.camera;
    if (!this.sightLocked) {
      const x = this.input.lookX * 0.003 + this.input.right * dt * 0.38;
      const y = -this.input.lookY * 0.003 + this.input.forward * dt * 0.28;
      this.sightOffset.x = THREE.MathUtils.clamp(this.sightOffset.x + x, -0.6, 0.6);
      this.sightOffset.y = THREE.MathUtils.clamp(this.sightOffset.y + y, -0.3, 0.3);
    }
    cam.position.copy(this.level.sightPos).addScaledVector(this.sightRight, this.sightOffset.x);
    cam.position.y += this.sightOffset.y;
    const fov = THREE.MathUtils.lerp(38, 31, clamp01(this.sightT / 1.2));
    cam.fov = fov;
    cam.lookAt(this.level.sightTarget);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    this.level.markerTips[0].getWorldPosition(this.sightNearMark);
    this.level.markerTips[1].getWorldPosition(this.sightFarMark);
    this.sightNearMark.project(cam);
    this.sightFarMark.project(cam);
    const a = this.sightNearMark;
    const b = this.sightFarMark;
    const offset = Math.hypot((a.x - b.x) * cam.aspect, a.y - b.y);
    const aligned = offset < 0.025;
    if (aligned) {
      this.sightAlign = Math.min(1, this.sightAlign + dt / 2.25);
    } else {
      this.sightAlign = Math.max(0, this.sightAlign - dt * 0.6);
    }
    this.sightTick -= dt;
    if (this.sightTick <= 0 && !this.sightLocked) {
      this.sightTick = 0.42;
      this.audio.alignTick(this.sightAlign);
    }
    this.ui.setScope(offset, this.sightAlign, aligned && this.sightAlign > 0.99);
    this.ui.setScopeMarkers(a, b);
    if (!this.sightLocked) {
      this.ui.setScopeFoot(aligned ? 'HOLD THIS VIEW' :
        this.ui.isTouch ? 'DRAG TO OVERLAP THE MARKERS' : 'MOVE THE MOUSE TO OVERLAP THE MARKERS');
    }

    if (this.sightAlign >= 1 && !this.sightLocked) {
      this.sightLocked = true;
      this.level.formBridge();
      this.audio.bridge();
      this.audio.alignTick(1);
      this.ui.setScopeFramed(true);
      this.ui.setScopeFoot('THE ROOM AGREES. THE BRIDGE EXISTS.');
      this.shake = 0.7;
      this.setStage(7, 'THE IMPOSSIBLE BRIDGE IS REAL.', 'Climb to the red door.');
      this.ui.toast('TWO STAIRCASES. ONE LANDING. THE BRIDGE REMEMBERS.', 5200);
      this.sightExit = 2.1;
    }

    if (this.sightExit > 0) {
      this.sightExit -= dt;
      if (this.sightExit <= 0) this.exitSight();
    }

    if (this.input.pressed.has('Escape')) this.exitSight();
  }

  private exitSight() {
    if (!this.sightActive) return;
    this.sightActive = false;
    this.player.setMode('third');
    this.player.freeze(false);
    this.ui.showScope(false);
    this.ui.setMode('explore');
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.audio.ui();
  }

  private openExit() {
    if (!this.level.bridgeFormed) {
      this.audio.error();
      this.ui.toast('NOT YET. THE STAIRS HAVE NOT AGREED.', 3000);
      return;
    }
    if (this.level.exitOpened) return;
    this.level.openExit();
    this.audio.door();
    this.setStage(9, 'STEP INTO THE WHITE.', 'The room is done with you.');
    this.ui.toast('THE EXIT IS WHITE. IT HAS NO DEPTH.', 4600);
    const exit = this.level.getInteractable('exit');
    if (exit) exit.enabled = false;
  }

  /* ------------------------------------------------------------------ */
  /*  ending                                                            */
  /* ------------------------------------------------------------------ */

  private checkEndingTrigger() {
    if (this.state !== 'playing' || !this.level.exitOpened) return;
    const p = this.player.body.position;
    if (p.x > 24.9 && p.y > 4.2) {
      this.startEnding();
    }
  }

  private startEnding() {
    if (this.endingStarted) return;
    this.endingStarted = true;
    this.state = 'ending';
    this.input.exitPointerLock();
    this.photos.clearPreview();
    this.endingT = 0;
    this.player.freeze(true);
    this.player.setMode('cinematic');
    this.player.mesh.visible = false;
    this.ui.setMode('ending');
    this.ui.hideHud();
    this.ui.setPrompt(null);
    document.getElementById('mobile')?.classList.add('is-hidden');
    this.audio.ending();
    this.endingStart.copy(this.camera.position);
    this.shake = 0;
    this.spawnEndingPhotos();
  }

  private spawnEndingPhotos() {
    const items = this.photos.items.slice(0, 9);
    const positions = [
      [25.3, 6.5, -0.9],
      [25.8, 5.3, -2.2],
      [26.3, 6.6, -1.2],
      [26.7, 5.1, -2.5],
      [25.1, 5.6, -2.6],
      [26.5, 6.1, 0.1],
      [27.0, 5.8, -1.7],
      [25.6, 6.8, -1.7],
      [26.9, 6.9, -0.7],
    ];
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
      const [x, y, z] = positions[i % positions.length];
      mesh.position.set(x, y, z);
      mesh.rotation.set(Math.random() * 0.8 - 0.4, Math.random() * 1.4 - 0.7, Math.random() * 0.5 - 0.25);
      this.level.scene.add(mesh);
      this.endingPhotos.push({ mesh, base: mesh.position.clone(), phase: Math.random() * 10 });
    }
    // a few blank polaroids for the feeling of an unfinished album
    for (let i = 0; i < 5; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.5, 0.62),
        new THREE.MeshBasicMaterial({
          color: 0xe9e0cf,
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
        }),
      );
      mesh.position.set(25.2 + Math.random() * 1.8, 5.1 + Math.random() * 1.8, -2.4 + Math.random() * 2.4);
      mesh.rotation.set(Math.random(), Math.random(), Math.random());
      this.level.scene.add(mesh);
      this.endingPhotos.push({ mesh, base: mesh.position.clone(), phase: Math.random() * 10 });
    }
  }

  private updateEnding(dt: number) {
    this.endingT += dt;
    const t = this.endingT;
    const k = clamp01(t / 5.4);
    const e = 1 - Math.pow(1 - k, 2.6);
    this.level.updateExitCinematic(t, this.reducedMotion);
    // move from the threshold into the white
    const from = this.endingStart;
    this.camera.position.set(
      THREE.MathUtils.lerp(from.x, 25.6, e),
      THREE.MathUtils.lerp(from.y, 6.15, e) + (this.reducedMotion ? 0 : Math.sin(t * 0.7) * 0.03 * k),
      THREE.MathUtils.lerp(from.z, -1.55, e),
    );
    this.camera.fov = THREE.MathUtils.lerp(55, 72, e);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(27.6, 6.0, -1.55);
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
      this.ui.showEnding({
        time: this.ui.formatTime(this.elapsed),
        exposures: this.exposuresTotal,
        placed: this.photos.placedCount,
      });
    }
  }

  private endingScreenShown = false;

  /* ------------------------------------------------------------------ */
  /*  misc                                                              */
  /* ------------------------------------------------------------------ */

  private mobileAction(a: string) {
    if (this.state === 'menu') {
      if (a === 'interact') this.startGame();
      return;
    }
    if (this.state !== 'playing') return;
    if (this.sightActive) {
      if (a === 'pause') this.exitSight();
      return;
    }
    if (a !== 'pause' && (this.developing > 0 || this.capturePending > 0 || this.portalCinematic || this.loopTeleporting)) return;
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

  /* expose a small debug API for automated verification */
  private exposeDebug() {
    const api = {
      start: () => this.startGame(),
      info: () => ({
        state: this.state,
        stage: this.stage,
        pos: { x: this.player.body.position.x, y: this.player.body.position.y, z: this.player.body.position.z },
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        hasCamera: this.photos.hasCamera,
        cameraMode: this.cameraMode,
        inventory: this.photos.items.map((i) => ({ kind: i.kind, label: i.label })),
        selected: this.photos.selected,
        portalOpen: this.level.portalOpen,
        bridgeFormed: this.level.bridgeFormed,
        exitOpened: this.level.exitOpened,
        sightActive: this.sightActive,
        sightAlign: this.sightAlign,
        exposures: this.exposuresTotal,
        placed: this.photos.placedCount,
        placement: this.photos.placement
          ? { special: this.photos.placement.special }
          : null,
      }),
      teleport: (x: number, y: number, z: number, yaw?: number, pitch?: number) => {
        this.player.teleport(x, y, z, yaw);
        if (pitch !== undefined) this.player.pitch = pitch;
      },
      look: (yaw: number, pitch: number) => {
        this.player.yaw = yaw;
        this.player.pitch = pitch;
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
      camera: (on: boolean) => {
        if (on) this.enterViewfinder();
        else this.exitViewfinder();
      },
      shoot: () => this.capturePhoto(),
      place: () => this.placePhoto(),
      interact: () => this.onPrimary(),
      takeCamera: () => this.takeCamera(),
      openPortal: () => {
        this.level.openPortal();
        this.setStage(3);
        this.photos.placement = null;
      },
      sight: () => this.enterSight(),
      formBridge: () => {
        this.level.formBridge();
        this.setStage(7);
      },
      openExit: () => {
        this.level.openExit();
        this.level.setExitEnabled(true);
        this.setStage(9);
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
      forceSightResult: () => {
        this.level.formBridge();
        this.setStage(7);
        this.photos.placement = null;
      },
      audio: this.audio,
      level: this.level,
      player: this.player,
      photos: this.photos,
      ui: this.ui,
    };
    (window as unknown as { __liminal: typeof api }).__liminal = api;
  }
}
