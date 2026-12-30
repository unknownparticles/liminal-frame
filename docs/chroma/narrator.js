/**
 * SHUTTER — Snarky In-World Narrator Companion (Soft Clay Matte Crow w/ Brass Monocle)
 * Fits Human: Fall Flat aesthetic. Follows near the player's peripheral flank,
 * avoids blocking the center reticle / photo frame, never clips into walls or floors,
 * and delivers witty reactive English + Chinese commentary with procedural voice blips.
 */
import * as THREE from './vendor/three.module.js';
import { PALETTE } from './palette.js';
import { matteMat } from './geometry.js';
import { sound } from './audio.js';
import { sampleGroundY } from './physics.js';

export const NARRATOR_LINES = {
  start: [
    {
      en: "Oh wonderful, another tourist with zero depth perception. Grab the postcard on the crate.",
      zh: "太好了，又来一个毫无空间感的游客。去木箱上拿那张明信片吧。",
      mood: "snark",
    },
  ],
  pickup_postcard_1: [
    {
      en: "Hold RMB to aim the photo at the gap, then LMB. Try not to glue it to your own forehead.",
      zh: "按住右键把照片对准缺口，再点左键生成。尽量别贴自己脑门上。",
      mood: "snark",
    },
  ],
  place_bridge_1: [
    {
      en: "Whoa, it didn't collapse! Even a broken clock builds a bridge twice a day.",
      zh: "哇，居然没塌！坏掉的钟一天也能搭对两次桥呢。",
      mood: "impressed",
    },
  ],
  pickup_camera: [
    {
      en: "A real camera AND two sheets of paper. Please don't waste them on selfies.",
      zh: "真相机加两张相纸。求你别拿来拍自拍。",
      mood: "snark",
    },
  ],
  shoot_stairs: [
    {
      en: "Look at you, stealing architecture like a licensed tourist. Aim it at the high terrace.",
      zh: "瞧瞧你，偷建筑跟持证游客似的。现在举起照片对准高台缺口吧。",
      mood: "snark",
    },
  ],
  place_stairs: [
    {
      en: "Slightly crooked, deeply questionable, completely climbable. I'll allow it.",
      zh: "有点歪，逻辑堪忧，但确实能爬。算你过关。",
      mood: "impressed",
    },
  ],
  shoot_sky: [
    {
      en: "A masterpiece of... literally nothing. Aim that sky photo at the cream wall to carve a hole.",
      zh: "一幅……啥也没有的杰作。把这张天空照片对准米色石墙就能切出门洞。",
      mood: "snark",
    },
  ],
  cut_wall: [
    {
      en: "Property damage as puzzle solving. Honestly, my favorite genre.",
      zh: "靠破坏公物解谜，说实话，我最爱的类型。",
      mood: "impressed",
    },
  ],
  fail_uncuttable: [
    {
      en: "That's solid iron-riveted slate, genius. Maybe read the room before cutting.",
      zh: "那是铆钉黑石板，天才。切之前先看清楚材质行吗。",
      mood: "mock",
    },
  ],
  fail_aim: [
    {
      en: "You can't cram a stone structure inside a wall. Step back and actually aim.",
      zh: "你不能把石桥硬塞进墙里。退后两步，好好对准缺口。",
      mood: "mock",
    },
  ],
  out_of_paper: [
    {
      en: "Out of paper already? Bold strategy. Hold R to pretend that never happened.",
      zh: "相纸这么快就用光了？很大胆的策略。按住 R 当作无事发生吧。",
      mood: "mock",
    },
  ],
  rewind: [
    {
      en: "Ah yes, the 'I totally meant to do that' button. Rewinding your tragic choices...",
      zh: "啊对，经典的“我故意的”按钮。正在撤回你惨烈的选择……",
      mood: "mock",
    },
  ],
  fall: [
    {
      en: "Gravity: 1. You: 0. Pulling you back before you embarrass us both.",
      zh: "重力 1 分，你 0 分。趁咱俩还没彻底丢人，先把你拉回来。",
      mood: "mock",
    },
  ],
  idle: [
    {
      en: "Hello? Did your keyboard disconnect, or are you just admiring my feathers?",
      zh: "喂？键盘断联了，还是在欣赏我这身哑光羽毛？",
      mood: "snark",
    },
    {
      en: "The clouds are drifting faster than your puzzle-solving right now.",
      zh: "天上的云飘得都比你解谜快。",
      mood: "mock",
    },
  ],
  pickup_paper: [
    {
      en: "Bonus paper! Try looking at that suspiciously plain cream wall on the left.",
      zh: "捡到额外相纸了！试试看看左侧那面可疑的米色石墙。",
      mood: "snark",
    },
  ],
  collectible: [
    {
      en: "Ooh, a secret golden star! Someone actually checks behind walls. Mildly impressed.",
      zh: "哟，隐藏的金色星辉！居然真有人检查暗墙，我稍微有点佩服了。",
      mood: "impressed",
    },
  ],
  pickup_postcard_2: [
    {
      en: "Back to borrowing postcards. Aim it at the final gap and claim your shiny hat.",
      zh: "又回来蹭明信片了。对准最后那个缺口，去领你的闪亮王冠吧。",
      mood: "snark",
    },
  ],
  complete_fast: [
    {
      en: "Wait, you finished THAT fast? Fine, I'll save my sharpest insults for Level 2.",
      zh: "等等，你居然这么快就通关了？行吧，最毒的吐槽留给第二关。",
      mood: "impressed",
    },
  ],
  complete_slow: [
    {
      en: "Took your sweet scenic time, didn't you? Still, a crown's a crown. Congrats, I guess.",
      zh: "一路观光慢悠悠的哈？不过王冠就是王冠，勉强恭喜你吧。",
      mood: "snark",
    },
  ],

  crank: [
    { en: "Turn the wheel, bend the geometry. Escher's lawyers are drafting a cease-and-desist.", zh: "摇动转柄，扭曲空间。埃舍尔的律师正在起草警告函。", mood: "snark" },
  ],
  jam: [
    { en: "Jammed solid by a cream counterweight. If only you had a way to erase cream stone...", zh: "被米色石块卡死了。要是你有什么办法能切掉米色石头就好了……", mood: "snark" },
  ],
  pickup_temporal: [
    { en: "Gold-foil Temporal Film! Hold R to rewind the world and this photo stays in your hand. Try not to break causality.", zh: "金箔时序相纸！按住 R 倒带世界时，用它拍的照片会留在你手里。尽量别把因果律玩坏。", mood: "impressed" },
  ],
  temporal_rewind: [
    { en: "Wall healed, photo kept! Congratulations, you just committed your first tasteful time paradox.", zh: "墙复原了，照片还在！恭喜你完成了人生第一次优雅的时间悖论。", mood: "impressed" },
  ],
  perspective_scale: [
    { en: "A tiny tabletop model turned into a giant ramp. Forced perspective: lying to physics with confidence.", zh: "桌面小模型一秒变巨型坡道。强制透视：理直气壮地忽悠物理引擎。", mood: "impressed" },
  ],
  mirage_aligned: [
    { en: "The crank and the Eye Tile lined up! Shoot it before your brain notices it's impossible.", zh: "转柄和眼睛石砖对准了！趁大脑还没反应过来这不科学，赶紧拍下来！", mood: "impressed" },
  ],
  recursive_shoot: [
    { en: "Photographing your own photo-stairs? We're two frames away from a stack overflow.", zh: "拍你自己刚变出来的楼梯？再套两层娃引擎就要栈溢出了。", mood: "snark" },
  ],
  portal_step: [
    { en: "Stepped straight through a snapshot across thirty meters of clouds. Airlines hate this one trick.", zh: "一步跨进照片，横穿三十米云海。航空公司恨透了这个小技巧。", mood: "impressed" },
  ],
  cut_window: [
    { en: "Nice peephole! Now frame what's hiding behind that wall.", zh: "好一扇窥视窗！现在透过洞口把后面的东西拍下来吧。", mood: "impressed" },
  ],
};

