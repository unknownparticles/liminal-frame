import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Materials } from './materials';

const roundGeometry = new THREE.SphereGeometry(1, 20, 14);

function oval(material: THREE.Material, x: number, y: number, z: number, width: number, height: number, depth: number) {
  const mesh = new THREE.Mesh(roundGeometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  return mesh;
}

function roundedProfile(points: [number, number][], depth: number) {
  const curve = new THREE.SplineCurve(points.map(([radius, height]) => new THREE.Vector2(radius, height)));
  const rings = curve.getPoints(24);
  for (const point of rings) point.x = Math.max(0, point.x);
  return new THREE.LatheGeometry(rings, 20).scale(1, 1, depth);
}

function softLimb(
  material: THREE.Material,
  profile: [number, number][],
  joint: number,
  depth: number,
) {
  const geometry = roundedProfile(profile, depth);
  const positions = geometry.getAttribute('position');
  const indices = new Uint16Array(positions.count * 4);
  const weights = new Float32Array(positions.count * 4);
  for (let i = 0; i < positions.count; i++) {
    const blend = 1 - THREE.MathUtils.smoothstep(positions.getY(i) - joint, -0.13, 0.13);
    indices[i * 4 + 1] = 1;
    weights[i * 4] = 1 - blend;
    weights[i * 4 + 1] = blend;
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));

  const upper = new THREE.Bone();
  const hinge = new THREE.Bone();
  hinge.position.y = joint;
  upper.add(hinge);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(upper);
  mesh.bind(new THREE.Skeleton([upper, hinge]));
  // The bind pose bounds do not include the maximum arm reach.
  mesh.frustumCulled = false;

  const pivot = new THREE.Group();
  pivot.add(mesh);
  return { pivot, hinge };
}

