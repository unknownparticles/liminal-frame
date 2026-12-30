/**
 * Time Rewind System (v6 — with Temporal Film Photo Preservation).
 * - Tap R = step back 1 action/snapshot.
 * - Hold R = continuously scrub backward with film-grain + reversed shutter audio.
 * - Rewind NEVER consumes paper (it restores the snapshot's exact paper & temporalPaper counts).
 * - TEMPORAL FILM RULE: If you hold a Gold Temporal Photo (heldPhoto.temporal === true) and rewind
 *   back to a snapshot before you shot it (snap.heldPhoto === null), the world rewinds (un-cutting
 *   walls, restoring walkways!) WHILE YOUR TEMPORAL PHOTO STAYS IN YOUR HAND!
 *   Rewinding all the way to snapshot 0 (or pressing X to discard) clears it cleanly so you can never soft-lock.
 */
import * as THREE from './vendor/three.module.js';

function cloneGeoData(geo) {
  const pos = geo.attributes.position ? new Float32Array(geo.attributes.position.array) : null;
  const norm = geo.attributes.normal ? new Float32Array(geo.attributes.normal.array) : null;
  const uv = geo.attributes.uv ? new Float32Array(geo.attributes.uv.array) : null;
  const idx = geo.index ? new Uint32Array(geo.index.array) : null;
  return { pos, norm, uv, idx };
}

function applyGeoData(mesh, data) {
  const g = new THREE.BufferGeometry();
  if (data.pos) g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.pos), 3));
  if (data.norm) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(data.norm), 3));
  if (data.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(data.uv), 2));
  if (data.idx) g.setIndex(new THREE.BufferAttribute(new Uint32Array(data.idx), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  mesh.geometry.dispose();
  mesh.geometry = g;
}

export class RewindSystem {
  constructor(maxSnapshots = 90) {
    this.maxSnapshots = maxSnapshots;
    this.stack = [];
    this._accum = 0;
  }

  clear() {
    this.stack.length = 0;
    this._accum = 0;
  }

  capture(state, isActionBoundary = false) {
    const cutGeos = new Map();
    for (const m of state.cuttableMeshes) {
      cutGeos.set(m.uuid, {
        geo: cloneGeoData(m.geometry),
        pos: m.position.clone(),
        rot: m.rotation.clone(),
        scl: m.scale.clone(),
        visible: m.visible,
      });
    }

    const snap = {
      isActionBoundary,
      playerPos: state.playerPos.clone(),
      yaw: state.yaw,
      pitch: state.pitch,
      hasCamera: state.hasCamera,
      paper: state.paper,
      temporalPaper: state.temporalPaper || 0,
      paperUsed: state.paperUsed,
      heldPhoto: state.heldPhoto ? { ...state.heldPhoto } : null,
      pickupsTaken: state.pickups.map(p => !!p.taken),
      collectibleTaken: !!state.collectibleTaken,
      flags: { ...(state.flags || {}) },
      crankStates: (state.cranks || []).map(c => ({ targetRotY: c.targetRotY, turns: c.turns })),
      placedCount: state.placedGroups.length,
      capCount: state.capMeshes.length,
      portalCount: (state.activePortals || []).length,
      cutGeos,
    };

    this.stack.push(snap);
    if (this.stack.length > this.maxSnapshots) {
      const dropIdx = this.stack.findIndex((s, i) => i > 0 && !s.isActionBoundary);
      this.stack.splice(dropIdx >= 0 ? dropIdx : 1, 1);
    }
  }

  tickAutoRecord(dt, state) {
    this._accum += dt;
    if (this._accum >= 0.35) {
      this._accum = 0;
      const top = this.stack[this.stack.length - 1];
      if (!top || top.playerPos.distanceToSquared(state.playerPos) > 0.25) {
        this.capture(state, false);
      }
    }
  }

  restoreOne(state, jumpToBoundary = false, forceClearTemporal = false) {
    if (this.stack.length <= 1) return false;
    let snap = this.stack.pop();
    if (jumpToBoundary) {
      while (this.stack.length > 1 && !snap.isActionBoundary) {
        snap = this.stack.pop();
      }
    }
    this._apply(state, snap, forceClearTemporal);
    return true;
  }

  _apply(state, snap, clearTemporal = false) {
    const keepTemporalPhoto = !clearTemporal && state.heldPhoto?.temporal
      ? { ...state.heldPhoto }
      : null;

    state.playerPos.copy(snap.playerPos);
    state.playerVel.set(0, 0, 0);
    state.yaw = snap.yaw;
    state.pitch = snap.pitch;
    state.hasCamera = snap.hasCamera;
    state.paper = snap.paper;
    state.temporalPaper = keepTemporalPhoto ? Math.max(0, (snap.temporalPaper || 0) - 1) : (snap.temporalPaper || 0);
    state.paperUsed = snap.paperUsed;
    state.heldPhoto = keepTemporalPhoto || (snap.heldPhoto ? { ...snap.heldPhoto } : null);
    state.collectibleTaken = snap.collectibleTaken;
    state.flags = { ...(snap.flags || {}) };
    if (keepTemporalPhoto) state.flags.temporalKept = true;

    // Restore pickup visibility
    for (let i = 0; i < state.pickups.length; i++) {
      const taken = !!snap.pickupsTaken[i];
      state.pickups[i].taken = taken;
      if (state.pickups[i].visual) state.pickups[i].visual.visible = !taken;
    }

    // Restore collectible visibility
    if (state.collectibleObj?.visual) {
      state.collectibleObj.visual.visible = !state.collectibleTaken;
    }

    // Restore Monument Valley crank states
    if (snap.crankStates && state.cranks) {
      for (let i = 0; i < state.cranks.length; i++) {
        const cs = snap.crankStates[i];
        if (!cs) continue;
        state.cranks[i].targetRotY = cs.targetRotY;
        state.cranks[i].currentRotY = cs.targetRotY;
        state.cranks[i].turns = cs.turns;
        if (state.cranks[i].targetGroup) {
          state.cranks[i].targetGroup.rotation.y = cs.targetRotY;
          state.cranks[i].targetGroup.updateMatrixWorld(true);
        }
        if (state.cranks[i].extraTargets) {
          for (const et of state.cranks[i].extraTargets) {
            et.group.rotation.y = cs.targetRotY * (et.mult ?? 1) + (et.offset ?? 0);
            et.group.updateMatrixWorld(true);
          }
        }
      }
    }

    // Remove placed stamps added after snapshot
    while (state.placedGroups.length > snap.placedCount) {
      const grp = state.placedGroups.pop();
      state.scene.remove(grp);
    }

    // Remove cut cap meshes added after snapshot
    while (state.capMeshes.length > snap.capCount) {
      const m = state.capMeshes.pop();
      state.scene.remove(m);
      if (m.geometry) m.geometry.dispose();
    }

    // Remove active portals added after snapshot
    if (state.activePortals) {
      while (state.activePortals.length > (snap.portalCount || 0)) {
        state.activePortals.pop();
      }
    }

    // Restore cuttable mesh geometries
    for (const m of state.cuttableMeshes) {
      const saved = snap.cutGeos.get(m.uuid);
      if (saved) {
        applyGeoData(m, saved.geo);
        m.position.copy(saved.pos);
        m.rotation.copy(saved.rot);
        m.scale.copy(saved.scl);
        m.visible = saved.visible;
        m.updateMatrixWorld(true);
      }
    }
  }
}
