/**
 * LIMINAL FRAME v6 — Levels 2, 3, 4 (Redesigned Multi-Step Bespoke Puzzles)
 * - Level 2: THE ENDLESS ARCADE  (Cut-to-Frame Peephole + Multi-Wing Arcade + Optional Bridge Shot)
 * - Level 3: THE TURNING ARCH    (Double Crank + Rotated Stair Photography + Jammed Counterweight + Escher Double-Arch)
 * - Level 4: THE DRAINED POOL    (Forced-Perspective 2.5x Miniature Ramp + Crank+Eye-Tile Aligned Mirage)
 */
import * as THREE from './vendor/three.module.js';
import { PALETTE } from './palette.js';
import {
  matteMat, makeBox,
  buildIsland, buildRailing, buildCuttableWall, buildUncuttableWall,
  buildStoneBridge, buildStaircase,
  buildCottage, buildPavilion, buildTree, buildBush,
  buildCrate, buildBarrel, buildBench, buildStreetLamp, buildPottedPlant,
  buildWindmill, buildCloud, buildLightRibbon,
  buildCameraPedestal, buildPaperPickup, buildCollectibleRelic, buildGoalCrown,
  buildCrank, buildEyeTile,
  buildArcadeCorridor, buildEscherDoubleArch, buildDivingTower, buildMiniatureRamp,
} from './geometry.js';

function addClouds(root, animated, specs) {
  for (const [x, y, z, s, spd, ph] of specs) {
    const cl = buildCloud(x, y, z, s);
    root.add(cl);
    animated.clouds.push({ mesh: cl, baseX: x, speed: spd, phase: ph });
  }
}