function buildCrowMesh() {
  const root = new THREE.Group();

  const bodyMat = matteMat(0x3a404a, { roughness: 0.90 });
  const bellyMat = matteMat(PALETTE.creamLight, { roughness: 0.92 });
  const beakMat = matteMat(PALETTE.accentGold, { roughness: 0.72 });
  const scarfMat = matteMat(PALETTE.accentCoral, { roughness: 0.88 });
  const brassMat = matteMat(0xc8a44d, { roughness: 0.35, metalness: 0.45 });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf8f6f0 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1b1917 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x7fd4dc,
    emissive: 0x3b8e99,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.2,
    transparent: true,
    opacity: 0.78,
  });

  // Plump matte clay body — single smooth vertex-colored sphere (zero seam / z-fighting!)
  const bodyGeo = new THREE.SphereGeometry(0.24, 28, 22);
  const posAttr = bodyGeo.attributes.position;
  const cols = new Float32Array(posAttr.count * 3);
  const darkCol = new THREE.Color(0x3a404a);
  const creamCol = new THREE.Color(PALETTE.creamLight);
  const tmpCol = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i), vy = posAttr.getY(i), vz = posAttr.getZ(i);
    const nx = vx / 0.155;
    const ny = (vy + 0.045) / 0.155;
    const d2 = nx * nx + ny * ny;
    const bellyMask = vz > 0.05 ? THREE.MathUtils.smoothstep(1.05 - d2, 0.0, 0.28) : 0;
    tmpCol.copy(darkCol).lerp(creamCol, bellyMask);
    cols[i * 3] = tmpCol.r;
    cols[i * 3 + 1] = tmpCol.g;
    cols[i * 3 + 2] = tmpCol.b;
  }
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const body = new THREE.Mesh(
    bodyGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0.0 })
  );
  body.scale.set(0.95, 1.08, 1.05);
  body.castShadow = true;
  root.add(body);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.24, 0.04);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 14), bodyMat);
  head.castShadow = true;
  headGroup.add(head);

  // Tuft feathers on top of head
  for (let i = -1; i <= 1; i++) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.10, 7), bodyMat);
    tuft.position.set(i * 0.035, 0.17, -0.02);
    tuft.rotation.z = -i * 0.22;
    tuft.rotation.x = -0.25;
    headGroup.add(tuft);
  }

  // Beak (two halves so mouth opens when talking!)
  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.15, 8), beakMat);
  upperBeak.rotation.x = Math.PI * 0.5;
  upperBeak.position.set(0, 0.01, 0.20);
  headGroup.add(upperBeak);

  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.11, 8), beakMat);
  lowerBeak.rotation.x = Math.PI * 0.5;
  lowerBeak.position.set(0, -0.028, 0.17);
  headGroup.add(lowerBeak);

  // Expressive Eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), eyeWhiteMat);
  eyeL.position.set(-0.075, 0.045, 0.135);
  const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), pupilMat);
  pupilL.position.set(-0.075, 0.045, 0.17);

  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), eyeWhiteMat);
  eyeR.position.set(0.075, 0.045, 0.135);
  const pupilR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), pupilMat);
  pupilR.position.set(0.075, 0.045, 0.17);
  headGroup.add(eyeL, pupilL, eyeR, pupilR);

  // Snarky tilted eyebrows
  const browGeo = new THREE.BoxGeometry(0.085, 0.02, 0.024);
  const browL = new THREE.Mesh(browGeo, bodyMat);
  browL.position.set(-0.075, 0.095, 0.155);
  browL.rotation.z = -0.22;
  const browR = new THREE.Mesh(browGeo, bodyMat);
  browR.position.set(0.075, 0.095, 0.155);
  browR.rotation.z = 0.28;
  headGroup.add(browL, browR);

  // Brass camera-lens monocle on right eye (signature photography touch!)
  const monocleRim = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.011, 8, 18), brassMat);
  monocleRim.position.set(0.075, 0.045, 0.175);
  const monocleGlass = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), lensMat);
  monocleGlass.position.set(0.075, 0.045, 0.176);
  headGroup.add(monocleRim, monocleGlass);

  root.add(headGroup);

  // Terracotta scarf around neck
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.042, 8, 18), scarfMat);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.set(0, 0.12, 0.02);
  root.add(scarf);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.025), scarfMat);
  scarfTail.position.set(-0.11, 0.04, -0.14);
  scarfTail.rotation.set(0.35, 0, 0.2);
  root.add(scarfTail);

  // Stubby flapping clay wings
  const wingGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const wingLPivot = new THREE.Group();
  wingLPivot.position.set(-0.21, 0.04, -0.02);
  const wingL = new THREE.Mesh(wingGeo, bodyMat);
  wingL.scale.set(0.35, 0.65, 1.15);
  wingL.position.set(-0.07, -0.02, 0);
  wingL.castShadow = true;
  wingLPivot.add(wingL);

  const wingRPivot = new THREE.Group();
  wingRPivot.position.set(0.21, 0.04, -0.02);
  const wingR = new THREE.Mesh(wingGeo, bodyMat);
  wingR.scale.set(0.35, 0.65, 1.15);
  wingR.position.set(0.07, -0.02, 0);
  wingR.castShadow = true;
  wingRPivot.add(wingR);

  root.add(wingLPivot, wingRPivot);

  // Tail feathers
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.18), bodyMat);
  tail.position.set(0, -0.06, -0.24);
  tail.rotation.x = 0.28;
  root.add(tail);

  return { root, headGroup, lowerBeak, wingLPivot, wingRPivot, monocleGlass, browL, browR };
}

