/**
 * LIMINAL FRAME v6 — Levels 5, 6, 7 (Redesigned Multi-Step Bespoke Puzzles)
 * - Level 5: THE RECURSIVE BELLTOWER (Photograph Your Own Placed Stair Twice + Clockface Crank + Keystone Cut)
 * - Level 6: THE FLOATING DOORWAY    (Sky-Cut Curtain Wall -> Shoot Portal on Gold Temporal Film -> Rewind to Heal Wall -> Step Through Portal!)
 * - Level 7: THE HORIZON SANCTUARY   (Grand Synthesis: Postcard -> Cut-to-Frame -> 2.5x Forced Perspective -> Crank+Eye-Tile Mirage -> Portal Finale)
 */
import * as THREE from './vendor/three.module.js';
import { PALETTE } from './palette.js';
import {
  makeBox,
  buildIsland, buildCuttableWall, buildUncuttableWall,
  buildStoneBridge, buildStaircase,
  buildPavilion, buildTree, buildCrate, buildBarrel, buildBench, buildStreetLamp, buildPottedPlant,
  buildWindmill, buildCloud, buildLightRibbon,
  buildCameraPedestal, buildTemporalPaperPickup, buildCollectibleRelic, buildGoalCrown,
  buildCrank, buildEyeTile,
  buildArcadeCorridor, buildClockBelltowerFrame, buildClockFace,
  buildMiniatureRamp, buildPortalDoorway, buildHorizonSanctuary,
} from './geometry.js';

function addClouds(root, animated, specs) {
  for (const [x, y, z, s, spd, ph] of specs) {
    const cl = buildCloud(x, y, z, s);
    root.add(cl);
    animated.clouds.push({ mesh: cl, baseX: x, speed: spd, phase: ph });
  }
}

