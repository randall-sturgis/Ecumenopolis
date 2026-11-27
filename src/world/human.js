// Owner: P6 — people. Low-poly, generated in code: one skinned mesh per posable person (the player, named
// people, ride passengers) and one shared ~130-triangle figure for the instanced crowds, whose limbs swing in
// the vertex shader (§8.1, §11.11).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, seedFrom } from '../core/rng.js';

// --- Looks ------------------------------------------------------------------------------------------

export const SKIN_TONES = ['#e3bd9b', '#c99a74', '#a87652', '#8a5a3c', '#6a4430', '#d6aa86', '#b88660', '#f0caa8', '#7c523a', '#c2916a'];
export const HAIR_COLOURS = ['#1e1a16', '#2e2418', '#4a3422', '#6a5440', '#8a8478', '#b8b0a0', '#3a2a20', '#151515', '#5a3a28', '#9a948a'];
const TROUSERS = ['#2f2e2b', '#3a3834', '#2c3036', '#403a32', '#34302c', '#2a2c2a', '#3c4044', '#47423a'];
const HAIR_STYLES = ['short', 'short', 'cap', 'hood', 'bald', 'long', 'short', 'scarf'];

/** Pose offsets for posed people (exported so the player and builders can agree on them). */
export const POSE = {
  seatHeight: 0.44, // bench / stool / cot top
  lieHeight: 0.5, // bunk top
  seatBack: 0.45, // sit and sleep step this far toward the thing in front, then turn round onto it
};

/**
 * A full look for one person from a seed string: { coat, legs, skin, hair, hairStyle, hem }.
 * `coat` may be forced (named people keep their palette colour).
 */
export function personLook(seedKey, { coat, palette } = {}) {
  const r = makeRng(seedFrom(String(seedKey)));
  const people = palette?.people ?? ['#5a5550', '#6b5d4c', '#4c5560', '#7a6a58'];
  const pick = (arr) => arr[Math.floor(r() * arr.length) % arr.length];
  return {
    coat: coat ?? pick(people),
    legs: pick(TROUSERS),
    skin: pick(SKIN_TONES),
    hair: pick(HAIR_COLOURS),
    hairStyle: pick(HAIR_STYLES),
    hem: r() < 0.55, // a long coat over the hips
    build: 0.92 + r() * 0.16, // height factor
  };
}

// --- Geometry helpers ---------------------------------------------------------------------------------

const tmpColor = new THREE.Color();

/** A non-indexed copy of `geometry`, moved by (x, y, z) and tagged with bone, colour and crowd-part attributes. */
function piece(geometry, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0 }, color, bone = 0, part = 0, kind = 0, shade = 1) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  geometry.dispose();
  g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  tmpColor.set(color).multiplyScalar(shade);
  for (let i = 0; i < n; i++) colors.set([tmpColor.r, tmpColor.g, tmpColor.b], i * 3);
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    skinIndex[i * 4] = bone;
    skinWeight[i * 4] = 1;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(n).fill(kind), 1));
  return g;
}

const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
/** A box-ish tapered block (4-sided cylinder turned 45°): wider at the top, like shoulders over a waist. */
const taperG = (top, bottom, h, depth) => {
  const g = new THREE.CylinderGeometry(top * Math.SQRT1_2, bottom * Math.SQRT1_2, h, 4, 1);
  g.rotateY(Math.PI / 4);
  g.scale(1, 1, depth / top);
  return g;
};

// Bones: index → [name, parent, x, y, z] (positions relative to the parent; feet at y = 0, facing +z).
const BONES = [
  ['hips', -1, 0, 0.92, 0],
  ['spine', 0, 0, 0.1, 0],
  ['head', 1, 0, 0.56, 0],
  ['armL', 1, 0.255, 0.45, 0],
  ['foreL', 3, 0, -0.3, 0],
  ['armR', 1, -0.255, 0.45, 0],
  ['foreR', 5, 0, -0.3, 0],
  ['thighL', 0, 0.095, -0.02, 0],
  ['shinL', 7, 0, -0.42, 0],
  ['thighR', 0, -0.095, -0.02, 0],
  ['shinR', 9, 0, -0.42, 0],
];
const B = Object.fromEntries(BONES.map(([name], i) => [name, i]));

