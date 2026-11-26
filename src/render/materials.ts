import * as THREE from 'three';
import { CLOTH_HUES } from '../sim/data.ts';
import type { Rarity } from '../sim/types.ts';

export const RARITY_HEX = [0xc4c4c4, 0x3fd35a, 0x3b8cff, 0xb44cff, 0xff9a1f];

const cache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) {
    m = make();
    cache.set(key, m);
  }
  return m;
}

// ---------------------------------------------------------------- textures
let runeTex: THREE.CanvasTexture | undefined;
/** Procedural glowing rune pattern used as an emissive map for runic gear. */
function runeTexture(): THREE.CanvasTexture {
  if (runeTex) return runeTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const x = 12 + col * 41;
      const y = 20 + row * 62;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x + 10, y);
      g.lineTo(x + 10, y + 34);
      const strokes = 2 + Math.floor(rnd() * 3);
      for (let s = 0; s < strokes; s++) {
        const sy = y + rnd() * 30;
        g.moveTo(x + 10, sy);
        g.lineTo(x + (rnd() > 0.5 ? 22 : -2), sy + (rnd() - 0.5) * 18);
      }
      g.stroke();
    }
  }
  // thin border lines
  g.lineWidth = 2;
  for (let y = 4; y < 256; y += 62) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y);
    g.stroke();
  }
  runeTex = new THREE.CanvasTexture(c);
  runeTex.wrapS = runeTex.wrapT = THREE.RepeatWrapping;
  runeTex.colorSpace = THREE.SRGBColorSpace;
  return runeTex;
}

let hammeredTex: THREE.CanvasTexture | undefined;
/** Subtle hammered-metal roughness variation. */
function hammeredTexture(): THREE.CanvasTexture {
  if (hammeredTex) return hammeredTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const x = i % 128;
    const y = Math.floor(i / 128);
    const v = 150 + 50 * Math.sin(x * 0.4) * Math.sin(y * 0.37) + Math.random() * 40;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  hammeredTex = new THREE.CanvasTexture(c);
  hammeredTex.wrapS = hammeredTex.wrapT = THREE.RepeatWrapping;
  hammeredTex.repeat.set(2, 2);
  return hammeredTex;
}

// ---------------------------------------------------------------- gear
/** Primary armor material for a tier. */
export function baseMat(tier: number, rarity: Rarity): THREE.MeshStandardMaterial {
  return cached(`base:${tier}:${tier >= 4 ? rarity : 0}`, () => {
    switch (tier) {
      case 0:
        return new THREE.MeshStandardMaterial({ color: 0x7a4e2d, roughness: 0.82, metalness: 0.0 });
      case 1:
        return new THREE.MeshStandardMaterial({ color: 0x8b9097, roughness: 0.5, metalness: 0.85, roughnessMap: hammeredTexture() });
      case 2:
        return new THREE.MeshStandardMaterial({ color: 0xd2d9e2, roughness: 0.24, metalness: 1.0, roughnessMap: hammeredTexture() });
      case 3:
        return new THREE.MeshStandardMaterial({ color: 0xd6a443, roughness: 0.36, metalness: 1.0 });
      case 4:
        return new THREE.MeshStandardMaterial({
          color: 0x2b3550,
          roughness: 0.32,
          metalness: 0.9,
          emissive: new THREE.Color(RARITY_HEX[Math.max(2, rarity)]),
          emissiveMap: runeTexture(),
          emissiveIntensity: 1.6,
        });
      default:
        return new THREE.MeshStandardMaterial({
          color: 0xcfd8ec,
          roughness: 0.26,
          metalness: 0.85,
          emissive: new THREE.Color(0xffd36b),
          emissiveMap: runeTexture(),
          emissiveIntensity: 0.55,
        });
    }
  });
}