export class SnarkyNarrator {
  constructor(scene, dom) {
    this.scene = scene;
    this.dom = dom; // { bubble, en, zh, moodDot }
    this.parts = buildCrowMesh();
    this.mesh = this.parts.root;
    this.mesh.position.set(-1.9, 1.85, 2.2);
    this.scene.add(this.mesh);

    this.currentPos = this.mesh.position.clone();
    this.talkTimer = 0;
    this.bubbleTimer = 0;
    this.idleTimer = 0;
    this.lastPlayerPos = new THREE.Vector3();
    this.lastLineEvent = '';
    this.cooldowns = new Map();
    this.lineIndices = new Map();
    this.spokenLog = [];
    this.levelLines = {};
    this.raycaster = new THREE.Raycaster();
  }

  setLevelLines(linesMap = {}) {
    this.levelLines = linesMap || {};
    this.cooldowns.clear();
    this.lineIndices.clear();
  }

  say(eventKey, { force = false, duration = 5.4 } = {}) {
    const list = this.levelLines[eventKey] || NARRATOR_LINES[eventKey];
    if (!list || list.length === 0) return null;

    const now = performance.now();
    const lastT = this.cooldowns.get(eventKey) || 0;
    if (!force && now - lastT < 4200) return null;
    this.cooldowns.set(eventKey, now);

    const idx = this.lineIndices.get(eventKey) || 0;
    const line = list[idx % list.length];
    this.lineIndices.set(eventKey, idx + 1);

    this.lastLineEvent = eventKey;
    this.talkTimer = Math.min(2.6, Math.max(1.1, line.en.length * 0.028));
    this.bubbleTimer = duration;
    this.idleTimer = 0;

    if (this.dom?.bubble) {
      this.dom.en.textContent = line.en;
      this.dom.zh.textContent = line.zh;
      this.dom.bubble.dataset.mood = line.mood || 'snark';
      this.dom.bubble.classList.remove('hidden');
      this.dom.bubble.classList.remove('pop');
      void this.dom.bubble.offsetWidth;
      this.dom.bubble.classList.add('pop');
    }

    sound.playNarratorBlip(line.mood || 'snark', Math.min(9, Math.max(4, Math.round(line.en.length / 10))));
    this.spokenLog.push({ event: eventKey, en: line.en, zh: line.zh });
    return line;
  }

