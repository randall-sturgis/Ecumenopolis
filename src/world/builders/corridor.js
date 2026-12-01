// Owner: P4 — the corridor builder: Tallow Row (palette ostrevane) and the Kessendine Concourse (palette kessendine).
// Contract: export function build(def, kit, rng) → PlaceView (DESIGN §11.7).
//
// Frame: the corridor runs along z, floor at y = 0, centred on x = 0. Main axis −z ("east" on Tallow Row: the
// signs count metres upward toward −z). Facades stand at x = ±width/2; the walkable strip is the floor between
// them, `walkLength` long. Past each end a recession (backdrop.js) carries the corridor out to 4 km.
import * as THREE from 'three';
import { CAMERA, TRAVEL } from '../../config.js';
import { localHour } from '../../sim/index.js';
import { box, plane, cylinder, atlasPlane, beam, MergeBuilder } from '../kit/geometry.js';
import { palette as paletteOf, panelled, vertexLambert, resistFog, signFace, strip as stripMat } from '../kit/materials.js';
import { signAtlas, belt as beltTexture, board as boardTexture, glow as glowTexture } from '../kit/textures.js';
import { StripSet } from '../kit/instancing.js';
import { corridorSection, corridorModule, recession, lightPools, shade, mixHex, glowCard } from '../backdrop.js';

const DEG = Math.PI / 180;
const FACE_LEFT_WALL = -Math.PI / 2; // heading that faces −x
const FACE_RIGHT_WALL = Math.PI / 2; // heading that faces +x

// --- Layouts -------------------------------------------------------------------------------------------
// Slots are `L<i>` / `R<i>` (left = −x, right = +x; module i counted from the +z end). Items the layout does not
// mention are placed automatically in free slots, so new hotspots in data/places.js always get somewhere to stand.
const LAYOUTS = {
  tallowRow: {
    ends: { plus: { id: 'gateWest', kind: 'checkpoint' }, minus: { kind: 'checkpoint', text: 'TALLOW ROW EAST · WARD 43 BOUNDARY', sub: "RESIDENTS' PASS REQUIRED" } },
    slots: {
      L2: { id: 'tapGallery', kind: 'tap', span: 2 },
      R3: { id: 'greyTap', kind: 'alcove' },
      L5: { id: 'washHall', kind: 'hall', glow: '#cfe6ff' },
      R6: { id: 'ragExchange', kind: 'shop' },
      L8: { id: 'toInfirmary', kind: 'door', glow: '#bff0e0' },
      R9: { id: 'sleepHall', kind: 'hall', glow: '#9fb4e8' },
      L11: { id: 'toHive', kind: 'mouth' },
      R12: { id: 'noticeBoard', kind: 'board' },
      L13: { id: 'brannoch', kind: 'shop', glow: '#ffcf80' },
      R14: { id: 'pell', kind: 'shop', glow: '#ffb060', stools: true },
      L16: { id: 'apothecary', kind: 'shop', glow: '#d8f0c0' },
      R17: { id: 'airBar', kind: 'shop', glow: '#a8e0ff' },
      L19: { id: 'provisionHall', kind: 'hall', span: 2, glow: '#ffe0b0' },
      R21: { id: 'sallowFen', kind: 'table' },
      R24: { id: 'toJunction', kind: 'ramp', span: 2 },
      L27: { id: 'gateVent', kind: 'grate' },
    },
    free: {
      bench1: { kind: 'bench', x: -6.2, z: 25 },
      bench2: { kind: 'bench', x: 6.2, z: -62 },
      corvelStool: { kind: 'stool', x: -10.3, z: 6.6 },
    },
    names: ['VOSK DRY GOODS', 'TIN & THREAD', 'QUILLAN REPAIRS', 'SOLDER · SEALS', 'LAMP CELLS', 'BROTH', 'HESK & DAUGHTER', 'PRESSED FIBRE',
      'SECOND BOOTS', 'GRAIN CAKES', 'FILTERS RE-PACKED', 'THE MENDING TABLE', 'ORRO TEA', 'CHITS CASHED', 'BLADES GROUND', 'WIRE & PIN',
      'VAT FISH', 'CORD · ROPE', 'SPECTACLES', 'DUMPLINGS', 'CLOGS', 'CELL BATTERIES', 'PAPER & INK', 'TOKENS BOUGHT', 'SPICE', 'TALLOW SOAP'],
    distancePrefix: 'TALLOW ROW',
  },
  kessendine: {
    ends: { plus: { id: 'toGate', kind: 'portal' }, minus: { id: 'interior', kind: 'glass' } },
    slots: {
      L3: { id: 'annexDesk', kind: 'desk' },
      L4: { kind: 'annex', span: 5 },
      R4: { id: 'outfitter', kind: 'shop', glow: '#f4ecd8' },
      R6: { id: 'laundryDrop', kind: 'shop', glow: '#e4f0ff', colour: '#3c5878', blade: 'LAUNDRY', fittings: 'laundry', attendant: { coat: '#d8dce4', hair: '#2a2420' } },
      R8: { id: 'teaKiosk', kind: 'shop', glow: '#ffe8c0' },
      L10: { id: 'steamCounter', kind: 'shop', glow: '#ffd8a0', colour: '#7a3a2a', stools: true, blade: 'DUMPLINGS', fittings: 'steamers', attendant: { coat: '#f0ece4', hair: '#4a3020' } },
    },
    free: {
      bench: { kind: 'bench', x: 5, z: -14 },
      carrels: { kind: 'carrels', x: -12.6, z: 10 },
    },
    names: ['HALLAM & PREE · NOTARIES', 'REGISTRY SUB-OFFICE 14', 'BINDERY', 'PENS · SEALS · WAX', 'COPY HALL', 'ARCHIVE SUPPLY', 'LEDGERS',
      'STAMPS & DIES', 'CERTIFIED TRANSLATIONS', 'MAPS & SURVEYS', 'PERIODICALS', 'LAMPS', 'ORREL TEA ROOM', 'FILING CABINETS', 'GLOVES'],
    distancePrefix: 'KESSENDINE CONCOURSE',
  },
};

/** Hours (local) a stall's glow is up, from its hotspot's `hours` (else stall hours, else always). */
function hoursKey(h) {
  return h ? `${h[0]}-${h[1]}` : 'always';
}

function isOpenAt(hours, hour) {
  if (!hours) return true;
  const [a, b] = hours;
  return a <= b ? hour >= a && hour < b : hour >= a || hour < b;
}