// ============================================================================
// LEVEL 5: THE RECURSIVE BELLTOWER (Self-Photography Climb + Clockwork Crank)
// ============================================================================
export function buildLevel5(scene) {
  const root = new THREE.Group();
  const animated = { windmills: [], clouds: [], crown: null, collectible: null };
  const pickups = [];
  const cranks = [];
  const snapAnchors = [];
  const targetGuideSpecs = [];

  // Tier 1: Belltower Forecourt (y = 0, z: +5 to -9)
  root.add(buildIsland(0, 0, -2.0, 13.0, 14.0, { curb: true }));
  root.add(buildTree(-5.0, 0, 3.2, 0.9));
  root.add(buildTree(5.0, 0, 3.2, 0.9));
  root.add(buildStreetLamp(-4.5, 0, -7.2));
  root.add(buildStreetLamp(4.5, 0, -7.2));

  // Postcard #1 (a 2.6m-tall stone stair!) on wooden crate
  root.add(buildCrate(-2.6, 0, 1.0, 0.85, 0.25));
  const refStair = buildStaircase(3.0, 2.6, 4.8);
  refStair.position.set(-20.0, 0, -6.0);
  root.add(refStair);

  // Camera + STRICT 3 Regular Paper (Paper 1 = shoot own Tier-1 stair, Paper 2 = shoot own Tier-2 stair, Paper 3 = sky-cut Belfry Keystone)
  const camPed = buildCameraPedestal(2.6, 0, 1.0);
  root.add(camPed);
  pickups.push({ id: 'l5_camera', type: 'camera', amount: 3, pos: new THREE.Vector3(2.6, 1.5, 1.0), visual: camPed.userData.cameraVisual, taken: false });
  root.add(buildLightRibbon([[0, 0, 3.8], [0, 0, -4.5]]));

  // Tier 2: Mid-Belfry Terrace (y = 2.6, z: -13.0 to -24.0)
  root.add(buildIsland(0, 2.6, -18.5, 13.0, 11.0, { curb: true }));
  root.add(buildPottedPlant(-5.2, 2.6, -14.8));
  root.add(buildBench(4.8, 2.6, -16.5, -0.4));

  // Tier 3: Clockwork Gallery (y = 5.2, z: -28.0 to -39.0) — crowned by Clock Belltower Landmark!
  root.add(buildIsland(0, 5.2, -33.5, 13.0, 11.0, { curb: true }));
  root.add(buildClockBelltowerFrame(0, 5.2, -33.5, 2, 2.6, 8.8));

  // Crank #1 on Tier 3 rotates the giant Brass Clockface AND swings the Clockwork Catwalk to Relic #5!
  const crank1Obj = buildCrank(-4.6, 5.2, -33.5);
  root.add(crank1Obj);

  const clockPivot = new THREE.Group();
  clockPivot.position.set(-6.6, 7.6, -33.5);
  const clockFace = buildClockFace(1.7);
  clockFace.rotation.y = Math.PI * 0.5;
  clockPivot.add(clockFace);
  root.add(clockPivot);

  const relicCatwalkPivot = new THREE.Group();
  relicCatwalkPivot.position.set(-10.4, 5.2, -33.5);
  const relicCatwalk = buildStoneBridge(9.2, 2.8);
  relicCatwalkPivot.add(relicCatwalk);
  relicCatwalkPivot.rotation.y = 0; // Starts North-South (misaligned); 1 turn -> East-West connecting Tier 3 to Relic #5!
  root.add(relicCatwalkPivot);

  cranks.push({
    id: 'l5_crank1',
    pos: new THREE.Vector3(-4.6, 6.1, -33.5),
    wheel: crank1Obj.userData.wheel,
    targetGroup: relicCatwalkPivot,
    extraTargets: [{ group: clockPivot, mult: 1, offset: 0 }],
    currentRotY: 0,
    targetRotY: 0,
    stepAngle: Math.PI * 0.5,
    turns: 0,
  });

  // Relic #5 Belfry Plinth (West of Tier 3)
  root.add(buildIsland(-16.8, 5.2, -33.5, 5.4, 5.4, { curb: true }));
  const relic = buildCollectibleRelic(-16.8, 5.2, -33.5);
  root.add(relic);
  animated.collectible = { pos: new THREE.Vector3(-16.8, 6.2, -33.5), visual: relic };

  // Tier 4: Belfry Summit (y = 7.8, z: -43.0 to -53.0)
  root.add(buildIsland(0, 7.8, -48.0, 12.0, 10.0, { curb: true }));
  root.add(buildStreetLamp(-4.6, 7.8, -45.0));
  root.add(buildStreetLamp(4.6, 7.8, -45.0));

  // Snap Anchors for all 3 stacked stairs!
  // Postcard capture: cam at (-20, 1.65, -2.2) looking at (-20, 1.65, -8.2) -> stair at z_local = -3.8..-8.6
  snapAnchors.push({
    id: 'l5_tier1_anchor',
    pos: new THREE.Vector3(0, 0, -4.8),
    yaw: 0,
    radius: 3.4,
    maxYawDiff: 0.72,
    matchTag: 'l5_postcard_stair',
  });
  snapAnchors.push({
    id: 'l5_tier2_anchor',
    pos: new THREE.Vector3(0, 2.6, -19.8),
    yaw: 0,
    radius: 3.6,
    maxYawDiff: 0.72,
  });
  snapAnchors.push({
    id: 'l5_tier3_anchor',
    pos: new THREE.Vector3(0, 5.2, -34.8),
    yaw: 0,
    radius: 3.6,
    maxYawDiff: 0.72,
  });
  targetGuideSpecs.push({ id: 'l5_t1_guide', x: 0, y: 1.3, z: -11.0, w: 3.2, h: 2.6, d: 5.0, forTag: 'l5_postcard_stair' });

  // Belfry Keystone (Cream Cuttable) jamming Crank #2 on Tier 4!
  const crank2Obj = buildCrank(-2.6, 7.8, -51.0);
  root.add(crank2Obj);
  root.add(buildCuttableWall(-4.6, 7.8, -51.0, 2.2, 3.4, 1.0, { rotY: 0, cutGroupId: 'l5_keystone' }));
  root.add(buildUncuttableWall(4.2, 7.8, -51.0, 2.2, 3.2, 0.8, 0));

  const bellBridgePivot = new THREE.Group();
  bellBridgePivot.position.set(0, 7.8, -56.8);
  const bellBridge = buildStoneBridge(8.2, 3.2);
  bellBridgePivot.add(bellBridge);
  bellBridgePivot.rotation.y = Math.PI * 0.5;
  root.add(bellBridgePivot);

  cranks.push({
    id: 'l5_crank2',
    pos: new THREE.Vector3(-2.6, 8.7, -51.0),
    wheel: crank2Obj.userData.wheel,
    targetGroup: bellBridgePivot,
    currentRotY: Math.PI * 0.5,
    targetRotY: Math.PI * 0.5,
    stepAngle: Math.PI * 0.5,
    turns: 0,
    requiredCutFlag: 'l5_keystone',
  });

  // Island E: Crown Spire (y = 7.8, z: -60.5 to -68.5)
  root.add(buildIsland(0, 7.8, -64.5, 10.0, 8.0, { curb: true }));
  root.add(buildPavilion(0, 7.8, -65.2, 4.8, 4.8, 3.8));
  const crown = buildGoalCrown(0, 7.8, -65.2);
  root.add(crown);
  animated.crown = { pos: new THREE.Vector3(0, 9.5, -65.2), visual: crown };

  addClouds(root, animated, [
    [-22, 16, -18, 1.5, 0.3, 0.3], [22, 20, -40, 1.5, 0.35, 1.9], [-18, 18, -62, 1.4, 0.3, 3.4],
  ]);

  scene.add(root);
  return {
    root,
    photoFar: 14.0,
    cranks,
    mirages: [],
    snapAnchors,
    targetGuideSpecs,
    crownY: 7.8,
    spawnPos: new THREE.Vector3(0, 0, 3.8),
    spawnYaw: 0,
    spawnPitch: 0.02,
    pickups,
    animated,
    postcardSpecs: [
      {
        id: 'l5_postcard_stair',
        pickupPos: new THREE.Vector3(-2.6, 0.92, 1.0),
        captureCamPos: new THREE.Vector3(-20.0, 1.65, -2.2),
        captureLookAt: new THREE.Vector3(-20.0, 1.65, -8.2),
        sourceGroup: refStair,
      },
    ],
  };
}

