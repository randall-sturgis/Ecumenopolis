// P4: every place's walk is ONE piece. Player steps test only their end point, so a seam of a few centimetres
// between two walk rects is a wall at 60 fps (a 2.7 cm step); this floods each built place's walk on a 2 cm grid
// (rects minus blocks, as Player.isWalkable reads them) and checks every entry, every hotspot with actions and
// every exit sits in the same component. Builders draw canvas signs, so a minimal stand-in canvas is provided.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BUILDERS } from '../src/world/builders/index.js';
import { KIT } from '../src/world/placeManager.js';
import { PLACES } from '../src/data/places.js';
import { makeRng, seedFrom } from '../src/core/rng.js';

const RADIUS = 0.3; // Player's footprint against blocks
const REACH = 1.6; // a little under PLAYER.reach (1.8)

function walkComponents(walk, def, anchors, minStep = 0.02) {
  const norm = (r) => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
  const rects = walk.rects.map(norm);
  const blocks = (walk.blocks ?? []).map(norm).map((b) => [b[0] - RADIUS, b[1] - RADIUS, b[2] + RADIUS, b[3] + RADIUS]);
  const minX = Math.min(...rects.map((r) => r[0]));
  const minZ = Math.min(...rects.map((r) => r[1]));
  const maxX = Math.max(...rects.map((r) => r[2]));
  const maxZ = Math.max(...rects.map((r) => r[3]));
  // 2 cm, or coarser for the open-air places whose few big rects cover hectares.
  const step = Math.max(minStep, Math.sqrt(((maxX - minX) * (maxZ - minZ)) / 12e6));
  const W = Math.ceil((maxX - minX) / step) + 1;
  const H = Math.ceil((maxZ - minZ) / step) + 1;
  const grid = new Uint8Array(W * H);
  for (const r of rects) {
    const i0 = Math.max(0, Math.ceil((r[0] - minX) / step - 1e-9));
    const i1 = Math.min(W - 1, Math.floor((r[2] - minX) / step + 1e-9));
    const j0 = Math.max(0, Math.ceil((r[1] - minZ) / step - 1e-9));
    const j1 = Math.min(H - 1, Math.floor((r[3] - minZ) / step + 1e-9));
    for (let i = i0; i <= i1; i++) grid.fill(1, i * H + j0, i * H + j1 + 1);
  }
  for (const b of blocks) {
    const i0 = Math.max(0, Math.floor((b[0] - minX) / step));
    const i1 = Math.min(W - 1, Math.ceil((b[2] - minX) / step));
    const j0 = Math.max(0, Math.floor((b[1] - minZ) / step));
    const j1 = Math.min(H - 1, Math.ceil((b[3] - minZ) / step));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = minX + i * step;
      const z = minZ + j * step;
      if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) grid[i * H + j] = 0;
    }
  }
  const comp = new Int32Array(W * H).fill(-1);
  const sizes = [];
  const queue = new Int32Array(W * H);
  const flood = (s) => {
    const c0 = sizes.length;
    let a = 0;
    let b = 0;
    queue[b++] = s;
    comp[s] = c0;
    while (a < b) {
      const c = queue[a++];
      const j = c % H;
      for (const n of [c - H, c + H, j > 0 ? c - 1 : -1, j < H - 1 ? c + 1 : -1]) {
        if (n >= 0 && n < W * H && grid[n] && comp[n] < 0) {
          comp[n] = c0;
          queue[b++] = n;
        }
      }
    }
    sizes.push(+(b * step * step).toFixed(2));
    return c0;
  };
  const compAt = (c) => (comp[c] >= 0 ? comp[c] : flood(c));
  const near = (x, z, r) => {
    const set = new Set();
    const i0 = Math.max(0, Math.floor((x - r - minX) / step));
    const i1 = Math.min(W - 1, Math.ceil((x + r - minX) / step));
    const j0 = Math.max(0, Math.floor((z - r - minZ) / step));
    const j1 = Math.min(H - 1, Math.ceil((z + r - minZ) / step));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = i * H + j;
      if (grid[c] && Math.hypot(minX + i * step - x, minZ + j * step - z) <= r) set.add(compAt(c));
    }
    return [...set];
  };
  const items = {};
  for (const id of def.entries ?? []) {
    const a = anchors[id];
    items[`entry:${id}`] = a ? near(a.x, a.z, 0.1) : null;
  }
  for (const h of (def.hotspots ?? []).filter((h) => h.actions?.length)) {
    const a = anchors[h.id];
    items[`hotspot:${h.id}`] = a ? near(a.x, a.z, Math.max(a.radius || 0, REACH) - 0.05) : null;
  }
  for (const e of def.exits ?? []) {
    const a = anchors[e.id];
    items[`exit:${e.id}`] = a ? near(a.x, a.z, Math.max(a.radius || 0, REACH) - 0.05) : null;
  }
  return { sizes, items };
}

const fakeContext = new Proxy({}, {
  get: (target, key) => (key in target ? target[key] : key === 'measureText' ? (s) => ({ width: String(s).length * 10 }) : key === 'getImageData' || key === 'createImageData' ? (x, y, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })),
  set: (target, key, value) => {
    target[key] = value;
    return true;
  },
});
let savedDocument;
beforeAll(() => {
  savedDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 8, height: 8, style: {}, getContext: () => fakeContext }) };
});
afterAll(() => {
  globalThis.document = savedDocument;
});

describe('walk connectivity (every place is one walkable piece)', () => {
  for (const def of Object.values(PLACES)) {
    it(`${def.id}: entries, hotspots and exits share one component`, () => {
      const view = BUILDERS[def.builder](def, KIT, makeRng(seedFrom(def.id)));
      const { items } = walkComponents(view.walk, def, view.anchors);
      view.dispose?.();
      const main = items[`entry:${def.entries?.[0]}`]?.[0];
      expect(main, `${def.id}: first entry is not on the walk`).toBeDefined();
      for (const [id, comps] of Object.entries(items)) {
        expect(comps, `${def.id} ${id} has no anchor`).not.toBeNull();
        expect(comps.includes(main), `${def.id} ${id} is cut off from ${def.entries[0]} (components ${JSON.stringify(comps)})`).toBe(true);
      }
    });
  }
});
