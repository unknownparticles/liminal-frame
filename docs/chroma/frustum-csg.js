/**
 * Frustum CSG, Exact Capture, Ear-Clipped Solid Caps, Sliver Cleanup, and Overlap Checks (v4).
 * Fixes v3 issues C1-C5, C11-C13:
 * - Per-mesh 2D loop chaining + ear-clipping triangulation for solid cross-section caps (no X-crossing triangles).
 * - Cap inset by 0.002m along inward normal to eliminate z-fighting.
 * - Connected-component cleanup removes tiny floating slivers and returns their bounding boxes as physics debris.
 * - World-space overlap check prevents placed stamps from clipping into existing solid geometry.
 */
import * as THREE from './vendor/three.module.js';

const EPS = 1e-4;

export function buildFrustumPlanes(matrixWorld, fovDeg, aspect, near, far) {
  const cam = new THREE.PerspectiveCamera(fovDeg, aspect, near, far);
  cam.matrixAutoUpdate = false;
  cam.matrixWorld.copy(matrixWorld);
  cam.matrixWorldInverse.copy(matrixWorld).invert();
  cam.updateProjectionMatrix();
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(m);
  return { planes: frustum.planes.map(p => p.clone()), camera: cam };
}

function lerpVertex(a, b, t) {
  return {
    p: new THREE.Vector3().lerpVectors(a.p, b.p, t),
    n: new THREE.Vector3().lerpVectors(a.n, b.n, t).normalize(),
    uv: a.uv && b.uv ? new THREE.Vector2().lerpVectors(a.uv, b.uv, t) : null,
  };
}

function splitPolygonByPlane(poly, plane) {
  const inside = [];
  const outside = [];
  const cuts = [];
  const len = poly.length;
  for (let i = 0; i < len; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % len];
    const da = plane.distanceToPoint(a.p);
    const db = plane.distanceToPoint(b.p);
    const aIn = da >= -EPS;
    const bIn = db >= -EPS;
    if (aIn) inside.push(a);
    else outside.push(a);
    if (aIn !== bIn) {
      const denom = da - db;
      const t = Math.abs(denom) > 1e-8 ? THREE.MathUtils.clamp(da / denom, 0, 1) : 0.5;
      const mid = lerpVertex(a, b, t);
      inside.push(mid);
      outside.push(mid);
      cuts.push(mid.p.clone());
    }
  }
  let cutSeg = null;
  if (cuts.length >= 2 && cuts[0].distanceToSquared(cuts[1]) > 1e-6) {
    cutSeg = [cuts[0], cuts[1]];
  }
  return {
    inside: inside.length >= 3 ? inside : [],
    outside: outside.length >= 3 ? outside : [],
    cutSeg,
  };
}

function triangulatePoly(poly, outPos, outNorm, outUv) {
  if (poly.length < 3) return;
  const v0 = poly[0];
  for (let i = 1; i < poly.length - 1; i++) {
    const v1 = poly[i];
    const v2 = poly[i + 1];
    outPos.push(v0.p.x, v0.p.y, v0.p.z, v1.p.x, v1.p.y, v1.p.z, v2.p.x, v2.p.y, v2.p.z);
    outNorm.push(v0.n.x, v0.n.y, v0.n.z, v1.n.x, v1.n.y, v1.n.z, v2.n.x, v2.n.y, v2.n.z);
    if (outUv) {
      if (v0.uv && v1.uv && v2.uv) {
        outUv.push(v0.uv.x, v0.uv.y, v1.uv.x, v1.uv.y, v2.uv.x, v2.uv.y);
      } else {
        outUv.push(0, 0, 0, 0, 0, 0);
      }
    }
  }
}

function extractWorldTriangles(mesh) {
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry;
  const posAttr = geo.attributes.position;
  if (!posAttr || posAttr.count === 0) return { tris: [], hasUv: false };
  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;
  const index = geo.index;
  const matWorld = mesh.matrixWorld;
  const normalMat = new THREE.Matrix3().getNormalMatrix(matWorld);
  const hasUv = !!uvAttr;

  const tris = [];
  const count = index ? index.count : posAttr.count;
  const getV = (idx) => {
    const p = new THREE.Vector3().fromBufferAttribute(posAttr, idx).applyMatrix4(matWorld);
    const n = normAttr
      ? new THREE.Vector3().fromBufferAttribute(normAttr, idx).applyMatrix3(normalMat).normalize()
      : new THREE.Vector3(0, 1, 0);
    const uv = hasUv ? new THREE.Vector2().fromBufferAttribute(uvAttr, idx) : null;
    return { p, n, uv };
  };
  for (let i = 0; i < count; i += 3) {
    const i0 = index ? index.getX(i) : i;
    const i1 = index ? index.getX(i + 1) : i + 1;
    const i2 = index ? index.getX(i + 2) : i + 2;
    tris.push([getV(i0), getV(i1), getV(i2)]);
  }
  return { tris, hasUv };
}

