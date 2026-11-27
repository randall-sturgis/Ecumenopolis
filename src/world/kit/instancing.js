// Owner: P4 — instancing helpers: InstancedBatch, StripSet.
import * as THREE from 'three';
import { strip as stripMaterial } from './materials.js';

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

  /** Like set(), with a full rotation [rx, ry, rz] (Euler XYZ) and scale (n or [sx, sy, sz]). */
  place(i, x, y, z, rotation = [0, 0, 0], s = 1, color = null) {
    if (i >= this.max) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rotation[0], rotation[1], rotation[2]);
    if (Array.isArray(s)) dummy.scale.set(s[0], s[1], s[2]);
    else dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    this.mesh.setMatrixAt(i, dummy.matrix);
    if (color != null) this.mesh.setColorAt(i, tint.set(color));
    if (i + 1 > this.used) this.used = i + 1;
  }

  /** Set only the colour of instance i. */
  tint(i, color) {
    if (i >= this.max) return;
    this.mesh.setColorAt(i, color.isColor ? color : tint.set(color));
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

/**
 * Ceiling-panel strips (§4): instanced glowing bars whose brightness, rising wave and night pattern are worked
 * out in the shader (materials.strip). Each instance gets `aStrip` = its index, so every third one stays lit
 * blue at night. Put `strips.material` in `view.lights.stripMaterials`; Lighting drives it.
 *
 *   const strips = new StripSet(box(0.4, 0.06, 6), '#ffe2b0', 200);
 *   strips.set(i, x, y, z); …; strips.commit(); group.add(strips.mesh);
 */
export class StripSet extends InstancedBatch {
  constructor(geometry, color = '#ffe2b0', max = 64, materialOpts = {}) {
    const material = stripMaterial(color, materialOpts);
    super(geometry, material, max);
    this.material = material;
    const index = new Float32Array(max);
    for (let i = 0; i < max; i++) index[i] = i;
    this.attribute = new THREE.InstancedBufferAttribute(index, 1);
    // The attribute rides on a geometry shared by the kit cache, so clone the geometry first.
    this.mesh.geometry = geometry.clone();
    this.mesh.geometry.setAttribute('aStrip', this.attribute);
  }

  /** Override an instance's strip index (to choose which ones are "every third" at night). */
  setIndex(i, value) {
    this.attribute.setX(i, value);
    this.attribute.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    super.dispose();
  }
}
