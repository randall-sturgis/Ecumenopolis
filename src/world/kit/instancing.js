// Owner: P4 — minimal working version from the skeleton.
import * as THREE from 'three';

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/**
 * A thin wrapper over InstancedMesh for "many of the same thing":
 *
 *   const vats = new InstancedBatch(cylinder(2, 2, 4), lambert('#777'), 400);
 *   vats.set(i, x, 0, z, 0, 1, '#8a8a80');
 *   vats.count = n; vats.commit();
 *   group.add(vats.mesh);
 *
 * `s` is a uniform scale, or [sx, sy, sz]. `color` is optional (anything THREE.Color accepts).
 */
export class InstancedBatch {
  constructor(geometry, material, max) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // instances spread far beyond the base geometry's bounds
    this.used = 0;
  }

  set(i, x, y, z, ry = 0, s = 1, color = null) {
    if (i >= this.max) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    if (Array.isArray(s)) dummy.scale.set(s[0], s[1], s[2]);
    else dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    this.mesh.setMatrixAt(i, dummy.matrix);
    if (color != null) this.mesh.setColorAt(i, tint.set(color));
    if (i + 1 > this.used) this.used = i + 1;
  }

  get count() {
    return this.mesh.count;
  }

  set count(n) {
    this.mesh.count = Math.max(0, Math.min(n, this.max));
  }

  /** Push changes to the GPU. If count was never set, it becomes the highest index set + 1. */
  commit() {
    if (this.mesh.count === 0 && this.used > 0) this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.dispose();
  }
}
