// Owner: P4 — the cell builder: Cell 4417-K (1.8 × 2.4 × 2.3 m) and, with params.variant = 'lantern', the larger
// Lantern Close cell (2.4 × 3.0 m) with its own metered tap. Contract: build(def, kit, rng) → PlaceView (§11.7).
//
// Frame: floor at y = 0, the cell centred on x/z. The door is in the +z wall (it opens onto the gallery); the bunk
// runs along the −x wall; the main axis −z points at the back wall with the terminal and the vent register.
// The camera is fixed in the high back corner over the terminal, looking toward the door; Observe looks back in
// from the corner over the door.
import * as THREE from 'three';
import { CAMERA } from '../../config.js';
import { localHour, weekdayOf } from '../../sim/index.js';
import { box, plane, cylinder, MergeBuilder } from '../kit/geometry.js';
import { palette as paletteOf, panelled, vertexLambert, vertexGlow, texturedLambert, signFace } from '../kit/materials.js';
import { picture as pictureTexture, screen as screenTexture } from '../kit/textures.js';
import { InstancedBatch, StripSet } from '../kit/instancing.js';
import { shade } from '../backdrop.js';

const DEG = Math.PI / 180;
const DOOR_LIGHT = { housed: '#3aff7a', arrears: '#ffb030', notice: '#ff3a2a', lockedOut: '#ff3a2a', none: '#3a6a4a' };

