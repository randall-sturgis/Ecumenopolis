// Owner: P6 — Cantle Junction, Ring Line, Level −60 (§7.2.5): a cavern 300 m long, 50 m wide and 30 m tall.
// The walkable platform is 120 × 18 m. Beside it: the express car's trench and the three expressway belts
// (5, 15, 40 km/h); above, two other lines cross on bridges with cars every 20–40 s; at each end the line runs on
// into tunnel recessions. On the back: the 140-stop departure board, the kiosk, the ramp to Tallow Row and the
// freight lift to the Sump.
// Contract: export function build(def, kit, rng) → PlaceView (DESIGN §11.7).
//
// Frame: floor y = 0 on the platform; the line runs along z (−z is "down the line", toward the higher stops);
// x runs across the cavern from the back wall (−18) over the platform (−9.4 … 9.2), the trench (9.2 … 13.6),
// the belts (14 … 22.8) and the far gallery to the far wall (32).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAMERA } from '../../config.js';
import { RING_STOPS, SECTORS } from '../../data/sectors.js';

const DEG = Math.PI / 180;
const HALF_LEN = 150; // cavern runs z −150 … 150
const HEIGHT = 30;
const BACK = -18;
const FAR = 32;
const EDGE = 9.2; // platform edge
const TRENCH = [9.2, 13.6];
const TRACK_X = 11.4;
const BELTS = [
  { x0: 14.0, x1: 16.8 },
  { x0: 17.0, x1: 19.8 },
  { x0: 20.0, x1: 22.8 },
];
const WALK = [-9.4, -59.5, 8.7, 59.5];
const MEZZ_Y = 6;
const RAMP_Z = [44, 54];
const GATE_Z = { rideExchange: 30, rideWorks: 10, rideTerraces: -10, rideKessendine: -30 };
const KIOSK_Z = 18;
const BENCH_Z = -18;
const FREIGHT_Z = -50;

// --- The departure board (pure: tested) -------------------------------------------------------------------

/**
 * The 140 rows of the destination board: [{ stop, name, right, lit, here }]. Lit rows are the stops you can
 * ride to from here (with their fare and minutes) and this one; the rest show a fare or why not.
 */
export function departureRows(def, stops = RING_STOPS) {
  const exits = def?.exits ?? [];
  const extra = Object.fromEntries((def?.board ?? []).map((b) => [b.label.toLowerCase(), b.reason]));
  return stops.map((s) => {
    const exit = exits.find((e) => e.stop === s.stop && e.to && e.mode === 'express');
    const here = s.placeId === def?.id || (s.stop === 1 && def?.id === 'junction');
    const override = extra[String(s.name).toLowerCase()];
    let right;
    if (here) right = 'YOU ARE HERE';
    else if (exit) right = `${exit.fare ?? 1} cr · ${exit.minutes} min`;
    else right = override ?? s.note ?? (s.fare != null ? `${Number(s.fare).toFixed(1)} cr` : 'PERMIT');
    return { stop: s.stop, name: String(s.name).toUpperCase(), right: String(right).toUpperCase(), lit: Boolean(here || exit), here };
  });
}

