// Owner: P4 — minimal working version from the skeleton.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Shape helpers. Each returns a fresh BufferGeometry, centred on x/z with its base at y = 0, so a shape
 * can be dropped onto a floor by its position alone. Geometries made here are cached by their arguments;
 * never dispose a cached one directly (call clearGeometryCache() when the kit itself is torn down).
 */
const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

/** An axis-aligned box w × h × d, base on y = 0. */
export function box(w = 1, h = 1, d = 1) {
  return cached(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0));
}

/** A triangular prism (a ramp or roof wedge): the slope rises from −z to +z. */
export function prism(w = 1, h = 1, d = 1) {
  return cached(`prism:${w}:${h}:${d}`, () => {
    const shape = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(d / 2, h)]);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    geometry.rotateY(-Math.PI / 2).translate(w / 2, 0, 0);
    return geometry;
  });
}

/** An upright cylinder (or cone, when the radii differ), base on y = 0. */
export function cylinder(radiusTop = 0.5, radiusBottom = 0.5, h = 1, segments = 10, open = false) {
  return cached(`cyl:${radiusTop}:${radiusBottom}:${h}:${segments}:${open}`, () =>
    new THREE.CylinderGeometry(radiusTop, radiusBottom, h, segments, 1, open).translate(0, h / 2, 0),
  );
}

/** A flat quad facing +z, centred on its middle (for signs, cards and glow planes). */
export function plane(w = 1, h = 1) {
  return cached(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h));
}

export function clearGeometryCache() {
  for (const geometry of cache.values()) geometry.dispose();
  cache.clear();
}

/**
 * Collects many coloured shapes and merges them into one mesh per material, with the colours baked into
 * vertex colours. The usual way to build a place's static architecture in a handful of draw calls.
 *
 *   const merge = new MergeBuilder();
 *   merge.add(box(4, 3, 0.2), { position: [0, 0, -5], rotationY: 0, color: '#556' }, materials.vertexLambert());
 *   group.add(merge.build());
 */
export class MergeBuilder {
  constructor() {
    this.parts = new Map(); // material → [geometry]
    this.matrix = new THREE.Matrix4();
    this.quaternion = new THREE.Quaternion();
    this.euler = new THREE.Euler();
    this.color = new THREE.Color();
  }

  /**
   * @param geometry  any BufferGeometry (it is cloned, never changed)
   * @param place     { position:[x,y,z], rotationY?, rotation?:[x,y,z], scale?: n | [x,y,z], color? } or a Matrix4
   * @param material  the material the merged mesh will use (should have vertexColors: true)
   */
  add(geometry, place = {}, material) {
    const copy = (geometry.index ? geometry.toNonIndexed() : geometry.clone());
    for (const name of Object.keys(copy.attributes)) if (!['position', 'normal', 'uv'].includes(name)) copy.deleteAttribute(name);
    if (!copy.attributes.uv) copy.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(copy.attributes.position.count * 2), 2));
    if (!copy.attributes.normal) copy.computeVertexNormals();

    if (place.isMatrix4) this.matrix.copy(place);
    else {
      const [x = 0, y = 0, z = 0] = place.position ?? [];
      const [rx = 0, ry = place.rotationY ?? 0, rz = 0] = place.rotation ?? [];
      const s = place.scale ?? 1;
      const scale = Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s);
      this.quaternion.setFromEuler(this.euler.set(rx, ry, rz));
      this.matrix.compose(new THREE.Vector3(x, y, z), this.quaternion, scale);
    }
    copy.applyMatrix4(this.matrix);

    this.color.set(place.color ?? '#ffffff');
    const count = copy.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([this.color.r, this.color.g, this.color.b], i * 3);
    copy.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(copy);
    return this;
  }

  /** Merge everything added so far into a Group of meshes (one per material). */
  build() {
    const group = new THREE.Group();
    for (const [material, geometries] of this.parts) {
      const merged = mergeGeometries(geometries, false);
      for (const geometry of geometries) geometry.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      group.add(new THREE.Mesh(merged, material));
    }
    this.parts.clear();
    return group;
  }
}