export function createCharacter(root: THREE.Group, materials: Materials) {
  const uniform = new THREE.MeshStandardMaterial({ color: 0xe2d8b9, roughness: 0.87 });
  const trouser = new THREE.MeshStandardMaterial({ color: 0xb8b49a, roughness: 0.93 });
  const strapMaterial = new THREE.MeshStandardMaterial({ color: 0x765039, roughness: 0.91 });
  const bagMaterial = new THREE.MeshStandardMaterial({ color: 0xa67944, roughness: 0.89 });
  const shoeMaterial = new THREE.MeshStandardMaterial({ color: 0x454b42, roughness: 0.91 });

  const body = new THREE.Group();
  body.position.y = 0.82;
  body.add(new THREE.Mesh(
    roundedProfile([
      [0, -0.14], [0.15, -0.13], [0.224, -0.073], [0.269, 0.046],
      [0.287, 0.2], [0.263, 0.37], [0.219, 0.48], [0.117, 0.553],
      [0.101, 0.60], [0, 0.625],
    ], 0.79),
    uniform,
  ));

  const head = new THREE.Group();
  head.position.y = 0.58;
  head.add(oval(materials.skin, 0, 0.154, 0.006, 0.226, 0.244, 0.211));
  for (const side of [-1, 1]) {
    head.add(oval(materials.trouser, side * 0.062, 0.182, 0.205, 0.010, 0.014, 0.009));
  }
  body.add(head);

  // The crossbody strap and canvas pouch identify the photographer from behind.
  const strapPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.19, 0.054, -0.153),
    new THREE.Vector3(-0.073, 0.196, -0.222),
    new THREE.Vector3(0.026, 0.334, -0.21),
    new THREE.Vector3(0.132, 0.47, -0.146),
    new THREE.Vector3(0.153, 0.504, 0),
    new THREE.Vector3(0.136, 0.462, 0.15),
    new THREE.Vector3(0.031, 0.321, 0.22),
    new THREE.Vector3(-0.073, 0.174, 0.226),
    new THREE.Vector3(-0.195, 0.02, 0.15),
    new THREE.Vector3(-0.262, -0.021, 0.018),
    new THREE.Vector3(-0.248, -0.013, -0.109),
  ]);
  body.add(new THREE.Mesh(new THREE.TubeGeometry(strapPath, 24, 0.019, 6), strapMaterial));

  const pouch = new THREE.Group();
  pouch.position.set(-0.178, -0.006, -0.175);
  pouch.rotation.set(-0.09, 0.38, -0.13);
  const pouchBody = new THREE.Mesh(new RoundedBoxGeometry(0.205, 0.196, 0.10, 2, 0.035), bagMaterial);
  const flap = new THREE.Mesh(new RoundedBoxGeometry(0.196, 0.083, 0.027, 2, 0.012), strapMaterial);
  flap.position.set(0, 0.037, -0.058);
  const snap = oval(materials.brass, 0, 0.027, -0.073, 0.013, 0.013, 0.007);
  pouch.add(pouchBody, flap, snap);
  body.add(pouch);

  const makeArm = (side: number) => {
    const arm = softLimb(uniform, [
      [0, -0.544], [0.065, -0.524], [0.086, -0.475],
      [0.093, -0.332], [0.102, -0.177], [0.109, -0.053],
      [0.081, 0.024], [0, 0.044],
    ], -0.275, 0.91);
    arm.pivot.position.set(side * 0.216, 0.392, 0);
    arm.hinge.add(oval(materials.skin, 0, -0.288, 0.014, 0.079, 0.098, 0.077));
    body.add(arm.pivot);
    return arm;
  };

  const makeLeg = (side: number) => {
    const leg = softLimb(trouser, [
      [0, -0.633], [0.083, -0.612], [0.096, -0.552],
      [0.109, -0.392], [0.116, -0.214], [0.124, -0.057],
      [0.111, 0.039], [0, 0.068],
    ], -0.321, 0.92);
    leg.pivot.position.set(side * 0.124, 0.719, 0);
    leg.hinge.add(oval(shoeMaterial, 0, -0.321, 0.054, 0.107, 0.072, 0.165));
    root.add(leg.pivot);
    return leg;
  };

  root.add(body);
  const arms = [makeArm(-1), makeArm(1)];
  const legs = [makeLeg(-1), makeLeg(1)];
  let gait = 0;
  let stride = 0;
  let reach = 0;

  const pose = (dt: number, speed: number, grounded: boolean, squash: number, carrying: boolean, lookPitch: number, turning: number) => {
    stride = THREE.MathUtils.damp(stride, Math.min(1, speed / 3.55), 9, dt);
    reach = THREE.MathUtils.damp(reach, carrying ? 1 : 0, 9, dt);
    gait += dt * (5 + stride * 5);
    const swing = Math.sin(gait);
    const weight = Math.sin(gait - 0.45) * stride;
    const lift = (1 - Math.cos(gait * 2)) * stride;
    body.position.y = 0.82 + lift * 0.012 - squash * 0.031 + Math.sin(gait * 0.22) * 0.004;
    body.rotation.set(stride * 0.078 + squash * 0.10, -weight * 0.09, weight * 0.07 - turning * 0.10);
    head.rotation.set(-0.03 + lookPitch * 0.38 - stride * 0.05, turning * 0.2, -weight * 0.10);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const step = swing * side;
      const legLean = grounded ? step * stride * 0.44 : -0.26 + side * 0.18;
      const knee = grounded ? Math.max(0, -step) * stride * 0.58 + 0.03 : 0.38;
      const leg = legs[i];
      leg.pivot.rotation.x = THREE.MathUtils.damp(leg.pivot.rotation.x, legLean, 14, dt);
      leg.pivot.rotation.z = side * (0.036 + stride * 0.018);
      leg.hinge.rotation.x = THREE.MathUtils.damp(leg.hinge.rotation.x, knee, 14, dt);
      const arm = arms[i];
      const armSwing = grounded ? -step * stride * 0.49 : -0.42;
      arm.pivot.rotation.x = THREE.MathUtils.damp(arm.pivot.rotation.x, THREE.MathUtils.lerp(armSwing, -1.14, reach), 9, dt);
      arm.pivot.rotation.z = side * (0.13 + stride * 0.08 + (grounded ? 0 : 0.19));
      arm.hinge.rotation.x = -0.11 - Math.max(0, step) * stride * 0.26 + reach * 0.06;
    }
  };
  return { pose };
}