function drawBoard(rows, { width = 2048, height = 1024, cols = 4, title = 'RING LINE · DEPARTURES FROM CANTLE JUNCTION' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  g.fillStyle = '#0d0c0a';
  g.fillRect(0, 0, width, height);
  const mono = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
  const head = 56;
  g.fillStyle = '#e8b04a';
  g.font = `600 34px ${mono}`;
  g.textBaseline = 'middle';
  g.fillText(title, 24, head / 2 + 4);
  g.fillStyle = '#7a6a4a';
  g.font = `22px ${mono}`;
  g.textAlign = 'right';
  g.fillText(`${rows.length} STOPS · ${rows.filter((r) => r.lit).length} FROM THIS PLATFORM`, width - 24, head / 2 + 4);
  g.textAlign = 'left';
  g.fillStyle = '#3a342a';
  g.fillRect(16, head, width - 32, 2);
  const perCol = Math.ceil(rows.length / cols);
  const colW = (width - 32) / cols;
  const rowH = (height - head - 16) / perCol;
  g.font = `${Math.floor(rowH * 0.66)}px ${mono}`;
  rows.forEach((row, i) => {
    const c = Math.floor(i / perCol);
    const r = i % perCol;
    const x = 16 + c * colW + 10;
    const y = head + 8 + r * rowH + rowH / 2;
    if (row.lit) {
      g.fillStyle = row.here ? 'rgba(120, 90, 30, 0.35)' : 'rgba(232, 176, 74, 0.16)';
      g.fillRect(x - 6, y - rowH / 2 + 1, colW - 14, rowH - 2);
    }
    const ink = row.here ? '#ffe9a8' : row.lit ? '#ffc861' : '#5d5a52';
    const sub = row.lit ? '#ffc861' : /PERMIT|AUTHORISED|ONLY|CLOSED/.test(row.right) ? '#7a3c30' : '#4a4740';
    g.fillStyle = ink;
    const num = String(row.stop).padStart(3, '0');
    let name = `${num} ${row.name}`;
    const maxName = colW * 0.6;
    while (g.measureText(name).width > maxName && name.length > 6) name = name.slice(0, -1);
    g.fillText(name, x, y);
    g.fillStyle = sub;
    g.textAlign = 'right';
    let right = row.right;
    while (g.measureText(right).width > colW * 0.36 && right.length > 4) right = right.slice(0, -1);
    g.fillText(right, x + colW - 20, y);
    g.textAlign = 'left';
  });
  for (let c = 1; c < cols; c++) {
    g.fillStyle = '#2a2620';
    g.fillRect(16 + c * colW, head + 8, 2, height - head - 24);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The Ring Line map: a loop of 140 ticks with your five stops picked out. */
function drawLineMap(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  g.fillStyle = '#16140f';
  g.fillRect(0, 0, 1024, 512);
  const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  g.fillStyle = '#e8d6a8';
  g.font = `600 30px ${sans}`;
  g.fillText('RING LINE · OSTREVANE', 28, 46);
  g.fillStyle = '#8a7a5a';
  g.font = `18px ${sans}`;
  g.fillText('140 stops · one loop · about 190 km', 30, 74);
  const cx = 560;
  const cy = 290;
  const rx = 400;
  const ry = 170;
  g.strokeStyle = '#c98a3a';
  g.lineWidth = 7;
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.stroke();
  stops.forEach((s, i) => {
    const a = -Math.PI / 2 + (i / stops.length) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    const mine = Boolean(s.placeId);
    g.fillStyle = mine ? '#ffe9a8' : '#6a5a40';
    g.beginPath();
    g.arc(x, y, mine ? 9 : 3, 0, Math.PI * 2);
    g.fill();
  });
  // Labels for yours, fanned out to the right of the top of the loop.
  const mine = stops.filter((s) => s.placeId);
  mine.forEach((s, k) => {
    const i = s.stop - 1;
    const a = -Math.PI / 2 + (i / stops.length) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    const ly = 110 + k * 34;
    g.strokeStyle = '#8a7a5a';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 60 + k * 8, ly);
    g.stroke();
    g.fillStyle = s.stop === 1 ? '#ffe9a8' : '#e8c070';
    g.font = `${s.stop === 1 ? '600 ' : ''}20px ${sans}`;
    g.fillText(`${s.stop} ${s.name}${s.stop === 1 ? ' — you are here' : ''}`, x + 66 + k * 8, ly + 6);
  });
  g.fillStyle = '#6a5a40';
  g.font = `16px ${sans}`;
  g.fillText('Stops not lit require a permit or a longer fare.', 30, 488);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// --- Build ----------------------------------------------------------------------------------------------

export function build(def, kit, rng) {
  const { geometry: G, materials: M, textures: T, instancing: I, backdrop: BD } = kit;
  const { box, MergeBuilder, atlasPlane } = G;
  const P = M.palette(def.params?.palette ?? 'ostrevane');
  const group = new THREE.Group();
  group.name = `place:${def.id}`;
  const owned = [];
  const anchors = {};
  const blocks = [];
  const updaters = [];
  const stripMaterials = [];
  const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

  const lit = M.panelled ? M.panelled({ seam: 1.5, grime: 0.55 }) : M.vertexLambert();
  const plain = M.vertexLambert();
  const glow = M.vertexGlow ? M.vertexGlow({ fogResist: 0.35 }) : M.vertexLambert();
  const S = new MergeBuilder();
  const add = (g, place, material = lit) => S.add(g, place, material);
  const slab = (x0, y0, z0, x1, y1, z1, color, material = lit) => add(box(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), { position: [(x0 + x1) / 2, Math.min(y0, y1), (z0 + z1) / 2], color }, material);

  // --- The cavern shell ---------------------------------------------------------------------------
  const wall = P.wall;
  const dark = P.dark ?? '#1f1d1a';
  const metal = P.metal ?? '#6a675f';
  slab(BACK, -0.5, -HALF_LEN, EDGE, 0, HALF_LEN, P.floor); // platform slab (runs under the mezzanine too)
  slab(BACK - 0.5, -0.5, -HALF_LEN, BACK, HEIGHT, HALF_LEN, wall); // back wall
  slab(FAR, -0.5, -HALF_LEN, FAR + 0.5, HEIGHT, HALF_LEN, wall); // far wall
  slab(BACK - 0.5, HEIGHT, -HALF_LEN, FAR + 0.5, HEIGHT + 0.6, HALF_LEN, shade(wall, 0.55)); // ceiling
  // Ceiling ribs and the haunches where walls meet the roof.
  for (let z = -HALF_LEN + 7.5; z < HALF_LEN; z += 15) {
    slab(BACK, HEIGHT - 1.6, z - 0.6, FAR, HEIGHT, z + 0.6, shade(metal, 0.7));
    slab(BACK, HEIGHT - 5, z - 0.6, BACK + 2.4, HEIGHT - 1.6, z + 0.6, shade(metal, 0.65));
    slab(FAR - 2.4, HEIGHT - 5, z - 0.6, FAR, HEIGHT - 1.6, z + 0.6, shade(metal, 0.65));
    // Wall pilasters.
    slab(BACK, 0, z - 0.5, BACK + 0.7, HEIGHT - 5, z + 0.5, shade(wall, 0.82));
    slab(FAR - 0.7, 0, z - 0.5, FAR, HEIGHT - 5, z + 0.5, shade(wall, 0.82));
  }
  // Long service ducts along the upper walls.
  for (const y of [18, 21.5]) {
    slab(BACK, y, -HALF_LEN, BACK + 1.1, y + 1.1, HALF_LEN, shade(metal, 0.6));
    slab(FAR - 1.1, y, -HALF_LEN, FAR, y + 1.1, HALF_LEN, shade(metal, 0.6));
  }

  // --- End walls with the line's tunnel mouths ------------------------------------------------------
  const mouth = { x0: TRENCH[0] - 0.2, x1: BELTS[2].x1 + 0.4, y: 7.5 };
  for (const end of [-1, 1]) {
    const z = end * HALF_LEN;
    const z0 = z;
    const z1 = z + end * 0.6;
    const [za, zb] = [Math.min(z0, z1), Math.max(z0, z1)];
    slab(BACK, -0.5, za, mouth.x0, HEIGHT, zb, shade(wall, 0.9));
    slab(mouth.x1, -0.5, za, FAR, HEIGHT, zb, shade(wall, 0.9));
    slab(mouth.x0, mouth.y, za, mouth.x1, HEIGHT, zb, shade(wall, 0.9));
    slab(mouth.x0 - 0.6, 0, za - 0.3, mouth.x1 + 0.6, 0.5, zb + 0.3, P.accent); // nothing: kerb at the mouth
    // A heavy lintel band.
    slab(mouth.x0 - 0.8, mouth.y, za - 0.4, mouth.x1 + 0.8, mouth.y + 1.2, zb + 0.4, shade(metal, 0.8));
  }

  // --- Platform: edge, tiles, the safety line, and its far ends beyond the barriers -----------------------
  slab(EDGE - 0.75, 0, -HALF_LEN, EDGE - 0.35, 0.012, HALF_LEN, '#c9a23a', plain); // the yellow line
  slab(EDGE - 0.35, 0, -HALF_LEN, EDGE, 0.01, HALF_LEN, shade(P.floor, 0.7), plain);
  for (let z = -HALF_LEN; z < HALF_LEN; z += 6) slab(-9.6, 0, z, EDGE - 0.8, 0.006, z + 0.12, shade(P.floor, 0.82), plain); // tile seams
  for (const end of [-1, 1]) {
    // Barriers where the public platform ends.
    const z = end * (WALK[3] + 0.4);
    for (let x = -9.4; x <= EDGE - 0.6; x += 1.2) slab(x - 0.04, 0, z - 0.04, x + 0.04, 1.1, z + 0.04, metal);
    slab(-9.4, 1.05, z - 0.05, EDGE - 0.6, 1.15, z + 0.05, P.accent);
    slab(-9.4, 0.5, z - 0.03, EDGE - 0.6, 0.56, z + 0.03, metal);
  }
  blocks.push([-12, WALK[3], EDGE, WALK[3] + 1], [-12, WALK[1] - 1, EDGE, WALK[1]]);

  // --- The trench and the express rails ---------------------------------------------------------------
  slab(TRENCH[0], -1.6, -HALF_LEN - 1, TRENCH[1], -1.3, HALF_LEN + 1, '#24221e', plain);
  slab(TRENCH[0], -1.3, -HALF_LEN, TRENCH[0] + 0.15, 0, HALF_LEN, shade(P.floor, 0.6));
  slab(TRENCH[1] - 0.15, -1.3, -HALF_LEN, TRENCH[1], 0, HALF_LEN, shade(P.floor, 0.6));
  for (const rx of [TRACK_X - 1.0, TRACK_X + 1.0]) slab(rx - 0.08, -1.3, -HALF_LEN - 1, rx + 0.08, -1.1, HALF_LEN + 1, '#8a8478', plain);
  slab(TRACK_X - 0.25, -1.3, -HALF_LEN - 1, TRACK_X + 0.25, -1.2, HALF_LEN + 1, '#5a3a28', plain); // the power rail
  // The low wall between trench and belts.
  slab(TRENCH[1], -0.5, -HALF_LEN, BELTS[0].x0, 1.1, HALF_LEN, shade(wall, 0.75));
  // Belt beds and dividers.
  slab(BELTS[0].x0, -0.5, -HALF_LEN, FAR, 0, HALF_LEN, shade(P.floor, 0.75));
  BELTS.forEach((b, i) => {
    slab(b.x1, 0, -HALF_LEN, b.x1 + 0.2, 0.35, HALF_LEN, i === 2 ? '#a83a2a' : '#9a7a2a', plain);
    // Wind screens on the fast belt.
    if (i === 2) for (let z = -HALF_LEN; z < HALF_LEN; z += 24) slab(b.x0 + 0.2, 0.35, z, b.x0 + 0.28, 1.6, z + 18, '#4a5a5a', plain);
  });
  // The far gallery: a walkway on the other side, lamp posts, a railing.
  slab(BELTS[2].x1 + 0.2, 0, -HALF_LEN, FAR, 0.4, HALF_LEN, shade(P.floor, 0.95));
  slab(BELTS[2].x1 + 0.3, 0.4, -HALF_LEN, BELTS[2].x1 + 0.4, 1.4, HALF_LEN, metal);

  // --- The back: the mezzanine over the platform's rear, its columns, the ramp gap ------------------------
  for (const [za, zb] of [[-HALF_LEN, RAMP_Z[0]], [RAMP_Z[1], HALF_LEN]]) {
    slab(BACK, MEZZ_Y, za, -11.8, MEZZ_Y + 0.5, zb, shade(P.floor, 0.85));
    slab(-12.0, MEZZ_Y + 0.5, za, -11.8, MEZZ_Y + 1.6, zb, metal); // its railing
    slab(-12.1, MEZZ_Y + 1.5, za, -11.7, MEZZ_Y + 1.62, zb, P.accent, plain);
    slab(BACK, MEZZ_Y - 0.6, za, -11.8, MEZZ_Y, zb, shade(metal, 0.5)); // fascia
  }
  for (let z = -HALF_LEN + 15; z < HALF_LEN; z += 15) {
    if (z > RAMP_Z[0] - 1 && z < RAMP_Z[1] + 1) continue;
    slab(-12.3, 0, z - 0.35, -11.6, MEZZ_Y, z + 0.35, shade(metal, 0.75));
  }
  // Shopfronts and doors under the mezzanine (closed shutters, a few lit).
  for (let z = -HALF_LEN + 3; z < HALF_LEN - 3; z += 6) {
    if ((z > RAMP_Z[0] - 4 && z < RAMP_Z[1] + 2) || Math.abs(z - FREIGHT_Z) < 5 || Math.abs(z - KIOSK_Z) < 4) continue;
    const litShop = rng() < 0.35;
    slab(BACK + 0.5, 0.2, z - 2.4, BACK + 0.7, 3.6, z + 2.4, litShop ? shade(P.glow ?? '#ffc27a', 0.85) : shade(P.dark ?? '#1f1d1a', 1.4), litShop ? glow : lit);
    slab(BACK + 0.5, 3.6, z - 2.6, BACK + 1.1, 4.4, z + 2.6, P.shops?.[Math.floor(rng() * 8)] ?? P.trim);
  }
  // The ramp to Tallow Row: a slope rising to a portal in the back wall.
  add(G.prism(RAMP_Z[1] - RAMP_Z[0], MEZZ_Y + 0.5, -9.4 - BACK), { position: [(BACK - 9.4) / 2, 0, (RAMP_Z[0] + RAMP_Z[1]) / 2], rotationY: -Math.PI / 2, color: shade(P.floor, 1.05) });
  slab(BACK - 0.6, MEZZ_Y + 0.5, RAMP_Z[0] - 0.5, BACK + 0.3, MEZZ_Y + 8, RAMP_Z[0], shade(metal, 0.8));
  slab(BACK - 0.6, MEZZ_Y + 0.5, RAMP_Z[1], BACK + 0.3, MEZZ_Y + 8, RAMP_Z[1] + 0.5, shade(metal, 0.8));
  slab(BACK - 0.45, MEZZ_Y + 0.5, RAMP_Z[0], BACK - 0.3, MEZZ_Y + 7, RAMP_Z[1], shade(P.glow ?? '#ffc27a', 0.6), glow); // the lit corridor beyond
  for (const z of RAMP_Z) slab(-9.6, 0, z - 0.08, BACK, 1.2, z + 0.08, metal); // ramp side rails (rough)
  blocks.push([-12, RAMP_Z[0] - 0.2, -9.5, RAMP_Z[1] + 0.2]);

  // --- The freight lift cage -------------------------------------------------------------------------
  slab(-13.5, 0, FREIGHT_Z - 3, -9.9, 0.15, FREIGHT_Z + 3, '#2e2a26');
  slab(-13.5, 0, FREIGHT_Z - 3.2, -13.3, MEZZ_Y, FREIGHT_Z + 3.2, '#3a2420');
  for (let z = FREIGHT_Z - 3; z <= FREIGHT_Z + 3.01; z += 0.5) slab(-9.95, 0, z - 0.03, -9.85, 4.2, z + 0.03, '#6a3a2a', plain);
  slab(-10, 4.2, FREIGHT_Z - 3.2, -9.8, 4.6, FREIGHT_Z + 3.2, '#a83a2a', plain);
  for (const z of [FREIGHT_Z - 3.2, FREIGHT_Z + 3.2]) slab(-13.5, 0, z - 0.1, -9.8, 4.6, z + 0.1, '#4a2a24');
  blocks.push([-10.2, FREIGHT_Z - 3.4, -9.4, FREIGHT_Z + 3.4]);

  // --- Kiosk booth ------------------------------------------------------------------------------------
  slab(-9.4, 0, KIOSK_Z - 2, -7.3, 1.05, KIOSK_Z + 2, '#5a4632');
  slab(-7.5, 1.05, KIOSK_Z - 2, -7.2, 1.15, KIOSK_Z + 2, '#8a6a40', plain);
  slab(-9.4, 1.15, KIOSK_Z - 2, -9.2, 2.6, KIOSK_Z + 2, '#3a3028');
  slab(-9.4, 2.6, KIOSK_Z - 2.2, -6.9, 2.8, KIOSK_Z + 2.2, '#6b4a32');
  slab(-9.15, 1.2, KIOSK_Z - 1.6, -9.0, 2.4, KIOSK_Z + 1.6, '#ffd08a', glow); // lit shelves
  for (let i = 0; i < 6; i++) slab(-8.9, 1.15, KIOSK_Z - 1.6 + i * 0.6, -8.6, 1.4 + (i % 3) * 0.1, KIOSK_Z - 1.3 + i * 0.6, ['#c98a3a', '#5a8a6a', '#8a8a8a'][i % 3], plain);
  blocks.push([-9.6, KIOSK_Z - 2.1, -7.1, KIOSK_Z + 2.1]);

  // --- Benches -------------------------------------------------------------------------------------------
  const benches = [BENCH_Z, -40, 38, 4];
  for (const z of benches) {
    slab(-1.3, 0.38, z - 1.2, -0.7, 0.46, z + 1.2, '#6a5040');
    slab(-1.35, 0.46, z - 1.2, -1.25, 0.95, z + 1.2, '#6a5040');
    for (const dz of [-1.0, 1.0]) slab(-1.3, 0, z + dz - 0.05, -0.75, 0.38, z + dz + 0.05, metal);
    blocks.push([-1.4, z - 1.25, -0.65, z + 1.25]);
  }

  // --- Great columns down the platform --------------------------------------------------------------------
  const columns = [-48, -24, 24, 48];
  for (const z of columns) {
    slab(2.7, 0, z - 0.8, 4.3, HEIGHT, z + 0.8, shade(wall, 0.92));
    slab(2.5, 0, z - 1.0, 4.5, 1.2, z + 1.0, shade(metal, 0.8));
    slab(2.5, 3.2, z - 1.0, 4.5, 3.5, z + 1.0, P.accent);
    blocks.push([2.5, z - 1.0, 4.5, z + 1.0]);
  }

  // --- Gates: fare posts at the edge where each express boards ------------------------------------------
  for (const [exitId, z] of Object.entries(GATE_Z)) {
    for (const dz of [-1.0, 1.0]) {
      slab(7.6, 0, z + dz - 0.12, 7.85, 1.15, z + dz + 0.12, '#3a3632');
      slab(7.55, 1.15, z + dz - 0.15, 7.9, 1.3, z + dz + 0.15, '#c98a3a', plain);
    }
    // The overhead hanger.
    slab(7.0, 3.0, z - 0.04, 7.1, 7.0, z + 0.04, metal);
    slab(6.4, 6.9, z - 2.2, 8.2, 7.0, z + 2.2, metal);
    void exitId;
  }

  // --- Overhead: two crossing lines on bridges -------------------------------------------------------------
  const bridges = [
    { z: -24, y: 17, color: '#4a5a6a' },
    { z: 32, y: 23, color: '#6a4a3a' },
  ];
  for (const b of bridges) {
    slab(BACK, b.y - 1.2, b.z - 3.5, FAR, b.y, b.z + 3.5, shade(metal, 0.7)); // deck
    slab(BACK, b.y - 2.6, b.z - 0.4, FAR, b.y - 1.2, b.z + 0.4, shade(metal, 0.55)); // spine girder
    for (const side of [-1, 1]) slab(BACK, b.y, b.z + side * 3.4 - 0.05, FAR, b.y + 1.2, b.z + side * 3.4 + 0.05, metal);
    for (let x = BACK + 6; x < FAR; x += 6) slab(x - 0.1, b.y - 2.6, b.z - 3.4, x + 0.1, b.y - 1.2, b.z + 3.4, shade(metal, 0.6)); // cross girders
    // The tunnel mouths the cars come out of.
    for (const wx of [BACK + 0.72, FAR - 0.72]) slab(wx - 0.02, b.y, b.z - 2.4, wx + 0.02, b.y + 4.4, b.z + 2.4, '#050505', plain);
  }

  // --- Light: strips along the roof, lamps under the mezzanine, gate lamps ---------------------------------
  const stripGeom = box(0.9, 0.12, 1);
  const roofStrips = new I.StripSet(stripGeom, P.light, 200, { intensity: 1.35, fogResist: 0.55, nightColor: P.night ?? '#5a78c8' });
  let n = 0;
  for (const x of [-12, -2, 8, 18, 26]) {
    for (let z = -HALF_LEN + 7.5; z < HALF_LEN; z += 15) roofStrips.set(n++, x, HEIGHT - 1.75, z + 7.5, 0, [1, 1, 11]);
  }
  roofStrips.count = n;
  roofStrips.commit();
  group.add(roofStrips.mesh);
  stripMaterials.push(roofStrips.material);
  owned.push(roofStrips);
  const lampStrips = new I.StripSet(box(0.5, 0.08, 1), P.glow ?? '#ffc27a', 80, { intensity: 1.2, fogResist: 0.4, nightColor: P.night ?? '#5a78c8' });
  n = 0;
  for (let z = -HALF_LEN + 4; z < HALF_LEN; z += 8) {
    if (z > RAMP_Z[0] && z < RAMP_Z[1]) continue;
    lampStrips.set(n++, -12.6, MEZZ_Y - 0.7, z, 0, [1, 1, 5]);
  }
  for (const z of Object.values(GATE_Z)) lampStrips.set(n++, 7.3, 6.85, z, 0, [1, 1, 3.6]);
  for (let z = -HALF_LEN + 6; z < HALF_LEN; z += 12) lampStrips.set(n++, FAR - 1.5, 4.5, z, 0, [1, 1, 4]);
  lampStrips.count = n;
  lampStrips.commit();
  group.add(lampStrips.mesh);
  stripMaterials.push(lampStrips.material);
  owned.push(lampStrips);
  if (BD.lightPools) {
    const pools = [];
    for (let z = -WALK[3]; z < WALK[3]; z += 8) pools.push({ x: -8.5, z, w: 5, d: 6, color: '#ffc890' });
    for (const z of Object.values(GATE_Z)) pools.push({ x: 7.2, z, w: 4.5, d: 5, color: '#ffd9a0' });
    pools.push({ x: -6.5, z: KIOSK_Z, w: 4, d: 5, color: '#ffd08a' });
    const poolBatch = BD.lightPools(pools, { opacity: 0.3 });
    group.add(poolBatch.mesh);
    owned.push(poolBatch);
  }

  // --- Static signage: one atlas, one draw call ------------------------------------------------------------
  const stopsById = Object.fromEntries((def.exits ?? []).map((e) => [e.id, e]));
  const gateEntries = Object.keys(GATE_Z).map((id) => {
    const e = stopsById[id] ?? {};
    const name = (RING_STOPS[(e.stop ?? 1) - 1]?.name ?? e.label ?? id).toUpperCase();
    return { text: `${e.stop ?? ''} · ${name}`, sub: `RING LINE EXPRESS · ${e.fare ?? 1} cr · ${e.minutes ?? '?'} MIN`, bg: P.sign, ink: P.ink, border: P.accent, height: 96 };
  });
  const far1 = SECTORS[(Math.floor(rng() * 6) + 6) % SECTORS.length] ?? 'Varrowfield';
  const census = def.census?.value ? `${Number(def.census.value).toLocaleString('en-US')} THROUGH THIS JUNCTION TODAY` : 'RING LINE';
  const signs = [
    { key: 'name', text: 'CANTLE JUNCTION', sub: 'RING LINE · LEVEL −60 · OSTREVANE SECTOR', bg: P.sign, ink: P.ink, border: P.accent, height: 160 },
    ...gateEntries.map((e, i) => ({ key: `gate${i}`, ...e })),
    { key: 'ramp', text: 'TALLOW ROW', sub: 'HIVE 12 WARD · LEVEL −62 · 6 MIN ON FOOT', bg: P.sign, ink: P.ink, border: P.accent, height: 96 },
    { key: 'freight', text: 'FREIGHT · SUMP DECK −104', sub: 'DUCT CREW PASSES ONLY', bg: '#2a0f0c', ink: '#ffb0a0', subInk: '#ff8a70', border: '#a83a2a', height: 96 },
    { key: 'kiosk', text: 'KIOSK', sub: 'CAKES · PASTE · WATER · CARTRIDGES', bg: '#2a2016', ink: '#ffd08a', height: 80 },
    { key: 'end', text: 'PLATFORM CLOSED BEYOND THIS POINT', sub: 'STAFF AND FREIGHT ONLY', bg: '#2a0f0c', ink: '#ffb0a0', subInk: '#e09080', height: 72 },
    { key: 'down', text: `${RING_STOPS[2]?.name?.toUpperCase() ?? 'MARROW REACH'} 9.6 KM →`, sub: 'EXPRESS · ANTICLOCKWISE', bg: P.sign, ink: P.ink, height: 80 },
    { key: 'up', text: `← ${(RING_STOPS[139]?.name ?? far1).toUpperCase()} 3.2 KM`, sub: 'CLOCKWISE · NOT THIS PLATFORM', bg: P.sign, ink: '#9a9080', height: 80 },
    { key: 'cross', text: 'NINTH CROSSWAY 2.1 KM →', bg: P.sign, ink: P.ink, height: 72 },
    { key: 'palatine', text: 'THE PALATINE REACH 3,140 KM', sub: 'NO CONNECTION FROM THIS LEVEL', bg: '#1a1a22', ink: '#c8c8d8', subInk: '#8a8aa0', height: 72 },
    { key: 'belts', text: 'EXPRESSWAY BELTS · 5 · 15 · 40 KM/H', sub: 'STEP WITH THE BELT · NEVER ACROSS TWO', bg: P.sign, ink: P.ink, border: '#9a7a2a', height: 80 },
    { key: 'census', text: census, bg: '#14130f', ink: '#c9a87a', height: 72 },
    { key: 'mezz', text: 'UPPER CONCOURSE', sub: 'NO PLATFORM ACCESS', bg: P.sign, ink: '#9a9080', height: 64 },
  ];
  const atlas = T.signAtlas(signs, { width: 2048 });
  owned.push(atlas.texture);
  const signMat = M.signFace(atlas.texture, { fogResist: 0.4, side: THREE.DoubleSide });
  owned.push(signMat);
  const SG = new MergeBuilder();
  const rectOf = Object.fromEntries(signs.map((s, i) => [s.key, atlas.rects[i]]));
  const placeSign = (key, h, x, y, z, ry) => {
    const r = rectOf[key];
    const g = atlasPlane(h * r.aspect, h, r);
    SG.add(g, { position: [x, y, z], rotationY: ry }, signMat);
    g.dispose();
  };
  placeSign('name', 3.2, FAR - 0.62, 9, 0, -Math.PI / 2);
  placeSign('name', 2.4, FAR - 0.62, 9, -90, -Math.PI / 2);
  placeSign('name', 2.4, FAR - 0.62, 9, 90, -Math.PI / 2);
  Object.values(GATE_Z).forEach((z, i) => placeSign(`gate${i}`, 1.1, 7.05, 6.25, z, -Math.PI / 2));
  placeSign('ramp', 1.6, -11.6, MEZZ_Y + 3, (RAMP_Z[0] + RAMP_Z[1]) / 2, Math.PI / 2);
  placeSign('ramp', 1.0, -9.5, 3.2, RAMP_Z[0] - 1.2, Math.PI / 2);
  placeSign('freight', 1.0, -9.75, 5.2, FREIGHT_Z, Math.PI / 2);
  placeSign('kiosk', 0.8, -6.85, 3.05, KIOSK_Z, Math.PI / 2);
  placeSign('end', 0.6, 0, 1.75, WALK[3] + 0.5, Math.PI);
  placeSign('end', 0.6, 0, 1.75, WALK[1] - 0.5, 0);
  placeSign('down', 1.2, 3.5, 9, -20, 0);
  placeSign('up', 1.2, 3.5, 9, 20, Math.PI);
  placeSign('cross', 1.0, -11.6, MEZZ_Y + 3, -70, Math.PI / 2);
  placeSign('palatine', 1.0, -11.6, MEZZ_Y + 3, 70, Math.PI / 2);
  placeSign('belts', 1.4, FAR - 0.62, 3, -30, -Math.PI / 2);
  placeSign('belts', 1.4, FAR - 0.62, 3, 40, -Math.PI / 2);
  placeSign('census', 1.0, FAR - 0.62, 13, 0, -Math.PI / 2);
  placeSign('mezz', 0.7, -11.65, MEZZ_Y + 1.9, -34, Math.PI / 2);
  placeSign('mezz', 0.7, -11.65, MEZZ_Y + 1.9, 70, Math.PI / 2);
  const signGroup = SG.build();
  signGroup.children.forEach((m) => owned.push(m.geometry));
  group.add(signGroup);

  // --- The departure board and the line map -----------------------------------------------------------------
  const rows = departureRows(def);
  const boardTex = drawBoard(rows);
  const boardMat = M.signFace(boardTex, { fogResist: 0.5 });
  owned.push(boardTex, boardMat);
  const boardW = 17;
  const boardH = boardW / 2;
  const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), boardMat);
  boardMesh.position.set(-11.4, MEZZ_Y + 2.2 + boardH / 2, 0);
  boardMesh.rotation.y = Math.PI / 2;
  owned.push(boardMesh.geometry);
  group.add(boardMesh);
  slab(-11.8, MEZZ_Y + 1.6, -boardW / 2 - 0.4, -11.45, MEZZ_Y + 2.6 + boardH + 0.4, boardW / 2 + 0.4, '#1a1814'); // its frame
  const mapTex = drawLineMap(RING_STOPS);
  const mapMat = M.signFace(mapTex, { fogResist: 0.3 });
  owned.push(mapTex, mapMat);
  const mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), mapMat);
  mapMesh.position.set(-11.65, MEZZ_Y + 2.1 + 2, -16);
  mapMesh.rotation.y = Math.PI / 2;
  owned.push(mapMesh.geometry);
  group.add(mapMesh);
  slab(-11.8, MEZZ_Y + 1.8, -20.3, -11.7, MEZZ_Y + 6.4, -11.7, '#1a1814');
  // A small repeater board by the gates (just the lit rows).
  const near = rows.filter((r) => r.lit);
  const repeatTex = T.board(near.map((r) => ({ text: `${String(r.stop).padStart(3, '0')} ${r.name.padEnd(18).slice(0, 18)} ${r.right}`, ink: r.here ? '#ffe9a8' : '#ffc861' })), { width: 640, lineHeight: 34, title: 'FROM THIS PLATFORM', bg: '#0d0c0a', ink: '#e8b04a' });
  const repeatMat = M.signFace(repeatTex, { fogResist: 0.3, side: THREE.DoubleSide });
  owned.push(repeatTex, repeatMat);
  const repeatH = 2.2;
  const repeatMesh = new THREE.Mesh(new THREE.PlaneGeometry(repeatH * repeatTex.userData.aspect, repeatH), repeatMat);
  repeatMesh.position.set(3.5, 5.6, 0);
  repeatMesh.rotation.y = -Math.PI / 2;
  owned.push(repeatMesh.geometry);
  group.add(repeatMesh);
  slab(3.45, 4.4, -0.05, 3.55, HEIGHT, 0.05, metal); // its hanger

  // --- Merge the static structure ---------------------------------------------------------------------
  const structure = S.build();
  structure.children.forEach((m) => {
    m.name = 'junction:structure';
    owned.push(m.geometry);
  });
  group.add(structure);

  // --- The belts: three scrolling surfaces ------------------------------------------------------------------
  const beltSpeeds = (def.params?.belts ?? [5, 15, 40]).map((kmh) => kmh / 3.6);
  const beltMeshes = BELTS.map((b, i) => {
    const texture = T.belt().clone();
    texture.needsUpdate = true;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, (HALF_LEN * 2) / 2.2);
    const material = new THREE.MeshLambertMaterial({ map: texture, color: shade('#ffffff', 0.95 - i * 0.08) });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0, HALF_LEN * 2).rotateX(-Math.PI / 2), material);
    mesh.position.set((b.x0 + b.x1) / 2, 0.06, 0);
    mesh.name = `belt${i}`;
    owned.push(texture, material, mesh.geometry);
    group.add(mesh);
    return { mesh, texture, speed: beltSpeeds[i] ?? 1 };
  });
  updaters.push((dt) => {
    for (const b of beltMeshes) b.texture.offset.y = (b.texture.offset.y - (b.speed * dt) / 2.2) % 1;
  });

  // --- The express car: arrives, waits with its doors lit, leaves down the line ---------------------------
  const car = makeCar({ length: 52, width: 3.0, height: 3.3, body: '#5a5e62', band: '#c98a3a', windows: '#ffe2b0' }, M, owned);
  car.position.set(TRACK_X, -0.3, 400);
  group.add(car);
  const carCycle = { phase: 'dwell', t: 6 + rng() * 6 }; // a car is in when you arrive; it leaves soon after
  updaters.push((dt) => {
    const c = carCycle;
    c.t -= dt;
    const ARRIVE = 9;
    const DWELL = 18;
    const LEAVE = 9;
    if (c.phase === 'away' && c.t <= 0) Object.assign(c, { phase: 'arrive', t: ARRIVE });
    else if (c.phase === 'arrive' && c.t <= 0) Object.assign(c, { phase: 'dwell', t: DWELL });
    else if (c.phase === 'dwell' && c.t <= 0) Object.assign(c, { phase: 'leave', t: LEAVE });
    else if (c.phase === 'leave' && c.t <= 0) Object.assign(c, { phase: 'away', t: 16 + Math.random() * 14 });
    let z = 400;
    if (c.phase === 'arrive') {
      const k = 1 - c.t / ARRIVE; // 0 → 1, decelerating
      z = 260 * (1 - k) * (1 - k);
    } else if (c.phase === 'dwell') z = 0;
    else if (c.phase === 'leave') {
      const k = 1 - c.t / LEAVE;
      z = -300 * k * k;
    }
    car.position.z = z;
    car.visible = c.phase !== 'away';
    car.userData.doors.visible = c.phase === 'dwell';
  });

  // --- Cars on the crossing lines, every 20–40 s --------------------------------------------------------------
  const [minGap, maxGap] = def.params?.carEverySeconds ?? [20, 40];
  bridges.forEach((b, i) => {
    const overhead = makeCar({ length: 26, width: 2.8, height: 3.0, body: b.color, band: '#2a2a2a', windows: i ? '#ffd9a0' : '#cfe0ff' }, M, owned);
    overhead.rotation.y = Math.PI / 2;
    overhead.position.set(-200, b.y, b.z);
    overhead.visible = false;
    group.add(overhead);
    const state = { t: 3 + rng() * minGap, x: 0, dir: i ? -1 : 1, speed: 26 + rng() * 8, running: false };
    updaters.push((dt) => {
      state.t -= dt;
      if (!state.running && state.t <= 0) {
        state.running = true;
        state.x = state.dir > 0 ? BACK - 30 : FAR + 30;
      }
      if (state.running) {
        state.x += state.dir * state.speed * dt;
        if ((state.dir > 0 && state.x > FAR + 30) || (state.dir < 0 && state.x < BACK - 30)) {
          state.running = false;
          state.t = minGap + Math.random() * (maxGap - minGap);
          state.dir = -state.dir;
        }
      }
      overhead.visible = state.running;
      overhead.position.x = state.x;
    });
  });

  // --- The line goes on: tunnel recessions at both ends ----------------------------------------------------------
  if (BD.recession) {
    const tunnelWidth = mouth.x1 - mouth.x0;
    const cx = (mouth.x0 + mouth.x1) / 2;
    for (const end of [-1, 1]) {
      const rec = BD.recession({
        palette: def.params?.palette ?? 'ostrevane', width: tunnelWidth, height: mouth.y, tiers: 1, module: 12, seed: end > 0 ? 31 : 37,
        from: [cx, 0, end * (HALF_LEN + 0.6)], dir: [0, end], length: 1500, simpleTo: 1500, glow: '#ffcf8a', stripColor: '#ffd9a0',
        makeModule: (merge, ctx) => tunnelModule(merge, { ...ctx, width: tunnelWidth, height: mouth.y }),
      });
      group.add(rec);
      owned.push({ dispose: () => rec.userData?.dispose?.() });
      stripMaterials.push(...(rec.userData?.stripMaterials ?? []));
      if (rec.userData?.update) updaters.push((dt, t) => rec.userData.update(dt, t));
    }
  }

  // --- Anchors -------------------------------------------------------------------------------------------
  const W = -Math.PI / 2; // facing −x (toward the back)
  const E = Math.PI / 2; // facing +x (toward the trench)
  for (const [exitId, z] of Object.entries(GATE_Z)) {
    anchors[exitId] = { x: 7.9, y: 0, z, heading: E, radius: 1.7 };
    const entry = { rideExchange: 'fromExchange', rideWorks: 'fromWorks', rideTerraces: 'fromTerraces', rideKessendine: 'fromKessendine' }[exitId];
    anchors[entry] = { x: 6.2, y: 0, z: z - 1.6, heading: W + 0.35, radius: 1 };
  }
  anchors.toRow = { x: -8.6, y: 0, z: (RAMP_Z[0] + RAMP_Z[1]) / 2, heading: W, radius: 2.2 };
  anchors.fromRow = { x: -7.4, y: 0, z: RAMP_Z[0] - 1.5, heading: E - 0.6, radius: 1 };
  anchors.toSump = { x: -8.7, y: 0, z: FREIGHT_Z, heading: W, radius: 2 };
  anchors.fromSump = { x: -7.6, y: 0, z: FREIGHT_Z + 2.2, heading: E, radius: 1 };
  anchors.freightLift = { x: -11.5, y: 0, z: FREIGHT_Z, heading: W, radius: 0.5 };
  anchors.kiosk = { x: -6.5, y: 0, z: KIOSK_Z, heading: W, radius: 1.6 };
  anchors.board = { x: -5.6, y: 0, z: 0, heading: W, radius: 2.4 };
  anchors.bench = { x: -0.25, y: 0, z: BENCH_Z, heading: W, radius: 1.5 };
  anchors.start = anchors.fromRow;
  const vantage = { pos: [15.5, 11, 64], look: [-3, 3.5, -16] };
  anchors.vantage = { x: vantage.pos[0], y: vantage.pos[1], z: vantage.pos[2], heading: 0, radius: 0 };

  // --- Crowd lanes ----------------------------------------------------------------------------------------
  const lanes = [
    { id: 'flowA', kind: 'flow', points: [[-6.8, WALK[1] + 0.5], [-6.8, WALK[3] - 0.5]], width: 2.6, weight: 1.2 },
    { id: 'flowB', kind: 'flow', points: [[-3.2, WALK[1] + 0.5], [-3.2, WALK[3] - 0.5]], width: 2.4, weight: 1 },
    { id: 'flowC', kind: 'flow', points: [[1.2, WALK[1] + 0.5], [1.2, WALK[3] - 0.5]], width: 2.2, weight: 0.9 },
    { id: 'flowD', kind: 'flow', points: [[6.4, WALK[1] + 0.5], [6.4, WALK[3] - 0.5]], width: 2.0, weight: 0.8 },
    // From the ramp out across the platform to the gates.
    { id: 'rampFlow', kind: 'flow', points: [[-8.6, RAMP_Z[0] - 0.5], [-4, 36], [3, 28], [6.6, 12], [6.6, -32]], width: 2, weight: 0.8 },
    { id: 'kiosk', kind: 'queue', points: [[-6.5, KIOSK_Z], [-4.6, KIOSK_Z + 0.5], [-2.6, KIOSK_Z + 1.2], [-0.8, KIOSK_Z + 2.4]], slots: 7 },
  ];
  // Knots of people waiting at each gate, facing the trench.
  for (const z of Object.values(GATE_Z)) lanes.push({ id: `wait${z}`, kind: 'loiter', points: [[7.0, z + 2.2], [7.0, z + 5.5]], heading: E, slots: 5 });
  for (const z of benches) if (z !== BENCH_Z) lanes.push({ id: `bench${z}`, kind: 'loiter', pose: 'sit', points: [[-0.9, z - 0.85], [-0.9, z + 0.85]], heading: E, slots: 3 });
  lanes.push({ id: 'benchMain', kind: 'loiter', pose: 'sit', points: [[-0.9, BENCH_Z + 0.75]], heading: E, slots: 1 });
  lanes.push({ id: 'board', kind: 'loiter', points: [[-6.6, -3], [-6.6, 3.5]], heading: W, slots: 5 }); // reading the board
  for (const z of columns) lanes.push({ id: `col${z}`, kind: 'loiter', pose: 'lean', points: [[2.2, z]], heading: E, slots: 1 });

  // Far crowds: on the belts (riding them), the far gallery, the mezzanine, the bridges, the closed platform ends.
  const farLanes = [
    ...BELTS.map((b, i) => ({ from: [(b.x0 + b.x1) / 2, 0.06, HALF_LEN + 40], to: [(b.x0 + b.x1) / 2, 0.06, -HALF_LEN - 40], width: b.x1 - b.x0 - 0.5, count: [500, 450, 350][i], speed: beltSpeeds[i] + 0.4, oneWay: true })),
    { from: [27.5, 0.4, -HALF_LEN], to: [27.5, 0.4, HALF_LEN], width: 6, count: 700 },
    { from: [-15, MEZZ_Y + 0.5, -HALF_LEN], to: [-15, MEZZ_Y + 0.5, RAMP_Z[0] - 1], width: 4.5, count: 500 },
    { from: [-15, MEZZ_Y + 0.5, RAMP_Z[1] + 1], to: [-15, MEZZ_Y + 0.5, HALF_LEN], width: 4.5, count: 300 },
    { from: [-4, 0, WALK[3] + 3], to: [-4, 0, HALF_LEN - 2], width: 10, count: 250 },
    { from: [-4, 0, WALK[1] - 3], to: [-4, 0, -HALF_LEN + 2], width: 10, count: 250 },
    ...bridges.map((b) => ({ from: [BACK + 1, b.y, b.z + 2.6], to: [FAR - 1, b.y, b.z + 2.6], width: 1.2, count: 120 })),
  ];

  // --- Hemisphere light ------------------------------------------------------------------------------------
  // The cavern has no lamps of its own on the platform, so the hemisphere carries it: a light ground bounce off
  // the platform slab and a scale near the Row's, so the amber evening reads as dim rather than black (the dark
  // palette under 0.6 × 1.5 was 80 % black at 20:00).
  const hemi = new THREE.HemisphereLight('#e8f0ff', '#9a8a74', 1.0);
  group.add(hemi);

  return {
    group,
    anchors,
    walk: { rects: [WALK], blocks, floorY: 0, ceilingY: HEIGHT - 2 },
    lanes,
    farLanes,
    lights: { hemi, points: [], stripMaterials, hemiScale: 3.2, minIntensity: 0.7 },
    fog: { color: '#4a4236', density: 0.0058 },
    far: 2200,
    camera: { min: CAMERA.zoom[0], max: CAMERA.zoom[1], minPitch: CAMERA.pitchDeg[0] * DEG, maxPitch: CAMERA.pitchDeg[1] * DEG },
    vantage,
    update(dt, t) {
      dt = Math.min(dt, 0.1);
      for (const u of updaters) u(dt, t);
    },
    dispose() {
      for (const thing of owned) thing.dispose?.();
    },
  };
}

