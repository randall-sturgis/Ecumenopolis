// Owner: P5 — World: away places.
// `plaza` builder (§7.2 #7): Exchange Plaza, Ring Line stop 2. A 90 × 60 m plaza on the floor of a vast
// atrium, in front of the three-storey colonnade of the Ostrevane Sector Hall. The Labor Exchange on the
// east side, the Sector Hospital on the west, the Ring Line stairs and the Sennet Spire Spur lift, a dry
// fountain under a statue of an Emperor nobody can name, a news screen, the porters' yard, and overhead a
// sky-bridge with gravitic taxis drifting under the vault.
import * as THREE from 'three';
import { box, cylinder, plane } from '../kit/geometry.js';
import { windowAtlas } from '../kit/textures.js';
import { makePlace, shapeGeometry, instanced, cardBatch, radialTexture, bench, seats, doorway, softPoints, q, headingTo, scheduleHour } from './hall.js';

const VAULT = 52; // the atrium's ceiling

const HEADLINES = [
  'IMPERIAL WIRE · The Chamber of Provisions confirms the 4,112th grain consignment of the season.',
  'SECTOR BULLETIN · Ring Line stops 9–14 run every 6 minutes until further notice.',
  'IMPERIAL WIRE · A new tributary dam is dedicated on a world eleven jumps from here.',
  'SECTOR BULLETIN · Air grade at Exchange Plaza today: B. Thank the Bureau of Ventilation.',
  'LABOR EXCHANGE · Day labour draws at 06:00 and 13:00. Bring your Tally card.',
  'IMPERIAL WIRE · The Provender Ministry reports yeast output within two parts in a thousand of plan.',
  'SECTOR BULLETIN · Clerical certificate examinations: Restday, 10:00, at this plaza.',
  'IMPERIAL WIRE · The Emperor receives the delegations of three hundred sectors before noon.',
  'SECTOR HOSPITAL · Open at every hour. Consultations 40 cr. Debts may be garnished.',
];