/** The posable body as geometry pieces in bind pose (world = mesh space), for a given look. */
function bodyPieces(look) {
  const { coat, legs, skin, hair, hairStyle, hem } = look;
  const shoe = '#1c1a18';
  const p = [];
  // Legs (left = +x).
  for (const [side, thigh, shin] of [[1, B.thighL, B.shinL], [-1, B.thighR, B.shinR]]) {
    p.push(piece(boxG(0.14, 0.44, 0.16), { x: side * 0.095, y: 0.69 }, legs, thigh));
    p.push(piece(boxG(0.12, 0.42, 0.13), { x: side * 0.095, y: 0.27 }, legs, shin, 0, 0, 0.9));
    p.push(piece(boxG(0.12, 0.08, 0.25), { x: side * 0.095, y: 0.04, z: 0.035 }, shoe, shin));
  }
  // Hips and body.
  p.push(piece(boxG(0.34, 0.17, 0.21), { y: 0.95 }, legs, B.hips));
  if (hem) p.push(piece(taperG(0.37, 0.42, 0.34, 0.25), { y: 0.86 }, coat, B.hips, 0, 0, 0.9));
  p.push(piece(taperG(0.44, 0.33, 0.52, 0.24), { y: 1.28 }, coat, B.spine));
  p.push(piece(boxG(0.47, 0.09, 0.23), { y: 1.5 }, coat, B.spine, 0, 0, 1.05));
  // Head.
  p.push(piece(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 6), { y: 1.6 }, skin, B.head));
  p.push(piece(new THREE.SphereGeometry(0.112, 8, 6), { y: 1.75, sy: 1.12 }, skin, B.head));
  p.push(piece(boxG(0.035, 0.05, 0.04), { y: 1.73, z: 0.115 }, skin, B.head, 0, 0, 0.92)); // nose: which way they face
  const capG = (r, theta) => new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, theta);
  switch (hairStyle) {
    case 'bald':
      break;
    case 'cap':
      p.push(piece(capG(0.125, 1.25), { y: 1.77 }, legs, B.head));
      p.push(piece(boxG(0.2, 0.02, 0.12), { y: 1.82, z: 0.11 }, legs, B.head, 0, 0, 0.8));
      break;
    case 'hood':
      p.push(piece(capG(0.14, 1.9), { y: 1.75, sy: 1.1, z: -0.01 }, coat, B.head, 0, 0, 0.85));
      break;
    case 'long':
      p.push(piece(capG(0.122, 1.5), { y: 1.77 }, hair, B.head));
      p.push(piece(boxG(0.22, 0.24, 0.07), { y: 1.62, z: -0.08 }, hair, B.head));
      break;
    case 'scarf':
      p.push(piece(capG(0.122, 1.2), { y: 1.77 }, hair, B.head));
      p.push(piece(boxG(0.2, 0.09, 0.2), { y: 1.57 }, '#8a6a4a', B.spine, 0, 0, 0.9));
      break;
    default:
      p.push(piece(capG(0.121, 1.3), { y: 1.775 }, hair, B.head));
  }
  // Arms.
  for (const [side, arm, fore] of [[1, B.armL, B.foreL], [-1, B.armR, B.foreR]]) {
    p.push(piece(boxG(0.09, 0.31, 0.105), { x: side * 0.255, y: 1.32 }, coat, arm));
    p.push(piece(boxG(0.08, 0.26, 0.09), { x: side * 0.255, y: 1.04 }, coat, fore, 0, 0, 0.92));
    p.push(piece(boxG(0.07, 0.09, 0.05), { x: side * 0.255, y: 0.865 }, skin, fore));
  }
  return p;
}