export function build(def, kit, rng) {
  const p = def.params ?? {};
  const P = paletteOf(p.palette ?? 'ostrevane');
  const kess = (p.palette ?? 'ostrevane') === 'kessendine';
  const S = corridorSection({ width: p.width ?? 24, height: p.height ?? 22, tiers: p.tiers ?? 3 });
  const M = p.module ?? 8;
  const nMod = Math.max(4, Math.round((p.walkLength ?? 240) / M));
  const zTop = (nMod * M) / 2;
  const half = S.half;
  const H = S.height;
  const layout = LAYOUTS[def.id] ?? (kess ? LAYOUTS.kessendine : LAYOUTS.tallowRow);

  const group = new THREE.Group();
  group.name = `place:${def.id}`;
  const owned = []; // disposed with the place
  const anchors = {};
  const blocks = [];
  const lanes = [];
  const farLanes = [];
  const signs = []; // { entry, at: { position, rotationY }, h, double }
  const pools = [];
  const updaters = [];

  // --- Materials -----------------------------------------------------------------------------------
  const lit = panelled({ seam: kess ? 1.5 : 1.2, grime: kess ? 0.12 : 0.6 });
  const flat = vertexLambert();
  const glowGroups = new Map(); // hours key → { material, hours }
  const glowFor = (hours) => {
    const key = hoursKey(hours);
    if (!glowGroups.has(key)) {
      const material = resistFog(new THREE.MeshBasicMaterial({ vertexColors: true }), 0.4);
      owned.push(material);
      glowGroups.set(key, { material, hours });
    }
    return glowGroups.get(key).material;
  };
  const glowAlways = glowFor(null);
  // People behind a counter: one lit material per opening hours, hidden while the stall is shut.
  const staffGroups = new Map(); // hours key → { material, hours }
  const staffFor = (hours) => {
    const key = hoursKey(hours);
    if (!staffGroups.has(key)) {
      const material = vertexLambert().clone();
      owned.push(material);
      staffGroups.set(key, { material, hours });
    }
    return staffGroups.get(key).material;
  };
  const stallHours = [5, 22];
  const merge = new MergeBuilder();

  // --- Layout: what stands in each slot ----------------------------------------------------------------
  const hotspots = new Map((def.hotspots ?? []).map((h) => [h.id, h]));
  const exits = new Map((def.exits ?? []).map((e) => [e.id, e]));
  const itemOf = (id) => hotspots.get(id) ?? exits.get(id) ?? null;
  const slotItems = new Map(); // `L3` → { ...spec, i, side, sx }
  const covered = new Set();
  const usedIds = new Set();
  for (const [key, spec] of Object.entries(layout.slots ?? {})) {
    if (spec.id && !itemOf(spec.id) && spec.kind !== 'annex') continue;
    const side = key[0] === 'L' ? 'left' : 'right';
    const i = Number(key.slice(1));
    if (i >= nMod) continue;
    const span = Math.min(spec.span ?? 1, nMod - i);
    slotItems.set(key, { ...spec, i, side, sx: side === 'left' ? -1 : 1, span });
    for (let k = 0; k < span; k++) covered.add(`${key[0]}${i + k}`);
    if (spec.id) usedIds.add(spec.id);
  }
  const free = { ...(layout.free ?? {}) };
  for (const id of Object.keys(free)) {
    if (!itemOf(id)) delete free[id];
    else usedIds.add(id);
  }
  for (const end of Object.values(layout.ends ?? {})) if (end?.id && itemOf(end.id)) usedIds.add(end.id);
  // Anything left over gets the next free slot, alternating sides from the middle outward.
  const leftovers = [...hotspots.values(), ...exits.values()].filter((it) => !usedIds.has(it.id));
  const order = [];
  for (let d = 0; d < nMod; d++) {
    const i = Math.floor(nMod / 2) + (d % 2 ? -1 : 1) * Math.ceil(d / 2);
    if (i >= 1 && i < nMod - 1) order.push(`R${i}`, `L${i}`);
  }
  for (const it of leftovers) {
    const key = order.find((k) => !covered.has(k));
    if (!key) break;
    covered.add(key);
    const side = key[0] === 'L' ? 'left' : 'right';
    const kind = exits.has(it.id) ? (it.locked ? 'grate' : 'door') : it.actions?.length ? 'shop' : 'blank';
    slotItems.set(key, { id: it.id, kind, i: Number(key.slice(1)), side, sx: side === 'left' ? -1 : 1, span: 1 });
  }

  const zOf = (i) => zTop - i * M; // a module's +z edge (z0); it spans z0 … z0 − M
  const names = [...(layout.names ?? [])];
  const nextName = () => (names.length ? names.splice(Math.floor(rng() * names.length), 1)[0] : 'STALL');

  // --- Anchors helpers -------------------------------------------------------------------------------
  const standOff = 1.75; // how far in front of a wall face the player stands
  const wallAnchor = (id, sx, z, { radius = 1.8, off = standOff } = {}) => {
    anchors[id] = { x: sx * (half - off), y: 0, z, heading: sx < 0 ? FACE_LEFT_WALL : FACE_RIGHT_WALL, radius };
  };

  const addSign = (text, { sub, at, h = 0.7, double = false, style = {} }) => {
    signs.push({ entry: { text, sub, bg: P.sign, ink: P.ink, border: kess ? P.accent : null, height: 72, ...style }, at, h, double });
  };
  /** Face the sign band of a slot with text. */
  const bandSign = (it, text, opts = {}) => {
    const zc = zOf(it.i) - (it.span * M) / 2;
    addSign(text, { at: { position: [it.sx * (half - 0.26), S.shopHeight + 0.65, zc], rotationY: -it.sx * Math.PI / 2 }, h: 0.66, ...opts });
  };
  /** A blade sign standing out from the wall, readable along the corridor. */
  const bladeSign = (it, text, opts = {}) => {
    const z = zOf(it.i) - 0.4;
    addSign(text, { at: { position: [it.sx * (half - 1.5), S.shopHeight + 2.0, z], rotationY: 0 }, h: 0.55, double: true, ...opts });
    merge.add(box(0.05, 0.05, 1.6), { position: [it.sx * (half - 0.8), S.shopHeight + 2.4, z], rotationY: Math.PI / 2, color: P.metal }, flat);
  };

  // --- The modules -------------------------------------------------------------------------------------
  for (let i = 0; i < nMod; i++) {
    const z0 = zOf(i);
    corridorModule(merge, { section: S, module: M, palette: P, lit, glow: glowAlways, rng, detail: 2, z0, sides: [], litFraction: 0.5 });
    for (const side of ['left', 'right']) {
      const owner = [...slotItems.values()].find((it) => it.side === side && i >= it.i && i < it.i + it.span);
      let shop;
      if (owner) {
        const first = owner.i === i;
        shop = specialShop(owner, first);
      } else {
        const colour = P.shops[Math.floor(rng() * P.shops.length)];
        const shutter = rng() < (kess ? 0.08 : 0.22);
        shop = { kind: shutter ? 'shutter' : 'shop', colour, glow: rng() < 0.78 ? P.glow : P.cool, dim: 0.38 + rng() * 0.3 };
        const it = { i, sx: side === 'left' ? -1 : 1, span: 1 };
        bandSign(it, nextName(), { style: { bg: shade(colour, 0.45).getStyle(), ink: P.ink } });
        if (!shutter) pools.push({ x: it.sx * (half - 1.6), z: z0 - M / 2, w: M - 2, d: 3.4, color: shop.glow });
      }
      corridorModule(merge, {
        section: S, module: M, palette: P, lit, glow: glowAlways, shopGlow: glowFor(shop.hours === undefined ? stallHours : shop.hours), rng, detail: 2, z0, sides: [side], shell: false,
        shopFor: () => shop, litFraction: kess ? 0.65 : 0.55, laundry: kess ? 0 : 0.35, cloths: kess ? 0 : 0.14,
      });
      // Pillars are solid.
      const sx = side === 'left' ? -1 : 1;
      if (shop.pillar !== false) blocks.push(rectOf(sx * (half - 0.95), z0 - 0.5, sx * half, z0 + 0.5));
    }
  }
  // Enamel plates on the pillars: the sector talking to itself.
  const plates = kess
    ? ['QUIET PLEASE · RECORDS IN USE', 'PERMITS MUST BE SHOWN ON REQUEST', 'KESSENDINE THANKS YOU FOR YOUR PUNCTUALITY', 'NO HAWKING · NO LOITERING', 'ANNEX HOURS 08:00–16:00']
    : ['CARTRIDGES · 3 cr · APOTHECARY ↓', 'KEEP YOUR TALLY CARD ON YOU', 'MASKS ADVISED AT RUSH', 'AIR LEVY IS PAID WITH RENT', 'WARD 41 MUTUAL AID · ASK AT PELL\'S', 'NO SLEEPING ON THE BELT', 'REPORT DRIPS · IT IS YOUR WATER', 'SHIFT CHANGE 06:30 · 14:30 · 22:30'];
  for (let i = 2; i < nMod; i += 3) {
    for (const sx of [-1, 1]) {
      const text = plates[(i + (sx > 0 ? 1 : 0)) % plates.length];
      // On the face of the first gallery's parapet, where a long plate fits.
      addSign(text, { at: { position: [sx * (half - S.galleryDepth - 0.08), (S.galleries[0] ?? 6) + 0.5, zOf(i) - M / 2], rotationY: -sx * Math.PI / 2 }, h: 0.3, style: { bg: kess ? '#e8ecf4' : '#e8dcb8', ink: kess ? '#1f2a44' : '#3a2418', border: kess ? '#2b3a5c' : '#7a3a20', height: 56 } });
    }
  }

  // The last pillar line at the −z end.
  for (const sx of [-1, 1]) merge.add(box(0.9, H, 0.9), { position: [sx * (half - 0.45), 0, -zTop], color: shade(P.wall, 0.85) }, lit);

  /** The shop spec corridorModule uses for a special slot, plus its own geometry, anchor and signs. */
  function specialShop(it, first) {
    const item = it.id ? itemOf(it.id) : null;
    const hours = item?.hours ?? null;
    const colour = it.colour ?? P.shops[(it.i * 3 + (it.sx > 0 ? 1 : 0)) % P.shops.length];
    const zc = zOf(it.i) - (it.span * M) / 2;
    const sx = it.sx;
    const label = (item?.label ?? it.id ?? '').toUpperCase();
    switch (it.kind) {
      case 'shop': {
        if (first) {
          wallAnchor(it.id, sx, zc);
          bandSign(it, label, { style: { bg: shade(colour, 0.4).getStyle(), border: P.accent }, sub: hours ? `OPEN ${pad(hours[0])}:00–${pad(hours[1])}:00` : undefined });
          bladeSign(it, it.blade ?? label, { style: { bg: P.sign } });
          pools.push({ x: sx * (half - 1.8), z: zc, w: M - 1.5, d: 4.2, color: it.glow ?? P.glow });
          if (it.fittings === 'laundry') laundryFittings(sx, zc, M - 1.4);
          if (it.fittings === 'steamers') steamerFittings(sx, zc, M - 1.4, hours ?? stallHours);
          // The attendant is there while the stall is open and goes home when it shuts.
          if (it.attendant) attendant(sx, zc + (it.fittings === 'laundry' ? 1.2 : -0.8), it.attendant, staffFor(hours ?? stallHours));
          if (it.stools) {
            for (let k = 0; k < 4; k++) {
              const z = zc - 2.4 + k * 1.6;
              merge.add(cylinder(0.22, 0.18, 0.72, 8), { position: [sx * (half - 1.25), 0, z], color: P.metal }, flat);
              merge.add(cylinder(0.26, 0.26, 0.08, 10), { position: [sx * (half - 1.25), 0.72, z], color: shade(colour, 0.7) }, flat);
            }
          }
          if (it.stools && it.fittings !== 'steamers') {
            // Steam over the noodle pots (the steam counter makes its own, over the baskets).
            const steam = glowCard({ color: '#fff4e0', size: 1.2, opacity: 0.18 });
            steam.position.set(sx * (half + 0.5), 2.6, zc);
            steam.rotation.y = -sx * Math.PI / 2;
            group.add(steam);
            updaters.push((dt, t, now) => {
              steam.position.y = 2.6 + Math.sin(now * 0.9) * 0.15;
              steam.scale.setScalar(1 + Math.sin(now * 1.3) * 0.12);
            });
          }
        }
        return { kind: 'shop', colour, glow: it.glow ?? P.glow, dim: 0.85, hours: hours ?? stallHours, width: M - 1.4, shelves: it.fittings !== 'laundry' };
      }
      case 'tap': {
        // A long recess of brass taps over a trough, with a tally reader; it spans `span` modules.
        if (first) {
          const len = it.span * M - 1.4;
          wallAnchor(it.id, sx, zc + 1.5, { radius: 2.4 });
          const recessX = sx * (half + 0.7);
          merge.add(box(1.1, 0.8, len), { position: [sx * (half + 0.1), 0, zc], color: shade(P.metal, 0.7) }, lit); // trough
          merge.add(box(1.0, 0.06, len - 0.2), { position: [sx * (half + 0.1), 0.72, zc], color: '#3a5a66' }, flat); // water
          const taps = Math.floor(len / 1.1);
          for (let k = 0; k < taps; k++) {
            const z = zc - len / 2 + 0.55 + k * 1.1;
            merge.add(cylinder(0.05, 0.05, 0.9, 6), { position: [recessX, 1.0, z], color: '#b08a40' }, flat);
            merge.add(box(0.4, 0.06, 0.06), { position: [recessX - sx * 0.2, 1.85, z], color: '#b08a40' }, flat);
            merge.add(box(0.06, 0.18, 0.06), { position: [recessX - sx * 0.38, 1.7, z], color: '#b08a40' }, flat);
            // A tally reader with a little green light per tap.
            merge.add(box(0.05, 0.12, 0.12), { position: [recessX + sx * 0.05, 2.15, z + 0.3], color: '#6aff9a' }, glowAlways);
          }
          // Pipes along the back wall.
          for (const y of [2.6, 2.9]) merge.add(cylinder(0.08, 0.08, len, 6), { position: [sx * (half + 1.15), y, zc], rotation: [Math.PI / 2, 0, 0], color: shade(P.metal, 0.9) }, flat);
          bandSign(it, 'TAP GALLERY', { sub: 'TALLY ALLOWANCE 4 L · RECYCLED · PURIFY BEFORE DRINKING', style: { bg: '#1e3a44', ink: '#d8f0ff', border: '#6ab0c8' } });
          bladeSign(it, 'WATER', { style: { bg: '#1e3a44', ink: '#d8f0ff' } });
          pools.push({ x: sx * (half - 1.8), z: zc, w: len, d: 4.5, color: '#bfe6ff' });
          // Queue lane: from the taps back along the wall (front first).
          lanes.push({ id: it.id, kind: 'queue', points: [[sx * (half - 1.4), zc - len / 2 + 1], [sx * (half - 1.4), zc + len / 2 - 0.5], [sx * (half - 3.2), zc + len / 2 + 2], [sx * (half - 3.2), zc + len / 2 + 12]], width: 0.8, weight: 1, slots: 22 });
        }
        return { kind: 'shop', colour: '#2a4a54', glow: '#9fc8d8', dim: 0.24, counter: false, awning: false, width: M - 0.7, hours: null };
      }
      case 'alcove': {
        // The Lowdrain alcove: a narrow grimy niche with one dripping standpipe and a hand-lettered card.
        if (first) {
          wallAnchor(it.id, sx, zc, { radius: 1.6 });
          const x = sx * (half + 0.8);
          merge.add(cylinder(0.09, 0.09, 2.4, 6), { position: [x, 0, zc], color: '#5a5a4a' }, flat);
          merge.add(box(0.5, 0.08, 0.08), { position: [x - sx * 0.25, 1.4, zc], color: '#5a5a4a' }, flat);
          merge.add(box(0.9, 0.3, 0.9), { position: [x - sx * 0.2, 0, zc], color: '#2c2a24' }, flat); // drain basin
          merge.add(box(0.7, 0.04, 0.7), { position: [x - sx * 0.2, 0.28, zc], color: '#3a4a3a' }, flat);
          bandSign(it, 'LOWDRAIN', { sub: 'GREY WATER · NOT FOR DRINKING', style: { bg: '#2a2620', ink: '#c8c0a0' } });
          // A drip.
          const drip = new THREE.Mesh(box(0.025, 0.06, 0.025), glowAlways);
          drip.material = new THREE.MeshBasicMaterial({ color: '#9ab8c0' });
          owned.push(drip.material);
          group.add(drip);
          updaters.push((dt, t, now) => {
            const f = (now * 0.8) % 1;
            drip.position.set(x - sx * 0.45, 1.36 - f * f * 1.1, zc);
          });
        }
        return { kind: 'shop', colour: '#3a3830', glow: '#6a7a70', dim: 0.35, counter: false, awning: false, width: 2.6, hours: null };
      }
      case 'hall': {
        if (first) {
          const len = it.span * M;
          wallAnchor(it.id, sx, zc, { radius: 2.2 });
          bandSign(it, label, { sub: hours ? `${pad(hours[0])}:00–${pad(hours[1])}:00` : 'ALWAYS OPEN', style: { bg: shade(colour, 0.35).getStyle(), border: P.accent, height: 80 } });
          bladeSign(it, label);
          pools.push({ x: sx * (half - 2), z: zc, w: len - 1, d: 5, color: it.glow ?? P.glow });
          // Rails for the queue, and the lane itself.
          if (it.id === 'provisionHall' || it.id === 'washHall' || it.id === 'sleepHall') {
            const qx = sx * (half - 2.6);
            const zA = zc + len / 2 - 1;
            const zB = zc + len / 2 + (it.id === 'provisionHall' ? 18 : 8);
            for (const ox of [-0.55, 0.55]) {
              merge.add(beam([qx + ox, 0.95, zA], [qx + ox, 0.95, zA + (zB - zA) * 0.6], 0.05), { position: [0, 0, 0], color: P.metal }, flat);
              for (let z = zA; z <= zA + (zB - zA) * 0.6; z += 2) merge.add(cylinder(0.04, 0.05, 0.95, 6), { position: [qx + ox, 0, z], color: P.metal }, flat);
            }
            lanes.push({ id: it.id, kind: 'queue', points: [[sx * (half - 1.3), zc], [qx, zA], [qx, zB]], width: 0.8, weight: 1, slots: it.id === 'provisionHall' ? 30 : 12 });
          }
        }
        return { kind: 'shop', colour, glow: it.glow ?? P.glow, dim: 0.8, counter: false, awning: false, hours: hours ?? null, width: M - 0.4, pillar: first || it.span === 1 };
      }
      case 'door': {
        // An exit through a lit doorway (the infirmary).
        if (first) {
          wallAnchor(it.id, sx, zc, { radius: 1.8 });
          bandSign(it, label, { sub: item?.locked ? undefined : `${item?.minutes ?? 1} MIN`, style: { bg: '#1c3a34', ink: '#d8fff0', border: '#6ad0b0' } });
          bladeSign(it, label, { style: { bg: '#1c3a34', ink: '#d8fff0' } });
          pools.push({ x: sx * (half - 1.8), z: zc, w: 3, d: 4, color: it.glow ?? '#bff0e0' });
          // Door frame inside the recess: two leaves, half open.
          for (const dz of [-1.0, 1.0]) merge.add(box(0.06, 2.6, 1.2), { position: [sx * (half + 0.4), 0, zc + dz * 1.4], rotationY: dz * 0.5, color: '#8aa8a0' }, flat);
        }
        return { kind: 'shop', colour: '#2a4a44', glow: it.glow ?? '#bff0e0', dim: 0.9, counter: false, awning: false, hours: null, width: 4.2 };
      }
      case 'mouth': {
        // The way into Hive 12: a tall arch with the hive's number over it.
        if (first) {
          wallAnchor(it.id, sx, zc, { radius: 2.4, off: 1.2 });
          const w = M - 1.6;
          const tall = S.shopHeight - 0.05;
          // Tunnel walls receding into the dark, lit at intervals.
          for (let d = 0; d < 6; d++) {
            const x = sx * (half + 0.5 + d * 2);
            merge.add(box(2, 0.3, w), { position: [x, -0.3, zc], color: shade(P.floor, 0.85 - d * 0.08) }, lit);
            merge.add(box(2, 0.3, w + 0.6), { position: [x, tall, zc], color: shade(P.wall, 0.5 - d * 0.05) }, lit);
            for (const ez of [zc + w / 2, zc - w / 2]) merge.add(box(2, tall, 0.3), { position: [x, 0, ez], color: shade(P.wall, 0.8 - d * 0.1) }, lit);
            merge.add(box(0.6, 0.06, 0.25), { position: [x, tall - 0.05, zc], color: shade(P.glow, 0.9 - d * 0.1) }, glowAlways);
          }
          merge.add(plane(w, tall), { position: [sx * (half + 12), tall / 2, zc], rotationY: -sx * Math.PI / 2, color: shade(P.glow, 0.25) }, glowAlways);
          // Arch frame.
          merge.add(box(0.5, 0.8, w + 1.2), { position: [sx * (half - 0.05), tall, zc], color: P.trim }, lit);
          for (const ez of [zc + w / 2 + 0.3, zc - w / 2 - 0.3]) merge.add(box(0.5, tall, 0.6), { position: [sx * (half - 0.05), 0, ez], color: P.trim }, lit);
          addSign('HIVE 12', { sub: 'CELLS 4000–4999 · STEWARD', at: { position: [sx * (half - 0.32), tall + 0.85, zc], rotationY: -sx * Math.PI / 2 }, h: 0.75, style: { bg: P.sign, border: P.accent, height: 80 } });
          bladeSign(it, '← HIVE 12');
          pools.push({ x: sx * (half - 1.2), z: zc, w: 4, d: 4, color: P.glow });
        }
        return { kind: 'open', colour, pillar: true };
      }
      case 'board': {
        if (first) {
          wallAnchor(it.id, sx, zc, { radius: 1.8 });
          const tex = boardTexture(
            ['WATER CUT · LEVEL −62 WEST · TRIDAY 02–05', 'ROOM: 1 BUNK, SHARE, QUIET MAN · ASK PELL', 'LOST: GREY CAT, ANSWERS TO NOTHING', 'CLASSES: CLERICAL CERT · EXCHANGE', 'MEND · DARN · TURN COLLARS · 4417-J', 'DICE AT PELL\'S · RESTDAY · NO CREDIT', 'THANK YOU TO WHOEVER RETURNED MY FLASK'],
            { bg: '#2a241c', ink: '#e8dcc0', width: 512, lineHeight: 34, title: 'ROW NOTICES' },
          );
          owned.push(tex);
          const mat = signFace(tex, { fogResist: 0.1 });
          owned.push(mat);
          const boardMesh = new THREE.Mesh(plane(3.2, 3.2 / tex.userData.aspect), mat);
          boardMesh.position.set(sx * (half - 0.08), 2.2, zc);
          boardMesh.rotation.y = -sx * Math.PI / 2;
          group.add(boardMesh);
          owned.push(boardMesh.geometry);
          merge.add(box(0.1, 3.2 / tex.userData.aspect + 0.3, 3.5), { position: [sx * (half - 0.02), 2.2 - (3.2 / tex.userData.aspect + 0.3) / 2, zc], color: '#4a3a28' }, flat);
          // Scraps of paper pinned around it.
          for (let k = 0; k < 9; k++) {
            merge.add(box(0.02, 0.2 + rng() * 0.15, 0.15 + rng() * 0.1), { position: [sx * (half - 0.04), 1.0 + rng() * 2.5, zc + (rng() < 0.5 ? -1 : 1) * (1.9 + rng() * 0.8)], color: rng() < 0.5 ? '#d8d0b8' : '#c8b890' }, flat);
          }
        }
        return { kind: 'blank', colour };
      }
      case 'table': {
        // Sallow Fen's table: a folding table under a little lamp, a ledger, two chairs.
        if (first) {
          const tx = sx * (half - 2.1);
          wallAnchor(it.id, sx, zc, { radius: 1.8, off: 3.4 });
          merge.add(box(1.0, 0.75, 1.6), { position: [tx, 0, zc], color: '#3a2a22' }, flat);
          merge.add(box(0.5, 0.05, 0.7), { position: [tx, 0.75, zc], color: '#d8ccb0' }, flat);
          merge.add(box(0.5, 0.45, 0.5), { position: [tx + sx * 0.8, 0, zc], color: '#2a2420' }, flat);
          merge.add(box(0.06, 1.6, 0.06), { position: [tx + sx * 0.45, 0, zc + 0.7], color: P.metal }, flat);
          merge.add(box(0.3, 0.15, 0.3), { position: [tx + sx * 0.3, 1.6, zc + 0.7], color: '#ffd090' }, glowAlways);
          blocks.push(rectOf(tx - 0.6, zc - 0.9, tx + 0.6, zc + 0.9));
          pools.push({ x: tx, z: zc, w: 3, d: 3, color: '#ffc070' });
          addSign('LOANS · SMALL SUMS · SAME DAY', { at: { position: [sx * (half - 0.26), S.shopHeight + 0.65, zc], rotationY: -sx * Math.PI / 2 }, h: 0.5, style: { bg: '#3a1e1a', ink: '#f0c8a0' } });
        }
        return { kind: 'shutter', colour: '#3a2a24' };
      }
      case 'ramp': {
        // The ramp down to Cantle Junction: an opening in the wall where the floor slopes away into a lit tunnel.
        if (first) {
          const len = it.span * M;
          wallAnchor(it.id, sx, zc, { radius: 2.6, off: 1.3 });
          const w = len - 2;
          for (let d = 0; d < 10; d++) {
            const x = sx * (half + 1 + d * 2);
            const y = -d * 0.6;
            merge.add(box(2.05, 0.3, w), { position: [x, y - 0.3, zc], color: shade(P.floor, 0.95 - d * 0.06) }, lit);
            merge.add(box(2.05, 0.4, w + 0.8), { position: [x, y + S.shopHeight, zc], color: shade(P.wall, 0.5 - d * 0.03) }, lit);
            for (const ez of [zc + w / 2, zc - w / 2]) merge.add(box(2.05, S.shopHeight + 0.3, 0.4), { position: [x, y, ez], color: shade(P.wall, 0.75 - d * 0.05) }, lit);
            merge.add(box(1.6, 0.06, 0.3), { position: [x, y + S.shopHeight - 0.1, zc], color: shade(P.light, 0.9 - d * 0.06) }, glowAlways);
            // Handrails.
            for (const ez of [zc + w / 2 - 0.3, zc - w / 2 + 0.3]) merge.add(box(2.05, 0.06, 0.06), { position: [x, y + 0.95, ez], color: P.metal }, flat);
          }
          merge.add(plane(w, 6), { position: [sx * (half + 21), -3, zc], rotationY: -sx * Math.PI / 2, color: shade(P.light, 0.35) }, glowAlways);
          addSign('CANTLE JUNCTION ↓', { sub: 'RING LINE · RAMP 180 m · LEVEL −60', at: { position: [sx * (half - 0.05), S.shopHeight + 0.75, zc], rotationY: -sx * Math.PI / 2 }, h: 0.9, style: { bg: '#1a2a3a', ink: '#e0ecff', border: '#5a8ac8', height: 80 } });
          bladeSign({ ...it, i: it.i }, 'RING LINE ↓', { style: { bg: '#1a2a3a', ink: '#e0ecff' } });
          pools.push({ x: sx * (half - 1), z: zc, w: w, d: 4, color: '#cfe0ff' });
        }
        return { kind: 'open', colour, pillar: first };
      }
      case 'grate': {
        // A locked gate: heavy bars across a recess, hazard paint, a sign that says why.
        if (first) {
          wallAnchor(it.id, sx, zc, { radius: 2.0 });
          const w = M - 2;
          for (let k = 0; k <= 14; k++) merge.add(box(0.08, S.shopHeight, 0.08), { position: [sx * (half + 0.05), 0, zc - w / 2 + (k * w) / 14], color: '#4a4a44' }, flat);
          for (const y of [1.0, 2.6]) merge.add(box(0.1, 0.12, w), { position: [sx * (half + 0.05), y, zc], color: '#4a4a44' }, flat);
          for (let k = 0; k < 8; k++) merge.add(box(0.05, 0.4, w / 8), { position: [sx * (half - 0.02), 0, zc - w / 2 + (k + 0.5) * (w / 8)], color: k % 2 ? '#1a1a1a' : '#d8a020' }, flat);
          // Beyond the bars: a stair going down into red light.
          for (let d = 0; d < 6; d++) merge.add(box(1.0, 0.3, w - 1), { position: [sx * (half + 1.6 + d), -d * 0.5 - 0.3, zc], color: shade(P.floor, 0.6 - d * 0.07) }, lit);
          merge.add(plane(w - 1, 4), { position: [sx * (half + 7.5), 0, zc], rotationY: -sx * Math.PI / 2, color: '#5a1a10' }, glowAlways);
          const reason = item?.locked ?? 'NO PUBLIC ACCESS';
          addSign(reason.split('·')[0].trim(), { sub: reason.split('·').slice(1).join('·').trim(), at: { position: [sx * (half - 0.26), S.shopHeight + 0.65, zc], rotationY: -sx * Math.PI / 2 }, h: 0.7, style: { bg: '#3a1210', ink: '#ffd0b0', border: '#d8a020', height: 80 } });
        }
        return { kind: 'open', colour: '#2a2a28', pillar: true };
      }
      case 'desk': {
        // The Records Annex desk: a long pale counter in a recess, with a brass plate.
        if (first) {
          wallAnchor(it.id, sx, zc, { radius: 2.0 });
          bandSign(it, 'RECORDS ANNEX', { sub: 'ENQUIRIES · APPOINTMENTS · CLERKS REPORT HERE', style: { bg: P.banner, ink: '#e8eefc', border: '#c8a050', height: 80 } });
          pools.push({ x: sx * (half - 1.8), z: zc, w: M - 2, d: 4, color: '#f0f4ff' });
        }
        return { kind: 'shop', colour: '#c8c4b8', glow: '#f4f6ff', dim: 0.9, hours: null, width: M - 1.2 };
      }
      case 'annex': {
        // A tall glass frontage onto the records cascade.
        if (first) buildAnnex(it);
        return { kind: 'open', colour, pillar: true };
      }
      default:
        if (first && it.id) wallAnchor(it.id, sx, zc);
        if (first && it.id) bandSign(it, label);
        return { kind: 'shutter', colour };
    }
  }

  // --- Stall fittings (merged: no draw calls of their own) ---------------------------------------------
  /** Someone behind the counter: a coat, shoulders and a head, facing the corridor. */
  // `material` is the stall's staff material (staffFor), hidden outside the stall's hours.
  function attendant(sx, z, { coat = '#d8d4cc', hair = '#2a2420', skin = '#b88a68' } = {}, material = flat) {
    const x = sx * (half + 0.85);
    merge.add(cylinder(0.2, 0.24, 0.8, 8), { position: [x, 0.62, z], color: coat }, material); // torso above the counter's hidden legs
    merge.add(box(0.26, 0.12, 0.56), { position: [x, 1.38, z], color: coat }, material); // shoulders
    merge.add(cylinder(0.06, 0.07, 0.1, 6), { position: [x, 1.48, z], color: skin }, material); // neck
    merge.add(cylinder(0.11, 0.1, 0.24, 8), { position: [x, 1.56, z], color: skin }, material); // head
    merge.add(cylinder(0.115, 0.115, 0.07, 8), { position: [x + sx * 0.01, 1.78, z], color: hair }, material);
    for (const dz of [-0.3, 0.3]) merge.add(box(0.1, 0.5, 0.1), { position: [x, 0.92, z + dz], color: coat }, material); // arms
  }

  /** The laundry drop: a rail of garments in paper at the back, a press, parcels and a ticket board. */
  function laundryFittings(sx, zc, w) {
    const back = sx * (half + 1.05);
    merge.add(cylinder(0.025, 0.025, w - 1.2, 6), { position: [back, 2.35, zc - (w - 1.2) / 2], rotation: [Math.PI / 2, 0, 0], color: P.metal }, flat);
    const papers = ['#d6cfbf', '#cbc3b0', '#ddd6c6'];
    const inside = ['#26324f', '#5c5f63', '#26324f', '#7d6f5e', '#8a4b2c'];
    const n = Math.floor((w - 1.6) / 0.42);
    for (let k = 0; k < n; k++) {
      const z = zc - (w - 1.6) / 2 + 0.2 + k * 0.42;
      merge.add(box(0.03, 0.12, 0.03), { position: [back, 2.23, z], color: P.metal }, flat); // hanger hook
      merge.add(box(0.07, 0.95, 0.36), { position: [back, 1.28, z], color: papers[k % papers.length] }, flat); // the paper cover
      merge.add(box(0.075, 0.18, 0.2), { position: [back, 2.06, z], color: inside[k % inside.length] }, flat); // a collar showing at the top
    }
    // The press: a padded board and a hinged lid, at one end of the recess.
    const px = sx * (half + 0.95);
    merge.add(box(0.5, 0.9, 0.7), { position: [px, 0, zc + w / 2 - 0.7], color: shade(P.metal, 0.8) }, flat);
    merge.add(box(0.46, 0.1, 0.66), { position: [px, 0.9, zc + w / 2 - 0.7], color: '#d8d0c0' }, flat);
    merge.add(box(0.44, 0.08, 0.62), { position: [px, 1.08, zc + w / 2 - 0.7], rotation: [0, 0, -sx * 0.5], color: shade(P.metal, 1.1) }, flat);
    // Parcels on the counter, tied with string, waiting to be collected.
    for (let k = 0; k < 4; k++) {
      const z = zc - 2.6 + k * 0.62;
      merge.add(box(0.4, 0.12 + (k % 2) * 0.05, 0.48), { position: [sx * (half + 0.12), 1.11, z], color: papers[(k + 1) % papers.length] }, flat);
      merge.add(box(0.41, 0.02, 0.03), { position: [sx * (half + 0.12), 1.2 + (k % 2) * 0.05, z], color: '#8a6a4a' }, flat);
    }
    // The ticket board on the cheek: rows of small white stubs.
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
      merge.add(box(0.02, 0.1, 0.07), { position: [sx * (half + 0.08), 1.5 + r * 0.16, zc - w / 2 + 0.3 + c * 0.11], color: (r + c) % 3 ? '#f4f2ea' : '#c8d8f0' }, flat);
    }
  }

  /** The steam counter: stacks of steamer baskets and a pot, behind the stools, and steam off them while it is open. */
  function steamerFittings(sx, zc, w, hours) {
    const x = sx * (half + 0.12);
    for (const [k, z] of [[0, zc + 1.6], [1, zc + 2.4], [2, zc + 3.0]]) {
      const n = 3 + (k % 2);
      for (let j = 0; j < n; j++) merge.add(cylinder(0.22, 0.22, 0.11, 10), { position: [x, 1.11 + j * 0.115, z], color: j % 2 ? '#b8946a' : '#c8a478' }, flat);
      merge.add(cylinder(0.2, 0.23, 0.07, 10), { position: [x, 1.11 + n * 0.115, z], color: '#8a6a48' }, flat); // lid
    }
    // A stock pot on a ring at the back, and the menu card above it.
    const back = sx * (half + 0.95);
    merge.add(cylinder(0.28, 0.28, 0.12, 10), { position: [back, 0.9, zc + 2.2], color: '#2a2a2c' }, flat);
    merge.add(cylinder(0.26, 0.24, 0.5, 10), { position: [back, 1.02, zc + 2.2], color: '#9a9a98' }, flat);
    merge.add(box(0.04, 0.5, 1.4), { position: [sx * (half + 1.17), 1.9, zc - 0.4], color: '#f0e6cc' }, flat);
    for (let r = 0; r < 4; r++) merge.add(box(0.045, 0.035, 0.9 - (r % 2) * 0.3), { position: [sx * (half + 1.16), 2.28 - r * 0.1, zc - 0.5], color: '#5a2a1a' }, flat);
    // Steam. Pell's additive warm card adds light, and against Kessendine's pale, brightly lit stalls there is no
    // light left to add: it vanishes. This is a normally blended, slightly cool haze over the baskets instead,
    // which reads against cream the way real steam does against a lit window. None when the counter shuts.
    const schedule = def.lightSchedule ?? 'ostrevane';
    const steamMat = new THREE.MeshBasicMaterial({
      color: '#c4ccd6', map: glowTexture(), transparent: true, opacity: 0.85, depthWrite: false, fog: false,
    });
    owned.push(steamMat);
    const puffs = [zc + 1.6, zc + 2.7].map((z, k) => {
      const card = new THREE.Mesh(plane(1.8, 1.3), steamMat);
      card.name = 'steam';
      card.renderOrder = 2;
      card.rotation.y = -sx * Math.PI / 2;
      card.position.set(sx * (half + 0.15), 1.95, z);
      group.add(card);
      return { card, k };
    });
    updaters.push((dt, t, now) => {
      const open = isOpenAt(hours, localHour(t ?? 0, schedule));
      for (const { card, k } of puffs) {
        card.visible = open;
        if (!open) continue;
        card.position.y = 2.05 + Math.sin(now * 0.9 + k * 2.1) * 0.14;
        card.scale.setScalar(1 + Math.sin(now * 1.3 + k * 1.7) * 0.15);
      }
    });
  }

  // --- Kessendine's annex: the records cascade behind glass --------------------------------------------
  function buildAnnex(it) {
    const sx = it.sx;
    const len = it.span * M;
    const zc = zOf(it.i) - len / 2;
    const gh = S.galleries[1] ?? S.galleries[0] ?? 12;
    // Glass and mullions.
    const glassMat = new THREE.MeshBasicMaterial({ color: '#cfe0f0', transparent: true, opacity: 0.12, depthWrite: false });
    owned.push(glassMat);
    const glass = new THREE.Mesh(plane(len, gh), glassMat);
    glass.position.set(sx * (half + 0.05), gh / 2, zc);
    glass.rotation.y = -sx * Math.PI / 2;
    owned.push(glass.geometry);
    glass.renderOrder = 5;
    group.add(glass);
    for (let k = 0; k <= it.span * 2; k++) merge.add(box(0.12, gh, 0.12), { position: [sx * half, 0, zOf(it.i) - (k * len) / (it.span * 2)], color: P.trim }, flat);
    for (const y of [3.2, gh * 0.55, gh - 0.1]) merge.add(box(0.14, 0.14, len), { position: [sx * half, y, zc], color: P.trim }, flat);
    // The cascade: aisles of stacks running away from the glass, each rank a step lower than the last, so from
    // the concourse you look down a terraced hall of shelving into the haze. Instanced, lamp-lit.
    const stackMerge = new MergeBuilder();
    const stackMat = vertexLambert();
    const SL = 5.6; // stack length (away from the glass)
    const SH = 11;
    stackMerge.add(box(SL, SH, 1.1), { position: [0, 0, 0], color: '#6a5c4c' }, stackMat);
    for (let y = 0.9; y < SH; y += 1.05) stackMerge.add(box(SL + 0.04, 0.06, 1.14), { position: [0, y, 0], color: '#8a7a64' }, stackMat);
    stackMerge.add(box(0.1, SH, 1.16), { position: [-SL / 2, 0, 0], color: '#3a3430' }, stackMat);
    stackMerge.add(box(0.12, 0.35, 0.5), { position: [-SL / 2 - 0.05, SH - 1.2, 0], color: '#f0e6cc' }, stackMat); // the end label
    const stackGeom = stackMerge.buildGeometries().get(stackMat);
    owned.push(stackGeom);
    const ranks = 26;
    const aisles = Math.round((len + 40) / 2.6);
    const stacks = new kit.instancing.InstancedBatch(stackGeom, stackMat, ranks * aisles);
    let n = 0;
    const lampPools = [];
    const haze = new THREE.Color(P.haze);
    for (let r = 0; r < ranks; r++) {
      const x = sx * (half + 4.5 + SL / 2 + r * (SL + 1.4));
      const base = 0.6 - SH - r * 1.5;
      const k = Math.min(1, r / ranks);
      const tint = new THREE.Color(1, 1, 1).lerp(haze.clone().multiplyScalar(1.6), k * 0.75);
      for (let c = 0; c < aisles; c++) {
        const z = zc + (c - (aisles - 1) / 2) * 2.6;
        stacks.set(n++, x, base, z, sx > 0 ? 0 : Math.PI, 1, tint);
      }
      lampPools.push({ x, y: base + SH + 0.1, z: zc, w: SL * 0.7, d: aisles * 2.6, color: '#ffe8b8' });
      // The rank's floor, a step down from the last.
      merge.add(box(SL + 1.4, 0.4, aisles * 2.6 + 2), { position: [x, base - 0.4, zc], color: shade('#7a7068', 1 - k * 0.5) }, flat);
    }
    stacks.count = n;
    stacks.commit();
    stacks.mesh.name = 'annex:stacks';
    owned.push(stacks);
    group.add(stacks.mesh);
    const lamps = lightPools(lampPools, { opacity: 0.3 });
    group.add(lamps.mesh);
    owned.push(lamps);
    // The drop behind the glass: a sill and a retaining wall going down; the hall's ceiling and side walls.
    merge.add(box(4.5, 0.4, len), { position: [sx * (half + 2.25), -0.4, zc], color: '#c8c4b8' }, flat);
    merge.add(box(0.4, 14, len + 40), { position: [sx * (half + 4.5), -14, zc], color: '#8a867c' }, flat);
    const hallLen = ranks * (SL + 1.4) + 10;
    const hallW = aisles * 2.6 + 4;
    const hallX = sx * (half + 4.5 + hallLen / 2);
    merge.add(box(hallLen, 0.5, hallW), { position: [hallX, gh + 3, zc], color: '#6a6660' }, flat);
    for (const ez of [zc - hallW / 2, zc + hallW / 2]) merge.add(box(hallLen, gh + 3 + 70, 0.5), { position: [hallX, -70, ez], color: '#4a4844' }, flat);
    for (let r = 0; r < ranks; r += 2) {
      const x = sx * (half + 4.5 + SL / 2 + r * (SL + 1.4));
      merge.add(box(0.4, 0.1, hallW - 2), { position: [x, gh + 2.9, zc], color: '#fff6e0' }, glowAlways);
    }
    const far = glowCard({ color: '#dce6ff', size: 90, opacity: 0.22 });
    far.position.set(sx * (half + 4.5 + ranks * (SL + 1.4)), -40, zc);
    far.rotation.y = -sx * Math.PI / 2;
    group.add(far);
    addSign('RECORDS CASCADE', { sub: 'ANNEX STAFF ONLY BEYOND THIS GLASS', at: { position: [sx * (half - 0.1), gh + 0.6, zc], rotationY: -sx * Math.PI / 2 }, h: 1.0, style: { bg: P.banner, ink: '#e8eefc', border: '#c8a050', height: 80 } });
  }

  // --- Ends ----------------------------------------------------------------------------------------------
  const ends = layout.ends ?? {};
  const endRecession = { plus: true, minus: true };
  for (const [which, spec] of Object.entries(ends)) {
    if (!spec) continue;
    const zs = which === 'plus' ? 1 : -1;
    const zEnd = zs * zTop;
    const item = spec.id ? itemOf(spec.id) : null;
    if (spec.id && !item) continue;
    const face = zs > 0 ? 0 : Math.PI; // heading facing the end
    if (spec.kind === 'checkpoint' || spec.kind === 'cordon') {
      // Turnstiles and a booth across the corridor: people with passes go through; you do not.
      const z = zEnd - zs * 1.5;
      for (let x = -half + 1.5; x <= half - 1.5; x += 1.6) {
        if (Math.abs(x) < 2.2 && p.slidewalk) continue;
        merge.add(box(0.25, 1.05, 0.9), { position: [x, 0, z], color: P.metal }, flat);
        merge.add(box(0.7, 0.05, 0.05), { position: [x + 0.45, 0.95, z], color: '#d8a020' }, flat);
      }
      // A gantry over the line, carrying the sign.
      merge.add(box(S.width - 1, 0.35, 0.35), { position: [0, 5.0, z], color: shade(P.metal, 0.8) }, flat);
      for (const x of [-(half - 0.8), half - 0.8]) merge.add(box(0.3, 5.0, 0.3), { position: [x, 0, z], color: shade(P.metal, 0.8) }, flat);
      for (let x = -half + 2; x < half - 1; x += 3) merge.add(box(0.6, 0.12, 0.2), { position: [x, 4.85, z - zs * 0.2], color: '#ffb040' }, glowAlways);
      // A booth on one side.
      merge.add(box(2.4, 2.6, 2.0), { position: [half - 3, 0, z + zs * 1.4], color: shade(P.wall, 0.8) }, lit);
      merge.add(box(2.0, 0.8, 0.05), { position: [half - 3, 1.3, z + zs * 0.38], color: shade(P.glow, 0.7) }, glowAlways);
      if (spec.kind === 'cordon') merge.add(box(S.width - 2, 1.0, 0.2), { position: [0, 0, z], color: '#8a6a20' }, flat);
      const reason = item?.locked ?? `${spec.text ?? ''} · ${spec.sub ?? ''}`;
      const parts = reason.split('·').map((s) => s.trim()).filter(Boolean);
      addSign(parts.slice(0, 2).join(' · '), { sub: parts.slice(2).join(' · ') || undefined, at: { position: [0, 4.15, z - zs * 0.2], rotationY: zs > 0 ? Math.PI : 0 }, h: 1.1, style: { bg: '#3a1612', ink: '#ffd8b8', border: '#d8a020', height: 90 } });
      if (spec.id) anchors[spec.id] = { x: 0, y: 0, z: zEnd - zs * 3.4, heading: face, radius: 2.6 };
    } else if (spec.kind === 'portal') {
      // A wall across the end with a lit portal: the way back.
      endRecession[which] = false;
      merge.add(box(S.width + 2, H, 0.8), { position: [0, 0, zEnd + zs * 0.4], color: P.wall }, lit);
      const pw = 8;
      merge.add(plane(pw, 5), { position: [0, 2.5, zEnd - zs * 0.05], rotationY: zs > 0 ? Math.PI : 0, color: shade(P.light, 0.6) }, glowAlways);
      merge.add(box(pw + 1, 0.8, 1.2), { position: [0, 5, zEnd], color: P.trim }, lit);
      for (const x of [-pw / 2 - 0.3, pw / 2 + 0.3]) merge.add(box(0.6, 5, 1.2), { position: [x, 0, zEnd], color: P.trim }, lit);
      addSign((item?.label ?? 'EXIT').toUpperCase(), { sub: 'KESSENDINE GATE · RING LINE', at: { position: [0, 6.2, zEnd - zs * 0.62], rotationY: zs > 0 ? Math.PI : 0 }, h: 1.0, style: { bg: P.banner, ink: '#e8eefc', border: '#c8a050', height: 80 } });
      // A great clock-face of the sector over the portal.
      if (spec.id) anchors[spec.id] = { x: 0, y: 0, z: zEnd - zs * 2.2, heading: face, radius: 2.4 };
      pools.push({ x: 0, z: zEnd - zs * 3, w: 9, d: 6, color: P.light });
    } else if (spec.kind === 'glass') {
      // A glass screen across the concourse: the residents' promenade beyond.
      const glassMat = new THREE.MeshBasicMaterial({ color: '#dce8f4', transparent: true, opacity: 0.14, depthWrite: false });
      owned.push(glassMat);
      const glass = new THREE.Mesh(plane(S.width, S.galleries[0] ?? 7), glassMat);
      glass.position.set(0, (S.galleries[0] ?? 7) / 2, zEnd);
      glass.rotation.y = zs > 0 ? Math.PI : 0;
      glass.renderOrder = 5;
      owned.push(glass.geometry);
      group.add(glass);
      for (let x = -half; x <= half + 0.01; x += S.width / 8) merge.add(box(0.12, S.galleries[0] ?? 7, 0.12), { position: [x, 0, zEnd], color: P.trim }, flat);
      merge.add(box(S.width, 0.2, 0.2), { position: [0, 2.8, zEnd], color: P.trim }, flat);
      merge.add(box(4, 2.7, 0.08), { position: [0, 0, zEnd], color: '#3a4a6a' }, flat); // the doors
      const reason = item?.locked ?? 'RESIDENTS ONLY';
      const parts = reason.split('·').map((s) => s.trim());
      addSign(parts[0], { sub: parts.slice(1).join(' · ') || undefined, at: { position: [0, 3.6, zEnd - zs * 0.05], rotationY: zs > 0 ? Math.PI : 0 }, h: 0.9, style: { bg: P.banner, ink: '#e8eefc', border: '#c8a050', height: 80 } });
      if (spec.id) anchors[spec.id] = { x: 0, y: 0, z: zEnd - zs * 2.4, heading: face, radius: 2.4 };
    }
  }

  // --- Free-standing things ----------------------------------------------------------------------------
  for (const [id, spec] of Object.entries(free)) {
    const { x, z } = spec;
    const sxs = Math.sign(x) || 1;
    switch (spec.kind) {
      case 'bench': {
        // A long bench, back to the slidewalk, facing the nearer wall.
        merge.add(box(0.6, 0.45, 3.2), { position: [x, 0, z], color: kess ? '#8a7a60' : '#5a4a38' }, flat);
        merge.add(box(0.1, 0.5, 3.2), { position: [x - sxs * 0.3, 0.45, z], color: kess ? '#8a7a60' : '#4a3a2c' }, flat);
        for (const dz of [-1.3, 1.3]) merge.add(box(0.5, 0.45, 0.1), { position: [x, 0, z + dz], color: P.metal }, flat);
        blocks.push(rectOf(x - 0.35, z - 1.65, x + 0.35, z + 1.65));
        anchors[id] = { x: x + sxs * 0.95, y: 0, z, heading: sxs > 0 ? FACE_LEFT_WALL : FACE_RIGHT_WALL, radius: 1.8 };
        if (kess) for (const dz of [-2.6, 2.6]) plantBox(x, z + dz);
        lanes.push({ id: `${id}:sit`, kind: 'loiter', points: [[x, z - 0.9], [x, z + 0.9]], width: 0.4, weight: 0.5, slots: 2, pose: 'sit', heading: sxs > 0 ? Math.PI / 2 : -Math.PI / 2 });
        break;
      }
      case 'stool': {
        // Corvel's stool against a pillar, a crate for a table, a tin cup.
        merge.add(cylinder(0.2, 0.22, 0.55, 8), { position: [x, 0, z], color: '#5a4030' }, flat);
        merge.add(box(0.5, 0.5, 0.5), { position: [x - sxs * 0.1, 0, z - 0.8], color: '#6a5038' }, flat);
        merge.add(cylinder(0.05, 0.04, 0.1, 6), { position: [x - sxs * 0.1, 0.5, z - 0.8], color: '#9a9a90' }, flat);
        blocks.push(rectOf(x - 0.25, z - 1.1, x + 0.25, z + 0.25));
        anchors[id] = { x: x - sxs * 1.25, y: 0, z, heading: sxs < 0 ? FACE_LEFT_WALL : FACE_RIGHT_WALL, radius: 1.6 };
        break;
      }
      case 'carrels': {
        // Clerks' carrels in a row before the annex glass: desks with low partitions and green lamps.
        for (let k = 0; k < 6; k++) {
          const cz = z - 7.5 + k * 3;
          merge.add(box(0.8, 0.75, 1.4), { position: [x - 0.3, 0, cz], color: '#6a5a48' }, flat);
          merge.add(box(0.06, 1.3, 1.4), { position: [x - 0.7, 0, cz], color: '#4a5a6a' }, flat);
          merge.add(box(0.9, 1.1, 0.05), { position: [x - 0.3, 0, cz + 0.72], color: '#4a5a6a' }, flat);
          merge.add(box(0.15, 0.12, 0.25), { position: [x - 0.45, 1.05, cz - 0.3], color: '#7affb0' }, glowAlways);
          merge.add(cylinder(0.22, 0.22, 0.45, 8), { position: [x + 0.45, 0, cz], color: '#3a3a44' }, flat);
        }
        blocks.push(rectOf(x - 0.75, z - 8.3, x + 0.15, z + 8.3));
        anchors[id] = { x: x + 1.0, y: 0, z: z + 1.5, heading: FACE_LEFT_WALL, radius: 1.6 };
        pools.push({ x: x - 0.3, z, w: 2.5, d: 18, color: '#e8f0ff' });
        break;
      }
      default:
        anchors[id] = { x, y: 0, z, heading: 0, radius: 1.8 };
    }
  }

  function plantBox(x, z) {
    merge.add(box(1.2, 0.7, 1.2), { position: [x, 0, z], color: '#d8d4c8' }, flat);
    merge.add(box(1.0, 0.1, 1.0), { position: [x, 0.65, z], color: '#3a3024' }, flat);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      merge.add(cylinder(0.02, 0.18 + rng() * 0.1, 0.7 + rng() * 0.6, 5), { position: [x + Math.sin(a) * 0.25, 0.7, z + Math.cos(a) * 0.25], color: k % 2 ? '#4a7a3a' : '#5a8a44' }, flat);
    }
    blocks.push(rectOf(x - 0.65, z - 0.65, x + 0.65, z + 0.65));
  }

  // --- The slidewalk (or Kessendine's planted median) ---------------------------------------------------
  const slide = p.slidewalk ? { width: p.slidewalk.width ?? TRAVEL.slidewalkWidth, speed: p.slidewalk.speedMul ?? TRAVEL.slidewalkMul } : null;
  let beltTex = null;
  const slidewalks = [];
  if (slide) {
    const reach = zTop + 600; // the belt runs on into the recessions
    beltTex = beltTexture().clone();
    beltTex.needsUpdate = true;
    beltTex.repeat.set(1, (reach * 2) / 2);
    owned.push(beltTex);
    const beltMat = new THREE.MeshLambertMaterial({ map: beltTex });
    owned.push(beltMat);
    const beltMesh = new THREE.Mesh(new THREE.PlaneGeometry(slide.width, reach * 2).rotateX(-Math.PI / 2), beltMat);
    beltMesh.position.y = 0.06;
    beltMesh.name = 'slidewalk';
    owned.push(beltMesh.geometry);
    group.add(beltMesh);
    for (const ex of [-1, 1]) {
      merge.add(box(0.3, 0.1, reach * 2), { position: [ex * (slide.width / 2 + 0.15), 0, 0], color: '#a8862a' }, flat);
      merge.add(box(0.08, 0.02, reach * 2), { position: [ex * (slide.width / 2 + 0.15), 0.1, 0], color: '#3a3020' }, flat);
    }
    const zs = zTop - 6;
    slidewalks.push({ rect: [-slide.width / 2, -zs, slide.width / 2, zs], dir: [0, -1], speed: slide.speed });
    const beltSpeed = 1.6 * slide.speed; // PLAYER.walkSpeed × multiplier, so the belt and the feet agree
    updaters.push((dt) => {
      beltTex.offset.y -= (dt * beltSpeed) / 2;
    });
    // Arrow markers painted at intervals.
    for (let z = zTop - 10; z > -zTop; z -= 24) merge.add(box(0.5, 0.012, 1.2), { position: [-slide.width / 2 - 0.9, 0, z], color: '#a8862a' }, flat);
  } else if (p.plantBoxes) {
    for (let z = zTop - 12; z > -zTop + 8; z -= 15) {
      plantBox(0, z);
      // A lamp standard beside each planter.
      merge.add(cylinder(0.08, 0.1, 4.2, 6), { position: [0, 0.7, z - 1.2], color: P.trim }, flat);
      merge.add(cylinder(0.35, 0.25, 0.3, 10), { position: [0, 4.9, z - 1.2], color: '#fff4dc' }, glowAlways);
      blocks.push(rectOf(-0.2, z - 1.4, 0.2, z - 1.0));
      pools.push({ x: 0, z: z - 1.2, w: 5, d: 5, color: '#fff0d0' });
    }
  }

  // --- Kessendine banners ------------------------------------------------------------------------------
  if (kess) {
    for (let i = 1; i < nMod; i += 2) {
      for (const sx of [-1, 1]) {
        const z = zOf(i);
        const top = (S.galleries[S.galleries.length - 1] ?? 13) + 3;
        merge.add(box(0.05, 6.5, 1.6), { position: [sx * (half - 1.0), top - 6.5, z], color: P.banner }, flat);
        merge.add(box(0.06, 0.2, 1.7), { position: [sx * (half - 1.0), top - 0.1, z], color: '#c8a050' }, flat);
        merge.add(box(0.07, 0.8, 0.8), { position: [sx * (half - 1.0), top - 3.2, z], rotation: [Math.PI / 4, 0, 0], color: '#c8a050' }, flat);
      }
    }
  }

  // --- Ceiling: strips over the walkable segment, and the grille with feet on the level above -----------
  const stripGeom = box(0.5, 0.08, 1);
  const rows = kess ? [-0.28, 0, 0.28] : [-0.18, 0.18];
  const strips = new StripSet(stripGeom, P.light, nMod * rows.length, { intensity: kess ? 1.5 : 1.25, fogResist: 0.5, nightColor: P.night });
  let sn = 0;
  for (let i = 0; i < nMod; i++) {
    for (const r of rows) {
      strips.set(sn, r * S.width, H - 2.6, zOf(i) - M / 2, 0, [1, 1, M * 0.72]);
      strips.setIndex(sn, i);
      sn++;
    }
  }
  strips.count = sn;
  strips.commit();
  strips.mesh.name = 'strips';
  owned.push(strips);
  group.add(strips.mesh);
  // Hangers.
  for (let i = 0; i < nMod; i++) for (const r of rows) merge.add(box(0.04, 2.0, 0.04), { position: [r * S.width, H - 2.55, zOf(i) - M / 2], color: P.metal }, flat);

  const grilleUniforms = { uTime: { value: 0 }, uBack: { value: new THREE.Color(P.light).multiplyScalar(0.8) }, uBusy: { value: 0.6 } };
  if (!kess) {
    const grilleMat = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.FrontSide });
    grilleMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, grilleUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vGW; uniform float uTime; uniform vec3 uBack; uniform float uBusy;
          float gh(float n) { return fract(sin(n) * 43758.5453); }
          float feet(vec2 p) {
            float lane = floor(p.x / 0.9);
            float h = gh(lane * 12.9898 + 1.7);
            float dir = h > 0.5 ? 1.0 : -1.0;
            float speed = 1.1 + h * 0.7;
            float spacing = mix(26.0, 7.0, uBusy) + h * 9.0;
            float zz = p.y + dir * uTime * speed;
            float cell = floor(zz / spacing);
            float local = mod(zz, spacing) - spacing * 0.5;
            float occupied = step(1.0 - uBusy * 0.9, gh(cell * 78.233 + lane * 3.1));
            float stride = sin(uTime * speed * 3.4 + cell * 2.0);
            float fx = fract(p.x / 0.9) - 0.5;
            float a = smoothstep(0.32, 0.12, length(vec2((fx + 0.13) * 2.4, (local - stride * 0.3) * 3.2)));
            float b = smoothstep(0.32, 0.12, length(vec2((fx - 0.13) * 2.4, (local + stride * 0.3) * 3.2)));
            return occupied * max(a, b);
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec2 g = abs(fract(vGW.xz / vec2(0.3, 0.3)) - 0.5);
            float bar = step(0.36, max(g.x, g.y));
            float shadow = feet(vGW.xz);
            diffuseColor.rgb = mix(uBack * (1.0 - 0.85 * shadow), vec3(0.06), bar);
          }`);
    };
    grilleMat.customProgramCacheKey = () => 'p4grille';
    owned.push(grilleMat);
    const grilleLen = zTop * 2 + 400;
    const grille = new THREE.Mesh(new THREE.PlaneGeometry(4.8, grilleLen).rotateX(Math.PI / 2), grilleMat);
    grille.position.set(0, H - 0.32, 0);
    grille.name = 'grille';
    owned.push(grille.geometry);
    group.add(grille);
    updaters.push((dt, t, now, density) => {
      grilleUniforms.uTime.value = now;
      grilleUniforms.uBusy.value = 0.25 + 0.7 * density;
    });
    // Its frame.
    for (const ex of [-2.5, 2.5]) merge.add(box(0.2, 0.35, grilleLen), { position: [ex, H - 0.5, 0], color: shade(P.metal, 0.6) }, flat);
  }

  // --- Distance signs over the middle, counting metres -------------------------------------------------
  const signStart = p.signStart ?? (kess ? 3600 : 14200);
  const metresAt = (z) => signStart + (zTop - z);
  for (let z = zTop - 20; z >= -zTop + 10; z -= 40) {
    const text = `${layout.distancePrefix ?? def.name.toUpperCase()} · ${Math.round(metresAt(z)).toLocaleString('en-US')} m`;
    const y = kess ? 9 : 9.5;
    addSign(text, { at: { position: [0, y, z], rotationY: 0 }, h: 0.9, double: true, style: { bg: P.sign, ink: P.ink, border: P.accent, height: 80 } });
    merge.add(box(0.05, H - y - 1.4, 0.05), { position: [-1.6, y + 0.45, z], color: P.metal }, flat);
    merge.add(box(0.05, H - y - 1.4, 0.05), { position: [1.6, y + 0.45, z], color: P.metal }, flat);
  }
  // Wayfinding: the far places you will not walk to.
  const way = kess
    ? [['RING LINE · KESSENDINE GATE ↑', 'RESIDENTS\' PROMENADE ↓'], ['RECORDS ANNEX ←', 'ARCHIVE TOWER 6.4 KM ↓']]
    : [['WARD 41 · 0.2 KM ↑', 'NINTH CROSSWAY 2.1 KM ↓'], ['HIVE 12 ← · INFIRMARY ←', 'CANTLE JUNCTION ↓ · RING LINE'], ['WARD 43 · 4.4 KM ↓', 'TALLOW ROW WEST ↑ 14.2 KM']];
  way.forEach((pair, k) => {
    const z = zTop - 46 - k * (kess ? 50 : 80);
    addSign(pair[0], { at: { position: [0, 12.2, z], rotationY: Math.PI }, h: 0.75, style: { bg: '#1a2a3a', ink: '#e0ecff', border: '#5a8ac8' } });
    addSign(pair[1], { at: { position: [0, 12.2, z - 0.06], rotationY: 0 }, h: 0.75, style: { bg: '#1a2a3a', ink: '#e0ecff', border: '#5a8ac8' } });
  });
  if (def.id === 'tallowRow' || (!kess && p.signStart)) {
    // The hive's population sign, which Hollis polishes on Restdays, has a cousin out here.
    addSign('OSTREVANE SECTOR · LEVEL −62', { sub: 'MIND THE BELT · KEEP RIGHT · NO HAWKING ON THE SLIDEWALK', at: { position: [0, 15.5, zTop - 30], rotationY: 0 }, h: 1.1, double: true, style: { bg: P.sign, border: P.accent, height: 90 } });
  }

  // --- Recessions past both ends -------------------------------------------------------------------------
  const recessions = [];
  for (const [which, zs] of [['plus', 1], ['minus', -1]]) {
    if (!endRecession[which]) continue;
    const rec = recession({
      palette: P, width: S.width, height: H, tiers: S.tiers, module: M, seed: (zs > 0 ? 11 : 23) + def.id.length,
      from: [0, 0, zs * zTop], dir: [0, zs], length: p.recession ?? 4000, litFraction: kess ? 0.5 : 0.45,
      signs: { prefix: layout.distancePrefix ?? def.name.toUpperCase(), start: zs > 0 ? signStart : metresAt(-zTop), sign: zs > 0 ? -1 : 1, step: 200, until: 1400 },
      glow: kess ? '#eef4ff' : '#ffd9a0',
    });
    group.add(rec);
    recessions.push(rec);
  }

  // --- Light pools -------------------------------------------------------------------------------------
  for (let i = 0; i < nMod; i++) for (const r of rows) pools.push({ x: r * S.width, z: zOf(i) - M / 2, w: 3.5, d: M * 0.9, color: shade(P.light, 0.35).getStyle() });
  const poolBatch = lightPools(pools, { opacity: kess ? 0.32 : 0.42 });
  owned.push(poolBatch);
  group.add(poolBatch.mesh);

  // --- Signs: one atlas, one mesh --------------------------------------------------------------------
  {
    const { texture, rects } = signAtlas(signs.map((s) => s.entry), { width: 2048 });
    owned.push(texture);
    const mat = signFace(texture, { fogResist: 0.3 });
    owned.push(mat);
    const signMerge = new MergeBuilder();
    signs.forEach((s, k) => {
      const rect = rects[k];
      const g = atlasPlane(s.h * rect.aspect, s.h, rect);
      const [x, y, z] = s.at.position;
      signMerge.add(g, { position: [x, y, z], rotationY: s.at.rotationY }, mat);
      if (s.double) signMerge.add(g, { position: [x - Math.sin(s.at.rotationY) * 0.04, y, z - Math.cos(s.at.rotationY) * 0.04], rotationY: s.at.rotationY + Math.PI }, mat);
      // A backing board a little larger than the face.
      g.dispose();
    });
    const signGroup = signMerge.build();
    signGroup.children.forEach((m) => {
      m.name = 'signs';
      owned.push(m.geometry);
    });
    group.add(signGroup);
  }

  // --- Merge the architecture ----------------------------------------------------------------------------
  const built = merge.build();
  built.children.forEach((m) => {
    m.name = m.material === lit ? 'architecture' : m.material === flat ? 'fittings' : 'glows';
    owned.push(m.geometry);
  });
  group.add(built);

  // --- Light ----------------------------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight('#e8f0ff', mixHex(P.floor, P.light, 0.35), 1.0);
  group.add(hemi);
  const points = [];
  const lamp = (x, y, z, color, intensity) => {
    const light = new THREE.PointLight(color, intensity, 22, 1.2);
    light.position.set(x, y, z);
    group.add(light);
    points.push(light);
  };
  for (const id of kess ? ['annexDesk', 'teaKiosk'] : ['pell', 'tapGallery', 'provisionHall']) {
    const a = anchors[id];
    if (a) lamp(a.x + Math.sin(a.heading) * 0.6, 3.4, a.z, id === 'tapGallery' ? '#bfe0ff' : '#ffc080', kess ? 6 : 9);
  }

  // --- Entries: just inside the exit they pair with; `start` in the middle -----------------------------
  for (const entryId of def.entries ?? []) {
    if (anchors[entryId]) continue;
    const pair = entryId.startsWith('from') ? [...exits.values()].find((e) => e.id.toLowerCase() === `to${entryId.slice(4)}`.toLowerCase()) : null;
    const a = pair ? anchors[pair.id] : null;
    if (a) {
      // Step out from the exit toward the middle, facing away from it.
      const toward = Math.abs(a.x) > half - 4 ? [-Math.sign(a.x) * 2.2, 0] : [0, -Math.sign(a.z) * 2.2];
      anchors[entryId] = { x: a.x + toward[0], y: 0, z: a.z + toward[1], heading: a.heading + Math.PI, radius: 1 };
    } else anchors[entryId] = { x: -4, y: 0, z: 0, heading: Math.PI, radius: 1 };
  }
  if (!anchors.start) anchors.start = { x: -4, y: 0, z: 0, heading: Math.PI, radius: 1 };

  // --- Walk -----------------------------------------------------------------------------------------------
  const wz = zTop - 2.2;
  const rects = [[-(half - 0.8), -wz, half - 0.8, wz]];
  const walk = { rects, blocks, floorY: 0, ceilingY: (S.galleries[0] ?? 6) + 8, slidewalks };

  // --- Lanes ----------------------------------------------------------------------------------------------
  const flowXs = slide ? [-8.2, -5.4, -3.0, 3.0, 5.4, 8.2] : [-9, -6, -3, 3, 6, 9];
  const flowReach = zTop + 60; // agents come from and leave into the recession
  flowXs.forEach((x, k) => {
    lanes.push({ id: `flow${k}`, kind: 'flow', points: [[x, flowReach], [x + (k % 2 ? 0.6 : -0.6), 0], [x, -flowReach]], width: 1.6, weight: Math.abs(x) < 4 ? 1.2 : 1 });
  });
  if (slide) lanes.push({ id: 'slidewalk', kind: 'flow', points: [[0, flowReach], [0, -flowReach]], width: slide.width * 0.8, weight: 0.8, speed: slide.speed, oneWay: true });
  // Loiter: by stalls, against pillars, under the board.
  const loiter = [];
  for (const [id, a] of Object.entries(anchors)) {
    if (!hotspots.has(id) || lanes.some((l) => l.id === id)) continue;
    loiter.push([a.x - Math.sin(a.heading) * 0.2 + (rng() - 0.5) * 2, a.z + (rng() < 0.5 ? -1 : 1) * (1.6 + rng() * 1.5)]);
  }
  for (let i = 1; i < nMod; i += 3) for (const sx of [-1, 1]) loiter.push([sx * (half - 1.5), zOf(i) + 0.9]);
  lanes.push({ id: 'loiter', kind: 'loiter', points: loiter, width: 0.6, weight: 0.6 });
  // Queue lanes for counters that queue, when the layout did not already make one.
  for (const id of ['brannoch', 'pell', 'airBar', 'apothecary', 'annexDesk', 'teaKiosk', 'outfitter', 'laundryDrop', 'steamCounter']) {
    const a = anchors[id];
    if (!a || lanes.some((l) => l.id === id)) continue;
    const sx = Math.sign(a.x) || 1;
    lanes.push({ id, kind: 'queue', points: [[sx * (half - 1.5), a.z], [sx * (half - 2.4), a.z + 1.2], [sx * (half - 2.4), a.z + 7]], width: 0.7, weight: 1, slots: 7 });
  }

  // Far lanes: the upper galleries (people on them), and the floor out into the recession both ways.
  const farTotal = def.crowd?.far ?? 2000;
  const farSpecs = [];
  for (const gy of S.galleries) for (const sx of [-1, 1]) farSpecs.push({ from: [sx * (half - 1.1), gy, zTop + 300], to: [sx * (half - 1.1), gy, -zTop - 300], width: 1.0, share: 0.6 });
  for (const zs of endRecession.plus ? [1] : []) for (const x of [-7, -3, 3, 7]) farSpecs.push({ from: [x, 0, zs * (zTop + 8)], to: [x, 0, zs * (zTop + 1800)], width: 2.4, share: 1.2 });
  for (const zs of endRecession.minus ? [-1] : []) for (const x of [-7, -3, 3, 7]) farSpecs.push({ from: [x, 0, zs * (zTop + 8)], to: [x, 0, zs * (zTop + 1800)], width: 2.4, share: 1.2 });
  const shares = farSpecs.reduce((s, f) => s + f.share, 0) || 1;
  for (const f of farSpecs) farLanes.push({ from: f.from, to: f.to, width: f.width, count: Math.round((farTotal * f.share) / shares) });
  // Riders on the belt, carried off into the haze (one way, at the belt's speed).
  if (slide) farLanes.push({ from: [0, 0.06, zTop + 600], to: [0, 0.06, -zTop - 600], width: slide.width * 0.7, count: Math.round(farTotal * 0.04), speed: 1.6 * slide.speed, oneWay: true });

  // --- Vantage: up on the second gallery, looking down the row into the haze ----------------------------
  const vy = (S.galleries[1] ?? S.galleries[0] ?? 8) + 1.7;
  // Leaning out past the parapet, so both facades run away into the haze.
  const vantage = { pos: [half - S.galleryDepth - 1.3, vy, zTop * 0.5], look: [-1.5, 3.2, -zTop - 320] };
  anchors.vantage = { x: vantage.pos[0], y: vantage.pos[1], z: vantage.pos[2], heading: Math.PI, radius: 0 };

  // NPC spots: beside the hotspot they keep (behind their counters).
  const npcSpot = (npcId, id, back = 2.6) => {
    const a = anchors[id];
    if (!a) return;
    anchors[`npc:${npcId}`] = { x: a.x + Math.sin(a.heading) * back, y: 0, z: a.z + 0.4, heading: a.heading + Math.PI, radius: 1.2 };
  };
  if (anchors.brannoch) npcSpot('brannoch', 'brannoch', 2.4);
  if (anchors.pell) npcSpot('pell', 'pell', 2.4);
  if (anchors.sallowFen) npcSpot('fen', 'sallowFen', 2.2);
  if (anchors.corvelStool) {
    const a = anchors.corvelStool;
    anchors['npc:corvel'] = { x: a.x + Math.sin(a.heading) * 1.25, y: 0, z: a.z, heading: a.heading + Math.PI, radius: 1.2 };
  }

  // --- Update ---------------------------------------------------------------------------------------------
  const schedule = def.lightSchedule ?? 'ostrevane';
  let clock = 0;
  let lastHourCheck = -1;
  const curveDensity = (h) => {
    const c = [[0, 0.3], [3, 0.15], [5, 0.4], [5.75, 1], [7, 1], [9, 0.6], [13, 0.6], [14, 1], [15, 1], [17, 0.8], [21, 0.8], [22, 1], [23, 1], [24, 0.3]];
    for (let k = 1; k < c.length; k++) if (h <= c[k][0]) return c[k - 1][1] + ((c[k][1] - c[k - 1][1]) * (h - c[k - 1][0])) / (c[k][0] - c[k - 1][0]);
    return 0.3;
  };
  return {
    group,
    anchors,
    walk,
    lanes,
    farLanes,
    lights: { hemi, points, stripMaterials: [strips.material, ...recessions.flatMap((r) => r.userData.stripMaterials)], hemiScale: kess ? 2.7 : 3.6, waveReach: 4200 },
    fog: { color: P.haze, density: kess ? 0.0008 : 0.00085 }, // §7.4: about 90% at 1.8 km (bad air thickens it further)
    far: 4200,
    camera: { min: CAMERA.zoom[0], max: CAMERA.zoom[1], minPitch: CAMERA.pitchDeg[0] * DEG, maxPitch: CAMERA.pitchDeg[1] * DEG },
    vantage,
    update(dt, t, phaseInfo) {
      clock += dt;
      const hour = localHour(t ?? 0, schedule);
      const density = curveDensity(hour);
      for (const fn of updaters) fn(dt, t, clock, density);
      if (Math.abs(hour - lastHourCheck) > 0.02) {
        lastHourCheck = hour;
        // Stalls glow while they are open; shut ones keep a night-light.
        for (const { material, hours } of glowGroups.values()) {
          const open = isOpenAt(hours, hour);
          material.color.setScalar(open ? 1 : 0.035); // linear: about a fifth as bright on screen
        }
        for (const { material, hours } of staffGroups.values()) material.visible = isOpenAt(hours, hour);
      }
    },
    onLight(light) {
      // The grille's backlight follows the level above's panels (the same sector clock).
      grilleUniforms.uBack.value.set(P.light).multiplyScalar(0.12 + 0.7 * light.panels);
    },
    dispose() {
      for (const thing of owned) thing.dispose?.();
      for (const rec of recessions) rec.userData.dispose();
    },
  };
}

function rectOf(x0, z0, x1, z1) {
  return [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
}

function pad(n) {
  return String(n).padStart(2, '0');
}

export { LAYOUTS };