// ============================================================================
// LEVEL 6: THE FLOATING DOORWAY (Temporal Film Rewind-Keep-Photo + Portal Step-Through!)
// ============================================================================
export function buildLevel6(scene) {
  const root = new THREE.Group();
  const animated = { windmills: [], clouds: [], crown: null, collectible: null };
  const pickups = [];
  const snapAnchors = [];
  const targetGuideSpecs = [];

  // Island A: Shattered Curtain Gallery (y = 0, z: +4 to -12)
  root.add(buildIsland(0, 0, -3.0, 13.0, 18.0, { curb: true }));
  root.add(buildTree(-5.2, 0, 2.2, 0.9));
  root.add(buildStreetLamp(5.0, 0, 2.0));
  root.add(buildBarrel(-5.2, 0, -0.5));

  // Camera + 1 Regular Paper (for sky-cutting the Curtain Wall!)
  const camPed = buildCameraPedestal(-2.6, 0, 0.2);
  root.add(camPed);
  pickups.push({ id: 'l6_camera', type: 'camera', amount: 1, pos: new THREE.Vector3(-2.6, 1.5, 0.2), visual: camPed.userData.cameraVisual, taken: false });

  // Gold-Foil Temporal Film (+1 ⏳) — stays in hand when you hold R to un-cut the Curtain Wall!
  const tempVis = buildTemporalPaperPickup(2.6, 0, 0.2);
  root.add(tempVis);
  pickups.push({ id: 'l6_temporal', type: 'temporal_paper', amount: 1, pos: new THREE.Vector3(2.6, 0.65, 0.2), visual: tempVis, taken: false });

  // West Side Steps climbing from Island A (y=0) up to the top of the Curtain Wall (y=3.2)!
  const sideSteps = buildStaircase(2.6, 3.2, 4.8);
  sideSteps.position.set(-4.8, 0, -2.2);
  root.add(sideSteps);
  // Landing pad at top of West Side Steps connecting cleanly to Curtain Wall top (y=3.2)
  root.add(buildIsland(-4.8, 3.2, -8.5, 3.2, 3.2, { curb: false }));

  // THE CURTAIN GALLERY WALL (z = -8.5, w = 6.6, h = 3.2, thick = 2.0):
  // - Blocks view of the Distant Floating Portal Doorway until you sky-cut a hole through it!
  // - Its TOP surface (y = 3.2) is walkable — cutting it breaks the walkway; REWINDING heals it while keeping your Temporal Portal Photo!
  const curtainWall = buildCuttableWall(0, 0, -8.5, 6.6, 3.2, 2.0, { rotY: 0, cutGroupId: 'l6_curtain_wall' });
  curtainWall.traverse((m) => { if (m.isMesh && m.userData.cuttable) m.userData.walkable = true; });
  root.add(curtainWall);

  // East Threshold Terrace (y = 3.2, x: +3.2 to +11.6, z: -3.5 to -13.5) — ONLY reachable via the healed Curtain Wall!
  root.add(buildIsland(7.4, 3.2, -8.5, 8.4, 10.0, { curb: true }));
  root.add(buildStreetLamp(10.5, 3.2, -4.8));
  root.add(buildPottedPlant(10.5, 3.2, -12.2));
  root.add(buildLightRibbon([[0, 0, 2.5], [0, 0, -4.8]]));

  // Snap Anchor on East Threshold Terrace for developing the Floating Portal Doorway!
  snapAnchors.push({
    id: 'l6_portal_anchor',
    pos: new THREE.Vector3(7.4, 3.2, -6.2),
    yaw: 0,
    radius: 3.8,
    maxYawDiff: 0.75,
    matchTag: 'l6_portal_door',
  });
  targetGuideSpecs.push({ id: 'l6_portal_guide', x: 7.4, y: 5.0, z: -10.2, w: 3.4, h: 3.8, d: 1.2, forTag: 'l6_portal_door' });

  // DISTANT SPIRE ISLAND B (floating 15m+ across the cloud abyss! Un-bridgeable — Portal ONLY!)
  root.add(buildIsland(0, 0, -25.5, 13.0, 13.0, { curb: true }));
  // The Iconic Floating Liminal Portal Doorway on Island B's South Rim (z = -20.0)
  const portalDoor = buildPortalDoorway(0, 0, -20.0, 0, {
    capturable: true,
    requiresCutFlag: 'l6_curtain_wall',
    portalDest: { x: 0, y: 0, z: -23.0, yaw: 0 },
    portalNormalizeDist: 4.0,
    photoTag: 'l6_portal_door',
  });
  root.add(portalDoor);
  root.add(buildTree(-4.8, 0, -22.0, 0.9));

  // Spire Postcard #1 on Island B bench -> bridge final gap to Crown Island C
  root.add(buildBench(-4.4, 0, -28.0, 0.4));
  const refBridgeCrown = buildStoneBridge(8.4, 3.0);
  refBridgeCrown.position.set(-18.0, 0, -28.0);
  root.add(refBridgeCrown);

  snapAnchors.push({
    id: 'l6_gap2_anchor',
    pos: new THREE.Vector3(0, 0, -30.5),
    yaw: 0,
    radius: 3.2,
    maxYawDiff: 0.7,
    matchTag: 'l6_postcard_crown',
  });
  targetGuideSpecs.push({ id: 'l6_gap2_guide', x: 0, y: 0, z: -35.5, w: 3.2, h: 0.6, d: 7.2, forTag: 'l6_postcard_crown' });

  // Collectible #6 Trick: Twin Threshold Postcard behind the doorway -> East Floating Doorframe Plinth!
  root.add(buildCrate(4.6, 0, -25.5, 0.82, 0.3));
  const refBridgeRelic = buildStoneBridge(8.4, 3.0);
  refBridgeRelic.position.set(18.0, 0, -14.0);
  root.add(refBridgeRelic);

  root.add(buildIsland(16.2, 0, -25.5, 5.6, 5.6, { curb: true }));
  root.add(buildPortalDoorway(16.2, 0, -27.2, 0, { capturable: false, color: 0x8ad4d8 }));
  const relic = buildCollectibleRelic(16.2, 0, -25.0);
  root.add(relic);
  animated.collectible = { pos: new THREE.Vector3(16.2, 1.0, -25.0), visual: relic };

  snapAnchors.push({
    id: 'l6_relic_anchor',
    pos: new THREE.Vector3(5.2, 0, -25.5),
    yaw: -Math.PI * 0.5,
    radius: 3.2,
    maxYawDiff: 0.7,
    matchTag: 'l6_postcard_relic',
  });

  // Island C: Cloud Sanctuary Crown (y = 0, z: -39.0 to -47.0)
  root.add(buildIsland(0, 0, -43.0, 10.0, 8.0, { curb: true }));
  root.add(buildPavilion(0, 0, -43.8, 4.8, 4.8, 3.8));
  const crown = buildGoalCrown(0, 0, -43.8);
  root.add(crown);
  animated.crown = { pos: new THREE.Vector3(0, 1.7, -43.8), visual: crown };

  addClouds(root, animated, [
    [-16, -2, -15, 1.6, 0.35, 0], [16, -1, -16, 1.5, 0.3, 1.5],
    [-20, 12, -32, 1.5, 0.3, 2.8], [22, 14, -42, 1.4, 0.35, 4.2],
  ]);

  scene.add(root);
  return {
    root,
    photoFar: 22.0,
    cranks: [],
    mirages: [],
    snapAnchors,
    targetGuideSpecs,
    crownY: 0,
    spawnPos: new THREE.Vector3(0, 0, 3.9),
    spawnYaw: 0,
    spawnPitch: 0.02,
    pickups,
    animated,
    postcardSpecs: [
      {
        id: 'l6_postcard_crown',
        pickupPos: new THREE.Vector3(-4.4, 0.72, -28.0),
        captureCamPos: new THREE.Vector3(-18.0, 1.65, -23.0),
        captureLookAt: new THREE.Vector3(-18.0, 1.65, -29.0),
        sourceGroup: refBridgeCrown,
      },
      {
        id: 'l6_postcard_relic',
        pickupPos: new THREE.Vector3(4.6, 0.88, -25.5),
        captureCamPos: new THREE.Vector3(18.0, 1.65, -9.0),
        captureLookAt: new THREE.Vector3(18.0, 1.65, -15.0),
        sourceGroup: refBridgeRelic,
      },
    ],
  };
}

