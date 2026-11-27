// Owner: P4 — shape helpers and the MergeBuilder (the shared look's building blocks).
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
    if (place.colorFn) {
      // Per-vertex colour from the world position: place.colorFn(x, y, z, baseColor, out) writes into `out`.
      const pos = copy.attributes.position.array;
      const out = new THREE.Color();
      for (let i = 0; i < count; i++) {
        out.copy(this.color);
        place.colorFn(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], this.color, out);
        colors[i * 3] = out.r;
        colors[i * 3 + 1] = out.g;
        colors[i * 3 + 2] = out.b;
      }
    } else for (let i = 0; i < count; i++) colors.set([this.color.r, this.color.g, this.color.b], i * 3);
    copy.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(copy);
    return this;
  }

  /** Shorthand: a box w × h × d with its base at [x, y, z]. */
  box(w, h, d, x, y, z, color, material, rotationY = 0) {
    return this.add(box(w, h, d), { position: [x, y, z], rotationY, color }, material);
  }

  /** How many parts are waiting to be merged. */
  get size() {
    let n = 0;
    for (const list of this.parts.values()) n += list.length;
    return n;
  }

  /** Merge everything added so far into a Group of meshes (one per material). */
  build() {
    const group = new THREE.Group();
    for (const [material, merged] of this.buildGeometries()) group.add(new THREE.Mesh(merged, material));
    return group;
  }

  /**
   * Merge into raw geometries, one per material, without making meshes: Map(material → BufferGeometry).
   * The usual way to make a module that is then instanced (InstancedBatch, recession tiers, shaft rings).
   */
  buildGeometries() {
    const out = new Map();
    for (const [material, geometries] of this.parts) {
      const merged = mergeGeometries(geometries, false);
      for (const geometry of geometries) geometry.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      out.set(material, merged);
    }
    this.parts.clear();
    return out;
  }
}

// --- P4 additions ---------------------------------------------------------------------------------

/**
 * A plane like plane(), whose UVs map onto one rectangle of a sign atlas (textures.signAtlas):
 * rect = { u0, v0, u1, v1 }. Not cached (each rect is different).
 */
export function atlasPlane(w, h, rect) {
  const geometry = new THREE.PlaneGeometry(w, h);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, rect.u0 + uv.getX(i) * (rect.u1 - rect.u0), rect.v0 + uv.getY(i) * (rect.v1 - rect.v0));
  }
  return geometry;
}

/**
 * A flat annulus (or a sector of one) lying in the xz plane at y = 0, facing up (or down with flip).
 * thetaStart/thetaLength use the kit's angle convention: 0 at +z, increasing toward +x (point = r·(sin θ, cos θ)).
 */
export function annulus(rInner, rOuter, segments = 48, thetaStart = 0, thetaLength = Math.PI * 2, flip = false) {
  return cached(`annulus:${rInner}:${rOuter}:${segments}:${thetaStart}:${thetaLength}:${flip}`, () => {
    // Angles follow the kit's convention (as CylinderGeometry): theta 0 at +z, increasing toward +x.
    // RingGeometry lies in xy (theta from +x toward +y), so convert, then turn it to face +y (or −y).
    const start = flip ? Math.PI / 2 - thetaStart - thetaLength : thetaStart - Math.PI / 2;
    const geometry = new THREE.RingGeometry(rInner, rOuter, segments, 1, start, thetaLength);
    geometry.rotateX(flip ? Math.PI / 2 : -Math.PI / 2);
    return geometry;
  });
}

/**
 * A vertical cylindrical wall section of radius r, height h, base on y = 0, angles in the xz plane measured
 * like THREE (theta 0 at +z, increasing toward +x). `inward` makes it face the axis (inside a well).
 */
export function arcWall(r, h, segments = 48, thetaStart = 0, thetaLength = Math.PI * 2, inward = true) {
  return cached(`arcWall:${r}:${h}:${segments}:${thetaStart}:${thetaLength}:${inward}`, () => {
    const geometry = new THREE.CylinderGeometry(r, r, h, segments, 1, true, thetaStart, thetaLength).translate(0, h / 2, 0);
    if (inward) {
      // Flip the faces and normals so the inside is the front.
      const index = geometry.index.array;
      for (let i = 0; i < index.length; i += 3) {
        const t = index[i];
        index[i] = index[i + 2];
        index[i + 2] = t;
      }
      const normal = geometry.attributes.normal;
      for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
    }
    return geometry;
  });
}

/**
 * A horizontal rail ring (a tube of radius `tube` around a circle of radius r) at y = 0, covering the kit
 * angles [thetaStart, thetaStart + arc] (0 at +z, increasing toward +x).
 */
export function railRing(r, tube = 0.05, segments = 64, arc = Math.PI * 2, thetaStart = 0) {
  return cached(`railRing:${r}:${tube}:${segments}:${arc}:${thetaStart}`, () =>
    // The torus runs from +x toward +z after the turn, i.e. kit angles π/2 down to π/2 − arc; rotate into place.
    new THREE.TorusGeometry(r, tube, 4, segments, arc).rotateX(Math.PI / 2).rotateY(thetaStart + arc - Math.PI / 2),
  );
}

/** A box spanning from point a to point b (both [x,y,z]) with a square section `thick` (pipes, struts, rails). */
export function beam(a, b, thick = 0.1) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz) || 0.001;
  const geometry = new THREE.BoxGeometry(thick, thick, length);
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(dx, dy, dz), new THREE.Vector3(0, 1, 0)); // three nudges the vertical case
  geometry.applyMatrix4(m);
  geometry.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return geometry;
}

/** An axis-aligned rectangle [x0,z0,x1,z1] with its corners in order (helper for walk rects). */
export function rect(x0, z0, x1, z1) {
  return [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
}