// ============================================================================
// LEVEL 2: THE ENDLESS ARCADE (Cut-a-Window-to-Frame + Colonnade Layout)
// ============================================================================
export function buildLevel2(scene) {
  const root = new THREE.Group();
  const animated = { windmills: [], clouds: [], crown: null, collectible: null };
  const pickups = [];
  const snapAnchors = [];
  const targetGuideSpecs = [];

  // Island A: Endless Arcade Entry Corridor (z: +7 to -11)
  root.add(buildIsland(0, 0, -2.0, 10.0, 18.0, { curb: true }));
  root.add(buildArcadeCorridor(0, 0, -2.0, 5, 3.2, 6.6, 4.3));
  root.add(buildStreetLamp(-3.8, 0, 4.8));
  root.add(buildStreetLamp(3.8, 0, 4.8));
  root.add(buildPottedPlant(-3.8, 0, -1.0));
  root.add(buildBench(-3.9, 0, -5.0, Math.PI * 0.5));
  root.add(buildTree(-4.2, 0, -9.2, 0.9));

  // Camera + STRICT 2 Regular Paper (1 for sky-cut peephole, 1 for stair through peephole)
  const camPed = buildCameraPedestal(0, 0, -3.5);
  root.add(camPed);
  pickups.push({ id: 'l2_camera', type: 'camera', amount: 2, pos: new THREE.Vector3(0, 1.5, -3.5), visual: camPed.userData.cameraVisual, taken: false });

  // Cream Partition Wall along East Arcade (blocks sight of the Side Courtyard Stair!)
  root.add(buildCuttableWall(4.5, 0, -7.2, 5.2, 4.1, 0.62, { rotY: Math.PI * 0.5, cutGroupId: 'l2_peep_wall' }));
  // Riveted dark-slate pillars flanking the cuttable partition so player reads the contrast clearly
  root.add(buildUncuttableWall(4.5, 0, -4.1, 1.1, 4.1, 0.72, Math.PI * 0.5));
  root.add(buildUncuttableWall(4.5, 0, -10.3, 1.1, 4.1, 0.72, Math.PI * 0.5));

  // Side Courtyard Islet (East, visible ONLY once you cut a window in l2_peep_wall!)
  root.add(buildIsland(11.0, 0, -7.2, 7.6, 7.2, { curb: true }));
  const refStairs = buildStaircase(3.0, 3.2, 5.6);
  refStairs.position.set(8.2, 0, -7.2);
  refStairs.rotation.y = -Math.PI * 0.5; // climbs East (+X) away from the player looking through the peephole!
  refStairs.traverse((m) => {
    if (m.isMesh) {
      m.userData.capturable = true;
      m.userData.requiresCutFlag = 'l2_peep_wall';
      m.userData.photoTag = 'l2_arcade_stairs';
    }
  });
  root.add(refStairs);
  root.add(buildTree(13.6, 0, -9.8, 0.85));

  // Causeway connecting Arcade Entry to Sunken Rotunda
  root.add(buildIsland(0, 0, -13.5, 4.6, 5.4, { curb: true }));
  root.add(buildRailing(-2.0, -11.2, -2.0, -15.8, 0));
  root.add(buildRailing(2.0, -11.2, 2.0, -15.8, 0));

  // Island B: Sunken Rotunda (z: -16 to -26)
  root.add(buildIsland(0, 0, -21.0, 14.0, 10.0, { curb: true }));
  root.add(buildCottage(-5.2, 0, -20.5, Math.PI * 0.5));
  root.add(buildCrate(4.8, 0, -18.2, 0.82, 0.3));
  root.add(buildBarrel(5.5, 0, -19.2));
  root.add(buildLightRibbon([[0, 0, 5.0], [0, 0, -3.5], [0, 0, -20.5]]));

  // Island C: Upper Arcade Terrace (y = 3.2, z: -29.2 to -39.2)
  root.add(buildIsland(0, 3.2, -34.2, 13.0, 10.0, { curb: true }));
  root.add(buildArcadeCorridor(0, 3.2, -34.2, 3, 3.0, 6.6, 4.0));
  root.add(buildStreetLamp(-5.2, 3.2, -37.8));
  root.add(buildStreetLamp(5.2, 3.2, -37.8));

  // Snap Anchor for developing the peephole-captured stairs from Sunken Rotunda up to Island C!
  // Source stair is at x=8.2..13.8 when shot from x=2.0 -> camera-local z = -6.2..-11.8
  // Standing at (0, 0, -18.0) facing North places it at z = -24.2..-29.8 cleanly onto Island C!
  snapAnchors.push({
    id: 'l2_stairs_anchor',
    pos: new THREE.Vector3(0, 0, -18.0),
    yaw: 0,
    radius: 3.4,
    maxYawDiff: 0.72,
    matchTag: 'l2_arcade_stairs',
  });
  targetGuideSpecs.push({ id: 'l2_stairs_guide', x: 0, y: 1.6, z: -27.0, w: 3.3, h: 3.2, d: 5.8, forTag: 'l2_arcade_stairs' });

  // Upper Balcony Postcard (bridges final chasm from Island C to Crown Pavilion)
  const benchC = buildBench(-4.6, 3.2, -36.5, 0.3);
  root.add(benchC);
  const refBridgeFinal = buildStoneBridge(8.4, 3.0);
  refBridgeFinal.position.set(-16.0, 3.2, -36.0);
  root.add(refBridgeFinal);

  snapAnchors.push({
    id: 'l2_gap2_anchor',
    pos: new THREE.Vector3(0, 3.2, -37.8),
    yaw: 0,
    radius: 3.0,
    maxYawDiff: 0.7,
    matchTag: 'l2_postcard_final',
  });
  targetGuideSpecs.push({ id: 'l2_gap2_guide', x: 0, y: 3.2, z: -42.7, w: 3.2, h: 0.6, d: 7.0, forTag: 'l2_postcard_final' });

  // Distinct Collectible #2 Trick: 1-Paper Refill on East Balcony + Capturable East Arch Bridge -> Relic Plinth!
  const paperEast = buildPaperPickup(5.0, 3.2, -32.2);
  root.add(paperEast);
  pickups.push({ id: 'l2_paper_east', type: 'paper', amount: 1, pos: new THREE.Vector3(5.0, 3.78, -32.2), visual: paperEast, taken: false });

  const refEastBridge = buildStoneBridge(8.4, 3.0);
  refEastBridge.rotation.y = Math.PI * 0.5;
  refEastBridge.position.set(11.2, 3.2, -29.5);
  refEastBridge.traverse((m) => { if (m.isMesh) { m.userData.capturable = true; m.userData.photoTag = 'l2_east_bridge'; } });
  root.add(refEastBridge);

  // Relic #2 Floating Plinth (East of Island C)
  root.add(buildIsland(14.9, 3.2, -34.2, 5.4, 5.4, { curb: true }));
  const relic = buildCollectibleRelic(13.4, 3.2, -34.2);
  root.add(relic);
  animated.collectible = { pos: new THREE.Vector3(13.4, 4.2, -34.2), visual: relic };

  snapAnchors.push({
    id: 'l2_relic_bridge',
    pos: new THREE.Vector3(4.6, 3.2, -34.2),
    yaw: -Math.PI * 0.5,
    radius: 3.0,
    maxYawDiff: 0.7,
    matchTag: 'l2_east_bridge',
  });

  // Island D: Crown Pavilion (y = 3.2, z: -46.2 to -54.2)
  root.add(buildIsland(0, 3.2, -50.2, 10.0, 8.0, { curb: true }));
  root.add(buildPavilion(0, 3.2, -51.0, 4.8, 4.8, 3.8));
  const crown = buildGoalCrown(0, 3.2, -51.0);
  root.add(crown);
  animated.crown = { pos: new THREE.Vector3(0, 4.9, -51.0), visual: crown };

  const wm = buildWindmill(16.0, 0, -21.0, 1.0);
  root.add(wm);
  animated.windmills.push(wm);
  addClouds(root, animated, [
    [-20, 14, -14, 1.4, 0.35, 0], [22, 16, -30, 1.5, 0.3, 1.7], [-18, 12, -48, 1.3, 0.4, 3.1],
  ]);

  scene.add(root);
  return {
    root,
    photoFar: 16.0,
    cranks: [],
    mirages: [],
    snapAnchors,
    targetGuideSpecs,
    crownY: 3.2,
    spawnPos: new THREE.Vector3(0, 0, 5.2),
    spawnYaw: 0,
    spawnPitch: 0.02,
    pickups,
    animated,
    postcardSpecs: [
      {
        id: 'l2_postcard_final',
        pickupPos: new THREE.Vector3(-4.6, 3.92, -36.5),
        captureCamPos: new THREE.Vector3(-16.0, 4.85, -31.0),
        captureLookAt: new THREE.Vector3(-16.0, 4.85, -37.0),
        sourceGroup: refBridgeFinal,
      },
    ],
  };
}

