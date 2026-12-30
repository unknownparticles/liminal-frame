/**
 * LIMINAL FRAME v5 — 7-Level Chroma Awards S2 Edition
 * - Fixed First-Person Camera throughout all 7 levels
 * - Viewfinder-style RMB Photo Aiming + LMB Develop with gentle Auto-Snap (0 clipping)
 * - Monument Valley Rotating Cranks, Perspective Eye-Tile Mirage Baking, Sky-Cut Scalpel, Recursive Photos
 * - Bilingual Objective & 3-Tier Progressive Hints (H), Level Select + localStorage Save
 * - SHUTTER Snarky In-World Narrator Companion with per-level lines & Tone.js voice blips
 */
import * as THREE from './vendor/three.module.js';
import { PALETTE } from './palette.js';
import { sound } from './audio.js';
import { VFXManager } from './vfx.js';
import {
  buildFrustumPlanes,
  subtractFrustumFromMesh,
  captureInsideFrustum,
  buildStampedGroup,
  checkStampOverlap,
} from './frustum-csg.js';
import { buildPostcardPickup, buildViewmodel, matteMat } from './geometry.js';
import { PhysicsSystem, movePlayerCapsule, sampleGroundY } from './physics.js';
import { RewindSystem } from './rewind.js';
import { SnarkyNarrator } from './narrator.js';
import { LEVELS } from './levels.js';

// ============================================================================
// DOM REFS
// ============================================================================
const canvas = document.getElementById('game');
const elFlash = document.getElementById('flash');
const elRewindFx = document.getElementById('rewind-fx');
const elReticle = document.getElementById('reticle');
const elHudLvlNum = document.getElementById('hud-lvl-num');
const elPillCamera = document.getElementById('pill-camera');
const elPaperCount = document.getElementById('paper-count');
const elPillPaper = document.getElementById('pill-paper');
const elPillRelic = document.getElementById('pill-relic');
const elRelicCount = document.getElementById('relic-count');
const elObjPill = document.getElementById('objective-pill');
const elObjEn = document.getElementById('obj-en');
const elObjZh = document.getElementById('obj-zh');
const elPrompt = document.getElementById('prompt-badge');
const elPromptKey = document.getElementById('prompt-key');
const elPromptEn = document.getElementById('prompt-en');
const elPromptZh = document.getElementById('prompt-zh');
const elRewindBadge = document.getElementById('rewind-badge');
const elViewfinder = document.getElementById('viewfinder');
const elPhotoAim = document.getElementById('photo-aim-frame');
const elPaImg = document.getElementById('pa-img');
const elPaStatus = document.getElementById('pa-status');
const elTitleOverlay = document.getElementById('title-overlay');
const elIntroTag = document.getElementById('intro-tag');
const elIntroTitle = document.getElementById('intro-title');
const elIntroSub = document.getElementById('intro-sub');
const elEndOverlay = document.getElementById('end-overlay');
const elEndTag = document.getElementById('end-tag');
const elEndTitle = document.getElementById('end-title');
const elEndTeaser = document.getElementById('end-teaser');
const elTeaserName = document.getElementById('teaser-name');
const elTeaserLine = document.getElementById('teaser-line');
const elBtnNext = document.getElementById('btn-next');
const elBtnReplay = document.getElementById('btn-replay');
const elBtnEndLevels = document.getElementById('btn-end-levels');
const elBtnMute = document.getElementById('btn-mute');
const elBtnLang = document.getElementById('btn-lang');
const elBtnHint = document.getElementById('btn-hint');
const elHintCard = document.getElementById('hint-card');
const elHintTierLbl = document.getElementById('hint-tier-lbl');
const elHintEn = document.getElementById('hint-en');
const elHintZh = document.getElementById('hint-zh');
const elBtnLevels = document.getElementById('btn-levels');
const elLevelDrawer = document.getElementById('level-drawer');
const elLevelList = document.getElementById('level-list');
const elBtnDrawerClose = document.getElementById('btn-drawer-close');
const elNarBubble = document.getElementById('narrator-bubble');
const elNarEn = document.getElementById('nar-en');
const elNarZh = document.getElementById('nar-zh');
const elBootLoader = document.getElementById('boot-loader');
const elBootFill = document.getElementById('boot-fill');
const elBootStatus = document.getElementById('boot-status');
const elRetryFlash = document.getElementById('retry-flash');
const elRetryToast = document.getElementById('retry-toast');
const elPlNotice = document.getElementById('pl-notice');
const elHudGhost = document.getElementById('hud-ghost');
const elGhostDelta = document.getElementById('ghost-delta');
const elGhostPb = document.getElementById('ghost-pb');
const elVistaBanner = document.getElementById('vista-banner');
const elVistaTitle = document.getElementById('vista-title');
const elVistaSub = document.getElementById('vista-sub');
const elControlsCard = document.getElementById('controls-card');
const elBtnCcClose = document.getElementById('btn-cc-close');
const elBtnCcShow = document.getElementById('btn-cc-show');
const elBtnPlay = document.getElementById('btn-play');
const elBtnContinue = document.getElementById('btn-continue');
const elBtnContinueLbl = document.getElementById('btn-continue-lbl');
const elBtnTitleLevels = document.getElementById('btn-title-levels');
const elBtnTitleLang = document.getElementById('btn-title-lang');
const elMobileNotice = document.getElementById('mobile-notice');
const elBtnMobileCopy = document.getElementById('btn-mobile-copy');
const elBtnMobileAnyway = document.getElementById('btn-mobile-anyway');
const elEndNewBest = document.getElementById('end-new-best');
const elStatBest = document.getElementById('stat-best');

function setBootProgress(pct, msg) {
  if (elBootFill) elBootFill.style.width = pct + '%';
  if (elBootStatus && msg) elBootStatus.textContent = msg;
}
setBootProgress(48, 'Building sunlit islands…');

// ============================================================================
// PROGRESS STORAGE (localStorage)
// ============================================================================
const STORAGE_KEY = 'liminal_frame_v5_progress';
function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { completed: {}, ghosts: {}, controlsDismissed: false, lastLevelIdx: 0, ...parsed };
    }
  } catch (_) {}
  return { completed: {}, ghosts: {}, controlsDismissed: false, lastLevelIdx: 0 };
}
function saveProgress(prog) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prog)); } catch (_) {}
}
const progress = loadProgress();

// ============================================================================
// RENDERER, SCENE, SKY & LIGHTING
// ============================================================================
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = PALETTE.exposure;
renderer.autoClear = false;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.fog, PALETTE.fogNear, PALETTE.fogFar);
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.06, 220);