/** A tunnel module for the line's recession: floor, walls, roof, a rib with a lamp, rails, belt beds. */
function tunnelModule(merge, { lit, glow, module: M, width, height }) {
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  const half = width / 2;
  const add = (g, x, y, z, color, material = lit) => {
    merge.add(g, { position: [x, y, z], color }, material);
    g.dispose();
  };
  add(box(width + 1, 0.4, M), 0, -0.4, -M / 2, '#2a2824');
  add(box(0.6, height, M), -half - 0.3, 0, -M / 2, '#3e3a34');
  add(box(0.6, height, M), half + 0.3, 0, -M / 2, '#3e3a34');
  add(box(width + 1.2, 0.6, M), 0, height, -M / 2, '#2e2b27');
  add(box(width + 1.2, 0.5, 0.6), 0, height - 0.5, -M / 2, '#4a463e'); // rib
  add(box(0.7, height - 0.5, 0.6), -half + 0.1, 0, -M / 2, '#4a463e');
  add(box(0.7, height - 0.5, 0.6), half - 0.1, 0, -M / 2, '#4a463e');
  add(box(0.3, 0.12, 0.8), -half + 0.6, height - 1.4, -M / 2 + 0.8, '#ffd9a0', glow); // wall lamp
  add(box(0.3, 0.12, 0.8), half - 0.6, height - 1.4, -M / 2 - 0.8, '#ffd9a0', glow);
  const trackX = TRACK_X - (TRENCH[0] - 0.2) - half; // the express rails, in tunnel-local x
  add(box(0.16, 0.2, M), trackX - 1, -1.2, -M / 2, '#7a7468');
  add(box(0.16, 0.2, M), trackX + 1, -1.2, -M / 2, '#7a7468');
  add(box(4.4, 0.3, M), trackX, -1.6, -M / 2, '#1e1c19');
  for (let i = 0; i < 3; i++) add(box(2.6, 0.05, M), trackX + 4.0 + i * 3, 0, -M / 2, ['#3a3936', '#36352f', '#33322d'][i]);
}