/**
 * Chain 3D planar cut segments into clean 2D closed loops and ear-clip triangulate them.
 * Guarantees zero crossing triangles and clean solid cross-section caps.
 */
function buildCleanCapTriangles(segments, planeNormal, outCapPos, outCapNorm) {
  if (segments.length < 3) return;
  const n = planeNormal.clone().normalize();
  const up = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const uAxis = new THREE.Vector3().crossVectors(up, n).normalize();
  const vAxis = new THREE.Vector3().crossVectors(n, uAxis).normalize();
  const origin = segments[0][0].clone();

  const to2D = (p) => {
    const d = p.clone().sub(origin);
    return [d.dot(uAxis), d.dot(vAxis)];
  };
  const to3D = (u, v) => origin.clone()
    .addScaledVector(uAxis, u)
    .addScaledVector(vAxis, v)
    .addScaledVector(n, 0.002); // 2mm inset to prevent z-fighting

  // Chain segments greedily into loops
  const used = new Uint8Array(segments.length);
  const SNAP2 = 0.02 * 0.02;
  const loops = [];

  for (let s = 0; s < segments.length; s++) {
    if (used[s]) continue;
    used[s] = 1;
    const chain = [segments[s][0].clone(), segments[s][1].clone()];
    let extended = true;
    while (extended) {
      extended = false;
      const tail = chain[chain.length - 1];
      let bestIdx = -1, bestDist = SNAP2, flip = false;
      for (let j = 0; j < segments.length; j++) {
        if (used[j]) continue;
        const d0 = tail.distanceToSquared(segments[j][0]);
        const d1 = tail.distanceToSquared(segments[j][1]);
        if (d0 < bestDist) { bestDist = d0; bestIdx = j; flip = false; }
        if (d1 < bestDist) { bestDist = d1; bestIdx = j; flip = true; }
      }
      if (bestIdx >= 0) {
        used[bestIdx] = 1;
        chain.push((flip ? segments[bestIdx][0] : segments[bestIdx][1]).clone());
        extended = true;
      }
    }
    if (chain.length >= 3) {
      if (chain[0].distanceToSquared(chain[chain.length - 1]) < SNAP2) chain.pop();
      // Project to 2D and prune near-collinear / duplicate points
      const pts2 = chain.map(to2D);
      const clean = [];
      for (let i = 0; i < pts2.length; i++) {
        const prev = clean.length ? clean[clean.length - 1] : pts2[pts2.length - 1];
        const curr = pts2[i];
        if (Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 0.006) clean.push(curr);
      }
      if (clean.length >= 3) loops.push(clean);
    }
  }

  for (const loop of loops) {
    // Ensure CCW winding in (u, v)
    let area2 = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    if (Math.abs(area2) < 1e-4) continue;
    if (area2 < 0) loop.reverse();

    // Ear-clipping triangulation
    const idxList = loop.map((_, i) => i);
    const cross2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inTri = (p, a, b, c) => {
      const c1 = cross2(a, b, p), c2 = cross2(b, c, p), c3 = cross2(c, a, p);
      return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
    };

    let guard = idxList.length * 4;
    while (idxList.length > 3 && guard-- > 0) {
      let clipped = false;
      for (let i = 0; i < idxList.length; i++) {
        const i0 = idxList[(i - 1 + idxList.length) % idxList.length];
        const i1 = idxList[i];
        const i2 = idxList[(i + 1) % idxList.length];
        const a = loop[i0], b = loop[i1], c = loop[i2];
        if (cross2(a, b, c) <= 1e-6) continue;
        let hasInside = false;
        for (let j = 0; j < idxList.length; j++) {
          const ij = idxList[j];
          if (ij === i0 || ij === i1 || ij === i2) continue;
          if (inTri(loop[ij], a, b, c)) { hasInside = true; break; }
        }
        if (!hasInside) {
          const p0 = to3D(a[0], a[1]), p1 = to3D(b[0], b[1]), p2 = to3D(c[0], c[1]);
          outCapPos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
          outCapNorm.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
          idxList.splice(i, 1);
          clipped = true;
          break;
        }
      }
      if (!clipped) break;
    }
    if (idxList.length === 3) {
      const a = loop[idxList[0]], b = loop[idxList[1]], c = loop[idxList[2]];
      const p0 = to3D(a[0], a[1]), p1 = to3D(b[0], b[1]), p2 = to3D(c[0], c[1]);
      outCapPos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      outCapNorm.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    }
  }
}

