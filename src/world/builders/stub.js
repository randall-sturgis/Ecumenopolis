// Skeleton builder: a grey box room that makes any PlaceDef walkable until its real builder lands.
import * as THREE from 'three';
import { CAMERA } from '../../config.js';
import { box, MergeBuilder } from '../kit/geometry.js';
import { palette as paletteOf, vertexLambert } from '../kit/materials.js';
import { sign } from '../kit/textures.js';

const SIZE = 30; // the room is SIZE × SIZE metres
const HEIGHT = 6;
const RING = 11; // hotspots and exits stand on this ring, facing the middle
const INNER = 6.5; // entries without a matching exit stand on this one
const DEG = Math.PI / 180;

// Which palette each builder would use, so the stub rooms already hint at their place.
const BUILDER_PALETTE = {
  cell: 'ostrevane', well: 'ostrevane', corridor: 'ostrevane', hall: 'clinic', plaza: 'ostrevane', works: 'works',
  terraces: 'terraces', sump: 'sump', overlook: 'overlook', upperside: 'overlook', station: 'ostrevane',
};

/**
 * build(def, kit, rng) → PlaceView (§11.7).
 * Every entry, exit and hotspot id gets an anchor; hotspots and exits stand in a ring with floating labels
 * (locked exits in red), entries stand just inside the exit they pair with, and one flow lane crosses the room.
 */