// ============================================================================
// LEVEL 3: THE TURNING ARCH (Double Crank + Rotated Stair Photo + Jammed Counterweight)
// ============================================================================
export function buildLevel3(scene) {
  const root = new THREE.Group();
  const animated = { windmills: [], clouds: [], crown: null, collectible: null };
  const pickups = [];
  const cranks = [];
  const snapAnchors = [];
  const targetGuideSpecs = [];

  // Island A: Entry Plaza (z: +7 to -2)
  root.add(buildIsland(0, 0, 2.5, 11.0, 9.0, { curb: true }));
  root.add(buildTree(-4.2, 0, 5.2, 0.95));
  root.add(buildTree(4.2, 0, 5.2, 0.9));
  root.add(buildStreetLamp(3.8, 0, -0.8));

  // Camera + STRICT 2 Regular Paper (Paper 1 = rotated stair, Paper 2 = sky-cut jammed counterweight)
  const camPed = buildCameraPedestal(0, 0, 1.2);
  root.add(camPed);
  pickups.push({ id: 'l3_camera', type: 'camera', amount: 2, pos: new THREE.Vector3(0, 1.5, 1.2), visual: camPed.userData.cameraVisual, taken: false });

  // Crank #1: Rotates Entry Bridge (and aligns Relic #3 Under-Arch Causeway on 2nd turn!)
  const crank1Obj = buildCrank(-3.2, 0, -0.8);
  root.add(crank1Obj);

  const turntable1 = new THREE.Group();
  turntable1.position.set(0, 0, -7.8);
  const bridge1 = buildStoneBridge(11.6, 3.2);
  bridge1.position.set(0, 0, 0);
  turntable1.add(bridge1);
  turntable1.rotation.y = Math.PI * 0.5; // Starts East-West (misaligned!)
  root.add(turntable1);

  // Relic #3 Island (West of Turntable #1 — connected by a side spur from Island A when Crank #1 is East-West!)
  root.add(buildIsland(-8.2, 0, -7.8, 5.4, 5.4, { curb: true }));
  const relic = buildCollectibleRelic(-8.2, 0, -7.8);
  root.add(relic);
  animated.collectible = { pos: new THREE.Vector3(-8.2, 1.0, -7.8), visual: relic };
  // Side spur on Island A East/West? Even cooler: an extra rotating causeway arm connecting Island A West (-5.5, -2) to (-7.5, -7.8) when Crank #1 turns 2 times!
  const relicSpurPivot = new THREE.Group();
  relicSpurPivot.position.set(-5.2, 0, -4.8);
  const relicSpur = buildStoneBridge(6.2, 2.4);
  relicSpur.position.set(0, 0, 0);
  relicSpurPivot.add(relicSpur);
  relicSpurPivot.rotation.y = Math.PI * 0.5; // misaligned at turns=0, aligned along Z at turns=1? Let's make it align at turns=2 (180 deg from 0 -> starts at Math.PI*0.25, step Math.PI*0.5? Better: starts at 0 so turns=2 gives Math.PI -> aligned along -Z/-X!).
  // Actually, even cleaner: turntable1 itself bridges (-5.8 to +5.8) along X when turns=0 or turns=2! Just add a short fixed walkway from Island A (+5.2, 0, -2) to (+5.2, 0, -7.8) on the EAST so when turntable1 is East-West (turns=2), you can walk right across turntable1 to Relic #3 at (-10.2, 0, -7.8)!
  root.remove(relicSpurPivot);
  root.add(buildIsland(5.8, 0, -4.8, 2.8, 6.4, { curb: true }));

  cranks.push({
    id: 'l3_crank1',
    pos: new THREE.Vector3(-3.2, 0.9, -0.8),
    wheel: crank1Obj.userData.wheel,
    targetGroup: turntable1,
    currentRotY: Math.PI * 0.5,
    targetRotY: Math.PI * 0.5,
    stepAngle: Math.PI * 0.5,
    turns: 0,
  });

  // Island B: Monument Valley Escher Double-Arch Courtyard (z: -13.5 to -25.5)
  root.add(buildIsland(0, 0, -19.5, 14.0, 12.0, { curb: true }));
  root.add(buildEscherDoubleArch(0, 0, -19.5, 9.8, 6.2));
  root.add(buildBench(-5.4, 0, -16.0, 0.6));
  root.add(buildPottedPlant(-5.4, 0, -23.0));
  root.add(buildLightRibbon([[0, 0, 4.8], [0, 0, -1.8], [0, 0, -19.5]]));

  // Turntable #2 (East Islet): Rotating Staircase controlled by Crank #2!
  root.add(buildIsland(11.0, 0, -19.5, 8.2, 8.2, { curb: true }));
  const crank2Obj = buildCrank(4.8, 0, -16.8);
  root.add(crank2Obj);

  const turntable2 = new THREE.Group();
  turntable2.position.set(11.0, 0, -19.5);
  const turnStair = buildStaircase(3.0, 3.2, 5.6);
  turnStair.position.set(0, 0, 2.8); // centered around origin so it rotates cleanly in place!
  turnStair.traverse((m) => {
    if (m.isMesh) {
      m.userData.capturable = true;
      m.userData.photoTag = 'l3_turn_stairs';
    }
  });
  turntable2.add(turnStair);
  turntable2.rotation.y = 0; // Starts climbing North (sideways when viewed from West!). Turn Crank #2 once (-PI/2) -> climbs East (+X), away from player!
  root.add(turntable2);

  cranks.push({
    id: 'l3_crank2',
    pos: new THREE.Vector3(4.8, 0.9, -16.8),
    wheel: crank2Obj.userData.wheel,
    targetGroup: turntable2,
    currentRotY: 0,
    targetRotY: 0,
    stepAngle: -Math.PI * 0.5,
    turns: 0,
  });

  // Island C: Upper Escher Summit (y = 3.2, z: -29.2 to -39.2)
  root.add(buildIsland(0, 3.2, -34.2, 12.0, 10.0, { curb: true }));
  root.add(buildStreetLamp(-4.8, 3.2, -31.0));
  root.add(buildStreetLamp(4.8, 3.2, -31.0));

  // Snap Anchor for rotated staircase from Island B up to Island C
  // When shot from (3.2, 0, -19.5) looking East after Crank #2 turns 1x: stair spans camera-local z = -5.0..-10.6
  snapAnchors.push({
    id: 'l3_stairs_anchor',
    pos: new THREE.Vector3(0, 0, -19.2),
    yaw: 0,
    radius: 3.4,
    maxYawDiff: 0.72,
    matchTag: 'l3_turn_stairs',
  });
  targetGuideSpecs.push({ id: 'l3_stairs_guide', x: 0, y: 1.6, z: -27.0, w: 3.3, h: 3.2, d: 5.8, forTag: 'l3_turn_stairs' });

  // Crank #3 on Island C — JAMMED by a Cream Counterweight Pillar!
  const crank3Obj = buildCrank(-2.6, 3.2, -37.2);
  root.add(crank3Obj);
  root.add(buildCuttableWall(-4.6, 3.2, -37.2, 2.2, 3.6, 1.0, { rotY: 0, cutGroupId: 'l3_counterweight' }));
  root.add(buildUncuttableWall(4.2, 3.2, -37.2, 2.2, 3.2, 0.8, 0));

  const drawbridgePivot = new THREE.Group();
  drawbridgePivot.position.set(0, 3.2, -43.2);
  const drawbridge = buildStoneBridge(8.6, 3.2);
  drawbridgePivot.add(drawbridge);
  drawbridgePivot.rotation.y = Math.PI * 0.5; // Starts misaligned East-West
  root.add(drawbridgePivot);

  cranks.push({
    id: 'l3_crank3',
    pos: new THREE.Vector3(-2.6, 4.1, -37.2),
    wheel: crank3Obj.userData.wheel,
    targetGroup: drawbridgePivot,
    currentRotY: Math.PI * 0.5,
    targetRotY: Math.PI * 0.5,
    stepAngle: Math.PI * 0.5,
    turns: 0,
    requiredCutFlag: 'l3_counterweight',
  });

  // Island D: Escher Crown Altar (y = 3.2, z: -47.2 to -55.2)
  root.add(buildIsland(0, 3.2, -51.2, 10.0, 8.0, { curb: true }));
  root.add(buildPavilion(0, 3.2, -52.0, 4.8, 4.8, 3.8));
  const crown = buildGoalCrown(0, 3.2, -52.0);
  root.add(crown);
  animated.crown = { pos: new THREE.Vector3(0, 4.9, -52.0), visual: crown };

  addClouds(root, animated, [
    [-22, 15, -16, 1.5, 0.3, 0.5], [22, 17, -34, 1.4, 0.35, 2.1], [-16, 13, -50, 1.3, 0.3, 3.8],
  ]);

  scene.add(root);
  return {
    root,
    photoFar: 15.0,
    cranks,
    mirages: [],
    snapAnchors,
    targetGuideSpecs,
    crownY: 3.2,
    spawnPos: new THREE.Vector3(0, 0, 5.2),
    spawnYaw: 0,
    spawnPitch: 0.02,
    pickups,
    animated,
    postcardSpecs: [],
  };
}

