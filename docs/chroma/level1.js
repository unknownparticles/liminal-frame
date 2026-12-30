/**
 * Level 1 Benchmark: "FIRST LIGHT" (4-6 min playable arc, zero text walls).
 * Beats:
 *  1. Island A (No camera, 0 paper): Pick up Postcard #1 (real Stone Bridge) -> place across Gap 1.
 *  2. Island B Lower: Juicy Camera + 2 Paper pedestal pickup.
 *  3. Island B Lower -> Upper: Photograph real Stone Staircase on right islet (paper 2->1) -> place to climb.
 *  4. Island B Upper: Cuttable cream wall blocks path (flanked by uncuttable dark slate pillars).
 *     Photograph empty sky (paper 1->0) -> cut doorway with falling physics debris!
 *  5. Island C: Arrive with 0 paper. Optional 1-sheet paper pickup + fail-then-rewind safe teaching beat
 *     + Cuttable Secret Alcove Wall hiding Collectible Relic (1/1).
 *  6. Island C -> D: Pick up Postcard #2 (real Stone Bridge, since paper=0) -> bridge Gap 2 -> reach Goal Crown!
 */
import * as THREE from './vendor/three.module.js';
import { PALETTE } from './palette.js';
import {
  buildIsland, buildRailing, buildCuttableWall, buildUncuttableWall,
  buildStoneBridge, buildStaircase, buildCottage, buildPavilion,
  buildTree, buildBush, buildCrate, buildBarrel, buildBench,
  buildStreetLamp, buildPottedPlant, buildWindmill, buildCloud,
  buildLightRibbon, buildCameraPedestal, buildPostcardPickup,
  buildPaperPickup, buildCollectibleRelic, buildGoalCrown, makeBox,
} from './geometry.js';

