import * as THREE from 'three';
import {
  carpetTexture,
  ceilingTexture,
  concreteTexture,
  fabricTexture,
  paintingTexture,
  plasterTexture,
  tileTexture,
  wallpaperTexture,
  woodTexture,
} from './textures';

export interface Materials {
  wall: THREE.MeshStandardMaterial;
  wallCool: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  carpet: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  fabric: THREE.MeshStandardMaterial;
  tile: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  lampWarm: THREE.MeshBasicMaterial;
  lampCool: THREE.MeshBasicMaterial;
  lampRed: THREE.MeshBasicMaterial;
  redPaint: THREE.MeshStandardMaterial;
  greenPaint: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  coat: THREE.MeshStandardMaterial;
  trouser: THREE.MeshStandardMaterial;
  shoe: THREE.MeshStandardMaterial;
  paintings: THREE.MeshStandardMaterial[];
  brick: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
}

function mat(
  opts: THREE.MeshStandardMaterialParameters,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(opts);
}

export function createMaterials(): Materials {
  const wall = mat({
    map: wallpaperTexture(),
    color: 0xf0e6d2,
    roughness: 0.93,
    metalness: 0.0,
  });
  const wallCool = mat({
    map: wallpaperTexture(),
    color: 0xaebbb8,
    roughness: 0.94,
    metalness: 0.0,
  });
  const plaster = mat({
    map: plasterTexture(),
    color: 0xd9d1c2,
    roughness: 0.95,
  });
  const ceiling = mat({
    map: ceilingTexture(),
    color: 0xd8d2c4,
    roughness: 0.96,
  });
  const carpet = mat({
    map: carpetTexture(),
    color: 0xbfb9a5,
    roughness: 1,
  });
  const concrete = mat({
    map: concreteTexture(),
    color: 0xb9b6aa,
    roughness: 0.94,
  });
  const wood = mat({
    map: woodTexture(),
    color: 0xc4a888,
    roughness: 0.55,
    metalness: 0.04,
  });
  const woodDark = mat({
    map: woodTexture(),
    color: 0x8a6a4d,
    roughness: 0.62,
    metalness: 0.03,
  });
  const fabric = mat({
    map: fabricTexture(),
    color: 0xb6ad9a,
    roughness: 1,
  });
  const tile = mat({
    map: tileTexture(),
    color: 0xd7d8cc,
    roughness: 0.5,
    metalness: 0.06,
  });
  const brass = new THREE.MeshStandardMaterial({
    color: 0xb9935c,
    metalness: 0.92,
    roughness: 0.28,
    envMapIntensity: 1.2,
  });
  const iron = new THREE.MeshStandardMaterial({
    color: 0x3a3a37,
    metalness: 0.72,
    roughness: 0.45,
  });
  const black = new THREE.MeshStandardMaterial({
    color: 0x161513,
    roughness: 0.55,
    metalness: 0.2,
  });
  const paper = new THREE.MeshStandardMaterial({
    color: 0xe7decc,
    roughness: 0.94,
    metalness: 0,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xbfd1cf,
    metalness: 0.0,
    roughness: 0.06,
    transmission: 0.4,
    transparent: true,
    opacity: 0.22,
    envMapIntensity: 0.8,
    side: THREE.DoubleSide,
  });
  const lampWarm = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xffd8a4).multiplyScalar(2.4),
    toneMapped: false,
  });
  const lampCool = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xcfeeff).multiplyScalar(2.1),
    toneMapped: false,
  });
  const lampRed = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0xff2a12).multiplyScalar(2.2),
    toneMapped: false,
  });
  const redPaint = mat({ color: 0x8e3b2c, roughness: 0.72 });
  const greenPaint = mat({ color: 0x596a5a, roughness: 0.8 });
  const cream = mat({ color: 0xd6cbb6, roughness: 0.9 });
  const skin = mat({ color: 0xc9b49c, roughness: 0.82 });
  const coat = mat({ color: 0xcfc7b6, roughness: 0.9 });
  const trouser = mat({ color: 0x34322d, roughness: 0.92 });
  const shoe = mat({ color: 0x22201c, roughness: 0.7 });
  const paintings = (['landscape', 'portrait', 'shape'] as const).map(
    (k) =>
      new THREE.MeshStandardMaterial({
        map: paintingTexture(k),
        roughness: 0.86,
      }),
  );
  const brick = mat({ color: 0x6d5e4d, roughness: 0.98 });
  const water = new THREE.MeshPhysicalMaterial({
    color: 0x5b7d7c,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.9,
  });

  return {
    wall,
    wallCool,
    plaster,
    ceiling,
    carpet,
    concrete,
    wood,
    woodDark,
    fabric,
    tile,
    brass,
    iron,
    black,
    paper,
    glass,
    lampWarm,
    lampCool,
    lampRed,
    redPaint,
    greenPaint,
    cream,
    skin,
    coat,
    trouser,
    shoe,
    paintings,
    brick,
    water,
  };
}

/** Scale BoxGeometry UVs so procedural textures tile at a consistent world scale. */
export function scaleBoxUV(geo: THREE.BoxGeometry, w: number, h: number, d: number, tile = 1) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const scales = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * scales[f][0]) / tile, (uv.getY(idx) * scales[f][1]) / tile);
    }
  }
  uv.needsUpdate = true;
}

export function scalePlaneUV(geo: THREE.PlaneGeometry, w: number, h: number, tile = 1) {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
  }
  uv.needsUpdate = true;
}

export function boxGeo(w: number, h: number, d: number, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  scaleBoxUV(g, w, h, d, tile);
  return g;
}

export function planeGeo(w: number, h: number, tile = 1) {
  const g = new THREE.PlaneGeometry(w, h);
  scalePlaneUV(g, w, h, tile);
  return g;
}

export function setShadow(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
}
