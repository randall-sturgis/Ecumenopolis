// Owner: P4 — the well builder: Hive 12 Well (the gallery ring at −62) and, with params.variant = 'lantern',
// Lantern Close's gallery at −53. Contract: build(def, kit, rng) → PlaceView (§11.7).
//
// Frame: the well's axis is the y axis; the player's gallery floor is y = 0. Angles follow the kit convention:
// a point at angle a and radius r is (r·sin a, r·cos a), so a = π is −z (the main axis). The walkable half ring
// runs from a = π/2 (+x, where a stub corridor of cell doors leads off) through −z (the lift pier) to a = 3π/2
// (−x, the mouth to Tallow Row). Everything else — 119 other rings, the skylight, the dark and the sparks
// below, the gravitic columns — is backdrop (shaftRings, gravColumns, sparks).
import * as THREE from 'three';
import { CAMERA, RENDER } from '../../config.js';
import { localHour } from '../../sim/index.js';
import { box, plane, cylinder, annulus, arcWall, atlasPlane, beam, MergeBuilder } from '../kit/geometry.js';
import { palette as paletteOf, panelled, vertexLambert, vertexGlow, signFace } from '../kit/materials.js';
import { signAtlas, board as boardTexture } from '../kit/textures.js';
import { ringParts, ringParapet, shaftRings, gravColumns, sparks, lightPools, glowCard, shade, mixHex, rngFrom } from '../backdrop.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const polar = (r, a, y = 0) => [Math.sin(a) * r, y, Math.cos(a) * r];