// --- Shared materials ----------------------------------------------------------------------------------

let personMaterial = null;
let blobMaterial = null;
let blobGeometry = null;
let maskGeometry = null;
let maskMaterial = null;

function sharedPersonParts() {
  personMaterial ??= new THREE.MeshLambertMaterial({ vertexColors: true });
  blobMaterial ??= new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.32, depthWrite: false });
  blobGeometry ??= new THREE.CircleGeometry(0.36, 14).rotateX(-Math.PI / 2);
  if (!maskGeometry) {
    const parts = [
      new THREE.BoxGeometry(0.17, 0.1, 0.07).translate(0, 0, 0),
      new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8).rotateZ(Math.PI / 2).translate(0.1, -0.02, 0),
      new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8).rotateZ(Math.PI / 2).translate(-0.1, -0.02, 0),
    ];
    maskGeometry = mergeGeometries(parts.map((g) => g.toNonIndexed()), false);
    parts.forEach((g) => g.dispose());
  }
  maskMaterial ??= new THREE.MeshLambertMaterial({ color: '#59615a' });
}

// --- The posable person -----------------------------------------------------------------------------------

const lerpA = (a, b, k) => a + (b - a) * k;

/**
 * A single posable person for the player, named people and ride passengers: one SkinnedMesh (one draw call)
 * plus a blob shadow (no shadow maps, §11.11).
 * `colors` may be { coat, legs, skin, hair, hairStyle, hem, seed } or a kit palette (its first people colour
 * becomes the coat). Returns { root, animate(dt, pace, pose), setMask(on), cough(), lookAt(x, z) | null, dispose }.
 * pace: 0 still … 1 hurrying. pose: null | 'stand' | 'queue' | 'sleep' | 'work' | 'sit' | 'wash' | 'eat' |
 * 'talk' | 'lean' | 'ride'.
 */