export function build(def, kit, rng) {
  const P = makePlace(def, 'ostrevane');
  const params = def.params ?? {};
  const W = params.width ?? 90;
  const D = params.depth ?? 60;
  const hx = W / 2;
  const hz = D / 2;
  const storeys = params.colonnadeStoreys ?? 3;
  const r = () => rng();

  const stone = '#6a655c';
  const stoneLight = '#857f72';
  const bronze = '#8a6a3a';
  const hallStone = '#a39a88';

  // =================================================================================================
  // The floor: flags, an inlaid ring at the centre, and a wide border
  // =================================================================================================
  P.box(0, -0.2, 0, W + 40, 0.2, D + 40, stone);
  for (let x = -hx; x <= hx; x += 3) P.box(x, 0, 0, 0.05, 0.004, D, '#5a554c');
  for (let z = -hz; z <= hz; z += 3) P.box(0, 0, z, W, 0.004, 0.05, '#5a554c');
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    P.add(box(1.0, 0.006, 0.35), { position: [Math.sin(a) * 11.5, 0, 2 + Math.cos(a) * 11.5], rotationY: a, color: i % 2 ? '#a08a50' : '#5a6a7a' });
  }

  // =================================================================================================
  // North: the Sector Hall and its three-storey colonnade
  // =================================================================================================
  const colZ = -hz + 3; // the front row of columns
  const storeyH = 10;
  const colonnadeH = storeys * storeyH;
  // Steps up to the colonnade (not walkable: the floor is one level; you stop at the foot).
  for (let i = 0; i < 6; i++) P.box(0, i * 0.2, -hz + 6 - i * 0.6, 70, 0.2, 1.2, i % 2 ? hallStone : '#9a917f');
  P.box(0, 0, -hz + 0.5, 70, 1.2, 4, '#9a917f');
  P.block(-35, -hz - 2, 35, -hz + 6.4);
  // The facade behind the columns: a wall with tall windows per storey.
  const facadeZ = -hz - 4;
  P.span(-36, facadeZ - 0.6, 36, facadeZ, 0, colonnadeH + 4, hallStone);
  const glassWin = [];
  for (let s = 0; s < storeys; s++) {
    for (let x = -32; x <= 32; x += 6) {
      if (s === 0 && Math.abs(x) < 4) continue; // the doors
      glassWin.push([x, 1.4 + s * storeyH, 2.2, storeyH - 3.2]);
    }
  }
  for (const [x, y, w, h] of glassWin) P.glow(x, y, facadeZ + 0.05, w, h, 0.05, r() < 0.7 ? '#e8d4a0' : '#9a8a6a');
  // Columns: three storeys stacked, each with base and capital; entablatures between.
  const column = shapeGeometry((add) => {
    add(box(2.2, 0.6, 2.2), { position: [0, 0, 0], color: '#b0a690' });
    add(cylinder(0.75, 0.85, storeyH - 1.4, 14), { position: [0, 0.6, 0], color: '#c2b8a2' });
    add(cylinder(1.1, 0.8, 0.5, 14), { position: [0, storeyH - 0.8, 0], color: '#b0a690' });
    add(box(2.4, 0.3, 2.4), { position: [0, storeyH - 0.3, 0], color: '#a39a88' });
  });
  const cols = instanced(P, column, 2 * 13 * storeys);
  for (let s = 0; s < storeys; s++) {
    for (let i = 0; i < 13; i++) {
      const x = -33 + i * 5.5;
      cols.push(x, s * storeyH, colZ, 0, 1);
      cols.push(x, s * storeyH, colZ - 3.6, 0, 1, '#d0c8b4');
    }
  }
  cols.commit();
  for (let i = 0; i < 13; i++) P.block(-33 + i * 5.5 - 1.1, colZ - 1.1, -33 + i * 5.5 + 1.1, colZ + 1.1);
  for (let s = 1; s <= storeys; s++) {
    P.span(-35, colZ - 5, 35, colZ + 1.3, s * storeyH, 1.2, '#a39a88');
    P.span(-35, colZ + 1.0, 35, colZ + 1.3, s * storeyH + 0.2, 0.8, '#8a826f');
    // Galleries behind each upper storey's columns, with people on them (far lanes).
    if (s < storeys) P.farLanes.push({ from: [-32, s * storeyH + 1.2, colZ - 2], to: [32, s * storeyH + 1.2, colZ - 2], width: 2, count: q(30) });
  }
  // Above the colonnade: the hall's upper mass, its name, and a great clock.
  P.span(-36, facadeZ - 0.6, 36, colZ + 1.3, colonnadeH + 1.2, 6, '#9a917f');
  P.sign('OSTREVANE SECTOR HALL', 0, colonnadeH + 4.2, colZ + 1.35, 0, 2.4, { bg: '#9a917f', ink: '#3a3226' });
  const hallClock = P.canvasSign(256, 256, 6, 0, colonnadeH + 11, facadeZ + 0.1, 0, (g, w, h, hour) => {
    g.fillStyle = '#e8dcc0';
    g.beginPath();
    g.arc(w / 2, h / 2, w / 2 - 6, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = bronze;
    g.stroke();
    g.fillStyle = '#3a3226';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.fillRect(w / 2 + Math.sin(a) * 100 - 4, h / 2 - Math.cos(a) * 100 - 4, 8, 8);
    }
    if (hour == null) return;
    g.strokeStyle = '#2a2218';
    const hand = (angle, len, width) => {
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(w / 2, h / 2);
      g.lineTo(w / 2 + Math.sin(angle) * len, h / 2 - Math.cos(angle) * len);
      g.stroke();
    };
    hand(((hour % 12) / 12) * Math.PI * 2, 60, 12);
    hand((hour % 1) * Math.PI * 2, 95, 6);
  }, { transparent: true });
  P.onUpdate((dt, t) => hallClock.redraw(Math.floor(scheduleHour(t, def.lightSchedule) * 60) / 60));
  P.span(-36, facadeZ - 0.6, 36, facadeZ, colonnadeH + 4, VAULT - colonnadeH - 4, '#8a826f');

  // The bronze doors (locked), open just enough to show the interior: a long lit hall of desks.
  const doorW = 6;
  P.box(0, 0, facadeZ + 0.1, doorW + 1.6, 9.2, 0.6, bronze);
  P.glow(0, 0.2, facadeZ + 0.45, doorW, 8.4, 0.02, '#f0dcae');
  P.box(-doorW / 4 - 0.8, 0.2, facadeZ + 0.5, doorW / 2 - 1.2, 8.4, 0.12, '#6a4e28'); // left leaf, half open
  P.box(doorW / 4 + 0.8, 0.2, facadeZ + 0.5, doorW / 2 - 1.2, 8.4, 0.12, '#6a4e28'); // right leaf
  // Inside: carpet, desks, chandeliers receding (seen through the gap).
  const inside = facadeZ - 0.6;
  P.box(0, 0.02, inside - 30, 3, 0.02, 60, '#7a2a2a');
  P.span(-10, inside - 60, 10, inside, -0.1, 0.1, '#b8ae98');
  P.span(-10, inside - 60, -9.8, inside, 0, 14, '#d8ccb0');
  P.span(9.8, inside - 60, 10, inside, 0, 14, '#d8ccb0');
  P.span(-10, inside - 60.2, 10, inside - 60, 0, 14, '#e8dcc0');
  for (let z = inside - 6; z > inside - 58; z -= 6) {
    for (const x of [-5, 5]) P.box(x, 0, z, 2.6, 0.9, 1.2, '#5a3a22');
    P.glow(0, 9, z, 1.4, 0.6, 1.4, '#fff0c8');
  }
  P.anchor('hallDoors', 0, -hz + 7.4, Math.PI, 1.8);
  P.board(['THE OSTREVANE SECTOR HALL', 'Officials and summoned petitioners.', 'Petitions are received by post', 'at the Labor Exchange, window 8.'], -8.5, 1.6, -hz + 6.5, 0, 3.0,
    { bg: '#3a3226', ink: '#e8dcc0', lineHeight: 28 });
  P.box(-8.5, 0, -hz + 6.4, 0.2, 1.0, 0.2, bronze);

  // =================================================================================================
  // The atrium above: tiers of windows on every side, the vault, the sky-bridge, taxis
  // =================================================================================================
  const atlas = P.own(windowAtlas().clone());
  atlas.wrapS = atlas.wrapT = THREE.RepeatWrapping;
  atlas.needsUpdate = true;
  const windowMat = P.own(new THREE.MeshBasicMaterial({ map: atlas, color: '#c8b8a0', fog: true }));
  const windows = (x, y, z, w, h, ry) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 12), uv.getY(i) * (h / 12));
    P.add(g, { position: [x, y, z], rotationY: ry, color: '#ffffff' }, windowMat);
    g.dispose();
  };
  windows(0, (colonnadeH + 10 + VAULT) / 2 + 2, facadeZ - 0.7, W + 30, VAULT - colonnadeH - 12, 0);
  windows(-hx - 6, (14 + VAULT) / 2, 0, D + 40, VAULT - 14, Math.PI / 2);
  windows(hx + 6, (14 + VAULT) / 2, 0, D + 40, VAULT - 14, -Math.PI / 2);
  windows(0, (12 + VAULT) / 2, hz + 12, W + 30, VAULT - 12, Math.PI);
  // The vault: a coffered ceiling with panel lights (dimmed by the phase).
  P.box(0, VAULT, 0, W + 40, 1, D + 40, '#3a3630');
  for (let x = -hx; x <= hx; x += 10) for (let z = -hz; z <= hz + 10; z += 10) P.strip(x, VAULT - 0.3, z, 5, 0.2, 5, '#ffe8c0');
  for (let x = -hx - 5; x <= hx + 5; x += 10) P.box(x, VAULT - 1.6, 5, 0.6, 1.6, D + 40, '#4a4640');

  // The sky-bridge: a deck from the hospital side to the Exchange side, people crossing it.
  const bz = -4;
  const by = 26;
  P.box(0, by, bz, W + 14, 0.8, 5, '#5a5650');
  P.box(0, by + 0.8, bz - 2.4, W + 14, 1.1, 0.12, '#3e3a34');
  P.box(0, by + 0.8, bz + 2.4, W + 14, 1.1, 0.12, '#3e3a34');
  P.glass(0, by + 2.3, bz - 2.4, W + 14, 1.6, 0, '#a8c0d0');
  P.glass(0, by + 2.3, bz + 2.4, W + 14, 1.6, 0, '#a8c0d0');
  for (let x = -hx; x <= hx; x += 6) P.glow(x, by - 0.05, bz, 1.6, 0.05, 0.5, '#ffe0a0');
  P.sign('SKY-BRIDGE · HALL TO EXCHANGE · STAFF PASSES', 0, by + 1.6, bz + 2.5, 0, 0.6, { bg: '#1d1c1a', ink: '#f2d9a0' });
  P.farLanes.push({ from: [-hx - 6, by + 0.8, bz], to: [hx + 6, by + 0.8, bz], width: 3, count: q(60) });
  // Higher walkways on the atrium walls, crowded.
  for (const y of [18, 32, 42]) {
    P.box(-hx - 4, y, 0, 3, 0.4, D + 30, '#4a4640');
    P.box(hx + 4, y, 0, 3, 0.4, D + 30, '#4a4640');
    P.farLanes.push({ from: [-hx - 4, y + 0.4, -hz - 8], to: [-hx - 4, y + 0.4, hz + 8], width: 2, count: q(40) });
    P.farLanes.push({ from: [hx + 4, y + 0.4, -hz - 8], to: [hx + 4, y + 0.4, hz + 8], width: 2, count: q(40) });
  }

  // Gravitic taxis: lit pods drifting in loops under the vault (40 cr a ride; nobody here takes one).
  const TAXIS = q(14);
  const pod = shapeGeometry((add) => {
    add(box(2.6, 1.1, 1.4), { position: [0, 0, 0], color: '#2a3a4a' });
    add(box(2.0, 0.5, 1.2), { position: [0.2, 1.1, 0], color: '#a8c0d8' });
    add(box(2.2, 0.1, 1.0), { position: [0, -0.1, 0], color: '#ffe8a0' });
  });
  const taxis = instanced(P, pod, TAXIS);
  const taxiPaths = [];
  for (let i = 0; i < TAXIS; i++) {
    taxiPaths.push({ rx: 25 + r() * 40, rz: 14 + r() * 20, y: 30 + r() * 16, phase: r() * Math.PI * 2, speed: (0.025 + r() * 0.03) * (r() < 0.5 ? 1 : -1), cx: (r() - 0.5) * 20, cz: (r() - 0.5) * 10 });
    taxis.push(0, 0, 0);
  }
  taxis.commit();
  const tm = new THREE.Object3D();
  P.onUpdate((dt, t, phase, clock) => {
    taxiPaths.forEach((p, i) => {
      const a = p.phase + clock * p.speed;
      const x = p.cx + Math.cos(a) * p.rx;
      const z = p.cz + Math.sin(a) * p.rz;
      tm.position.set(x, p.y + Math.sin(clock * 0.3 + i) * 0.6, z);
      tm.rotation.set(0, Math.atan2(-Math.sin(a) * p.rx * Math.sign(p.speed), Math.cos(a) * p.rz * Math.sign(p.speed)) - Math.PI / 2, 0);
      tm.updateMatrix();
      taxis.mesh.setMatrixAt(i, tm.matrix);
    });
    taxis.mesh.instanceMatrix.needsUpdate = true;
  });

  // =================================================================================================
  // East: the Labor Exchange
  // =================================================================================================
  const ex = hx;
  P.span(ex, -hz + 2, ex + 10, hz - 4, 0, 12, '#6a6458');
  P.span(ex - 0.4, -hz + 2, ex, hz - 4, 9.5, 1.2, '#3a3630');
  P.span(ex - 0.45, -18, ex - 0.4, 11, 4.85, 0.1, '#ffe0a8', P.mats.glow); // a lit fascia over the counters
  for (let z = -17.8; z <= 11; z += 3.6) P.box(ex - 0.2, 0, z, 0.4, 4.8, 0.5, '#57524a');
  P.sign('LABOR EXCHANGE · OSTREVANE', ex - 0.45, 10.1, -4, -Math.PI / 2, 1.3, { bg: '#1d1c1a', ink: '#f2d9a0' });
  // Eight counter windows.
  const windowsZ = [];
  for (let i = 0; i < 8; i++) {
    const wz = -16 + i * 3.6;
    windowsZ.push(wz);
    P.box(ex - 0.6, 0, wz, 1.2, 1.1, 3.0, '#6a5a48');
    P.box(ex - 0.6, 1.1, wz, 1.3, 0.06, 3.1, '#8a7a62');
    P.glass(ex - 0.25, 1.9, wz, 2.6, 1.5, Math.PI / 2, '#c8d8e0');
    P.glow(ex - 0.06, 1.15, wz, 0.04, 1.6, 2.6, i === 7 ? '#4a463e' : '#e8dcb8');
    if (i !== 7) P.box(ex - 0.1, 1.15, wz + (i % 2 ? 0.5 : -0.4), 0.06, 0.75, 0.5, '#3a3430'); // a clerk behind the glass
    P.box(ex - 0.2, 3.0, wz - 1.55, 0.3, 3, 0.15, '#3a3630');
  }
  P.block(ex - 1.3, -18, ex, -16 + 7 * 3.6 + 1.5);
  P.labels(windowsZ.map((wz, i) => ({ text: `${i + 1}`, x: ex - 0.25, y: 3.4, z: wz, ry: -Math.PI / 2, h: 0.5 })), { bg: '#1d1c1a', ink: '#f2d9a0', mono: true });
  P.labels([
    { text: 'REGISTRATION · REPORTING', x: ex - 0.25, y: 4.1, z: -14.2, ry: -Math.PI / 2, h: 0.34 },
    { text: 'POSTINGS · APPLICATIONS', x: ex - 0.25, y: 4.1, z: -7, ry: -Math.PI / 2, h: 0.34 },
    { text: 'DAY LABOUR · PORTERAGE', x: ex - 0.25, y: 4.1, z: 0.2, ry: -Math.PI / 2, h: 0.34 },
    { text: 'CLASSES · EXAMS', x: ex - 0.25, y: 4.1, z: 5.6, ry: -Math.PI / 2, h: 0.3 },
    { text: 'CLOSED', x: ex - 0.25, y: 4.1, z: 9.2, ry: -Math.PI / 2, h: 0.3 },
  ], { bg: '#1d1c1a', ink: '#c8b890' });
  // The postings board: what there is, and how many want it.
  P.board([
    { text: 'POSTINGS · TODAY', ink: '#ffe0a0' },
    'Clerk, Kessendine Annex ··········· 1 post · 2,906 applicants',
    'Duct crew, Sump −104 (Swing) ········· 3 posts · 412 applicants',
    'Vat tender, Culture Works No. 5 ········ 0 posts · 1,880 waiting',
    'Porter, day labour (draws 06 · 13) ···· 40 places · 1,130 at the draw',
    'Lamp-man, Ward 41 ······························ 1 post · 77 applicants',
    'Courier, Hask Bend (own shoes) ·········· 2 posts · 361 applicants',
    { text: 'Applications close at 18:00. Bring your Tally card.', ink: '#c8b890' },
  ], ex - 0.25, 7.2, -1, -Math.PI / 2, 15, { bg: '#1d1c1a', ink: '#f2d9a0', lineHeight: 30, width: 1024 });
  P.anchor('laborExchange', ex - 2.6, -12.6, Math.PI / 2, 2.0);
  const exQueue = [[ex - 2.6, -12.6], [ex - 2.6, -10], [ex - 6, -10], [ex - 6, -7], [ex - 3, -7], [ex - 3, -3], [ex - 7, -3], [ex - 7, 2], [ex - 9, 6]];
  P.lane({ id: 'laborExchange', kind: 'queue', points: exQueue, width: 0.5, slots: 36 });
  for (const [x, z] of [[ex - 4.3, -8.5], [ex - 4.3, -5], [ex - 5, -1]]) {
    P.cyl(x, 0, z, 0.04, 0.04, 0.95, '#c8a040', 6);
    P.cyl(x, 0, z, 0.16, 0.16, 0.04, '#c8a040', 8);
  }
  // The examiner's desk at the north end of the frontage.
  const ix = ex - 4;
  const iz = -21;
  P.solid(ix, 0, iz, 2.6, 0.8, 1.2, '#5a3a22');
  P.box(ix, 0.8, iz, 2.7, 0.05, 1.3, '#7a5a38');
  P.box(ix - 0.7, 0.85, iz, 0.6, 0.06, 0.45, '#e8e0c8');
  P.glow(ix + 0.6, 0.85, iz - 0.3, 0.3, 0.3, 0.05, '#ffe0a0');
  P.sign('EXAMINATIONS · CLERICAL CERTIFICATE', ix, 2.1, iz + 0.7, -0.4, 0.3, { bg: '#1d1c1a', ink: '#f2d9a0' });
  P.box(ix + 1.25, 0, iz + 0.6, 0.08, 1.9, 0.08, '#3a3630');
  P.anchor('npc:imbry', ix + 0.4, iz - 1.1, Math.PI * 0.85, 1);
  P.anchor('examiner', ix - 0.6, iz + 1.6, Math.PI, 1.7);
  P.cyl(ix + 0.4, 0, iz - 1.2, 0.3, 0.3, 0.45, '#3a2a1a', 8);

  // =================================================================================================
  // West: the Sector Hospital
  // =================================================================================================
  const wx = -hx;
  P.span(wx - 10, -hz + 2, wx, hz - 4, 0, 14, '#b8bab2');
  P.span(wx, -hz + 2, wx + 0.3, hz - 4, 0, 1.2, '#4a7a70');
  P.span(wx, -hz + 2, wx + 0.4, hz - 4, 12, 1.2, '#4a7a70');
  const hz0 = -2;
  P.glow(wx + 0.1, 0, hz0, 0.05, 4.2, 7, '#e8fff4');
  P.box(wx + 0.25, 0, hz0 - 1.8, 0.1, 4.2, 0.12, '#2a3a38');
  P.box(wx + 0.25, 0, hz0 + 1.8, 0.1, 4.2, 0.12, '#2a3a38');
  P.box(wx + 0.25, 4.2, hz0, 0.3, 0.3, 7.4, '#2a3a38');
  P.box(wx + 3, 4.8, hz0, 6, 0.3, 9, '#4a7a70'); // canopy
  for (const sz of [-4.2, 4.2]) P.cyl(wx + 5.6, 0, hz0 + sz, 0.15, 0.15, 4.8, '#9aa8a4', 8);
  P.block(wx + 5.4, hz0 - 4.4, wx + 5.8, hz0 - 4.0);
  P.block(wx + 5.4, hz0 + 4.0, wx + 5.8, hz0 + 4.4);
  P.sign('SECTOR HOSPITAL', wx + 0.45, 7.6, hz0, Math.PI / 2, 1.4, { bg: '#1c2a28', ink: '#d8f4ec' });
  P.sign('OPEN AT EVERY HOUR · CONSULTATION 40 CR · DEBTS GARNISHED AT 25%', wx + 0.45, 6.2, hz0, Math.PI / 2, 0.36, { bg: '#1c2a28', ink: '#a8d8c8' });
  // A teal emblem: a ring and a bar.
  P.cyl(wx + 0.5, 9.2, hz0 - 8, 1.2, 1.2, 0.15, '#5aa090', 20, undefined, [0, 0, Math.PI / 2]);
  P.box(wx + 0.62, 9.25, hz0 - 8, 0.05, 2.0, 0.4, '#e8fff4');
  for (let y = 0; y < 3; y++) for (let z = -hz + 5; z < hz - 6; z += 4) if (Math.abs(z - hz0) > 5) P.glow(wx + 0.05, 1.2 + y * 4, z, 0.05, 2.2, 2.6, r() < 0.8 ? '#d8f0e8' : '#8aa098');
  P.anchor('hospital', wx + 1.8, hz0, -Math.PI / 2, 2.0);
  P.anchor('fromHospital', wx + 3.4, hz0 + 1.2, Math.PI / 2, 1);
  P.lane({ id: 'hospital', kind: 'queue', points: [[wx + 1.8, hz0], [wx + 3.2, hz0], [wx + 4.6, hz0 + 1.6], [wx + 4.6, hz0 + 5]], width: 0.5, slots: 8 });
  // A bench outside for those waiting to be fetched.
  bench(P, wx + 1.0, hz0 + 7, 3.2, Math.PI / 2, { seat: '#5a7a72', frame: '#2a3a38' });
  bench(P, wx + 1.0, hz0 - 7, 3.2, Math.PI / 2, { seat: '#5a7a72', frame: '#2a3a38' });

  // =================================================================================================
  // North-west: the Sennet Spire Spur lift; South: the Ring Line stairs
  // =================================================================================================
  const lx = -hx + 9;
  const lz = -hz + 9;
  P.cyl(lx, 0, lz, 2.6, 2.8, 0.4, '#3e3a34', 16);
  P.block(lx - 2.6, lz - 2.6, lx + 2.6, lz + 1.8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    P.box(lx + Math.sin(a) * 2.4, 0, lz + Math.cos(a) * 2.4, 0.25, VAULT, 0.25, '#4a4640');
  }
  const shaftGlass = new THREE.Mesh(P.own(new THREE.CylinderGeometry(2.4, 2.4, VAULT, 16, 1, true).translate(0, VAULT / 2, 0)),
    P.own(new THREE.MeshBasicMaterial({ color: '#a8c8e0', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })));
  shaftGlass.position.set(lx, 0, lz);
  P.group.add(shaftGlass);
  const cab = new THREE.Group();
  const cabMesh = new THREE.Mesh(P.own(new THREE.CylinderGeometry(2.1, 2.1, 3, 14, 1, true).translate(0, 1.5, 0)),
    P.own(new THREE.MeshBasicMaterial({ color: '#ffe8c0', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })));
  const cabRoof = new THREE.Mesh(P.own(shapeGeometry((add) => add(cylinder(2.15, 2.15, 0.3, 14), { position: [0, 0, 0], color: '#3a3630' }))), P.mats.solid);
  cabRoof.position.y = 3;
  cab.add(cabMesh, cabRoof);
  cab.position.set(lx, 0.4, lz);
  P.group.add(cab);
  P.sign('SENNET SPIRE SPUR · OVERLOOK', lx, 4.6, lz + 2.7, 0, 0.5, { bg: '#202428', ink: '#e0ecf8' });
  P.board(['THE OVERLOOK, LEVEL −3', 'Open 09:00–17:00 sky time', 'Spur 2 cr · Ticket 20 cr at the gate', 'Presentable dress, please', 'Ascent 30 minutes'], lx + 4.4, 1.6, lz + 1.2, -0.5, 2.4,
    { bg: '#202428', ink: '#e0ecf8', lineHeight: 28 });
  P.box(lx + 4.4, 0, lz + 1.2, 0.15, 1.0, 0.15, '#3e3a34');
  P.anchor('spireLift', lx, lz + 3.4, Math.PI, 1.9);
  P.anchor('fromSpire', lx + 1.6, lz + 4.8, Math.PI * 0.75, 1);
  // The cab rises and falls on a slow cycle (30 minutes there, 30 back, shown much faster).
  P.onUpdate((dt, t, phase, clock) => {
    const k = (Math.sin(clock * 0.05) + 1) / 2;
    cab.position.y = 0.4 + k * (VAULT - 4);
  });

  // The Ring Line stairs, going down at the south side.
  const sz = hz - 2;
  P.box(0, -0.2, sz + 2, 14, 0.2, 6, '#121110'); // the dark of the stairwell
  for (let i = 0; i < 10; i++) P.box(0, -0.4 - i * 0.35, sz + 0.2 + i * 0.4, 12, 0.35, 0.4, i % 2 ? '#4a463e' : '#57524a');
  for (const sx of [-1, 1]) {
    P.box(sx * 6.4, 0, sz + 2, 0.4, 1.1, 6, '#3e3a34');
    P.box(sx * 6.4, 1.1, sz + 2, 0.5, 0.08, 6, bronze);
  }
  P.block(-6.6, sz - 0.1, 6.6, sz + 6);
  P.glow(0, -4, sz + 5, 12, 3.6, 0.05, '#c89a50');
  P.box(0, 3.6, sz - 0.2, 14, 1.2, 0.4, '#1d1c1a');
  P.sign('RING LINE · STOP 2 · EXCHANGE PLAZA', 0, 4.2, sz - 0.42, Math.PI, 0.6, { bg: '#1d1c1a', ink: '#f2d9a0' });
  P.sign('RING LINE · STOP 2 · EXCHANGE PLAZA', 0, 4.2, sz + 0.02, 0, 0.6, { bg: '#1d1c1a', ink: '#f2d9a0' });
  for (const sx of [-1, 1]) P.box(sx * 6.8, 0, sz - 0.2, 0.3, 4.2, 0.3, '#3e3a34');
  P.anchor('rideHome', 0, sz - 1.6, 0, 2.0);
  P.anchor('fromJunction', -2, sz - 3.2, Math.PI, 1);
  // Beyond the stairs: the south wall with two arcades leaving the plaza into the sector.
  P.span(-hx - 20, hz + 6, hx + 20, hz + 6.4, 0, 14, '#5d5850');
  for (const sx of [-1, 1]) {
    const ax = sx * 30;
    P.glow(ax, 0, hz + 6.2, 10, 8, 0.1, '#b89a68');
    P.box(ax, 8, hz + 5.8, 11, 1, 0.8, '#4a4640');
    P.sign(sx < 0 ? 'NINTH CROSSWAY 2.1 KM' : 'HASK BEND 6.4 KM', ax, 9.2, hz + 5.4, Math.PI, 0.6, { bg: '#1d1c1a', ink: '#f2d9a0' });
  }
  P.span(-hx, hz - 4, -hx - 0.3, hz + 6, 0, 14, '#5d5850');
  P.span(hx, hz - 4, hx + 0.3, hz + 6, 0, 14, '#5d5850');

  // =================================================================================================
  // Centre: the dry fountain and the statue; the news screen; benches
  // =================================================================================================
  const fx = 0;
  const fz = 2;
  P.cyl(fx, 0, fz, 7.0, 7.2, 0.7, '#7a7468', 32);
  P.cyl(fx, 0.7, fz, 6.4, 6.4, 0.02, '#4a463e', 32);
  P.cyl(fx, 0, fz, 1.6, 1.8, 3.2, '#8a8478', 12);
  P.block(fx - 6.6, fz - 6.6, fx + 6.6, fz + 6.6);
  // The Emperor (which one is no longer agreed), robed, one arm raised toward the vault. Patinated bronze.
  const patina = '#5f7a68';
  P.cyl(fx, 3.2, fz, 0.55, 1.15, 2.6, patina, 12); // the robe
  P.cyl(fx, 5.8, fz, 0.62, 0.5, 0.9, '#58705f', 10); // chest
  P.box(fx, 6.55, fz, 1.5, 0.35, 0.6, patina); // shoulders
  P.cyl(fx, 6.9, fz, 0.16, 0.2, 0.25, patina, 8); // neck
  P.add(new THREE.SphereGeometry(0.3, 10, 8), { position: [fx, 7.35, fz], color: '#668270' }); // head
  P.cyl(fx, 7.62, fz, 0.32, 0.3, 0.12, '#8a7a40', 10); // a plain circlet, gilded once
  P.add(cylinder(0.11, 0.14, 1.6, 6), { position: [fx + 0.7, 6.5, fz], rotation: [0, 0, -0.35], color: patina }); // raised arm
  P.add(cylinder(0.12, 0.14, 1.3, 6), { position: [fx - 0.72, 6.55, fz + 0.1], rotation: [0.25, 0, 2.9], color: patina }); // lowered arm
  P.add(box(0.5, 1.6, 0.06), { position: [fx - 0.9, 3.6, fz + 0.4], rotation: [0, 0.3, 0.05], color: '#56705e' }); // a scroll, or a cloak's fold
  P.sign('AN EMPEROR · GIFT OF THE WARDS OF OSTREVANE', fx, 1.9, fz + 1.82, 0, 0.18, { bg: '#5a554c', ink: '#c8b890' });
  // Coins in the dry basin, and a few dead leaves from nowhere.
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2;
    const d = 2.2 + r() * 3.8;
    P.box(fx + Math.sin(a) * d, 0.72, fz + Math.cos(a) * d, 0.06, 0.01, 0.06, r() < 0.7 ? '#b8963a' : '#8a6a3a');
  }
  // Benches around the basin.
  const benchSeats = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const bx = fx + Math.sin(a) * 9;
    const bzz = fz + Math.cos(a) * 9;
    // Back to the basin, facing out across the plaza.
    bench(P, bx, bzz, 3, a, { seat: '#6a5a48', frame: '#3a3632' });
    benchSeats.push(...seats(bx, bzz, 3, a));
  }
  P.anchor('bench', fx + Math.sin(Math.PI / 8 + Math.PI) * 10.9, fz + Math.cos(Math.PI / 8 + Math.PI) * 10.9, Math.PI / 8, 1.8);
  P.lane({ id: 'benches', kind: 'loiter', points: benchSeats.filter((_, i) => i % 2 === 0), width: 0.3, weight: 0.8, seated: true });

  // The news screen on a pylon, facing the station stairs.
  const nx = 16;
  const nz = 8;
  P.solid(nx, 0, nz, 1.2, 6, 1.0, '#2a2826');
  P.box(nx, 6, nz, 9.4, 4.4, 0.6, '#1a1918');
  const ticker = P.canvasSign(1024, 440, 9, nx, 8.2, nz + 0.32, 0, (g, w, h, k) => {
    g.fillStyle = '#0a1418';
    g.fillRect(0, 0, w, h);
    const n = HEADLINES.length;
    const index = Number.isFinite(k) ? ((Math.floor(k) % n) + n) % n : 0;
    const [tier, ...rest] = HEADLINES[index].split(' · ');
    g.fillStyle = tier.startsWith('IMPERIAL') ? '#e8c870' : '#8ad0e8';
    g.font = '600 44px system-ui, sans-serif';
    g.fillText(tier, 36, 72);
    g.fillStyle = '#e8eef0';
    g.font = '40px system-ui, sans-serif';
    const words = rest.join(' · ').split(' ');
    let line = '';
    let y = 150;
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > w - 72) {
        g.fillText(line, 36, y);
        y += 54;
        line = word;
      } else line = next;
    }
    if (line) g.fillText(line, 36, y);
    g.fillStyle = '#3a5a64';
    g.fillRect(0, h - 40, w, 40);
    g.fillStyle = '#c8e0e8';
    g.font = '26px ui-monospace, monospace';
    g.fillText('TRANTOR · 41,206,000,000 AND RISING · AIR GRADE B · OSTREVANE SECTOR', 24, h - 12);
  });
  P.box(nx, 6, nz - 0.32, 9.0, 4.0, 0.02, '#14181a');
  P.onUpdate((dt, t, phase, clock) => ticker.redraw(Math.floor(clock / 9)));
  P.anchor('newsScreen', nx, nz + 3.4, Math.PI, 2.0);
  P.lane({ id: 'watching', kind: 'loiter', points: [[nx - 3, nz + 4.5], [nx - 1.2, nz + 5.2], [nx + 1.6, nz + 4.8], [nx + 3.4, nz + 5.6], [nx + 0.4, nz + 6.6]], width: 0.4, weight: 0.6 });

  // =================================================================================================
  // South-east: the porters' yard
  // =================================================================================================
  const px = hx - 9;
  const pz = hz - 10;
  P.box(px, 0, pz - 6, 14, 0.9, 0.12, '#3e3a34');
  P.box(px - 7, 0, pz, 0.12, 0.9, 12, '#3e3a34');
  P.box(px - 7, 0.9, pz, 0.16, 0.06, 12, '#c8a020');
  P.box(px, 0.9, pz - 6, 14, 0.06, 0.16, '#c8a020');
  for (let i = 0; i < 16; i++) {
    const cx = px - 4 + (i % 4) * 2.4 + r() * 0.4;
    const cz = pz - 3 + Math.floor(i / 4) * 2.6;
    const h = 0.6 + Math.floor(r() * 3) * 0.6;
    if (i === 5 || i === 6) continue; // the space where the porters stand
    P.solid(cx, 0, cz, 1.6, h, 1.6, r() < 0.5 ? '#7a6a4a' : '#6a5a3e');
    P.box(cx, h, cz, 1.62, 0.03, 0.2, '#3a3226');
  }
  for (const [cx, cz, ry] of [[px + 5, pz + 4, 0.4], [px + 2.4, pz + 4.4, -0.2]]) {
    P.box(cx, 0.25, cz, 1.0, 0.08, 1.6, '#5a5650', ry);
    P.box(cx, 0.33, cz, 0.06, 0.9, 1.6, '#3a3630', ry);
    P.cyl(cx, 0, cz, 0.2, 0.2, 0.1, '#2a2826', 8);
  }
  P.block(px - 7.2, pz - 6.2, px + 7, pz - 5.8);
  P.block(px - 7.2, pz - 6, px - 6.8, pz + 6);
  P.sign('PORTERAGE · DAY LABOUR MUSTER', px, 2.0, pz - 6.05, 0, 0.36, { bg: '#1d1c1a', ink: '#f2d9a0', double: true });
  P.box(px, 0, pz - 6.05, 0.1, 1.8, 0.1, '#3e3a34');
  P.anchor('porterYard', px - 1.4, pz - 0.6, Math.PI / 2, 1.6);
  P.lane({ id: 'porters', kind: 'loiter', points: [[px - 1.2, pz - 1.6], [px + 0.2, pz - 0.2], [px - 1.6, pz + 1.2], [px + 3.6, pz + 2.8]], width: 0.4, weight: 0.5 });

  // =================================================================================================
  // Lanes, light, view
  // =================================================================================================
  P.lane({ id: 'toExchange', kind: 'flow', points: [[0, sz - 1], [12, 14], [30, 0], [ex - 3, -14]], width: 3, weight: 1 });
  P.lane({ id: 'toHospital', kind: 'flow', points: [[-1, sz - 1], [-14, 14], [-30, 2], [wx + 3, hz0]], width: 3, weight: 0.6 });
  P.lane({ id: 'crossing', kind: 'flow', points: [[-hx + 2, -14], [-12, -14], [12, -14], [hx - 4, -18]], width: 4, weight: 1 });
  P.lane({ id: 'arcades', kind: 'flow', points: [[-30, hz + 8], [-24, hz - 6], [24, hz - 6], [30, hz + 8]], width: 3, weight: 0.8 });
  P.lane({ id: 'toSpire', kind: 'flow', points: [[lx + 2, lz + 4], [-14, -10], [0, -16], [0, -hz + 8]], width: 2, weight: 0.4 });
  // Distant crowd crossing the plaza beyond the near ones, and under the colonnade.
  P.farLanes.push({ from: [-32, 0, colZ - 1.8], to: [32, 0, colZ - 1.8], width: 1.6, count: q(40) });

  P.light('#ffe0b0', 40, 70, 0, 16, -14, 1);
  P.light('#ffe0b0', 30, 60, 20, 14, 10, 1);
  P.light('#d8fff0', 16, 30, wx + 4, 6, hz0, 1);

  // Dust motes in the light of the vault, very faint: the air here is good, but it is still air.
  const MOTES = q(160);
  const motes = softPoints(P, MOTES, { color: '#fff0d0', opacity: 0.35, fadeFrom: 30, fadeTo: 70 });
  for (let i = 0; i < MOTES; i++) {
    motes.pos.set([(r() - 0.5) * W, 2 + r() * 30, (r() - 0.5) * D], i * 3);
    motes.size[i] = 0.06 + r() * 0.08;
    motes.alpha[i] = 0.3 + r() * 0.7;
  }
  P.onUpdate((dt, t, phase, clock) => {
    for (let i = 0; i < MOTES; i++) {
      motes.pos[i * 3 + 1] += Math.sin(clock * 0.2 + i) * dt * 0.05;
      motes.pos[i * 3] += dt * 0.08;
      if (motes.pos[i * 3] > hx) motes.pos[i * 3] = -hx;
    }
    motes.commit();
  });
  cardBatch(P, [
    { x: 0, y: VAULT - 6, z: 0, w: 70, h: 30, color: '#ffe0b0', alpha: 0.05, flat: true },
    { x: 30, y: 4, z: hz + 6, w: 16, h: 10, color: '#d0a868', alpha: 0.25 },
    { x: -30, y: 4, z: hz + 6, w: 16, h: 10, color: '#d0a868', alpha: 0.25 },
    { x: 0, y: 5, z: facadeZ + 1, w: 12, h: 12, color: '#ffe0a0', alpha: 0.2 },
  ], { texture: radialTexture(P) });

  P.walk(-hx + 0.6, -hz + 6.6, hx - 1.4, hz - 2.4);
  P.walk(-6, sz - 2.6, 6, sz - 0.2);

  return P.finish({
    hemi: ['#fff0d8', '#6a6258'],
    hemiScale: 1.6,
    fog: { color: '#a09684', density: 0.0045 },
    far: 1500,
    ceilingY: 20,
    camera: { min: 1.6, max: 7, minPitch: -55, maxPitch: 80 },
    vantage: { pos: [hx - 6, 16, hz - 6], look: [-6, 3, -14] },
  });
}
