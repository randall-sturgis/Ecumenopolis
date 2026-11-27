// Owner: P6 — minimal working version from the skeleton (a blocky person; P6 replaces with the real one).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lambert } from './kit/materials.js';

const SKIN = '#c8a080';

/**
 * A single posable person for the player and named NPCs.
 * `colors` may be { coat, legs, skin, hair } or a kit palette (its first people colour becomes the coat).
 * Returns { root, animate(dt, pace, pose) } — pace 0 still … 1 hurrying; pose null | 'queue' | 'sleep' |
 * 'work' | 'sit' | 'wash' | 'eat'.
 */
export function buildPerson(colors = {}) {
  const coat = colors.coat ?? colors.people?.[0] ?? '#5a5550';
  const legsColor = colors.legs ?? '#3a3834';
  const root = new THREE.Group();
  root.name = 'person';

  const part = (w, h, d, color, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, -h / 2, 0), lambert(color));
    mesh.position.set(x, y, z);
    return mesh;
  };
  const body = new THREE.Group();
  root.add(body);
  const torso = part(0.42, 0.62, 0.24, coat, 0, 1.46, 0);
  const head = part(0.22, 0.25, 0.24, colors.skin ?? SKIN, 0, 1.73, 0);
  const hair = part(0.24, 0.08, 0.26, colors.hair ?? '#2a2420', 0, 1.75, 0);
  const legL = part(0.15, 0.84, 0.17, legsColor, -0.11, 0.84, 0);
  const legR = part(0.15, 0.84, 0.17, legsColor, 0.11, 0.84, 0);
  const armL = part(0.11, 0.6, 0.13, coat, -0.28, 1.44, 0);
  const armR = part(0.11, 0.6, 0.13, coat, 0.28, 1.44, 0);
  body.add(torso, head, hair, legL, legR, armL, armR);

  // A soft blob shadow under the feet (no shadow maps, §11.11).
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3, depthWrite: false }));
  blob.position.y = 0.02;
  root.add(blob);

  let phase = 0;
  function animate(dt, pace = 0, pose = null) {
    phase += dt * (4 + pace * 5) * (pace > 0.05 ? 1 : 0);
    const swing = Math.sin(phase) * 0.6 * Math.min(1, pace * 1.5);
    legL.rotation.x = swing;
    legR.rotation.x = -swing;
    armL.rotation.x = -swing * 0.8;
    armR.rotation.x = swing * 0.8;
    body.rotation.x = 0;
    body.position.y = 0;
    if (pose === 'sleep') {
      body.rotation.x = -Math.PI / 2;
      body.position.y = 0.35;
    } else if (pose === 'sit') {
      legL.rotation.x = legR.rotation.x = -Math.PI / 2;
      body.position.y = -0.4;
    } else if (pose === 'work' || pose === 'wash' || pose === 'eat') {
      armL.rotation.x = armR.rotation.x = -1.1 + Math.sin(performance.now() / 300) * 0.15;
    }
  }

  root.userData.dispose = () => {
    root.traverse((object) => object.geometry?.dispose());
    blob.material.dispose();
  };
  return { root, animate };
}

let crowdGeometryCache = null;
/**
 * One merged low-poly person (about 120 triangles) for the instanced near crowd. Feet at y = 0, facing +z.
 * Has an `aPart` attribute (0 body, 1 left leg, 2 right leg, 3 arms) for shader limb swing. Shared: do not dispose.
 */
export function crowdGeometry() {
  if (crowdGeometryCache) return crowdGeometryCache;
  const pieces = [
    [new THREE.BoxGeometry(0.42, 0.62, 0.24).translate(0, 1.15, 0), 0],
    [new THREE.BoxGeometry(0.22, 0.25, 0.24).translate(0, 1.6, 0), 0],
    [new THREE.BoxGeometry(0.15, 0.84, 0.17).translate(-0.11, 0.42, 0), 1],
    [new THREE.BoxGeometry(0.15, 0.84, 0.17).translate(0.11, 0.42, 0), 2],
    [new THREE.BoxGeometry(0.11, 0.6, 0.13).translate(-0.28, 1.14, 0), 3],
    [new THREE.BoxGeometry(0.11, 0.6, 0.13).translate(0.28, 1.14, 0), 3],
  ].map(([geometry, part]) => {
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    flat.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count).fill(part), 1));
    return flat;
  });
  crowdGeometryCache = mergeGeometries(pieces, false);
  for (const piece of pieces) piece.dispose();
  return crowdGeometryCache;
}