export function buildPerson(colors = {}) {
  sharedPersonParts();
  const base = personLook(colors.seed ?? colors.coat ?? colors.people?.[0] ?? 'someone', { palette: colors.people ? colors : null });
  const look = {
    ...base,
    coat: colors.coat ?? colors.people?.[0] ?? base.coat,
    legs: colors.legs ?? base.legs,
    skin: colors.skin ?? base.skin,
    hair: colors.hair ?? base.hair,
    hairStyle: colors.hairStyle ?? base.hairStyle,
    hem: colors.hem ?? base.hem,
  };

  const root = new THREE.Group();
  root.name = 'person';

  const pieces = bodyPieces(look);
  const geometry = mergeGeometries(pieces, false);
  pieces.forEach((g) => g.dispose());
  geometry.deleteAttribute('aPart');
  geometry.deleteAttribute('aKind');

  const bones = BONES.map(([name]) => {
    const bone = new THREE.Bone();
    bone.name = name;
    return bone;
  });
  BONES.forEach(([, parent, x, y, z], i) => {
    bones[i].position.set(x, y, z);
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  const mesh = new THREE.SkinnedMesh(geometry, personMaterial);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  root.add(mesh);

  const blob = new THREE.Mesh(blobGeometry, blobMaterial);
  blob.position.y = 0.015;
  blob.renderOrder = -1;
  root.add(blob);

  const mask = new THREE.Mesh(maskGeometry, maskMaterial);
  mask.position.set(0, 0.11, 0.1);
  mask.visible = false;
  bones[B.head].add(mask);

  // Joint state, eased toward each frame's target so poses blend.
  const J = { hipsY: 0.92, hipsX: 0, hipsZ: 0, hipsRoll: 0, hipsYaw: 0, lean: 0, twist: 0, headYaw: 0, headPitch: 0,
    armL: 0, armR: 0, armLz: 0, armRz: 0, foreL: 0, foreR: 0, thighL: 0, thighR: 0, shinL: 0, shinR: 0 };
  const T = { ...J };
  const seed = (seedFrom(String(colors.seed ?? look.coat + look.skin)) % 1000) / 1000;
  let phase = seed * 6.28;
  let clockT = seed * 100;
  let coughT = 0;
  let glance = { until: 0, yaw: 0 };
  let lookTarget = null; // { x, z } world point to turn the head toward
  const worldPos = new THREE.Vector3();

  function targets(pace, pose, t) {
    for (const k of Object.keys(T)) T[k] = 0;
    T.hipsY = 0.92;
    const breathe = Math.sin(t * 1.7 + seed * 6) * 0.02;
    const sway = Math.sin(t * 0.55 + seed * 9);
    switch (pose) {
      case 'sit':
      case 'ride': {
        T.hipsY = POSE.seatHeight + 0.08;
        T.hipsZ = pose === 'sit' ? POSE.seatBack : 0;
        T.hipsYaw = pose === 'sit' ? Math.PI : 0;
        T.thighL = T.thighR = -1.45;
        T.shinL = T.shinR = 1.4;
        T.lean = 0.12 + breathe;
        T.armL = T.armR = -0.5;
        T.foreL = T.foreR = -0.75;
        T.headPitch = 0.12 + Math.sin(t * 0.3 + seed) * 0.05;
        break;
      }
      case 'sleep': {
        T.hipsY = POSE.lieHeight + 0.22;
        T.hipsZ = POSE.seatBack;
        T.hipsYaw = Math.PI;
        T.hipsRoll = Math.PI / 2;
        T.hipsX = -0.05;
        T.thighL = -0.85;
        T.thighR = -0.65;
        T.shinL = T.shinR = 1.15;
        T.armL = -0.9;
        T.armR = -1.2;
        T.foreL = -1.1;
        T.foreR = -0.9;
        T.lean = 0.25 + Math.sin(t * 0.9) * 0.015;
        T.headPitch = 0.2;
        break;
      }
      case 'work': {
        const cycle = Math.sin(t * 2.2 + seed * 3);
        const pause = Math.sin(t * 0.21 + seed * 5) > 0.75 ? 0.2 : 1;
        T.lean = 0.18;
        T.armL = -1.0 + cycle * 0.25 * pause;
        T.armR = -1.0 - cycle * 0.25 * pause;
        T.foreL = T.foreR = -0.55;
        T.headPitch = 0.3;
        T.thighL = 0.05;
        T.thighR = -0.08;
        T.shinL = T.shinR = 0.08;
        break;
      }
      case 'wash': {
        const scrub = Math.sin(t * 7 + seed);
        T.lean = 0.45;
        T.armL = -0.75 + scrub * 0.12;
        T.armR = -0.75 - scrub * 0.12;
        T.foreL = T.foreR = -0.7;
        T.headPitch = 0.35;
        T.thighL = T.thighR = -0.12;
        T.shinL = T.shinR = 0.22;
        T.hipsY = 0.9;
        break;
      }
      case 'eat': {
        const bite = Math.max(0, Math.sin(t * 1.1 + seed * 4));
        T.armL = -0.45;
        T.foreL = -1.25;
        T.armR = -0.35 - bite * 0.6;
        T.foreR = -1.0 - bite * 1.1;
        T.headPitch = 0.18 - bite * 0.12;
        T.lean = 0.06;
        break;
      }
      case 'talk': {
        const gesture = Math.max(0, Math.sin(t * 0.8 + seed * 7));
        T.armR = -0.25 - gesture * 0.55;
        T.foreR = -0.6 - gesture * 0.5;
        T.armRz = gesture * 0.2;
        T.armL = 0.05;
        T.foreL = -0.15;
        T.hipsX = sway * 0.015;
        T.lean = breathe;
        break;
      }
      case 'lean': {
        T.lean = -0.08;
        T.hipsZ = -0.1;
        T.armL = T.armR = 0.15;
        T.armLz = 0.1;
        T.armRz = -0.1;
        T.thighL = -0.25;
        T.shinL = 0.4;
        T.headPitch = -0.05;
        break;
      }
      case 'queue': {
        // Standing in line: weight on one foot, hands clasped or in pockets, a look round now and then.
        const hands = seed > 0.5;
        T.armL = hands ? -0.3 : 0.12;
        T.armR = hands ? -0.3 : 0.12;
        T.foreL = hands ? -1.05 : -0.2;
        T.foreR = hands ? -1.05 : -0.2;
        T.armLz = hands ? -0.18 : 0.08;
        T.armRz = hands ? 0.18 : -0.08;
        T.hipsX = sway * 0.03;
        T.hipsRoll = sway * 0.035;
        T.thighL = sway > 0 ? -0.08 : 0;
        T.shinL = sway > 0 ? 0.16 : 0;
        T.thighR = sway <= 0 ? -0.08 : 0;
        T.shinR = sway <= 0 ? 0.16 : 0;
        T.lean = breathe + 0.03;
        break;
      }
      default: {
        // Standing or walking.
        const amp = Math.min(1, pace * 1.4);
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        T.thighL = -0.55 * amp * s;
        T.thighR = 0.55 * amp * s;
        T.shinL = 0.75 * amp * Math.max(0, c) + 0.05;
        T.shinR = 0.75 * amp * Math.max(0, -c) + 0.05;
        T.armL = 0.45 * amp * s;
        T.armR = -0.45 * amp * s;
        T.foreL = -0.25 - 0.3 * amp * Math.max(0, -s);
        T.foreR = -0.25 - 0.3 * amp * Math.max(0, s);
        T.armLz = 0.06;
        T.armRz = -0.06;
        T.hipsY = 0.92 + Math.abs(c) * 0.035 * amp - 0.02 * amp;
        T.twist = 0.08 * amp * s;
        T.lean = 0.05 * amp + pace * pace * 0.12 + breathe * (1 - amp);
        T.hipsRoll = (1 - amp) * sway * 0.02;
        T.hipsX = (1 - amp) * sway * 0.02;
      }
    }
    // A glance round now and then when not busy walking.
    if (pose !== 'sleep' && pace < 0.2) {
      if (t > glance.until) glance = { until: t + 2 + ((seed * 13 + t) % 5), yaw: (Math.sin(t * 7.1 + seed * 31) * 0.7) * (Math.sin(t * 3.3) > 0.2 ? 1 : 0) };
      T.headYaw = glance.yaw;
    }
    if (lookTarget && pose !== 'sleep') {
      root.getWorldPosition(worldPos);
      const want = Math.atan2(lookTarget.x - worldPos.x, lookTarget.z - worldPos.z);
      let d = (want - root.rotation.y - T.hipsYaw) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < 1.6) T.headYaw = Math.max(-1.1, Math.min(1.1, d));
    }
    // Coughing: a hand to the mouth and the chest jerking forward.
    if (coughT > 0) {
      const k = Math.min(1, coughT / 0.3);
      T.lean += k * (0.25 + Math.abs(Math.sin(coughT * 13)) * 0.22);
      T.armR = lerpA(T.armR, -1.25, k);
      T.foreR = lerpA(T.foreR, -1.9, k);
      T.armRz = lerpA(T.armRz, 0.35, k);
      T.headPitch += k * 0.25;
    }
  }

  function apply(k) {
    for (const key of Object.keys(J)) J[key] = lerpA(J[key], T[key], k);
    const [hips, spine, head, armL, foreL, armR, foreR, thighL, shinL, thighR, shinR] = bones;
    hips.position.set(J.hipsX, J.hipsY, J.hipsZ);
    hips.rotation.set(0, J.hipsYaw, J.hipsRoll, 'YZX');
    spine.rotation.set(J.lean, J.twist, 0);
    head.rotation.set(J.headPitch, J.headYaw, 0);
    armL.rotation.set(J.armL, 0, J.armLz);
    armR.rotation.set(J.armR, 0, J.armRz);
    foreL.rotation.set(J.foreL, 0, 0);
    foreR.rotation.set(J.foreR, 0, 0);
    thighL.rotation.set(J.thighL, 0, 0);
    thighR.rotation.set(J.thighR, 0, 0);
    shinL.rotation.set(J.shinL, 0, 0);
    shinR.rotation.set(J.shinR, 0, 0);
    blob.visible = J.hipsY > 0.7;
    blob.scale.setScalar(1 + Math.abs(J.thighL - J.thighR) * 0.25);
  }

  let first = true;
  function animate(dt, pace = 0, pose = null) {
    dt = Math.min(dt, 0.1);
    clockT += dt;
    if (pace > 0.03 && !pose) phase += dt * (5.6 + pace * 4.2);
    if (coughT > 0) coughT = Math.max(0, coughT - dt);
    targets(pace, pose, clockT);
    // Walking limbs follow at once; posture changes ease in over a fraction of a second.
    apply(first ? 1 : pose ? Math.min(1, dt * 6) : Math.min(1, dt * (pace > 0.05 ? 18 : 8)));
    first = false;
  }
  animate(0, 0, null);

  function dispose() {
    geometry.dispose();
    mesh.skeleton.dispose?.();
  }
  root.userData.dispose = dispose;
  root.userData.person = true;

  return {
    root,
    look,
    animate,
    /** Show or hide the filter mask. */
    setMask(on) {
      mask.visible = Boolean(on);
    },
    get masked() {
      return mask.visible;
    },
    /** A coughing fit, about 1.3 s (restarts only once the last one is nearly over). */
    cough(seconds = 1.3) {
      if (coughT < 0.25) coughT = seconds;
    },
    get coughing() {
      return coughT > 0;
    },
    /** Turn the head toward a world point (x, z); null to stop. */
    lookAt(x, z) {
      lookTarget = x == null ? null : { x, z };
    },
    dispose,
  };
}

// --- The crowd figure ------------------------------------------------------------------------------------

/**
 * Crowd parts (aPart): 0 body/head, 1 thigh L, 2 thigh R, 3 shin L, 4 shin R, 5 arm L, 6 arm R.
 * Colour kinds (aKind): 0 coat (instanceColor), 1 trousers (aLegs), 2 skin (aSkin), 3 hair, 4 shoes.
 */
let crowdGeometryCache = null;
/**
 * One merged low-poly person (about 130 triangles) for the instanced near crowd. Feet at y = 0, facing +z.
 * Attributes: position, normal, color (a shade multiplier), aPart, aKind. Shared: do not dispose.
 */
export function crowdGeometry() {
  if (crowdGeometryCache) return crowdGeometryCache;
  const W = '#ffffff';
  const pieces = [
    piece(taperG(0.44, 0.34, 0.6, 0.24), { y: 1.2 }, W, 0, 0, 0), // torso (coat)
    piece(boxG(0.34, 0.2, 0.22), { y: 0.88 }, W, 0, 0, 0, 0.85), // coat skirt over the hips
    piece(new THREE.CylinderGeometry(0.095, 0.085, 0.25, 6, 1), { y: 1.68, sz: 1.08, ry: Math.PI / 6 }, W, 0, 0, 2), // head (skin)
    piece(new THREE.CylinderGeometry(0.06, 0.104, 0.09, 6, 1), { y: 1.83, sz: 1.1, z: -0.01, ry: Math.PI / 6 }, W, 0, 0, 3), // hair
    piece(boxG(0.08, 0.06, 0.1), { y: 1.535 }, W, 0, 0, 2, 0.9), // neck
    piece(boxG(0.14, 0.44, 0.16), { x: 0.095, y: 0.69 }, W, 0, 1, 1),
    piece(boxG(0.14, 0.44, 0.16), { x: -0.095, y: 0.69 }, W, 0, 2, 1),
    piece(boxG(0.12, 0.42, 0.13), { x: 0.095, y: 0.27 }, W, 0, 3, 1, 0.9),
    piece(boxG(0.12, 0.42, 0.13), { x: -0.095, y: 0.27 }, W, 0, 4, 1, 0.9),
    piece(boxG(0.12, 0.08, 0.24), { x: 0.095, y: 0.04, z: 0.035 }, W, 0, 3, 4),
    piece(boxG(0.12, 0.08, 0.24), { x: -0.095, y: 0.04, z: 0.035 }, W, 0, 4, 4),
    piece(boxG(0.09, 0.58, 0.1), { x: 0.255, y: 1.14 }, W, 0, 5, 0, 0.92),
    piece(boxG(0.09, 0.58, 0.1), { x: -0.255, y: 1.14 }, W, 0, 6, 0, 0.92),
  ];
  for (const g of pieces) {
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
  }
  crowdGeometryCache = mergeGeometries(pieces, false);
  pieces.forEach((g) => g.dispose());
  return crowdGeometryCache;
}

/** Crowd poses for aAnim.z. */
export const CROWD_POSE = { walk: 0, sit: 1, hold: 2, lean: 3 };

const CROWD_VERTEX_PARS = /* glsl */ `
attribute float aPart;
attribute float aKind;
attribute vec4 aAnim;   // phase, swing amplitude (0..1), pose (0 walk/stand, 1 sit, 2 hands held, 3 lean), seed
attribute vec3 aLegs;
attribute vec3 aSkin;
uniform float uTime;
mat3 crowdRotX(float a) { float c = cos(a); float s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 crowdRotZ(float a) { float c = cos(a); float s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
`;

const CROWD_BEGIN = /* glsl */ `
vec3 objectNormal = vec3( normal );
vec3 crowdPos = position;
{
  float phase = aAnim.x;
  float amp = aAnim.y;
  float pose = aAnim.z;
  float seed = aAnim.w;
  float s = sin(phase);
  float c = cos(phase);
  float idle = 1.0 - amp;
  float sitK = step(0.5, pose) * step(pose, 1.5);
  float holdK = step(1.5, pose) * step(pose, 2.5);
  float leanK = step(2.5, pose);
  float thighL = -0.55 * amp * s;
  float thighR = 0.55 * amp * s;
  float kneeL = 0.7 * amp * max(0.0, c);
  float kneeR = 0.7 * amp * max(0.0, -c);
  float armL = 0.45 * amp * s;
  float armR = -0.45 * amp * s;
  thighL = mix(thighL, -1.45, sitK); thighR = mix(thighR, -1.45, sitK);
  kneeL = mix(kneeL, 1.4, sitK); kneeR = mix(kneeR, 1.4, sitK);
  armL = mix(armL, -0.45, sitK + holdK); armR = mix(armR, -0.45, sitK + holdK);
  armL = mix(armL, 0.12, leanK); armR = mix(armR, 0.12, leanK);
  vec3 hip = vec3(0.0, 0.9, 0.0);
  vec3 knee = vec3(0.0, 0.48, 0.0);
  vec3 shoulder = vec3(0.0, 1.42, 0.0);
  mat3 R = mat3(1.0);
  if (aPart > 0.5 && aPart < 4.5) {
    bool left = (aPart < 1.5) || (aPart > 2.5 && aPart < 3.5);
    float th = left ? thighL : thighR;
    float kn = left ? kneeL : kneeR;
    if (aPart > 2.5) {
      mat3 K = crowdRotX(kn);
      crowdPos = K * (crowdPos - knee) + knee;
      objectNormal = K * objectNormal;
    }
    R = crowdRotX(th);
    crowdPos = R * (crowdPos - hip) + hip;
    objectNormal = R * objectNormal;
  } else if (aPart > 4.5) {
    float a = aPart < 5.5 ? armL : armR;
    R = crowdRotX(a);
    crowdPos = R * (crowdPos - shoulder) + shoulder;
    objectNormal = R * objectNormal;
  }
  // Idle sway and breathing for those standing still; a bob for those walking; the seated sink.
  float sway = sin(uTime * 0.6 + seed * 31.0) * 0.035 * idle * (1.0 - sitK);
  mat3 S = crowdRotZ(sway);
  crowdPos = S * crowdPos;
  objectNormal = S * objectNormal;
  if (aPart < 0.5 && crowdPos.y > 0.95) {
    float lean = 0.06 * amp + sin(uTime * 1.7 + seed * 11.0) * 0.012 + leanK * -0.06;
    mat3 L = crowdRotX(lean);
    crowdPos = L * (crowdPos - hip) + hip;
    objectNormal = L * objectNormal;
  }
  crowdPos.y += abs(c) * 0.03 * amp - sitK * 0.44;
  crowdPos.z -= sitK * 0.05;
}
`;

const CROWD_COLOR = /* glsl */ `
#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
{
  vec3 coat = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
    coat = instanceColor.rgb;
  #endif
  float hairMix = fract(aAnim.w * 7.31);
  vec3 hair = mix(vec3(0.07, 0.06, 0.05), aSkin * 0.45, hairMix * 0.6);
  hair = mix(hair, vec3(0.55, 0.53, 0.5), step(0.86, hairMix));
  vec3 base = coat;
  if (aKind > 0.5 && aKind < 1.5) base = aLegs;
  else if (aKind > 1.5 && aKind < 2.5) base = aSkin;
  else if (aKind > 2.5 && aKind < 3.5) base = hair;
  else if (aKind > 3.5) base = vec3(0.09, 0.085, 0.08);
  vColor = vec4(base * color.rgb, 1.0);
}
#endif
`;

/**
 * The material for instanced crowd figures: Lambert, fog, limbs swung in the vertex shader from the
 * per-instance aAnim attribute. Each user gets its own material (its own uTime). Pair it with
 * crowdInstancedGeometry().
 */
export function createCrowdMaterial() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uniforms = { uTime: { value: 0 } };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CROWD_VERTEX_PARS}`)
      .replace('#include <beginnormal_vertex>', CROWD_BEGIN)
      .replace('#include <begin_vertex>', 'vec3 transformed = crowdPos;')
      .replace('#include <color_vertex>', CROWD_COLOR);
  };
  material.customProgramCacheKey = () => 'ecu-crowd-figure-v1';
  return material;
}

/**
 * A geometry for one InstancedMesh of crowd figures: shares the base figure's vertex buffers and adds its own
 * per-instance attributes (aAnim, aLegs, aSkin) sized for `max` instances. Dispose it with its mesh (the shared
 * vertex buffers stay alive in the cache).
 */
export function crowdInstancedGeometry(max) {
  const base = crowdGeometry();
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.attributes[name]);
  g.setAttribute('aAnim', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aLegs', new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(0.2), 3));
  g.setAttribute('aSkin', new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(0.7), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.2);
  return g;
}

/** Fill one instance's colours (coat via instanceColor, trousers and skin via attributes) from a seed. */
export function paintCrowdInstance(mesh, i, seedKey, palette) {
  const look = personLook(seedKey, { palette });
  mesh.setColorAt(i, tmpColor.set(look.coat));
  const g = mesh.geometry;
  tmpColor.set(look.legs);
  g.attributes.aLegs.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
  tmpColor.set(look.skin);
  g.attributes.aSkin.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
  return look;
}