export function build(def, kit, rng) {
  const p = def.params ?? {};
  const lantern = p.variant === 'lantern';
  const P = paletteOf(p.palette ?? (lantern ? 'lantern' : 'ostrevane'));
  const W = p.width ?? (lantern ? 2.4 : 1.8);
  const D = p.depth ?? (lantern ? 3.0 : 2.4);
  const H = p.height ?? (lantern ? 2.4 : 2.3);
  const hx = W / 2;
  const hz = D / 2;
  const cellNo = lantern ? '−53 · 0212-C' : p.cellNumber ?? '4417-K';

  const group = new THREE.Group();
  group.name = `place:${def.id}`;
  const owned = [];
  const anchors = {};
  const blocks = [];
  const updaters = [];
  const lit = panelled({ seam: 0.6, grime: lantern ? 0.18 : 0.75 });
  const flat = vertexLambert();
  const glow = vertexGlow();
  const merge = new MergeBuilder();

  // --- Shell: floor, ceiling, four walls (the +z wall has the door) -------------------------------------
  const wallC = P.wall;
  merge.add(box(W + 0.4, 0.2, D + 0.4), { position: [0, -0.2, 0], color: shade(P.floor, 0.9) }, lit);
  merge.add(box(W + 0.4, 0.2, D + 0.4), { position: [0, H, 0], color: shade(wallC, 0.8) }, lit);
  merge.add(box(0.2, H, D + 0.4), { position: [-hx - 0.1, 0, 0], color: wallC }, lit);
  merge.add(box(0.2, H, D + 0.4), { position: [hx + 0.1, 0, 0], color: shade(wallC, 1.04) }, lit);
  merge.add(box(W + 0.4, H, 0.2), { position: [0, 0, -hz - 0.1], color: shade(wallC, 0.96) }, lit);
  // Door wall: solid left of the door, the door leaf on the right.
  const doorW = 0.8;
  const doorX = hx - 0.1 - doorW / 2;
  merge.add(box(W - doorW - 0.1, H, 0.2), { position: [-hx + (W - doorW - 0.1) / 2, 0, hz + 0.1], color: shade(wallC, 0.98) }, lit);
  merge.add(box(doorW + 0.2, H - 2.0, 0.2), { position: [doorX, 2.0, hz + 0.1], color: shade(wallC, 0.98) }, lit);
  merge.add(box(doorW, 2.0, 0.06), { position: [doorX, 0, hz + 0.05], color: lantern ? '#6a5a44' : '#3a3c3a' }, flat);
  merge.add(box(doorW + 0.1, 0.06, 0.08), { position: [doorX, 2.0, hz], color: P.metal }, flat);
  merge.add(box(0.06, 2.0, 0.08), { position: [doorX - doorW / 2 - 0.03, 0, hz], color: P.metal }, flat);
  merge.add(box(0.08, 0.16, 0.06), { position: [doorX - doorW / 2 + 0.1, 0.98, hz - 0.03], color: '#9a9a90' }, flat); // handle
  // The little door window (and its blackout shade, when owned).
  merge.add(box(0.3, 0.18, 0.02), { position: [doorX + 0.05, 1.55, hz + 0.02], color: shade(P.glow, 0.35) }, glow);
  const shadeMesh = new THREE.Mesh(box(0.34, 0.22, 0.02), new THREE.MeshLambertMaterial({ color: '#141414' }));
  shadeMesh.position.set(doorX + 0.05, 1.53, hz - 0.005);
  shadeMesh.visible = false;
  owned.push(shadeMesh.material);
  group.add(shadeMesh);
  // Skirting and a worn line on the floor where feet go.
  for (const [x, z, w, d] of [[-hx + 0.02, 0, 0.04, D], [hx - 0.02, 0, 0.04, D], [0, -hz + 0.02, W, 0.04]]) merge.add(box(w, 0.12, d), { position: [x, 0, z], color: shade(P.trim, 0.7) }, flat);
  merge.add(box(0.5, 0.005, D - 0.5), { position: [0.25, 0, 0.05], color: shade(P.floor, 0.78) }, flat);
  merge.add(box(0.55, 0.012, 0.8), { position: [0.25, 0, 0.6], color: lantern ? '#6a4a3a' : '#4a3a30' }, flat); // a mat

  // --- Bunk along the −x wall ------------------------------------------------------------------------
  const bunkW = lantern ? 0.9 : 0.78;
  const bunkL = Math.min(2.0, D - 0.1);
  const bx = -hx + bunkW / 2;
  const bz = -hz + bunkL / 2;
  merge.add(box(bunkW, 0.38, bunkL), { position: [bx, 0, bz], color: shade(P.metal, 0.8) }, flat);
  merge.add(box(bunkW - 0.04, 0.12, bunkL - 0.04), { position: [bx, 0.38, bz], color: lantern ? '#b8ae98' : '#8a8270' }, flat); // mattress
  merge.add(box(bunkW - 0.02, 0.06, bunkL * 0.6), { position: [bx + 0.01, 0.48, bz + bunkL * 0.18], color: lantern ? '#6a5a8a' : '#5a4a3a' }, flat); // blanket
  merge.add(box(0.12, 0.08, bunkL * 0.6), { position: [bx + bunkW / 2 - 0.05, 0.38, bz + bunkL * 0.18], rotation: [0, 0, -0.5], color: lantern ? '#5a4a7a' : '#4a3c30' }, flat); // its fold
  merge.add(box(bunkW * 0.7, 0.1, 0.34), { position: [bx, 0.5, -hz + 0.25], color: '#cfc8b4' }, flat); // pillow
  blocks.push([-hx, -hz, -hx + bunkW - 0.2, -hz + bunkL]); // the body may lean over the mattress edge
  // Tally marks scratched on the wall over the bunk (somebody counted something).
  for (let k = 0; k < 13; k++) {
    const g = Math.floor(k / 5);
    const x = k % 5 === 4 ? null : k;
    if (x === null) merge.add(box(0.005, 0.012, 0.15), { position: [-hx + 0.003, 0.92, -0.42 + g * 0.2 + 0.07], rotation: [0.9, 0, 0], color: '#2a2824' }, flat);
    else merge.add(box(0.005, 0.12, 0.008), { position: [-hx + 0.003, 0.86, -0.42 + g * 0.2 + (k % 5) * 0.035], color: '#2a2824' }, flat);
  }

  // --- The picture card over the bunk ------------------------------------------------------------------
  const pic = pictureTexture(lantern ? 9 : 4);
  owned.push(pic);
  const picMat = texturedLambert(pic);
  owned.push(picMat);
  const picMesh = new THREE.Mesh(plane(0.3, 0.21), picMat);
  picMesh.position.set(-hx + 0.012, 1.42, bz + 0.15);
  picMesh.rotation.y = Math.PI / 2;
  picMesh.rotation.z = 0.04;
  owned.push(picMesh.geometry);
  group.add(picMesh);

  // --- Shelf on the +x wall ------------------------------------------------------------------------------
  const shelfZ = lantern ? -0.4 : -0.25;
  const shelfL = 0.7;
  for (const y of [1.15, 1.55]) {
    merge.add(box(0.26, 0.03, shelfL), { position: [hx - 0.13, y, shelfZ], color: lantern ? '#8a6a48' : '#6a5a44' }, flat);
    for (const dz of [-shelfL / 2 + 0.04, shelfL / 2 - 0.04]) merge.add(box(0.2, 0.03, 0.03), { position: [hx - 0.1, y - 0.06, shelfZ + dz], rotation: [0, 0, 0.6], color: P.metal }, flat);
  }
  // The shelf's contents follow state.shelf (up to 6 things), when the stage can see it.
  const wares = new InstancedBatch(box(0.09, 0.14, 0.09), new THREE.MeshLambertMaterial({ color: '#ffffff' }), 6);
  owned.push(wares, wares.mesh.material);
  const wareColours = ['#b89a5a', '#6a8a5a', '#a85a3a', '#5a7a9a', '#c8b88a', '#7a5a4a'];
  for (let k = 0; k < 6; k++) {
    const y = k < 3 ? 1.165 : 1.565;
    wares.set(k, hx - 0.14, y, shelfZ - shelfL / 2 + 0.14 + (k % 3) * 0.21, (k * 0.7) % 1, [1, 0.8 + (k % 2) * 0.4, 1], wareColours[k]);
  }
  wares.count = 3;
  wares.commit();
  group.add(wares.mesh);
  // A flask and a cup that are always there.
  merge.add(cylinder(0.05, 0.05, 0.22, 8), { position: [hx - 0.12, 1.565, shelfZ + shelfL / 2 - 0.1], color: '#7a8a8a' }, flat);
  merge.add(cylinder(0.04, 0.035, 0.08, 8), { position: [hx - 0.14, 0, 0.95 * hz - 0.4], color: '#8a8070' }, flat);

  // --- Hook by the door, with a hanging garment ------------------------------------------------------------
  const hookZ = hz - 0.55;
  merge.add(box(0.06, 0.03, 0.03), { position: [hx - 0.03, 1.72, hookZ], color: P.metal }, flat);
  merge.add(box(0.06, 0.55, 0.34), { position: [hx - 0.05, 1.18, hookZ], rotation: [0, 0, 0.04], color: lantern ? '#4a5a6a' : '#5a5448' }, flat);
  merge.add(box(0.05, 0.12, 0.42), { position: [hx - 0.05, 1.62, hookZ], color: lantern ? '#4a5a6a' : '#5a5448' }, flat);

  // --- Terminal in the back wall, and the vent register over the bunk -------------------------------------
  const termX = lantern ? 0.55 : 0.42;
  const termCanvas = document.createElement('canvas');
  termCanvas.width = 256;
  termCanvas.height = 160;
  const termTex = new THREE.CanvasTexture(termCanvas);
  termTex.colorSpace = THREE.SRGBColorSpace;
  owned.push(termTex);
  const termMat = signFace(termTex, { fog: false });
  owned.push(termMat);
  const term = new THREE.Mesh(plane(0.42, 0.26), termMat);
  term.position.set(termX, 1.28, -hz + 0.032);
  owned.push(term.geometry);
  group.add(term);
  merge.add(box(0.5, 0.34, 0.03), { position: [termX, 1.11, -hz + 0.005], color: '#2a2c2a' }, flat);
  merge.add(box(0.3, 0.03, 0.12), { position: [termX, 1.0, -hz + 0.06], color: '#3a3c3a' }, flat); // keyboard ledge
  const termState = { rent: null, status: 'housed', hourMinute: -1 };
  const drawTerminal = (t) => {
    const hour = localHour(t, 'ostrevane');
    const hh = Math.floor(hour);
    const mm = Math.floor((hour - hh) * 60);
    const stamp = hh * 60 + mm;
    if (stamp === termState.hourMinute && !termState.dirty) return;
    termState.hourMinute = stamp;
    termState.dirty = false;
    const g = termCanvas.getContext('2d');
    const temp = screenTexture(
      [
        `${weekdayOf(t)} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        termState.rent ?? 'Rent due Restday 12:00',
        termState.status === 'housed' ? 'Tenancy: in good standing' : `Tenancy: ${termState.status.toUpperCase()}`,
        '1 Bills  2 Rent  3 News  4 Study',
      ],
      { title: `CELL ${cellNo}`, ink: termState.status === 'housed' ? '#8fe0b0' : '#ffc070' },
    );
    g.drawImage(temp.image, 0, 0);
    temp.dispose();
    termTex.needsUpdate = true;
  };

  const ventX = lantern ? -0.5 : -0.42;
  const ventY = H - 0.42;
  merge.add(box(0.5, 0.3, 0.04), { position: [ventX, ventY - 0.15, -hz + 0.02], color: shade(P.metal, 0.7) }, flat);
  merge.add(box(0.44, 0.24, 0.02), { position: [ventX, ventY - 0.12, -hz + 0.03], color: '#121212' }, flat);
  const slatGeom = box(0.42, 0.02, 0.03);
  const slats = new InstancedBatch(slatGeom, new THREE.MeshLambertMaterial({ color: shade(P.metal, 1.1) }), 5);
  owned.push(slats, slats.mesh.material);
  for (let k = 0; k < 5; k++) slats.set(k, ventX, ventY - 0.1 + k * 0.045 - 0.04, -hz + 0.05, 0, 1);
  slats.count = 5;
  slats.commit();
  group.add(slats.mesh);
  // The register dial beside it.
  merge.add(cylinder(0.05, 0.05, 0.02, 10), { position: [ventX + 0.33, ventY - 0.08, -hz + 0.02], rotation: [Math.PI / 2, 0, 0], color: '#b8a070' }, flat);
  // Pipes across the ceiling (somebody else's water, somebody else's air).
  for (const [x, r] of [[-hx + 0.3, 0.05], [-0.05, 0.035]]) merge.add(cylinder(r, r, D + 0.3, 8), { position: [x, H - 0.12, 0], rotation: [Math.PI / 2, 0, 0], color: shade(P.metal, 0.75) }, flat);
  merge.add(box(0.05, 0.05, D), { position: [hx - 0.03, 0.4, 0], color: shade(P.trim, 0.6) }, flat); // conduit

  // --- Lantern Close: the metered tap, a stool, a real lamp ----------------------------------------
  if (lantern) {
    const tapZ = 0.45;
    merge.add(box(0.36, 0.12, 0.42), { position: [hx - 0.18, 0.78, tapZ], color: '#9aa0a0' }, flat);
    merge.add(box(0.3, 0.02, 0.36), { position: [hx - 0.18, 0.9, tapZ], color: '#5a6a70' }, flat);
    merge.add(cylinder(0.025, 0.025, 0.3, 6), { position: [hx - 0.05, 0.9, tapZ], color: '#b08a40' }, flat);
    merge.add(box(0.18, 0.03, 0.03), { position: [hx - 0.12, 1.2, tapZ], color: '#b08a40' }, flat);
    merge.add(box(0.03, 0.16, 0.12), { position: [hx - 0.015, 1.35, tapZ + 0.15], color: '#2a2c2a' }, flat);
    merge.add(box(0.01, 0.08, 0.09), { position: [hx - 0.035, 1.39, tapZ + 0.15], color: '#ffb060' }, glow); // the meter's count
    merge.add(cylinder(0.18, 0.16, 0.45, 10), { position: [-0.05, 0, hz - 0.3], color: '#6a5038' }, flat); // stool
    blocks.push([-0.2, hz - 0.45, 0.1, hz - 0.15]);
  }

  // --- The ceiling panel: the sector's strip, here one small one ----------------------------------------
  const strip = new StripSet(box(0.5, 0.03, 0.9), P.light, 1, { intensity: 1.0, fogResist: 1, nightColor: P.night });
  strip.set(0, 0.2, H - 0.05, -0.1, 0, 1);
  strip.setIndex(0, 0); // the cell's panel stays on as a night strip (blue) through the dim hours
  strip.count = 1;
  strip.commit();
  owned.push(strip);
  group.add(strip.mesh);
  merge.add(box(0.6, 0.04, 1.0), { position: [0.2, H - 0.06, -0.1], color: shade(P.metal, 0.6) }, flat);

  // The door's status light (green when housed, amber in arrears, red under notice), repeated by the terminal
  // so the fixed camera, which looks away from the door, still sees it.
  const ledMat = new THREE.MeshBasicMaterial({ color: DOOR_LIGHT.housed });
  owned.push(ledMat);
  const led = new THREE.Mesh(box(0.05, 0.05, 0.02), ledMat);
  led.position.set(doorX - doorW / 2 + 0.12, 1.25, hz - 0.01);
  group.add(led);
  const led2 = new THREE.Mesh(box(0.035, 0.035, 0.02), ledMat);
  led2.position.set(termX + 0.21, 1.42, -hz + 0.02);
  group.add(led2);

  group.add(...merge.build().children.map((m) => {
    owned.push(m.geometry);
    return m;
  }));

  // --- Light: the hemisphere, plus one warm point (the panel) driven by onLight ----------------------------
  const hemi = new THREE.HemisphereLight('#e8f0ff', shade(P.floor, 1.2), 1.0);
  group.add(hemi);
  const lamp = new THREE.PointLight(lantern ? '#ffe8c8' : '#ffe2b0', 1.2, 5, 1.5);
  lamp.position.set(0.2, H - 0.25, -0.1);
  group.add(lamp);
  const glowLight = new THREE.PointLight('#7ad0a0', 0.5, 2.4, 2);
  glowLight.position.set(termX, 1.3, -hz + 0.3);
  group.add(glowLight);

  // --- Anchors -----------------------------------------------------------------------------------------
  const free0 = -hx + bunkW + 0.12; // walkable x from here…
  const free1 = hx - 0.3; // …to here
  const mid = (free0 + free1) / 2;
  const back = -hz + 0.42;
  anchors.bunk = { x: free0 + 0.05, y: 0, z: bz + 0.25, heading: -Math.PI / 2, radius: 0.75 };
  anchors.shelf = { x: free1 - 0.05, y: 0, z: shelfZ, heading: Math.PI / 2, radius: 0.7 };
  anchors.hook = { x: free1 - 0.05, y: 0, z: Math.min(hookZ, hz - 0.45), heading: Math.PI / 2, radius: 0.6 };
  anchors.terminal = { x: Math.min(termX, free1), y: 0, z: back, heading: Math.PI, radius: 0.7 };
  anchors.vent = { x: free0, y: 0, z: back + 0.05, heading: Math.atan2(ventX - free0, -hz - back), radius: 0.65 };
  anchors.door = { x: doorX, y: 0, z: hz - 0.38, heading: 0, radius: 0.7 };
  if (lantern) anchors.meterTap = { x: free1 - 0.05, y: 0, z: 0.45, heading: Math.PI / 2, radius: 0.6 };
  for (const entryId of def.entries ?? []) {
    if (anchors[entryId]) continue;
    anchors[entryId] = entryId === 'start'
      ? { x: free0 + 0.05, y: 0, z: bz + 0.3, heading: -Math.PI / 2, radius: 0.5 }
      : { x: doorX, y: 0, z: hz - 0.55, heading: Math.PI, radius: 0.5 };
  }
  // Any hotspot the def grows later still gets a spot.
  for (const h of def.hotspots ?? []) if (!anchors[h.id]) anchors[h.id] = { x: mid, y: 0, z: 0, heading: Math.PI, radius: 0.6 };
  for (const e of def.exits ?? []) if (!anchors[e.id]) anchors[e.id] = { ...anchors.door };

  // --- Camera: fixed in the high back corner over the terminal, looking toward the door ---------------------
  // The door (the only way out) and its status light, the shelf, the hook and the bunk are all in frame from here;
  // the over-the-door corner is kept for Observe (Q), which looks back in at the terminal, the vent and the bunk.
  // A wide lens: at the default 62° Teo, a metre from the eye, fills the frame and hides the room.
  const fixedCam = { pos: [hx - 0.1, H - 0.1, -hz + 0.1], look: [-hx * 0.3, 0.35, hz], fov: 92 };
  const vantage = { pos: [hx - 0.12, H - 0.16, hz - 0.1], look: [-hx * 0.35, 0.55, -hz + 0.2] };
  anchors.vantage = { x: vantage.pos[0], y: vantage.pos[1], z: vantage.pos[2], heading: Math.PI, radius: 0 };

  // --- The stage's view of the tenancy (door light, shade, shelf): see sync() ----------------------------
  const sync = (state) => {
    if (!state) return;
    const status = state.housing?.status ?? 'housed';
    const key = status === 'housed' || status === 'paid' ? 'housed' : status === 'arrears' || status === 'late' ? 'arrears' : status === 'none' ? 'none' : 'notice';
    ledMat.color.set(DOOR_LIGHT[key] ?? DOOR_LIGHT.housed);
    shadeMesh.visible = Boolean(state.inventory?.shade);
    const n = Math.max(0, Math.min(6, state.shelf?.length ?? 0));
    if (wares.count !== n) {
      wares.count = n;
      wares.commit();
    }
    if (termState.status !== key) {
      termState.status = key;
      termState.dirty = true;
    }
  };

  let clock = 0;
  return {
    group,
    anchors,
    walk: { rects: [[free0 - 0.05, -hz + 0.3, free1, hz - 0.3]], blocks, floorY: 0, ceilingY: H - 0.05 },
    lanes: [],
    farLanes: [],
    lights: { hemi, points: [lamp, glowLight], stripMaterials: [strip.material], hemiScale: lantern ? 2.4 : 2.1, minIntensity: 0.85 },
    fog: { color: P.haze, density: 0.004, phaseMix: 0.2 },
    far: 60,
    camera: { min: 0.5, max: 1.2, minPitch: CAMERA.pitchDeg[0] * DEG, maxPitch: CAMERA.pitchDeg[1] * DEG, fixed: fixedCam },
    vantage,
    sync,
    update(dt, t) {
      clock += dt;
      // The vent grille rattles in bursts.
      const burst = Math.max(0, Math.sin(clock * 0.7) * Math.sin(clock * 0.23));
      for (let k = 0; k < 5; k++) {
        const jitter = burst > 0.3 ? Math.sin(clock * 60 + k * 1.7) * 0.004 * burst : 0;
        slats.set(k, ventX + jitter, ventY - 0.14 + k * 0.045, -hz + 0.05, jitter * 4, 1);
      }
      slats.commit();
      // DESIGN: builders never read the sim; main.js calls view.sync(state) on arrival and once a second.
      drawTerminal(t ?? 0);
      updaters.forEach((fn) => fn(dt, t, clock));
    },
    onLight(light) {
      lamp.intensity = 0.6 + 1.2 * light.panels * (1 - light.night * 0.6);
      lamp.color.set(light.night > 0.5 ? '#8aa0e0' : lantern ? '#ffe8c8' : '#ffe2b0');
    },
    dispose() {
      for (const thing of owned) thing.dispose?.();
    },
  };
}
