import * as THREE from 'three';

/* ------------------------------------------------------------------
   Procedural texture library. Everything in the game is generated at
   runtime — no external assets, no licence headaches.
   ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number, seed: number) {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = smooth(xf);
  const v = smooth(yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += valueNoise(x * freq, y * freq, seed + i * 13.7) * amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return v;
}

function canvas(size: number) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function finish(c: HTMLCanvasElement, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function rgb(r: number, g: number, b: number, a = 1) {
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

const cache = new Map<string, THREE.Texture>();

function cached(key: string, make: () => THREE.Texture) {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = make();
  cache.set(key, t);
  return t;
}

/* ------------------------------ walls ------------------------------ */

export function wallpaperTexture() {
  return cached('wallpaper', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    const rng = mulberry32(91);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = fbm(x / 34, y / 34, 3, 4);
        const fine = hash2(x, y, 17);
        const stripe = Math.sin((x / size) * Math.PI * 2 * 16) * 0.5 + 0.5;
        const stripeMask = Math.pow(stripe, 7) * 0.5;
        const damp = Math.pow(Math.max(0, fbm(x / 160, y / 90, 31, 3) - 0.42), 1.6) * 3.4;
        let r = 214 - n * 26 - fine * 7 + stripeMask * -8 - damp * 22;
        let g = 205 - n * 27 - fine * 7 + stripeMask * -7 - damp * 26;
        let b = 186 - n * 24 - fine * 6 + stripeMask * -5 - damp * 24;
        // faint damask dots
        const dx = (x % 128) / 128 - 0.5;
        const dy = (y % 128) / 128 - 0.5;
        const dot = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 7.5);
        r -= dot * 6;
        g -= dot * 5;
        b -= dot * 3;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // grime at the bottom edge of the tile
    const grime = ctx.createLinearGradient(0, size * 0.86, 0, size);
    grime.addColorStop(0, 'rgba(70,60,45,0)');
    grime.addColorStop(1, 'rgba(70,60,45,0.22)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(${100 + rng() * 40},${90 + rng() * 40},${70 + rng() * 30},${rng() * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(rng() * size, rng() * size, 4 + rng() * 40, 3 + rng() * 24, rng() * 6, 0, 7);
      ctx.fill();
    }
    return finish(c);
  });
}

export function plasterTexture() {
  return cached('plaster', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = fbm(x / 26, y / 26, 7, 5);
        const fine = hash2(x, y, 5);
        const v = 206 + n * 26 - fine * 10;
        d[i] = v + 5;
        d[i + 1] = v + 1;
        d[i + 2] = v - 8;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finish(c);
  });
}

export function ceilingTexture() {
  return cached('ceiling', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    ctx.fillStyle = '#c9c2b2';
    ctx.fillRect(0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = fbm(x / 40, y / 40, 21, 3);
        const v = n * 16;
        d[i] -= v;
        d[i + 1] -= v;
        d[i + 2] -= v * 0.9;
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.strokeStyle = 'rgba(110,102,88,0.18)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (i * size) / 2);
      ctx.lineTo(size, (i * size) / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((i * size) / 2, 0);
      ctx.lineTo((i * size) / 2, size);
      ctx.stroke();
    }
    return finish(c);
  });
}

export function carpetTexture() {
  return cached('carpet', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    ctx.fillStyle = '#5b5c4f';
    ctx.fillRect(0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    const rng = mulberry32(44);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = fbm(x / 7, y / 7, 12, 3);
        const speck = rng();
        const v = (n - 0.5) * 22 + (speck - 0.5) * 26;
        d[i] += v + 4;
        d[i + 1] += v + 2;
        d[i + 2] += v - 3;
      }
    }
    ctx.putImageData(img, 0, 0);
    // faded antique pattern
    ctx.save();
    ctx.strokeStyle = 'rgba(196,178,140,0.16)';
    ctx.lineWidth = 3;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const cx = gx * 128 + 64;
        const cy = gy * 128 + 64;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const r = k % 2 === 0 ? 40 : 17;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, 7);
        ctx.stroke();
      }
    }
    ctx.restore();
    return finish(c);
  });
}

export function woodTexture() {
  return cached('wood', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const warp = fbm(x / 200, y / 22, 9, 3) * 10;
        const grain = Math.sin((y + warp) * 0.32 + fbm(x / 30, y / 90, 4, 2) * 6);
        const n = fbm(x / 8, y / 8, 3, 3);
        const v = 0.5 + grain * 0.2 + (n - 0.5) * 0.25;
        d[i] = 68 + v * 48;
        d[i + 1] = 49 + v * 34;
        d[i + 2] = 34 + v * 20;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const sheen = ctx.createLinearGradient(0, 0, size, 0);
    sheen.addColorStop(0, 'rgba(255,235,200,0.04)');
    sheen.addColorStop(0.5, 'rgba(255,235,200,0.11)');
    sheen.addColorStop(1, 'rgba(255,235,200,0.02)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);
    return finish(c);
  });
}