export function build(def, kit, rng) {
  const p = def.params ?? {};
  const lantern = p.variant === 'lantern';
  const P = paletteOf(p.palette ?? (lantern ? 'lantern' : 'ostrevane'));
  const cfg = RENDER.well;
  const R = (p.diameter ?? cfg.diameter) / 2; // the void's radius
  const W = p.ringWidth ?? cfg.ringWidth; // gallery depth
  const pitch = p.levelPitch ?? cfg.levelPitch;
  const level = def.level ?? (lantern ? -53 : -62);
  const wallR = R + W;
  const ceil = pitch - 0.45; // underside of the slab above

  const group = new THREE.Group();
  group.name = `place:${def.id}`;
  const owned = [];
  const anchors = {};
  const blocks = [];
  const lanes = [];
  const farLanes = [];
  const signs = [];
  const pools = [];
  const updaters = [];
  const lit = panelled({ seam: 1.0, grime: lantern ? 0.15 : 0.55 });
  const flat = vertexLambert();
  const glow = vertexGlow({ fogResist: 0.3 });
  const merge = new MergeBuilder();

  // Key angles on the walkable half.
  const A_STUB = Math.PI / 2; // +x: the stub corridor of cell doors
  const A_MOUTH = (3 * Math.PI) / 2; // −x: the way out (Tallow Row), or Lantern Close's lift lobby side
  const A_PIER = Math.PI; // −z: the lift pier
  const A_RAIL = Math.PI + 0.42; // the railing spot
  const A_BOARD = Math.PI - 0.36; // residents' board
  const A_STEWARD = Math.PI - 0.92; // the steward's office
  const stubHalf = 1.25;
  const mouthHalf = 1.6;
  const gapStub = (stubHalf + 0.15) / wallR;
  const gapMouth = (mouthHalf + 0.2) / wallR;
  const pierHalf = 1.3;
  const gapPier = (pierHalf + 0.1) / R;

  const addSign = (text, { sub, at, h = 0.6, double = false, style = {} }) => {
    signs.push({ entry: { text, sub, bg: P.sign, ink: P.ink, height: 72, ...style }, at, h, double });
  };
  /** A sign flat on the gallery wall at angle a, facing the axis. */
  const wallSign = (a, y, text, opts = {}) => {
    const [x, , z] = polar(wallR - 0.06, a);
    addSign(text, { at: { position: [x, y, z], rotationY: a + Math.PI }, ...opts });
  };

  // ---------------------------------------------------------------------------------------------------
  // The player's ring: the far half as a plain ring, the near half detailed with gaps.
  // ---------------------------------------------------------------------------------------------------
  ringParts(merge, { R, W, pitch, palette: P, lit, segments: 72, from: -Math.PI / 2, to: Math.PI / 2, mouths: [0], gaps: [[A_STUB, gapStub], [A_MOUTH - TAU, gapMouth]] });
  // Near half: slab (top and soffit), edge, parapet with a gap for the pier.
  const nearFrom = Math.PI / 2;
  const nearSpan = Math.PI;
  merge.add(annulus(R, wallR + 0.3, 72, nearFrom, nearSpan), { position: [0, 0, 0], color: P.floor }, lit);
  merge.add(annulus(R, wallR + 0.3, 72, nearFrom, nearSpan, true), { position: [0, -0.45, 0], color: shade(P.wall, 0.7) }, lit);
  merge.add(arcWall(R, 0.45, 72, nearFrom, nearSpan, false), { position: [0, -0.45, 0], color: shade(P.trim, 0.9) }, lit);
  ringParapet(merge, { R, palette: P, lit, segments: 96, from: nearFrom, to: A_PIER - gapPier, postEvery: 1.4 });
  ringParapet(merge, { R, palette: P, lit, segments: 96, from: A_PIER + gapPier, to: nearFrom + nearSpan, postEvery: 1.4 });
  // A worn walking line and drain grates along the gallery.
  merge.add(annulus(R + 1.6, R + 2.4, 72, nearFrom, nearSpan), { position: [0, 0.005, 0], color: shade(P.floor, 0.86) }, flat);

  // Near-half facade: wall pieces between the gaps, doors with numbers, lamps between them.
  const wallSpans = [
    [nearFrom + gapStub, nearFrom + nearSpan - gapMouth],
  ];
  const doorAngles = [];
  for (const [a0, a1] of wallSpans) {
    merge.add(arcWall(wallR, ceil, 72, a0, a1 - a0, true), { position: [0, 0, 0], color: P.wall }, lit);
    merge.add(arcWall(wallR - 0.03, 0.25, 72, a0, a1 - a0, true), { position: [0, 0, 0], color: shade(P.trim, 0.8) }, lit);
    const n = Math.round(((a1 - a0) * wallR) / 2.15);
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + 0.5) / n) * (a1 - a0);
      if (Math.abs(a - A_STEWARD) < 0.12 || Math.abs(a - A_BOARD) < 0.1) continue;
      doorAngles.push(a);
    }
  }
  // Cheeks of the two openings (stub and mouth), and their lintels.
  for (const [a, halfW] of [[A_STUB, stubHalf], [A_MOUTH, mouthHalf]]) {
    const tangent = [Math.cos(a), -Math.sin(a)];
    for (const s of [-1, 1]) {
      const [x, , z] = polar(wallR + 0.2, a);
      merge.add(box(0.5, ceil, 0.4), { position: [x + tangent[0] * s * (halfW + 0.2), 0, z + tangent[1] * s * (halfW + 0.2)], rotationY: a, color: P.trim }, lit);
    }
    const [x, , z] = polar(wallR, a);
    merge.add(box(halfW * 2 + 0.8, ceil - 2.9, 0.4), { position: [x, 2.9, z], rotationY: a, color: shade(P.wall, 0.95) }, lit);
  }
  doorAngles.forEach((a, i) => {
    const [x, , z] = polar(wallR - 0.02, a);
    merge.add(box(1.0, 2.1, 0.06), { position: [x, 0, z], rotationY: a, color: shade(P.dark, 1 + ((i * 7) % 5) * 0.08) }, flat);
    merge.add(box(1.16, 0.07, 0.08), { position: [x, 2.1, z], rotationY: a, color: P.metal }, flat);
    // Transom, lit or not.
    const [tx, , tz] = polar(wallR - 0.06, a);
    const on = rng() < (lantern ? 0.7 : 0.5);
    merge.add(plane(0.8, 0.3), { position: [tx, 2.38, tz], rotationY: a + Math.PI, color: on ? shade(rng() < 0.75 ? P.glow : P.cool, 0.7 + rng() * 0.3) : shade(P.dark, 1.4) }, glow);
    // A lamp between doors.
    if (i % 2 === 0) {
      const la = a + 1.07 / wallR;
      const [lx, , lz] = polar(wallR - 0.08, la);
      merge.add(box(0.22, 0.12, 0.08), { position: [lx, 2.75, lz], rotationY: la, color: shade(P.glow, 0.95) }, glow);
      pools.push({ x: lx * 0.94, z: lz * 0.94, w: 2.6, d: 2.6, color: P.glow });
    }
    // Clutter outside some doors: a crate, a pot, a pair of boots.
    if (rng() < (lantern ? 0.25 : 0.4)) {
      const ca = a + (rng() < 0.5 ? -1 : 1) * 0.8 / wallR;
      const [cx, , cz] = polar(wallR - 0.4, ca);
      merge.add(box(0.45, 0.3 + rng() * 0.4, 0.4), { position: [cx, 0, cz], rotationY: ca, color: P.shops[Math.floor(rng() * P.shops.length)] }, flat);
      blocks.push([cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3]);
    }
  });

  // ---------------------------------------------------------------------------------------------------
  // The stub corridor of cell doors (+x), with your door.
  // ---------------------------------------------------------------------------------------------------
  const stubLen = p.stubLength ?? 12;
  const sx0 = wallR - 0.2;
  const sx1 = wallR + stubLen;
  const stubH = 2.9;
  merge.add(box(stubLen + 0.4, 0.3, stubHalf * 2 + 0.6), { position: [(sx0 + sx1) / 2, -0.3, 0], color: shade(P.floor, 0.92) }, lit);
  merge.add(box(stubLen + 0.4, 0.3, stubHalf * 2 + 0.6), { position: [(sx0 + sx1) / 2, stubH, 0], color: shade(P.wall, 0.6) }, lit);
  merge.add(box(0.3, stubH, stubHalf * 2 + 0.6), { position: [sx1 + 0.15, 0, 0], color: shade(P.wall, 0.9) }, lit);
  const cellDoors = [];
  const letters = 'ABCDEFGHIJKL';
  const perSide = Math.max(3, Math.min(6, Math.floor((stubLen - 1.2) / 1.8)));
  const doorPitch = (stubLen - 1.2) / perSide;
  for (const sz of [-1, 1]) {
    merge.add(box(stubLen + 0.4, stubH, 0.3), { position: [(sx0 + sx1) / 2, 0, sz * (stubHalf + 0.15)], color: P.wall }, lit);
    for (let k = 0; k < perSide; k++) {
      const x = sx0 + 1.1 + k * doorPitch;
      const idx = sz < 0 ? k * 2 : k * 2 + 1;
      cellDoors.push({ x, sz, letter: letters[idx] ?? String(idx) });
    }
  }
  const prefix = lantern ? '0212' : '4417';
  const yours = lantern ? 'C' : String(p.playerDoor ?? '4417-K').split('-')[1] ?? 'K';
  const odile = lantern ? null : 'J';
  for (const d of cellDoors) {
    const z = d.sz * (stubHalf - 0.03);
    const mine = d.letter === yours;
    merge.add(box(0.85, 2.05, 0.06), { position: [d.x, 0, z], color: mine ? shade(P.dark, 1.6) : shade(P.dark, 1.15) }, flat);
    merge.add(box(1.0, 0.07, 0.08), { position: [d.x, 2.05, z], color: P.metal }, flat);
    merge.add(box(0.3, 0.16, 0.02), { position: [d.x + 0.05, 1.55, z - d.sz * 0.04], color: shade(P.glow, rng() < 0.6 ? 0.6 : 0.15) }, glow);
    // Status LED by each door; yours is the one you know.
    merge.add(box(0.05, 0.05, 0.03), { position: [d.x - 0.3, 1.25, z - d.sz * 0.04], color: mine ? '#3aff7a' : rng() < 0.85 ? '#2acc5a' : '#ffb030' }, glow);
    addSign(`${prefix}-${d.letter}`, { at: { position: [d.x, 2.3, z - d.sz * 0.05], rotationY: d.sz < 0 ? 0 : Math.PI }, h: 0.2, style: { bg: mine ? '#3a2a14' : P.sign, ink: mine ? '#ffd080' : P.ink, height: 48, mono: true } });
    if (d.letter === odile) {
      addSign('MEND · DARN · TURN', { at: { position: [d.x + 0.05, 1.35, z - d.sz * 0.05], rotationY: d.sz < 0 ? 0 : Math.PI }, h: 0.14, style: { bg: '#e8dcc0', ink: '#3a2a20', height: 48, bold: false } });
    }
  }
  // Stub light strip, a pipe run and a sign over the entrance.
  merge.add(box(stubLen - 1, 0.05, 0.25), { position: [(sx0 + sx1) / 2, stubH - 0.08, 0], color: shade(P.light, 0.8) }, glow);
  merge.add(cylinder(0.06, 0.06, stubLen, 6), { position: [(sx0 + sx1) / 2, stubH - 0.1, stubHalf - 0.1], rotation: [0, 0, Math.PI / 2], color: P.metal }, flat);
  wallSign(A_STUB + (stubHalf + 0.9) / wallR, 2.45, `CELLS ${prefix} A–L`, { h: 0.28, style: { mono: true } });
  pools.push({ x: (sx0 + sx1) / 2, z: 0, w: stubLen, d: 2.4, color: P.light });

  const myDoor = cellDoors.find((d) => d.letter === yours) ?? cellDoors[0];
  const theirDoor = cellDoors.find((d) => d.letter === odile);

  // ---------------------------------------------------------------------------------------------------
  // The mouth (−x): out to Tallow Row (or, at Lantern Close, the lift lobby side is the pier; the mouth is a
  // closed service door).
  // ---------------------------------------------------------------------------------------------------
  const mx0 = -(wallR - 0.2);
  const mLen = 7;
  const mx1 = mx0 - mLen;
  const mouthH = 3.1;
  merge.add(box(mLen + 0.4, 0.3, mouthHalf * 2 + 0.6), { position: [(mx0 + mx1) / 2, -0.3, 0], color: shade(P.floor, 0.9) }, lit);
  merge.add(box(mLen + 0.4, 0.3, mouthHalf * 2 + 0.6), { position: [(mx0 + mx1) / 2, mouthH, 0], color: shade(P.wall, 0.55) }, lit);
  for (const sz of [-1, 1]) merge.add(box(mLen + 0.4, mouthH, 0.3), { position: [(mx0 + mx1) / 2, 0, sz * (mouthHalf + 0.15)], color: shade(P.wall, 0.85) }, lit);
  const toRow = (def.exits ?? []).find((e) => e.id === 'toRow');
  if (toRow) {
    // The far end opens onto the Row: a cheap slice of it seen through the doorway (an impostor, not walkable).
    // The Row runs across the opening (along z): its floor and slidewalk, the opposite side's three tiers of
    // shopfronts with lit signs and windows, ceiling strips running off both ways into haze, and a far-crowd lane
    // of people crossing the doorway. Sized so the view cone from anywhere on the gallery never sees past it.
    {
      const RP = paletteOf('ostrevane');
      const rx0 = mx1; // the doorway
      const across = 11; // to the Row's far side
      const rx1 = rx0 - across;
      const half = 24; // along the Row, each way
      const rowH = 22;
      merge.add(box(across + 0.4, 0.3, half * 2), { position: [(rx0 + rx1) / 2, -0.3, 0], color: shade(RP.floor, 1.05) }, lit);
      merge.add(box(3, 0.04, half * 2), { position: [rx0 - 4.5, 0, 0], color: shade(RP.floor, 0.7) }, flat); // the slidewalk
      for (let z = -half + 1; z < half; z += 2.4) merge.add(box(3, 0.01, 0.06), { position: [rx0 - 4.5, 0.04, z], color: shade(RP.floor, 0.55) }, flat);
      merge.add(box(0.4, rowH, half * 2), { position: [rx1 - 0.2, 0, 0], color: shade(RP.wall, 0.9) }, lit); // far side
      merge.add(box(across + 0.4, 0.4, half * 2), { position: [(rx0 + rx1) / 2, rowH, 0], color: shade(RP.wall, 0.5) }, lit); // ceiling
      // The near side's wall either side of the doorway (seen at an angle from inside the mouth).
      for (const s of [-1, 1]) merge.add(box(0.4, rowH, half - mouthHalf - 0.3), { position: [rx0 + 0.2, 0, s * (mouthHalf + 0.3 + (half - mouthHalf - 0.3) / 2)], color: shade(RP.wall, 0.85) }, lit);
      merge.add(box(0.4, rowH - mouthH, mouthHalf * 2 + 0.6), { position: [rx0 + 0.2, mouthH, 0], color: shade(RP.wall, 0.85) }, lit);
      // Three tiers of shopfronts on the far side: fronts, lit windows and sign bands; galleries between tiers.
      const tierH = 6.5;
      for (let tier = 0; tier < 3; tier++) {
        const y0 = tier * tierH;
        for (let z = -half + 2; z < half - 2; z += 4.2) {
          const c = RP.shops[Math.floor(rng() * RP.shops.length)];
          merge.add(box(0.3, 3.2, 3.8), { position: [rx1 + 0.1, y0, z], color: c }, flat);
          const lit1 = rng() < (tier === 0 ? 0.85 : 0.55);
          merge.add(plane(3.0, 1.9), { position: [rx1 + 0.27, y0 + 1.1, z], rotationY: Math.PI / 2, color: lit1 ? shade(RP.light, 0.6 + rng() * 0.35) : shade(c, 0.5) }, glow);
          merge.add(plane(3.2, 0.5), { position: [rx1 + 0.27, y0 + 2.75, z], rotationY: Math.PI / 2, color: shade(rng() < 0.5 ? RP.accent : RP.light, 0.75 + rng() * 0.25) }, glow);
        }
        if (tier > 0) {
          merge.add(box(2.2, 0.3, half * 2), { position: [rx1 + 1.1, y0 - 0.3, 0], color: shade(RP.floor, 0.8) }, lit); // gallery
          merge.add(box(0.06, 1.0, half * 2), { position: [rx1 + 2.15, y0, 0], color: RP.metal ?? '#7a7468' }, flat); // its rail
        }
      }
      // Ceiling strips along the Row, converging into the haze each way.
      for (const sx of [rx0 - 2.5, rx0 - 6.5, rx1 + 3]) {
        for (let z = -half + 1.5; z < half; z += 4) merge.add(box(0.5, 0.08, 2.6), { position: [sx, rowH - 0.6, z], color: shade(RP.light, 0.85) }, glow);
      }
      // Haze at both ends of the slice, so the Row runs on rather than stopping.
      for (const s of [-1, 1]) merge.add(plane(across, rowH), { position: [(rx0 + rx1) / 2, rowH / 2, s * (half - 0.1)], rotationY: s < 0 ? 0 : Math.PI, color: shade(RP.haze, 0.95) }, glow);
      pools.push({ x: rx0 - 5, z: 0, w: across - 1, d: 14, color: '#ffe0b0' });
      // People crossing the doorway, both ways along the Row (and on the slidewalk).
      farLanes.push({ from: [rx0 - 2.2, 0, -half + 2], to: [rx0 - 2.2, 0, half - 2], width: 2.4, count: 26 });
      farLanes.push({ from: [rx0 - 4.5, 0.05, half - 2], to: [rx0 - 4.5, 0.05, -half + 2], width: 2.2, count: 18, speed: 4, oneWay: true });
      farLanes.push({ from: [rx1 + 2.5, 0, -half + 2], to: [rx1 + 2.5, 0, half - 2], width: 2.4, count: 18 });
      farLanes.push({ from: [rx1 + 1.1, tierH, half - 2], to: [rx1 + 1.1, tierH, -half + 2], width: 1.2, count: 10 });
    }
    for (let x = mx0 - 1; x > mx1; x -= 2) merge.add(box(0.25, 0.05, 1.2), { position: [x, mouthH - 0.08, 0], color: shade(P.light, 0.8) }, glow);
    addSign('TALLOW ROW →', { sub: 'LEVEL −62 · RING LINE VIA CANTLE RAMP', at: { position: [mx0 + 0.15, 2.35, 0], rotationY: Math.PI / 2 }, h: 0.45, style: { bg: P.sign, border: P.accent } });
    pools.push({ x: (mx0 + mx1) / 2, z: 0, w: mLen, d: 3, color: '#ffe0b0' });
  } else {
    merge.add(box(0.2, mouthH, mouthHalf * 2), { position: [mx1 + 0.1, 0, 0], color: shade(P.metal, 0.7) }, flat);
    addSign('SERVICE · NO ENTRY', { at: { position: [mx1 + 0.25, 1.8, 0], rotationY: Math.PI / 2 }, h: 0.3 });
  }

  // ---------------------------------------------------------------------------------------------------
  // The pier out to the lift column (−z).
  // ---------------------------------------------------------------------------------------------------
  const colR = 6.4;
  const pierEnd = colR + 1.9;
  const pz0 = -(R + 0.1);
  const pz1 = -pierEnd;
  const pierLen = Math.abs(pz0 - pz1);
  const pierMid = (pz0 + pz1) / 2;
  merge.add(box(pierHalf * 2, 0.4, pierLen), { position: [0, -0.4, pierMid], color: shade(P.floor, 0.95) }, lit);
  merge.add(box(pierHalf * 2 + 0.3, 0.25, pierLen), { position: [0, -0.65, pierMid], color: shade(P.trim, 0.8) }, lit);
  for (const sx of [-1, 1]) {
    merge.add(box(0.06, 0.06, pierLen), { position: [sx * pierHalf, 1.05, pierMid], color: P.metal }, flat);
    merge.add(box(0.03, 0.03, pierLen), { position: [sx * pierHalf, 0.6, pierMid], color: shade(P.metal, 0.8) }, flat);
    for (let z = Math.min(pz0, pz1); z <= Math.max(pz0, pz1) + 0.01; z += 1.2) merge.add(box(0.05, 1.05, 0.05), { position: [sx * pierHalf, 0, z], color: P.metal }, flat);
    // Hazard edge.
    merge.add(box(0.12, 0.02, pierLen), { position: [sx * (pierHalf - 0.15), 0.001, pierMid], color: '#c8a030' }, flat);
  }
  // Struts under the pier back to the ring below.
  for (const sx of [-1, 1]) merge.add(beam([sx * pierHalf, -0.6, pz1 + 0.5], [sx * pierHalf, -pitch + 0.2, pz0 - 0.3], 0.18), { position: [0, 0, 0], color: shade(P.trim, 0.7) }, lit);
  // The lift gate at the end of the pier (closed unless your residence grade allows it).
  merge.add(box(pierHalf * 2, 0.15, 0.15), { position: [0, 2.4, pz1 + 0.1], color: P.metal }, flat);
  for (const sx of [-1, 1]) merge.add(box(0.15, 2.4, 0.15), { position: [sx * pierHalf, 0, pz1 + 0.1], color: P.metal }, flat);
  for (let k = 0; k < 9; k++) merge.add(box(0.04, 2.2, 0.04), { position: [-pierHalf + 0.15 + k * ((pierHalf * 2 - 0.3) / 8), 0, pz1 + 0.12], color: shade(P.metal, 0.8) }, flat);
  const liftExit = (def.exits ?? []).find((e) => e.mode === 'lift');
  const liftLabel = lantern ? 'LIFT · LEVEL −62 AND BELOW' : 'LIFT · RESIDENCE GRADE B · LEVELS −53 TO −40';
  addSign(liftLabel, { at: { position: [0, 2.75, pz1 + 0.2], rotationY: 0 }, h: 0.32, double: true, style: { bg: '#1a2a3a', ink: '#d8ecff', border: '#5a8ac8' } });
  // The lift panel on a post at the pier root.
  const A_PANEL = A_PIER + (pierHalf + 0.7) / R;
  const panelPos = polar(R + 0.5, A_PANEL);
  // A post on the railing beside the pier root, its face turned to the gallery.
  {
    const face = A_PANEL; // facing outward, toward whoever stands on the gallery
    const fx = Math.sin(face);
    const fz = Math.cos(face);
    merge.add(box(0.3, 1.25, 0.2), { position: panelPos, rotationY: face, color: P.metal }, flat);
    merge.add(box(0.26, 0.4, 0.02), { position: [panelPos[0] + fx * 0.11, 1.05, panelPos[2] + fz * 0.11], rotationY: face, color: '#1a3a4a' }, glow);
    for (let k = 0; k < 6; k++) {
      const off = -0.06 + (k % 3) * 0.06;
      merge.add(box(0.03, 0.03, 0.01), { position: [panelPos[0] + fx * 0.125 + Math.cos(face) * off, 1.12 + Math.floor(k / 3) * 0.12, panelPos[2] + fz * 0.125 - Math.sin(face) * off], rotationY: face, color: k === 1 ? '#9fe6ff' : '#2a4a5a' }, glow);
    }
  }
  blocks.push([panelPos[0] - 0.2, panelPos[2] - 0.15, panelPos[0] + 0.2, panelPos[2] + 0.15]);
  pools.push({ x: 0, z: pz1 - 1, w: 3, d: 3, color: '#9fe6ff' });

  // ---------------------------------------------------------------------------------------------------
  // The steward's office and the residents' board (Hive 12), the population sign.
  // ---------------------------------------------------------------------------------------------------
  const hasSteward = (def.hotspots ?? []).some((h) => h.id === 'stewardOffice');
  if (hasSteward) {
    const a = A_STEWARD;
    const [ox, , oz] = polar(wallR - 0.05, a);
    // A glazed office front: lit interior, counter hatch, a bell.
    merge.add(box(3.0, 2.5, 0.12), { position: [ox, 0, oz], rotationY: a, color: shade(P.trim, 0.9) }, lit);
    const [gx, , gz] = polar(wallR - 0.13, a);
    merge.add(plane(2.4, 1.2), { position: [gx, 1.65, gz], rotationY: a + Math.PI, color: shade(P.glow, 0.8) }, glow);
    const [cx, , cz] = polar(wallR - 0.4, a);
    merge.add(box(2.6, 0.1, 0.55), { position: [cx, 1.0, cz], rotationY: a, color: shade(P.trim, 1.1) }, flat);
    merge.add(box(2.6, 1.0, 0.1), { position: [cx, 0, cz + Math.cos(a) * 0.25], rotationY: a, color: shade(P.trim, 0.75) }, flat);
    merge.add(cylinder(0.06, 0.08, 0.06, 8), { position: [cx + Math.cos(a) * 0.8, 1.1, cz - Math.sin(a) * 0.8], color: '#c8a050' }, flat);
    wallSign(a, 2.75, "STEWARD · HIVE 12", { sub: 'RENTS · NOTICES · HOLD · 08:00–20:00', h: 0.42, style: { border: P.accent, height: 80 } });
    pools.push({ x: cx * 0.93, z: cz * 0.93, w: 3, d: 3, color: P.glow });
  }
  // The population sign: big enamel letters over the gallery, which Hollis polishes on Restday mornings.
  const popSign = p.sign ?? (lantern ? 'LANTERN CLOSE · LEVEL −53 · RESIDENCE GRADE B' : 'HIVE 12 · 38,416 RESIDENTS · AIR GRADE C');
  {
    const a = (A_STEWARD + A_BOARD) / 2;
    wallSign(a, 3.15, popSign, { h: 0.5, style: { bg: lantern ? '#2a2a3a' : '#1a2420', ink: lantern ? '#ffe8b0' : '#e8f0d8', border: lantern ? '#c8a050' : '#8ab08a', height: 90 } });
  }
  const hasBoard = (def.hotspots ?? []).some((h) => h.id === 'residentsBoard');
  if (hasBoard) {
    const a = A_BOARD;
    const lines = lantern
      ? ['QUIET HOURS 22:00–06:00 · PLEASE', 'PLANT SWAP · RESTDAY · LANDING', 'METER READINGS: SEE STEWARD', 'WELCOME, NEW NEIGHBOURS']
      : ['RENT DUE RESTDAY 12:00 · NO EXCEPTIONS', 'LIFT GRADE B ONLY · DO NOT ASK', 'WATER CUT · TRIDAY 02–05', 'LOST: ONE GLOVE, LEFT HAND', '4417-J · MENDING · FAIR PRICES', 'COIN DROPPED? IT IS GONE. — H.V.'];
    const tex = boardTexture(lines, { bg: '#2a241c', ink: '#e8dcc0', width: 512, lineHeight: 34, title: "RESIDENTS' BOARD" });
    owned.push(tex);
    const mat = signFace(tex, { fogResist: 0.1 });
    owned.push(mat);
    const w = 2.0;
    const h = w / tex.userData.aspect;
    const mesh = new THREE.Mesh(plane(w, h), mat);
    const [x, , z] = polar(wallR - 0.07, a);
    mesh.position.set(x, 1.55, z);
    mesh.rotation.y = a + Math.PI;
    owned.push(mesh.geometry);
    group.add(mesh);
    const [fx, , fz] = polar(wallR - 0.04, a);
    merge.add(box(w + 0.2, h + 0.2, 0.05), { position: [fx, 1.55 - h / 2 - 0.1, fz], rotationY: a, color: '#4a3a28' }, flat);
  }

  // ---------------------------------------------------------------------------------------------------
  // Backdrop: the other rings, the columns, the sparks.
  // ---------------------------------------------------------------------------------------------------
  const shaft = shaftRings({
    palette: P, diameter: R * 2, ringWidth: W, levelPitch: pitch, topLevel: p.topLevel ?? cfg.topLevel, bottomLevel: p.bottomLevel ?? cfg.bottomLevel,
    rings: p.rings ?? cfg.rings, level, seed: 12 + (lantern ? 5 : 0), mouths: [A_STUB, A_MOUTH, 0.35, 2.4, 4.1],
  });
  group.add(shaft.group);
  const topY = shaft.levelY(p.topLevel ?? cfg.topLevel);
  const bottomY = shaft.levelY(p.bottomLevel ?? cfg.bottomLevel);
  const columnsAt = [0, 1, 2].map((k) => {
    const a = A_PIER + (k * TAU) / 3;
    return [Math.sin(a) * colR, Math.cos(a) * colR];
  });
  const columns = gravColumns({ columns: columnsAt, radius: 1.6, bottom: bottomY - 6, top: topY + 2, discs: 5, palette: P, seed: 4 + (lantern ? 3 : 0) });
  group.add(columns.group);
  updaters.push((dt) => columns.update(dt));
  // Welding sparks far below: work sites on the lower rings.
  const srng = rngFrom(91);
  const sites = [];
  for (let k = 0; k < (RENDER.quality === 'low' ? 5 : 9); k++) {
    const L = -74 - Math.floor(srng() * 62);
    const a = srng() * TAU;
    // On the slab edges and on hanging cradles just out in the void, where the welders can be seen from above.
    sites.push(polar(R - 0.3 - srng() * 1.6, a, shaft.levelY(L) - 0.2 - srng() * 1.5));
  }
  const spark = sparks({ sites, perSite: 70, scale: 600 });
  group.add(spark.points);
  updaters.push((dt) => spark.update(dt));
  // Each site's cradle: a little platform on two cables (one merged mesh with the rest of the fittings).
  for (const [x, y, z] of sites) {
    merge.add(box(1.4, 0.08, 0.8), { position: [x, y - 0.25, z], rotationY: Math.atan2(x, z), color: shade(P.metal, 0.7) }, flat);
    merge.add(box(0.03, 6, 0.03), { position: [x, y - 0.2, z], color: P.metal }, flat);
  }

  // ---------------------------------------------------------------------------------------------------
  // Signs: one atlas, one mesh.
  // ---------------------------------------------------------------------------------------------------
  {
    const { texture, rects } = signAtlas(signs.map((s) => s.entry), { width: 2048 });
    owned.push(texture);
    const mat = signFace(texture, { fogResist: 0.2 });
    owned.push(mat);
    const sm = new MergeBuilder();
    signs.forEach((s, k) => {
      const rect = rects[k];
      const g = atlasPlane(s.h * rect.aspect, s.h, rect);
      const [x, y, z] = s.at.position;
      sm.add(g, { position: [x, y, z], rotationY: s.at.rotationY }, mat);
      if (s.double) sm.add(g, { position: [x - Math.sin(s.at.rotationY) * 0.03, y, z - Math.cos(s.at.rotationY) * 0.03], rotationY: s.at.rotationY + Math.PI }, mat);
      g.dispose();
    });
    [...sm.build().children].forEach((m) => {
      m.name = 'signs';
      owned.push(m.geometry);
      group.add(m);
    });
  }
  const poolBatch = lightPools(pools, { opacity: 0.45 });
  owned.push(poolBatch);
  group.add(poolBatch.mesh);

  [...merge.build().children].forEach((m) => {
    m.name = m.material === lit ? 'architecture' : m.material === flat ? 'fittings' : 'glows';
    owned.push(m.geometry);
    group.add(m);
  });

  // ---------------------------------------------------------------------------------------------------
  // Light
  // ---------------------------------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight('#e8f0ff', mixHex(P.floor, P.glow, 0.25).multiplyScalar(1.1), 1.0);
  group.add(hemi);
  const points = [];
  const lamp = new THREE.PointLight(P.glow, 6, 14, 1.3);
  lamp.position.set(...polar(wallR - 1.2, A_STEWARD + 0.2, 2.8));
  group.add(lamp);
  points.push(lamp);
  const pierLamp = new THREE.PointLight('#9fe6ff', 4, 12, 1.5);
  pierLamp.position.set(0, 2.6, pz1 - 0.6);
  group.add(pierLamp);
  points.push(pierLamp);

  // ---------------------------------------------------------------------------------------------------
  // Anchors
  // ---------------------------------------------------------------------------------------------------
  const standR = wallR - 1.5;
  const atWall = (a, off = 1.5) => {
    const [x, , z] = polar(wallR - off, a);
    return { x, y: 0, z, heading: a, radius: 1.7 }; // facing outward, at the wall
  };
  const ids = new Set([...(def.hotspots ?? []).map((h) => h.id), ...(def.exits ?? []).map((e) => e.id), ...(def.entries ?? [])]);
  if (ids.has('stewardOffice')) anchors.stewardOffice = { ...atWall(A_STEWARD, 1.35), radius: 2.0 };
  if (ids.has('residentsBoard')) anchors.residentsBoard = atWall(A_BOARD, 1.3);
  if (ids.has('railing')) {
    const [x, , z] = polar(R + 0.75, A_RAIL);
    anchors.railing = { x, y: 0, z, heading: A_RAIL + Math.PI, radius: 1.8 };
  }
  if (ids.has('liftPanel')) {
    const [x, , z] = polar(R + 1.35, A_PANEL);
    anchors.liftPanel = { x, y: 0, z, heading: A_PANEL + Math.PI, radius: 1.3 };
  }
  // The lift exit at the gate; its entry just behind it on the pier.
  for (const e of def.exits ?? []) {
    if (e.mode === 'lift') anchors[e.id] = { x: 0, y: 0, z: pz1 - 0.9, heading: 0, radius: 1.6 };
  }
  // Your door, Odile's door, the stub.
  const doorAnchor = (d, radius = 1.0) => ({ x: d.x, y: 0, z: d.sz * (stubHalf - 0.75), heading: d.sz < 0 ? Math.PI : 0, radius });
  for (const id of ['toCell']) if (ids.has(id)) anchors[id] = doorAnchor(myDoor, 1.0);
  if (ids.has('odileDoor') && theirDoor) anchors.odileDoor = doorAnchor(theirDoor, 0.95);
  if (ids.has('toRow')) anchors.toRow = { x: mx1 + 1.3, y: 0, z: 0, heading: -Math.PI / 2, radius: 1.8 };
  // Entries.
  // Out of your door you turn toward the gallery (−x, down the stub): the camera arm then runs along the stub
  // instead of into the facing wall, and the first thing in view is the opening onto the well (§15).
  if (ids.has('fromCell')) anchors.fromCell = { x: myDoor.x, y: 0, z: myDoor.sz * (stubHalf - 0.95), heading: -Math.PI / 2, radius: 1 };
  if (ids.has('fromRow')) anchors.fromRow = { x: mx1 + 2.8, y: 0, z: 0, heading: Math.PI / 2, radius: 1 };
  if (ids.has('fromLift')) anchors.fromLift = { x: 0, y: 0, z: pz1 - 2.0, heading: Math.PI, radius: 1 };
  if (ids.has('start')) anchors.start = { ...atWall(Math.PI, 1.8), heading: 0 };
  // Anything else the def grows: spread along the wall between the board and the mouth.
  let spare = 0;
  for (const id of ids) {
    if (anchors[id]) continue;
    anchors[id] = atWall(Math.PI + 0.9 + spare * 0.18, 1.4);
    spare++;
  }
  // NPC spots: Hollis behind his counter; Odile at her door.
  if (anchors.stewardOffice) {
    const [x, , z] = polar(wallR + 0.6, A_STEWARD);
    anchors['npc:hollis'] = { x, y: 0, z, heading: A_STEWARD + Math.PI, radius: 1.2 };
  }
  if (theirDoor) anchors['npc:odile'] = { x: theirDoor.x - 0.55, y: 0, z: theirDoor.sz * (stubHalf - 0.45), heading: theirDoor.sz < 0 ? 0 : Math.PI, radius: 1.2 };

  // ---------------------------------------------------------------------------------------------------
  // Walk: the arc as many small rects, plus the stub, the mouth and the pier.
  // ---------------------------------------------------------------------------------------------------
  // Each piece is the bounding box of a short arc segment, and neighbours must OVERLAP (angularly and radially):
  // Player steps only test the end point, so even a 1 cm seam between two boxes is a wall at 60 fps (a 2.7 cm
  // step). The segments are kept short instead of shrunk, because a box's corner pokes past its segment by about
  // half the segment's length on the diagonals; at da = 0.022 that is ≤ 0.2 m, inside the 0.32 m wall margin
  // and the 0.65 m railing margin. Overlap: 0.004 rad (≈7 cm) each side, and 0.06 m between bands.
  const rects = [];
  const rIn = R + 0.65;
  const rOut = wallR - 0.32;
  const bands = [[rIn, R + 1.81], [R + 1.75, R + 2.91], [R + 2.85, rOut]];
  const steps = Math.ceil(nearSpan / 0.022);
  const da = nearSpan / steps;
  const pad = 0.004;
  for (let s = 0; s < steps; s++) {
    const a0 = nearFrom + s * da - pad;
    const a1 = nearFrom + (s + 1) * da + pad;
    for (const [r0, r1] of bands) {
      const xs = [];
      const zs = [];
      for (const r of [r0, r1]) for (const aa of [a0, (a0 + a1) / 2, a1]) {
        xs.push(Math.sin(aa) * r);
        zs.push(Math.cos(aa) * r);
      }
      rects.push([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]);
    }
  }
  rects.push([wallR - 0.6, -(stubHalf - 0.32), sx1 - 0.35, stubHalf - 0.32]); // the stub
  rects.push([mx1 + 0.5, -(mouthHalf - 0.35), -(wallR - 0.6), mouthHalf - 0.35]); // the mouth
  // The pier, run back through the parapet gap until it overlaps the gallery's inner band (rIn + 0.3), so the
  // lift is reachable from the ring and the ring from the lift.
  rects.push([-(pierHalf - 0.32), -(rIn + 0.3), pierHalf - 0.32, pz1 - 0.4]);

  // ---------------------------------------------------------------------------------------------------
  // Lanes
  // ---------------------------------------------------------------------------------------------------
  const arcPoints = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [Math.sin(a) * r, Math.cos(a) * r];
  });
  // Flow: from the mouth round the gallery to the stub (and on round the far side, out of reach).
  lanes.push({ id: 'gallery', kind: 'flow', points: [[mx1 + 0.5, 0.4], [-(wallR - 0.8), 0.4], ...arcPoints(R + 2.3, A_MOUTH - 0.08, A_STUB + 0.08, 24), [wallR - 0.4, -0.3], [sx1 - 0.6, -0.3]], width: 1.4, weight: 1 });
  lanes.push({ id: 'galleryOuter', kind: 'flow', points: arcPoints(wallR - 0.9, A_MOUTH - 0.05, A_STUB + 0.05, 24), width: 0.8, weight: 0.6 });
  if (anchors.stewardOffice) {
    const a0 = A_STEWARD;
    lanes.push({ id: 'stewardOffice', kind: 'queue', points: [polar(wallR - 1.0, a0), polar(wallR - 1.3, a0 - 0.08), polar(wallR - 1.3, a0 - 0.35)].map(([x, , z]) => [x, z]), width: 0.7, weight: 1, slots: 8 });
  }
  // Loiter: leaning on the railing, by the board, outside doors.
  const leaners = [];
  for (let k = 0; k < 8; k++) {
    const a = nearFrom + 0.2 + rng() * (nearSpan - 0.4);
    if (Math.abs(a - A_PIER) < gapPier + 0.05) continue;
    const [x, , z] = polar(R + 0.6, a);
    leaners.push([x, z]);
  }
  lanes.push({ id: 'railing:lean', kind: 'loiter', points: leaners, width: 0.4, weight: 0.5, pose: 'lean' });
  const loiter = [];
  for (const a of doorAngles.filter((_, i) => i % 4 === 1)) {
    const [x, , z] = polar(wallR - 0.7, a + 0.6 / wallR);
    loiter.push([x, z]);
  }
  lanes.push({ id: 'loiter', kind: 'loiter', points: loiter, width: 0.5, weight: 0.5 });

  // Far lanes: chords along the far side's galleries, above and below; people on the other rings.
  const farTotal = def.crowd?.far ?? 400;
  const chords = [];
  for (const L of shaft.levels) {
    const dy = shaft.levelY(L);
    if (Math.abs(dy) > 120 || L === level) continue;
    if (rng() > 0.55) continue;
    const a0 = rng() * TAU;
    const span = 0.45 + rng() * 0.3;
    const [x0, , z0] = polar(R + 2.2, a0);
    const [x1, , z1] = polar(R + 2.2, a0 + span);
    chords.push({ from: [x0, dy, z0], to: [x1, dy, z1], width: 1.4 });
  }
  chords.forEach((c) => farLanes.push({ ...c, count: Math.max(2, Math.round(farTotal / Math.max(1, chords.length))) }));

  // ---------------------------------------------------------------------------------------------------
  // Vantage: out over the void from the pier, looking across and up the well.
  // ---------------------------------------------------------------------------------------------------
  const vantage = { pos: [-3.4, 3.2, -9.8], look: [-1, 22, 14] }; // just past the lift gate, clear of its sign
  anchors.vantage = { x: vantage.pos[0], y: vantage.pos[1], z: vantage.pos[2], heading: 0, radius: 0 };

  const schedule = def.lightSchedule ?? 'ostrevane';
  return {
    group,
    anchors,
    walk: { rects, blocks, floorY: 0, ceilingY: ceil - 0.2 },
    lanes,
    farLanes,
    lights: { hemi, points, stripMaterials: shaft.stripMaterials, hemiScale: lantern ? 3.0 : 2.8, waveReach: 700 },
    fog: { color: shade(P.below, 2.2).getStyle(), density: 0.0022, phaseMix: 0.35 },
    far: 1400,
    camera: { min: CAMERA.zoom[0], max: CAMERA.zoom[1], minPitch: -70 * DEG, maxPitch: 85 * DEG },
    vantage,
    update(dt, t) {
      // Windows wake by the Ostrevane hour (shift changes blink whole levels).
      shaft.update(localHour(t ?? 0, schedule));
      for (const fn of updaters) fn(dt, t);
    },
    onLight(light) {
      shaft.setLight(light);
      lamp.intensity = 3 + 5 * (1 - light.panels);
    },
    dispose() {
      for (const thing of owned) thing.dispose?.();
      shaft.dispose();
      columns.dispose();
      spark.dispose();
    },
  };
}
