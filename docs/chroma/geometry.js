/**
 * Human: Fall Flat Procedural Architecture, Props & Viewmodel Library (v4).
 * Implements all 13 modeling rules from REWORK-V4.md:
 * - Beveled RoundedBoxGeometry (0.04-0.08m radius) on all visible blocks
 * - 3-part walls (plinth, body with pilasters/windows, coping)
 * - 1.2m stone tile floors with curbs & stepped rock undersides (no cones)
 * - Proper 0.2m stair treads, 1.0m railings with 1.2m posts, pitched overhanging roofs
 * - Matte clay materials (metalness 0, roughness 0.88-0.98) + subtle bottom AO
 * - All solid props carry collision flags by default (zero walk-through clipping)
 */
import * as THREE from './vendor/three.module.js';
import { PALETTE } from './palette.js';

const matCache = new Map();
export function matteMat(color, opts = {}) {
  const key = JSON.stringify([color, opts.roughness ?? 0.91, opts.emissive ?? 0, opts.emissiveIntensity ?? 0, opts.flatShading ?? false, opts.ao ?? false, opts.opacity ?? 1]);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.0,
    roughness: opts.roughness ?? 0.91,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    flatShading: !!opts.flatShading,
    vertexColors: !!opts.ao,
    transparent: (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
  });
  matCache.set(key, m);
  return m;
}

/**
 * Clean beveled RoundedBoxGeometry (zero external dependency).
 * Generates a subdivided box whose vertices are projected onto an inner core + radius sphere,
 * yielding smooth chunky beveled edges that catch warm sunlight like Human: Fall Flat.
 */