export function build(def, kit, rng) {
  const group = new THREE.Group();
  group.name = `place:${def.id}`;
  const pal = paletteOf(def.params?.palette ?? BUILDER_PALETTE[def.builder] ?? 'ostrevane');
  const owned = []; // geometries, materials and textures made here, disposed with the place
  const anchors = {};
  const blocks = [];
  const labels = [];
  const half = SIZE / 2;

  // --- Room shell -------------------------------------------------------------------------------
  const merge = new MergeBuilder();
  const solid = vertexLambert();
  merge.add(box(SIZE, 0.2, SIZE), { position: [0, -0.2, 0], color: pal.floor }, solid);
  merge.add(box(SIZE, 0.2, SIZE), { position: [0, HEIGHT, 0], color: pal.wall }, solid);
  for (const [x, z, ry] of [[0, -half, 0], [0, half, 0], [-half, 0, Math.PI / 2], [half, 0, Math.PI / 2]]) {
    merge.add(box(SIZE, HEIGHT, 0.3), { position: [x, 0, z], rotationY: ry, color: pal.wall }, solid);
    merge.add(box(SIZE, 0.4, 0.4), { position: [x, 0, z], rotationY: ry, color: pal.trim }, solid); // skirting
  }
  // Floor grid lines every 5 m, so distance reads.
  for (let i = -half + 5; i < half; i += 5) {
    merge.add(box(SIZE, 0.01, 0.05), { position: [0, 0, i], color: pal.trim }, solid);
    merge.add(box(0.05, 0.01, SIZE), { position: [i, 0, 0], color: pal.trim }, solid);
  }

  // --- Ring of anchors ------------------------------------------------------------------------------
  const hotspots = def.hotspots ?? [];
  const exits = def.exits ?? [];
  const ringItems = [...hotspots.map((h) => ({ kind: 'hotspot', item: h })), ...exits.map((e) => ({ kind: 'exit', item: e }))];
  const step = (Math.PI * 2) / Math.max(1, ringItems.length);

  const addLabel = (text, x, y, z, { bg = pal.sign, ink = pal.ink, border = null, scale = 0.55 } = {}) => {
    const texture = sign(text, { bg, ink, border, height: 64 });
    const material = new THREE.SpriteMaterial({ map: texture, depthWrite: false, fog: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(scale * texture.userData.aspect, scale, 1);
    sprite.position.set(x, y, z);
    owned.push(texture, material);
    labels.push({ sprite, y });
    group.add(sprite);
    return sprite;
  };

  ringItems.forEach(({ kind, item }, i) => {
    const angle = i * step;
    const sx = Math.sin(angle);
    const sz = Math.cos(angle);
    const heading = angle + Math.PI; // facing the middle
    anchors[item.id] = { x: sx * RING, y: 0, z: sz * RING, heading, radius: 1.8 };

    if (kind === 'hotspot') {
      // A pedestal just behind the standing spot.
      const px = sx * (RING + 1.2);
      const pz = sz * (RING + 1.2);
      merge.add(box(0.9, 1.0, 0.9), { position: [px, 0, pz], rotationY: angle, color: pal.accent }, solid);
      blocks.push([px - 0.5, pz - 0.5, px + 0.5, pz + 0.5]);
      const hours = item.hours ? ` · ${item.hours[0]}–${item.hours[1]}` : '';
      addLabel(`${item.label ?? item.id}${hours}`, px, 2.0, pz);
    } else {
      // A door frame against the wall; red when locked.
      const locked = Boolean(item.locked);
      const frame = locked ? '#a83a2a' : '#3a8a5a';
      const fx = sx * (RING + 2.6);
      const fz = sz * (RING + 2.6);
      const side = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
      merge.add(box(0.25, 3, 0.25), { position: [fx + side.x * 1.1, 0, fz + side.z * 1.1], color: frame }, solid);
      merge.add(box(0.25, 3, 0.25), { position: [fx - side.x * 1.1, 0, fz - side.z * 1.1], color: frame }, solid);
      merge.add(box(2.45, 0.25, 0.25), { position: [fx, 3, fz], rotationY: angle, color: frame }, solid);
      merge.add(box(2.0, 2.9, 0.08), { position: [fx, 0, fz], rotationY: angle, color: locked ? '#3a1612' : '#101418' }, solid);
      const text = locked ? `LOCKED · ${item.label ?? item.id}` : `→ ${item.label ?? item.to ?? item.id}${item.mode && item.mode !== 'walk' ? ` (${item.mode})` : ''}`;
      addLabel(text, fx, 3.7, fz, locked ? { bg: '#3a1612', ink: '#ffb0a0', border: '#a83a2a' } : { border: '#3a8a5a' });
    }
  });

  // --- Entries: just inside the exit they pair with (fromHive ↔ toHive), else on the inner ring ----------
  const loose = [];
  for (const entryId of def.entries ?? []) {
    if (anchors[entryId]) continue;
    const pair = entryId.startsWith('from') ? exits.find((e) => e.id.toLowerCase() === `to${entryId.slice(4)}`.toLowerCase()) : null;
    if (pair && anchors[pair.id]) {
      const a = anchors[pair.id];
      const k = (RING - 2.5) / RING;
      anchors[entryId] = { x: a.x * k, y: 0, z: a.z * k, heading: a.heading, radius: 1 };
    } else loose.push(entryId);
  }
  loose.forEach((entryId, i) => {
    if (entryId === 'start' && !anchors.start) {
      anchors.start = { x: 0, y: 0, z: 2, heading: Math.PI, radius: 1 };
      return;
    }
    const angle = (i + 0.5) * ((Math.PI * 2) / Math.max(1, loose.length));
    anchors[entryId] = { x: Math.sin(angle) * INNER, y: 0, z: Math.cos(angle) * INNER, heading: angle + Math.PI, radius: 1 };
  });
  for (const entryId of def.entries ?? []) {
    const a = anchors[entryId];
    addLabel(entryId, a.x, 0.5, a.z, { bg: '#202020', ink: '#9a9a9a', scale: 0.3 });
    merge.add(box(0.5, 0.03, 0.5), { position: [a.x, 0, a.z], color: '#6a6a6a' }, solid);
  }

  // --- Vantage: a high corner looking across the room ---------------------------------------------------
  const vantage = { pos: [half - 2, HEIGHT - 0.8, half - 2], look: [0, 1, 0] };
  anchors.vantage = { x: vantage.pos[0], y: vantage.pos[1], z: vantage.pos[2], heading: Math.atan2(-vantage.pos[0], -vantage.pos[2]), radius: 0 };
  addLabel('vantage', vantage.pos[0], vantage.pos[1] - 0.6, vantage.pos[2], { bg: '#202020', ink: '#9a9a9a', scale: 0.3 });

  // --- Place name, so the stub says where you are -----------------------------------------------------
  const title = `${def.name ?? def.id}${def.level != null ? ` · Level ${def.level < 0 ? '−' + Math.abs(def.level) : def.level}` : ''} · (stub room)`;
  addLabel(title, 0, HEIGHT - 1.2, -half + 0.4, { scale: 1.0 });

  group.add(merge.build());
  for (const mesh of group.children) if (mesh.isMesh) owned.push(mesh.geometry);

  // --- Light: one hemisphere light and a ceiling strip that lighting.js dims by phase ------------------
  const hemi = new THREE.HemisphereLight('#e8f0ff', pal.floor, 1.0);
  group.add(hemi);
  const stripMaterial = new THREE.MeshBasicMaterial({ color: pal.light });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, SIZE - 2), stripMaterial);
  strip.position.set(0, HEIGHT - 0.1, 0);
  group.add(strip);
  owned.push(strip.geometry, stripMaterial);

  const lanes = [{ id: 'flow', kind: 'flow', points: [[-half + 1, -3], [half - 1, -3]], width: 3, weight: 1 }];

  return {
    group,
    anchors,
    walk: { rects: [[-half + 0.6, -half + 0.6, half - 0.6, half - 0.6]], blocks, floorY: 0, ceilingY: HEIGHT - 0.2 },
    lanes,
    farLanes: [],
    lights: { hemi, points: [], stripMaterials: [stripMaterial] },
    fog: { color: pal.haze, density: 0.012 },
    far: 400,
    camera: { min: CAMERA.zoom[0], max: CAMERA.zoom[1], minPitch: CAMERA.pitchDeg[0] * DEG, maxPitch: CAMERA.pitchDeg[1] * DEG },
    vantage,
    update(dt, t, phaseInfo) {
      const wobble = Math.sin(performance.now() / 900) * 0.04;
      for (const label of labels) label.sprite.position.y = label.y + wobble;
    },
    dispose() {
      for (const thing of owned) thing.dispose();
    },
  };
}
