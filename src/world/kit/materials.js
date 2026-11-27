// Owner: P4 — minimal working version from the skeleton.
import * as THREE from 'three';

/**
 * The shared colour sets. Each place picks one by `def.params.palette` (or its builder's default).
 * `people` holds the 8 clothing colours the crowd draws from (instanceColor variants).
 */
export const PALETTES = {
  ostrevane: { floor: '#4a4640', wall: '#5d5850', trim: '#7a6f5e', accent: '#c98a3a', light: '#ffe2b0', sign: '#1d1c1a', ink: '#f2d9a0', haze: '#b9b2a0', people: ['#5a5550', '#6b5d4c', '#4c5560', '#7a6a58', '#3f4a44', '#6e4f45', '#585e6a', '#8a7a62'] },
  kessendine: { floor: '#c9c6bd', wall: '#e2dfd6', trim: '#2b3a5c', accent: '#3a5288', light: '#eef4ff', sign: '#1f2a44', ink: '#e8eefc', haze: '#c8ccd2', people: ['#2b3a5c', '#3d3d45', '#56585e', '#20283a', '#6a6f7a', '#4a4040', '#2f4a55', '#8a8c90'] },
  works: { floor: '#3b3833', wall: '#4d4a42', trim: '#8a6a30', accent: '#e0a040', light: '#ffb060', sign: '#191714', ink: '#ffcf70', haze: '#7a6a50', people: ['#5f6a5a', '#56605a', '#6a6a5a', '#4a524c', '#707060', '#585048', '#606860', '#4c4c44'] },
  sump: { floor: '#2e2a28', wall: '#3a3330', trim: '#7a2a20', accent: '#e04a2a', light: '#ff5a30', sign: '#140f0e', ink: '#ff9a70', haze: '#4a2a22', people: ['#4a4038', '#3a3632', '#5a4a3a', '#403a36', '#4c4440', '#383430', '#504840', '#3c3834'] },
  terraces: { floor: '#3e4438', wall: '#4c5444', trim: '#6a7a4a', accent: '#d050c0', light: '#ff80e0', sign: '#1a1c16', ink: '#d8f0b0', haze: '#8a7a9a', people: ['#5a6a4a', '#6a5a4c', '#4c5a5a', '#7a6a5a', '#4a5440', '#6a4f55', '#58606a', '#8a8062'] },
  lantern: { floor: '#6a665c', wall: '#8a857a', trim: '#a08a5a', accent: '#e0b060', light: '#fff0d0', sign: '#26241f', ink: '#ffe8b0', haze: '#c8c0a8', people: ['#6a6560', '#7b6d5c', '#5c6570', '#8a7a68', '#4f5a54', '#7e5f55', '#68707a', '#9a8a72'] },
  overlook: { floor: '#5a5c60', wall: '#6c7076', trim: '#9a9ca0', accent: '#a0c0e0', light: '#f0f6ff', sign: '#202428', ink: '#e0ecf8', haze: '#a8b8c8', people: ['#4a5560', '#5a5a60', '#6a6050', '#3a4450', '#707680', '#5a4a48', '#485a60', '#8a8a90'] },
  clinic: { floor: '#8a8c86', wall: '#b8bab2', trim: '#4a7a70', accent: '#5aa090', light: '#f0fff8', sign: '#1c2a28', ink: '#d8f4ec', haze: '#a8b8b0', people: ['#5a5550', '#6b5d4c', '#4c5560', '#7a6a58', '#3f4a44', '#6e4f45', '#585e6a', '#8a7a62'] },
};

export function palette(name) {
  return PALETTES[name] ?? PALETTES.ostrevane;
}

// Materials are cached by their arguments so every place shares them. Do not dispose a cached material;
// clearMaterialCache() exists for tearing the whole kit down.
const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

/** Matte surface lit by the hemisphere light. */
export function lambert(color = '#888888', { side = THREE.FrontSide, transparent = false, opacity = 1 } = {}) {
  return cached(`lambert:${color}:${side}:${transparent}:${opacity}`, () => new THREE.MeshLambertMaterial({ color, side, transparent, opacity }));
}

/** Matte surface whose colour comes from vertex colours (what MergeBuilder produces). */
export function vertexLambert({ side = THREE.FrontSide } = {}) {
  return cached(`vertexLambert:${side}`, () => new THREE.MeshLambertMaterial({ vertexColors: true, side }));
}

/** Unlit flat colour (vista shells, far geometry). */
export function basic(color = '#888888', { side = THREE.FrontSide, transparent = false, opacity = 1, fog = true } = {}) {
  return cached(`basic:${color}:${side}:${transparent}:${opacity}:${fog}`, () => new THREE.MeshBasicMaterial({ color, side, transparent, opacity, fog }));
}

/** A glowing surface: light strips, lit windows, screens. Ignores lighting. */
export function emissive(color = '#ffe2b0', intensity = 1, { additive = false, opacity = 1 } = {}) {
  return cached(`emissive:${color}:${intensity}:${additive}:${opacity}`, () => {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      transparent: additive || opacity < 1,
      opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !additive,
    });
    return material;
  });
}

export function clearMaterialCache() {
  for (const material of cache.values()) material.dispose();
  cache.clear();
}