/**
 * Connected-component cleanup on non-indexed triangle arrays.
 * Removes tiny floating slivers and returns their bounding boxes so caller can spawn physics debris!
 */
function pruneTinySlivers(outPos, outNorm, outUv) {
  const triCount = Math.floor(outPos.length / 9);
  if (triCount <= 6) return { debrisBoxes: [] };

  const qKey = (x, y, z) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
  const vertToTris = new Map();
  for (let t = 0; t < triCount; t++) {
    const b = t * 9;
    for (let k = 0; k < 3; k++) {
      const key = qKey(outPos[b + k * 3], outPos[b + k * 3 + 1], outPos[b + k * 3 + 2]);
      let list = vertToTris.get(key);
      if (!list) { list = []; vertToTris.set(key, list); }
      list.push(t);
    }
  }

  const visited = new Uint8Array(triCount);
  const comps = [];
  for (let t = 0; t < triCount; t++) {
    if (visited[t]) continue;
    const queue = [t];
    visited[t] = 1;
    const comp = [];
    const box = new THREE.Box3();
    while (queue.length) {
      const cur = queue.pop();
      comp.push(cur);
      const b = cur * 9;
      for (let k = 0; k < 3; k++) {
        const vx = outPos[b + k * 3], vy = outPos[b + k * 3 + 1], vz = outPos[b + k * 3 + 2];
        box.expandByPoint(new THREE.Vector3(vx, vy, vz));
        const nbrs = vertToTris.get(qKey(vx, vy, vz));
        if (nbrs) {
          for (const nt of nbrs) {
            if (!visited[nt]) { visited[nt] = 1; queue.push(nt); }
          }
        }
      }
    }
    comps.push({ tris: comp, box });
  }

  if (comps.length <= 1) return { debrisBoxes: [] };

  const keep = new Uint8Array(triCount);
  const debrisBoxes = [];
  const size = new THREE.Vector3();
  for (const c of comps) {
    c.box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    const minDim = Math.min(size.x, size.y, size.z);
    const isSliver = maxDim < 0.42 || minDim < 0.06 || c.tris.length < Math.max(4, triCount * 0.03);
    if (isSliver) {
      debrisBoxes.push(c.box);
    } else {
      for (const ti of c.tris) keep[ti] = 1;
    }
  }

  if (debrisBoxes.length === 0) return { debrisBoxes };

  const newPos = [], newNorm = [], newUv = outUv ? [] : null;
  for (let t = 0; t < triCount; t++) {
    if (!keep[t]) continue;
    const b9 = t * 9;
    for (let i = 0; i < 9; i++) {
      newPos.push(outPos[b9 + i]);
      newNorm.push(outNorm[b9 + i]);
    }
    if (newUv) {
      const b6 = t * 6;
      for (let i = 0; i < 6; i++) newUv.push(outUv[b6 + i]);
    }
  }
  outPos.length = 0; outPos.push(...newPos);
  outNorm.length = 0; outNorm.push(...newNorm);
  if (outUv && newUv) { outUv.length = 0; outUv.push(...newUv); }
  return { debrisBoxes };
}

/**
 * Subtract a 6-plane frustum from a cuttable mesh.
 * Returns { cutCount, capPositions, capNormals, debrisBoxes, removedCenter }.
 */
