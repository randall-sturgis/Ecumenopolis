// Owner: P7 — what the follow camera may not pass through (§3). Once per place, the opaque triangles of the
// PlaceView that lie near anywhere the player can walk are copied into world space and binned on a flat x/z
// grid; each frame the spring arm (and the shoulder offset) casts a segment through that grid, so walls, vats,
// awnings, benches and glass partitions all stop the camera, whether or not they are in the walk data.
import * as THREE from 'three';

const CELL = 1.5; // grid cell, metres
const REACH = 9; // keep triangles this far beyond the walk rects (the longest arm, and then some)
const HEADROOM = 12; // and up to this far above the floor (the camera never goes higher)
const MAX_TRIANGLES = 600000; // a safety cap on a pathological place
const EPS = 1e-7;

/** Skip what the camera may pass through: additive glows, depth-less cards, light pools, invisible things. */
function solid(mesh) {
  if (!mesh.isMesh || mesh.userData?.cameraIgnore) return false;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.some((m) => m && m.visible !== false && m.depthWrite !== false && m.blending !== THREE.AdditiveBlending && !(m.transparent && (m.opacity ?? 1) < 0.15));
}

function visibleInTree(object) {
  for (let o = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

export class CameraCollider {
  constructor() {
    this.view = null;
    this.count = 0; // triangles kept
    this.tris = new Float32Array(0); // 9 floats per triangle, world space
    this.cells = []; // per grid cell, an array of triangle indices
    this.stamp = new Uint32Array(0);
    this.pass = 0;
    this.buildMs = 0;
  }

  /** (Re)build for a PlaceView. Cheap to call every frame: it only works when the view changes. */
  sync(view) {
    if (view === this.view) return;
    this.view = view;
    this.count = 0;
    this.cells = [];
    if (!view?.group || !view.walk?.rects?.length) return;
    const started = typeof performance !== 'undefined' ? performance.now() : 0;
    try {
      this.#build(view);
    } catch (error) {
      console.warn('[camera] collision build failed; the arm falls back to the walk rects', error);
      this.count = 0;
      this.cells = [];
    }
    this.buildMs = (typeof performance !== 'undefined' ? performance.now() : 0) - started;
  }

  #build(view) {
    const walk = view.walk;
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const [ax, az, bx, bz] of walk.rects) {
      x0 = Math.min(x0, ax, bx);
      z0 = Math.min(z0, az, bz);
      x1 = Math.max(x1, ax, bx);
      z1 = Math.max(z1, az, bz);
    }
    x0 -= REACH;
    z0 -= REACH;
    x1 += REACH;
    z1 += REACH;
    const floorY = walk.floorY ?? 0;
    const y0 = floorY - 1;
    const y1 = Math.min(walk.ceilingY ?? Infinity, floorY + HEADROOM) + 1;
    const nx = Math.max(1, Math.ceil((x1 - x0) / CELL));
    const nz = Math.max(1, Math.ceil((z1 - z0) / CELL));
    Object.assign(this, { x0, z0, nx, nz });
    const cells = new Array(nx * nz);
    const region = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));

    let tris = new Float32Array(9 * 4096);
    let count = 0;
    const world = new THREE.Matrix4();
    const instance = new THREE.Matrix4();
    const box = new THREE.Box3();
    let buffer = new Float32Array(0);

    view.group.updateMatrixWorld(true);
    const meshes = [];
    view.group.traverse((o) => {
      if (solid(o) && visibleInTree(o) && o.geometry?.attributes?.position) meshes.push(o);
    });

    for (const mesh of meshes) {
      const geometry = mesh.geometry;
      const position = geometry.attributes.position;
      const index = geometry.index;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const instances = mesh.isInstancedMesh ? mesh.count : 1;
      if (buffer.length < position.count * 3) buffer = new Float32Array(position.count * 3);
      const triCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
      for (let k = 0; k < instances; k++) {
        world.copy(mesh.matrixWorld);
        if (mesh.isInstancedMesh) {
          mesh.getMatrixAt(k, instance);
          world.multiply(instance);
        }
        box.copy(geometry.boundingBox).applyMatrix4(world);
        if (!box.intersectsBox(region)) continue;
        // Every vertex to world space once, then the triangles.
        const e = world.elements;
        for (let v = 0; v < position.count; v++) {
          const px = position.getX(v);
          const py = position.getY(v);
          const pz = position.getZ(v);
          buffer[v * 3] = e[0] * px + e[4] * py + e[8] * pz + e[12];
          buffer[v * 3 + 1] = e[1] * px + e[5] * py + e[9] * pz + e[13];
          buffer[v * 3 + 2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
        }
        for (let t = 0; t < triCount; t++) {
          const a = (index ? index.getX(t * 3) : t * 3) * 3;
          const b = (index ? index.getX(t * 3 + 1) : t * 3 + 1) * 3;
          const c = (index ? index.getX(t * 3 + 2) : t * 3 + 2) * 3;
          const ax = buffer[a], ay = buffer[a + 1], az = buffer[a + 2];
          const bx = buffer[b], by = buffer[b + 1], bz = buffer[b + 2];
          const cx = buffer[c], cy = buffer[c + 1], cz = buffer[c + 2];
          const minX = Math.min(ax, bx, cx);
          const maxX = Math.max(ax, bx, cx);
          const minZ = Math.min(az, bz, cz);
          const maxZ = Math.max(az, bz, cz);
          const minY = Math.min(ay, by, cy);
          const maxY = Math.max(ay, by, cy);
          if (maxX < x0 || minX > x1 || maxZ < z0 || minZ > z1 || maxY < y0 || minY > y1) continue;
          if (count >= MAX_TRIANGLES) break;
          if ((count + 1) * 9 > tris.length) {
            const grown = new Float32Array(tris.length * 2);
            grown.set(tris);
            tris = grown;
          }
          const o = count * 9;
          tris[o] = ax; tris[o + 1] = ay; tris[o + 2] = az;
          tris[o + 3] = bx; tris[o + 4] = by; tris[o + 5] = bz;
          tris[o + 6] = cx; tris[o + 7] = cy; tris[o + 8] = cz;
          const i0 = Math.max(0, Math.floor((minX - x0) / CELL));
          const i1 = Math.min(nx - 1, Math.floor((maxX - x0) / CELL));
          const j0 = Math.max(0, Math.floor((minZ - z0) / CELL));
          const j1 = Math.min(nz - 1, Math.floor((maxZ - z0) / CELL));
          for (let i = i0; i <= i1; i++) {
            for (let j = j0; j <= j1; j++) (cells[i * nz + j] ??= []).push(count);
          }
          count++;
        }
      }
    }
    this.tris = tris;
    this.count = count;
    this.cells = cells;
    this.stamp = new Uint32Array(count);
    this.pass = 0;
  }

  /**
   * Cast the segment from → to (THREE.Vector3s). Returns the distance from `from` to the first surface it
   * crosses, or null if it is clear (or there is nothing to collide with).
   */
  cast(from, to) {
    if (!this.count) return null;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-6) return null;
    const ux = dx / length;
    const uy = dy / length;
    const uz = dz / length;
    this.pass = (this.pass + 1) >>> 0;
    if (this.pass === 0) {
      this.stamp.fill(0);
      this.pass = 1;
    }
    let best = Infinity;

    // Walk the grid cells under the segment (a 2D DDA over x/z, parameter s in 0…1).
    const { x0, z0, nx, nz } = this;
    let i = Math.floor((from.x - x0) / CELL);
    let j = Math.floor((from.z - z0) / CELL);
    const iEnd = Math.floor((to.x - x0) / CELL);
    const jEnd = Math.floor((to.z - z0) / CELL);
    const stepI = dx > 0 ? 1 : -1;
    const stepJ = dz > 0 ? 1 : -1;
    const tDeltaI = Math.abs(dx) > EPS ? CELL / Math.abs(dx) : Infinity;
    const tDeltaJ = Math.abs(dz) > EPS ? CELL / Math.abs(dz) : Infinity;
    let tMaxI = Math.abs(dx) > EPS ? ((dx > 0 ? (i + 1) * CELL + x0 - from.x : from.x - (i * CELL + x0)) / Math.abs(dx)) : Infinity;
    let tMaxJ = Math.abs(dz) > EPS ? ((dz > 0 ? (j + 1) * CELL + z0 - from.z : from.z - (j * CELL + z0)) / Math.abs(dz)) : Infinity;
    for (let guard = 0; guard < 512; guard++) {
      if (i >= 0 && j >= 0 && i < nx && j < nz) {
        const list = this.cells[i * nz + j];
        if (list) {
          for (let n = 0; n < list.length; n++) {
            const tri = list[n];
            if (this.stamp[tri] === this.pass) continue;
            this.stamp[tri] = this.pass;
            const d = this.#hit(tri, from, ux, uy, uz, length);
            if (d < best) best = d;
          }
        }
      }
      // A hit closer than where the segment leaves this cell cannot be beaten by a later cell.
      const leave = Math.min(tMaxI, tMaxJ, 1) * length;
      if (best <= leave) break;
      if (i === iEnd && j === jEnd) break;
      if (tMaxI < tMaxJ) {
        if (tMaxI > 1) break;
        i += stepI;
        tMaxI += tDeltaI;
      } else {
        if (tMaxJ > 1) break;
        j += stepJ;
        tMaxJ += tDeltaJ;
      }
    }
    return best <= length ? best : null;
  }

  /** Möller–Trumbore, both faces. Distance along the unit ray, or Infinity. */
  #hit(tri, from, ux, uy, uz, length) {
    const p = this.tris;
    const o = tri * 9;
    const ax = p[o], ay = p[o + 1], az = p[o + 2];
    const e1x = p[o + 3] - ax, e1y = p[o + 4] - ay, e1z = p[o + 5] - az;
    const e2x = p[o + 6] - ax, e2y = p[o + 7] - ay, e2z = p[o + 8] - az;
    const hx = uy * e2z - uz * e2y;
    const hy = uz * e2x - ux * e2z;
    const hz = ux * e2y - uy * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < EPS) return Infinity;
    const inv = 1 / det;
    const sx = from.x - ax, sy = from.y - ay, sz = from.z - az;
    const u = (sx * hx + sy * hy + sz * hz) * inv;
    if (u < 0 || u > 1) return Infinity;
    const qx = sy * e1z - sz * e1y;
    const qy = sz * e1x - sx * e1z;
    const qz = sx * e1y - sy * e1x;
    const v = (ux * qx + uy * qy + uz * qz) * inv;
    if (v < 0 || u + v > 1) return Infinity;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 1e-3 && t <= length ? t : Infinity;
  }
}
