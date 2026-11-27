// Owner: P4 — stub from skeleton (returns empty groups with the final signatures).
import * as THREE from 'three';
import { plane } from './kit/geometry.js';
import { emissive } from './kit/materials.js';

/**
 * Recession (§7.4.1): the facade module repeated out to 4 km past the walkable segment, as three instanced
 * tiers plus converging light strips and a vanishing-point glow. Used by corridor, works and station.
 * params: { palette, width, height, from: [x,y,z], dir: [dx,dz], length, module, tiers, seed }
 */
export function recession(params = {}) {
  const group = new THREE.Group();
  group.name = 'recession';
  if (params.from && params.dir) {
    // Stub: just the glow card at the far end, so the corridor has a vanishing point.
    const card = glowCard({ color: params.glow ?? '#ffd9a0', size: params.height ?? 20 });
    const length = params.length ?? 4000;
    card.position.set(params.from[0] + params.dir[0] * length, (params.height ?? 20) * 0.4, params.from[2] + params.dir[1] * length);
    card.lookAt(params.from[0], card.position.y, params.from[2]);
    group.add(card);
  }
  return group;
}

/**
 * Shaft rings (§7.4.2): the light well's 120 gallery rings, window lights that wake by the hour.
 * Returns { group, update(hour) }.
 */
export function shaftRings(params = {}) {
  const group = new THREE.Group();
  group.name = 'shaftRings';
  return { group, update(hour) {} };
}

/** A soft additive card for vanishing points and distant glows. Faces +z; the caller orients it. */
export function glowCard({ color = '#ffd9a0', size = 20, opacity = 0.6 } = {}) {
  const mesh = new THREE.Mesh(plane(size * 2, size), emissive(color, 1, { additive: true, opacity }));
  mesh.name = 'glowCard';
  return mesh;
}