export function subtractFrustumFromMesh(mesh, planes) {
  const { tris, hasUv } = extractWorldTriangles(mesh);
  if (tris.length === 0) return { cutCount: 0, capPositions: [], capNormals: [], debrisBoxes: [] };

  const outPos = [];
  const outNorm = [];
  const outUv = hasUv ? [] : null;
  const planeSegments = planes.map(() => []);
  const cutBox = new THREE.Box3();
  let cutCount = 0;

  for (const tri of tris) {
    let completelyOutside = false;
    for (const pl of planes) {
      if (
        pl.distanceToPoint(tri[0].p) < -EPS &&
        pl.distanceToPoint(tri[1].p) < -EPS &&
        pl.distanceToPoint(tri[2].p) < -EPS
      ) {
        completelyOutside = true;
        break;
      }
    }
    if (completelyOutside) {
      triangulatePoly(tri, outPos, outNorm, outUv);
      continue;
    }

    let remainingInside = tri;
    let wasCut = false;
    for (let pi = 0; pi < planes.length; pi++) {
      const pl = planes[pi];
      if (remainingInside.length < 3) break;
      const { inside, outside, cutSeg } = splitPolygonByPlane(remainingInside, pl);
      if (outside.length >= 3) triangulatePoly(outside, outPos, outNorm, outUv);
      if (cutSeg) {
        wasCut = true;
        planeSegments[pi].push(cutSeg);
        cutBox.expandByPoint(cutSeg[0]);
        cutBox.expandByPoint(cutSeg[1]);
      }
      remainingInside = inside;
    }
    if (remainingInside.length >= 3 || wasCut) {
      cutCount++;
      for (const v of remainingInside) cutBox.expandByPoint(v.p);
    }
  }

  if (cutCount === 0) return { cutCount: 0, capPositions: [], capNormals: [], debrisBoxes: [] };

  const { debrisBoxes } = pruneTinySlivers(outPos, outNorm, outUv);

  const capPositions = [];
  const capNormals = [];
  for (let pi = 0; pi < planes.length; pi++) {
    if (planeSegments[pi].length >= 3) {
      buildCleanCapTriangles(planeSegments[pi], planes[pi].normal, capPositions, capNormals);
    }
  }

  const newGeo = new THREE.BufferGeometry();
  newGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  newGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  if (outUv) newGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  newGeo.computeBoundingBox();
  newGeo.computeBoundingSphere();

  mesh.geometry.dispose();
  mesh.geometry = newGeo;
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  mesh.scale.set(1, 1, 1);
  mesh.updateMatrixWorld(true);

  return {
    cutCount,
    capPositions,
    capNormals,
    debrisBoxes,
    cutCenter: cutBox.isEmpty() ? null : cutBox.getCenter(new THREE.Vector3()),
  };
}

/**
 * Capture ALL triangles from world meshes inside the 6-plane frustum in camera-local space.
 */
export function captureInsideFrustum(meshes, planes, camMatrixWorldInverse) {
  const normalMat = new THREE.Matrix3().getNormalMatrix(camMatrixWorldInverse);
  const frustum = new THREE.Frustum(...planes);
  const worldBox = new THREE.Box3();
  const capturedChunks = [];

  for (const mesh of meshes) {
    if (!mesh.visible || !mesh.geometry) continue;
    let vis = true;
    for (let p = mesh.parent; p; p = p.parent) {
      if (!p.visible) { vis = false; break; }
    }
    if (!vis) continue;

    mesh.updateWorldMatrix(true, false);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) {
      worldBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      if (!frustum.intersectsBox(worldBox)) continue;
    }

    const { tris, hasUv } = extractWorldTriangles(mesh);
    if (tris.length === 0) continue;

    const outPos = [];
    const outNorm = [];
    const outUv = hasUv ? [] : null;

    for (const tri of tris) {
      let poly = tri;
      for (const pl of planes) {
        if (poly.length < 3) break;
        poly = splitPolygonByPlane(poly, pl).inside;
      }
      if (poly.length >= 3) {
        const localPoly = poly.map(v => ({
          p: v.p.clone().applyMatrix4(camMatrixWorldInverse),
          n: v.n.clone().applyMatrix3(normalMat).normalize(),
          uv: v.uv ? v.uv.clone() : null,
        }));
        triangulatePoly(localPoly, outPos, outNorm, outUv);
      }
    }

    if (outPos.length > 0) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      capturedChunks.push({
        positions: new Float32Array(outPos),
        normals: new Float32Array(outNorm),
        uvs: outUv ? new Float32Array(outUv) : null,
        color: mat && mat.color ? mat.color.getHex() : 0xe6e0d4,
        roughness: mat && typeof mat.roughness === 'number' ? mat.roughness : 0.9,
        metalness: mat && typeof mat.metalness === 'number' ? mat.metalness : 0.0,
        emissive: mat && mat.emissive ? mat.emissive.getHex() : 0x000000,
        emissiveIntensity: mat && typeof mat.emissiveIntensity === 'number' ? mat.emissiveIntensity : 0,
        blocking: !!mesh.userData.blocking,
        walkable: !!mesh.userData.walkable,
      });
    }
  }
  return capturedChunks;
}