/** A rail car: a lit body with a window band and door glows, in three draw calls. Returns a Group (userData.doors). */
export function makeCar({ length, width, height, body, band, windows, doorEvery = 7.5 }, M, owned) {
  const group = new THREE.Group();
  const lift = 0.3;
  const colored = (g, color) => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    const c = new THREE.Color(color);
    const n = flat.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    flat.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
    if (flat.attributes.uv) flat.deleteAttribute('uv');
    return flat;
  };
  const parts = [
    colored(new THREE.BoxGeometry(width, height, length).translate(0, height / 2 + lift, 0), body),
    colored(new THREE.CylinderGeometry(width / 2, width / 2, height, 8, 1, false, 0, Math.PI).translate(0, height / 2 + lift, 0).rotateY(-Math.PI / 2).translate(0, 0, length / 2), body),
    colored(new THREE.CylinderGeometry(width / 2, width / 2, height, 8, 1, false, 0, Math.PI).translate(0, height / 2 + lift, 0).rotateY(Math.PI / 2).translate(0, 0, -length / 2), body),
    colored(new THREE.BoxGeometry(width + 0.05, 0.18, length).translate(0, height * 0.32 + lift, 0), band),
    colored(new THREE.BoxGeometry(width * 0.7, 0.25, length * 0.96).translate(0, height + lift, 0), band),
    colored(new THREE.BoxGeometry(width * 0.8, 0.9 + lift, length * 0.92).translate(0, (lift - 0.9) / 2, 0), '#1a1816'), // undercarriage
  ];
  const bodyGeo = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  group.add(new THREE.Mesh(bodyGeo, M.vertexLambert()));
  const windowGeo = new THREE.BoxGeometry(width + 0.04, height * 0.32, length * 0.94).translate(0, height * 0.62 + lift, 0);
  group.add(new THREE.Mesh(windowGeo, M.emissive(windows, 1.1)));
  const doorParts = [];
  for (let z = -length / 2 + 4; z < length / 2 - 2; z += doorEvery) {
    doorParts.push(new THREE.BoxGeometry(0.06, height * 0.8, 1.6).translate(-width / 2 - 0.01, height * 0.4 + lift, z));
  }
  const doorGeo = mergeGeometries(doorParts, false);
  doorParts.forEach((g) => g.dispose());
  const doors = new THREE.Mesh(doorGeo, M.emissive('#fff0c8', 1.2));
  doors.visible = false;
  group.add(doors);
  group.userData.doors = doors;
  owned.push(bodyGeo, windowGeo, doorGeo);
  return group;
}
