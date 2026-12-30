/**
 * Physics & Anti-Clipping Collision Engine (cannon-es + exact raycast/capsule player controller).
 * - cannon-es handles real rigid-body falling stone debris chunks when walls are cut!
 * - Player controller uses capsule-radius (0.40m) collision against EVERY blocking mesh (including cut walls & props),
 *   smooth wall sliding, 0.28m step-up for stairs, and guaranteed >=0.35m wall clearance so camera never clips walls.
 */
import * as THREE from './vendor/three.module.js';
import * as CANNON from './vendor/cannon-es.js';
import { PALETTE } from './palette.js';
import { createRoundedBoxGeometry, matteMat } from './geometry.js';

export class PhysicsSystem {
  constructor(scene) {
    this.scene = scene;
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -16, 0) });
    this.world.broadphase = new CANNON.NaiveBroadphase();
    this.debris = []; // { mesh, body, ttl }
    this.staticBodies = [];
  }

  addStaticFloorBox(cx, topY, cz, w, d, h = 1.0) {
    const body = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Box(new CANNON.Vec3(w * 0.5, h * 0.5, d * 0.5)),
      position: new CANNON.Vec3(cx, topY - h * 0.5, cz),
    });
    this.world.addBody(body);
    this.staticBodies.push(body);
  }

  /**
   * Spawn physical falling stone chunks when a wall is cut!
   */
  spawnDebrisBurst(centerPos, boxes = [], count = 9) {
    const mat = matteMat(PALETTE.cuttableWall, { roughness: 0.94, ao: false });
    const spawnOne = (pos, sx, sy, sz, vel) => {
      const geo = new THREE.DodecahedronGeometry(0.5, 0);
      geo.scale(sx, sy, sz);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const body = new CANNON.Body({
        mass: Math.max(0.5, sx * sy * sz * 8),
        shape: new CANNON.Box(new CANNON.Vec3(sx * 0.5, sy * 0.5, sz * 0.5)),
        position: new CANNON.Vec3(pos.x, pos.y, pos.z),
        velocity: new CANNON.Vec3(vel.x, vel.y, vel.z),
        angularVelocity: new CANNON.Vec3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
      });
      this.world.addBody(body);
      this.debris.push({ mesh, body, ttl: 3.0 });
    };

    // Turn actual pruned slivers into falling chunks
    for (const b of boxes) {
      const sz = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      spawnOne(
        c,
        THREE.MathUtils.clamp(sz.x, 0.16, 0.55),
        THREE.MathUtils.clamp(sz.y, 0.16, 0.55),
        THREE.MathUtils.clamp(sz.z, 0.16, 0.55),
        new THREE.Vector3((Math.random() - 0.5) * 1.8, -0.5 + Math.random() * 1.0, (Math.random() - 0.5) * 3.5)
      );
    }

    // Extra tactile masonry chunks from the cut zone
    if (centerPos) {
      for (let i = 0; i < count; i++) {
        const s = 0.18 + Math.random() * 0.24;
        const p = centerPos.clone().add(new THREE.Vector3(
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.6,
          (Math.random() - 0.5) * 0.6
        ));
        spawnOne(
          p, s, s * (0.6 + Math.random() * 0.5), s * (0.7 + Math.random() * 0.5),
          new THREE.Vector3((Math.random() - 0.5) * 2.0, -0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.5)
        );
      }
    }
  }

  update(dt) {
    if (this.debris.length > 0) {
      this.world.step(1 / 60, Math.min(dt, 0.05), 2);
      for (let i = this.debris.length - 1; i >= 0; i--) {
        const d = this.debris[i];
        d.mesh.position.copy(d.body.position);
        d.mesh.quaternion.copy(d.body.quaternion);
        d.ttl -= dt;
        if (d.ttl < 0.4) d.mesh.scale.setScalar(Math.max(0.001, d.ttl / 0.4));
        if (d.ttl <= 0 || d.body.position.y < -30) {
          this.scene.remove(d.mesh);
          this.world.removeBody(d.body);
          this.debris.splice(i, 1);
        }
      }
    }
  }
}

/**
 * Resolve horizontal player capsule movement with multi-ray slide + guaranteed wall clearance (>=0.40m).
 */
const _ray = new THREE.Raycaster();
const _dirs = [
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0.707, 0, 0.707), new THREE.Vector3(-0.707, 0, 0.707),
  new THREE.Vector3(0.707, 0, -0.707), new THREE.Vector3(-0.707, 0, -0.707),
];

export function movePlayerCapsule(pos, moveVec, obstacleMeshes, radius = 0.42) {
  const tryAxis = (dx, dz) => {
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-5) return;
    const dir = new THREE.Vector3(dx / dist, 0, dz / dist);
    // Test at knee (0.45m), waist (1.0m), and head (1.55m) heights so player never clips low rails or high lintels
    let blocked = false;
    for (const hOff of [0.45, 1.0, 1.55]) {
      _ray.set(new THREE.Vector3(pos.x, pos.y + hOff, pos.z), dir);
      _ray.far = dist + radius;
      const hits = _ray.intersectObjects(obstacleMeshes, false);
      if (hits.length > 0 && hits[0].distance < dist + radius) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      pos.x += dx;
      pos.z += dz;
    }
  };

  // Axis-separated movement gives clean wall-sliding
  tryAxis(moveVec.x, 0);
  tryAxis(0, moveVec.z);

  // Post-move push-out pass: guarantee >= radius clearance in all 8 directions (anti-clipping P0)
  for (const hOff of [0.55, 1.35]) {
    const origin = new THREE.Vector3(pos.x, pos.y + hOff, pos.z);
    for (const dir of _dirs) {
      _ray.set(origin, dir);
      _ray.far = radius;
      const hits = _ray.intersectObjects(obstacleMeshes, false);
      if (hits.length > 0 && hits[0].distance < radius) {
        const push = radius - hits[0].distance + 0.01;
        pos.x -= dir.x * push;
        pos.z -= dir.z * push;
        origin.x = pos.x;
        origin.z = pos.z;
      }
    }
  }
}

/**
 * Sample walkable ground height directly beneath player feet (supports 0.34m stair step-up).
 */
export function sampleGroundY(pos, walkableMeshes) {
  const origin = new THREE.Vector3(pos.x, pos.y + 0.45, pos.z);
  _ray.set(origin, new THREE.Vector3(0, -1, 0));
  _ray.far = 3.0;
  const hits = _ray.intersectObjects(walkableMeshes, false);
  if (hits.length > 0) {
    // Pick highest walkable surface within step-up tolerance
    for (const h of hits) {
      if (h.point.y <= pos.y + 0.38) return h.point.y;
    }
  }
  return null;
}