  resetIdle() {
    this.idleTimer = 0;
  }

  update(dt, tSec, state) {
    // Track idle timer only during active play
    if (state.started && !state.completed && !state.rewinding) {
      const moved = state.playerPos.distanceTo(this.lastPlayerPos);
      if (moved > 0.02 || state.aiming || state.photoAiming) {
        this.idleTimer = 0;
      } else {
        this.idleTimer += dt;
        if (this.idleTimer > 11.5 && this.bubbleTimer <= 0) {
          this.say('idle', { duration: 5.0 });
        }
      }
    }
    this.lastPlayerPos.copy(state.playerPos);

    // Bubble countdown
    if (this.bubbleTimer > 0) {
      this.bubbleTimer = Math.max(0, this.bubbleTimer - dt);
      if (this.bubbleTimer === 0 && this.dom?.bubble) {
        this.dom.bubble.classList.add('hidden');
      }
    }
    if (this.talkTimer > 0) this.talkTimer = Math.max(0, this.talkTimer - dt);

    // Compute desired peripheral hover spot (front-left flank, moves wider when aiming so it NEVER blocks!)
    const fwd = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    const right = new THREE.Vector3(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
    const eye = new THREE.Vector3(state.playerPos.x, state.playerPos.y + state.eyeHeight, state.playerPos.z);

    const isAimingAny = state.aiming || state.photoAiming;
    const sideSign = -1; // Left peripheral flank (right hand holds photo/camera)
    const sideDist = isAimingAny ? 2.65 : 1.75;
    const fwdDist = isAimingAny ? 1.55 : 2.35;
    const hoverY = 0.24 + Math.sin(tSec * 2.7) * 0.10;

    let desired = eye.clone()
      .addScaledVector(fwd, fwdDist)
      .addScaledVector(right, sideSign * sideDist);
    desired.y += hoverY;

    // Anti-clipping: raycast from player eye toward desired position; pull closer if a wall is in the way
    const toDesired = desired.clone().sub(eye);
    const maxD = toDesired.length();
    if (maxD > 0.1 && state.blockingMeshes && state.blockingMeshes.length > 0) {
      this.raycaster.set(eye, toDesired.clone().normalize());
      this.raycaster.far = maxD + 0.55;
      const hits = this.raycaster.intersectObjects(state.blockingMeshes, false);
      if (hits.length > 0 && hits[0].distance < maxD + 0.45) {
        const safeD = Math.max(1.15, hits[0].distance - 0.55);
        desired = eye.clone().addScaledVector(toDesired.normalize(), safeD);
      }
    }

    // Keep safely above walkable floor
    const floorY = sampleGroundY(desired, state.walkableMeshes || []);
    if (floorY !== null && desired.y < floorY + 0.95) {
      desired.y = floorY + 0.95;
    }

    // Smooth spring follow
    const lerpAmt = Math.min(1, dt * 4.2);
    this.currentPos.lerp(desired, lerpAmt);
    this.mesh.position.copy(this.currentPos);

    // Always face toward the player's eyes with a cheeky head tilt
    this.mesh.lookAt(eye.x, eye.y - 0.08, eye.z);

    // Wing flap + beak chatter + monocle glow when talking
    const flapSpeed = this.talkTimer > 0 ? 15.0 : 8.5;
    const flapAmp = this.talkTimer > 0 ? 0.55 : 0.32;
    const flap = Math.sin(tSec * flapSpeed) * flapAmp;
    this.parts.wingLPivot.rotation.z = 0.25 + flap;
    this.parts.wingRPivot.rotation.z = -0.25 - flap;

    if (this.talkTimer > 0) {
      const chatter = Math.abs(Math.sin(tSec * 24.0));
      this.parts.lowerBeak.position.y = -0.028 - chatter * 0.032;
      this.parts.headGroup.rotation.z = Math.sin(tSec * 9.0) * 0.10;
      this.parts.monocleGlass.material.emissiveIntensity = 0.55 + chatter * 0.85;
    } else {
      this.parts.lowerBeak.position.y = -0.028;
      this.parts.headGroup.rotation.z = Math.sin(tSec * 1.4) * 0.05;
      this.parts.monocleGlass.material.emissiveIntensity = 0.35;
    }
  }
}
