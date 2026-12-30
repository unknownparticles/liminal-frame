/**
 * Centralized Color Palette for LIMINAL FRAME v4 (Human: Fall Flat Matte Clay).
 * Warm off-white/cream stone, low-saturation warm-grey & sand architecture,
 * hazy light-blue sky, soft warm low-angle sunlight, low-saturation accents ONLY on interactables.
 */
export const PALETTE = {
  name: 'Human: Fall Flat Matte Clay',
  skyTop: 0x78a8cc,
  skyHorizon: [0.80, 0.87, 0.91],
  skyBottom: [0.76, 0.83, 0.89],
  fog: 0xb9ced9,
  fogNear: 65,
  fogFar: 210,

  hemiSky: 0xe8f0f7,
  hemiGround: 0x8f8578,
  hemiIntensity: 0.83,
  sunColor: 0xfff1dc,
  sunIntensity: 2.15,
  sunPos: [-26, 22, 18],
  fillColor: 0xc4d6e6,
  fillIntensity: 0.23,
  exposure: 0.96,

  // Matte clay & stone architecture (high roughness 0.85-0.98, metalness 0)
  cream: 0xe6e0d4,
  creamLight: 0xeee9df,
  creamDark: 0xcac2b4,
  plinth: 0xb4aba0,
  coping: 0xede8de,
  tileA: 0xddd6c9,
  tileB: 0xd1c9ba,
  grout: 0xa9a093,
  curb: 0xc9c1b3,
  rockA: 0xa89f92,
  rockB: 0x91887b,
  rockC: 0x7c7469,

  // Cuttable vs Uncuttable (clear visual affordance)
  cuttableWall: 0xe3dcd0,
  cuttablePlinth: 0xbfb6a8,
  cuttableTrim: 0xd4cab9,
  cutCap: 0xd6cebf,
  uncuttable: 0x454952,
  uncuttableTrim: 0x9e5948,

  // Wood, roofs, windows, foliage
  wood: 0x9e7d5d,
  woodDark: 0x7c5f44,
  roofRed: 0xb66858,
  roofRedDark: 0x965143,
  windowRecess: 0x5c6670,
  windowFrame: 0xded8cc,
  ironDark: 0x4d5157,
  trunk: 0x806a56,
  leafDark: 0x5f734e,
  leafMid: 0x758a60,
  leafLight: 0x8da176,
  cloud: 0xf5f7f9,

  // Low-saturation accents ONLY on interactables & goal
  accentCoral: 0xc66b58,
  accentTeal: 0x5e8d91,
  accentMustard: 0xd4ad5a,
  accentGold: 0xddb65b,
  lampGlow: 0xffe4a8,
  ribbonGold: 0xe3bf68,
  ghostOk: 0x6ea6a8,
  ghostBad: 0xc95d4f,
};
