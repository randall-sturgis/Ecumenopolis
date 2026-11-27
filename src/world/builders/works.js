// Owner: P5 — World: away places.
// `works` builder (§7.2 #6): Culture Works No. 3, Marrow Reach. An 80 × 30 m walkable section of a hall
// implied to be 600 m long: 4 m vats in rows receding in instanced thousands under steam and sodium light,
// catwalks overhead, and through the side windows Works No. 4 and No. 5, two hazier copies of the hall.
import * as THREE from 'three';
import { box, cylinder } from '../kit/geometry.js';
import { makePlace, shapeGeometry, instanced, softPoints, cardBatch, radialTexture, bench, q, headingTo } from './hall.js';

const PITCH = 7; // metres between vat rows
const COLUMNS = [-32, -25, -18, -11, 11, 18, 25, 32]; // vat column centres across the hall
const HALF_W = 36; // half the hall's width
const HEIGHT = 22;
const COPY_OFFSET = 80; // the next hall over (No. 4 to the west, No. 5 to the east)

export function build(def, kit, rng) {
  const P = makePlace(def, 'works');
  const params = def.params ?? {};
  const hallLength = params.hallLength ?? 600;
  const walkLen = params.walk?.length ?? 80;
  const walkW = params.walk?.width ?? 30;
  const north = -walkLen / 2; // z of the walkable section's far end (−40)
  const south = walkLen / 2; // platform end (+40)
  const hallEnd = south - hallLength; // −560
  const r = () => rng();

  const floor = '#4a463e';
  const steel = '#7a786e';
  const rust = '#8a6a30';
  const yellow = '#c8a020';

  // =================================================================================================
  // Shell: floor, end wall with the platform, side walls with the long windows, ceiling and trusses
  // =================================================================================================
  P.box(0, -0.2, (south + 8 + hallEnd) / 2, HALF_W * 2, 0.2, south + 8 - hallEnd, floor);
  // The central aisle: painted lines and drains, receding.
  for (const x of [-7, 7]) P.box(x, 0.005, (south + hallEnd) / 2, 0.18, 0.005, south - hallEnd, yellow);
  for (let z = south - 4; z > hallEnd; z -= PITCH) P.box(0, 0.004, z, 1.6, 0.004, 0.5, '#24221e');
  // Floor stains around the vats, so the floor is not one flat colour.
  for (let z = south - 6; z > -140; z -= PITCH) for (const x of COLUMNS) P.box(x + (r() - 0.5), 0.003, z + (r() - 0.5), 5.4 + r(), 0.003, 5 + r(), r() < 0.5 ? '#35322c' : '#423e36');

  // Ceiling and roof trusses (merged near, instanced far).
  P.box(0, HEIGHT, (south + 8 + hallEnd) / 2, HALF_W * 2, 0.4, south + 8 - hallEnd, '#24211c');
  const truss = instanced(P, shapeGeometry((add) => {
    add(box(HALF_W * 2, 0.8, 0.5), { position: [0, -0.8, 0], color: '#4a4236' });
    add(box(HALF_W * 2, 0.3, 0.3), { position: [0, -3.2, 0], color: '#4a4236' });
    for (let x = -HALF_W + 3; x < HALF_W; x += 6) add(box(0.25, 2.4, 0.25), { position: [x, -3.2, 0], rotation: [0, 0, 0.6], color: '#3e382e' });
  }), 3 * Math.ceil(hallLength / PITCH));
  for (let z = south - 2; z > hallEnd; z -= PITCH * 2) {
    for (const off of [0, -COPY_OFFSET, COPY_OFFSET]) truss.push(off, HEIGHT, z, 0, 1, off ? '#7a7468' : null);
  }
  truss.commit();

  // Side walls: a solid base, then the long window band onto the neighbouring halls, then solid again.
  for (const sx of [-1, 1]) {
    const x = sx * HALF_W;
    P.span(x, south + 8, x + sx * 0.4, hallEnd, 0, 2.6, '#4d4a42');
    P.span(x, south + 8, x + sx * 0.4, hallEnd, 15, HEIGHT - 15, '#4d4a42');
    P.span(x, south + 8, x + sx * 0.4, hallEnd, 2.6, 0.3, rust);
    P.glass(x, 8.8, (south + hallEnd) / 2, south - hallEnd, 12.4, Math.PI / 2, '#8a7a5a');
  }
  const mullion = instanced(P, shapeGeometry((add) => add(box(0.4, 12.4, 0.4), { position: [0, 2.6, 0], color: '#3e3a32' })), 2 * Math.ceil(hallLength / PITCH) + 4);
  for (let z = south + 6; z > hallEnd; z -= PITCH) for (const sx of [-1, 1]) mullion.push(sx * HALF_W, 0, z);
  mullion.commit();

  // The south end wall, behind the Ring Line platform.
  P.span(-HALF_W, south + 8, HALF_W, south + 8.4, -1.4, HEIGHT + 1.4, '#4d4a42');
  P.sign('CULTURE WORKS No. 3 · MARROW REACH', 0, 15, south + 7.9, Math.PI, 2.2, { bg: '#191714', ink: '#ffcf70' });
  P.sign('HALL C · VATS 2,101 – 2,400', 0, 11.6, south + 7.9, Math.PI, 1.0, { bg: '#191714', ink: '#e0a040' });
  // Painted on the end wall: the slogan of whoever painted it.
  P.sign('A CLEAN VAT FEEDS A WARD', -18, 6.5, south + 7.9, Math.PI, 0.8, { bg: '#4d4a42', ink: '#a89a78' });

  // =================================================================================================
  // The Ring Line platform at the south end
  // =================================================================================================
  const edge = south - 0.2;
  P.box(0, 0, edge - 0.35, HALF_W * 2, 0.01, 0.4, yellow);
  P.span(-HALF_W, edge, HALF_W, edge + 0.2, -1.3, 1.3, '#4a463e');
  P.span(-HALF_W, edge, HALF_W, south + 8, -1.4, 0.1, '#1e1c18');
  for (const off of [2.4, 5.4]) P.box(0, -1.28, edge + off, HALF_W * 2, 0.1, 0.1, '#7a7468');
  P.sign('RING LINE · STOP 3 · MARROW REACH', -14, 4.2, south + 7.9, Math.PI, 0.6, { bg: '#1d1c1a', ink: '#f2d9a0' });
  P.sign('TO CANTLE JUNCTION · 1 CR', 14, 4.2, south + 7.9, Math.PI, 0.6, { bg: '#1d1c1a', ink: '#f2d9a0' });
  P.anchor('rideHome', 0, edge - 1.0, 0, 1.8);
  P.anchor('fromJunction', 2, edge - 2.6, Math.PI, 1);
  // Tunnel mouths in the side walls where the line runs through.
  for (const sx of [-1, 1]) P.glow(sx * (HALF_W - 0.1), -1.3, edge + 3.9, 0.05, 4.4, 6.8, '#120e08');

  // =================================================================================================
  // Vats: instanced, near ones detailed, far ones simple; plus the two neighbouring halls
  // =================================================================================================
  const vatHi = shapeGeometry((add) => {
    add(cylinder(2.25, 2.35, 0.6, 16), { position: [0, 0, 0], color: '#4a463e' });
    add(cylinder(2.0, 2.0, 4.6, 16, true), { position: [0, 0.6, 0], color: steel });
    add(cylinder(2.06, 2.06, 0.18, 16), { position: [0, 1.9, 0], color: '#5a5850' });
    add(cylinder(2.06, 2.06, 0.18, 16), { position: [0, 3.9, 0], color: '#5a5850' });
    const cap = new THREE.SphereGeometry(2.0, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    add(cap, { position: [0, 5.2, 0], scale: [1, 0.42, 1], color: '#8a887e' });
    cap.dispose();
    add(cylinder(0.55, 0.55, 0.35, 10), { position: [0, 5.9, 0], color: '#5a5448' });
    add(cylinder(0.2, 0.2, 5.2, 8), { position: [0.9, 5.6, 0.3], color: rust });
    add(cylinder(0.12, 0.12, 2.0, 6), { position: [-1.9, 0.4, -0.6], rotation: [0, 0, Math.PI / 2], color: '#5a5448' });
    // A ladder up the back.
    for (const lx of [-0.3, 0.3]) add(box(0.06, 5.0, 0.06), { position: [lx, 0.6, -2.1], color: '#3a3832' });
    for (let y = 1; y < 5.4; y += 0.45) add(box(0.6, 0.04, 0.04), { position: [0, y, -2.1], color: '#3a3832' });
    // The control box on the aisle side (+x before rotation).
    add(box(0.3, 0.8, 0.7), { position: [2.1, 1.0, 0], color: '#5a6a5a' });
  });
  const vatLo = shapeGeometry((add) => {
    add(cylinder(2.0, 2.2, 5.2, 8), { position: [0, 0, 0], color: steel });
    add(cylinder(0.4, 2.0, 0.9, 8), { position: [0, 5.2, 0], color: '#8a887e' });
    add(cylinder(0.2, 0.2, 5.2, 4), { position: [0.9, 5.6, 0.3], color: rust });
  });
  const nearZ = -70;
  const rowsNear = [];
  for (let z = south - 34; z > nearZ; z -= PITCH) rowsNear.push(z);
  const totalRows = Math.ceil((south - 34 - hallEnd) / PITCH);
  const hi = instanced(P, vatHi, rowsNear.length * COLUMNS.length + 4);
  const lo = instanced(P, vatLo, q(totalRows * COLUMNS.length * 3));
  const gauge = instanced(P, shapeGeometry((add) => add(box(0.08, 1.6, 0.5), { position: [0, 0, 0], color: '#ffffff' })), q(totalRows * COLUMNS.length * 3),
    { material: P.own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true })) });
  const vats = []; // near vats: { x, z, ry, n }
  let number = 2101;
  for (let z = south - 34; z > hallEnd; z -= PITCH) {
    for (const x of COLUMNS) {
      const ry = x < 0 ? 0 : Math.PI; // control box (+x) faces the aisle
      const shade = 0.82 + r() * 0.3;
      const tint = new THREE.Color(shade, shade * (0.97 + r() * 0.05), shade * 0.95);
      if (z > nearZ) {
        hi.push(x, 0, z, ry, 1, tint);
        vats.push({ x, z, ry, n: number });
      } else lo.push(x, 0, z, ry + r() * 0.4, 1, tint);
      // The sight glass on the aisle side: the culture, glowing yeast-yellow (a few have soured green).
      const sour = r() < 0.04;
      gauge.push(x + (x < 0 ? 2.02 : -2.02), 2.2, z, 0, 1, sour ? '#9ac040' : r() < 0.5 ? '#ffc860' : '#f0a840');
      number++;
    }
  }
  // Works No. 4 (west) and No. 5 (east): the same hall again, darker with distance and glass.
  for (const off of [-COPY_OFFSET, COPY_OFFSET]) {
    for (let z = south - 20; z > hallEnd; z -= PITCH) {
      for (const x of COLUMNS) {
        const d = 0.42 + r() * 0.1;
        lo.push(off + x, 0, z, r() * 6, 1, new THREE.Color(d, d * 0.95, d * 0.85));
        if (r() < 0.6) gauge.push(off + x + (x < 0 ? 2.02 : -2.02), 2.2, z, 0, 1, '#a07838');
      }
    }
  }
  hi.commit();
  lo.commit();
  gauge.commit();
  // Near vats are obstacles.
  for (const v of vats) if (Math.abs(v.x) < walkW / 2 + 2.5 && v.z > north - 3) P.block(v.x - 2.1, v.z - 2.1, v.x + 2.1, v.z + 2.1);

  // Vat numbers on the near vats' aisle sides, and hanging row signs down the aisle, in one atlas each.
  const plates = [];
  for (const v of vats) {
    if (Math.abs(v.x) > 20) continue;
    const face = v.x < 0 ? 1 : -1;
    plates.push({ text: v.n.toLocaleString('en-US'), x: v.x + face * 2.04, y: 4.4, z: v.z, ry: face * Math.PI / 2, h: 0.42 });
  }
  P.labels(plates, { bg: '#191714', ink: '#ffcf70', mono: true });
  const rowSigns = [];
  let row = 1;
  for (let z = south - 34; z > hallEnd + 20; z -= PITCH * 2, row += 2) {
    rowSigns.push({ text: `ROW ${row}`, x: 0, y: 10.5, z, ry: 0, h: 0.9 });
    rowSigns.push({ text: `ROW ${row}`, x: 0, y: 10.5, z: z - 0.02, ry: Math.PI, h: 0.9 });
  }
  P.labels(rowSigns, { bg: '#191714', ink: '#e0a040', double: false });
  for (let z = south - 34; z > -200; z -= PITCH * 2) {
    P.box(-0.8, 11, z, 0.04, HEIGHT - 11.5, 0.04, '#2a2620');
    P.box(0.8, 11, z, 0.04, HEIGHT - 11.5, 0.04, '#2a2620');
  }

  // =================================================================================================
  // Catwalks, manifolds and a gantry crane overhead
  // =================================================================================================
  const catY = 7;
  for (const x of [-14.5, 14.5, -21.5, 21.5, -28.5, 28.5]) {
    P.box(x, catY, (south - 30 + hallEnd) / 2, 1.4, 0.15, south - 30 - hallEnd, '#4a463c');
    P.box(x - 0.7, catY + 1.0, (south - 30 + hallEnd) / 2, 0.05, 0.05, south - 30 - hallEnd, yellow);
    P.box(x + 0.7, catY + 1.0, (south - 30 + hallEnd) / 2, 0.05, 0.05, south - 30 - hallEnd, yellow);
  }
  // The manifolds: fat pipes over each column of vats.
  for (const off of [0, -COPY_OFFSET, COPY_OFFSET]) {
    for (const x of COLUMNS) P.add(cylinder(0.5, 0.5, south - 30 - hallEnd, 8), { position: [off + x + 0.9, 11.2, south - 30], rotation: [-Math.PI / 2, 0, 0], color: off ? '#4a3e2a' : rust });
  }
  const support = instanced(P, shapeGeometry((add) => {
    add(box(0.35, catY, 0.35), { position: [0, 0, 0], color: '#3e3a32' });
    add(box(1.6, 0.25, 0.35), { position: [0, catY - 0.25, 0], color: '#3e3a32' });
    for (const lx of [-0.7, 0.7]) for (let y = 0.25; y < 1.05; y += 0.4) add(box(0.04, 0.04, PITCH * 2), { position: [lx, catY + y, 0], color: '#6a5a30' });
  }), q(Math.ceil(hallLength / (PITCH * 2)) * 6 * 3));
  for (let z = south - 30; z > hallEnd; z -= PITCH * 2) {
    for (const off of [0, -COPY_OFFSET, COPY_OFFSET]) {
      for (const x of [-14.5, 14.5, -21.5, 21.5, -28.5, 28.5]) support.push(off + x, 0, z, 0, 1, off ? '#7a7468' : null);
    }
  }
  support.commit();
  for (let z = south - 30; z > north - 4; z -= PITCH * 2) for (const x of [-14.5, 14.5]) P.block(x - 0.3, z - 0.3, x + 0.3, z + 0.3);
  // Cross catwalks every 28 m.
  for (let z = south - 37; z > hallEnd; z -= PITCH * 4) P.box(0, catY, z, 57, 0.15, 1.2, '#4a463c');
  // A stair up to the catwalk by the canteen (you are not on the catwalk roster).
  for (let i = 0; i < 14; i++) P.box(-14.5, i * 0.5, 9.0 - i * 0.45, 1.2, 0.08, 0.45, '#4a463c');
  P.box(-15.2, 0, 5.8, 0.06, 8, 0.06, yellow);
  P.solid(-14.5, 0, 6.4, 1.4, 0.9, 6.2, '#2e2b26');
  P.sign('CATWALK · ROSTERED STAFF', -13.75, 1.4, 9.4, Math.PI / 2, 0.22, { bg: '#191714', ink: '#ffcf70' });

  // A yellow gantry crane bridging the hall, parked over row 9, its hook hanging.
  P.box(0, 17.5, -14, HALF_W * 2 - 1, 1.2, 1.6, '#b89020');
  P.box(3, 16.2, -14, 2.2, 1.3, 2.0, '#8a6a18');
  P.box(3, 9.5, -14, 0.05, 6.7, 0.05, '#2a2620');
  P.box(3, 9.0, -14, 0.5, 0.5, 0.3, '#3a3630');

  // =================================================================================================
  // Sodium lamps: hanging fixtures down every aisle, receding into one hot line
  // =================================================================================================
  const lampMat = P.own(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb060').multiplyScalar(1.6), fog: true }));
  const lamps = instanced(P, P.own(new THREE.BoxGeometry(1.4, 0.18, 0.5)), q(3 * 7 * Math.ceil(hallLength / (PITCH * 2))), { material: lampMat });
  for (let z = south - 30; z > hallEnd; z -= PITCH * 2) {
    for (const off of [0, -COPY_OFFSET, COPY_OFFSET]) {
      for (const x of [0, -14.5, 14.5, -21.5, 21.5, -28.5, 28.5]) lamps.push(off + x, 16, z, 0, 1);
    }
  }
  lamps.commit();
  // Light pools under the near lamps (crossed soft quads of lit haze), sheen on the wet floor beneath them,
  // the vanishing point where the lamps run together, and banks of steam hanging down the hall.
  const pool = radialTexture(P, 'rgba(255,190,110,0.9)', 'rgba(255,170,80,0)');
  const pools = [];
  for (let z = south - 30; z > -110; z -= PITCH * 2) {
    for (const x of [0, -14.5, 14.5]) {
      pools.push({ x, y: 9.5, z, w: 7, h: 14, color: '#ffb060', alpha: 0.09, cross: true });
      if (x === 0) pools.push({ x, y: 0.02, z, w: 5, h: 9, color: '#ffa850', alpha: 0.16, flat: true });
    }
  }
  pools.push({ x: 0, y: 9, z: hallEnd + 10, w: 70, h: 26, color: '#ffa850', alpha: 0.55 });
  pools.push({ x: -COPY_OFFSET, y: 9, z: hallEnd + 40, w: 60, h: 20, color: '#c07838', alpha: 0.3 });
  pools.push({ x: COPY_OFFSET, y: 9, z: hallEnd + 40, w: 60, h: 20, color: '#c07838', alpha: 0.3 });
  cardBatch(P, pools, { texture: pool, additive: true });
  P.box(0, 0, hallEnd, HALF_W * 2 + 2 * COPY_OFFSET + 40, HEIGHT, 1, '#3a3228');

  const steamTex = radialTexture(P, 'rgba(235,220,200,0.8)', 'rgba(235,220,200,0)');
  const banks = [];
  for (let i = 0; i < 16; i++) {
    const z = -30 - i * 32 - r() * 10;
    banks.push({ x: (r() - 0.5) * 50, y: 6 + r() * 6, z, w: 40 + r() * 30, h: 14 + r() * 8, color: '#d8c8b0', alpha: 0.16 + r() * 0.08 });
  }
  for (const off of [-COPY_OFFSET, COPY_OFFSET]) {
    for (let i = 0; i < 7; i++) banks.push({ x: off + (r() - 0.5) * 40, y: 7, z: 20 - i * 70, w: 60, h: 18, color: '#b8a888', alpha: 0.28 });
  }
  cardBatch(P, banks, { texture: steamTex, additive: false, fog: true });
  // A hazy sheet between the halls: No. 4 and No. 5 read as further away than they are.
  const hazeMat = P.own(new THREE.MeshBasicMaterial({ color: '#6a5a40', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
  for (const off of [-COPY_OFFSET, COPY_OFFSET]) {
    const haze = new THREE.Mesh(P.own(new THREE.PlaneGeometry(hallLength, 16)), hazeMat);
    haze.position.set(Math.sign(off) * (HALF_W + 4), 8, (south + hallEnd) / 2);
    haze.rotation.y = Math.PI / 2;
    P.group.add(haze);
  }
  P.sign('WORKS No. 4', -HALF_W + 0.3, 13.6, -2, Math.PI / 2, 0.8, { bg: '#191714', ink: '#c09050' });
  P.sign('WORKS No. 5', HALF_W - 0.3, 13.6, -2, -Math.PI / 2, 0.8, { bg: '#191714', ink: '#c09050' });

  // Rising steam from the near vats: soft particles, recycled.
  const STEAM = q(240);
  const steam = softPoints(P, STEAM, { color: '#e8dcc8', opacity: 0.22, fadeFrom: 70, fadeTo: 140 });
  const sources = vats.filter((v) => v.z > -66);
  const life = new Float32Array(STEAM);
  const speed = new Float32Array(STEAM);
  const spawn = (i, age) => {
    const v = sources[Math.floor(r() * sources.length)];
    steam.pos[i * 3] = v.x + (r() - 0.5) * 1.2;
    steam.pos[i * 3 + 1] = 6;
    steam.pos[i * 3 + 2] = v.z + (r() - 0.5) * 1.2;
    life[i] = age;
    speed[i] = 0.5 + r() * 0.7;
  };
  for (let i = 0; i < STEAM; i++) {
    spawn(i, r() * 10);
    steam.pos[i * 3 + 1] += life[i] * speed[i];
  }
  P.onUpdate((dt) => {
    for (let i = 0; i < STEAM; i++) {
      life[i] += dt;
      if (life[i] > 10) spawn(i, 0);
      steam.pos[i * 3 + 1] += speed[i] * dt;
      steam.pos[i * 3] += dt * 0.15;
      const k = life[i] / 10;
      steam.size[i] = 1.5 + k * 7;
      steam.alpha[i] = Math.min(1, k * 6) * (1 - k);
    }
    steam.commit();
  });

  // =================================================================================================
  // The walkable section: time clock, lockers, foreman's booth, canteen, works tap, your vat, Tobin's
  // =================================================================================================
  // --- Time clock, by the platform stairs ----------------------------------------------------------
  const tcx = -5.5;
  const tcz = 31;
  P.solid(tcx, 0, tcz, 2.4, 2.6, 0.5, '#4a463e');
  P.box(tcx, 1.2, tcz + 0.26, 0.6, 0.8, 0.2, '#5a5a4e');
  P.glow(tcx, 1.62, tcz + 0.37, 0.4, 0.22, 0.01, '#ff9a40');
  for (const side of [-1, 1]) for (let k = 0; k < 6; k++) P.box(tcx + side * 0.85, 0.6 + k * 0.28, tcz + 0.28, 0.45, 0.18, 0.06, k % 2 ? '#d8d0b8' : '#c8bea0');
  P.sign('CLOCK IN · DAWN 06:30', tcx, 2.95, tcz + 0.27, 0, 0.3, { bg: '#191714', ink: '#ffcf70' });
  P.anchor('timeClock', tcx, tcz + 1.3, Math.PI, 1.7);
  P.lane({ id: 'timeClock', kind: 'queue', points: [[tcx, tcz + 1.3], [tcx, tcz + 3], [tcx + 1.6, tcz + 4.6], [tcx + 1.6, tcz + 6.5]], width: 0.5, slots: 10 });
  // The tally board next to it.
  const tally = P.canvasSign(512, 300, 3.0, tcx - 4.5, 2.2, tcz + 0.26, 0, (g, w, h, days) => {
    g.fillStyle = '#191714';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffcf70';
    g.font = '600 34px system-ui, sans-serif';
    g.fillText('DAYS WITHOUT', 24, 52);
    g.fillText('A SOURED VAT', 24, 94);
    g.font = '700 150px ui-monospace, monospace';
    g.fillStyle = '#ff9a40';
    g.fillText(String(days ?? 4), 300, 160);
    g.font = '24px ui-monospace, monospace';
    g.fillStyle = '#c0a060';
    g.fillText('MASKS ON IN THE STEAM.', 24, 230);
    g.fillText('A COUGH IS NOT A SICK CHIT.', 24, 266);
  });
  P.box(tcx - 4.5, 1.35, tcz + 0.24, 3.1, 1.85, 0.05, '#2a2620');
  P.onUpdate((dt, t) => tally.redraw(4 + (Math.floor(t / 24) % 9)));

  // --- Lockers, along the east side near the platform -----------------------------------------------
  for (let i = 0; i < 3; i++) {
    const lz = 33 - i * 3.2;
    P.solid(12.6, 0, lz, 0.6, 2.1, 2.6, '#5a6a5a');
    for (let k = 0; k < 5; k++) {
      P.box(12.28, 0.1, lz - 1.04 + k * 0.52, 0.02, 1.9, 0.48, k % 2 ? '#6a7a6a' : '#627262');
      P.box(12.26, 1.6, lz - 1.04 + k * 0.52, 0.02, 0.06, 0.2, '#2a2a26');
    }
  }
  bench(P, 10.2, 30.0, 4.6, Math.PI / 2, { seat: '#6a5a40', frame: '#2a2620', back: false });
  P.sign('LOCKERS · HALL C', 12.25, 2.5, 30, -Math.PI / 2, 0.3, { bg: '#191714', ink: '#ffcf70' });
  P.anchor('lockers', 11.1, 33.6, Math.PI / 2, 1.6);

  // --- The foreman's booth: glass on a raised plinth, looking down the aisle ------------------------
  const fx = 10.8;
  const fz = 18;
  P.solid(fx, 0, fz, 4.6, 0.6, 4.2, '#4a463e');
  P.box(fx, 0.6, fz, 4.6, 1.0, 4.2, '#5a564c');
  for (const [dx, dz, w, d] of [[0, -2.05, 4.6, 0.1], [0, 2.05, 4.6, 0.1], [2.25, 0, 0.1, 4.2]]) P.box(fx + dx, 1.6, fz + dz, w, 1.6, d, '#4a463e');
  P.glass(fx - 2.3, 2.4, fz, 4.2, 1.6, Math.PI / 2, '#c0b090');
  P.box(fx, 3.2, fz, 4.8, 0.2, 4.4, '#3a362e');
  P.box(fx + 0.6, 1.6, fz, 0.9, 0.75, 1.8, '#6a5a40'); // desk
  P.glow(fx + 0.6, 2.36, fz + 0.4, 0.4, 0.02, 0.3, '#ffe0a0');
  P.sign('FOREMAN · HALL C', fx - 2.36, 3.55, fz, -Math.PI / 2, 0.34, { bg: '#191714', ink: '#ffcf70' });
  P.board(['SHIFT C-DAWN', 'Tenders on roster  64', 'Absent              3', 'Late                5', 'Overtime  ask at the booth'], fx - 2.36, 1.3, fz - 1.2, -Math.PI / 2, 1.3, { bg: '#191714', ink: '#ffcf70', lineHeight: 26 });
  P.anchor('npc:gadd', fx - 0.6, fz + 0.4, -Math.PI / 2, 1);
  P.anchor('foreman', fx - 3.3, fz + 0.4, Math.PI / 2, 1.7);

  // --- The canteen hatch and its tables (west) --------------------------------------------------------
  const cx = -12.6;
  const cz = 21;
  P.solid(cx, 0, cz, 1.2, 1.05, 5, '#5a5448');
  P.box(cx, 1.05, cz, 1.3, 0.06, 5.1, '#8a8478');
  P.box(cx - 0.6, 1.1, cz, 0.2, 2.2, 5, '#4a463e');
  P.box(cx, 3.3, cz, 1.6, 0.4, 5.4, '#3a362e');
  P.glow(cx - 0.45, 1.3, cz, 0.05, 1.6, 4.4, '#ffd8a0');
  for (const dz of [-1.6, 0, 1.6]) P.cyl(cx + 0.1, 1.11, cz + dz, 0.35, 0.3, 0.32, '#8a8a80', 10);
  P.sign('CANTEEN · WORKS SLOP 2 CR · EATEN HERE', cx + 0.66, 3.5, cz, Math.PI / 2, 0.36, { bg: '#191714', ink: '#ffcf70' });
  P.anchor('canteen', cx + 1.6, cz, -Math.PI / 2, 1.7);
  P.lane({ id: 'canteen', kind: 'queue', points: [[cx + 1.6, cz], [cx + 1.6, cz - 2.5], [cx + 3, cz - 4], [cx + 3, cz - 8]], width: 0.5, slots: 12 });
  const eatSpots = [];
  for (const [tx, tz] of [[-6.5, 17], [-6.5, 21], [-6.5, 25]]) {
    P.solid(tx, 0, tz, 1.0, 0.75, 2.4, '#5a5040');
    P.box(tx, 0.75, tz, 1.1, 0.05, 2.5, '#6a6050');
    for (const side of [-1, 1]) {
      P.box(tx + side * 0.9, 0, tz, 0.35, 0.45, 2.2, '#4a4238');
      eatSpots.push([tx + side * 0.95, tz - 0.6], [tx + side * 0.95, tz + 0.6]);
    }
    P.block(tx - 1.15, tz - 1.2, tx + 1.15, tz + 1.2);
  }
  P.lane({ id: 'eating', kind: 'loiter', points: eatSpots, width: 0.3, weight: 0.6, seated: true });

  // --- The works tap, on a pillar beside the aisle ------------------------------------------------------
  const wx = -6;
  const wz = 9;
  P.solid(wx - 0.9, 0, wz, 1.0, HEIGHT, 1.0, '#4d4a42');
  P.cyl(wx - 0.3, 0, wz, 0.22, 0.22, 2.0, '#5a7a8a', 10);
  P.box(wx - 0.05, 1.3, wz, 0.4, 0.08, 0.08, '#8a8a80');
  P.box(wx + 0.1, 0.5, wz, 0.5, 0.06, 0.6, '#3a3e40');
  P.sign('WORKS TAP · TALLY CARD', wx - 0.38, 2.6, wz, Math.PI / 2, 0.28, { bg: '#191714', ink: '#a0d0e0' });
  P.anchor('worksTap', wx + 1.0, wz, -Math.PI / 2, 1.6);
  P.lane({ id: 'worksTap', kind: 'queue', points: [[wx + 1.0, wz], [wx + 1.0, wz + 2], [wx + 1.0, wz + 5]], width: 0.4, slots: 7 });

  // --- Your vat (2,214), Tobin's, and the tenders at theirs ------------------------------------------
  const mine = vats.find((v) => v.n === 2214) ?? vats.find((v) => v.x === -11 && v.z < 0) ?? vats[0];
  const tobin = vats.find((v) => v.x === 11 && Math.abs(v.z - mine.z) <= PITCH && v !== mine) ?? vats.find((v) => v.x === 11) ?? vats[1];
  const faceOf = (v) => (v.x < 0 ? 1 : -1);
  P.anchor('vatStation', mine.x + faceOf(mine) * 2.75, mine.z, headingTo(mine.x + faceOf(mine) * 2.75, mine.z, mine.x, mine.z), 1.4);
  P.box(mine.x + faceOf(mine) * 2.2, 0.01, mine.z, 1.2, 0.01, 2.6, '#7a6a30'); // the worn patch where you stand
  P.anchor('npc:tobin', tobin.x + faceOf(tobin) * 2.6, tobin.z + 0.8, headingTo(tobin.x + faceOf(tobin) * 2.6, tobin.z + 0.8, tobin.x, tobin.z), 1);
  P.anchor('tobin', tobin.x + faceOf(tobin) * 3.6, tobin.z - 0.6, headingTo(tobin.x + faceOf(tobin) * 3.6, tobin.z - 0.6, tobin.x + faceOf(tobin) * 2.6, tobin.z + 0.8), 1.7);
  // Tenders posed at the other near vats.
  const tending = vats.filter((v) => Math.abs(v.x) === 11 && v !== mine && v !== tobin && v.z > north).map((v) => [v.x + faceOf(v) * 2.7, v.z]);
  P.lane({ id: 'tenders', kind: 'loiter', points: tending, width: 0.3, weight: 1 });

  // A barrier where Hall C's section ends and Hall D begins (you can see on, you cannot go on).
  for (let x = -14; x <= 14; x += 2) P.cyl(x, 0, north - 1.2, 0.05, 0.05, 1.0, yellow, 6);
  P.box(0, 0.9, north - 1.2, 28, 0.05, 0.05, '#2a2620');
  P.box(0, 0.6, north - 1.2, 28, 0.05, 0.05, yellow);
  P.sign('HALL D · TENDERS OF HALL D ONLY', 0, 1.5, north - 1.15, Math.PI, 0.3, { bg: '#191714', ink: '#ffcf70', double: true });

  // =================================================================================================
  // Lanes and the far crowd
  // =================================================================================================
  P.lane({ id: 'aisle', kind: 'flow', points: [[0, south - 2], [0, north], [0, -160]], width: 6, weight: 1 });
  P.lane({ id: 'cross', kind: 'flow', points: [[-14, mine.z + 3.5], [14, mine.z + 3.5]], width: 1.4, weight: 0.3 });
  P.lane({ id: 'platform', kind: 'flow', points: [[-HALF_W + 2, edge - 1.5], [HALF_W - 2, edge - 1.5]], width: 2, weight: 0.5 });
  const far = def.crowd?.far ?? 600;
  for (const x of [-14.5, 14.5, -21.5, 21.5]) P.farLanes.push({ from: [x, catY + 0.15, south - 34], to: [x, catY + 0.15, hallEnd + 40], width: 0.8, count: q(Math.round(far * 0.12)) });
  P.farLanes.push({ from: [0, 0, north - 4], to: [0, 0, hallEnd + 30], width: 10, count: q(Math.round(far * 0.3)) });
  for (const off of [-COPY_OFFSET, COPY_OFFSET]) P.farLanes.push({ from: [off, 0, south - 10], to: [off, 0, hallEnd + 40], width: 12, count: q(Math.round(far * 0.1)) });

  // =================================================================================================
  // Lights and view
  // =================================================================================================
  P.light('#ffb060', 30, 60, 0, 12, 22, 1);
  P.light('#ffb060', 30, 60, 0, 12, -12, 1);
  P.light('#ffa850', 14, 30, -9, 5, 21, 1);
  P.light('#ff9a40', 24, 50, 4, 10, -38, 1);

  // Billboard the light pools around the vertical axis so they always face the camera.

  P.walk(-walkW / 2 + 0.4, north, walkW / 2 - 0.4, edge - 0.4);

  return P.finish({
    hemi: ['#ffd8a0', '#5a4a36'],
    hemiScale: 1.5,
    fog: { color: '#7a6a50', density: 0.0042, phaseMix: 0.3 },
    far: 1400,
    ceilingY: 15,
    camera: { min: 1.6, max: 7, minPitch: -55, maxPitch: 75 },
    vantage: { pos: [-13.6, 8.4, 30], look: [2, 4, -40] },
  });
}
