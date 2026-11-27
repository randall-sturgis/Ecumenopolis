// Owner: P5 — World: away places.
// `sump` builder (§7.2 #9): Sump Deck −104. A landing at the freight lift, then a 150 m catwalk along a
// heat-sink duct trench: ducts eight metres across, red work lights, heat shimmer, and the trench dropping
// out of sight into an orange glow. AQ 28, heat 1.8. The duct crew's place of work.
import * as THREE from 'three';
import { box, cylinder } from '../kit/geometry.js';
import { makePlace, shapeGeometry, instanced, cardBatch, radialTexture, softPoints, bench, q, headingTo } from './hall.js';

const ROOF = 18; // over the landing and the catwalk
const TRENCH_DEPTH = 360;

export function build(def, kit, rng) {
  const P = makePlace(def, 'sump');
  const params = def.params ?? {};
  const catLen = params.catwalkLength ?? 150;
  const ductD = params.ductDiameter ?? 8;
  const ductR = ductD / 2;
  const r = () => rng();

  const iron = '#3a3330';
  const rustRed = '#6a3424';
  const grate = '#4a403a';
  const red = '#ff3a1a';
  const north = 1 - catLen; // the walkable catwalk's far end
  const far = north - 260; // where the catwalk is still visible, unlit

  // =================================================================================================
  // The landing at the freight lift (z 1..14) and the catwalk (x ±1.4) running north along the trench
  // =================================================================================================
  // Landing deck.
  P.box(-1.5, -0.3, 7.5, 12, 0.3, 13, grate);
  for (let x = -7; x <= 4; x += 0.5) P.box(x, 0, 7.5, 0.04, 0.005, 13, '#2e2824');
  // The catwalk: grated deck, kick plates, rails, posts every 3 m (with the red lamps every 6 m).
  P.box(0, -0.2, (1 + far) / 2, 2.8, 0.2, 1 - far, grate);
  for (const sx of [-1, 1]) {
    P.box(sx * 1.4, 0, (1 + far) / 2, 0.06, 0.15, 1 - far, iron);
    P.box(sx * 1.4, 1.05, (1 + far) / 2, 0.07, 0.07, 1 - far, '#7a3a28');
    P.box(sx * 1.4, 0.55, (1 + far) / 2, 0.04, 0.04, 1 - far, iron);
  }
  const post = instanced(P, shapeGeometry((add) => {
    add(box(0.08, 1.1, 0.08), { position: [-1.4, 0, 0], color: iron });
    add(box(0.08, 1.1, 0.08), { position: [1.4, 0, 0], color: iron });
    add(box(2.9, 0.18, 0.12), { position: [0, -0.9, 0], color: iron }); // cross-beam under the deck
    add(box(0.12, 2.2, 0.12), { position: [-1.3, -3, 0], rotation: [0, 0, -0.5], color: iron }); // bracket to the wall
  }), Math.ceil((1 - far) / 3) + 2);
  for (let z = 0; z > far; z -= 3) post.push(0, 0, z);
  post.commit();
  // Red work lamps: caged, on every other post, both sides; lit near, dark past the crew's section.
  const lampGeo = shapeGeometry((add) => add(box(0.22, 0.26, 0.22), { position: [0, 0, 0], color: '#ffffff' }));
  const lampMat = P.own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }));
  const lamps = instanced(P, lampGeo, Math.ceil((1 - far) / 6) * 2 + 4, { material: lampMat });
  for (let z = -1; z > far; z -= 6) {
    const lit = z > north - 20 || r() < 0.25;
    lamps.push(1.42, 1.15, z, 0, 1, lit ? '#ff4020' : '#3a1810');
    lamps.push(-1.42, 1.15, z - 3, 0, 1, lit ? '#ff4020' : '#3a1810');
  }
  lamps.commit();
  // The east wall the catwalk hangs from: riveted plates, with the great ducts in front of and above it.
  const wallX = 3.2;
  P.span(wallX, 14, wallX + 0.5, far, -TRENCH_DEPTH, ROOF + TRENCH_DEPTH, '#2e2826');
  for (let z = 10; z > far; z -= 4) P.box(wallX - 0.05, -40, z, 0.1, ROOF + 40, 0.15, '#3a302c');
  // Under the landing: its deck has a skirt down to the trench wall.
  P.span(-8, 1.2, wallX, 1.4, -3, 2.7, '#2a2220');
  // The roof over everything, low and dark, with a pipe rack under it.
  P.box(-20, ROOF, (14 + far) / 2, 50, 0.6, 14 - far, '#1e1a18');
  for (const x of [-4, -2.6, 1.6, 2.4]) P.add(cylinder(0.25, 0.25, 14 - far, 6), { position: [x, ROOF - 0.8 - Math.abs(x) * 0.2, 14], rotation: [-Math.PI / 2, 0, 0], color: x < 0 ? '#5a4a40' : rustRed });

  // =================================================================================================
  // The ducts: 8 m across, running the length of the trench; cross ducts diving into it
  // =================================================================================================
  const ductRun = (x, y, color) => P.add(cylinder(ductR, ductR, 14 - far + 40, 16), { position: [x, y, 14 + 20], rotation: [-Math.PI / 2, 0, 0], color });
  ductRun(-22, -26, '#4a3a30'); // a long duct down in the trench
  ductRun(-30, 8, '#3e3230'); // across the trench, high
  ductRun(-30, -4, '#3a2e2a');
  ductRun(wallX + ductR + 0.8, ROOF + 2, '#3a302a'); // above the wall
  // Bands and flanges on the ducts every 12 m (instanced rings).
  const ring = instanced(P, shapeGeometry((add) => add(cylinder(ductR + 0.25, ductR + 0.25, 0.5, 16), { position: [0, -0.25, 0], color: '#5a4436' })), 4 * Math.ceil((14 - far) / 12) + 8);
  for (let z = 10; z > far; z -= 12) {
    for (const [x, y] of [[-22, -26], [-30, 8], [-30, -4], [wallX + ductR + 0.8, ROOF + 2]]) ring.push(x, y, z, [Math.PI / 2, 0, 0], 1);
  }
  ring.commit();
  // Cross ducts: dropping from the roof, bending, and diving into the trench.
  const diver = shapeGeometry((add) => {
    add(cylinder(ductR * 0.6, ductR * 0.6, ROOF + 60, 12), { position: [0, -60, 0], color: '#40322c' });
    add(cylinder(ductR * 0.6 + 0.2, ductR * 0.6 + 0.2, 0.4, 12), { position: [0, ROOF - 6, 0], color: '#5a4436' });
    add(cylinder(ductR * 0.6 + 0.2, ductR * 0.6 + 0.2, 0.4, 12), { position: [0, -10, 0], color: '#5a4436' });
  });
  const divers = instanced(P, diver, 40);
  for (let z = -16; z > far; z -= 28 + r() * 14) divers.push(-16 - r() * 18, 0, z, 0, [1, 1 + r() * 0.2, 1]);
  divers.commit();

  // =================================================================================================
  // The trench: west of the catwalk, down into the glow
  // =================================================================================================
  // The near lip under the catwalk and the far wall of the trench, both going down out of sight.
  P.span(-46, 14, -45, far, -TRENCH_DEPTH, TRENCH_DEPTH + ROOF, '#2a2220');
  // Ledges and gantries down the far wall, so depth has steps you can count.
  const ledge = instanced(P, shapeGeometry((add) => {
    add(box(4, 0.4, 40), { position: [0, 0, 0], color: '#3a2e2a' });
    add(box(0.08, 1, 40), { position: [-2, 0.4, 0], color: '#5a3a2a' });
  }), 160);
  for (let level = 0; level < 12; level++) {
    const y = -18 - level * 22;
    for (let z = 10 - (level % 2) * 20; z > far; z -= 44) ledge.push(-43, y, z - 20, 0, 1, level < 3 ? null : '#7a6a60');
  }
  ledge.commit();
  // The glow from below: layered cards, hotter the deeper, and a hot floor far down.
  const glows = [];
  for (let i = 0; i < 8; i++) {
    const y = -30 - i * 40;
    glows.push({ x: -24, y, z: (14 + far) / 2, w: 44, h: 14 - far, color: i < 3 ? '#ff5a20' : '#ff8030', alpha: 0.05 + i * 0.03, flat: true });
  }
  glows.push({ x: -24, y: -TRENCH_DEPTH + 10, z: (14 + far) / 2, w: 50, h: 14 - far, color: '#ffa040', alpha: 0.9, flat: true });
  for (let z = 0; z > far; z -= 40) glows.push({ x: -24, y: -70, z, w: 40, h: 120, color: '#c84a18', alpha: 0.05, ry: Math.PI / 2 });
  cardBatch(P, glows, { texture: radialTexture(P, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)') });
  // Far end of the catwalk: it does not end, it just stops being lit.
  cardBatch(P, [{ x: -4, y: 2, z: far + 10, w: 40, h: 24, color: '#7a2410', alpha: 0.5 }], { texture: radialTexture(P) });

  // Heat shimmer: tall additive sheets over the trench, rippling upward.
  const shimmerUniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ff7a30') } };
  const sheets = [];
  for (const x of [-3.6, -9, -16, -26]) {
    const g = new THREE.PlaneGeometry(14 - far, 30, 1, 1);
    g.rotateY(Math.PI / 2);
    g.translate(x, 2, (14 + far) / 2);
    sheets.push(g);
  }
  const shimmer = new THREE.Group();
  const shimmerMat = P.own(new THREE.ShaderMaterial({
    uniforms: shimmerUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv; varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor;
      varying vec2 vUv; varying float vDepth;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vec2(vUv.x * 60.0, vUv.y * 3.0 - uTime * 0.35);
        float w = n(p + vec2(0.0, n(p * 0.5 + uTime * 0.1) * 2.0));
        float band = smoothstep(0.55, 0.9, w) * (1.0 - vUv.y) * smoothstep(0.0, 0.25, vUv.y);
        float near = smoothstep(2.0, 6.0, vDepth) * (1.0 - smoothstep(60.0, 140.0, vDepth));
        gl_FragColor = vec4(uColor * band * near * 0.22, 1.0);
      }`,
  }));
  for (const g of sheets) {
    P.own(g);
    shimmer.add(new THREE.Mesh(g, shimmerMat));
  }
  P.group.add(shimmer);

  // Embers and grit rising out of the trench.
  const EMBERS = q(220);
  const embers = softPoints(P, EMBERS, { color: '#ff9a50', opacity: 0.9, additive: true, fadeFrom: 40, fadeTo: 110 });
  const ev = new Float32Array(EMBERS);
  const spawnEmber = (i, y) => {
    embers.pos[i * 3] = -4 - r() * 36;
    embers.pos[i * 3 + 1] = y;
    embers.pos[i * 3 + 2] = 8 - r() * 160;
    embers.size[i] = 0.05 + r() * 0.12;
    ev[i] = 1.5 + r() * 3;
  };
  for (let i = 0; i < EMBERS; i++) spawnEmber(i, -40 + r() * 60);
  P.onUpdate((dt, t, phase, clock) => {
    shimmerUniforms.uTime.value = clock;
    for (let i = 0; i < EMBERS; i++) {
      embers.pos[i * 3 + 1] += ev[i] * dt;
      embers.pos[i * 3] += Math.sin(clock * 2 + i) * dt * 0.4;
      if (embers.pos[i * 3 + 1] > ROOF) spawnEmber(i, -40);
      const y = embers.pos[i * 3 + 1];
      embers.alpha[i] = (0.4 + 0.6 * Math.abs(Math.sin(clock * 3 + i * 1.7))) * Math.min(1, (ROOF - y) / 8);
    }
    embers.commit();
  });

  // =================================================================================================
  // The landing: freight lift, crew clock, cool tap, the crew chief's post
  // =================================================================================================
  // South wall with the freight lift cage.
  P.span(-8, 14, 4, 14.4, 0, ROOF, '#2e2826');
  P.span(-8.4, 1, -8, 14.4, 0, ROOF, '#2e2826');
  P.box(-1.5, 0, 13.9, 5.4, 4.6, 0.3, '#1a1614');
  for (let x = -4; x <= 1; x += 0.35) P.box(x, 0, 13.7, 0.05, 4.4, 0.05, '#5a4a3a'); // the cage gate
  P.box(-1.5, 2.2, 13.7, 5, 0.08, 0.06, '#5a4a3a');
  P.glow(-1.5, 4.8, 13.65, 1.2, 0.3, 0.05, '#ffb040');
  P.sign('FREIGHT · CANTLE JUNCTION · 8 MIN', -1.5, 5.6, 13.6, Math.PI, 0.4, { bg: '#140f0e', ink: '#ff9a70' });
  P.sign('SUMP DECK −104 · HEAT-SINK WORKS', -1.5, 8.4, 13.6, Math.PI, 0.9, { bg: '#140f0e', ink: '#ff9a70' });
  P.anchor('freightUp', -1.5, 12.4, 0, 1.9);
  P.anchor('fromJunction', -1.0, 10.6, Math.PI, 1);

  // Crew clock on the east wall.
  const ccx = wallX - 0.05;
  const ccz = 8.2;
  P.box(ccx - 0.3, 1.0, ccz, 0.5, 1.0, 0.8, '#4a3a30');
  P.glow(ccx - 0.56, 1.6, ccz, 0.02, 0.22, 0.4, '#ff7a40');
  for (let k = 0; k < 5; k++) P.box(ccx - 0.1, 0.6 + k * 0.3, ccz + 0.8, 0.06, 0.2, 0.4, k % 2 ? '#c8b8a0' : '#b8a890');
  P.sign('CREW CLOCK · SWING 14:30', ccx - 0.1, 2.4, ccz, -Math.PI / 2, 0.24, { bg: '#140f0e', ink: '#ff9a70' });
  P.block(ccx - 0.6, ccz - 0.5, wallX, ccz + 1.1);
  P.anchor('crewClock', ccx - 1.4, ccz, Math.PI / 2, 1.6);
  P.lane({ id: 'crewClock', kind: 'queue', points: [[ccx - 1.4, ccz], [ccx - 1.4, ccz - 1.5], [ccx - 2.6, ccz - 3]], width: 0.4, slots: 6 });

  // The cool tap: a fat chilled pipe with a spigot and a tin cup on a chain.
  const ctz = 3.6;
  P.cyl(wallX - 0.5, 0, ctz, 0.3, 0.3, ROOF, '#4a6a7a', 10);
  P.box(wallX - 0.85, 1.2, ctz, 0.4, 0.08, 0.08, '#8a8a80');
  P.box(wallX - 0.7, 0.4, ctz, 0.5, 0.05, 0.6, '#2e3234');
  P.cyl(wallX - 0.75, 0.95, ctz + 0.3, 0.05, 0.05, 0.1, '#9a9a90', 6);
  P.sign('COOL TAP · DRINK EVERY HOUR', wallX - 0.85, 2.5, ctz, -Math.PI / 2, 0.24, { bg: '#140f0e', ink: '#a0d0e0' });
  P.block(wallX - 1.0, ctz - 0.4, wallX, ctz + 0.4);
  P.anchor('coolTap', wallX - 1.8, ctz, Math.PI / 2, 1.6);
  P.lane({ id: 'coolTap', kind: 'queue', points: [[wallX - 1.8, ctz], [wallX - 1.8, ctz + 1.5], [wallX - 3, ctz + 2.8]], width: 0.4, slots: 5 });
  // Frost on the pipe: the only cold thing down here.
  P.cyl(wallX - 0.5, 1.0, ctz, 0.33, 0.33, 0.4, '#8ab0c0', 10);

  // The crew chief's post: a stand-up desk, a lamp, the crew board.
  const dx = -5.4;
  const dz = 6.4;
  P.solid(dx, 0, dz, 1.2, 1.15, 0.7, '#4a3a30');
  P.box(dx, 1.15, dz, 1.3, 0.05, 0.8, '#6a4a38');
  P.glow(dx + 0.4, 1.2, dz - 0.2, 0.2, 0.25, 0.2, '#ffb060');
  P.board(['DUCT CREW · SUMP −104', 'Swing 14:30–22:30', 'Heat index 1.8 · drink every hour', 'Coverall or you go back up', 'Crew on deck: 12 · Hurt this sixday: 1'], -7.9, 2.2, dz, Math.PI / 2, 2.4,
    { bg: '#140f0e', ink: '#ff9a70', lineHeight: 28 });
  P.anchor('npc:dask', dx - 0.6, dz - 0.9, Math.PI * 0.75, 1);
  P.anchor('dask', dx + 1.4, dz - 0.4, -Math.PI / 2, 1.7);
  bench(P, -5.6, 11.4, 2.6, Math.PI, { seat: '#4a3a30', frame: '#2a2220' });
  // A rail on the landing's open (trench) side, west of the catwalk mouth.
  P.box(-8, 0, 1.2, 0.08, 1.1, 0.08, iron);
  P.box(-4.6, 1.05, 1.2, 6.8, 0.07, 0.07, '#7a3a28');
  P.box(-4.6, 0.55, 1.2, 6.8, 0.04, 0.04, iron);
  P.block(-8.2, 0.9, -1.4, 1.4);
  P.sign('NO SLEEPING ON THE CATWALK', -4.6, 1.5, 1.15, 0, 0.2, { bg: '#140f0e', ink: '#ff9a70', double: true });
  // Distance markers along the catwalk (one atlas).
  const marks = [];
  for (let d = 25; d <= catLen; d += 25) marks.push({ text: `${d} M`, x: 1.36, y: 0.6, z: 1 - d, ry: -Math.PI / 2, h: 0.2 });
  marks.push({ text: 'TRENCH 7 · DEPTH NOT POSTED', x: -1.36, y: 0.6, z: -20, ry: Math.PI / 2, h: 0.22 });
  P.labels(marks, { bg: '#140f0e', ink: '#ff9a70', mono: true });

  // =================================================================================================
  // Lanes, light, view
  // =================================================================================================
  P.lane({ id: 'catwalk', kind: 'flow', points: [[-1, 10], [0, 1], [0, north], [0, far + 20]], width: 1.2, weight: 1 });
  P.lane({ id: 'crew', kind: 'loiter', points: [[-6.4, 11.6], [-4.8, 11.6], [-3.2, 9], [0.4, 5], [-6.2, 3.4]], width: 0.4, weight: 0.8 });

  P.light('#ff3a1a', 30, 40, 0, 3, 4, 1);
  P.light('#ff3a1a', 24, 36, 0, 3, -30, 1);
  P.light('#ff7a30', 120, 120, -14, -20, -30, 1);
  P.light('#ff5020', 20, 30, 0, 3, -70, 1);

  P.walk(-7.6, 1.5, 2.4, 13.2);
  P.walk(-1.15, north, 1.15, 2);

  return P.finish({
    hemi: ['#ff9a70', '#2a1410'],
    hemiScale: 0.9,
    fog: { color: '#3a1a12', density: 0.0105, phaseMix: 0.12 },
    far: 900,
    ceilingY: ROOF - 2,
    camera: { min: 1.6, max: 5.5, minPitch: -75, maxPitch: 70 },
    vantage: { pos: [-1.0, 5.2, 12.8], look: [-8, -6, -60] },
  });
}