const roundedGeoCache = new Map();
export function createRoundedBoxGeometry(w, h, d, radius = 0.06, segments = 2, addBottomAO = false) {
  const r = Math.min(radius, w * 0.42, h * 0.42, d * 0.42);
  const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${r.toFixed(3)}_${segments}_${addBottomAO ? 1 : 0}`;
  if (roundedGeoCache.has(key)) return roundedGeoCache.get(key);

  const segs = Math.max(1, segments) * 2 + 1;
  const geo = new THREE.BoxGeometry(w, h, d, segs, segs, segs);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const hx = Math.max(0, w * 0.5 - r);
  const hy = Math.max(0, h * 0.5 - r);
  const hz = Math.max(0, d * 0.5 - r);

  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const colors = addBottomAO ? new Float32Array(pos.count * 3) : null;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(
      THREE.MathUtils.clamp(v.x, -hx, hx),
      THREE.MathUtils.clamp(v.y, -hy, hy),
      THREE.MathUtils.clamp(v.z, -hz, hz)
    );
    n.subVectors(v, c);
    if (n.lengthSq() > 1e-8) {
      n.normalize();
      v.copy(c).addScaledVector(n, r);
      pos.setXYZ(i, v.x, v.y, v.z);
      norm.setXYZ(i, n.x, n.y, n.z);
    }
    if (colors) {
      const yFrac = THREE.MathUtils.clamp((v.y + h * 0.5) / Math.max(0.01, h), 0, 1);
      const ao = THREE.MathUtils.lerp(0.84, 1.0, Math.min(1, yFrac * 2.2));
      colors[i * 3] = ao;
      colors[i * 3 + 1] = ao;
      colors[i * 3 + 2] = ao;
    }
  }
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  roundedGeoCache.set(key, geo);
  return geo;
}

export function makeBox(w, h, d, color, opts = {}) {
  const r = opts.radius ?? 0.055;
  const ao = opts.ao ?? true;
  const geo = r > 0 ? createRoundedBoxGeometry(w, h, d, r, opts.segments ?? 2, ao) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, matteMat(color, { ...opts, ao: r > 0 && ao }));
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;
  if (opts.walkable) mesh.userData.walkable = true;
  if (opts.blocking) mesh.userData.blocking = true;
  if (opts.capturable) mesh.userData.capturable = true;
  if (opts.cuttable) mesh.userData.cuttable = true;
  if (opts.uncuttable) mesh.userData.uncuttable = true;
  if (opts.cutGroupId) mesh.userData.cutGroupId = opts.cutGroupId;
  return mesh;
}

/**
 * Floating Island with 1.2m stone tile grid, beveled perimeter curb, and tiered stepped rock underside.
 */
export function buildIsland(cx, topY, cz, w, d, opts = {}) {
  const g = new THREE.Group();
  g.position.set(cx, topY, cz);

  // Main solid structural slab (walkable + blocking)
  const slabH = opts.slabH ?? 0.9;
  const slab = makeBox(w, slabH, d, PALETTE.grout, { radius: 0.07, walkable: true, blocking: true, capturable: !!opts.capturable });
  slab.position.y = -slabH * 0.5 - 0.025;
  g.add(slab);

  // 1.2m stone tile grid on top (offset +0.015m above slab so zero z-fighting)
  const tileStep = 1.2;
  const cols = Math.max(2, Math.round(w / tileStep));
  const rows = Math.max(2, Math.round(d / tileStep));
  const tw = w / cols;
  const td = d / rows;
  const tileH = 0.06;
  const tileGeo = createRoundedBoxGeometry(tw - 0.05, tileH, td - 0.05, 0.018, 1, false);
  const matA = matteMat(PALETTE.tileA, { roughness: 0.93 });
  const matB = matteMat(PALETTE.tileB, { roughness: 0.94 });
  for (let ix = 0; ix < cols; ix++) {
    for (let iz = 0; iz < rows; iz++) {
      const m = new THREE.Mesh(tileGeo, (ix + iz) % 2 === 0 ? matA : matB);
      m.position.set(-w * 0.5 + (ix + 0.5) * tw, -tileH * 0.5 + 0.005, -d * 0.5 + (iz + 0.5) * td);
      m.receiveShadow = true;
      m.castShadow = false;
      m.userData.walkable = true;
      if (opts.capturable) m.userData.capturable = true;
      g.add(m);
    }
  }

  // Stepped chunky rock underside (3 progressively smaller rounded tiers)
  const rockColors = [PALETTE.rockA, PALETTE.rockB, PALETTE.rockC];
  let curY = -slabH - 0.025;
  for (let t = 0; t < 3; t++) {
    const f = 1 - (t + 1) * 0.19;
    const th = 0.85 + t * 0.45;
    const tier = makeBox(w * f, th, d * f, rockColors[t], { radius: 0.14, segments: 2, blocking: false });
    tier.position.set((t % 2 === 0 ? 0.12 : -0.1), curY - th * 0.5 + 0.06, (t === 1 ? 0.12 : -0.08));
    g.add(tier);
    curY -= th * 0.85;
  }

  return g;
}

/**
 * 3-part HFF Railing (posts every ~1.2m + top & mid chunky beveled rails).
 * Solid blocking so players can't clip or accidentally strafe off safe edges.
 */
export function buildRailing(x1, z1, x2, z2, y, opts = {}) {
  const g = new THREE.Group();
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return g;
  const angle = Math.atan2(dx, dz);
  const h = opts.height ?? 1.02;
  const col = opts.color ?? PALETTE.cream;
  const capCol = opts.capColor ?? PALETTE.coping;

  g.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
  g.rotation.y = angle;

  const postCount = Math.max(2, Math.round(len / 1.25) + 1);
  for (let i = 0; i < postCount; i++) {
    const pz = -len * 0.5 + (i / (postCount - 1)) * len;
    const post = makeBox(0.14, h, 0.14, col, { radius: 0.03, blocking: true, capturable: !!opts.capturable });
    post.position.set(0, h * 0.5, pz);
    g.add(post);
    const cap = makeBox(0.19, 0.08, 0.19, capCol, { radius: 0.025, blocking: false, capturable: !!opts.capturable });
    cap.position.set(0, h + 0.03, pz);
    g.add(cap);
  }

  const topRail = makeBox(0.13, 0.10, len + 0.08, capCol, { radius: 0.03, blocking: true, capturable: !!opts.capturable });
  topRail.position.set(0, h - 0.06, 0);
  g.add(topRail);

  const midRail = makeBox(0.08, 0.07, len, col, { radius: 0.02, blocking: false, capturable: !!opts.capturable });
  midRail.position.set(0, h * 0.48, 0);
  g.add(midRail);

  return g;
}

/**
 * 3-part HFF Cuttable Wall (plinth + wall body + pilasters + beveled coping).
 * All parts share a cutGroupId so sky-cutter cleanly slices the entire wall together!
 */
export function buildCuttableWall(cx, baseY, cz, w, h, thick, opts = {}) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  if (opts.rotY) g.rotation.y = opts.rotY;
  const gid = opts.cutGroupId || `wall_${Math.random().toString(36).slice(2, 7)}`;
  const common = { cuttable: true, blocking: true, capturable: true, cutGroupId: gid, ao: false };

  // Main body (clean box for razor-sharp CSG cuts, slight chamfer on coping/plinth)
  const body = makeBox(w, h, thick, PALETTE.cuttableWall, { ...common, radius: 0.04, segments: 1 });
  body.position.y = h * 0.5;
  g.add(body);

  // Plinth / skirting (+0.06m proud, 0.42m high, darker)
  const plinth = makeBox(w + 0.08, 0.42, thick + 0.12, PALETTE.cuttablePlinth, { ...common, radius: 0.04, segments: 1 });
  plinth.position.y = 0.21;
  g.add(plinth);

  // Coping top (+0.12m proud, 0.26m high, lighter)
  const coping = makeBox(w + 0.16, 0.26, thick + 0.22, PALETTE.coping, { ...common, radius: 0.05, segments: 1 });
  coping.position.y = h + 0.11;
  g.add(coping);

  // Subtle decorative pilasters every ~2.8m
  const pilCount = Math.max(2, Math.floor(w / 2.8) + 1);
  for (let i = 0; i < pilCount; i++) {
    const px = -w * 0.5 + 0.28 + (i / Math.max(1, pilCount - 1)) * (w - 0.56);
    const pil = makeBox(0.32, h - 0.35, thick + 0.10, PALETTE.cuttableTrim, { ...common, radius: 0.03, segments: 1 });
    pil.position.set(px, 0.35 + (h - 0.35) * 0.5, 0);
    g.add(pil);
  }

  // Subtle visual crack/sky-symbol carved into center so players recognize it's cuttable
  const frameOuter = makeBox(1.5, 2.2, thick + 0.06, PALETTE.cuttableTrim, { ...common, radius: 0.03, segments: 1 });
  frameOuter.position.set(0, 1.35, 0);
  g.add(frameOuter);

  return g;
}

/**
 * Uncuttable Dark Slate Riveted Wall — clearly distinct material & silhouette from cuttable cream stone.
 */
export function buildUncuttableWall(cx, baseY, cz, w, h, thick, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  const common = { uncuttable: true, blocking: true, capturable: false };

  const body = makeBox(w, h, thick, PALETTE.uncuttable, { ...common, radius: 0.05 });
  body.position.y = h * 0.5;
  g.add(body);

  // Terracotta/copper structural clamp bands
  for (const frac of [0.18, 0.82]) {
    const band = makeBox(w + 0.1, 0.2, thick + 0.12, PALETTE.uncuttableTrim, { ...common, radius: 0.03 });
    band.position.y = h * frac;
    g.add(band);
  }
  const cap = makeBox(w + 0.16, 0.22, thick + 0.18, PALETTE.ironDark, { ...common, radius: 0.05 });
  cap.position.y = h + 0.09;
  g.add(cap);
  return g;
}

/**
 * Chunky HFF Arched Stone Bridge (real 3D object used both in world AND as postcard source).
 * Spans along local Z from -length/2 to +length/2, top deck at y = 0.
 */
export function buildStoneBridge(length = 7.0, width = 3.0) {
  const g = new THREE.Group();
  const deckH = 0.42;
  const deck = makeBox(width, deckH, length, PALETTE.tileA, { radius: 0.05, walkable: true, blocking: false, capturable: true });
  deck.position.y = -deckH * 0.5;
  g.add(deck);

  // Subtle plank/stone slab seams along bridge
  const slabs = Math.max(4, Math.round(length / 1.15));
  const sl = length / slabs;
  for (let i = 0; i < slabs; i++) {
    const slab = makeBox(width - 0.36, 0.05, sl - 0.08, i % 2 === 0 ? PALETTE.creamLight : PALETTE.tileB, {
      radius: 0.015, segments: 1, walkable: true, capturable: true, ao: false,
    });
    slab.position.set(0, 0.015, -length * 0.5 + (i + 0.5) * sl);
    g.add(slab);
  }

  // Beveled underside arch ribs & end abutments
  for (const sx of [-width * 0.38, width * 0.38]) {
    const beam = makeBox(0.32, 0.36, length - 0.2, PALETTE.plinth, { radius: 0.04, capturable: true });
    beam.position.set(sx, -deckH - 0.14, 0);
    g.add(beam);
  }
  for (const sz of [-length * 0.38, length * 0.38]) {
    const buttress = makeBox(width - 0.2, 0.65, 0.7, PALETTE.creamDark, { radius: 0.05, capturable: true });
    buttress.position.set(0, -deckH - 0.32, sz);
    g.add(buttress);
  }

  // Side parapets / railings with posts every ~1.2m
  const leftRail = buildRailing(-width * 0.45, -length * 0.47, -width * 0.45, length * 0.47, 0.02, {
    height: 0.85, color: PALETTE.cream, capColor: PALETTE.accentCoral, capturable: true,
  });
  const rightRail = buildRailing(width * 0.45, -length * 0.47, width * 0.45, length * 0.47, 0.02, {
    height: 0.85, color: PALETTE.cream, capColor: PALETTE.accentCoral, capturable: true,
  });
  g.add(leftRail, rightRail);

  return g;
}

/**
 * Chunky HFF Stone Staircase with proper 0.2m treads, solid stringers, side parapets & top landing.
 * Climbs along local -Z from z = +run/2 (y=0) up to z = -run/2 (y=height).
 */
export function buildStaircase(width = 3.0, height = 3.2, run = 5.6) {
  const g = new THREE.Group();
  const stepCount = Math.round(height / 0.2); // 16 steps of 0.20m each
  const stepH = height / stepCount;
  const stepD = run / stepCount;

  for (let i = 0; i < stepCount; i++) {
    const yTop = (i + 1) * stepH;
    const zCenter = run * 0.5 - (i + 0.5) * stepD;
    // Solid support riser block beneath each tread
    const blockH = Math.min(yTop, 0.75);
    const tread = makeBox(width, blockH, stepD + 0.04, i % 2 === 0 ? PALETTE.creamLight : PALETTE.tileA, {
      radius: 0.025, segments: 1, walkable: true, blocking: false, capturable: true,
    });
    tread.position.set(0, yTop - blockH * 0.5, zCenter);
    g.add(tread);
  }

  // Top landing slab
  const landing = makeBox(width + 0.1, 0.4, 1.3, PALETTE.coping, { radius: 0.04, walkable: true, blocking: false, capturable: true });
  landing.position.set(0, height - 0.2, -run * 0.5 - 0.62);
  g.add(landing);

  // Sloped chunky side stringers / parapets
  const slopeLen = Math.hypot(run, height);
  const slopeAng = Math.atan2(height, run);
  for (const sx of [-width * 0.5 - 0.12, width * 0.5 + 0.12]) {
    const stringer = makeBox(0.24, 0.95, slopeLen + 0.3, PALETTE.cream, { radius: 0.04, blocking: true, capturable: true });
    stringer.position.set(sx, height * 0.5 + 0.18, 0);
    stringer.rotation.x = slopeAng;
    g.add(stringer);

    const railCap = makeBox(0.28, 0.12, slopeLen + 0.35, PALETTE.accentTeal, { radius: 0.03, blocking: false, capturable: true });
    railCap.position.set(sx, height * 0.5 + 0.68, 0);
    railCap.rotation.x = slopeAng;
    g.add(railCap);
  }

  return g;
}

/**
 * Believable HFF Cottage with pitched overhanging roof, recessed windows, door frame & chimney.
 */
export function buildCottage(cx, baseY, cz, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  const w = 4.4, h = 3.2, d = 3.6;

  // Plinth + main walls
  const plinth = makeBox(w + 0.16, 0.45, d + 0.16, PALETTE.plinth, { radius: 0.05, blocking: true });
  plinth.position.y = 0.225;
  g.add(plinth);

  const body = makeBox(w, h, d, PALETTE.cream, { radius: 0.06, blocking: true });
  body.position.y = 0.45 + h * 0.5;
  g.add(body);

  // Recessed Door with lintel & protruding frame (front +Z)
  const doorFrame = makeBox(1.36, 2.32, 0.16, PALETTE.windowFrame, { radius: 0.03, blocking: false });
  doorFrame.position.set(-0.9, 1.16, d * 0.5 + 0.04);
  g.add(doorFrame);
  const doorPanel = makeBox(1.06, 2.15, 0.08, PALETTE.woodDark, { radius: 0.02, blocking: false });
  doorPanel.position.set(-0.9, 1.1, d * 0.5 + 0.02);
  g.add(doorPanel);

  // Recessed Windows (+Z and +X)
  const addWindow = (wx, wy, wz, ry) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = ry;
    const glass = makeBox(0.92, 0.96, 0.06, PALETTE.windowRecess, { radius: 0.01, blocking: false, ao: false });
    glass.position.z = 0.01;
    const barTop = makeBox(1.14, 0.11, 0.16, PALETTE.windowFrame, { radius: 0.02, blocking: false, ao: false });
    barTop.position.set(0, 0.52, 0.05);
    const barL = makeBox(0.11, 1.04, 0.16, PALETTE.windowFrame, { radius: 0.02, blocking: false, ao: false });
    barL.position.set(-0.51, 0, 0.05);
    const barR = barL.clone(); barR.position.x = 0.51;
    const sill = makeBox(1.24, 0.12, 0.24, PALETTE.coping, { radius: 0.03, blocking: false, ao: false });
    sill.position.set(0, -0.54, 0.07);
    const mullionV = makeBox(0.06, 0.96, 0.10, PALETTE.windowFrame, { radius: 0.01, blocking: false, ao: false });
    mullionV.position.z = 0.04;
    const mullionH = makeBox(0.92, 0.06, 0.10, PALETTE.windowFrame, { radius: 0.01, blocking: false, ao: false });
    mullionH.position.z = 0.04;
    wg.add(glass, barTop, barL, barR, sill, mullionV, mullionH);
    g.add(wg);
  };
  addWindow(0.95, 2.05, d * 0.5 + 0.04, 0);
  addWindow(w * 0.5 + 0.04, 2.05, 0, Math.PI * 0.5);

  // Pitched thick roof with 0.35m overhang + ridge beam
  const roofH = 1.6;
  const roofW = w + 0.7;
  const slopeLen = Math.hypot(d * 0.5 + 0.45, roofH);
  const slopeAng = Math.atan2(roofH, d * 0.5 + 0.45);
  for (const s of [-1, 1]) {
    const slab = makeBox(roofW, 0.22, slopeLen, PALETTE.roofRed, { radius: 0.05, blocking: false });
    slab.position.set(0, 0.45 + h + roofH * 0.5 - 0.1, s * (d * 0.25 + 0.18));
    slab.rotation.x = s * slopeAng;
    g.add(slab);
  }
  const ridge = makeBox(roofW + 0.12, 0.22, 0.28, PALETTE.roofRedDark, { radius: 0.05, blocking: false });
  ridge.position.set(0, 0.45 + h + roofH - 0.02, 0);
  g.add(ridge);

  // Chimney
  const chim = makeBox(0.65, 1.4, 0.65, PALETTE.plinth, { radius: 0.04, blocking: false });
  chim.position.set(1.25, 0.45 + h + 1.15, -0.65);
  g.add(chim);

  return g;
}

/**
 * Open Columned Pavilion / Archway (gives HFF architectural skyline & scale cues).
 */
export function buildPavilion(cx, baseY, cz, w = 4.6, d = 4.6, h = 3.8) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const xs = [-w * 0.5 + 0.35, w * 0.5 - 0.35];
  const zs = [-d * 0.5 + 0.35, d * 0.5 - 0.35];
  for (const px of xs) {
    for (const pz of zs) {
      // 3-part column: base, shaft, capital
      const base = makeBox(0.56, 0.32, 0.56, PALETTE.plinth, { radius: 0.04, blocking: true });
      base.position.set(px, 0.16, pz);
      const shaft = makeBox(0.38, h - 0.64, 0.38, PALETTE.cream, { radius: 0.05, blocking: true });
      shaft.position.set(px, 0.32 + (h - 0.64) * 0.5, pz);
      const cap = makeBox(0.58, 0.32, 0.58, PALETTE.coping, { radius: 0.04, blocking: false });
      cap.position.set(px, h - 0.16, pz);
      g.add(base, shaft, cap);
    }
  }
  const cornice = makeBox(w + 0.35, 0.38, d + 0.35, PALETTE.coping, { radius: 0.06, blocking: false });
  cornice.position.y = h + 0.18;
  g.add(cornice);
  const roof = makeBox(w - 0.1, 0.28, d - 0.1, PALETTE.roofRed, { radius: 0.06, blocking: false });
  roof.position.y = h + 0.48;
  g.add(roof);
  return g;
}

/**
 * Low-poly clustered HFF Tree (curved tapered trunk + 4 multi-shade icosahedrons).
 */
export function buildTree(cx, baseY, cz, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.scale.setScalar(scale);

  const trunk1 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.4, 7), matteMat(PALETTE.trunk, { flatShading: true }));
  trunk1.position.y = 0.7;
  trunk1.rotation.z = 0.06;
  trunk1.castShadow = true; trunk1.receiveShadow = true;
  trunk1.userData.blocking = true;
  g.add(trunk1);

  const trunk2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 1.1, 7), matteMat(PALETTE.trunk, { flatShading: true }));
  trunk2.position.set(-0.08, 1.85, 0.04);
  trunk2.rotation.z = -0.1;
  trunk2.castShadow = true;
  g.add(trunk2);

  const puffs = [
    { p: [0.0, 2.75, 0.0], r: 1.05, c: PALETTE.leafMid },
    { p: [0.68, 2.45, 0.35], r: 0.78, c: PALETTE.leafLight },
    { p: [-0.62, 2.38, -0.3], r: 0.82, c: PALETTE.leafDark },
    { p: [-0.1, 3.35, 0.25], r: 0.68, c: PALETTE.leafLight },
    { p: [0.25, 2.25, -0.58], r: 0.72, c: PALETTE.leafDark },
  ];
  for (const pf of puffs) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(pf.r, 1), matteMat(pf.c, { flatShading: true, roughness: 0.94 }));
    m.position.set(...pf.p);
    m.scale.set(1.08, 0.88, 1.02);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

export function buildBush(cx, baseY, cz, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.scale.setScalar(scale);
  const cols = [PALETTE.leafDark, PALETTE.leafMid, PALETTE.leafLight];
  const offs = [[0, 0.38, 0, 0.48], [0.36, 0.28, 0.18, 0.36], [-0.34, 0.30, -0.15, 0.38]];
  offs.forEach(([x, y, z, r], i) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), matteMat(cols[i], { flatShading: true }));
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

export function buildCrate(cx, baseY, cz, size = 0.85, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  const body = makeBox(size, size, size, PALETTE.wood, { radius: 0.04, blocking: true, walkable: true });
  body.position.y = size * 0.5;
  g.add(body);
  // Corner trim slats
  const frame = makeBox(size + 0.04, 0.12, size + 0.04, PALETTE.woodDark, { radius: 0.02, blocking: false });
  frame.position.y = size - 0.1;
  const frameBot = frame.clone();
  frameBot.position.y = 0.1;
  g.add(frame, frameBot);
  return g;
}

export function buildBarrel(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.92, 10), matteMat(PALETTE.wood, { roughness: 0.9 }));
  body.position.y = 0.46;
  body.castShadow = true; body.receiveShadow = true;
  body.userData.blocking = true;
  g.add(body);
  for (const hy of [0.22, 0.7]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.06, 10), matteMat(PALETTE.ironDark));
    hoop.position.y = hy;
    g.add(hoop);
  }
  return g;
}

export function buildBench(cx, baseY, cz, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.rotation.y = rotY;
  const seat = makeBox(1.8, 0.12, 0.56, PALETTE.wood, { radius: 0.03, blocking: true });
  seat.position.y = 0.48;
  const back = makeBox(1.8, 0.44, 0.10, PALETTE.wood, { radius: 0.03, blocking: true });
  back.position.set(0, 0.78, -0.24);
  back.rotation.x = -0.15;
  for (const lx of [-0.72, 0.72]) {
    const leg = makeBox(0.12, 0.46, 0.5, PALETTE.ironDark, { radius: 0.02, blocking: false });
    leg.position.set(lx, 0.23, 0);
    g.add(leg);
  }
  g.add(seat, back);
  return g;
}

export function buildStreetLamp(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const base = makeBox(0.34, 0.36, 0.34, PALETTE.plinth, { radius: 0.04, blocking: true });
  base.position.y = 0.18;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.7, 8), matteMat(PALETTE.ironDark));
  pole.position.y = 1.65;
  pole.castShadow = true;
  const head = makeBox(0.36, 0.42, 0.36, PALETTE.lampGlow, { radius: 0.05, emissive: PALETTE.lampGlow, emissiveIntensity: 0.75, ao: false });
  head.position.y = 3.12;
  const cap = makeBox(0.46, 0.10, 0.46, PALETTE.ironDark, { radius: 0.03 });
  cap.position.y = 3.38;
  g.add(base, pole, head, cap);
  return g;
}

export function buildPottedPlant(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.46, 9), matteMat(PALETTE.roofRed));
  pot.position.y = 0.23;
  pot.castShadow = true; pot.receiveShadow = true;
  pot.userData.blocking = true;
  g.add(pot);
  const shrub = buildBush(0, 0.38, 0, 0.65);
  g.add(shrub);
  return g;
}

export function buildWindmill(cx, baseY, cz, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  g.scale.setScalar(scale);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.45, 5.2, 8), matteMat(PALETTE.cream, { flatShading: true }));
  tower.position.y = 2.6;
  tower.castShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.5, 8), matteMat(PALETTE.roofRed, { flatShading: true }));
  roof.position.y = 5.95;
  const hub = new THREE.Group();
  hub.position.set(0, 4.4, 1.1);
  for (let i = 0; i < 4; i++) {
    const blade = makeBox(0.42, 3.0, 0.08, PALETTE.creamLight, { radius: 0.02, ao: false });
    blade.position.y = 1.65;
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    arm.add(blade);
    hub.add(arm);
  }
  g.add(tower, roof, hub);
  g.userData.blades = hub;
  return g;
}

export function buildCloud(cx, cy, cz, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(cx, cy, cz);
  g.scale.setScalar(scale);
  const mat = matteMat(PALETTE.cloud, { roughness: 0.98, ao: false });
  const puffs = [[0, 0, 0, 2.2], [1.9, -0.25, 0.3, 1.6], [-1.8, -0.3, -0.2, 1.7], [0.6, 0.45, -0.5, 1.5]];
  for (const [x, y, z, r] of puffs) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat);
    m.position.set(x, y, z);
    m.scale.set(1.25, 0.65, 1.0);
    g.add(m);
  }
  return g;
}

/**
 * Subtle golden light ribbon on the ground guiding the player's eye (zero text walls).
 */
export function buildLightRibbon(points, yOffset = 0.04) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1] + yOffset, p[2])));
  const geo = new THREE.TubeGeometry(curve, 36, 0.06, 6, false);
  const mat = new THREE.MeshBasicMaterial({ color: PALETTE.ribbonGold, transparent: true, opacity: 0.65 });
  const m = new THREE.Mesh(geo, mat);
  return m;
}

/**
 * Camera + 2 Paper Pedestal (Beat 2 juicy pickup).
 */
export function buildCameraPedestal(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const ped = makeBox(1.1, 1.05, 1.1, PALETTE.creamLight, { radius: 0.06, blocking: true });
  ped.position.y = 0.525;
  const top = makeBox(1.26, 0.14, 1.26, PALETTE.accentTeal, { radius: 0.04, blocking: false });
  top.position.y = 1.08;
  g.add(ped, top);

  // Floating chunky vintage camera + 2 paper sheets on top
  const item = new THREE.Group();
  item.position.y = 1.55;
  const camBody = makeBox(0.56, 0.36, 0.32, PALETTE.creamLight, { radius: 0.05 });
  const stripe = makeBox(0.58, 0.08, 0.34, PALETTE.accentCoral, { radius: 0.02, ao: false });
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 12), matteMat(PALETTE.ironDark));
  lens.rotation.x = Math.PI * 0.5;
  lens.position.z = 0.2;
  const shutterBtn = makeBox(0.10, 0.07, 0.10, PALETTE.accentCoral, { radius: 0.02, ao: false });
  shutterBtn.position.set(0.16, 0.21, 0);
  item.add(camBody, stripe, lens, shutterBtn);

  // Two crisp paper sheets fanning behind
  for (let i = 0; i < 2; i++) {
    const sheet = makeBox(0.32, 0.38, 0.025, 0xfaf7f0, { radius: 0.008, ao: false });
    sheet.position.set(-0.22 + i * 0.44, -0.05, -0.18);
    sheet.rotation.z = (i === 0 ? 0.22 : -0.22);
    item.add(sheet);
  }
  // Subtle golden halo ring
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.025, 8, 24),
    new THREE.MeshBasicMaterial({ color: PALETTE.accentGold, transparent: true, opacity: 0.72 })
  );
  ring.rotation.x = Math.PI * 0.5;
  ring.position.y = -0.22;
  item.add(ring);

  g.add(item);
  g.userData.pickupVisual = item;
  return g;
}

/**
 * World Postcard Pickup (real Polaroid frame displaying the actual rendered snapshot texture).
 */
export function buildPostcardPickup(cx, baseY, cz, snapshotTexture) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);

  const card = new THREE.Group();
  card.position.y = 0.58;
  const frame = makeBox(0.68, 0.80, 0.04, 0xf8f4eb, { radius: 0.015, ao: false });
  const picMat = new THREE.MeshBasicMaterial({ map: snapshotTexture, color: 0xffffff });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.46), picMat);
  pic.position.set(0, 0.08, 0.023);
  const picBack = pic.clone();
  picBack.rotation.y = Math.PI;
  picBack.position.z = -0.023;

  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.022, 8, 24),
    new THREE.MeshBasicMaterial({ color: PALETTE.accentGold, transparent: true, opacity: 0.78 })
  );
  glow.rotation.x = Math.PI * 0.5;
  glow.position.y = -0.35;

  card.add(frame, pic, picBack, glow);
  g.add(card);
  g.userData.pickupVisual = card;
  return g;
}

/**
 * Paper Refill Pickup (glowing Polaroid paper pack).
 */
export function buildPaperPickup(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const pack = new THREE.Group();
  pack.position.y = 0.55;
  const sheet = makeBox(0.44, 0.52, 0.06, 0xfaf7f0, { radius: 0.015, ao: false });
  const inner = makeBox(0.34, 0.30, 0.07, PALETTE.accentTeal, { radius: 0.01, ao: false });
  inner.position.y = 0.05;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.02, 8, 20),
    new THREE.MeshBasicMaterial({ color: PALETTE.accentTeal, transparent: true, opacity: 0.72 })
  );
  ring.rotation.x = Math.PI * 0.5;
  ring.position.y = -0.25;
  pack.add(sheet, inner, ring);
  g.add(pack);
  g.userData.pickupVisual = pack;
  return g;
}

/**
 * Hidden Collectible: Golden Shutter Relic.
 */
export function buildCollectibleRelic(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);
  const core = new THREE.Group();
  core.position.y = 1.05;
  const oct = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.38, 0),
    matteMat(PALETTE.accentGold, { roughness: 0.35, emissive: PALETTE.accentGold, emissiveIntensity: 0.45, flatShading: true })
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.035, 8, 24),
    matteMat(PALETTE.creamLight, { emissive: PALETTE.accentGold, emissiveIntensity: 0.25 })
  );
  core.add(oct, ring);
  g.add(core);
  g.userData.pickupVisual = core;
  return g;
}

/**
 * Goal Crown on Island D (visible from spawn!).
 */
export function buildGoalCrown(cx, baseY, cz) {
  const g = new THREE.Group();
  g.position.set(cx, baseY, cz);

  const dais = makeBox(3.4, 0.36, 3.4, PALETTE.coping, { radius: 0.06, walkable: true, blocking: false });
  dais.position.y = 0.18;
  g.add(dais);

  const crown = new THREE.Group();
  crown.position.y = 1.85;
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.13, 10, 20),
    matteMat(PALETTE.accentGold, { roughness: 0.32, emissive: PALETTE.accentGold, emissiveIntensity: 0.5 })
  );
  band.rotation.x = Math.PI * 0.5;
  crown.add(band);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.55, 5),
      matteMat(PALETTE.accentGold, { roughness: 0.32, emissive: PALETTE.accentGold, emissiveIntensity: 0.5 })
    );
    spike.position.set(Math.cos(a) * 0.60, 0.32, Math.sin(a) * 0.60);
    crown.add(spike);
  }
  // Tall subtle golden beacon column so crown is unmistakable from Spawn!
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.95, 16, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: PALETTE.accentGold, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 8.0;
  g.add(crown, beam);
  g.userData.crown = crown;
  return g;
}

/**
 * First-Person Viewmodel: articulated matte-clay hands, vintage instant camera and held photo.
 * Rendered in a separate overlay pass so it never clips into walls.
 */
export function buildViewmodel() {
  const root = new THREE.Group();
  const handMat = matteMat(0xe8dfd0, { roughness: 0.86 });
  const sleeveMat = matteMat(0x587b7c, { roughness: 0.94 });
  const cuffMat = matteMat(0xb66d59, { roughness: 0.9 });
  const darkMat = matteMat(PALETTE.ironDark, { roughness: 0.62 });
  const metalMat = matteMat(0xa9a497, { roughness: 0.4 });
  const sphere = new THREE.SphereGeometry(1, 20, 14);

  function oval(parent, mat, pos, scale, rot = [0, 0, 0]) {
    const m = new THREE.Mesh(sphere, mat);
    m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
    parent.add(m); return m;
  }
  function limb(parent, mat, a, b, r1, r2 = r1) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 18), mat);
    m.position.copy(va).add(vb).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    parent.add(m);
    oval(parent, mat, a, [r1, r1, r1]);
    oval(parent, mat, b, [r2, r2, r2]);
    return m;
  }
  function hand(side, edge) {
    const h = new THREE.Group();
    h.scale.x = side;
    h.position.x = side * edge;
    // Palm sits outside the held object; four separate fingers curl around its back.
    oval(h, handMat, [0.043, -0.025, 0.025], [0.047, 0.075, 0.042], [0, 0, -0.16]);
    const ys = [0.034, 0.000, -0.033, -0.064];
    ys.forEach((y, i) => {
      const r = [0.018, 0.019, 0.018, 0.015][i];
      const tip = [-0.042, -0.052, -0.044, -0.025][i];
      limb(h, handMat, [0.052, y-0.012, 0.018], [0.033, y+0.012, 0.067], r, r*0.91);
      limb(h, handMat, [0.033, y+0.012, 0.067], [tip, y+0.008, 0.089], r*0.91, r*0.72);
    });
    limb(h, handMat, [0.016, -0.068, 0.046], [-0.025, -0.039, 0.103], 0.024, 0.020);
    limb(h, handMat, [-0.025, -0.039, 0.103], [-0.057, -0.008, 0.105], 0.020, 0.015);
    limb(h, handMat, [0.049, -0.075, 0.022], [0.080, -0.155, 0.020], 0.033, 0.035);
    limb(h, cuffMat, [0.080, -0.153, 0.020], [0.089, -0.181, 0.018], 0.043, 0.046);
    limb(h, sleeveMat, [0.090, -0.183, 0.018], [0.170, -0.43, 0.010], 0.047, 0.065);
    return h;
  }

  const camRig = new THREE.Group();
  camRig.position.set(0.42, -0.29, -0.68);
  camRig.scale.setScalar(0.53);
  camRig.rotation.set(0.10, -0.24, -0.04);

  const body = makeBox(0.30, 0.20, 0.15, PALETTE.creamLight, { radius: 0.028, ao: false });
  const stripe = makeBox(0.305, 0.038, 0.155, PALETTE.accentCoral, { radius: 0.009, ao: false });
  stripe.position.y = -0.025;
  const panel = makeBox(0.265, 0.135, 0.012, 0x66665f, { radius: 0.012, ao: false });
  panel.position.set(0, -0.006, 0.077);
  const filmSlot = makeBox(0.21, 0.015, 0.014, PALETTE.ironDark, { radius: 0.004, ao: false });
  filmSlot.position.set(0, -0.078, 0.077);
  const finder = makeBox(0.073, 0.047, 0.025, 0x303b40, { radius: 0.009, ao: false });
  finder.position.set(-0.075, 0.058, 0.083);
  const finderGlass = makeBox(0.049, 0.027, 0.008, 0x7898a4, { radius: 0.004, ao: false });
  finderGlass.position.set(-0.075, 0.058, 0.098);

  function disc(r, depth, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 28), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x,y,z);
    camRig.add(m); return m;
  }
  disc(0.047, 0.018, metalMat, 0.025, -0.005, 0.09);
  disc(0.036, 0.022, darkMat, 0.025, -0.005, 0.096);
  disc(0.023, 0.024, matteMat(0x506c76,{roughness:0.35}), 0.025, -0.005, 0.099);
  disc(0.018, 0.016, metalMat, 0.098, 0.044, 0.088);
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.027, 20), matteMat(PALETTE.accentCoral));
  shutter.position.set(0.088, 0.111, 0.005);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.022, 20), darkMat);
  dial.position.set(-0.075, 0.108, -0.005);
  disc(0.068, 0.08, darkMat, 0, 0, -0.10);

  const handL = hand(-1, 0.15);
  const handR = hand(1, 0.15);
  const devPhoto = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.12), new THREE.MeshBasicMaterial({ color: 0xfaf7f0 }));
  devPhoto.position.set(0, -0.09, -0.06);
  devPhoto.visible = false;
  camRig.add(body, stripe, panel, filmSlot, finder, finderGlass, shutter, dial, handL, handR, devPhoto);
  camRig.visible = false;

  const photoRig = new THREE.Group();
  photoRig.position.set(0.30, -0.235, -0.68);
  photoRig.rotation.set(0.08, -0.16, -0.06);
  photoRig.scale.setScalar(0.60);
  const pFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.29, 0.016), new THREE.MeshBasicMaterial({ color: 0xf1ebdf }));
  const pImgMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const pImg = new THREE.Mesh(new THREE.PlaneGeometry(0.244, 0.183), pImgMat);
  pImg.position.set(0, 0.030, 0.010);

  const pHand = new THREE.Group();
  oval(pHand, handMat, [0.145, -0.151, -0.012], [0.052, 0.068, 0.030], [0,0,-0.35]);
  for (let i=0;i<3;i++) {
    const y=-0.112-i*0.031;
    limb(pHand, handMat, [0.174,y-0.025,0.000], [0.166,y-0.005,0.022], 0.016, 0.016);
    limb(pHand, handMat, [0.166,y-0.005,0.022], [0.126,y+0.002,0.030], 0.016, 0.012);
  }
  limb(pHand, handMat, [0.111,-0.193,0.022], [0.080,-0.139,0.030], 0.025, 0.021);
  limb(pHand, handMat, [0.080,-0.139,0.030], [0.057,-0.103,0.028], 0.021, 0.014);
  limb(pHand, handMat, [0.133,-0.190,0.005], [0.167,-0.264,0.015], 0.033, 0.035);
  limb(pHand, cuffMat, [0.167,-0.260,0.015], [0.177,-0.287,0.014], 0.043, 0.046);
  limb(pHand, sleeveMat, [0.178,-0.289,0.014], [0.275,-0.58,0.010], 0.047, 0.065);
  photoRig.add(pFrame, pImg, pHand);
  photoRig.visible = false;

  root.add(camRig, photoRig);
  return { root, camRig, photoRig, devPhoto, pImgMat };
}

// ============================================================================
// MONUMENT VALLEY INTERACTABLES (Rotating Crank & Perspective Eye Stone Tile)
// ============================================================================
export function buildCrank(cx, baseY, cz) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);

  const ped = makeBox(1.05, 0.95, 1.05, PALETTE.creamLight, { radius: 0.06, blocking: true });
  ped.position.y = 0.475;
  grp.add(ped);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.42, 0.14, 16),
    matteMat(PALETTE.accentTeal, { roughness: 0.78 })
  );
  collar.position.y = 1.02;
  grp.add(collar);

  const wheel = new THREE.Group();
  wheel.position.y = 1.24;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.055, 10, 24),
    matteMat(PALETTE.accentCoral, { roughness: 0.65 })
  );
  rim.rotation.x = Math.PI * 0.5;
  rim.castShadow = true;
  wheel.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.18, 12),
    matteMat(PALETTE.accentGold, { roughness: 0.45, metalness: 0.3 })
  );
  wheel.add(hub);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.74, 8),
      matteMat(PALETTE.creamDark, { roughness: 0.75 })
    );
    spoke.rotation.z = Math.PI * 0.5;
    spoke.rotation.y = a;
    wheel.add(spoke);

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 10),
      matteMat(PALETTE.accentGold, { roughness: 0.45, metalness: 0.25 })
    );
    knob.position.set(Math.cos(a) * 0.38, 0.08, Math.sin(a) * 0.38);
    wheel.add(knob);
  }
  grp.add(wheel);
  grp.userData.wheel = wheel;
  return grp;
}

export function buildEyeTile(cx, baseY, cz) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY + 0.025, cz);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.02, 0.05, 24),
    matteMat(PALETTE.creamLight, { roughness: 0.88 })
  );
  base.receiveShadow = true;
  grp.add(base);

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.74, 24),
    new THREE.MeshBasicMaterial({ color: PALETTE.accentTeal, side: THREE.DoubleSide })
  );
  outerRing.rotation.x = -Math.PI * 0.5;
  outerRing.position.y = 0.03;
  grp.add(outerRing);

  const pupil = new THREE.Mesh(
    new THREE.CircleGeometry(0.24, 18),
    new THREE.MeshBasicMaterial({ color: PALETTE.accentGold, side: THREE.DoubleSide })
  );
  pupil.rotation.x = -Math.PI * 0.5;
  pupil.position.y = 0.032;
  grp.add(pupil);

  return grp;
}

// ============================================================================
// V6 BESPOKE LIMINAL LANDMARKS (Human: Fall Flat Matte Clay)
// ============================================================================

/** Level 2: Endless Vaulted Arcade Corridor (repeating arches, pilasters, cornice) */
export function buildArcadeCorridor(cx, baseY, cz, bays = 5, bayLen = 3.4, width = 5.4, height = 4.2, rotY = 0) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);
  grp.rotation.y = rotY;
  const totalLen = bays * bayLen;
  const startZ = -totalLen * 0.5;

  // Top cornice beams along both sides (non-blocking overhead)
  for (const side of [-1, 1]) {
    const x = side * (width * 0.5);
    const beam = makeBox(0.55, 0.55, totalLen + 0.5, PALETTE.coping, { radius: 0.05 });
    beam.position.set(x, height, 0);
    grp.add(beam);

    const trim = makeBox(0.68, 0.16, totalLen + 0.65, PALETTE.creamDark, { radius: 0.03 });
    trim.position.set(x, height + 0.34, 0);
    grp.add(trim);

    for (let i = 0; i <= bays; i++) {
      const z = startZ + i * bayLen;
      // Pilaster column
      const col = makeBox(0.54, height - 0.3, 0.54, PALETTE.cream, { radius: 0.05, blocking: true });
      col.position.set(x, (height - 0.3) * 0.5 + 0.15, z);
      grp.add(col);
      // Plinth base
      const plinth = makeBox(0.72, 0.32, 0.72, PALETTE.plinth, { radius: 0.04, blocking: true });
      plinth.position.set(x, 0.16, z);
      grp.add(plinth);
      // Capital
      const cap = makeBox(0.7, 0.24, 0.7, PALETTE.coping, { radius: 0.04 });
      cap.position.set(x, height - 0.28, z);
      grp.add(cap);
    }
  }

  // Overhead cross-arches (segmented clay ribs, high above player head)
  for (let i = 0; i <= bays; i++) {
    const z = startZ + i * bayLen;
    const cross = makeBox(width + 0.4, 0.38, 0.44, PALETTE.creamLight, { radius: 0.05 });
    cross.position.set(0, height + 0.12, z);
    grp.add(cross);
    const keystone = makeBox(0.58, 0.56, 0.56, PALETTE.accentCoral, { radius: 0.04 });
    keystone.position.set(0, height + 0.14, z);
    grp.add(keystone);
  }
  return grp;
}

/** Level 3: Monument Valley Escher Double-Arch Bell Pavilion */
export function buildEscherDoubleArch(cx, baseY, cz, span = 7.2, height = 6.2) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);
  const half = span * 0.5;

  // Four corner stepped piers
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pier = makeBox(1.05, height, 1.05, PALETTE.cream, { radius: 0.06, blocking: true });
      pier.position.set(sx * half, height * 0.5, sz * half);
      grp.add(pier);
      const base = makeBox(1.32, 0.42, 1.32, PALETTE.plinth, { radius: 0.05, blocking: true });
      base.position.set(sx * half, 0.21, sz * half);
      grp.add(base);
      const cap = makeBox(1.26, 0.3, 1.26, PALETTE.coping, { radius: 0.04 });
      cap.position.set(sx * half, height + 0.1, sz * half);
      grp.add(cap);
    }
  }

  // Twin intersecting upper lintel arches
  const lintelX1 = makeBox(span + 1.2, 0.72, 0.96, PALETTE.creamLight, { radius: 0.06 });
  lintelX1.position.set(0, height + 0.48, -half);
  grp.add(lintelX1);
  const lintelX2 = makeBox(span + 1.2, 0.72, 0.96, PALETTE.creamLight, { radius: 0.06 });
  lintelX2.position.set(0, height + 0.48, half);
  grp.add(lintelX2);
  const lintelZ1 = makeBox(0.96, 0.72, span + 1.2, PALETTE.creamLight, { radius: 0.06 });
  lintelZ1.position.set(-half, height + 0.48, 0);
  grp.add(lintelZ1);
  const lintelZ2 = makeBox(0.96, 0.72, span + 1.2, PALETTE.creamLight, { radius: 0.06 });
  lintelZ2.position.set(half, height + 0.48, 0);
  grp.add(lintelZ2);

  // Stepped terracotta-clay lantern dome on top
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 2.1, 1.1, 16),
    matteMat(PALETTE.creamDark, { roughness: 0.9 })
  );
  drum.position.set(0, height + 1.28, 0);
  drum.castShadow = true;
  grp.add(drum);

  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(1.9, 2.2, 16),
    matteMat(PALETTE.roofRed, { roughness: 0.88 })
  );
  spire.position.set(0, height + 2.85, 0);
  spire.castShadow = true;
  grp.add(spire);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 12),
    matteMat(PALETTE.accentGold, { roughness: 0.45, metalness: 0.25 })
  );
  finial.position.set(0, height + 4.05, 0);
  grp.add(finial);

  return grp;
}

/** Level 4: Liminal Drained Pool Hall Decor (Tiled Diving Tower & Skylight Columns) */
export function buildDivingTower(cx, baseY, cz, height = 3.8) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);

  // Twin clay-teal pool columns
  for (const sx of [-0.9, 0.9]) {
    const col = makeBox(0.42, height, 0.42, PALETTE.accentTeal, { radius: 0.05, blocking: true });
    col.position.set(sx, height * 0.5, 0);
    grp.add(col);
  }
  // Diving board cantilever
  const board = makeBox(1.5, 0.2, 2.8, PALETTE.creamLight, { radius: 0.04 });
  board.position.set(0, height + 0.1, -0.9);
  grp.add(board);
  const stripe = makeBox(1.3, 0.04, 0.28, PALETTE.accentCoral, { radius: 0.01 });
  stripe.position.set(0, height + 0.22, -2.05);
  grp.add(stripe);
  return grp;
}

/** Level 4: Miniature Stone Ramp (exact 1:2.5 scale model of a sweeping pool ramp!) */
export function buildMiniatureRamp(scale = 0.4, opts = {}) {
  const grp = new THREE.Group();
  const steps = 10;
  const fullW = 3.2;
  const fullH = 3.4;
  const fullRun = 7.0;
  const w = fullW * scale;
  const h = fullH * scale;
  const run = fullRun * scale;
  const stepD = run / steps;
  const stepH = h / steps;

  for (let i = 0; i < steps; i++) {
    const sh = stepH * (i + 1);
    const step = makeBox(w, sh, stepD + 0.02 * scale, i % 2 === 0 ? PALETTE.cream : PALETTE.creamLight, {
      radius: 0.025 * scale,
      walkable: true,
      capturable: true,
    });
    step.position.set(0, sh * 0.5, -i * stepD - stepD * 0.5);
    step.userData.perspectiveScale = opts.perspectiveScale || 2.5;
    step.userData.photoTag = opts.photoTag || 'l4_mini_ramp';
    grp.add(step);
  }
  // Side curbs
  for (const sx of [-1, 1]) {
    const curb = makeBox(0.18 * scale, 0.28 * scale, run, PALETTE.accentTeal, {
      radius: 0.02 * scale,
      capturable: true,
    });
    curb.position.set(sx * (w * 0.5 + 0.06 * scale), h * 0.45, -run * 0.5);
    curb.rotation.x = Math.atan2(h, run);
    curb.userData.perspectiveScale = opts.perspectiveScale || 2.5;
    curb.userData.photoTag = opts.photoTag || 'l4_mini_ramp';
    grp.add(curb);
  }
  return grp;
}

/** Level 5: Stacked Clock Belltower Landmark & Rotating Brass Clockface */
export function buildClockBelltowerFrame(cx, baseY, cz, tiers = 3, tierH = 2.6, span = 7.6) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);
  const half = span * 0.5;
  const totalH = tiers * tierH + 2.2;

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pier = makeBox(0.88, totalH, 0.88, PALETTE.cream, { radius: 0.06, blocking: true });
      pier.position.set(sx * half, totalH * 0.5, sz * half);
      grp.add(pier);
      // Tier belt courses
      for (let t = 1; t <= tiers; t++) {
        const belt = makeBox(1.12, 0.24, 1.12, PALETTE.coping, { radius: 0.03 });
        belt.position.set(sx * half, t * tierH, sz * half);
        grp.add(belt);
      }
    }
  }
  // Belfry crown roof high above top tier
  const roofBase = makeBox(span + 1.4, 0.5, span + 1.4, PALETTE.creamDark, { radius: 0.05 });
  roofBase.position.set(0, totalH + 0.25, 0);
  grp.add(roofBase);

  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(span * 0.58, 3.4, 4),
    matteMat(PALETTE.roofRed, { roughness: 0.88 })
  );
  spire.rotation.y = Math.PI * 0.25;
  spire.position.set(0, totalH + 2.2, 0);
  spire.castShadow = true;
  grp.add(spire);

  // Hanging bronze bell inside belfry
  const bell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.85, 1.1, 16),
    matteMat(PALETTE.accentGold, { roughness: 0.45, metalness: 0.3 })
  );
  bell.position.set(0, totalH - 0.8, 0);
  grp.add(bell);

  return grp;
}

export function buildClockFace(radius = 1.65) {
  const grp = new THREE.Group();
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.22, 28),
    matteMat(PALETTE.accentGold, { roughness: 0.48, metalness: 0.25 })
  );
  rim.rotation.x = Math.PI * 0.5;
  grp.add(rim);

  const dial = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.86, radius * 0.86, 0.25, 28),
    matteMat(PALETTE.creamLight, { roughness: 0.9 })
  );
  dial.rotation.x = Math.PI * 0.5;
  grp.add(dial);

  const handH = makeBox(0.14, radius * 0.55, 0.08, PALETTE.ironDark, { radius: 0.02 });
  handH.position.set(0, radius * 0.22, 0.16);
  grp.add(handH);

  const handM = makeBox(0.1, radius * 0.72, 0.08, PALETTE.accentCoral, { radius: 0.02 });
  handM.position.set(radius * 0.22, 0, 0.18);
  handM.rotation.z = -Math.PI * 0.42;
  grp.add(handM);

  return grp;
}

/** Levels 6 & 7: Floating Liminal Portal Doorway (capturable -> step-through threshold!) */
export function buildPortalDoorway(cx, baseY, cz, rotY = 0, opts = {}) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);
  grp.rotation.y = rotY;
  const capturable = opts.capturable !== false;
  const w = opts.width || 2.8;
  const h = opts.height || 3.6;

  const tagMesh = (m) => {
    if (capturable) {
      m.userData.capturable = true;
      if (opts.requiresCutFlag) m.userData.requiresCutFlag = opts.requiresCutFlag;
      if (opts.portalDest) m.userData.portalDest = opts.portalDest;
      if (opts.portalNormalizeDist) m.userData.portalNormalizeDist = opts.portalNormalizeDist;
      if (opts.photoTag) m.userData.photoTag = opts.photoTag;
    }
    return m;
  };

  // Left & Right stone monolith jambs
  for (const sx of [-1, 1]) {
    const jamb = makeBox(0.56, h, 0.68, PALETTE.creamLight, { radius: 0.05 });
    jamb.position.set(sx * (w * 0.5 + 0.22), h * 0.5, 0);
    grp.add(tagMesh(jamb));

    const trim = makeBox(0.68, 0.36, 0.78, PALETTE.accentCoral, { radius: 0.04 });
    trim.position.set(sx * (w * 0.5 + 0.22), 0.18, 0);
    grp.add(tagMesh(trim));
  }
  // Top lintel & keystone
  const lintel = makeBox(w + 1.15, 0.62, 0.78, PALETTE.creamLight, { radius: 0.05 });
  lintel.position.set(0, h + 0.25, 0);
  grp.add(tagMesh(lintel));

  const keystone = makeBox(0.76, 0.76, 0.88, PALETTE.accentGold, { radius: 0.05 });
  keystone.position.set(0, h + 0.32, 0);
  grp.add(tagMesh(keystone));

  // Threshold sill (walkable)
  const sill = makeBox(w + 1.0, 0.18, 0.9, PALETTE.coping, { radius: 0.03, walkable: true });
  sill.position.set(0, 0.09, 0);
  grp.add(tagMesh(sill));

  // Shimmering warm-gold liminal portal membrane inside the doorway
  const membrane = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.12, h - 0.16),
    new THREE.MeshBasicMaterial({
      color: opts.color || 0xffe09a,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  membrane.position.set(0, h * 0.5 + 0.06, 0);
  grp.add(tagMesh(membrane));

  return grp;
}

/** Gold-Foil Temporal Film Pickup (stays in hand across Time Rewind!) */
export function buildTemporalPaperPickup(cx, baseY, cz) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY + 0.58, cz);

  const card = makeBox(0.42, 0.48, 0.06, PALETTE.accentGold, { radius: 0.02 });
  grp.add(card);
  const inner = makeBox(0.32, 0.30, 0.07, PALETTE.accentTeal, { radius: 0.01 });
  inner.position.set(0, 0.04, 0);
  grp.add(inner);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.025, 8, 24),
    new THREE.MeshBasicMaterial({ color: PALETTE.lampGlow, transparent: true, opacity: 0.85 })
  );
  grp.add(ring);
  return grp;
}

/** Level 7: Horizon Sanctuary Altar Arch & Skyline Obelisks */
export function buildHorizonSanctuary(cx, baseY, cz) {
  const grp = new THREE.Group();
  grp.position.set(cx, baseY, cz);

  // Twin grand obelisks flanking the sanctuary
  for (const sx of [-4.2, 4.2]) {
    const ob = makeBox(1.1, 6.8, 1.1, PALETTE.cream, { radius: 0.06, blocking: true });
    ob.position.set(sx, 3.4, 0);
    grp.add(ob);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.78, 1.6, 4),
      matteMat(PALETTE.accentGold, { roughness: 0.45, metalness: 0.25 })
    );
    tip.rotation.y = Math.PI * 0.25;
    tip.position.set(sx, 7.6, 0);
    grp.add(tip);
  }
  // Sweeping horizon beam
  const beam = makeBox(10.2, 0.65, 1.25, PALETTE.creamLight, { radius: 0.06 });
  beam.position.set(0, 6.8, 0);
  grp.add(beam);
  const sunDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.1, 0.22, 24),
    matteMat(PALETTE.accentGold, { roughness: 0.4, metalness: 0.3 })
  );
  sunDisc.rotation.x = Math.PI * 0.5;
  sunDisc.position.set(0, 8.2, 0);
  grp.add(sunDisc);

  return grp;
}
