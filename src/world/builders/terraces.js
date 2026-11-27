// Owner: P5 — World: away places.
// `terraces` builder (§7.2 #8): the Greenlit Terraces, Ring Line stop 4. A 60 × 40 m terrace overlooking
// tiers of hydroponic racks under magenta grow light, stepping down and away for two kilometres. The best
// air you can reach on a fare of 2 cr.
import * as THREE from 'three';
import { box, cylinder } from '../kit/geometry.js';
import { makePlace, shapeGeometry, instanced, cardBatch, radialTexture, softPoints, bench, seats, q, headingTo } from './hall.js';

const TIERS = 40;
const TIER_DEPTH = 50; // metres each tier runs away from you
const TIER_DROP = 6; // and how far each steps down
const ROWS_PER_TIER = 6;
const CEILING = 130;
const FIRST_DROP = 12; // the terrace stands this far above the first tier

export function build(def, kit, rng) {
  const P = makePlace(def, 'terraces');
  const params = def.params ?? {};
  const W = params.width ?? 60;
  const D = params.depth ?? 40;
  const hx = W / 2;
  const hz = D / 2;
  const reach = (params.recessionKm ?? 2) * 1000;
  const r = () => rng();

  const deck = '#5a6050';
  const leaf = '#4a8a3a';
  const magenta = '#ff6ae0';

  // =================================================================================================
  // The terrace: deck, railings on three sides, the cavern wall behind with the station mouth
  // =================================================================================================
  P.box(0, -0.6, 0, W, 0.6, D, deck);
  for (let x = -hx + 2; x < hx; x += 2) P.box(x, 0, 0, 0.04, 0.004, D, '#4e5446');
  // A drainage grate band along the edge.
  P.box(0, 0.002, -hz + 1.2, W, 0.004, 0.8, '#3a3e34');
  // The deck's underside and its supports: the terrace is a balcony over the first tier.
  P.box(0, -3, -hz + 2, W, 2.4, 4, '#3e4436');
  for (let x = -hx + 5; x < hx; x += 10) P.box(x, -FIRST_DROP, -hz + 4, 1.2, FIRST_DROP - 0.6, 1.2, '#3e4436');
  P.box(0, -FIRST_DROP, -hz - 2.5, W + 8, FIRST_DROP - 0.6, 0.6, '#3a4034'); // the terrace's face
  // Railings: posts, a top rail, and glass panels between.
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ry = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
    const n = Math.round(len / 2);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      P.box(x0 + (x1 - x0) * k, 0, z0 + (z1 - z0) * k, 0.08, 1.1, 0.08, '#2a2e26');
    }
    P.add(box(len, 0.08, 0.14), { position: [(x0 + x1) / 2, 1.1, (z0 + z1) / 2], rotationY: ry, color: '#8a9a6a' });
    P.glass((x0 + x1) / 2, 0.6, (z0 + z1) / 2, len, 1.0, ry, '#d8f0d0');
  };
  rail(-hx, -hz, hx, -hz);
  rail(-hx, -hz, -hx, hz - 6);
  rail(hx, -hz, hx, hz - 6);
  // The cavern wall behind, with lit windows of the growers' offices and the station mouth.
  P.span(-hx - 300, hz, hx + 300, hz + 1, -FIRST_DROP - 10, CEILING + FIRST_DROP + 10, '#4c5444');
  for (let x = -hx - 120; x < hx + 120; x += 7) {
    if (Math.abs(x) < 9) continue;
    for (let y = 8; y < 60; y += 6) if (r() < 0.55 - y * 0.006) P.glow(x, y, hz - 0.05, 3, 1.6, 0.05, r() < 0.75 ? '#f0e0b8' : '#ffb8f0');
  }
  // Side walls of the terrace bay (the balcony sits in a notch in the cavern wall).
  for (const sx of [-1, 1]) P.span(sx * hx, hz - 6, sx * (hx + 1), hz, 0, 7, '#4c5444');

  // The station mouth.
  P.glow(0, 0, hz - 0.1, 8, 4.4, 0.05, '#c8b890');
  P.box(0, 4.4, hz - 0.4, 10, 1.4, 0.8, '#2a2e26');
  P.sign('RING LINE · STOP 4 · GREENLIT TERRACES', 0, 5.1, hz - 0.85, Math.PI, 0.5, { bg: '#1a1c16', ink: '#d8f0b0' });
  for (const sx of [-1, 1]) P.box(sx * 4.6, 0, hz - 0.5, 1.2, 4.4, 1.0, '#2a2e26');
  P.anchor('rideHome', 0, hz - 1.6, 0, 2.0);
  P.anchor('fromJunction', 1.6, hz - 3.4, Math.PI, 1);
  P.sign('GREENLIT TERRACES · HYDROPONIC REACH', 0, 13, hz - 0.1, Math.PI, 2.2, { bg: '#1a1c16', ink: '#d8f0b0' });
  P.board(['TIER 1 OF 40', `${Number(def.census?.value ?? 2300000).toLocaleString('en-US')} FED FROM THESE RACKS`, 'AIR GRADE A · BREATHE AS YOU LIKE'], -14, 3.2, hz - 0.1, Math.PI, 5.2,
    { bg: '#1a1c16', ink: '#d8f0b0', lineHeight: 30 });

  // =================================================================================================
  // The tiers below: racks in rows, stepping down and away; grow lamps over every row
  // =================================================================================================
  const rackGeo = shapeGeometry((add) => {
    // A 20 m rack segment: frame, four shelves of greens, drip trays, with its length along x.
    add(box(20, 0.12, 1.2), { position: [0, 0.25, 0], color: '#3a3e34' });
    for (let s = 0; s < 4; s++) {
      const y = 0.4 + s * 0.6;
      add(box(20, 0.06, 1.2), { position: [0, y, 0], color: '#5a6050' });
      add(box(19.6, 0.32, 1.0), { position: [0, y + 0.06, 0], color: s % 2 ? '#4a8a3a' : '#5a9a40' });
    }
    for (const x of [-9.9, -5, 0, 5, 9.9]) for (const z of [-0.55, 0.55]) add(box(0.06, 2.9, 0.06), { position: [x, 0, z], color: '#2a2e26' });
  });
  const lampGeo = P.own(new THREE.BoxGeometry(1, 1, 1));
  const growMat = P.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(magenta).multiplyScalar(1.3), fog: true }));
  P.stripMaterials.push(growMat); // the grow lamps keep the sector's day: dim at night, like the panels
  const nearTiers = 6;
  const segsPerRow = 20; // ±200 m of detailed racks on the near tiers
  const racks = instanced(P, rackGeo, nearTiers * ROWS_PER_TIER * segsPerRow);
  const farRows = instanced(P, shapeGeometry((add) => {
    add(box(1, 2.4, 1.2), { position: [0, 0, 0], color: '#4a7a3a' });
    add(box(1, 0.2, 1.4), { position: [0, 2.4, 0], color: '#3a3e34' });
  }), q(TIERS * ROWS_PER_TIER * 2));
  const lamps = new THREE.InstancedMesh(lampGeo, growMat, q(TIERS * ROWS_PER_TIER * 2) + nearTiers * ROWS_PER_TIER * segsPerRow);
  lamps.count = 0;
  lamps.frustumCulled = false;
  P.own(lamps);
  P.group.add(lamps);
  const m = new THREE.Matrix4();
  const pushLamp = (x, y, z, w) => {
    if (lamps.count >= lamps.instanceMatrix.count) return;
    m.makeScale(w, 0.12, 0.3).setPosition(x, y, z);
    lamps.setMatrixAt(lamps.count++, m);
  };
  const tierTop = (i) => -FIRST_DROP - TIER_DROP * i;
  const tierZ0 = (i) => -hz - 6 - i * TIER_DEPTH; // the near edge of tier i
  const tierCount = Math.min(TIERS, Math.ceil(reach / TIER_DEPTH));
  const tierFloor = [];
  for (let i = 0; i < tierCount; i++) {
    const y = tierTop(i);
    const z0 = tierZ0(i);
    const half = 300 + i * 25; // the tiers widen as they go: the cavern opens out
    tierFloor.push({ y, z0, half });
    // Floor slab and its face (the step down to the next tier).
    P.box(0, y - 0.5, z0 - TIER_DEPTH / 2, half * 2, 0.5, TIER_DEPTH, i % 2 ? '#3e4436' : '#424a3a');
    P.box(0, y - TIER_DROP, z0 - TIER_DEPTH - 0.3, half * 2, TIER_DROP, 0.6, '#34392e');
    P.box(0, y, z0 - 0.4, half * 2, 0.4, 0.3, '#6a7a4a'); // the tier's lip
    P.glow(0, y + 0.4, z0 - 0.4, half * 2, 0.12, 0.12, '#d8f0c0'); // its walkway light: a pale line per step
    for (let row = 0; row < ROWS_PER_TIER; row++) {
      const z = z0 - 5 - row * ((TIER_DEPTH - 8) / (ROWS_PER_TIER - 1));
      if (i < nearTiers) {
        for (let s = 0; s < segsPerRow; s++) {
          const x = -200 + 10 + s * 20 + (row % 2 ? 4 : 0);
          const shade = 0.85 + r() * 0.25;
          racks.push(x, y, z, 0, 1, new THREE.Color(shade, shade, shade));
          pushLamp(x, y + 3.2, z, 19.6);
        }
        // Beyond the detailed span the rows continue as simple shells.
        for (const sx of [-1, 1]) {
          farRows.push(sx * (200 + (half - 200) / 2), y, z, 0, [half - 200, 1, 1]);
          pushLamp(sx * (200 + (half - 200) / 2), y + 3.0, z, half - 200);
        }
      } else {
        farRows.push(0, y, z, 0, [half * 2, 1, 1]);
        pushLamp(0, y + 3.0, z, half * 2);
      }
    }
  }
  lamps.instanceMatrix.needsUpdate = true;
  racks.commit();
  farRows.commit();

  // Pillars rising through the tiers to the cavern roof, and the roof's lamp grid.
  const pillar = instanced(P, shapeGeometry((add) => {
    add(cylinder(2.2, 2.6, 1, 10), { position: [0, 0, 0], color: '#7a846c' });
  }), 200);
  for (let i = 1; i < tierCount; i += 4) {
    const { y, z0, half } = tierFloor[i];
    for (let x = -half + 90; x < half; x += 240) pillar.push(x + (i % 8 === 1 ? 0 : 120), y - 1, z0 - TIER_DEPTH / 2, 0, [1, CEILING - y + 1, 1]);
  }
  pillar.commit();
  const lastZ = tierZ0(tierCount - 1) - TIER_DEPTH;
  P.strip(0, CEILING, (hz + lastZ) / 2, 2400, 2, hz - lastZ, '#4a3450'); // the roof, lit by its own lamps (dims with the phase)
  const roofLamps = new THREE.InstancedMesh(lampGeo, growMat, q(800));
  roofLamps.count = 0;
  roofLamps.frustumCulled = false;
  P.own(roofLamps);
  P.group.add(roofLamps);
  for (let z = hz - 40; z > lastZ && roofLamps.count < roofLamps.instanceMatrix.count; z -= 30) {
    for (let x = -600; x <= 600 && roofLamps.count < roofLamps.instanceMatrix.count; x += 40) {
      m.makeScale(30, 0.3, 0.8).setPosition(x, CEILING - 1, z);
      roofLamps.setMatrixAt(roofLamps.count++, m);
    }
  }
  roofLamps.instanceMatrix.needsUpdate = true;
  // The far end: the cavern goes on into a magenta haze.
  P.box(0, lastZ - 300, lastZ - 20, 3000, CEILING - lastZ + 600, 2, '#4a3a4a');

  // Haze: soft magenta light hanging over each band of tiers, and the vanishing glow.
  const haze = [];
  for (let i = 0; i < tierCount; i += 3) {
    const { y, z0, half } = tierFloor[i];
    haze.push({ x: 0, y: y + 14, z: z0 - TIER_DEPTH / 2, w: Math.min(half * 2, 900), h: 40, color: '#ff80e0', alpha: 0.035 + i * 0.0015 });
  }
  haze.push({ x: 0, y: -80, z: lastZ + 40, w: 2200, h: 400, color: '#e070d0', alpha: 0.22 });
  // The lamp-glow under the roof: the whole ceiling reads as one lit field.
  for (let z = hz - 60; z > lastZ; z -= 240) haze.push({ x: 0, y: CEILING - 6, z, w: 1400, h: 300, color: '#ff60d8', alpha: 0.07, flat: true });
  cardBatch(P, haze, { texture: radialTexture(P), additive: true });

  // Mist over the racks nearest the terrace: the humidity, catching the lamps.
  const MIST = q(200);
  const mist = softPoints(P, MIST, { color: '#ffd8f4', opacity: 0.18, fadeFrom: 80, fadeTo: 200 });
  const mistVel = new Float32Array(MIST);
  for (let i = 0; i < MIST; i++) {
    const tier = Math.floor(r() * 4);
    mist.pos.set([(r() - 0.5) * 160, tierTop(tier) + 1 + r() * 5, tierZ0(tier) - r() * TIER_DEPTH], i * 3);
    mist.size[i] = 3 + r() * 6;
    mist.alpha[i] = 0.4 + r() * 0.6;
    mistVel[i] = 0.2 + r() * 0.4;
  }
  P.onUpdate((dt, t, phase, clock) => {
    for (let i = 0; i < MIST; i++) {
      mist.pos[i * 3] += mistVel[i] * dt;
      if (mist.pos[i * 3] > 80) mist.pos[i * 3] = -80;
      mist.pos[i * 3 + 1] += Math.sin(clock * 0.3 + i) * dt * 0.1;
    }
    mist.commit();
  });

  // Growers at work along the near rows, and further down as specks.
  for (let i = 0; i < 12; i++) {
    const { y, z0 } = tierFloor[i];
    for (let row = 0; row < ROWS_PER_TIER - 1; row += 2) {
      const z = z0 - 5 - row * ((TIER_DEPTH - 8) / (ROWS_PER_TIER - 1)) - 3.2;
      P.farLanes.push({ from: [-180, y, z], to: [180, y, z], width: 1.2, count: q(Math.max(2, Math.round((def.crowd?.far ?? 300) / 40))) });
    }
  }

  // =================================================================================================
  // On the terrace: the growers' market, the water seller, the breathing benches, Hessa's rack
  // =================================================================================================
  // --- Growers' market: three stalls along the west side --------------------------------------------
  const gx = -hx + 6;
  const gz = 4;
  for (let i = 0; i < 3; i++) {
    const sz = gz - 6 + i * 6;
    P.solid(gx, 0, sz, 2.4, 0.9, 4.6, '#5a4a38');
    P.box(gx, 0.9, sz, 2.5, 0.05, 4.7, '#7a6a50');
    for (let k = 0; k < 6; k++) {
      const cx = gx - 0.5 + (k % 2) * 1.0;
      const cz = sz - 1.6 + Math.floor(k / 2) * 1.6;
      P.box(cx, 0.95, cz, 0.9, 0.3, 1.3, '#8a6a40');
      P.add(new THREE.IcosahedronGeometry(0.38, 0), { position: [cx, 1.25, cz], scale: [1.1, 0.55, 1.5], color: k % 3 ? leaf : '#7aaa40' });
    }
    // Awning.
    P.add(box(3.4, 0.06, 5.2), { position: [gx + 0.4, 2.8, sz], rotation: [0, 0, -0.25], color: i % 2 ? '#8a3a7a' : '#4a7a3a' });
    for (const dz of [-2.4, 2.4]) for (const dx of [-1.1, 1.6]) P.box(gx + dx, 0, sz + dz, 0.08, dx < 0 ? 3.2 : 2.5, 0.08, '#2a2e26');
  }
  P.sign("GROWERS' MARKET · GREENS 3 CR · PASTE 2.5", gx + 1.8, 3.6, gz, Math.PI / 2, 0.36, { bg: '#1a1c16', ink: '#d8f0b0' });
  P.anchor('growers', gx + 2.6, gz, -Math.PI / 2, 2.0);
  P.lane({ id: 'growers', kind: 'queue', points: [[gx + 2.6, gz], [gx + 4.2, gz + 1.2], [gx + 4.2, gz + 4.5], [gx + 6, gz + 7]], width: 0.5, slots: 10 });
  P.lane({ id: 'stallholders', kind: 'loiter', points: [[gx - 1.6, gz - 6], [gx - 1.6, gz], [gx - 1.6, gz + 6]], width: 0.3, weight: 0.5 });

  // --- The water seller's cart, east side ------------------------------------------------------------
  const wx = hx - 7;
  const wz = 6;
  P.solid(wx, 0.4, wz, 1.6, 0.9, 2.6, '#3a5a6a');
  P.cyl(wx, 1.3, wz - 0.6, 0.55, 0.55, 1.1, '#8ab8d0', 12);
  for (let k = 0; k < 10; k++) P.cyl(wx - 0.5 + (k % 5) * 0.25, 1.3, wz + 0.4 + Math.floor(k / 5) * 0.3, 0.08, 0.08, 0.3, '#9ad0f0', 6);
  for (const dz of [-1.0, 1.0]) P.cyl(wx + 0.85, 0, wz + dz, 0.4, 0.4, 0.12, '#2a2826', 10, undefined, [0, 0, Math.PI / 2]);
  P.box(wx - 0.9, 0.6, wz, 0.06, 0.06, 1.6, '#2a2826');
  P.sign('SEALED WATER 1.2', wx, 2.7, wz, -Math.PI / 2, 0.3, { bg: '#1a1c16', ink: '#a0e0f0', double: true });
  P.box(wx, 1.3, wz + 1.2, 0.06, 1.2, 0.06, '#2a2826');
  P.anchor('waterSeller', wx - 1.8, wz, Math.PI / 2, 1.8);
  P.lane({ id: 'waterSeller', kind: 'queue', points: [[wx - 1.8, wz], [wx - 3.0, wz + 1.4], [wx - 3.0, wz + 4]], width: 0.4, slots: 6 });

  // --- Breathing benches along the railing, with fern planters ---------------------------------------
  const benchZ = -hz + 3.2;
  const benchSpots = [];
  for (const x of [-16, -6, 6, 16]) {
    bench(P, x, benchZ, 3.4, Math.PI, { seat: '#6a7a4a', frame: '#2a2e26' });
    benchSpots.push(...seats(x, benchZ, 3.4, Math.PI));
  }
  P.anchor('breathingBench', -6, benchZ + 1.0, Math.PI, 1.7);
  P.board(['BREATHING BENCH', 'Air grade A. Sit as long as you like.', 'The racks do not mind.'], -11, 1.1, benchZ + 0.2, 0, 1.6, { bg: '#1a1c16', ink: '#d8f0b0', lineHeight: 26 });
  P.box(-11, 0, benchZ + 0.15, 0.08, 0.9, 0.08, '#2a2e26');
  P.lane({ id: 'breathers', kind: 'loiter', points: benchSpots.filter((_, i) => i % 2 === 1), width: 0.3, weight: 0.8, seated: true });

  // Planters: low boxes of ferns and climbing greens scattered on the deck.
  const fern = shapeGeometry((add) => {
    add(box(1.8, 0.6, 1.8), { position: [0, 0, 0], color: '#4a4034' });
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      add(new THREE.ConeGeometry(0.22, 1.1, 4), { position: [Math.sin(a) * 0.45, 1.05, Math.cos(a) * 0.45], rotation: [Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5], color: k % 2 ? '#3a7a30' : '#5a9a3a' });
    }
    add(new THREE.IcosahedronGeometry(0.5, 0), { position: [0, 0.95, 0], scale: [1, 0.8, 1], color: '#4a8a34' });
  });
  const planters = instanced(P, fern, 24);
  const planterSpots = [[-21, benchZ], [-11, benchZ - 0.2], [1, benchZ - 0.2], [11, benchZ - 0.2], [21, benchZ], [-hx + 2, -6], [-hx + 2, 12], [hx - 2, -6], [hx - 2, 14], [-6, 10], [6, 10], [-20, 15], [20, 15]];
  for (const [x, z] of planterSpots) {
    planters.push(x, 0, z, r() * 3, 0.9 + r() * 0.3);
    P.block(x - 0.95, z - 0.95, x + 0.95, z + 0.95);
  }
  planters.commit();

  // --- Hessa's rack: a short demonstration rack by the railing, east -------------------------------
  const hx0 = 14;
  const hz0 = -hz + 8;
  P.solid(hx0, 0, hz0, 4.2, 2.4, 1.2, '#3a3e34');
  for (let s = 0; s < 3; s++) {
    P.box(hx0, 0.5 + s * 0.65, hz0, 4.0, 0.36, 1.0, s % 2 ? '#5aa040' : '#4a8a3a');
    P.glow(hx0, 0.95 + s * 0.65, hz0, 4.0, 0.04, 0.2, magenta);
  }
  P.canvasSign(256, 96, 0.9, hx0, 2.7, hz0 + 0.62, 0, (g, w, h) => {
    g.fillStyle = '#e8e0c8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a4a2a';
    g.font = 'italic 600 30px Georgia, serif';
    g.fillText('H. Lunn · Tier 1', 16, 40);
    g.font = 'italic 24px Georgia, serif';
    g.fillText('ask before picking', 16, 78);
  });
  P.anchor('npc:hessa', hx0 + 2.6, hz0 + 0.6, -Math.PI / 2, 1);
  P.anchor('hessa', hx0 + 0.2, hz0 + 2.2, Math.PI, 1.7);
  // A watering can and a crate.
  P.cyl(hx0 - 2.6, 0, hz0 + 0.8, 0.18, 0.2, 0.4, '#6a8a9a', 8);
  P.box(hx0 + 2.6, 0, hz0 - 0.3, 0.8, 0.5, 0.6, '#8a6a40');

  P.sign('GROWERS ONLY BELOW THIS LINE', 0, 1.35, -hz - 0.05, 0, 0.22, { bg: '#1a1c16', ink: '#d8f0b0', double: true });

  // =================================================================================================
  // Lanes, light, view
  // =================================================================================================
  P.lane({ id: 'promenade', kind: 'flow', points: [[-hx + 3, -hz + 5.5], [hx - 3, -hz + 5.5]], width: 3, weight: 1 });
  P.lane({ id: 'fromStation', kind: 'flow', points: [[0, hz - 1], [0, 6], [-hx + 9, 4]], width: 2, weight: 0.8 });
  P.lane({ id: 'toWater', kind: 'flow', points: [[1, hz - 1], [8, 6], [hx - 9, 6]], width: 2, weight: 0.5 });
  P.lane({ id: 'lookers', kind: 'loiter', points: [[-24, -hz + 1.0], [-19, -hz + 0.9], [-1, -hz + 1.0], [3.4, -hz + 0.9], [24, -hz + 1.1], [-hx + 1, -12], [hx - 1, -2]], width: 0.3, weight: 0.6 });

  P.light('#ff70e0', 60, 70, 0, 14, -6, 1);
  P.light('#ff80e8', 40, 60, -22, 10, 8, 1);
  P.light('#f0f0ff', 24, 40, 18, 9, 6, 1);

  P.walk(-hx + 0.5, -hz + 0.5, hx - 0.5, hz - 0.8);

  return P.finish({
    hemi: ['#ffd0f4', '#3a4a30'],
    hemiScale: 1.3,
    fog: { color: '#8a6a8a', density: 0.0008, phaseMix: 0.3 },
    far: 3200,
    ceilingY: 18,
    camera: { min: 1.6, max: 7, minPitch: -65, maxPitch: 75 },
    vantage: { pos: [-hx + 2, 6, -hz + 1.5], look: [10, -40, -400] },
  });
}