// ============================================================================
// LEVEL 4: THE DRAINED POOL (Forced-Perspective 2.5x Miniature + Crank+Eye-Tile Mirage)
// ============================================================================
export function buildLevel4(scene) {
  const root = new THREE.Group();
  const animated = { windmills: [], clouds: [], crown: null, collectible: null };
  const pickups = [];
  const cranks = [];
  const mirages = [];
  const snapAnchors = [];
  const targetGuideSpecs = [];

  // Island A: Drained Pool Basin (y = 0, z: +5 to -11)
  root.add(buildIsland(0, 0, -3.0, 15.0, 16.0, { curb: true }));
  // Matte-clay pool lane stripes on the basin floor (non-blocking visual)
  for (const lx of [-3.2, 0, 3.2]) {
    const lane = makeBox(0.22, 0.03, 13.0, PALETTE.accentTeal, { radius: 0.01 });
    lane.position.set(lx, 0.015, -3.0);
    root.add(lane);
  }
  // Skylight colonnade flanking the drained pool
  for (const sx of [-6.4, 6.4]) {
    for (const sz of [3.0, -2.5, -8.0]) {
      const col = makeBox(0.62, 5.2, 0.62, PALETTE.creamLight, { radius: 0.05, blocking: true });
      col.position.set(sx, 2.6, sz);
      root.add(col);
    }
    const topBeam = makeBox(0.76, 0.52, 13.5, PALETTE.coping, { radius: 0.05 });
    topBeam.position.set(sx, 5.4, -2.5);
    root.add(topBeam);
  }

  // Camera + STRICT 2 Regular Paper (Paper 1 = 2.5x miniature ramp, Paper 2 = Eye-Tile Mirage Bridge)
  const camPed = buildCameraPedestal(-3.0, 0, -1.5);
  root.add(camPed);
  pickups.push({ id: 'l4_camera', type: 'camera', amount: 2, pos: new THREE.Vector3(-3.0, 1.5, -1.5), visual: camPed.userData.cameraVisual, taken: false });

  // Brass Display Plinth holding the 1:2.5 Miniature Stone Ramp!
  const plinth = makeBox(1.8, 0.99, 3.4, PALETTE.plinth, { radius: 0.05, blocking: true });
  plinth.position.set(3.8, 0.495, -6.2);
  root.add(plinth);
  const miniRamp = buildMiniatureRamp(0.4, { perspectiveScale: 2.5, photoTag: 'l4_mini_ramp' });
  miniRamp.position.set(3.8, 0.99, -4.8);
  root.add(miniRamp);
  root.add(buildLightRibbon([[0, 0, 3.2], [-3.0, 0, -1.5], [3.8, 0, -2.2], [0, 0, -7.0]]));

  // Island B: Upper Pool Gallery (y = 3.4, z: -16.5 to -28.5)
  root.add(buildIsland(0, 3.4, -22.5, 15.0, 12.0, { curb: true }));
  root.add(buildDivingTower(-5.2, 3.4, -24.5, 3.5));
  root.add(buildDivingTower(5.2, 3.4, -24.5, 3.5));
  root.add(buildBench(-5.4, 3.4, -19.5, 0.4));

  // Snap Anchor for the 2.5x Forced-Perspective Giant Ramp!
  // Shot from (3.8, 0, -2.2) looking North (yaw=0, pitch=0): mini ramp spans camera-local z = -2.6..-5.4
  // Scaled by 2.5x -> z = -6.5..-13.5, y = 0..3.4!
  // Standing at (0, 0, -4.0) facing North places it at z = -10.5..-17.5, climbing cleanly from Island A onto Island B!
  snapAnchors.push({
    id: 'l4_giant_ramp_anchor',
    pos: new THREE.Vector3(0, 0, -4.0),
    yaw: 0,
    radius: 4.5,
    maxYawDiff: 0.75,
    matchTag: 'l4_mini_ramp',
  });
  targetGuideSpecs.push({ id: 'l4_ramp_guide', x: 0, y: 1.7, z: -13.8, w: 3.4, h: 3.4, d: 7.0, forTag: 'l4_mini_ramp' });

  // Crank #1 + Eye Tile Mirage across the Skylight Atrium!
  const crank1Obj = buildCrank(-3.4, 3.4, -26.2);
  root.add(crank1Obj);

  const eyeTile = buildEyeTile(0, 3.4, -26.2);
  root.add(eyeTile);

  // Decorative rotating skylight ring driven by Crank #1
  const skyRing = new THREE.Group();
  skyRing.position.set(0, 3.4, -32.5);
  const archTop = makeBox(6.8, 0.42, 0.55, PALETTE.accentGold, { radius: 0.04 });
  archTop.position.set(0, 4.4, 0);
  skyRing.add(archTop);
  skyRing.rotation.y = Math.PI * 0.5;
  root.add(skyRing);

  cranks.push({
    id: 'l4_crank1',
    pos: new THREE.Vector3(-3.4, 4.3, -26.2),
    wheel: crank1Obj.userData.wheel,
    targetGroup: skyRing,
    currentRotY: Math.PI * 0.5,
    targetRotY: Math.PI * 0.5,
    stepAngle: Math.PI * 0.5,
    turns: 0,
  });

  // Mirage Bridge (ONLY capturable when Crank #1 turns%4 === 1 AND player stands on Eye Tile!)
  const mirageBridge = buildStoneBridge(8.8, 3.2);
  mirageBridge.position.set(0, 3.4, -32.5);
  mirageBridge.visible = false; // Appears when Crank #1 aligns!
  mirageBridge.traverse((m) => {
    if (m.isMesh) {
      m.userData.walkable = false; // NOT walkable until photographed & developed!
      m.userData.blocking = false;
      m.userData.capturable = false;
      m.userData.photoTag = 'l4_mirage_bridge';
      m.material = m.material.clone();
      m.material.transparent = true;
      m.material.opacity = 0.72;
    }
  });
  root.add(mirageBridge);

  mirages.push({
    id: 'l4_mirage1',
    group: mirageBridge,
    eyePos: new THREE.Vector3(0, 3.4, -26.2),
    eyeRadius: 2.3,
    requiredCrankIdx: 0,
    requiredMod: 4,
    requiredTurnsMod: 1,
  });

  snapAnchors.push({
    id: 'l4_mirage1_anchor',
    pos: new THREE.Vector3(0, 3.4, -26.2),
    yaw: 0,
    radius: 3.0,
    maxYawDiff: 0.7,
    matchTag: 'l4_mirage_bridge',
  });
  targetGuideSpecs.push({ id: 'l4_mirage_guide', x: 0, y: 3.4, z: -32.5, w: 3.3, h: 0.6, d: 8.0, forTag: 'l4_mirage_bridge' });

  // Collectible #4 Trick: Poolside Postcard on West Bench -> bridge West to Floating Diving Plinth!
  const refRelicBridge = buildStoneBridge(8.4, 3.0);
  refRelicBridge.position.set(42.0, 3.4, -22.5);
  root.add(refRelicBridge);

  root.add(buildIsland(-17.0, 3.4, -22.5, 5.6, 5.6, { curb: true }));
  const relic = buildCollectibleRelic(-17.0, 3.4, -22.5);
  root.add(relic);
  animated.collectible = { pos: new THREE.Vector3(-17.0, 4.4, -22.5), visual: relic };

  snapAnchors.push({
    id: 'l4_relic_anchor',
    pos: new THREE.Vector3(-6.2, 3.4, -22.5),
    yaw: Math.PI * 0.5,
    radius: 3.0,
    maxYawDiff: 0.7,
    matchTag: 'l4_postcard_relic',
  });

  // Island C: Skylight Crown Deck (y = 3.4, z: -36.5 to -45.5)
  root.add(buildIsland(0, 3.4, -41.0, 10.0, 9.0, { curb: true }));
  root.add(buildPavilion(0, 3.4, -42.0, 4.8, 4.8, 3.8));
  const crown = buildGoalCrown(0, 3.4, -42.0);
  root.add(crown);
  animated.crown = { pos: new THREE.Vector3(0, 5.1, -42.0), visual: crown };

  addClouds(root, animated, [
    [-20, 14, -10, 1.4, 0.3, 0.8], [22, 16, -28, 1.5, 0.35, 2.5], [-18, 13, -44, 1.3, 0.3, 4.1],
  ]);

  scene.add(root);
  return {
    root,
    photoFar: 15.0,
    cranks,
    mirages,
    snapAnchors,
    targetGuideSpecs,
    crownY: 3.4,
    spawnPos: new THREE.Vector3(0, 0, 3.4),
    spawnYaw: 0,
    spawnPitch: 0.02,
    pickups,
    animated,
    postcardSpecs: [
      {
        id: 'l4_postcard_relic',
        pickupPos: new THREE.Vector3(-5.4, 4.12, -19.5),
        captureCamPos: new THREE.Vector3(42.0, 5.05, -17.5),
        captureLookAt: new THREE.Vector3(42.0, 5.05, -23.5),
        sourceGroup: refRelicBridge,
      },
    ],
  };
}