export function buildStampedGroup(chunks, { ghost = false, ghostColor = 0x6ea6a8 } = {}) {
  const group = new THREE.Group();
  for (const c of chunks) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(c.positions.slice(), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(c.normals.slice(), 3));
    if (c.uvs) geo.setAttribute('uv', new THREE.BufferAttribute(c.uvs.slice(), 2));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const mat = ghost
      ? new THREE.MeshStandardMaterial({
          color: c.color, roughness: 0.85, metalness: 0,
          emissive: new THREE.Color(ghostColor), emissiveIntensity: 0.25,
          transparent: true, opacity: 0.52, depthWrite: false, side: THREE.DoubleSide,
        })
      : new THREE.MeshStandardMaterial({
          color: c.color, roughness: c.roughness, metalness: c.metalness,
          emissive: new THREE.Color(c.emissive || 0x000000), emissiveIntensity: c.emissiveIntensity || 0,
          side: THREE.DoubleSide,
        });

    const m = new THREE.Mesh(geo, mat);
    m.castShadow = !ghost;
    m.receiveShadow = !ghost;
    if (!ghost) {
      m.userData.walkable = c.walkable !== false;
      m.userData.blocking = !!c.blocking;
      m.userData.stamped = true;
      m.userData.capturable = true;
    }
    group.add(m);
  }
  return group;
}

/**
 * Anti-clipping placement check:
 * Computes world-space AABB of candidate stamp (shrunk by 0.14m tolerance for flush docking)
 * and checks intersection volume against existing solid blocking AABBs.
 */
export function checkStampOverlap(chunks, placementMatrix, solidBoxes, playerPos) {
  if (!chunks || chunks.length === 0) return { ok: true, overlapRatio: 0 };
  const stampBox = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const c of chunks) {
    for (let i = 0; i < c.positions.length; i += 3) {
      v.set(c.positions[i], c.positions[i + 1], c.positions[i + 2]).applyMatrix4(placementMatrix);
      stampBox.expandByPoint(v);
    }
  }
  if (stampBox.isEmpty()) return { ok: true, overlapRatio: 0 };

  // Never stamp directly inside the player's body
  if (playerPos) {
    const pBox = new THREE.Box3(
      new THREE.Vector3(playerPos.x - 0.32, playerPos.y - 1.5, playerPos.z - 0.32),
      new THREE.Vector3(playerPos.x + 0.32, playerPos.y + 0.2, playerPos.z + 0.32)
    );
    if (stampBox.intersectsBox(pBox)) {
      const inter = stampBox.clone().intersect(pBox);
      const sz = inter.getSize(new THREE.Vector3());
      if (sz.x * sz.y * sz.z > 0.08) return { ok: false, reason: 'player', overlapRatio: 1 };
    }
  }

  const shrunk = stampBox.clone().expandByScalar(-0.18);
  if (shrunk.isEmpty()) return { ok: true, overlapRatio: 0 };

  const stampSize = stampBox.getSize(new THREE.Vector3());
  const stampVol = Math.max(0.1, stampSize.x * stampSize.y * stampSize.z);
  let maxRatio = 0;

  for (const sb of solidBoxes) {
    if (!shrunk.intersectsBox(sb)) continue;
    const inter = shrunk.clone().intersect(sb);
    const isz = inter.getSize(new THREE.Vector3());
    const vol = isz.x * isz.y * isz.z;
    // Allow minor edge abutment (e.g. bridge resting on lip of an island), reject deep interpenetration
    const ratio = vol / stampVol;
    if (ratio > maxRatio) maxRatio = ratio;
    if (ratio > 0.14 && isz.y > 0.45 && Math.min(isz.x, isz.z) > 0.45) {
      return { ok: false, reason: 'solid', overlapRatio: ratio };
    }
  }
  return { ok: true, overlapRatio: maxRatio };
}