const skyGeo = new THREE.SphereGeometry(160, 24, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uTop: { value: new THREE.Color(PALETTE.skyTop) },
    uHor: { value: new THREE.Color(PALETTE.skyHorizon) },
    uBot: { value: new THREE.Color(PALETTE.skyBottom) },
  },
  vertexShader: `
    varying vec3 vWorldPos;
    void main() {
      vWorldPos = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 uTop;
    uniform vec3 uHor;
    uniform vec3 uBot;
    varying vec3 vWorldPos;
    void main() {
      float h = normalize(vWorldPos).y;
      vec3 col = h >= 0.0 ? mix(uHor, uTop, pow(h, 0.62)) : mix(uHor, uBot, pow(-h, 0.55));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const skyDome = new THREE.Mesh(skyGeo, skyMat);
scene.add(skyDome);

scene.add(new THREE.HemisphereLight(PALETTE.hemiSky, PALETTE.hemiGround, 0.92));
const sunLight = new THREE.DirectionalLight(PALETTE.sunColor, 1.18);
sunLight.position.set(28, 46, 24);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 140;
sunLight.shadow.camera.left = -46;
sunLight.shadow.camera.right = 46;
sunLight.shadow.camera.top = 46;
sunLight.shadow.camera.bottom = -46;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0xd8e6f4, 0.34);
fillLight.position.set(-24, 18, -32);
scene.add(fillLight);

// First-Person Viewmodel Scene
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.02, 10);
vmScene.add(new THREE.HemisphereLight(0xf6f8fb, 0xd8cfc0, 1.25));
const vmSun = new THREE.DirectionalLight(0xfff6e5, 0.95);
vmSun.position.set(2, 4, 3);
vmScene.add(vmSun);
const viewmodel = buildViewmodel();
vmScene.add(viewmodel.root);

// ============================================================================
// CORE SYSTEMS & STATE
// ============================================================================
let physics = new PhysicsSystem(scene);
const vfx = new VFXManager(scene);
const rewind = new RewindSystem(90);
const narrator = new SnarkyNarrator(scene, {
  bubble: elNarBubble,
  en: elNarEn,
  zh: elNarZh,
});

const PHOTO_FOV = 56;
const PHOTO_ASPECT = 4 / 3;
const PHOTO_NEAR = 0.5;
const PHOTO_FAR = 11.5;

let currentLevelIdx = 0;
let currentDef = LEVELS[0];
let level = null;
let targetGuides = [];

// ---- v7: Quiet Vista Spots (Tension & Release) ----
const VISTA_SPOTS = {
  1: { x: -4.6, y: 0, z: -18.5, rotY: Math.PI / 2, title: 'BREEZE TERRACE', titleZh: '微风露台', sub: 'Take a breath and watch the distant windmill turn.', subZh: '歇口气，看看远处转动的风车。' },
  2: { x: -5.6, y: 0, z: -21.0, rotY: Math.PI / 2, title: 'SUNKEN ROTUNDA', titleZh: '下沉回廊', sub: 'Quiet sunlight pooling over the endless arches.', subZh: '柔和日光静静洒在无尽拱廊之上。' },
  3: { x: -5.6, y: 0, z: -19.5, rotY: Math.PI / 2, title: 'CLOCKWORK OVERLOOK', titleZh: '钟亭远眺', sub: 'Step back from the gears and enjoy the cloud sea.', subZh: '暂别机关齿轮，望一眼漂浮云海。' },
  4: { x: 6.0, y: 3.4, z: -22.5, rotY: -Math.PI / 2, title: 'STILL WATERS LEDGE', titleZh: '静水露台', sub: 'Warm tile, open sky, and no rush at all.', subZh: '暖色瓷砖与晴朗天空，不必匆忙。' },
  5: { x: 5.2, y: 5.2, z: -33.5, rotY: -Math.PI / 2, title: 'BELFRY BALCONY', titleZh: '钟楼观云', sub: 'High above the clouds — catch your breath before the spire.', subZh: '身处云海之上，登顶前先深呼吸一下。' },
  6: { x: -5.2, y: 0, z: -25.5, rotY: Math.PI / 2, title: 'THRESHOLD EDGE', titleZh: '云海门廊', sub: 'Listen to the wind chime at the edge of the sky.', subZh: '听一听天际边轻响的风铃。' },
  7: { x: 4.8, y: 3.4, z: -52.0, rotY: -Math.PI / 2, title: 'HORIZON SANCTUARY', titleZh: '地平线观台', sub: 'Every island behind you, one last doorway ahead.', subZh: '回望走过的群岛，前方即是最后一扇门。' },
};

let vistaGroup = null;
let activeVista = null;
let inCalmVista = false;

function clearVistaSpot() {
  if (vistaGroup) { scene.remove(vistaGroup); vistaGroup = null; }
  activeVista = null;
  if (inCalmVista) {
    inCalmVista = false;
    sound.setCalmMode(false);
    if (elVistaBanner) elVistaBanner.classList.add('hidden');
  }
}

function buildVistaSpot(levelId) {
  clearVistaSpot();
  const sp = VISTA_SPOTS[levelId];
  if (!sp) return;
  activeVista = sp;
  const g = new THREE.Group();
  g.position.set(sp.x, sp.y, sp.z);
  g.rotation.y = sp.rotY;

  const woodMat = matteMat(0xd9b38c, 0.85);
  const legMat = matteMat(0x526173, 0.78);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.46), woodMat);
  seat.position.set(0, 0.46, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.34, 0.08), woodMat);
  back.position.set(0, 0.72, -0.2);
  back.rotation.x = -0.15;
  back.castShadow = true;
  g.add(back);
  for (const lx of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.4), legMat);
    leg.position.set(lx, 0.22, 0);
    g.add(leg);
  }
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.05, 8), legMat);
  post.position.set(0.95, 1.02, -0.1);
  g.add(post);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.04), legMat);
  arm.position.set(0.75, 2.02, -0.1);
  g.add(arm);
  const chime = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffc857, emissiveIntensity: 0.45, roughness: 0.35 })
  );
  chime.position.set(0.56, 1.78, -0.1);
  g.userData.chime = chime;
  g.add(chime);

  scene.add(g);
  vistaGroup = g;
}

// ---- v7: Race Your Best Ghost ----
let ghostMesh = null;
let bestGhostTrack = null;
let bestTimeExact = null;

function clearGhostMesh() {
  if (ghostMesh) { scene.remove(ghostMesh); ghostMesh = null; }
}

function buildGhostRunnerMesh() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x6ee6ff,
    emissive: 0x35b8e8,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    roughness: 0.3,
  });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.72, 6, 12), bodyMat);
  body.position.y = 0.88;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), bodyMat);
  head.position.y = 1.62;
  g.add(head);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.42, 20),
    new THREE.MeshBasicMaterial({ color: 0x9cf2ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(ring);
  g.visible = false;
  scene.add(g);
  return g;
}

function initGhostForLevel(levelId) {
  clearGhostMesh();
  const rec = progress.completed[levelId];
  const track = progress.ghosts?.[levelId];
  bestTimeExact = rec?.bestTimeExact ?? rec?.bestTimeSec ?? null;
  bestGhostTrack = Array.isArray(track) && track.length >= 2 ? track : null;
  if (bestGhostTrack) {
    ghostMesh = buildGhostRunnerMesh();
  }
  if (elHudGhost) {
    if (bestTimeExact != null) {
      elHudGhost.classList.remove('hidden');
      elGhostPb.textContent = 'PB ' + formatTimeShort(bestTimeExact);
      elGhostDelta.textContent = '00:00.0';
      elHudGhost.classList.remove('ahead', 'behind');
    } else {
      elHudGhost.classList.add('hidden');
    }
  }
}

function formatTimeShort(sec) {
  const s = Math.max(0, sec);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(Math.floor(s % 60)).padStart(2, '0');
  const tenths = Math.floor((s * 10) % 10);
  return `${mm}:${ss}.${tenths}`;
}

// ---- v7: Live In-Engine Attract Scene (Photo-Developing-Into-Terrain Loop) ----
let attractPhase = 0;
const attractGroup = new THREE.Group();
const attractPolaroid = new THREE.Mesh(
  new THREE.BoxGeometry(0.62, 0.50, 0.014),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, depthTest: false })
);
const attractInner = new THREE.Mesh(
  new THREE.PlaneGeometry(0.54, 0.36),
  new THREE.MeshBasicMaterial({ color: 0x7bc4f2, transparent: true, opacity: 0.0, depthTest: false })
);
attractInner.position.set(0, 0.03, 0.01);
attractPolaroid.add(attractInner);
const attractBridgeWire = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(2.6, 0.45, 5.2)),
  new THREE.LineBasicMaterial({ color: 0x7cf2ff, transparent: true, opacity: 0.0, depthWrite: false })
);
attractGroup.add(attractBridgeWire);
scene.add(attractGroup);
vmScene.add(attractPolaroid);
attractPolaroid.visible = false;
attractBridgeWire.visible = false;

const state = {
  scene,
  started: false,
  completed: false,
  startTimeMs: 0,
  elapsedSec: 0,
  stuckTimer: 0,
  hintTier: 0, // 0 = hidden, 1..3 = active tier
  playerPos: new THREE.Vector3(),
  playerVel: new THREE.Vector3(),
  eyeHeight: 1.65,
  yaw: 0,
  pitch: 0,
  onGround: true,

  hasCamera: false,
  paper: 0,
  temporalPaper: 0,
  paperUsed: 0,
  aiming: false,
  photoAiming: false,
  heldPhoto: null,
  collectibleTaken: false,
  collectibleObj: null,

  flags: {},
  pickups: [],
  cranks: [],
  mirages: [],
  activePortals: [],
  portalCooldown: 0,
  placedGroups: [],
  capMeshes: [],
  cuttableMeshes: [],
  uncuttableMeshes: [],
  walkableMeshes: [],
  blockingMeshes: [],
  capturableMeshes: [],

  hitstop: 0,
  camKick: 0,
  camDip: 0,
  camShake: 0,
  devAnim: 0,
  developPulse: 0,
  developingAnims: [],
  rewinding: false,
  rewindAccum: 0,
  autoRewindTimer: 0,
  showRewindHint: false,
  anchorOutline: null,
  anchorOk: true,
  bobPhase: 0,
  safePosHistory: [],
  runSamples: [],
  ghostSampleAccum: 0,
  retryToastTimer: 0,
  isDraggingLook: false,
  lastDragX: 0,
  lastDragY: 0,
};

function rebuildMeshLists() {
  state.cuttableMeshes.length = 0;
  state.uncuttableMeshes.length = 0;
  state.walkableMeshes.length = 0;
  state.blockingMeshes.length = 0;
  state.capturableMeshes.length = 0;

  const collect = (obj) => {
    if (!obj) return;
    obj.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      if (m.userData.cuttable) state.cuttableMeshes.push(m);
      if (m.userData.uncuttable) state.uncuttableMeshes.push(m);
      if (m.userData.walkable) state.walkableMeshes.push(m);
      if (m.userData.blocking) state.blockingMeshes.push(m);
      if (m.userData.capturable) state.capturableMeshes.push(m);
    });
  };
  if (level) collect(level.root);
  for (const grp of state.placedGroups) collect(grp);
}

// ============================================================================
// REAL SNAPSHOT RENDERER
// ============================================================================
const snapRT = new THREE.WebGLRenderTarget(320, 240);
const snapCanvas = document.createElement('canvas');
snapCanvas.width = 320; snapCanvas.height = 240;
const snapCtx = snapCanvas.getContext('2d');
const snapBuf = new Uint8Array(320 * 240 * 4);

function renderSnapshotFromCamera(cam) {
  const prevTarget = renderer.getRenderTarget();
  const prevNarVis = narrator.mesh.visible;
  narrator.mesh.visible = false;

  skyDome.position.copy(cam.getWorldPosition(new THREE.Vector3()));
  skyDome.scale.setScalar(8 / 160);
  skyDome.updateMatrixWorld(true);
  renderer.setRenderTarget(snapRT);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.readRenderTargetPixels(snapRT, 0, 0, 320, 240, snapBuf);
  renderer.setRenderTarget(prevTarget);
  skyDome.scale.setScalar(1);
  skyDome.position.copy(camera.position);
  skyDome.updateMatrixWorld(true);
  narrator.mesh.visible = prevNarVis;

  const imgData = snapCtx.createImageData(320, 240);
  for (let y = 0; y < 240; y++) {
    const srcRow = (239 - y) * 320 * 4;
    const dstRow = y * 320 * 4;
    for (let x = 0; x < 320; x++) {
      const i = srcRow + x * 4, o = dstRow + x * 4;
      const r = snapBuf[i] / 255, g = snapBuf[i + 1] / 255, b = snapBuf[i + 2] / 255;
      const e = renderer.toneMappingExposure / 0.6;
      const ar = 0.59719 * r * e + 0.35458 * g * e + 0.04823 * b * e;
      const ag = 0.07600 * r * e + 0.90834 * g * e + 0.01566 * b * e;
      const ab = 0.02840 * r * e + 0.13383 * g * e + 0.83777 * b * e;
      const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
      const fr = fit(ar), fg = fit(ag), fb = fit(ab);
      const vals = [
        1.60475 * fr - 0.53108 * fg - 0.07367 * fb,
        -0.10208 * fr + 1.10813 * fg - 0.00605 * fb,
        -0.00327 * fr - 0.07276 * fg + 1.07602 * fb,
      ];
      for (let k = 0; k < 3; k++) {
        const v = Math.max(0, Math.min(1, vals[k]));
        const enc = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
        imgData.data[o + k] = Math.round(enc * 255);
      }
      imgData.data[o + 3] = 255;
    }
  }
  snapCtx.putImageData(imgData, 0, 0);
  const dataUrl = snapCanvas.toDataURL('image/png');
  const tex = new THREE.CanvasTexture(snapCanvas.cloneNode(true));
  const c2 = tex.image;
  c2.getContext('2d').drawImage(snapCanvas, 0, 0);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { dataUrl, texture: tex };
}

function initWorldPostcards() {
  for (const spec of (level.postcardSpecs || [])) {
    const capCam = new THREE.PerspectiveCamera(PHOTO_FOV, PHOTO_ASPECT, PHOTO_NEAR, PHOTO_FAR);
    capCam.position.copy(spec.captureCamPos);
    capCam.lookAt(spec.captureLookAt);
    capCam.updateMatrixWorld(true);

    const snap = renderSnapshotFromCamera(capCam);
    const sourceMeshes = [];
    spec.sourceGroup.traverse((m) => { if (m.isMesh) sourceMeshes.push(m); });
    const { planes } = buildFrustumPlanes(capCam.matrixWorld, 88, PHOTO_ASPECT, 0.4, 12.5);
    const inv = capCam.matrixWorld.clone().invert();
    const chunks = captureInsideFrustum(sourceMeshes, planes, inv);

    const cardObj = buildPostcardPickup(spec.pickupPos.x, spec.pickupPos.y, spec.pickupPos.z, snap.texture);
    level.root.add(cardObj);

    state.pickups.push({
      id: spec.id,
      type: 'postcard',
      pos: spec.pickupPos.clone().add(new THREE.Vector3(0, 0.55, 0)),
      visual: cardObj.userData.pickupVisual,
      taken: false,
      photoData: {
        chunks,
        isSkyCutter: false,
        dataUrl: snap.dataUrl,
        texture: snap.texture,
        rotQuarter: 0,
        tag: spec.id,
      },
    });
  }
}

// ============================================================================
// LEVEL LOADING & CLEAN TEARDOWN
// ============================================================================
function clearTargetGuides() {
  for (const g of targetGuides) scene.remove(g.lines);
  targetGuides = [];
}

function buildTargetGuides(specs = []) {
  clearTargetGuides();
  for (const sp of specs) {
    const sw = sp.size ? sp.size[0] : (sp.w || 3.0);
    const sh = sp.size ? sp.size[1] : (sp.h || 1.0);
    const sd = sp.size ? sp.size[2] : (sp.d || 5.0);
    const px = sp.pos ? sp.pos[0] : (sp.x || 0);
    const py = sp.pos ? sp.pos[1] : (sp.y || 0);
    const pz = sp.pos ? sp.pos[2] : (sp.z || 0);
    const mat = new THREE.LineBasicMaterial({
      color: sp.color || PALETTE.accentGold,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sw, sh, sd)), mat);
    lines.position.set(px, py, pz);
    lines.visible = false;
    scene.add(lines);
    targetGuides.push({ spec: sp, lines, mat });
  }
}

function loadLevel(idx, autoStart = false) {
  currentLevelIdx = Math.max(0, Math.min(LEVELS.length - 1, idx));
  currentDef = LEVELS[currentLevelIdx];

  // Clean up previous level objects
  if (level?.root) scene.remove(level.root);
  for (const g of state.placedGroups) scene.remove(g);
  for (const c of state.capMeshes) { scene.remove(c); c.geometry?.dispose(); }
  clearAnchorOutline();
  clearTargetGuides();

  // Reset physics debris & world
  if (physics?.debris) {
    for (const d of physics.debris) scene.remove(d.mesh);
  }
  physics = new PhysicsSystem(scene);
  rewind.clear();

  level = currentDef.build(scene, physics);

  state.started = !!autoStart;
  state.completed = false;
  state.elapsedSec = 0;
  state.stuckTimer = 0;
  state.hintTier = 0;
  state.playerPos.copy(level.spawnPos);
  state.playerVel.set(0, 0, 0);
  state.yaw = level.spawnYaw || 0;
  state.pitch = level.spawnPitch || 0.02;
  state.onGround = true;
  state.hasCamera = false;
  state.paper = 0;
  state.temporalPaper = 0;
  state.paperUsed = 0;
  state.aiming = false;
  state.photoAiming = false;
  state.heldPhoto = null;
  state.collectibleTaken = false;
  state.collectibleObj = level.animated.collectible || null;
  state.flags = {};
  state.pickups = level.pickups || [];
  state.cranks = level.cranks || [];
  state.mirages = level.mirages || [];
  state.activePortals = [];
  state.portalCooldown = 0;
  state.placedGroups = [];
  state.capMeshes = [];
  state.developingAnims = [];
  state.rewinding = false;
  state.autoRewindTimer = 0;
  state.showRewindHint = false;
  state.safePosHistory = [level.spawnPos.clone()];
  state.runSamples = [{ t: 0, x: +level.spawnPos.x.toFixed(2), y: +level.spawnPos.y.toFixed(2), z: +level.spawnPos.z.toFixed(2), yaw: +(level.spawnYaw || 0).toFixed(2) }];
  state.ghostSampleAccum = 0;
  state.retryToastTimer = 0;
  if (elRetryToast) elRetryToast.classList.add('hidden');

  rebuildMeshLists();
  initWorldPostcards();
  buildTargetGuides(level.targetGuideSpecs || []);
  buildVistaSpot(currentDef.id);
  initGhostForLevel(currentDef.id);
  rewind.capture(state, true);

  sound.setLevelTheme(currentLevelIdx);
  narrator.setLevelLines(currentDef.narratorLines || {});
  narrator.currentPos.set(state.playerPos.x - 1.9, state.playerPos.y + 1.85, state.playerPos.z - 1.8);
  narrator.mesh.position.copy(narrator.currentPos);
  elNarBubble.classList.add('hidden');
  elHintCard.classList.add('hidden');
  elBtnHint.classList.remove('pulse-hint');
  elEndOverlay.classList.add('hidden');
  elLevelDrawer.classList.add('hidden');

  // Update Intro Overlay & HUD
  elHudLvlNum.textContent = `L${currentDef.num}`;
  elTitleOverlay.classList.toggle('hidden', !!autoStart);
  syncContinueButton();
  syncControlsCardVisibility();

  progress.lastLevelIdx = currentLevelIdx;
  saveProgress(progress);

  if (autoStart) {
    state.startTimeMs = performance.now();
    attractPolaroid.visible = false;
    attractBridgeWire.visible = false;
    narrator.say('start', { force: true, duration: 5.5 });
  }
  updateHUD();
  renderLevelDrawer();
}

// ============================================================================
// PLACEMENT MATRIX + GENTLE AUTO-SNAP (0 CLIPPING GUARANTEED!)
// ============================================================================
function buildPoseMatrix(pos, yaw, pitch, rotQuarter = 0) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  if (rotQuarter) {
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), (rotQuarter * Math.PI) / 2));
  }
  const eye = new THREE.Vector3(pos.x, pos.y + state.eyeHeight, pos.z);
  m.compose(eye, q, new THREE.Vector3(1, 1, 1));
  return m;
}

function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function resolvePlacementMatrix(photo) {
  const rotQuarter = photo.rotQuarter || 0;
  const allowPitch = !!photo.isSkyCutter;
  const rawMat = buildPoseMatrix(state.playerPos, state.yaw, allowPitch ? state.pitch : 0, rotQuarter);

  if (photo.isSkyCutter) return { matrix: rawMat, ok: true, snappedId: null };

  const solidBoxes = getSolidBlockingBoxes();
  const rawCheck = checkStampOverlap(photo.chunks, rawMat, solidBoxes, state.playerPos);

  // Check matching snapAnchors for gentle nudge toward clean gap/terrace center!
  const anchors = level?.snapAnchors || [];
  for (const anc of anchors) {
    if (anc.matchTag && photo.tag && anc.matchTag !== photo.tag) continue;
    const dist = Math.hypot(state.playerPos.x - anc.pos.x, state.playerPos.z - anc.pos.z);
    if (dist > (anc.radius || 2.6)) continue;
    if (Math.abs(state.playerPos.y - anc.pos.y) > 1.2) continue;
    if (angleDiff(state.yaw, anc.yaw) > (anc.maxYawDiff || 0.65)) continue;

    const ancMat = buildPoseMatrix(anc.pos, anc.yaw, 0, rotQuarter);
    const ancCheck = checkStampOverlap(photo.chunks, ancMat, solidBoxes, state.playerPos);
    if (ancCheck.ok && (!rawCheck.ok || dist < 1.65)) {
      return { matrix: ancMat, ok: true, snappedId: anc.id };
    }
  }
  return { matrix: rawMat, ok: rawCheck.ok, snappedId: null };
}

function clearAnchorOutline() {
  if (state.anchorOutline) {
    scene.remove(state.anchorOutline);
    state.anchorOutline = null;
  }
}

function buildSkyCutterOutline() {
  const grp = new THREE.Group();
  const tanH = Math.tan(THREE.MathUtils.degToRad(PHOTO_FOV * 0.5));
  const dist = 4.5;
  const h = dist * tanH * 2;
  const w = h * PHOTO_ASPECT;
  const pts = [
    new THREE.Vector3(-w / 2, -h / 2, -dist), new THREE.Vector3(w / 2, -h / 2, -dist),
    new THREE.Vector3(w / 2, h / 2, -dist), new THREE.Vector3(-w / 2, h / 2, -dist),
    new THREE.Vector3(-w / 2, -h / 2, -dist),
  ];
  grp.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: PALETTE.accentCoral, transparent: true, opacity: 0.92 })
  ));
  return grp;
}

function buildFootprintOutline(chunks) {
  const box3 = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const ch of chunks) {
    const pos = ch.positions;
    for (let i = 0; i < pos.length; i += 3) {
      v.set(pos[i], pos[i + 1], pos[i + 2]);
      box3.expandByPoint(v);
    }
  }
  const grp = new THREE.Group();
  if (box3.isEmpty()) return grp;
  const sz = box3.getSize(new THREE.Vector3());
  const cen = box3.getCenter(new THREE.Vector3());
  const mat = new THREE.LineBasicMaterial({ color: PALETTE.ghostOk, transparent: true, opacity: 0.85, depthWrite: false });
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sz.x, sz.y, sz.z)), mat);
  wire.position.copy(cen);
  wire.userData.outlineMat = mat;
  grp.add(wire);
  return grp;
}

function refreshAnchorOutline() {
  clearAnchorOutline();
  if (!state.heldPhoto) return;
  state.anchorOutline = state.heldPhoto.isSkyCutter
    ? buildSkyCutterOutline()
    : buildFootprintOutline(state.heldPhoto.chunks);
  state.anchorOutline.visible = state.photoAiming;
  scene.add(state.anchorOutline);
}

function getSolidBlockingBoxes() {
  const boxes = [];
  for (const m of state.blockingMeshes) {
    if (!m.visible || !m.geometry) continue;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    if (!m.geometry.boundingBox || m.geometry.boundingBox.isEmpty()) continue;
    boxes.push(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
  }
  return boxes;
}

// ============================================================================
// CORE ACTIONS: PICKUP, CRANK, SHOOT, DEVELOP/CUT, REWIND
// ============================================================================
function findNearestPickup() {
  const eye = new THREE.Vector3(state.playerPos.x, state.playerPos.y + state.eyeHeight, state.playerPos.z);
  const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch, state.yaw, 0, 'YXZ'));
  let best = null, bestScore = Infinity;
  for (const p of state.pickups) {
    if (p.taken) continue;
    const toP = p.pos.clone().sub(eye);
    const d = toP.length();
    if (d > 3.6) continue;
    const dot = toP.normalize().dot(fwd);
    if (dot < 0.35 && d > 1.8) continue;
    const score = d - dot * 1.2;
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best;
}

function findNearestCrank() {
  const eye = new THREE.Vector3(state.playerPos.x, state.playerPos.y + state.eyeHeight, state.playerPos.z);
  let best = null, bestD = 3.2;
  for (const c of state.cranks) {
    const d = c.pos.distanceTo(eye);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function doPickup() {
  const p = findNearestPickup();
  if (!p) return false;
  if (p.type === 'postcard' && state.heldPhoto) {
    sound.playBump();
    state.camShake = 0.14;
    return false;
  }

  rewind.capture(state, true);
  p.taken = true;
  if (p.visual) p.visual.visible = false;

  if (p.type === 'camera') {
    state.hasCamera = true;
    state.paper += (p.amount || 2);
    if (p.temporalAmount) state.temporalPaper += p.temporalAmount;
    sound.playPickup(true);
    vfx.burstSparkle(p.pos, PALETTE.accentTeal, 32);
    popPill(elPillCamera);
    popPill(elPillPaper);
    narrator.say('pickup_camera');
  } else if (p.type === 'paper') {
    state.paper += (p.amount || 1);
    sound.playPickup(false);
    vfx.burstSparkle(p.pos, PALETTE.accentTeal, 20);
    popPill(elPillPaper);
    narrator.say('pickup_paper');
  } else if (p.type === 'temporal_paper') {
    state.temporalPaper += (p.amount || 1);
    sound.playPickup(true);
    vfx.burstSparkle(p.pos, PALETTE.accentGold, 28);
    popPill(elPillPaper);
    narrator.say('pickup_temporal', { force: true });
  } else if (p.type === 'postcard') {
    state.heldPhoto = { ...p.photoData, rotQuarter: 0 };
    state.photoAiming = false;
    sound.playPickup(false);
    vfx.burstSparkle(p.pos, PALETTE.accentGold, 22);
    refreshAnchorOutline();
    if (p.id.endsWith('_2')) narrator.say('pickup_postcard_2');
    else narrator.say('pickup_postcard_1');
  }
  state.showRewindHint = false;
  state.stuckTimer = 0;
  narrator.resetIdle();
  updateHUD();
  return true;
}

function doCrank() {
  const c = findNearestCrank();
  if (!c) return false;
  if (c.requiredCutFlag && !state.flags[c.requiredCutFlag]) {
    sound.playJam();
    state.camShake = 0.28;
    narrator.say('jam', { force: true });
    return false;
  }
  rewind.capture(state, true);
  c.turns += 1;
  c.targetRotY += c.stepAngle;
  sound.playCrank();
  vfx.burstSparkle(c.pos, PALETTE.accentGold, 18);
  narrator.say('crank');
  state.stuckTimer = 0;
  updateHUD();
  return true;
}

function doInteract() {
  if (doPickup()) return true;
  return doCrank();
}

function doShoot() {
  const totalPaper = state.paper + state.temporalPaper;
  if (!state.hasCamera || totalPaper <= 0 || state.heldPhoto) {
    sound.playBump();
    state.camShake = 0.12;
    if (state.hasCamera && totalPaper <= 0) {
      state.showRewindHint = true;
      narrator.say('out_of_paper');
    }
    return false;
  }

  rewind.capture(state, true);
  const farDist = level?.photoFar || PHOTO_FAR;
  const capCam = new THREE.PerspectiveCamera(PHOTO_FOV, PHOTO_ASPECT, PHOTO_NEAR, farDist);
  capCam.position.set(state.playerPos.x, state.playerPos.y + state.eyeHeight, state.playerPos.z);
  capCam.rotation.order = 'YXZ';
  capCam.rotation.set(state.pitch, state.yaw, 0);
  capCam.updateMatrixWorld(true);

  const prevOutVis = state.anchorOutline ? state.anchorOutline.visible : false;
  if (state.anchorOutline) state.anchorOutline.visible = false;
  const snap = renderSnapshotFromCamera(capCam);
  if (state.anchorOutline) state.anchorOutline.visible = prevOutVis;

  const eligibleMeshes = state.capturableMeshes.filter((cm) => {
    if (!cm.visible) return false;
    if (cm.userData.requiresCutFlag && !state.flags[cm.userData.requiresCutFlag]) return false;
    return true;
  });

  const hasActiveMirage = eligibleMeshes.some(m => m.userData?.photoTag?.includes('mirage'));
  const capFov = hasActiveMirage ? 76 : PHOTO_FOV;
  const { planes } = buildFrustumPlanes(capCam.matrixWorld, capFov, PHOTO_ASPECT, PHOTO_NEAR, farDist);
  const inv = capCam.matrixWorld.clone().invert();
  const chunks = captureInsideFrustum(eligibleMeshes, planes, inv);

  let perspectiveScale = 1;
  let portalDest = null;
  let portalNormDist = 0;
  let photoTag = 'captured';
  let capturedRecursive = false;
  const frustum = new THREE.Frustum(...planes);
  for (const cm of eligibleMeshes) {
    if (!cm.geometry.boundingBox) cm.geometry.computeBoundingBox();
    const wb = cm.geometry.boundingBox.clone().applyMatrix4(cm.matrixWorld);
    if (!frustum.intersectsBox(wb)) continue;
    if (cm.userData.perspectiveScale && cm.userData.perspectiveScale !== 1) {
      perspectiveScale = cm.userData.perspectiveScale;
    }
    if (cm.userData.portalDest) {
      portalDest = cm.userData.portalDest;
      if (cm.userData.portalNormalizeDist) portalNormDist = cm.userData.portalNormalizeDist;
    }
    if (cm.userData.photoTag) photoTag = cm.userData.photoTag;
    if (cm.userData.fromStamp) capturedRecursive = true;
  }

  const totalCapturedTris = chunks.reduce((acc, c) => acc + c.positions.length / 9, 0);
  const isSkyCutter = chunks.length === 0 || (state.pitch > 0.52 && totalCapturedTris < 280);

  if (!isSkyCutter && perspectiveScale !== 1) {
    for (const ch of chunks) {
      const p = ch.positions;
      for (let i = 0; i < p.length; i++) p[i] *= perspectiveScale;
    }
  }

  if (!isSkyCutter && portalDest && portalNormDist > 0) {
    let sumZ = 0, cnt = 0;
    for (const ch of chunks) {
      const p = ch.positions;
      for (let i = 2; i < p.length; i += 3) { sumZ += p[i]; cnt++; }
    }
    if (cnt > 0) {
      const avgZ = sumZ / cnt;
      const shiftZ = -portalNormDist - avgZ;
      for (const ch of chunks) {
        const p = ch.positions;
        for (let i = 2; i < p.length; i += 3) p[i] += shiftZ;
      }
    }
  }

  const useTemporal = state.paper <= 0 && state.temporalPaper > 0;
  if (useTemporal) state.temporalPaper -= 1;
  else state.paper -= 1;

  state.paperUsed += 1;
  state.aiming = false;
  state.photoAiming = false;
  state.heldPhoto = {
    chunks: isSkyCutter ? [] : chunks,
    isSkyCutter,
    temporal: useTemporal,
    portalDest: isSkyCutter ? null : portalDest,
    perspectiveScale: isSkyCutter ? 1 : perspectiveScale,
    dataUrl: snap.dataUrl,
    texture: snap.texture,
    rotQuarter: 0,
    tag: isSkyCutter ? 'sky' : photoTag,
  };

  elFlash.classList.add('active');
  setTimeout(() => elFlash.classList.remove('active'), 90);
  sound.playShutter();
  state.camKick = 1.0;
  state.devAnim = 1.0;
  state.stuckTimer = 0;
  refreshAnchorOutline();
  narrator.resetIdle();

  if (isSkyCutter) narrator.say('shoot_sky');
  else if (perspectiveScale > 1.01) narrator.say('perspective_scale', { force: true });
  else if (capturedRecursive) narrator.say('recursive_shoot', { force: true });
  else narrator.say('shoot_stairs');

  updateHUD();
  return true;
}

function doPlace() {
  if (!state.heldPhoto) return false;
  const resolved = resolvePlacementMatrix(state.heldPhoto);
  const placeMat = resolved.matrix;

  if (state.heldPhoto.isSkyCutter) {
    const { planes } = buildFrustumPlanes(placeMat, PHOTO_FOV, PHOTO_ASPECT, 0.5, 9.5);
    const frustum = new THREE.Frustum(...planes);
    let hitUncuttable = false;
    for (const um of state.uncuttableMeshes) {
      if (!um.geometry.boundingBox) um.geometry.computeBoundingBox();
      const wb = um.geometry.boundingBox.clone().applyMatrix4(um.matrixWorld);
      if (frustum.intersectsBox(wb)) { hitUncuttable = true; break; }
    }

    rewind.capture(state, true);
    let totalCut = 0;
    const allDebrisBoxes = [];
    let cutCenter = null;
    const cutGroupHits = new Set();

    for (const cm of state.cuttableMeshes) {
      const res = subtractFrustumFromMesh(cm, planes);
      if (res.cutCount > 0) {
        totalCut += res.cutCount;
        if (cm.userData.cutGroupId) cutGroupHits.add(cm.userData.cutGroupId);
        if (res.cutCenter) cutCenter = res.cutCenter;
        if (res.debrisBoxes) allDebrisBoxes.push(...res.debrisBoxes);
        if (res.capPositions.length > 0) {
          const capGeo = new THREE.BufferGeometry();
          capGeo.setAttribute('position', new THREE.Float32BufferAttribute(res.capPositions, 3));
          capGeo.setAttribute('normal', new THREE.Float32BufferAttribute(res.capNormals, 3));
          const capMesh = new THREE.Mesh(capGeo, matteMat(PALETTE.cutCap, { roughness: 0.94, ao: false }));
          capMesh.receiveShadow = true;
          capMesh.castShadow = true;
          scene.add(capMesh);
          state.capMeshes.push(capMesh);
        }
      }
    }

    if (totalCut === 0) {
      rewind.stack.pop();
      sound.playBump();
      state.camShake = 0.25;
      if (hitUncuttable) {
        narrator.say('fail_uncuttable', { force: true });
        if (state.paper === 0) state.showRewindHint = true;
      } else {
        narrator.say('fail_aim');
      }
      return false;
    }

    state.heldPhoto = null;
    state.photoAiming = false;
    clearAnchorOutline();
    elFlash.classList.add('active');
    setTimeout(() => elFlash.classList.remove('active'), 80);
    sound.playCut();
    state.hitstop = 0.055;
    state.camDip = 0.14;
    state.developPulse = 1.0;
    state.stuckTimer = 0;

    for (const gid of cutGroupHits) {
      state.flags[gid] = true;
      if (gid === 'gate_wall_1') state.flags.gateWall = true;
      if (gid === 'secret_wall_c') state.flags.secretWall = true;
    }

    if (cutCenter) {
      vfx.burstCutDebris(cutCenter, 32);
      physics.spawnDebrisBurst(cutCenter, allDebrisBoxes, 10);
    }
    rebuildMeshLists();
    narrator.say('cut_wall');
    updateHUD();
    return true;
  }

  if (!resolved.ok) {
    sound.playBump();
    state.camShake = 0.22;
    narrator.say('fail_aim');
    return false;
  }

  rewind.capture(state, true);
  const tag = state.heldPhoto.tag || '';
  const stamped = buildStampedGroup(state.heldPhoto.chunks, { ghost: false });
  stamped.applyMatrix4(placeMat);
  stamped.updateMatrixWorld(true);
  // Make placed stamps capturable & walkable (essential for Recursive Belltower & Baked Mirages!)
  const isPortalStamp = !!state.heldPhoto.portalDest;
  stamped.traverse((m) => {
    if (m.isMesh) {
      m.userData.capturable = true;
      m.userData.fromStamp = true;
      if (isPortalStamp) {
        m.userData.blocking = false;
      } else {
        m.userData.walkable = true;
      }
    }
  });
  scene.add(stamped);
  state.placedGroups.push(stamped);
  if (isPortalStamp) {
    const pBox = new THREE.Box3().setFromObject(stamped);
    const pCen = pBox.getCenter(new THREE.Vector3());
    state.activePortals.push({ center: pCen, radius: 2.0, dest: state.heldPhoto.portalDest });
    state.flags['l' + currentDef.id + '_portal_placed'] = true;
  }
  state.developingAnims.push({ group: stamped, t: 0, dur: 0.26, baseScale: stamped.scale.clone() });

  const sBox = new THREE.Box3().setFromObject(stamped);
  const sCenter = sBox.getCenter(new THREE.Vector3());
  vfx.burstDust(sCenter, 28);
  vfx.burstSparkle(sCenter, PALETTE.accentGold, 22);

  state.heldPhoto = null;
  state.photoAiming = false;
  clearAnchorOutline();
  rebuildMeshLists();

  elFlash.classList.add('active');
  setTimeout(() => elFlash.classList.remove('active'), 80);
  sound.playDevelop();
  state.hitstop = 0.055;
  state.camDip = 0.12;
  state.developPulse = 1.0;
  state.stuckTimer = 0;

  // Record milestone flags for objective updates
  if (tag === 'postcard_bridge_1') { state.flags.bridge1 = true; narrator.say('place_bridge_1'); }
  else if (tag === 'postcard_bridge_2') state.flags.bridge2 = true;
  else if (tag === 'l2_postcard_final') state.flags.l2_bridge2 = true;
  else if (tag === 'l5_postcard_stair') { state.flags.l5_bridge1 = true; narrator.say('place_stairs'); }
  else if (tag === 'l6_postcard_crown') state.flags.l6_bridge2 = true;
  else if (tag === 'l7_postcard_entry') { state.flags.l7_bridge1 = true; narrator.say('place_bridge_1'); }
  else {
    const sid = resolved.snappedId || '';
    if (sid.includes('gap1') || sid.includes('mirage1')) {
      state.flags['l' + currentDef.id + '_bridge1'] = true;
      narrator.say('place_bridge_1');
    } else if (sid.includes('gap2')) {
      state.flags['l' + currentDef.id + '_bridge2'] = true;
      narrator.say('place_bridge_1');
    } else {
      state.flags.stairs = true;
      state.flags['l' + currentDef.id + '_stairs'] = true;
      narrator.say('place_stairs');
    }
  }

  updateHUD();
  return true;
}

function doRewindStep(jumpToBoundary = false) {
  const hadTemp = !!state.heldPhoto?.temporal;
  const prevKept = !!state.flags.temporalKept;
  const ok = rewind.restoreOne(state, jumpToBoundary);
  if (ok) {
    if (hadTemp && state.flags.temporalKept && !prevKept) narrator.say('temporal_rewind', { force: true });
    sound.playRewindTick();
    state.photoAiming = false;
    clearAnchorOutline();
    if (state.heldPhoto) refreshAnchorOutline();
    rebuildMeshLists();
    state.showRewindHint = false;
    updateHUD();
  }
  return ok;
}

// ============================================================================
// 3-TIER HINT SYSTEM & LEVEL SELECT DRAWER
// ============================================================================
function cycleHint() {
  const hints = currentDef.hints || [];
  if (hints.length === 0) return;
  state.hintTier = (state.hintTier % hints.length) + 1;
  const h = hints[state.hintTier - 1];
  elHintTierLbl.textContent = `HINT TIER ${state.hintTier} / ${hints.length}`;
  elHintEn.textContent = h.en;
  elHintZh.textContent = h.zh;
  elHintCard.classList.remove('hidden');
  elBtnHint.classList.remove('pulse-hint');
}

function renderLevelDrawer() {
  elLevelList.innerHTML = '';
  LEVELS.forEach((def, idx) => {
    const rec = progress.completed[def.id];
    const btn = document.createElement('button');
    btn.className = 'lvl-item' + (idx === currentLevelIdx ? ' active' : '') + (rec ? ' done' : '');
    const timeStr = rec ? `${String(Math.floor(rec.bestTimeSec / 60)).padStart(2, '0')}:${String(rec.bestTimeSec % 60).padStart(2, '0')}` : def.estMinutes;
    const starStr = rec?.relic ? '★' : '☆';
    btn.innerHTML = `
      <div class="lvl-left">
        <div class="lvl-num">${def.num}</div>
        <div>
          <div class="lvl-title">${def.titleEn} <span class="zh-sub">· ${def.titleZh}</span></div>
          <div class="lvl-sub">${def.subtitleEn}</div>
        </div>
      </div>
      <div class="lvl-meta">
        <span>${timeStr}</span>
        <span class="lvl-star">${starStr}</span>
      </div>
    `;
    btn.addEventListener('click', () => loadLevel(idx, false));
    elLevelList.appendChild(btn);
  });
}

// ============================================================================
// UI & HUD UPDATES
// ============================================================================
function popPill(el) {
  el.classList.add('pop');
  setTimeout(() => el.classList.remove('pop'), 320);
}

function updateObjective() {
  if (!state.started || state.completed || !currentDef?.objectiveFn) {
    elObjPill.classList.add('hidden');
    return;
  }
  elObjPill.classList.remove('hidden');
  const [en, zh] = currentDef.objectiveFn(state);
  if (elObjEn.textContent !== en) {
    elObjEn.textContent = en;
    elObjZh.textContent = zh;
  }
}

function updateHUD() {
  elPillCamera.classList.toggle('off', !state.hasCamera);
  elPaperCount.textContent = state.temporalPaper > 0 ? `${state.paper}+${state.temporalPaper}⏳` : String(state.paper);
  elPillPaper.classList.toggle('off', (state.paper + state.temporalPaper) === 0 && !state.hasCamera);
  elPillRelic.classList.toggle('off', !state.collectibleTaken);
  elRelicCount.textContent = state.collectibleTaken ? '1/1' : '0/1';

  elViewfinder.classList.toggle('hidden', !state.aiming);
  const showPhotoAim = !!(state.heldPhoto && state.photoAiming);
  elPhotoAim.classList.toggle('hidden', !showPhotoAim);

  if (state.heldPhoto) {
    viewmodel.pImgMat.map = state.heldPhoto.texture;
    viewmodel.pImgMat.needsUpdate = true;
    elPaImg.src = state.heldPhoto.dataUrl;
    elPaImg.style.transform = `rotate(${(state.heldPhoto.rotQuarter || 0) * 90}deg)`;
  }

  viewmodel.camRig.visible = state.hasCamera && !state.heldPhoto;
  viewmodel.photoRig.visible = !!state.heldPhoto && !state.photoAiming;

  elRewindBadge.classList.toggle('hidden', !state.showRewindHint || state.rewinding || state.completed);
  updateObjective();
}

function setPrompt(key, en, zh) {
  elPromptKey.textContent = key;
  elPromptEn.textContent = en;
  elPromptZh.textContent = zh;
  elPrompt.classList.remove('hidden');
}

function updateContextPrompt() {
  if (!state.started || state.completed) {
    elPrompt.classList.add('hidden');
    elReticle.classList.remove('interactive');
    return;
  }
  if (state.aiming) {
    setPrompt('LMB', 'Take Photo · Release RMB to cancel', '左键拍摄 · 松开右键取消');
    elReticle.classList.remove('interactive');
    return;
  }
  if (state.heldPhoto && state.photoAiming) {
    if (state.heldPhoto.isSkyCutter) {
      setPrompt('LMB', 'Develop sky photo to cut cream stone · Q rotate', '左键切开米色石墙 · Q 旋转照片');
    } else {
      setPrompt('LMB', 'Develop photo into real terrain · Q rotate', '左键将照片生成为实体地形 · Q 旋转');
    }
    elReticle.classList.remove('interactive');
    return;
  }
  const near = findNearestPickup();
  if (near) {
    const labelMap = {
      camera: [`Pick up Camera + ${near.amount || 2} Paper`, `拿起相机与 ${near.amount || 2} 张相纸`],
      paper: ['Pick up Photo Paper (+1)', '拿起额外相纸 (+1)'],
      temporal_paper: ['Pick up Gold Temporal Film (+1 ⏳)', '拿起金箔时序相纸 (+1 ⏳)'],
      postcard: ['Pick up Photo Postcard', '拿起石桥明信片'],
    };
    const [en, zh] = labelMap[near.type] || ['Pick up', '拾取'];
    setPrompt('E', en, zh);
    elReticle.classList.add('interactive');
    return;
  }
  const crank = findNearestCrank();
  if (crank) {
    setPrompt('E', 'Turn Rotary Crank', '摇动机关转柄');
    elReticle.classList.add('interactive');
    return;
  }
  if (state.heldPhoto) {
    setPrompt('Hold RMB', 'Raise & aim photo at target · LMB develop', '按住右键举起照片对准目标 · 左键生成');
    elReticle.classList.remove('interactive');
    return;
  }
  if (state.hasCamera && (state.paper + state.temporalPaper) > 0) {
    setPrompt('Hold RMB', 'Raise Camera Viewfinder · LMB shoot', '按住右键举起相机取景 · 左键拍照');
    elReticle.classList.remove('interactive');
    return;
  }
  if (state.hasCamera && (state.paper + state.temporalPaper) === 0) {
    setPrompt('Hold R', 'Rewind Time to recover paper · or find a postcard', '按住 R 倒带恢复相纸 · 或寻找明信片');
    elReticle.classList.remove('interactive');
    return;
  }
  elPrompt.classList.add('hidden');
  elReticle.classList.remove('interactive');
}

function showEndScreen() {
  if (state.completed) return;
  state.completed = true;
  state.aiming = false;
  state.photoAiming = false;
  sound.playLevelComplete();
  vfx.burstSparkle(level.animated.crown.pos, PALETTE.accentGold, 50);
  if (document.pointerLockElement) document.exitPointerLock();

  const exactSec = Math.max(0.5, +state.elapsedSec.toFixed(1));
  const sec = Math.max(1, Math.round(exactSec));
  const prev = progress.completed[currentDef.id];
  const prevBest = prev?.bestTimeExact ?? prev?.bestTimeSec ?? null;
  const isNewBest = prevBest === null || exactSec < prevBest;
  const newBestExact = isNewBest ? exactSec : prevBest;

  progress.completed[currentDef.id] = {
    bestTimeSec: prev ? Math.min(prev.bestTimeSec, sec) : sec,
    bestTimeExact: newBestExact,
    bestPaper: prev ? Math.min(prev.bestPaper, state.paperUsed) : state.paperUsed,
    relic: !!(prev?.relic || state.collectibleTaken),
  };
  if (isNewBest && state.runSamples.length >= 2) {
    const raw = state.runSamples;
    const step = Math.max(1, Math.ceil(raw.length / 240));
    const thinned = raw.filter((_, i) => i % step === 0 || i === raw.length - 1);
    if (!progress.ghosts) progress.ghosts = {};
    progress.ghosts[currentDef.id] = thinned;
  }
  saveProgress(progress);
  renderLevelDrawer();
  syncContinueButton();

  elEndTag.textContent = `LEVEL ${currentDef.num} COMPLETE`;
  elEndTitle.textContent = currentDef.titleEn;
  document.getElementById('stat-time').textContent = formatTimeShort(exactSec);
  if (elStatBest) elStatBest.textContent = formatTimeShort(newBestExact);
  if (elEndNewBest) elEndNewBest.classList.toggle('hidden', !(isNewBest && prevBest !== null));
  document.getElementById('stat-paper').textContent = String(state.paperUsed);
  document.getElementById('stat-relic').textContent = state.collectibleTaken ? '1 / 1' : '0 / 1';
  if (elPlNotice) elPlNotice.classList.add('hidden');
  if (elControlsCard) elControlsCard.classList.add('hidden');

  const nextDef = LEVELS[currentLevelIdx + 1];
  if (nextDef) {
    elEndTeaser.style.display = '';
    elTeaserName.textContent = `LEVEL ${nextDef.num} · ${nextDef.titleEn}`;
    elTeaserLine.textContent = nextDef.subtitleEn;
    elBtnNext.style.display = '';
  } else {
    elEndTeaser.style.display = '';
    elTeaserName.textContent = 'ALL 7 ISLANDS CONQUERED!';
    elTeaserLine.textContent = 'Thank you for playing LIMINAL FRAME: Islands in the Wind';
    elBtnNext.style.display = 'none';
  }

  elEndOverlay.classList.remove('hidden');
  narrator.say(sec < 120 ? 'complete_fast' : 'complete_slow', { force: true, duration: 7.5 });
  updateHUD();
}

// ============================================================================
// INPUT HANDLING
// ============================================================================
const keys = {};

function safeRequestPointerLock() {
  try {
    window.focus();
    canvas.focus({ preventScroll: true });
    const res = canvas.requestPointerLock?.();
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch (_) {}
}

function syncContinueButton() {
  if (!elBtnContinue) return;
  const completedIds = Object.keys(progress.completed || {}).map(Number);
  if (completedIds.length === 0) {
    elBtnContinue.classList.add('hidden');
    return;
  }
  const nextIdx = Math.min(LEVELS.length - 1, Math.max(0, ...completedIds));
  const targetDef = LEVELS[nextIdx] || LEVELS[0];
  elBtnContinueLbl.textContent = `CONTINUE · L${targetDef.num}`;
  elBtnContinue.dataset.targetIdx = String(nextIdx);
  elBtnContinue.classList.remove('hidden');
}

function syncControlsCardVisibility() {
  if (!elControlsCard || !elBtnCcShow) return;
  if (!state.started || state.completed) {
    elControlsCard.classList.add('hidden');
    elBtnCcShow.classList.add('hidden');
    return;
  }
  const dismissed = !!progress.controlsDismissed;
  elControlsCard.classList.toggle('hidden', dismissed);
  elBtnCcShow.classList.toggle('hidden', !dismissed);
}

function beginPlay(targetIdx = null) {
  sound.init();
  if (targetIdx !== null && targetIdx !== currentLevelIdx) {
    loadLevel(targetIdx, true);
  } else {
    state.started = true;
    state.startTimeMs = performance.now();
    elTitleOverlay.classList.add('hidden');
    attractPolaroid.visible = false;
    attractBridgeWire.visible = false;
    narrator.say('start', { force: true, duration: 5.5 });
    updateHUD();
  }
  syncControlsCardVisibility();
  safeRequestPointerLock();
}

elBtnPlay?.addEventListener('click', (e) => {
  e.stopPropagation();
  beginPlay(0);
});

elBtnContinue?.addEventListener('click', (e) => {
  e.stopPropagation();
  const idx = parseInt(elBtnContinue.dataset.targetIdx || '0', 10) || 0;
  beginPlay(idx);
});

elBtnTitleLevels?.addEventListener('click', (e) => {
  e.stopPropagation();
  renderLevelDrawer();
  elLevelDrawer.classList.remove('hidden');
});

elBtnTitleLang?.addEventListener('click', (e) => {
  e.stopPropagation();
  elBtnLang.click();
  elBtnTitleLang.textContent = elBtnLang.textContent;
});

elBtnCcClose?.addEventListener('click', (e) => {
  e.stopPropagation();
  progress.controlsDismissed = true;
  saveProgress(progress);
  syncControlsCardVisibility();
});

elBtnCcShow?.addEventListener('click', (e) => {
  e.stopPropagation();
  progress.controlsDismissed = false;
  saveProgress(progress);
  syncControlsCardVisibility();
});

document.getElementById('pill-level')?.addEventListener('click', (e) => {
  e.stopPropagation();
  elBtnLevels.click();
});

const isCoarseMobile = window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth < 860;
if (isCoarseMobile && elMobileNotice) {
  elMobileNotice.classList.remove('hidden');
}
elBtnMobileCopy?.addEventListener('click', async () => {
  const url = 'https://alunapp.cn/liminal-frame/chroma/';
  try {
    await navigator.clipboard.writeText(url);
    elBtnMobileCopy.textContent = 'LINK COPIED!';
  } catch {
    elBtnMobileCopy.textContent = url;
  }
});
elBtnMobileAnyway?.addEventListener('click', () => {
  elMobileNotice?.classList.add('hidden');
});

canvas.addEventListener('click', () => {
  if (!state.started || state.completed || !elLevelDrawer.classList.contains('hidden')) return;
  if (document.pointerLockElement !== canvas) safeRequestPointerLock();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (elPlNotice) {
    const showNotice = state.started && !state.completed && !locked && elLevelDrawer.classList.contains('hidden');
    elPlNotice.classList.toggle('hidden', !showNotice);
  }
});

window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  state.rewinding = false;
  state.isDraggingLook = false;
  elRewindFx.classList.remove('active');
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    for (const k of Object.keys(keys)) keys[k] = false;
    state.rewinding = false;
    state.isDraggingLook = false;
  }
});

elBtnMute.addEventListener('click', (e) => {
  e.stopPropagation();
  const m = sound.toggleMute();
  document.getElementById('icon-vol-on').style.display = m ? 'none' : '';
  document.getElementById('icon-vol-off').style.display = m ? '' : 'none';
});

elBtnLang.addEventListener('click', (e) => {
  e.stopPropagation();
  const enOnly = document.body.classList.toggle('en-only');
  elBtnLang.textContent = enOnly ? 'EN' : 'EN/中';
});

elBtnHint.addEventListener('click', (e) => {
  e.stopPropagation();
  cycleHint();
});

elBtnLevels.addEventListener('click', (e) => {
  e.stopPropagation();
  if (document.pointerLockElement) document.exitPointerLock();
  renderLevelDrawer();
  elLevelDrawer.classList.remove('hidden');
});

elBtnEndLevels.addEventListener('click', () => {
  elEndOverlay.classList.add('hidden');
  renderLevelDrawer();
  elLevelDrawer.classList.remove('hidden');
});

elBtnDrawerClose.addEventListener('click', () => elLevelDrawer.classList.add('hidden'));
elBtnNext.addEventListener('click', () => loadLevel(currentLevelIdx + 1, false));
elBtnReplay.addEventListener('click', () => loadLevel(currentLevelIdx, true));

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (code === 'Tab') {
    e.preventDefault();
    if (!elLevelDrawer.classList.contains('hidden')) {
      elLevelDrawer.classList.add('hidden');
    } else {
      if (document.pointerLockElement) document.exitPointerLock();
      renderLevelDrawer();
      elLevelDrawer.classList.remove('hidden');
    }
    return;
  }
  if (state.started && (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight')) {
    e.preventDefault();
  }
  if (code === 'Escape') {
    elHintCard.classList.add('hidden');
    elLevelDrawer.classList.add('hidden');
    return;
  }
  if (code === 'KeyC' && state.started && !state.completed) {
    progress.controlsDismissed = !progress.controlsDismissed;
    saveProgress(progress);
    syncControlsCardVisibility();
    return;
  }
  if (keys[code]) return;
  keys[code] = true;
  if (!state.started || state.completed) return;

  if (code === 'KeyE') doInteract();
  else if (code === 'KeyH') cycleHint();
  else if (code === 'KeyQ' && state.heldPhoto) {
    state.heldPhoto.rotQuarter = (state.heldPhoto.rotQuarter + 1) % 4;
    updateHUD();
  } else if (code === 'KeyR') {
    state.rewinding = true;
    state.rewindAccum = 0;
    narrator.say('rewind');
    doRewindStep(true);
    elRewindFx.classList.add('active');
  } else if (code === 'KeyM') elBtnMute.click();
  else if (code === 'KeyL') elBtnLang.click();
  else if (code === 'Space' && state.onGround) {
    state.playerVel.y = 6.2;
    state.onGround = false;
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyR') {
    state.rewinding = false;
    elRewindFx.classList.remove('active');
  }
});

window.addEventListener('mousemove', (e) => {
  if (!state.started || state.completed) return;
  if (document.pointerLockElement === canvas) {
    state.yaw -= e.movementX * 0.0022;
    state.pitch = THREE.MathUtils.clamp(state.pitch - e.movementY * 0.0022, -1.35, 1.35);
  } else if (state.isDraggingLook) {
    const dx = e.clientX - state.lastDragX;
    const dy = e.clientY - state.lastDragY;
    state.lastDragX = e.clientX;
    state.lastDragY = e.clientY;
    state.yaw -= dx * 0.0045;
    state.pitch = THREE.MathUtils.clamp(state.pitch - dy * 0.0045, -1.35, 1.35);
  }
});

window.addEventListener('mousedown', (e) => {
  if (!state.started || state.completed || !elLevelDrawer.classList.contains('hidden')) return;
  if (e.button === 2) {
    if (state.heldPhoto) {
      state.photoAiming = true;
      if (state.anchorOutline) state.anchorOutline.visible = true;
      updateHUD();
    } else if (state.hasCamera) {
      if (state.paper > 0) {
        state.aiming = true;
        updateHUD();
      } else {
        sound.playBump();
        state.showRewindHint = true;
        narrator.say('out_of_paper');
        updateHUD();
      }
    }
  } else if (e.button === 0) {
    if (state.aiming) doShoot();
    else if (state.heldPhoto) doPlace();
    else if (document.pointerLockElement !== canvas && e.target === canvas) {
      state.isDraggingLook = true;
      state.lastDragX = e.clientX;
      state.lastDragY = e.clientY;
    }
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) state.isDraggingLook = false;
  if (e.button === 2) {
    if (state.aiming) { state.aiming = false; updateHUD(); }
    if (state.photoAiming) {
      state.photoAiming = false;
      if (state.anchorOutline) state.anchorOutline.visible = false;
      updateHUD();
    }
  }
});

window.addEventListener('wheel', (e) => {
  if (!state.started || !state.heldPhoto) return;
  state.heldPhoto.rotQuarter = (state.heldPhoto.rotQuarter + (e.deltaY > 0 ? 1 : 3)) % 4;
  updateHUD();
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  vmCam.aspect = window.innerWidth / window.innerHeight;
  vmCam.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================================
// MAIN LOOP (Fixed First-Person Camera)
// ============================================================================
let lastTime = performance.now();
let frameTimeSum = 0, frameCount = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const tSec = now * 0.001;

  if (state.hitstop > 0) {
    state.hitstop = Math.max(0, state.hitstop - rawDt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(vmScene, vmCam);
    return;
  }

  const dt = rawDt;
  if (state.started && !state.completed) {
    state.elapsedSec += dt;
    state.stuckTimer += dt;
    if (state.stuckTimer > 45 && state.hintTier === 0) elBtnHint.classList.add('pulse-hint');
  }

  // Smoothly animate Monument Valley cranks & rotating architecture
  let crankMoved = false;
  for (const c of state.cranks) {
    const diff = c.targetRotY - c.currentRotY;
    if (Math.abs(diff) > 0.002) {
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.8);
      c.currentRotY += step;
      if (c.targetGroup) {
        c.targetGroup.rotation.y = c.currentRotY;
        c.targetGroup.updateMatrixWorld(true);
      }
      if (c.extraTargets) {
        for (const et of c.extraTargets) {
          et.group.rotation.y = c.currentRotY * (et.mult ?? 1) + (et.offset ?? 0);
          et.group.updateMatrixWorld(true);
        }
      }
      if (c.wheel) c.wheel.rotation.y += step * 2.5;
      crankMoved = true;
    }
  }
  if (crankMoved) rebuildMeshLists();

  // Update Eye-Tile + Crank Aligned Mirages
  if (state.mirages && state.mirages.length > 0) {
    let mirageDirty = false;
    for (const mg of state.mirages) {
      let crankOk = true;
      if (mg.requiredCrankIdx !== undefined) {
        const cr = state.cranks[mg.requiredCrankIdx];
        const mod = mg.requiredMod || 4;
        crankOk = !!cr && ((cr.turns % mod) === (mg.requiredTurnsMod ?? 1));
      }
      const dEye = Math.hypot(state.playerPos.x - mg.eyePos.x, state.playerPos.z - mg.eyePos.z);
      const yOk = Math.abs(state.playerPos.y - mg.eyePos.y) < 1.3;
      const onEye = dEye <= (mg.eyeRadius || 2.2) && yOk;
      const aligned = crankOk && onEye;
      if (mg.group) {
        mg.group.visible = crankOk;
        mg.group.traverse((ch) => {
          if (ch.isMesh) {
            if (ch.userData.capturable !== aligned) {
              ch.userData.capturable = aligned;
              mirageDirty = true;
            }
          }
        });
      }
      if (aligned && !mg._announced) {
        mg._announced = true;
        narrator.say('mirage_aligned', { force: true });
      }
    }
    if (mirageDirty) rebuildMeshLists();
  }

  // Portal Doorway Step-Through Check
  if (state.portalCooldown > 0) state.portalCooldown = Math.max(0, state.portalCooldown - dt);
  if (state.started && !state.completed && state.portalCooldown <= 0 && state.activePortals.length > 0) {
    for (const pt of state.activePortals) {
      const dx = state.playerPos.x - pt.center.x;
      const dz = state.playerPos.z - pt.center.z;
      const dy = Math.abs((state.playerPos.y + 1.0) - pt.center.y);
      if (Math.hypot(dx, dz) < pt.radius && dy < 2.2) {
        state.portalCooldown = 1.2;
        state.playerPos.set(pt.dest.x, pt.dest.y, pt.dest.z);
        state.playerVel.set(0, 0, 0);
        if (pt.dest.yaw !== undefined) state.yaw = pt.dest.yaw;
        state.flags['l' + currentDef.id + '_portal_used'] = true;
        elFlash.classList.add('active');
        setTimeout(() => elFlash.classList.remove('active'), 110);
        sound.playDevelop();
        vfx.burstSparkle(state.playerPos, PALETTE.accentGold, 30);
        narrator.say('portal_step', { force: true });
        updateHUD();
        break;
      }
    }
  }


  if (state.rewinding) {
    state.rewindAccum += dt;
    if (state.rewindAccum >= 0.09) {
      state.rewindAccum = 0;
      doRewindStep(false);
    }
  } else if (state.autoRewindTimer > 0) {
    state.autoRewindTimer -= dt;
    elRewindFx.classList.add('active');
    if (state.autoRewindTimer <= 0) {
      doRewindStep(false);
      doRewindStep(false);
      doRewindStep(false);
      elRewindFx.classList.remove('active');
    }
  } else if (state.started && !state.completed) {
    const speed = (state.aiming || state.photoAiming) ? 3.2 : 5.2;
    const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    const right = new THREE.Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
    const move = new THREE.Vector3();
    if (keys['KeyW']) move.add(fwd);
    if (keys['KeyS']) move.sub(fwd);
    if (keys['KeyD']) move.add(right);
    if (keys['KeyA']) move.sub(right);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed * dt);
      movePlayerCapsule(state.playerPos, move, state.blockingMeshes, 0.42);
      if (state.onGround) {
        state.bobPhase += dt * 9.5;
        sound.playFootstep();
      }
    } else {
      state.bobPhase = 0;
    }

    state.playerVel.y -= 17.5 * dt;
    state.playerPos.y += state.playerVel.y * dt;
    const groundY = sampleGroundY(state.playerPos, state.walkableMeshes);
    if (groundY !== null && state.playerPos.y <= groundY + 0.08 && state.playerVel.y <= 0) {
      state.playerPos.y = groundY;
      state.playerVel.y = 0;
      state.onGround = true;
      const lastSafe = state.safePosHistory[state.safePosHistory.length - 1];
      if (!lastSafe || lastSafe.distanceToSquared(state.playerPos) > 0.35) {
        state.safePosHistory.push(state.playerPos.clone());
        if (state.safePosHistory.length > 6) state.safePosHistory.shift();
      }
    } else {
      state.onGround = false;
    }

    // Instant Retry (<0.25s snap back to last safe ground, no death animation; R still rewinds full puzzle)
    if (state.playerPos.y < -4.2) {
      const safeTarget = state.safePosHistory.length >= 2
        ? state.safePosHistory[state.safePosHistory.length - 2]
        : (state.safePosHistory[0] || level.spawnPos);
      state.playerPos.copy(safeTarget);
      state.playerPos.y += 0.12;
      state.playerVel.set(0, 0, 0);
      state.onGround = true;
      state.camDip = 0.18;
      elRetryFlash?.classList.add('active');
      setTimeout(() => elRetryFlash?.classList.remove('active'), 180);
      state.retryToastTimer = 2.0;
      elRetryToast?.classList.remove('hidden');
      sound.playInstantRetry();
      narrator.say('fall', { force: true });
    }

    if (state.retryToastTimer > 0) {
      state.retryToastTimer -= dt;
      if (state.retryToastTimer <= 0) elRetryToast?.classList.add('hidden');
    }

    // Record Ghost samples every 0.2s
    state.ghostSampleAccum += dt;
    if (state.ghostSampleAccum >= 0.2) {
      state.ghostSampleAccum = 0;
      state.runSamples.push({
        t: +state.elapsedSec.toFixed(2),
        x: +state.playerPos.x.toFixed(2),
        y: +state.playerPos.y.toFixed(2),
        z: +state.playerPos.z.toFixed(2),
        yaw: +state.yaw.toFixed(2),
      });
    }

    // Update Ghost Runner mesh & live HUD delta on replays
    if (bestTimeExact != null && elHudGhost) {
      const diff = state.elapsedSec - bestTimeExact;
      const sign = diff <= 0 ? '-' : '+';
      elGhostDelta.textContent = `${sign}${formatTimeShort(Math.abs(diff))}`;
      elHudGhost.classList.toggle('ahead', diff <= 0);
      elHudGhost.classList.toggle('behind', diff > 0);
    }
    if (ghostMesh && bestGhostTrack) {
      const gt = state.elapsedSec;
      const lastPt = bestGhostTrack[bestGhostTrack.length - 1];
      if (gt <= lastPt.t + 0.5) {
        let idx = 0;
        while (idx < bestGhostTrack.length - 2 && bestGhostTrack[idx + 1].t < gt) idx++;
        const a = bestGhostTrack[idx];
        const b = bestGhostTrack[Math.min(bestGhostTrack.length - 1, idx + 1)];
        const span = Math.max(0.001, b.t - a.t);
        const u = Math.max(0, Math.min(1, (gt - a.t) / span));
        ghostMesh.position.set(
          THREE.MathUtils.lerp(a.x, b.x, u),
          THREE.MathUtils.lerp(a.y, b.y, u),
          THREE.MathUtils.lerp(a.z, b.z, u)
        );
        ghostMesh.rotation.y = a.yaw;
        ghostMesh.visible = true;
      } else {
        ghostMesh.visible = false;
      }
    }

    // Tension & Release: Calm Vista detection
    if (activeVista) {
      const vDist = Math.hypot(state.playerPos.x - activeVista.x, state.playerPos.z - activeVista.z);
      const nearVista = vDist < 2.6 && Math.abs(state.playerPos.y - activeVista.y) < 1.2;
      if (nearVista !== inCalmVista) {
        inCalmVista = nearVista;
        sound.setCalmMode(nearVista);
        if (elVistaBanner) {
          if (nearVista) {
            elVistaTitle.textContent = activeVista.title;
            elVistaSub.innerHTML = `${activeVista.sub} <span class="zh-sub">${activeVista.subZh}</span>`;
            elVistaBanner.classList.remove('hidden');
          } else {
            elVistaBanner.classList.add('hidden');
          }
        }
      }
      if (vistaGroup?.userData.chime) {
        vistaGroup.userData.chime.rotation.y = tSec * 1.3;
        vistaGroup.userData.chime.position.x = 0.56 + Math.sin(tSec * 2.1) * 0.03;
      }
    }

    rewind.tickAutoRecord(dt, state);

    // Collectible check
    if (!state.collectibleTaken && state.collectibleObj) {
      const distR = state.playerPos.distanceTo(new THREE.Vector3(state.collectibleObj.pos.x, state.playerPos.y, state.collectibleObj.pos.z));
      if (distR < 1.35) {
        state.collectibleTaken = true;
        if (state.collectibleObj.visual) state.collectibleObj.visual.visible = false;
        sound.playCollectible();
        vfx.burstSparkle(state.collectibleObj.pos, PALETTE.accentGold, 36);
        popPill(elPillRelic);
        narrator.say('collectible', { force: true });
        updateHUD();
      }
    }

    // Goal Crown check
    if (level?.animated?.crown) {
      const cPos = level.animated.crown.pos;
      const targetY = level.crownY ?? 3.2;
      if (Math.hypot(state.playerPos.x - cPos.x, state.playerPos.z - cPos.z) < 1.85 && Math.abs(state.playerPos.y - targetY) < 1.2) {
        showEndScreen();
      }
    }
  }

  // Animate developing terrain settle
  for (let i = state.developingAnims.length - 1; i >= 0; i--) {
    const a = state.developingAnims[i];
    a.t += dt;
    const u = Math.min(1, a.t / a.dur);
    const ease = 1 - Math.pow(1 - u, 3);
    const s = 0.988 + 0.012 * ease;
    a.group.scale.copy(a.baseScale).multiplyScalar(s);
    if (u >= 1) {
      a.group.scale.copy(a.baseScale);
      state.developingAnims.splice(i, 1);
    }
  }

  // Animate world scenery
  if (level?.animated) {
    for (const wm of level.animated.windmills) {
      if (wm.userData.blades) wm.userData.blades.rotation.z -= dt * 0.55;
    }
    for (const cl of level.animated.clouds) {
      cl.mesh.position.x = cl.baseX + Math.sin(tSec * cl.speed * 0.25 + cl.phase) * 3.5;
    }
    if (level.animated.crown?.visual) {
      level.animated.crown.visual.rotation.y = tSec * 0.9;
      level.animated.crown.visual.position.y = 1.85 + Math.sin(tSec * 2.0) * 0.12;
    }
  }
  for (const p of state.pickups) {
    if (!p.taken && p.visual) {
      p.visual.rotation.y = tSec * 1.1;
      p.visual.position.y = (p.type === 'camera' ? 1.55 : 0.58) + Math.sin(tSec * 2.4) * 0.06;
    }
  }
  if (state.collectibleObj?.visual && !state.collectibleTaken) {
    state.collectibleObj.visual.rotation.y = tSec * 1.6;
    state.collectibleObj.visual.position.y = 1.05 + Math.sin(tSec * 2.8) * 0.1;
  }

  narrator.update(dt, tSec, state);

  // Fixed First-Person Camera
  state.camKick = Math.max(0, state.camKick - dt * 5.0);
  state.camDip = Math.max(0, state.camDip - dt * 2.2);
  state.camShake = Math.max(0, state.camShake - dt * 2.8);
  state.devAnim = Math.max(0, state.devAnim - dt * 2.5);
  state.developPulse = Math.max(0, state.developPulse - dt * 3.5);

  const targetFov = !state.started ? 64 : (state.aiming ? 54 : (state.photoAiming ? 60 : ((inCalmVista ? 70.5 : 68) + state.camKick * 3.5)));
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * (inCalmVista ? 3.5 : 14)));
  camera.updateProjectionMatrix();

  const bobY = state.onGround ? Math.sin(state.bobPhase) * 0.035 : 0;
  const shakeX = state.camShake > 0 ? (Math.random() - 0.5) * state.camShake * 0.18 : 0;
  const shakeY = state.camShake > 0 ? (Math.random() - 0.5) * state.camShake * 0.18 : 0;

  if (!state.started) {
    attractPhase += dt;
    // Elevated sunlit panorama overlooking Island A, Gap 1, Island B pavilion, staircases & windmills
    const driftX = 1.6 + Math.sin(attractPhase * 0.22) * 2.8;
    const driftY = 5.4 + Math.sin(attractPhase * 0.32) * 0.45;
    const driftZ = 2.6 - Math.cos(attractPhase * 0.18) * 1.8;
    camera.position.set(driftX, driftY, driftZ);
    camera.lookAt(0.4, 1.6, -18.5);
    if (!attractInner.userData.textured) {
      const pc = state.pickups.find(p => p.type === 'postcard' && p.photoData?.texture);
      if (pc) {
        attractInner.material.map = pc.photoData.texture;
        attractInner.material.color.setHex(0xffffff);
        attractInner.material.needsUpdate = true;
        attractInner.userData.textured = true;
      }
    }

    const cyc = (attractPhase % 6.0) / 6.0;
    const showPhoto = cyc > 0.18 && cyc < 0.56;
    const showWire = cyc > 0.48 && cyc < 0.88;
    attractPolaroid.visible = showPhoto;
    if (showPhoto) {
      const u = (cyc - 0.18) / 0.38;
      const lift = Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5);
      attractPolaroid.position.set(0.36 - lift * 0.14, -0.34 + lift * 0.24, -1.05);
      attractPolaroid.rotation.set(0.05, -0.18 * (1 - lift), -0.06 * (1 - lift));
      const op = u < 0.2 ? u / 0.2 : (u > 0.8 ? (1 - u) / 0.2 : 1);
      attractPolaroid.material.opacity = op * 0.82;
      attractInner.material.opacity = op * 0.72;
    }
    attractBridgeWire.visible = showWire;
    if (showWire) {
      const u = (cyc - 0.48) / 0.40;
      const op = u < 0.18 ? u / 0.18 : (u > 0.75 ? (1 - u) / 0.25 : 1);
      attractBridgeWire.position.set(0, 0.25 + (1 - Math.min(1, u * 2)) * 0.35, -9.0);
      attractBridgeWire.material.opacity = op * 0.65;
    }
  } else {
    attractPolaroid.visible = false;
    attractBridgeWire.visible = false;
    camera.position.set(
      state.playerPos.x + shakeX,
      state.playerPos.y + state.eyeHeight + bobY - state.camDip + shakeY,
      state.playerPos.z
    );
    camera.rotation.order = 'YXZ';
    camera.rotation.set(state.pitch + state.camKick * 0.04, state.yaw, 0);
  }

  // Viewmodel pose
  viewmodel.camRig.position.x = THREE.MathUtils.lerp(viewmodel.camRig.position.x, state.aiming ? 0.0 : 0.42, Math.min(1, dt * 14));
  viewmodel.camRig.position.y = THREE.MathUtils.lerp(viewmodel.camRig.position.y, state.aiming ? -0.34 : -0.295 + bobY * 0.3, Math.min(1, dt * 14));
  viewmodel.devPhoto.visible = state.devAnim > 0.05;
  viewmodel.devPhoto.position.y = -0.09 - (1 - state.devAnim) * 0.12;
  viewmodel.photoRig.position.y = -0.235 + bobY * 0.3;

  // Update Anchor Outline while photoAiming
  if (state.anchorOutline && state.heldPhoto) {
    state.anchorOutline.visible = state.photoAiming;
    if (state.photoAiming) {
      const resolved = resolvePlacementMatrix(state.heldPhoto);
      state.anchorOutline.position.setFromMatrixPosition(resolved.matrix);
      state.anchorOutline.quaternion.setFromRotationMatrix(resolved.matrix);
      state.anchorOk = resolved.ok;
      if (!state.heldPhoto.isSkyCutter) {
        const col = resolved.ok ? PALETTE.ghostOk : PALETTE.ghostBad;
        state.anchorOutline.traverse((m) => { if (m.userData?.outlineMat) m.userData.outlineMat.color.setHex(col); });
        elPaStatus.className = 'pa-status ' + (resolved.ok ? 'ok' : 'bad');
        elPaStatus.innerHTML = resolved.ok
          ? (resolved.snappedId ? 'SNAPPED · LMB DEVELOP <span class="zh-sub">/ 已自动对齐 · 左键生成</span>' : 'LMB · DEVELOP HERE <span class="zh-sub">/ 左键生成地形</span>')
          : 'BLOCKED · STEP BACK <span class="zh-sub">/ 位置受阻 · 请退后对准</span>';
      } else {
        elPaStatus.className = 'pa-status ok';
        elPaStatus.innerHTML = 'LMB · CUT CREAM WALL <span class="zh-sub">/ 左键切开米色石墙</span>';
      }
    }
  }

  // Update target guides
  const pulse = 0.45 + 0.35 * Math.sin(tSec * 4.2);
  for (const g of targetGuides) {
    const show = state.started && !state.completed && (typeof g.spec.showWhen === 'function' ? g.spec.showWhen(state) : !!(g.spec.forTag && state.heldPhoto?.tag === g.spec.forTag));
    g.lines.visible = !!show;
    if (show) g.mat.opacity = pulse;
  }

  updateContextPrompt();
  updateObjective();
  physics.update(dt);
  vfx.update(dt);

  const t0 = window.__realPerfNow ? window.__realPerfNow() : performance.now();
  skyDome.position.copy(camera.position);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.clearDepth();
  renderer.render(vmScene, vmCam);
  const t1 = window.__realPerfNow ? window.__realPerfNow() : performance.now();
  frameTimeSum += (t1 - t0);
  frameCount++;
  if (frameCount === 1 && elBootLoader && !elBootLoader.classList.contains('done')) {
    setBootProgress(100, 'Ready');
    elBootLoader.classList.add('done');
  }
}

// Initial level load (supports ?level=1..7)
const urlParams = new URLSearchParams(window.location.search);
const initLvl = Math.max(1, Math.min(LEVELS.length, parseInt(urlParams.get('level') || '1', 10) || 1));
loadLevel(initLvl - 1, false);
requestAnimationFrame(tick);

// ============================================================================
// AUTOMATION & VERIFICATION HOOKS
// ============================================================================
window.__game = {
  state,
  sound,
  rewind,
  narrator,
  LEVELS,
  loadLevel,
  startGame() {
    state.started = true;
    state.startTimeMs = performance.now();
    elTitleOverlay.classList.add('hidden');
    narrator.say('start', { force: true, duration: 5.5 });
    updateHUD();
  },
  setPose(x, y, z, yaw, pitch = 0) {
    state.playerPos.set(x, y, z);
    state.playerVel.set(0, 0, 0);
    state.yaw = yaw;
    state.pitch = pitch;
  },
  setAiming(v) { state.aiming = !!v; updateHUD(); },
  setPhotoAiming(v) {
    state.photoAiming = !!v && !!state.heldPhoto;
    if (state.anchorOutline) state.anchorOutline.visible = state.photoAiming;
    updateHUD();
  },
  doPickup,
  doCrank,
  doInteract,
  doShoot,
  doPlace,
  doRewindStep,
  forceClearTemporal() { if (state.heldPhoto?.temporal) { state.heldPhoto = null; state.temporalPaper += 1; updateHUD(); } },
  cycleHint,
  setRewindVisual(on) { state.rewinding = !!on; elRewindFx.classList.toggle('active', !!on); },
  showRewindPrompt(on) { state.showRewindHint = !!on; updateHUD(); },
  rotatePhoto(q) { if (state.heldPhoto) state.heldPhoto.rotQuarter = q % 4; updateHUD(); },
  getAvgFrameMs() { return frameCount > 0 ? +(frameTimeSum / frameCount).toFixed(2) : 0; },
  runClippingAudit() {
    const issues = [];
    const p = state.playerPos;
    const ray = new THREE.Raycaster();
    const dirs = [
      new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
    ];
    for (const hOff of [0.55, 1.35]) {
      const origin = new THREE.Vector3(p.x, p.y + hOff, p.z);
      for (const d of dirs) {
        ray.set(origin, d);
        ray.far = 0.34;
        const hits = ray.intersectObjects(state.blockingMeshes, false);
        if (hits.length > 0 && hits[0].distance < 0.34) {
          issues.push(`Player clearance violation: dist=${hits[0].distance.toFixed(3)}m at y+${hOff}`);
        }
      }
    }
    const staticBoxes = [];
    if (level?.root) {
      level.root.traverse((m) => {
        if (m.isMesh && m.userData.blocking && m.geometry) {
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          if (m.geometry.boundingBox && !m.geometry.boundingBox.isEmpty()) {
            staticBoxes.push(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld));
          }
        }
      });
    }
    for (let gi = 0; gi < state.placedGroups.length; gi++) {
      const gBox = new THREE.Box3().setFromObject(state.placedGroups[gi]).expandByScalar(-0.22);
      if (gBox.isEmpty()) continue;
      const gSz = gBox.getSize(new THREE.Vector3());
      const gVol = Math.max(0.1, gSz.x * gSz.y * gSz.z);
      for (const sb of staticBoxes) {
        if (!gBox.intersectsBox(sb)) continue;
        const inter = gBox.clone().intersect(sb);
        const isz = inter.getSize(new THREE.Vector3());
        const ratio = (isz.x * isz.y * isz.z) / gVol;
        if (ratio > 0.16 && isz.y > 0.45 && Math.min(isz.x, isz.z) > 0.45) {
          issues.push(`Placed stamp #${gi} overlaps static solid by ${(ratio * 100).toFixed(1)}%`);
        }
      }
    }
    const np = narrator.mesh.position;
    for (const sb of staticBoxes) {
      if (sb.containsPoint(np)) {
        issues.push(`Narrator crow clips inside static solid at (${np.x.toFixed(2)}, ${np.y.toFixed(2)}, ${np.z.toFixed(2)})`);
        break;
      }
    }
    return {
      ok: issues.length === 0,
      issues,
      levelId: currentDef.id,
      blockingMeshCount: state.blockingMeshes.length,
      placedStampCount: state.placedGroups.length,
      cutCapCount: state.capMeshes.length,
      narratorSpokenCount: narrator.spokenLog.length,
    };
  },
};