/** Trim / accent material (rims, belts, ridges). */
export function trimMat(tier: number, rarity: Rarity): THREE.MeshStandardMaterial {
  return cached(`trim:${tier}:${rarity}`, () => {
    switch (tier) {
      case 0:
        return new THREE.MeshStandardMaterial({ color: 0x3f2716, roughness: 0.9 });
      case 1:
        return new THREE.MeshStandardMaterial({ color: 0x5b3b22, roughness: 0.85 });
      case 2:
        return new THREE.MeshStandardMaterial({ color: 0xb8924f, roughness: 0.35, metalness: 1 });
      case 3:
        return new THREE.MeshStandardMaterial({ color: 0x7c1726, roughness: 0.35, metalness: 0.4 });
      case 4: {
        const c = new THREE.Color(RARITY_HEX[Math.max(2, rarity)]);
        return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.8, roughness: 0.4 });
      }
      default:
        return new THREE.MeshStandardMaterial({ color: 0xffd270, emissive: 0xffb040, emissiveIntensity: 0.6, roughness: 0.3, metalness: 1 });
    }
  });
}

/** Glowing gem — intensity grows with rarity. */
export function gemMat(rarity: Rarity): THREE.MeshStandardMaterial {
  return cached(`gem:${rarity}`, () => {
    const c = new THREE.Color(RARITY_HEX[rarity]);
    return new THREE.MeshStandardMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: [0.2, 0.6, 1.4, 2.4, 3.4][rarity],
      roughness: 0.1,
      metalness: 0.2,
    });
  });
}

export function clothMat(hue: number, tier: number): THREE.MeshStandardMaterial {
  return cached(`cloth:${hue}:${tier}`, () => {
    const c = new THREE.Color(CLOTH_HUES[hue % CLOTH_HUES.length]);
    if (tier === 0) c.lerp(new THREE.Color(0x8a7a62), 0.55);
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, side: THREE.DoubleSide, vertexColors: false });
  });
}

/** Cape uses vertex colors so the hem can carry a trim band. */
export function capeMat(): THREE.MeshStandardMaterial {
  return cached('cape', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
}

export function bladeMat(tier: number, rarity: Rarity): THREE.MeshStandardMaterial {
  return cached(`blade:${tier}:${rarity}`, () => {
    if (rarity === 4) {
      const c = new THREE.Color(RARITY_HEX[4]);
      return new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: c, emissiveIntensity: 1.6, metalness: 1, roughness: 0.15 });
    }
    if (tier === 0) return new THREE.MeshStandardMaterial({ color: 0x847b70, roughness: 0.62, metalness: 0.75, roughnessMap: hammeredTexture() });
    if (tier >= 4) {
      const c = new THREE.Color(RARITY_HEX[Math.max(2, rarity)]);
      return new THREE.MeshStandardMaterial({ color: tier === 5 ? 0xf6f7ff : 0x9aa6c6, metalness: 1, roughness: 0.12, emissive: c, emissiveMap: runeTexture(), emissiveIntensity: 1.8 });
    }
    return new THREE.MeshStandardMaterial({ color: [0, 0xa9afb6, 0xe9eef5, 0xf2f4f8][tier], metalness: 1, roughness: [0, 0.4, 0.16, 0.14][tier] });
  });
}

export const woodMat = () => cached('wood', () => new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.85 }));
export const gripMat = () => cached('grip', () => new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.95 }));
export const hornMat = () => cached('horn', () => new THREE.MeshStandardMaterial({ color: 0xeee3c8, roughness: 0.55 }));
export const furMat = () => cached('fur', () => new THREE.MeshStandardMaterial({ color: 0xdad3c6, roughness: 1 }));

// ---------------------------------------------------------------- body
export const skinMat = () => cached('skin', () => new THREE.MeshStandardMaterial({ color: 0xf2c6a0, roughness: 0.65 }));
export const hairMat = () => cached('hair', () => new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.7 }));
export const eyeMat = () => cached('eye', () => new THREE.MeshStandardMaterial({ color: 0x1b1420, roughness: 0.25 }));
export const eyeShineMat = () => cached('eyeshine', () => new THREE.MeshBasicMaterial({ color: 0xffffff }));
export const blushMat = () =>
  cached('blush', () => new THREE.MeshBasicMaterial({ color: 0xff8f8f, transparent: true, opacity: 0.35, depthWrite: false }));
export const underMat = () => cached('under', () => new THREE.MeshStandardMaterial({ color: 0x5d5148, roughness: 0.95 }));
export const shoeMat = () => cached('shoe', () => new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.9 }));
