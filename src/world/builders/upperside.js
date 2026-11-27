// Owner: P5 — World: away places (optional, §7.3 #13).
// `upperside` builder: the outer skin of the Sennet dome, reached by the Overlook hatch on an Upperside
// permit. A railed crown about 150 m across on the top of a dome two kilometres wide, the skin curving away
// below the rail, and then everything from the Overlook without the glass: the dome field all the way round,
// the sky, the weather on your face (rain, snow, wind in the sock). The sim escorts you down after two hours.
import * as THREE from 'three';
import { RENDER } from '../../config.js';
import { box } from '../kit/geometry.js';
import { makePlace, shapeGeometry, instanced, softPoints, q } from './hall.js';
import { buildFarField } from './overlook.js';

const DOME_R = 2200; // the dome's sphere radius
const DOME_H = 300; // its height above the roof plating
const CROWN = 72; // the flat crown you may walk on (radius)

export function build(def, kit, rng) {
  const P = makePlace(def, 'overlook');
  P._rng = () => rng();
  const r = () => rng();

  // --- The far field, all the way round ---------------------------------------------------------------------
  const field = buildFarField(P, {
    center: [0, 0], plating: -DOME_H, R: RENDER.overlook?.curvatureRadius ?? 900000, domes: 5000, spacing: 1000,
    arc: Math.PI, skipNear: Math.sqrt(DOME_R * DOME_R - (DOME_R - DOME_H) ** 2) + 200, palatine: { azimuth: -0.32 },
  });

  // --- The dome's skin: a sphere cap with a flattened crown -------------------------------------------------
  {
    const cap = Math.acos((DOME_R - DOME_H) / DOME_R);
    const g = new THREE.SphereGeometry(DOME_R, 160, 64, 0, Math.PI * 2, 0, cap);
    const pos = g.attributes.position;
    const sag = (d) => DOME_R - Math.sqrt(Math.max(0, DOME_R * DOME_R - d * d));
    const crownSag = sag(CROWN);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.hypot(x, z);
      pos.setY(i, d < CROWN ? 0 : -(sag(d) - crownSag));
    }
    g.computeVertexNormals();
    const n = pos.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = 0.15 + Math.sin(pos.getX(i) * 0.013 + pos.getZ(i) * 0.007) * 0.015;
      colors.set([v, v * 0.99, v * 0.96], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    const material = field.farMaterial(2);
    const skin = new THREE.Mesh(P.own(g), material);
    skin.frustumCulled = false;
    P.group.add(skin);
  }

  // --- On the crown: the hatch housing, a rail, a windsock, survey marks ----------------------------------
  const steel = '#6a6e74';
  // The hatch housing: a squat drum with a door and a lamp.
  P.cyl(0, 0, 0, 3.2, 3.4, 3.0, '#9a9ea4', 20);
  P.cyl(0, 3.0, 0, 3.5, 3.5, 0.3, '#7a7e84', 20);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    P.add(box(1.3, 0.35, 0.08), { position: [Math.sin(a) * 3.38, 0.1, Math.cos(a) * 3.38], rotationY: a + Math.PI / 2, color: k % 2 ? '#d8b020' : '#1a1a1a' });
  }
  for (const a of [0.9, -0.9]) P.add(box(0.06, 2.0, 0.06), { position: [Math.sin(a) * 3.45, 0.5, Math.cos(a) * 3.45], color: '#c8a040' });
  P.box(0, 0, 3.25, 1.6, 2.3, 0.4, '#3a3c40');
  P.glow(0, 2.5, 3.4, 0.5, 0.25, 0.06, '#ffd890');
  P.sign('HATCH 4 · SENNET · KEEP CLEAR', 0, 2.75, 3.52, 0, 0.18, { bg: '#202428', ink: '#e0ecf8' });
  P.sign('TWO HOURS. YOUR ESCORT WILL CALL YOU.', 0, 1.0, 3.7, 0, 0.16, { bg: '#202428', ink: '#c8d0d8' });
  P.block(-3.6, -3.6, 3.6, 3.6);
  P.anchor('hatchDown', 0, 4.6, Math.PI, 1.8);
  P.anchor('fromHatch', 0.8, 6.2, 0, 1);

  // The rail round the crown's edge, with gaps where the safety lines clip on.
  const posts = instanced(P, shapeGeometry((add) => {
    add(box(0.1, 1.15, 0.1), { position: [0, 0, 0], color: steel });
    add(box(0.3, 0.05, 0.3), { position: [0, 0, 0], color: '#4a4e54' });
  }), 120);
  const railR = CROWN - 1.5;
  const N = 96;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    posts.push(Math.sin(a) * railR, 0, Math.cos(a) * railR, a);
  }
  posts.commit();
  for (const y of [0.55, 1.1]) {
    const ring = new THREE.Mesh(P.own(new THREE.TorusGeometry(railR, 0.035, 4, 192).rotateX(Math.PI / 2).translate(0, y, 0)), P.own(new THREE.MeshLambertMaterial({ color: y > 1 ? '#c8a040' : steel })));
    P.group.add(ring);
  }
  // Safety-line rails running out from the hatch like spokes, ending at the rail.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    P.add(box(0.12, 0.08, railR - 4), { position: [Math.sin(a) * (railR / 2 + 2), 0.02, Math.cos(a) * (railR / 2 + 2)], rotationY: a, color: '#c8a040' });
  }
  // Survey marks painted on the skin.
  // (Laid flat: the atlas mesh is turned −90° about x, so (x, y, z) here lands at (x, z, −y).)
  P.labels([
    { text: 'SENNET DOME · CROWN · DATUM 0', x: 0, y: 12, z: 0.03, ry: 0, h: 1.2 },
    { text: 'DO NOT STEP PAST THE RAIL', x: 0, y: railR - 6, z: 0.03, ry: 0, h: 0.9 },
  ], { bg: '#4a4c50', ink: '#e8d070' }).rotation.x = -Math.PI / 2;

  // A windsock mast: the sock swings with the weather.
  P.cyl(14, 0, 8, 0.08, 0.12, 7, steel, 8);
  P.block(13.7, 7.7, 14.3, 8.3);
  const sock = new THREE.Group();
  sock.position.set(14, 6.8, 8);
  const sockMesh = new THREE.Mesh(P.own(new THREE.CylinderGeometry(0.35, 0.12, 2.6, 10, 4, true).rotateZ(Math.PI / 2).translate(1.3, 0, 0)),
    P.own(new THREE.MeshLambertMaterial({ color: '#e86a30', side: THREE.DoubleSide })));
  sock.add(sockMesh);
  P.group.add(sock);
  // Beacon on the hatch housing.
  P.glow(0, 3.3, 0, 0.3, 0.3, 0.3, '#ff3020');

  // The edge: where the rail lets you look down the curve.
  P.anchor('edge', 0, -(railR - 4), Math.PI, 2.2);
  P.box(0, 0, -railR, 3, 0.05, 1.4, '#3a3c40');
  P.sign('THE CURVE OF THE DOME', 0, 1.45, -railR + 0.1, 0, 0.2, { bg: '#202428', ink: '#e0ecf8', double: true });

  // --- Weather on the skin: rain or snow driven by the wind, all round you --------------------------------
  const DROPS = q(900);
  const drops = softPoints(P, DROPS, { color: '#e8eef8', opacity: 0.8, fadeFrom: 30, fadeTo: 60 });
  const span = 90;
  for (let i = 0; i < DROPS; i++) drops.pos.set([(r() - 0.5) * span * 2, r() * 30, (r() - 0.5) * span * 2], i * 3);

  // --- Light: from the sky ----------------------------------------------------------------------------------
  const sunLight = P.light('#fff4e0', 0, 1000, 0, 400, -300, 0);
  let gust = 0;
  P.onUpdate((dt, t, phase, clock) => {
    field.update(t, dt, clock);
    const s = field.state;
    const w = field.weather;
    if (sunLight && s.sunDir) {
      sunLight.position.set(s.sunDir.x * 600, s.sunDir.y * 600, s.sunDir.z * 600);
      sunLight.color.copy(s.sunColor);
      sunLight.intensity = Math.max(0, s.sunDir.y) * 2.2;
    }
    // Wind: a steady drift with gusts; the sock follows it.
    gust = Math.sin(clock * 0.37) * 0.5 + Math.sin(clock * 1.3) * 0.25;
    const strength = 0.6 + gust * 0.4 + (w.rain || w.snow ? 0.4 : 0);
    const dir = 0.9 + Math.sin(clock * 0.05) * 0.4;
    sock.rotation.y = -dir + Math.sin(clock * 3.1) * 0.08 * strength;
    sock.rotation.z = -0.9 + strength * 0.85 + Math.sin(clock * 5) * 0.05;
    const wet = w.rain > 0 || w.snow > 0;
    drops.points.visible = wet;
    if (!wet) return;
    const fall = w.rain ? 14 : 1.4;
    const drift = (w.rain ? 5 : 3) * strength;
    const wx = Math.cos(dir) * drift;
    const wz = Math.sin(dir) * drift;
    for (let i = 0; i < DROPS; i++) {
      let x = drops.pos[i * 3] + wx * dt;
      let y = drops.pos[i * 3 + 1] - fall * dt;
      let z = drops.pos[i * 3 + 2] + wz * dt;
      if (y < -1) y += 31;
      if (x > span) x -= span * 2;
      if (x < -span) x += span * 2;
      if (z > span) z -= span * 2;
      if (z < -span) z += span * 2;
      drops.pos[i * 3] = x;
      drops.pos[i * 3 + 1] = y;
      drops.pos[i * 3 + 2] = z;
      drops.size[i] = w.rain ? 0.05 : 0.12;
      drops.alpha[i] = w.rain ? 0.5 : 0.9;
    }
    drops.commit();
  });

  // --- Walk: a disc of squares inside the rail ----------------------------------------------------------------
  const walkR = railR - 1.0;
  for (let z = -walkR; z < walkR; z += 2) {
    const outer = Math.max(Math.abs(z), Math.abs(z + 2));
    const half = Math.sqrt(Math.max(0, walkR * walkR - outer * outer));
    if (half > 1) P.walk(-half, z, half, z + 2);
  }
  P.lane({ id: 'none', kind: 'loiter', points: [[6, -20], [-10, 12]], width: 0.3, weight: 0 });

  let hemiRef = null;
  const view = P.finish({
    hemi: ['#c8d8f0', '#4a4c50'],
    hemiScale: 1.2,
    fog: { color: '#a8b8c8', density: 0.0006, phaseMix: 0 },
    background: false,
    far: RENDER.overlookFar ?? 80000,
    ceilingY: 400,
    camera: { min: 1.6, max: 9, minPitch: -80, maxPitch: 85 },
    vantage: { pos: [0, 9, 30], look: [0, -120, -2000] },
    onLight() {
      const s = field.state;
      if (!s.ambient || !hemiRef) return;
      hemiRef.color.copy(s.ambient).multiplyScalar(1.6).add(s.sunColor.clone().multiplyScalar(0.25));
      hemiRef.groundColor.copy(s.horizon).multiplyScalar(0.35);
      hemiRef.intensity = 0.6 + (s.day ?? 0) * 0.9;
      const scene = P.group.parent;
      if (scene?.fog) scene.fog.color.copy(s.horizon);
    },
  });
  hemiRef = view.lights.hemi;
  return view;
}