export function buildLevel1(scene, physics) {
  const root = new THREE.Group();
  scene.add(root);

  const animated = { windmills: [], clouds: [], pickups: [], crown: null, collectible: null };
  const pickups = [];

  // =========================================================================
  // ISLAND A: Harbor Courtyard (y = 0, x in [-6, 6], z in [-6, 6])
  // =========================================================================
  root.add(buildIsland(0, 0, 0, 12, 12));
  physics.addStaticFloorBox(0, 0, 0, 12, 12);

  // Perimeter railings (leaving 4.2m clean opening at Gap 1: z = -5.75, x in [-2.1, 2.1])
  root.add(buildRailing(-5.75, -5.75, -5.75, 5.75, 0));
  root.add(buildRailing(5.75, -5.75, 5.75, 5.75, 0));
  root.add(buildRailing(-5.75, 5.75, 5.75, 5.75, 0));
  root.add(buildRailing(-5.75, -5.75, -2.15, -5.75, 0));
  root.add(buildRailing(2.15, -5.75, 5.75, -5.75, 0));

  // Cozy HFF architecture & props on Island A
  root.add(buildCottage(-3.6, 0, 2.0, Math.PI * 0.35));
  root.add(buildTree(4.3, 0, 3.5, 1.05));
  root.add(buildTree(-4.3, 0, -3.5, 0.92));
  root.add(buildBush(3.8, 0, 4.4, 0.9));
  root.add(buildBush(-1.2, 0, 4.6, 0.85));
  root.add(buildBench(4.3, 0, -0.4, -Math.PI * 0.5));
  root.add(buildStreetLamp(-2.3, 0, -4.9));
  root.add(buildStreetLamp(2.3, 0, -4.9));
  root.add(buildCrate(3.8, 0, 1.4, 0.85, 0.2));
  root.add(buildCrate(4.5, 0, 2.1, 0.65, -0.35));
  root.add(buildBarrel(-4.6, 0, -1.5));
  root.add(buildBarrel(-4.0, 0, -2.1));
  root.add(buildPottedPlant(-1.8, 0, 4.5));
  root.add(buildPottedPlant(1.8, 0, 4.5));

  // Low wooden crate table for Postcard #1 right next to Gap 1
  root.add(buildCrate(2.55, 0, -3.9, 0.78, 0.12));

  // Subtle golden light ribbon guiding eye from Spawn -> Postcard #1 -> Gap 1
  root.add(buildLightRibbon([[0, 0, 2.5], [1.4, 0, -1.2], [2.1, 0, -3.5], [0, 0, -5.5]]));

  // Real Reference Bridge #1 on scenic left islet (source of Postcard #1 — exact same 3D geometry!)
  const refIslet1 = buildIsland(-14.5, 0, -9.0, 5.2, 10.0);
  root.add(refIslet1);
  const refBridge1 = buildStoneBridge(8.4, 3.2);
  refBridge1.position.set(-14.5, 0.02, -9.0);
  root.add(refBridge1);
  root.add(buildTree(-16.0, 0, -12.2, 0.85));

  // =========================================================================
  // ISLAND B LOWER: Camera Plaza (y = 0, x in [-6, 6], z in [-24, -12])
  // =========================================================================
  root.add(buildIsland(0, 0, -18.0, 12, 12));
  physics.addStaticFloorBox(0, 0, -18.0, 12, 12);

  // Railings on Island B Lower (open front for Gap 1 landing, open right view toward Staircase islet)
  root.add(buildRailing(-5.75, -12.25, -2.15, -12.25, 0));
  root.add(buildRailing(2.15, -12.25, 5.75, -12.25, 0));
  root.add(buildRailing(-5.75, -23.75, -5.75, -12.25, 0));
  root.add(buildRailing(5.75, -23.75, 5.75, -19.8, 0));
  root.add(buildRailing(5.75, -16.2, 5.75, -12.25, 0));

  // Open columned pavilion & props on Island B Lower
  root.add(buildPavilion(-3.4, 0, -16.8, 4.2, 4.2, 3.6));
  root.add(buildTree(-4.2, 0, -21.8, 0.95));
  root.add(buildBench(-3.4, 0, -16.8, 0));
  root.add(buildStreetLamp(2.3, 0, -13.0));
  root.add(buildStreetLamp(-2.3, 0, -13.0));
  root.add(buildStreetLamp(4.8, 0, -16.2));
  root.add(buildStreetLamp(4.8, 0, -19.8));
  root.add(buildCrate(4.3, 0, -13.6, 0.75, 0.4));
  root.add(buildPottedPlant(4.6, 0, -22.2));
  root.add(buildPottedPlant(-4.6, 0, -13.4));

  // Beat 2: Camera + 2 Paper Pedestal at center-front of Island B Lower
  const camPed = buildCameraPedestal(0, 0, -15.6);
  root.add(camPed);
  pickups.push({
    id: 'camera',
    type: 'camera',
    pos: new THREE.Vector3(0, 1.35, -15.6),
    visual: camPed.userData.pickupVisual,
    taken: false,
  });

  // Golden light ribbon from Gap 1 -> Camera Pedestal -> Right lookout -> Upper Terrace wall
  root.add(buildLightRibbon([[0, 0, -12.4], [0, 0, -14.5], [3.6, 0, -18.0], [0, 0, -22.0]]));

  // Real Reference Staircase on scenic right islet (Beat 3: player photographs THIS real staircase!)
  // Positioned at (11.2, 0, -18.0), climbing from -X (x=8.5, y=0) up to +X (x=13.9, y=3.2)!
  root.add(buildIsland(11.6, 0, -18.0, 9.5, 6.2));
  const refStairs = buildStaircase(3.1, 3.2, 5.4);
  refStairs.position.set(11.2, 0, -18.0);
  refStairs.rotation.y = -Math.PI * 0.5; // local -Z climbs toward +X (away from player standing on Island B!)
  root.add(refStairs);
  // Small decorative stone platform at top of ref stairs so it looks architecturally believable
  const refTop = makeBox(2.2, 3.2, 3.4, PALETTE.cream, { radius: 0.06, blocking: true });
  refTop.position.set(15.2, 1.6, -18.0);
  root.add(refTop);
  root.add(buildStreetLamp(14.8, 3.2, -16.8));

  // =========================================================================
  // ISLAND B UPPER TERRACE (y = 3.2, x in [-6, 6], z in [-30, -24])
  // =========================================================================
  const upperBase = makeBox(12, 3.2, 6, PALETTE.cream, { radius: 0.07, blocking: true, walkable: true });
  upperBase.position.set(0, 1.6, -27.0);
  root.add(upperBase);
  root.add(buildIsland(0, 3.2, -27.0, 12, 6, { slabH: 0.45 }));
  physics.addStaticFloorBox(0, 3.2, -27.0, 12, 6);

  // Railings on Island B Upper (leaving front open at x in [-2.2, 2.2] for player's placed staircase!)
  root.add(buildRailing(-5.75, -24.25, -2.25, -24.25, 3.2));
  root.add(buildRailing(2.25, -24.25, 5.75, -24.25, 3.2));
  root.add(buildRailing(-5.75, -29.75, -5.75, -24.25, 3.2));
  root.add(buildRailing(5.75, -29.75, 5.75, -24.25, 3.2));
  root.add(buildStreetLamp(-2.5, 3.2, -25.0));
  root.add(buildStreetLamp(2.5, 3.2, -25.0));
  root.add(buildPottedPlant(-4.8, 3.2, -25.4));
  root.add(buildPottedPlant(4.8, 3.2, -25.4));

  // Beat 4: Cuttable Cream Wall blocking causeway at z = -29.4, flanked by Uncuttable Dark Slate walls!
  root.add(buildCuttableWall(0, 3.2, -29.4, 5.0, 3.8, 0.72, { cutGroupId: 'gate_wall_1' }));
  root.add(buildUncuttableWall(-4.2, 3.2, -29.4, 3.3, 3.8, 0.82));
  root.add(buildUncuttableWall(4.2, 3.2, -29.4, 3.3, 3.8, 0.82));

  // Stone causeway connecting Island B Upper (z=-30) to Island C (z=-33) at y = 3.2
  const causeway = buildIsland(0, 3.2, -31.5, 5.0, 3.4, { slabH: 0.65 });
  root.add(causeway);
  physics.addStaticFloorBox(0, 3.2, -31.5, 5.0, 3.4);
  root.add(buildRailing(-2.35, -33.0, -2.35, -30.0, 3.2));
  root.add(buildRailing(2.35, -33.0, 2.35, -30.0, 3.2));

  // =========================================================================
  // ISLAND C: Cloister Plaza (y = 3.2, x in [-6.5, 6.5], z in [-45, -33])
  // =========================================================================
  root.add(buildIsland(0, 3.2, -39.0, 13.0, 12.0));
  physics.addStaticFloorBox(0, 3.2, -39.0, 13.0, 12.0);

  // Perimeter railings on Island C (open back for causeway, open front for Gap 2, open left for secret alcove)
  root.add(buildRailing(-6.25, -33.25, -2.4, -33.25, 3.2));
  root.add(buildRailing(2.4, -33.25, 6.25, -33.25, 3.2));
  root.add(buildRailing(6.25, -44.75, 6.25, -33.25, 3.2));
  root.add(buildRailing(-6.25, -44.75, -2.15, -44.75, 3.2));
  root.add(buildRailing(2.15, -44.75, 6.25, -44.75, 3.2));
  root.add(buildRailing(-6.25, -37.2, -6.25, -33.25, 3.2));
  root.add(buildRailing(-6.25, -44.75, -6.25, -42.8, 3.2));

  // Props & atmosphere on Island C
  root.add(buildTree(4.6, 3.2, -35.2, 1.0));
  root.add(buildBush(4.8, 3.2, -37.5, 0.85));
  root.add(buildBench(3.5, 3.2, -41.6, Math.PI)); // Postcard #2 rests right here!
  root.add(buildStreetLamp(-2.3, 3.2, -44.0));
  root.add(buildStreetLamp(2.3, 3.2, -44.0));
  root.add(buildCrate(-4.0, 3.2, -35.0, 0.8, 0.15));
  root.add(buildBarrel(4.8, 3.2, -39.2));
  root.add(buildPottedPlant(4.6, 3.2, -43.6));
  root.add(buildLightRibbon([[0, 3.2, -33.2], [2.4, 3.2, -39.0], [3.2, 3.2, -41.5], [0, 3.2, -44.5]]));

  // Beat 5 & 6: Bonus 1-sheet Paper Refill on pedestal + Cuttable Secret Wall hiding Collectible Relic!
  const paperPed = makeBox(0.95, 0.9, 0.95, PALETTE.creamLight, { radius: 0.05, blocking: true });
  paperPed.position.set(-3.4, 3.65, -37.2);
  root.add(paperPed);
  const paperPick = buildPaperPickup(-3.4, 4.1, -37.2);
  root.add(paperPick);
  pickups.push({
    id: 'paper_c',
    type: 'paper',
    amount: 1,
    pos: new THREE.Vector3(-3.4, 4.5, -37.2),
    visual: paperPick.userData.pickupVisual,
    taken: false,
  });

  // Cuttable secret wall along left edge of Island C (x = -6.0, z = -40.0) hiding the Collectible balcony!
  root.add(buildCuttableWall(-6.0, 3.2, -40.0, 5.4, 3.4, 0.68, { rotY: Math.PI * 0.5, cutGroupId: 'secret_wall_c' }));
  // Secret Balcony behind the wall (x in [-11, -6.5], z in [-42.5, -37.5], y = 3.2)
  root.add(buildIsland(-8.8, 3.2, -40.0, 5.2, 5.2, { slabH: 0.65 }));
  physics.addStaticFloorBox(-8.8, 3.2, -40.0, 5.2, 5.2);
  root.add(buildRailing(-11.2, -42.4, -11.2, -37.6, 3.2));
  root.add(buildRailing(-11.2, -42.4, -6.4, -42.4, 3.2));
  root.add(buildRailing(-11.2, -37.6, -6.4, -37.6, 3.2));
  const relicObj = buildCollectibleRelic(-9.0, 3.2, -40.0);
  root.add(relicObj);
  animated.collectible = { pos: new THREE.Vector3(-9.0, 4.25, -40.0), visual: relicObj.userData.pickupVisual };

  // Real Reference Bridge #2 on scenic right islet (source of Postcard #2)
  root.add(buildIsland(14.5, 3.2, -48.0, 5.2, 10.0));
  const refBridge2 = buildStoneBridge(8.4, 3.2);
  refBridge2.position.set(14.5, 3.22, -48.0);
  root.add(refBridge2);
  root.add(buildTree(16.0, 3.2, -51.0, 0.9));

  // =========================================================================
  // ISLAND D: Crown Spire (y = 3.2, x in [-5.5, 5.5], z in [-62, -51])
  // =========================================================================
  root.add(buildIsland(0, 3.2, -56.5, 11.0, 11.0));
  physics.addStaticFloorBox(0, 3.2, -56.5, 11.0, 11.0);

  root.add(buildRailing(-5.25, -51.25, -2.15, -51.25, 3.2));
  root.add(buildRailing(2.15, -51.25, 5.25, -51.25, 3.2));
  root.add(buildRailing(-5.25, -61.75, -5.25, -51.25, 3.2));
  root.add(buildRailing(5.25, -61.75, 5.25, -51.25, 3.2));
  root.add(buildRailing(-5.25, -61.75, 5.25, -61.75, 3.2));

  root.add(buildPavilion(0, 3.2, -56.5, 5.8, 5.8, 4.4));
  root.add(buildStreetLamp(-3.8, 3.2, -52.5));
  root.add(buildStreetLamp(3.8, 3.2, -52.5));
  root.add(buildTree(-4.0, 3.2, -60.0, 0.95));
  root.add(buildTree(4.0, 3.2, -60.0, 0.95));
  root.add(buildPottedPlant(-2.5, 3.2, -52.0));
  root.add(buildPottedPlant(2.5, 3.2, -52.0));

  const crownGroup = buildGoalCrown(0, 3.2, -56.5);
  root.add(crownGroup);
  animated.crown = { pos: new THREE.Vector3(0, 4.4, -56.5), visual: crownGroup.userData.crown };

  // =========================================================================
  // DISTANT FLOATING SCENERY (Windmills & Drifting Clouds — Islands in the Wind)
  // =========================================================================
  const wmSpecs = [
    [-24, 1.5, -26, 1.15],
    [25, 4.5, -36, 1.25],
    [-20, 6.5, -58, 1.05],
  ];
  for (const [wx, wy, wz, ws] of wmSpecs) {
    root.add(buildIsland(wx, wy, wz, 7.0, 7.0));
    const wm = buildWindmill(wx, wy, wz, ws);
    root.add(wm);
    animated.windmills.push(wm);
  }

  const cloudSpecs = [
    [-18, -7, -14, 1.6], [19, -8, -8, 1.8], [-12, -9, -36, 2.1],
    [22, -6, -50, 1.7], [0, -11, -28, 2.3], [-26, 10, -45, 1.5],
    [28, 12, -22, 1.4], [5, -10, -68, 2.2],
  ];
  for (const [cx, cy, cz, cs] of cloudSpecs) {
    const cl = buildCloud(cx, cy, cz, cs);
    root.add(cl);
    animated.clouds.push({ mesh: cl, baseX: cx, speed: 0.25 + Math.random() * 0.25, phase: Math.random() * 6.28 });
  }

  const snapAnchors = [
    { id: 'gap1', pos: new THREE.Vector3(0, 0, -4.3), yaw: 0, matchTag: 'postcard_bridge_1', radius: 2.6, maxYawDiff: 0.65 },
    { id: 'terrace', pos: new THREE.Vector3(0, 0, -14.2), yaw: 0, matchTag: 'captured', radius: 2.8, maxYawDiff: 0.65 },
    { id: 'gap2', pos: new THREE.Vector3(0, 3.2, -43.3), yaw: 0, matchTag: 'postcard_bridge_2', radius: 2.6, maxYawDiff: 0.65 },
  ];

  const targetGuideSpecs = [
    { key: 'gap1', pos: [0, 0.18, -9.0], size: [3.5, 0.35, 6.2], color: PALETTE.accentGold, showWhen: (s) => s.heldPhoto?.tag === 'postcard_bridge_1' && !s.flags.bridge1 },
    { key: 'terrace', pos: [0, 1.55, -21.2], size: [3.3, 3.1, 5.2], color: PALETTE.accentTeal, showWhen: (s) => s.heldPhoto && !s.heldPhoto.isSkyCutter && s.heldPhoto.tag === 'captured' && !s.flags.stairs && s.playerPos.z < -10 && s.playerPos.y < 1.5 },
    { key: 'gateWall', pos: [0, 4.9, -29.4], size: [3.6, 3.0, 0.9], color: PALETTE.accentCoral, showWhen: (s) => s.heldPhoto?.isSkyCutter && !s.flags.gateWall && s.playerPos.z > -32 },
    { key: 'secretWall', pos: [-6.0, 4.7, -40.0], size: [0.9, 2.8, 3.2], color: PALETTE.accentGold, showWhen: (s) => s.heldPhoto?.isSkyCutter && !s.flags.secretWall && s.playerPos.z <= -32 },
    { key: 'gap2', pos: [0, 3.38, -48.0], size: [3.5, 0.35, 6.2], color: PALETTE.accentGold, showWhen: (s) => s.heldPhoto?.tag === 'postcard_bridge_2' && !s.flags.bridge2 },
  ];

  return {
    root,
    cranks: [],
    snapAnchors,
    targetGuideSpecs,
    crownY: 3.2,
    spawnPos: new THREE.Vector3(0, 0, 4.0),
    spawnYaw: 0,
    spawnPitch: 0.04,
    pickups,
    animated,
    // World postcard specs (each is captured live from its real 3D bridge in the scene!)
    postcardSpecs: [
      {
        id: 'postcard_bridge_1',
        pickupPos: new THREE.Vector3(2.55, 0.78, -3.9),
        // Virtual capture camera looking straight along -Z at refBridge1 (-14.5, 0.02, -9.0)
        // Positioned 7.2m behind bridge center so when player stands at Gap 1 edge (z=-5.2) and places,
        // the bridge spans z = -5.4 to -12.8 cleanly!
        captureCamPos: new THREE.Vector3(-14.5, 1.65, -3.0),
        captureLookAt: new THREE.Vector3(-14.5, 1.65, -9.0),
        sourceGroup: refBridge1,
      },
      {
        id: 'postcard_bridge_2',
        pickupPos: new THREE.Vector3(3.5, 3.85, -41.6),
        captureCamPos: new THREE.Vector3(14.5, 4.85, -42.0),
        captureLookAt: new THREE.Vector3(14.5, 4.85, -48.0),
        sourceGroup: refBridge2,
      },
    ],
  };
}