// ============================================================================
// LEVEL 7: THE HORIZON SANCTUARY (Grand Synthesis of ALL Mechanics!)
// ============================================================================
export function buildLevel7(scene) {
  const root = new THREE.Group();
  const animated = { windmills: [], clouds: [], crown: null, collectible: null };
  const pickups = [];
  const cranks = [];
  const mirages = [];
  const snapAnchors = [];
  const targetGuideSpecs = [];

  // Island A: Sanctuary Landing (y = 0, z: +7 to -1)
  root.add(buildIsland(0, 0, 3.0, 10.0, 8.0, { curb: true }));
  root.add(buildTree(-3.8, 0, 5.2, 0.9));
  root.add(buildCrate(2.4, 0, 1.2, 0.85, 0.3));
  const refEntryBridge = buildStoneBridge(8.4, 3.0);
  refEntryBridge.position.set(-42.0, 0, -4.5);
  root.add(refEntryBridge);

  snapAnchors.push({
    id: 'l7_gap1_anchor',
    pos: new THREE.Vector3(0, 0, 0.4),
    yaw: 0,
    radius: 3.0,
    maxYawDiff: 0.7,
    matchTag: 'l7_postcard_entry',
  });
  targetGuideSpecs.push({ id: 'l7_gap1_guide', x: 0, y: 0, z: -4.5, w: 3.2, h: 0.6, d: 7.0, forTag: 'l7_postcard_entry' });

  // Island B: Forecourt Plaza (y = 0, z: -8 to -21)
  root.add(buildIsland(0, 0, -14.5, 14.0, 13.0, { curb: true }));
  root.add(buildArcadeCorridor(0, 0, -14.5, 3, 3.2, 10.2, 4.4));

  // Camera + 3 Regular Paper + 1 Gold Temporal Paper!
  const camPed = buildCameraPedestal(-2.2, 0, -11.5);
  root.add(camPed);
  pickups.push({
    id: 'l7_camera',
    type: 'camera',
    amount: 3,
    temporalAmount: 1,
    pos: new THREE.Vector3(-2.2, 1.5, -11.5),
    visual: camPed.userData.cameraVisual,
    taken: false,
  });

  // Cream Veil Wall hiding the 1:2.5 Miniature Horizon Ramp! (Cut-to-Frame -> Paper 1)
  root.add(buildCuttableWall(4.2, 0, -13.6, 3.6, 3.4, 0.62, { rotY: 0, cutGroupId: 'l7_veil_wall' }));
  // Brass Display Plinth (exact 0.99m!) holding the 1:2.5 Miniature Horizon Ramp (Forced Perspective -> Paper 2)
  const plinth7 = makeBox(1.8, 0.99, 3.4, PALETTE.plinth, { radius: 0.05, blocking: true });
  plinth7.position.set(4.2, 0.495, -17.8);
  root.add(plinth7);
  const miniRamp7 = buildMiniatureRamp(0.4, { perspectiveScale: 2.5, photoTag: 'l7_mini_ramp' });
  miniRamp7.position.set(4.2, 0.99, -16.4);
  miniRamp7.traverse((m) => { if (m.isMesh) m.userData.requiresCutFlag = 'l7_veil_wall'; });
  root.add(miniRamp7);

  // Island C: Turntable Terrace (y = 3.4, z: -26.5 to -38.5)
  root.add(buildIsland(0, 3.4, -32.5, 15.0, 12.0, { curb: true }));
  root.add(buildStreetLamp(-5.8, 3.4, -28.0));
  root.add(buildStreetLamp(5.8, 3.4, -28.0));

  // Snap Anchor for 2.5x Forced-Perspective Giant Ramp from Island B up to Island C!
  // Shot from (4.2, 0, -13.8) -> mini ramp at z_local = -2.6..-5.4 -> scaled 2.5x = -6.5..-13.5!
  // Placed from (0, 0, -14.0) -> z_world = -20.5..-27.5 climbing cleanly onto Island C!
  snapAnchors.push({
    id: 'l7_ramp_anchor',
    pos: new THREE.Vector3(0, 0, -14.0),
    yaw: 0,
    radius: 4.5,
    maxYawDiff: 0.75,
    matchTag: 'l7_mini_ramp',
  });
  targetGuideSpecs.push({ id: 'l7_ramp_guide', x: 0, y: 1.7, z: -23.8, w: 3.4, h: 3.4, d: 7.0, forTag: 'l7_mini_ramp' });

  // Crank #1 + Eye Tile Mirage Skyway on Island C (Paper 3) + Relic #7 Side Catwalk on 2nd turn!
  const crank1Obj = buildCrank(-4.0, 3.4, -36.0);
  root.add(crank1Obj);
  const eyeTile7 = buildEyeTile(0, 3.4, -36.0);
  root.add(eyeTile7);

  const skyHalo = new THREE.Group();
  skyHalo.position.set(0, 3.4, -42.5);
  const haloBar = makeBox(7.2, 0.44, 0.56, PALETTE.accentGold, { radius: 0.04 });
  haloBar.position.set(0, 4.4, 0);
  skyHalo.add(haloBar);
  skyHalo.rotation.y = Math.PI * 0.5;
  root.add(skyHalo);

  // Golden Side Catwalk to Relic #7 (aligns East-West on Crank #1 2nd turn!)
  const relicBridge7Pivot = new THREE.Group();
  relicBridge7Pivot.position.set(-11.2, 3.4, -32.5);
  const relicBridge7 = buildStoneBridge(8.0, 2.8);
  relicBridge7Pivot.add(relicBridge7);
  relicBridge7Pivot.rotation.y = Math.PI * 0.5; // Starts East-West? Let's start at 0 (North-South) -> 1 turn aligns East-West, or start at -PI/2 -> 2 turns aligns East-West!
  // Let's start at 0 (N-S) with mult:1 -> turns=1 aligns East-West right away so player can grab Relic #7 right after aligning the Mirage!
  relicBridge7Pivot.rotation.y = 0;
  root.add(relicBridge7Pivot);

  root.add(buildIsland(-17.8, 3.4, -32.5, 5.6, 5.6, { curb: true }));
  const relic = buildCollectibleRelic(-17.8, 3.4, -32.5);
  root.add(relic);
  animated.collectible = { pos: new THREE.Vector3(-17.8, 4.4, -32.5), visual: relic };

  cranks.push({
    id: 'l7_crank1',
    pos: new THREE.Vector3(-4.0, 4.3, -36.0),
    wheel: crank1Obj.userData.wheel,
    targetGroup: skyHalo,
    extraTargets: [{ group: relicBridge7Pivot, mult: 1, offset: -Math.PI * 0.5 }],
    currentRotY: Math.PI * 0.5,
    targetRotY: Math.PI * 0.5,
    stepAngle: Math.PI * 0.5,
    turns: 0,
  });

  // Mirage Skyway Bridge (only capturable when Crank #1 turns%4===1 AND player stands on Eye Tile!)
  const mirage7 = buildStoneBridge(9.2, 3.2);
  mirage7.position.set(0, 3.4, -42.5);
  mirage7.visible = false;
  mirage7.traverse((m) => {
    if (m.isMesh) {
      m.userData.walkable = false;
      m.userData.blocking = false;
      m.userData.capturable = false;
      m.userData.photoTag = 'l7_mirage_skyway';
      m.material = m.material.clone();
      m.material.transparent = true;
      m.material.opacity = 0.72;
    }
  });
  root.add(mirage7);

  mirages.push({
    id: 'l7_mirage1',
    group: mirage7,
    eyePos: new THREE.Vector3(0, 3.4, -36.0),
    eyeRadius: 2.3,
    requiredCrankIdx: 0,
    requiredMod: 4,
    requiredTurnsMod: 1,
  });

  snapAnchors.push({
    id: 'l7_mirage1_anchor',
    pos: new THREE.Vector3(0, 3.4, -36.0),
    yaw: 0,
    radius: 3.0,
    maxYawDiff: 0.7,
    matchTag: 'l7_mirage_skyway',
  });
  targetGuideSpecs.push({ id: 'l7_mirage_guide', x: 0, y: 3.4, z: -42.5, w: 3.3, h: 0.6, d: 8.2, forTag: 'l7_mirage_skyway' });

  // Island D: Threshold Balcony (y = 3.4, z: -46.5 to -57.5)
  root.add(buildIsland(0, 3.4, -52.0, 12.0, 11.0, { curb: true }));
  root.add(buildBench(-4.6, 3.4, -49.0, 0.5));
  root.add(buildPottedPlant(4.6, 3.4, -49.0));

  snapAnchors.push({
    id: 'l7_portal_anchor',
    pos: new THREE.Vector3(0, 3.4, -50.2),
    yaw: 0,
    radius: 3.8,
    maxYawDiff: 0.75,
    matchTag: 'l7_portal_door',
  });
  targetGuideSpecs.push({ id: 'l7_portal_guide', x: 0, y: 5.2, z: -54.2, w: 3.4, h: 3.8, d: 1.2, forTag: 'l7_portal_door' });

  // Island E: Horizon Sanctuary Summit (y = 3.4, z: -69.5 to -83.5 — 15m across cloud sea, Portal ONLY!)
  root.add(buildIsland(0, 3.4, -76.5, 13.0, 14.0, { curb: true }));
  const portalDoor7 = buildPortalDoorway(0, 3.4, -70.5, 0, {
    capturable: true,
    portalDest: { x: 0, y: 3.4, z: -73.2, yaw: 0 },
    portalNormalizeDist: 4.0,
    photoTag: 'l7_portal_door',
  });
  root.add(portalDoor7);
  root.add(buildHorizonSanctuary(0, 3.4, -79.0));
  const crown = buildGoalCrown(0, 3.4, -79.0);
  root.add(crown);
  animated.crown = { pos: new THREE.Vector3(0, 5.1, -79.0), visual: crown };

  const wm7 = buildWindmill(18.0, 2.0, -32.0, 1.15);
  root.add(wm7);
  animated.windmills.push(wm7);
  addClouds(root, animated, [
    [-22, 14, -18, 1.5, 0.3, 0.2], [24, 18, -36, 1.6, 0.35, 1.4],
    [-16, 2, -62, 1.6, 0.35, 2.7], [16, 3, -63, 1.5, 0.3, 3.9],
  ]);

  scene.add(root);
  return {
    root,
    photoFar: 22.0,
    cranks,
    mirages,
    snapAnchors,
    targetGuideSpecs,
    crownY: 3.4,
    spawnPos: new THREE.Vector3(0, 0, 5.2),
    spawnYaw: 0,
    spawnPitch: 0.02,
    pickups,
    animated,
    postcardSpecs: [
      {
        id: 'l7_postcard_entry',
        pickupPos: new THREE.Vector3(2.4, 0.92, 1.2),
        captureCamPos: new THREE.Vector3(-42.0, 1.65, 0.5),
        captureLookAt: new THREE.Vector3(-42.0, 1.65, -5.5),
        sourceGroup: refEntryBridge,
      },
    ],
  };
}