export function concreteTexture() {
  return cached('concrete', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = fbm(x / 55, y / 55, 33, 5);
        const fine = hash2(x, y, 3);
        const stain = Math.pow(fbm(x / 130, y / 130, 5, 3), 3) * 28;
        const v = 128 + n * 40 - stain + (fine - 0.5) * 14;
        d[i] = v + 6;
        d[i + 1] = v + 3;
        d[i + 2] = v - 4;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finish(c);
  });
}

export function fabricTexture() {
  return cached('fabric', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const weave = (Math.sin(x * 1.4) + Math.sin(y * 1.4)) * 3;
        const n = fbm(x / 30, y / 30, 2, 3) * 14;
        const v = 148 + weave + n;
        d[i] = v + 12;
        d[i + 1] = v + 2;
        d[i + 2] = v - 12;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return finish(c);
  });
}

export function tileTexture() {
  return cached('tile', () => {
    const size = 512;
    const { c, ctx } = canvas(size);
    ctx.fillStyle = '#bfc1b4';
    ctx.fillRect(0, 0, size, size);
    const rng = mulberry32(7);
    const cell = 64;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const v = 160 + rng() * 20;
        ctx.fillStyle = `rgb(${v - 4},${v},${v - 9})`;
        ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(x * cell + 1, y * cell + 1, cell - 2, 2);
        ctx.fillStyle = 'rgba(40,45,40,0.18)';
        ctx.fillRect(x * cell + 1, y * cell + cell - 3, cell - 2, 2);
      }
    }
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(60,65,58,${rng() * 0.06})`;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, rng() * 30, 0, 7);
      ctx.fill();
    }
    return finish(c);
  });
}

/* --------------------------- small art bits --------------------------- */

export function paintingTexture(kind: 'landscape' | 'portrait' | 'shape' = 'landscape') {
  return cached(`painting-${kind}`, () => {
    const size = 256;
    const { c, ctx } = canvas(size);
    const rng = mulberry32(kind === 'landscape' ? 5 : kind === 'portrait' ? 9 : 13);
    ctx.fillStyle = '#cec3a9';
    ctx.fillRect(0, 0, size, size);
    if (kind === 'landscape') {
      const sky = ctx.createLinearGradient(0, 0, 0, size * 0.62);
      sky.addColorStop(0, '#8c9a94');
      sky.addColorStop(1, '#c9bfa2');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, size, size * 0.62);
      ctx.fillStyle = '#747b68';
      ctx.beginPath();
      ctx.moveTo(0, size * 0.64);
      for (let x = 0; x <= size; x += 16) {
        ctx.lineTo(x, size * 0.64 - Math.sin(x * 0.04) * 22 - rng() * 14);
      }
      ctx.lineTo(size, size);
      ctx.lineTo(0, size);
      ctx.fill();
      ctx.fillStyle = '#555a4b';
      ctx.beginPath();
      ctx.moveTo(0, size * 0.82);
      for (let x = 0; x <= size; x += 20) {
        ctx.lineTo(x, size * 0.8 - Math.cos(x * 0.03) * 10);
      }
      ctx.lineTo(size, size);
      ctx.lineTo(0, size);
      ctx.fill();
      ctx.fillStyle = 'rgba(236,225,200,0.5)';
      ctx.beginPath();
      ctx.arc(size * 0.72, size * 0.2, 14, 0, 7);
      ctx.fill();
    } else if (kind === 'portrait') {
      ctx.fillStyle = '#3f3b33';
      ctx.fillRect(0, 0, size, size);
      const v = ctx.createRadialGradient(size * 0.5, size * 0.4, 10, size * 0.5, size * 0.5, size * 0.7);
      v.addColorStop(0, 'rgba(205,186,148,0.55)');
      v.addColorStop(1, 'rgba(20,18,15,0.9)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#b6a486';
      ctx.beginPath();
      ctx.ellipse(size * 0.5, size * 0.42, 40, 52, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#8e7b60';
      ctx.beginPath();
      ctx.moveTo(size * 0.28, size);
      ctx.quadraticCurveTo(size * 0.5, size * 0.58, size * 0.72, size);
      ctx.fill();
      ctx.fillStyle = 'rgba(25,22,18,0.8)';
      ctx.beginPath();
      ctx.ellipse(size * 0.43, size * 0.4, 4, 6, 0, 0, 7);
      ctx.ellipse(size * 0.57, size * 0.4, 4, 6, 0, 0, 7);
      ctx.fill();
    } else {
      ctx.fillStyle = '#d9cdb4';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#8b3f2c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = i % 2 === 0 ? 92 : 46;
        const x = size / 2 + Math.cos(a) * r;
        const y = size / 2 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, 62, 0, 7);
      ctx.stroke();
    }
    // canvas texture + age
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rng() - 0.5) * 8;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    return finish(c);
  });
}

export function chalkTexture(text: string, w = 512, h = 128) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(238,230,212,0.86)';
  ctx.font = `${Math.floor(h * 0.4)}px "SFMono-Regular", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function dotTexture() {
  return cached('dot', () => {
    const size = 64;
    const { c, ctx } = canvas(size);
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return finish(c);
  });
}
