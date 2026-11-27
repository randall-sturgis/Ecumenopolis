// Owner: P5 — World: away places.
// `overlook` builder (§7.2 #12, §7.4.6): the Sennet Spire Overlook, Level −3. A 200 m curved gallery with
// a 30 m window under a transparent dome panel; outside, the dome field to the horizon on a ground that
// curves away (vertex y dropped by d²/2R, R exaggerated to 900 km), heat towers, distant spires, airship
// lights, the glint of the Palatine Reach, and the real sky: a sun on its own clock (seven hours ahead of the
// Row), clouds, weather. The only place, with Upperside, under the sky.
//
// DESIGN (depth): no logarithmic depth buffer. main.js is frozen and its renderer has none, and the far field
// does not need it: with near 0.15 and far 80,000 a 24-bit buffer resolves about z²/2.5e6 metres, which is
// under 10 m at 5 km and about 250 m at 25 km, while the domes out there stand 800 m apart and the roof
// plating under them never writes depth (it is drawn first, and the domes simply cover it). The sky sphere
// is drawn first of all, without depth. So the default renderer serves this place as it is.
import * as THREE from 'three';
import { RENDER, TIME } from '../../config.js';
import { box, cylinder } from '../kit/geometry.js';
import { makePlace, shapeGeometry, instanced, cardBatch, radialTexture, softPoints, bench, seats, q, headingTo, scheduleHour, hhmm } from './hall.js';

const DEG = Math.PI / 180;

// ================================================================================================
// The sky clock and weather (pure functions of game time; builders never read the sim)
// ================================================================================================

function hash1(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Weather for the sky-day containing t: { kind, cover, rain, snow, haze } — the same all of that day. */
export function weatherAt(t) {
  const day = Math.floor((t + (TIME.scheduleOffsets?.sky ?? 7)) / 24);
  const roll = hash1(day * 3.17 + 0.5);
  const roll2 = hash1(day * 7.31 + 2.1);
  if (roll < 0.32) return { kind: 'clear', cover: 0.12 + roll2 * 0.1, rain: 0, snow: 0, haze: 1.0 };
  if (roll < 0.62) return { kind: 'fair', cover: 0.38 + roll2 * 0.12, rain: 0, snow: 0, haze: 1.1 };
  if (roll < 0.8) return { kind: 'overcast', cover: 0.8, rain: 0, snow: 0, haze: 1.5 };
  if (roll < 0.94) return { kind: 'rain', cover: 0.92, rain: 1, snow: 0, haze: 1.9 };
  return { kind: 'snow', cover: 0.88, rain: 0, snow: 1, haze: 1.7 };
}

/**
 * The sun for a sky hour: direction (unit vector), elevation (radians) and colours. It rises at 06:00 on
 * the left of the window, crosses in front of it at noon, and sets on the right at 18:00.
 */
export function skyState(hour, weather, out = {}) {
  const a = (Math.PI * (hour - 6)) / 12;
  const e = Math.sin(a) * 52 * DEG;
  const ce = Math.cos(e);
  out.sunDir ??= new THREE.Vector3();
  out.sunDir.set(-Math.cos(a) * ce, Math.sin(e), -Math.sin(a) * ce).normalize();
  out.elevation = e;
  const day = THREE.MathUtils.smoothstep(e, -6 * DEG, 8 * DEG); // 0 night … 1 day
  const golden = Math.max(0, 1 - Math.abs(e - 3 * DEG) / (14 * DEG)) * (e > -8 * DEG ? 1 : 0);
  const grey = Math.min(1, weather.cover * 1.1) * (weather.rain || weather.snow ? 1 : 0.6);
  out.day = day;
  out.night = 1 - day;
  out.grey = grey;
  const C = (hex) => new THREE.Color(hex);
  const mix = (a1, b1, k) => a1.clone().lerp(b1, k);
  let zenith = mix(C('#04060f'), C('#2f62b0'), day);
  let horizon = mix(C('#1a1c2a'), C('#a9c6e2'), day);
  horizon.lerp(C('#ff8a4a'), golden * 0.75);
  zenith.lerp(C('#3a4a7a'), golden * 0.4);
  const overcastDay = C('#8a929a');
  zenith.lerp(mix(C('#0a0c12'), overcastDay.clone().multiplyScalar(0.8), day), grey * 0.85);
  horizon.lerp(mix(C('#1e1c22'), overcastDay, day), grey * 0.8);
  // At night the horizon glows a little from below: forty billion people leave their lights on.
  horizon.lerp(C('#4a3830'), out.night * 0.45);
  out.zenith = zenith;
  out.horizon = horizon;
  out.sunColor = mix(C('#000000'), mix(C('#ffb070'), C('#fff4e0'), THREE.MathUtils.smoothstep(e, 0, 25 * DEG)), day).multiplyScalar(1.6 * (1 - grey * 0.75));
  out.ambient = mix(C('#0c1020'), mix(C('#6a86a8'), C('#9aa0a6'), grey), day).multiplyScalar(0.55 + day * 0.35);
  out.cloudLit = mix(C('#1a1c24'), mix(C('#fff2e0'), C('#b0b4b8'), grey), day).lerp(C('#ff9a6a'), golden * 0.6);
  out.cloudDark = mix(C('#08090e'), mix(C('#8a96a8'), C('#5a6068'), grey), day);
  return out;
}

// ================================================================================================
// The far field (shared with upperside.js): sky sphere, curved roof plating, ~6,000 domes, heat towers,
// spires, beacons, airships, the Palatine glint, weather cards
// ================================================================================================

const FAR_VERTEX = /* glsl */ `
  uniform float uR;
  attribute float aGlow;
  varying vec3 vN; varying vec3 vColor; varying vec3 vWorld; varying float vDist; varying float vGlow; varying float vSeed; varying vec2 vUv;
  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING
      mat4 m = modelMatrix * instanceMatrix;
      vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
    #else
      mat4 m = modelMatrix;
      vSeed = 0.5;
    #endif
    vec4 wp = m * vec4(position, 1.0);
    vN = normalize(mat3(m) * normal);
    vec2 d2 = wp.xz - cameraPosition.xz;
    float d = length(d2);
    wp.y -= d * d / (2.0 * uR);
    vWorld = wp.xyz;
    vDist = distance(wp.xyz, cameraPosition);
    vec3 c = vec3(1.0);
    #ifdef USE_COLOR
      c = color.rgb;
    #endif
    #ifdef USE_INSTANCING_COLOR
      c *= instanceColor;
    #endif
    vColor = c;
    vGlow = aGlow;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const FAR_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uAmbient; uniform vec3 uHaze;
  uniform float uHazeK; uniform float uNight; uniform float uWet; uniform float uPlating;
  varying vec3 vN; varying vec3 vColor; varying vec3 vWorld; varying float vDist; varying float vGlow; varying float vSeed; varying vec2 vUv;
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 n = normalize(vN);
    float diff = max(dot(n, uSunDir), 0.0);
    float sky = 0.55 + 0.45 * n.y;
    vec3 base = vColor;
    if (uPlating > 1.5) {
      // The dome's own skin underfoot: 6 m panels, rivet lines, rain streaks; lost with distance.
      vec2 g = abs(fract(vWorld.xz / 6.0) - 0.5);
      float seam = (1.0 - smoothstep(0.0, 0.025, min(g.x, g.y))) * (1.0 - smoothstep(60.0, 400.0, vDist));
      float stain = h21(floor(vWorld.xz / 6.0)) * 0.12;
      base *= (1.0 - seam * 0.4) * (0.94 + stain);
    } else if (uPlating > 0.5) {
      // Roof plating: panel seams and service lanes in world space, fading out with distance.
      vec2 g = abs(fract(vWorld.xz / 160.0) - 0.5);
      float seam = (1.0 - smoothstep(0.0, 0.02, min(g.x, g.y))) * (1.0 - smoothstep(2000.0, 9000.0, vDist));
      base *= 1.0 - seam * 0.35;
    }
    else {
      // Panel seams on the domes and drums: meridians and rings, lost with distance.
      vec2 g = abs(fract(vUv * vec2(28.0, 5.0)) - 0.5);
      float seam = (1.0 - smoothstep(0.0, 0.04, min(g.x, g.y))) * (1.0 - smoothstep(1500.0, 7000.0, vDist));
      base *= 1.0 - seam * 0.25;
    }
    vec3 col = base * (uAmbient * sky + uSunColor * diff);
    // A wet sheen in rain: the sky in the domes.
    col += uWet * uAmbient * pow(max(n.y, 0.0), 6.0) * 0.6;
    // Night: lit window bands on the drums; scattered lamps on the plating.
    float lit = 0.0;
    if (vGlow > 0.5) {
      float band = step(0.62, fract(vWorld.y * 0.06 + vSeed));
      float cols = step(0.35, fract(atan(vWorld.z, vWorld.x) * 900.0 + vSeed * 7.0));
      lit = band * cols * step(0.35, fract(vSeed * 7.31)) * (0.4 + 0.6 * vSeed);
    }
    if (uPlating > 0.5 && uPlating < 1.5) {
      vec2 cell = floor(vWorld.xz / 120.0);
      float r = h21(cell);
      vec2 f = fract(vWorld.xz / 120.0) - 0.5;
      float dotLight = step(0.8, r) * (1.0 - smoothstep(0.08, 0.3, length(f)));
      lit = max(lit, dotLight * (1.0 - smoothstep(8000.0, 30000.0, vDist)) * 1.4);
      // Service lanes glow faintly in long lines.
      vec2 g2 = abs(fract(vWorld.xz / 1600.0) - 0.5);
      lit = max(lit, (1.0 - smoothstep(0.0, 0.004, min(g2.x, g2.y))) * 0.5);
    }
    col += vec3(1.0, 0.72, 0.42) * lit * uNight * 1.1;
    float fog = 1.0 - exp(-pow(vDist * uHazeK, 1.25));
    col = mix(col, uHaze, clamp(fog, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p;
  }`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor;
  uniform vec3 uCloudLit; uniform vec3 uCloudDark; uniform float uCover; uniform float uTime; uniform float uNight; uniform float uGrey;
  varying vec3 vDir;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  void main() {
    vec3 d = normalize(vDir);
    float up = d.y;
    vec3 col = mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.45));
    if (up < 0.0) col = mix(uHorizon, uHorizon * 0.7, smoothstep(0.0, -0.2, up));
    float s = max(dot(d, uSunDir), 0.0);
    // Sun disc and glow (dimmed through cloud).
    float disc = smoothstep(0.9994, 0.9997, s);
    col += uSunColor * (pow(s, 12.0) * 0.18 + pow(s, 300.0) * 0.6) * (1.0 - uGrey * 0.7);
    // Stars, at night, where there is no cloud.
    vec3 sd = floor(d * 260.0);
    float star = step(0.996, h(sd.xy * 0.37 + sd.z * 1.13)) * smoothstep(0.02, 0.15, up);
    // Clouds: an fbm deck projected onto a plane overhead, drifting.
    float cloud = 0.0;
    if (up > 0.0) {
      vec2 p = d.xz / (up + 0.08) * 1.4 + vec2(uTime * 0.004, uTime * 0.0015);
      float f = fbm(p);
      cloud = smoothstep(1.0 - uCover - 0.15, 1.0 - uCover + 0.25, f) * smoothstep(0.0, 0.12, up);
      float shade = clamp(fbm(p + uSunDir.xz * 0.12) - f + 0.55, 0.0, 1.0);
      vec3 cc = mix(uCloudDark, uCloudLit, shade);
      cc += uSunColor * pow(s, 6.0) * 0.25;
      col = mix(col, cc, cloud * 0.95);
    }
    col += uSunColor * disc * 4.0 * (1.0 - cloud) * (1.0 - uGrey);
    col += vec3(0.9, 0.92, 1.0) * star * uNight * (1.0 - cloud) * 1.8;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const BEACON_VERTEX = /* glsl */ `
  uniform float uR; uniform float uTime; uniform float uScale;
  attribute vec3 aColor; attribute float aPhase; attribute float aSize; attribute float aSpeed;
  varying vec3 vColor; varying float vA;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 d2 = wp.xz - cameraPosition.xz;
    float d = length(d2);
    wp.y -= d * d / (2.0 * uR);
    vec4 mv = viewMatrix * wp;
    gl_Position = projectionMatrix * mv;
    float blink = aSpeed > 0.0 ? step(0.55, fract(uTime * aSpeed + aPhase)) : 1.0;
    vA = blink * (1.0 - smoothstep(30000.0, 60000.0, d));
    gl_PointSize = clamp(aSize * uScale / -mv.z, 1.2, 9.0);
    vColor = aColor;
  }`;

const BEACON_FRAGMENT = /* glsl */ `
  uniform float uNight;
  varying vec3 vColor; varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.2, 1.0, r)) * vA * (0.35 + 0.65 * uNight);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a, a);
    #include <colorspace_fragment>
  }`;

/**
 * Build the far field into P. opts: { center: [x, z] (the spire axis or the hatch), eye (height of the eye
 * above the plating), plating (y of the roof plating, usually −eye), domes, R (curvature radius), arc (half
 * angle, radians, of the sector facing −z that is populated; Math.PI for all round), skipNear (radius around
 * center left empty), palatine: { km, azimuth } }. Returns { uniforms, update(t, dt, clock) , sky }.
 */
export function buildFarField(P, opts) {
  const r = () => P._rng();
  const [cx, cz] = opts.center ?? [0, 0];
  const plating = opts.plating ?? -400;
  const R = opts.R ?? RENDER.overlook?.curvatureRadius ?? 900000;
  const arc = opts.arc ?? 1.9;
  const fieldR = opts.fieldRadius ?? 42000;
  const skipNear = opts.skipNear ?? 300;

  const shared = {
    uR: { value: R },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color('#ffffff') },
    uAmbient: { value: new THREE.Color('#808080') },
    uHaze: { value: new THREE.Color('#a0b0c0') },
    uHazeK: { value: 5e-5 },
    uNight: { value: 0 },
    uWet: { value: 0 },
  };
  const farMaterial = (plate = 0) => {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...shared, uPlating: { value: plate } },
      vertexShader: FAR_VERTEX,
      fragmentShader: FAR_FRAGMENT,
      vertexColors: true,
    });
    return P.own(material);
  };
  /** A template geometry with vertex colours and an aGlow attribute (1 where windows may light). */
  const template = (fill) => {
    const parts = [];
    fill((geometry, place, glow = 0) => parts.push({ geometry, place, glow }));
    const merged = shapeGeometry((add) => {
      for (const p of parts) add(p.geometry, p.place);
    });
    // Rebuild aGlow per part, in the same order MergeBuilder stacked them (non-indexed copies).
    const glow = new Float32Array(merged.attributes.position.count);
    let offset = 0;
    for (const p of parts) {
      const count = (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count);
      glow.fill(p.glow, offset, offset + count);
      offset += count;
    }
    merged.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    return merged;
  };

  // --- The sky sphere -----------------------------------------------------------------------------------
  const skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: shared.uSunDir,
    uSunColor: shared.uSunColor,
    uCloudLit: { value: new THREE.Color() },
    uCloudDark: { value: new THREE.Color() },
    uCover: { value: 0.3 },
    uTime: { value: 0 },
    uNight: shared.uNight,
    uGrey: { value: 0 },
  };
  const sky = new THREE.Mesh(P.own(new THREE.SphereGeometry(60000, 48, 24)), P.own(new THREE.ShaderMaterial({
    uniforms: skyUniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false,
  })));
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  sky.position.set(cx, plating + 300, cz);
  P.group.add(sky);

  // --- The roof plating: a polar grid, finer near, drawn first and never writing depth ---------------------
  {
    const rings = [];
    let rr = 20;
    while (rr < fieldR * 1.15) {
      rings.push(rr);
      rr *= rr < 2000 ? 1.18 : 1.1;
    }
    const segs = 128;
    const positions = [];
    const normals = [];
    const colors = [];
    const index = [];
    rings.forEach((ring) => {
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        positions.push(cx + Math.sin(a) * ring, plating, cz - Math.cos(a) * ring);
        normals.push(0, 1, 0);
        const v = 0.95 + hash1(ring * 0.01 + s) * 0.1;
        colors.push(0.085 * v, 0.088 * v, 0.09 * v);
      }
    });
    for (let i = 0; i < rings.length - 1; i++) {
      for (let s = 0; s < segs; s++) {
        const a = i * (segs + 1) + s;
        const b = a + segs + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3), 1));
    g.setIndex(index);
    const material = farMaterial(1);
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    const ground = new THREE.Mesh(P.own(g), material);
    ground.renderOrder = -90;
    ground.frustumCulled = false;
    P.group.add(ground);
  }

  // --- Domes in five sizes, two levels of detail ----------------------------------------------------------
  const domeTemplate = (segments, rings) => template((add) => {
    add(cylinder(1, 1, 0.32, segments, true), { position: [0, -0.12, 0], color: '#c8c8c0' }, 1); // the drum
    add(cylinder(1.02, 1.02, 0.03, segments, true), { position: [0, 0.2, 0], color: '#8a8a84' }, 0);
    const cap = new THREE.SphereGeometry(1, segments, rings, 0, Math.PI * 2, 0, Math.PI / 2);
    add(cap, { position: [0, 0.2, 0], color: '#f0f2f0' }, 0);
    cap.dispose();
  });
  const near = domeTemplate(18, 6);
  const farT = domeTemplate(7, 2);
  const domeColors = ['#d8d8d0', '#b8c4be', '#dccfb4', '#b4bcc8', '#ccbea4', '#a8b2aa', '#e4e0d4', '#c8b8a0'];
  const sizes = [90, 150, 220, 300, 380];
  const maxDomes = q(opts.domes ?? RENDER.overlook?.domes ?? 6000);
  const nearMesh = instanced(P, near, 600, { material: farMaterial(0) });
  const farMesh = instanced(P, farT, maxDomes, { material: farMaterial(0) });
  const towers = [];
  const spacing = opts.spacing ?? 820;
  const half = Math.ceil(fieldR / spacing);
  let placed = 0;
  for (let gx = -half; gx <= half && placed < maxDomes; gx++) {
    for (let gz = -half; gz <= half && placed < maxDomes; gz++) {
      const jx = (hash1(gx * 31.7 + gz * 17.3) - 0.5) * spacing * 0.7;
      const jz = (hash1(gx * 11.1 - gz * 41.9) - 0.5) * spacing * 0.7;
      const x = cx + gx * spacing + jx;
      const z = cz + gz * spacing + jz;
      const d = Math.hypot(x - cx, z - cz);
      if (d < skipNear || d > fieldR) continue;
      const az = Math.atan2(x - cx, -(z - cz)); // 0 straight out of the window (−z)
      if (Math.abs(az) > arc) continue;
      const pick = hash1(gx * 7.7 + gz * 3.3);
      if (pick < 0.06) {
        towers.push([x, z, d]);
        continue;
      }
      const size = sizes[Math.floor(hash1(gx * 1.3 + gz * 9.1) * sizes.length)] * (0.8 + hash1(gx + gz * 2.2) * 0.4);
      const height = 0.26 + hash1(gx * 5.5 + gz * 0.7) * 0.42;
      const color = domeColors[Math.floor(hash1(gx * 2.9 + gz * 4.1) * domeColors.length)];
      const target = d < 5500 ? nearMesh : farMesh;
      target.push(x, plating, z, hash1(gx + gz) * 6, [size, size * height, size], color);
      placed++;
      // A second, smaller dome nestled beside some of the big ones.
      if (size > 260 && hash1(gx * 4.4 + gz * 6.6) < 0.4 && placed < maxDomes) {
        const a = hash1(gx * 9.9 + gz) * Math.PI * 2;
        const s2 = size * 0.35;
        const x2 = x + Math.sin(a) * (size + s2) * 0.9;
        const z2 = z + Math.cos(a) * (size + s2) * 0.9;
        (d < 5500 ? nearMesh : farMesh).push(x2, plating, z2, 0, [s2, s2 * 0.45, s2], '#a8aca8');
        placed++;
      }
    }
  }
  nearMesh.commit();
  farMesh.commit();

  // Roof machinery between the domes: vents, plant houses, stair heads; texture for the plating near by.
  const blockT = template((add) => {
    add(box(1, 1, 1), { position: [0, 0, 0], color: '#a8a49c' }, 1);
    add(box(1.04, 0.06, 1.04), { position: [0, 1, 0], color: '#6a6660' }, 0);
  });
  const blocks = instanced(P, blockT, q(2600), { material: farMaterial(0) });
  for (let i = 0; i < q(2600); i++) {
    const az = (r() - 0.5) * arc * 2;
    const d = skipNear + Math.pow(r(), 1.6) * 12000;
    const w = 20 + r() * 90;
    blocks.push(cx + Math.sin(az) * d, plating, cz - Math.cos(az) * d, r() * 3, [w, 8 + r() * 50, w * (0.4 + r())], r() < 0.5 ? '#c8c4bc' : '#9a9a94');
  }
  blocks.commit();

  // --- Heat towers: tall stacks with a red rim and a plume; and a few great spires ------------------------
  const towerT = template((add) => {
    add(cylinder(0.7, 1, 1, 10, true), { position: [0, 0, 0], color: '#b0a69a' }, 1);
    add(cylinder(0.75, 0.75, 0.03, 10, true), { position: [0, 0.97, 0], color: '#3a3430' }, 0);
  });
  const towerMesh = instanced(P, towerT, towers.length + 4, { material: farMaterial(0) });
  const beacon = { pos: [], color: [], phase: [], size: [], speed: [] };
  const addBeacon = (x, y, z, color, size, speed) => {
    beacon.pos.push(x, y, z);
    const c = new THREE.Color(color);
    beacon.color.push(c.r, c.g, c.b);
    beacon.phase.push(r());
    beacon.size.push(size);
    beacon.speed.push(speed);
  };
  const plumes = [];
  for (const [x, z, d] of towers) {
    const h = 260 + r() * 380;
    const w = 40 + r() * 50;
    towerMesh.push(x, plating, z, 0, [w, h, w], '#ffffff');
    addBeacon(x, plating + h + 5, z, '#ff3020', 1600, 0.7 + r() * 0.5);
    if (d < 26000) plumes.push({ x, y: plating + h + 160 + r() * 80, z, w: w * 5, h: 320 + r() * 200, color: '#d8d4cc', alpha: 0.22, cross: true });
  }
  towerMesh.commit();
  const spireT = template((add) => {
    add(cylinder(0.02, 1, 1, 8), { position: [0, 0, 0], color: '#c8ccd0' }, 1);
    add(cylinder(0.5, 0.5, 0.01, 8), { position: [0, 0.5, 0], color: '#c8c0a8' }, 0);
  });
  const spires = instanced(P, spireT, 24, { material: farMaterial(0) });
  for (let i = 0; i < 18; i++) {
    const az = (r() - 0.5) * arc * 1.9;
    const d = 6000 + r() * 52000;
    const x = cx + Math.sin(az) * d;
    const z = cz - Math.cos(az) * d;
    const h = 900 + r() * 1800;
    spires.push(x, plating - 40, z, 0, [90 + r() * 120, h, 90 + r() * 120]);
    addBeacon(x, plating + h - 20, z, '#ffe0a0', 2200, 0);
    addBeacon(x, plating + h * 0.6, z, '#ff3020', 1600, 0.9);
  }
  spires.commit();
  // Beacons on the bigger domes, slow white pulses.
  for (let i = 0; i < q(900); i++) {
    const az = (r() - 0.5) * arc * 2;
    const d = skipNear + 400 + r() * (fieldR - skipNear);
    addBeacon(cx + Math.sin(az) * d, plating + 60 + r() * 200, cz - Math.cos(az) * d, r() < 0.7 ? '#ff4030' : '#fff0d0', 900, r() < 0.5 ? 0.3 + r() * 0.6 : 0);
  }
  // Airship lights: a few slow, steady, high; moved in update().
  const AIRSHIPS = 26;
  const airStart = beacon.pos.length / 3;
  const airships = [];
  for (let i = 0; i < AIRSHIPS; i++) {
    const ring = 3000 + r() * 22000;
    airships.push({ ring, a: (r() - 0.5) * arc * 2, y: plating + 700 + r() * 1600, speed: (0.00004 + r() * 0.00008) * (r() < 0.5 ? 1 : -1) * (12000 / ring) });
    addBeacon(0, 0, 0, i % 3 === 0 ? '#80ff90' : i % 3 === 1 ? '#ff6050' : '#fff8e8', 2400, i % 3 === 2 ? 0 : 0.5);
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(beacon.pos, 3).setUsage(THREE.DynamicDrawUsage));
  bg.setAttribute('aColor', new THREE.Float32BufferAttribute(beacon.color, 3));
  bg.setAttribute('aPhase', new THREE.Float32BufferAttribute(beacon.phase, 1));
  bg.setAttribute('aSize', new THREE.Float32BufferAttribute(beacon.size, 1));
  bg.setAttribute('aSpeed', new THREE.Float32BufferAttribute(beacon.speed, 1));
  const beaconUniforms = { uR: shared.uR, uTime: { value: 0 }, uScale: { value: 600 }, uNight: shared.uNight };
  const beacons = new THREE.Points(P.own(bg), P.own(new THREE.ShaderMaterial({
    uniforms: beaconUniforms, vertexShader: BEACON_VERTEX, fragmentShader: BEACON_FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })));
  beacons.frustumCulled = false;
  P.group.add(beacons);
  // Two airship hulls close enough to see as shapes.
  const hullT = template((add) => {
    const hull = new THREE.SphereGeometry(1, 14, 8);
    add(hull, { position: [0, 0, 0], scale: [1, 0.28, 0.28], color: '#d0ccc4' }, 0);
    hull.dispose();
    add(box(0.18, 0.08, 0.1), { position: [0.05, -0.34, 0], color: '#4a4440' }, 1);
  });
  const hulls = instanced(P, hullT, 3, { material: farMaterial(0) });
  hulls.push(0, 0, 0, 0, [420, 420, 420]);
  hulls.push(0, 0, 0, 0, [300, 300, 300]);
  hulls.commit();
  const hullPaths = [
    { ring: 4200, a: -0.5, y: plating + 900, speed: 0.0009 },
    { ring: 9000, a: 0.7, y: plating + 1400, speed: -0.0005 },
  ];

  // --- The Palatine glint, and weather cards ----------------------------------------------------------------
  const pal = opts.palatine ?? {};
  const pAz = (pal.azimuth ?? -0.32);
  const pD = 46000;
  const glintCards = [
    { x: cx + Math.sin(pAz) * pD, y: plating + 900, z: cz - Math.cos(pAz) * pD, w: 3400, h: 900, color: '#ffd890', alpha: 0.55, ry: -pAz },
    { x: cx + Math.sin(pAz) * pD, y: plating + 1100, z: cz - Math.cos(pAz) * pD, w: 900, h: 2400, color: '#fff0c0', alpha: 0.35, ry: -pAz },
  ];
  const glint = cardBatch(P, glintCards, { texture: radialTexture(P), additive: true, fog: false });
  // Steam plumes from the heat towers (soft, normal-blended, lit by the sky colour in update()).
  const plumeMesh = plumes.length ? cardBatch(P, plumes, { texture: radialTexture(P, 'rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'), additive: false, fog: false }) : null;
  // Rain curtains in the distance, faded in on wet days.
  const curtains = [];
  for (let i = 0; i < 9; i++) {
    const az = (r() - 0.5) * arc * 1.6;
    const d = 5000 + r() * 22000;
    curtains.push({ x: cx + Math.sin(az) * d, y: plating + 900, z: cz - Math.cos(az) * d, w: 5000 + r() * 6000, h: 2600, color: '#8a9098', alpha: 0.5, ry: -az });
  }
  const curtainMesh = cardBatch(P, curtains, { texture: radialTexture(P, 'rgba(255,255,255,0.8)', 'rgba(255,255,255,0)'), additive: false, fog: false });

  // --- Per-frame: the sun, the sky, the haze, the night, the weather -----------------------------------------
  const sun = {};
  const tmp = new THREE.Object3D();
  // Screenshot aid: ?p5weather=clear|fair|overcast|rain|snow forces the weather.
  const search = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const forced = search.get('p5weather');
  const forcedHour = search.has('p5sky') ? Number(search.get('p5sky')) : null; // and ?p5sky=<sky hour>
  const debugWeather = forced ? { clear: { kind: 'clear', cover: 0.15, rain: 0, snow: 0, haze: 1 }, fair: { kind: 'fair', cover: 0.45, rain: 0, snow: 0, haze: 1.1 },
    overcast: { kind: 'overcast', cover: 0.8, rain: 0, snow: 0, haze: 1.5 }, rain: { kind: 'rain', cover: 0.92, rain: 1, snow: 0, haze: 1.9 }, snow: { kind: 'snow', cover: 0.88, rain: 0, snow: 1, haze: 1.7 } }[forced] : null;
  let lastMinute = -1;
  return {
    shared,
    sky,
    farMaterial,
    template,
    state: sun,
    weather: weatherAt(0),
    update(t, dt, clock) {
      beaconUniforms.uTime.value = clock;
      skyUniforms.uTime.value = clock * 6 + t * 3600 * 0.02;
      beaconUniforms.uScale.value = (typeof innerHeight === 'number' ? innerHeight : 720) * 0.83;
      // Airships drift.
      const pos = bg.attributes.position;
      airships.forEach((s, i) => {
        s.a += s.speed * dt * 60;
        pos.setXYZ(airStart + i, cx + Math.sin(s.a) * s.ring, s.y, cz - Math.cos(s.a) * s.ring);
      });
      pos.needsUpdate = true;
      hullPaths.forEach((s, i) => {
        s.a += s.speed * dt;
        tmp.position.set(cx + Math.sin(s.a) * s.ring, s.y, cz - Math.cos(s.a) * s.ring);
        tmp.rotation.set(0, -s.a + (s.speed > 0 ? 0 : Math.PI), 0);
        tmp.scale.setScalar(i === 0 ? 420 : 300);
        tmp.updateMatrix();
        hulls.mesh.setMatrixAt(i, tmp.matrix);
      });
      hulls.mesh.instanceMatrix.needsUpdate = true;
      // The sky only needs recomputing once a game minute.
      const minute = Math.floor(t * 60);
      if (minute === lastMinute) return;
      lastMinute = minute;
      const hour = scheduleHour(t, 'sky');
      let w = weatherAt(t);
      if (debugWeather) w = { ...w, ...debugWeather };
      this.weather = w;
      skyState(forcedHour ?? hour, w, sun);
      shared.uSunDir.value.copy(sun.sunDir);
      shared.uSunColor.value.copy(sun.sunColor);
      shared.uAmbient.value.copy(sun.ambient);
      shared.uHaze.value.copy(sun.horizon);
      shared.uHazeK.value = 5e-5 * w.haze;
      shared.uNight.value = sun.night;
      shared.uWet.value = w.rain;
      skyUniforms.uZenith.value.copy(sun.zenith);
      skyUniforms.uHorizon.value.copy(sun.horizon);
      skyUniforms.uCloudLit.value.copy(sun.cloudLit);
      skyUniforms.uCloudDark.value.copy(sun.cloudDark);
      skyUniforms.uCover.value = w.cover;
      skyUniforms.uGrey.value = sun.grey;
      glint.material.opacity = (0.25 + sun.day * 0.75) * (1 - sun.grey * 0.85);
      if (plumeMesh) {
        plumeMesh.material.color.copy(sun.ambient).multiplyScalar(1.2).add(sun.sunColor.clone().multiplyScalar(0.35));
        plumeMesh.material.opacity = 0.5 + sun.day * 0.5;
      }
      curtainMesh.material.opacity = w.rain || w.snow ? 0.55 : 0;
      curtainMesh.material.color.copy(sun.horizon).multiplyScalar(0.8);
      curtainMesh.visible = Boolean(w.rain || w.snow);
    },
  };
}

// ================================================================================================
// The gallery
// ================================================================================================

/** Geometry: a strip between two arcs (radius, height) around the spire axis, over [θ0, θ1]. */
function arcStrip(center, r0, y0, r1, y1, th0, th1, segments) {
  const positions = [];
  const index = [];
  for (let i = 0; i <= segments; i++) {
    const th = th0 + ((th1 - th0) * i) / segments;
    const s = Math.sin(th);
    const c = Math.cos(th);
    positions.push(center[0] + r0 * s, y0, center[1] - r0 * c, center[0] + r1 * s, y1, center[1] - r1 * c);
    if (i < segments) {
      const a = i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function build(def, kit, rng) {
  const P = makePlace(def, 'overlook');
  P._rng = () => rng();
  const params = def.params ?? {};
  const galleryLength = params.galleryLength ?? 200;
  const windowH = params.windowHeight ?? 30;
  const Rg = 240; // the gallery's outer (window) radius around the spire's axis
  const depth = 12;
  const th0 = galleryLength / Rg / 2; // half-angle of the arc
  const C = [0, Rg]; // the spire's axis (x, z); the window's middle is at the origin, facing −z
  const eye = 420; // the gallery floor stands this far above the roof plating
  const r = () => rng();
  const at = (theta, rho) => [C[0] + rho * Math.sin(theta), C[1] - rho * Math.cos(theta)];
  const outward = (theta) => Math.PI - theta; // heading toward the window
  const inward = (theta) => -theta;

  const brass = '#a08a5a';

  // --- Far field ---------------------------------------------------------------------------------------
  const field = buildFarField(P, {
    center: C, plating: -eye, R: params.curvatureRadius ?? 900000, domes: params.domes ?? 6000,
    arc: 1.95, skipNear: 900, palatine: { km: params.landmarkKm ?? 3140, azimuth: -0.32 },
  });

  // --- The spire below the window: its flanks going down to the plating, terraced, windowed -------------
  {
    const parts = [];
    const tiers = [[Rg + 2, -2, Rg + 8, -40], [Rg + 8, -40, Rg + 40, -120], [Rg + 40, -120, Rg + 120, -260], [Rg + 120, -260, Rg + 260, -eye]];
    for (const [ra, ya, rb, yb] of tiers) {
      const g = arcStrip(C, ra, ya, rb, yb, -th0 * 2.2, th0 * 2.2, 64);
      parts.push(g);
    }
    const material = P.own(new THREE.ShaderMaterial({
      uniforms: { ...field.shared, uPlating: { value: 0 } }, vertexShader: FAR_VERTEX, fragmentShader: FAR_FRAGMENT, vertexColors: true, side: THREE.DoubleSide,
    }));
    for (const g of parts) {
      const n = g.attributes.position.count;
      const colors = new Float32Array(n * 3).fill(0.42);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
      P.group.add(new THREE.Mesh(P.own(g), material));
    }
  }

  // --- Floor, walls, window, roof ---------------------------------------------------------------------------
  const floorGeo = P.own(arcStrip(C, Rg - depth, 0, Rg + 0.3, 0, -th0 - 0.02, th0 + 0.02, 64));
  {
    const n = floorGeo.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([0.1, 0.1, 0.11], i * 3);
    floorGeo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  const floor = new THREE.Mesh(floorGeo, P.mats.double);
  P.group.add(floor);
  // Floor inlay: a brass line along the window, and radial seams.
  for (let i = -24; i <= 24; i++) {
    const th = (i / 24) * th0;
    const [x, z] = at(th, Rg - depth / 2);
    P.add(box(0.06, 0.005, depth - 0.6), { position: [x, 0, z], rotationY: -th, color: '#5a5c60' });
  }
  for (let i = -40; i < 40; i++) {
    const th = ((i + 0.5) / 40) * th0;
    const [x, z] = at(th, Rg - 1.2);
    P.add(box(Rg * (th0 / 40) * 2, 0.006, 0.08), { position: [x, 0, z], rotationY: -th, color: brass });
  }
  // The inner wall (toward the spire's heart) and its ceiling-height cornice.
  const inner = new THREE.Mesh(P.own(new THREE.CylinderGeometry(Rg - depth, Rg - depth, 24, 64, 1, true, Math.PI - th0 - 0.02, 2 * th0 + 0.04).translate(C[0], 12, C[1])),
    P.own(new THREE.MeshLambertMaterial({ color: '#9a9488', side: THREE.DoubleSide })));
  P.group.add(inner);
  // Pilasters and a cornice on the inner wall, so it reads as a made thing and not a cliff.
  const pilaster = instanced(P, shapeGeometry((add) => {
    add(box(0.9, 24, 0.5), { position: [0, 0, 0], color: '#b0a894' });
    add(box(1.3, 0.6, 0.7), { position: [0, 0, 0], color: '#7a7466' });
    add(box(1.2, 0.5, 0.65), { position: [0, 6.2, 0], color: '#c0b8a4' });
  }), 80);
  for (let th = -th0; th <= th0 + 1e-6; th += 6 / Rg) {
    const [x, z] = at(th, Rg - depth + 0.2);
    pilaster.push(x, 0, z, -th);
  }
  pilaster.commit();
  for (const [y, h, c] of [[6.2, 0.5, 0.55], [23.4, 0.8, 0.45], [0, 0.6, 0.2]]) {
    const g = arcStrip(C, Rg - depth + 0.3, y + h, Rg - depth + 0.3, y, -th0, th0, 64);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(c), 3));
    P.group.add(new THREE.Mesh(P.own(g), P.mats.double));
  }
  // End walls.
  for (const sgn of [-1, 1]) {
    const th = sgn * (th0 + 0.02);
    const [x, z] = at(th, Rg - depth / 2);
    P.add(box(0.6, windowH + 2, depth + 0.6), { position: [x, 0, z], rotationY: -th, color: '#7a7468' });
  }
  // Window: mullions every 2.4 m, transoms, a sill; the glass itself is one curved sheet (rain runs down it).
  const mullion = instanced(P, shapeGeometry((add) => {
    add(box(0.22, windowH, 0.4), { position: [0, 0.8, 0], color: '#5a5e66' });
  }), 120);
  const step = 6 / Rg;
  for (let th = -th0; th <= th0 + 1e-6; th += step) {
    const [x, z] = at(th, Rg);
    mullion.push(x, 0, z, -th);
  }
  mullion.commit();
  for (const y of [0.8, 10.8, 20.8, windowH + 0.8]) {
    P.group.add(new THREE.Mesh(P.own((() => {
      const g = arcStrip(C, Rg - 0.25, y, Rg + 0.25, y, -th0, th0, 64);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.22), 3));
      return g;
    })()), P.mats.double));
  }
  // Sill: a low ledge you can lean on.
  {
    const g = arcStrip(C, Rg - 0.6, 0.8, Rg, 0.8, -th0, th0, 64);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.5), 3));
    P.group.add(new THREE.Mesh(P.own(g), P.mats.double));
    for (let i = -20; i <= 20; i++) {
      const th = (i / 20) * th0;
      const [x, z] = at(th, Rg - 0.3);
      P.add(box(1.0, 0.8, 0.6), { position: [x, 0, z], rotationY: -th, color: '#5a5c60' });
    }
  }
  // The glass: transparent, faintly tinted, with rain running down it on wet days.
  const glassUniforms = { uTime: { value: 0 }, uRain: { value: 0 }, uTint: { value: new THREE.Color('#a8c0d8') } };
  const glassGeo = P.own(new THREE.CylinderGeometry(Rg, Rg, windowH, 64, 1, true, Math.PI - th0, 2 * th0).translate(C[0], 0.8 + windowH / 2, C[1]));
  const glass = new THREE.Mesh(glassGeo, P.own(new THREE.ShaderMaterial({
    uniforms: glassUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform float uRain; uniform vec3 uTint; varying vec2 vUv;
      float h(float x) { return fract(sin(x * 91.7) * 43758.5453); }
      void main() {
        float a = 0.05 + 0.05 * (1.0 - vUv.y);
        float rain = 0.0;
        if (uRain > 0.0) {
          vec2 p = vUv * vec2(900.0, 1.0);
          float col = floor(p.x);
          float speed = 0.15 + h(col) * 0.35;
          float y = fract(vUv.y * (2.0 + h(col + 3.0) * 3.0) + uTime * speed + h(col + 7.0));
          float streak = smoothstep(0.0, 0.02, y) * (1.0 - smoothstep(0.02, 0.25, y)) * step(0.55, h(col + 11.0));
          float bead = step(0.97, h(floor(vUv.x * 1400.0) + floor(vUv.y * 160.0) * 13.0));
          rain = (streak * 0.5 + bead * 0.4) * uRain;
        }
        gl_FragColor = vec4(mix(uTint, vec3(0.85, 0.9, 0.95), rain), a + rain * 0.35);
        #include <colorspace_fragment>
      }`,
  })));
  glass.renderOrder = 5;
  P.group.add(glass);
  // The dome panel overhead: a curved glass roof on radial ribs, from the window head to the inner wall.
  const roofTop = windowH + 0.8;
  const rib = instanced(P, shapeGeometry((add) => {
    add(box(0.35, 0.6, depth + 1.2), { position: [0, -0.6, 0], rotation: [-Math.atan2(roofTop - 24, depth), 0, 0], color: '#3a3c40' });
  }), 60);
  for (let th = -th0; th <= th0 + 1e-6; th += step) {
    const [x, z] = at(th, Rg - depth / 2);
    rib.push(x, (roofTop + 24) / 2 + 0.3, z, -th);
  }
  rib.commit();
  {
    const g = arcStrip(C, Rg - depth, 24, Rg, roofTop, -th0, th0, 64);
    const roof = new THREE.Mesh(P.own(g), P.own(new THREE.MeshBasicMaterial({ color: '#a8c0d8', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })));
    roof.renderOrder = 4;
    P.group.add(roof);
  }

  // --- Along the inner wall: the lift, the usher, the hatch, the sky clock, notices -------------------------
  const wallR = Rg - depth + 0.35;
  // The lift doors (bronze), right of centre.
  const liftTh = th0 * 0.62;
  {
    const [x, z] = at(liftTh, wallR);
    P.add(box(5.6, 6.2, 0.4), { position: [x, 0, z], rotationY: -liftTh, color: '#6a5a3a' });
    P.add(box(4.4, 5.2, 0.45), { position: [x, 0, z], rotationY: -liftTh, color: '#8a6e40' });
    P.add(box(0.06, 5.2, 0.5), { position: [x, 0, z], rotationY: -liftTh, color: '#3a2e1e' });
    const [sx, sz] = at(liftTh, wallR + 0.3);
    P.sign('SPUR TO EXCHANGE PLAZA', sx, 6.9, sz, outward(liftTh), 0.5, { bg: '#202428', ink: '#e0ecf8' });
    const [ax, az] = at(liftTh, wallR + 2.2);
    P.anchor('liftDown', ax, az, inward(liftTh), 1.9);
    const [ex, ez] = at(liftTh - 0.012, wallR + 3.6);
    P.anchor('fromLift', ex, ez, outward(liftTh), 1);
  }
  // The usher's lectern and a velvet rope, beside the lift.
  {
    const th = liftTh - 0.05;
    const [x, z] = at(th, wallR + 3.2);
    P.solid(x, 0, z, 1.0, 1.15, 0.7, '#3a3c40');
    P.add(box(1.1, 0.06, 0.8), { position: [x, 1.15, z], rotationY: -th, color: brass });
    const [nx, nz] = at(th, wallR + 2.4);
    P.anchor('npc:usher', nx, nz, outward(th), 1);
    const [hx, hz] = at(th, wallR + 4.6);
    P.anchor('usher', hx, hz, inward(th), 1.7);
    for (let k = 0; k < 4; k++) {
      const [px, pz] = at(liftTh + 0.03 + k * 0.012, wallR + 3.0);
      P.cyl(px, 0, pz, 0.04, 0.04, 0.95, brass, 6);
      P.cyl(px, 0, pz, 0.16, 0.16, 0.04, brass, 8);
    }
    const [bx, bz] = at(th - 0.025, wallR + 0.03);
    P.board(['SENNET SPIRE OVERLOOK', 'Open 09:00–17:00, sky time.', 'Ticket 20 cr, collected at the gate.', 'Please do not lean on the glass.', 'It will hold. It is the principle.'],
      bx, 2.4, bz, outward(th), 2.6, { bg: '#202428', ink: '#e0ecf8', lineHeight: 26 });
  }
  // The hatch to Upperside: a round pressure door up a short ladder at the far left end.
  const hatchTh = -th0 * 0.86;
  {
    const [x, z] = at(hatchTh, wallR);
    P.cyl(x, 2.2, z, 1.5, 1.5, 0.5, '#4a4c50', 20, undefined, [Math.PI / 2, -hatchTh, 0]);
    P.cyl(x, 2.2, z, 1.2, 1.2, 0.6, '#6a6e74', 20, undefined, [Math.PI / 2, -hatchTh, 0]);
    for (let k = 0; k < 8; k++) {
      const [lx, lz] = at(hatchTh, wallR + 0.4);
      P.add(box(1.0, 0.05, 0.05), { position: [lx, 0.4 + k * 0.4, lz], rotationY: -hatchTh, color: '#8a8c90' });
    }
    const [sx, sz] = at(hatchTh, wallR + 0.32);
    P.sign('UPPERSIDE ACCESS · PERMIT HOLDERS ONLY', sx, 4.6, sz, outward(hatchTh), 0.32, { bg: '#3a1a16', ink: '#ffc0b0' });
    P.sign('THE WEATHER OUTSIDE IS NOT ADJUSTED', sx, 0.5, sz, outward(hatchTh), 0.16, { bg: '#202428', ink: '#c8d0d8' });
    const [ax, az] = at(hatchTh, wallR + 1.8);
    P.anchor('hatch', ax, az, inward(hatchTh), 1.8);
    const [ex, ez] = at(hatchTh + 0.015, wallR + 3.4);
    P.anchor('fromHatch', ex, ez, outward(hatchTh), 1);
  }
  // The sky clock: the sun's hour here against the Row's.
  {
    const th = 0.18;
    const [x, z] = at(th, wallR + 0.02);
    const face = P.canvasSign(512, 200, 4.2, x, 4.6, z, outward(th), (g, w, h, t) => {
      g.fillStyle = '#16191c';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = brass;
      g.lineWidth = 5;
      g.strokeRect(3, 3, w - 6, h - 6);
      if (t == null) return;
      g.textAlign = 'center';
      g.fillStyle = '#9aa8b8';
      g.font = '600 26px system-ui, sans-serif';
      g.fillText('SKY TIME', w * 0.27, 52);
      g.fillText('OSTREVANE', w * 0.73, 52);
      g.font = '700 74px ui-monospace, monospace';
      g.fillStyle = '#f0f4f8';
      g.fillText(hhmm(scheduleHour(t, 'sky')), w * 0.27, 140);
      g.fillStyle = '#f2d9a0';
      g.fillText(hhmm(scheduleHour(t, 'ostrevane')), w * 0.73, 140);
      g.fillStyle = '#6a7480';
      g.font = '22px system-ui, sans-serif';
      g.fillText('The sun is not on your schedule.', w / 2, 184);
    });
    P.onUpdate((dt, t) => face.redraw(Math.floor(t * 60) / 60));
    const [bx, bz] = at(th, wallR + 0.08);
    P.add(box(4.5, 2.0, 0.1), { position: [bx, 3.6, bz], rotationY: -th, color: brass });
  }
  // Lamps along the inner wall (lit at night), and a long bench of planters.
  const lampSpots = [];
  for (let i = -8; i <= 8; i++) {
    const th = (i / 8.5) * th0;
    const [x, z] = at(th, wallR + 0.25);
    lampSpots.push([x, z, th]);
    P.add(box(0.5, 0.9, 0.3), { position: [x, 3.2, z], rotationY: -th, color: '#2a2c30' });
  }
  const lampMat = P.own(new THREE.MeshBasicMaterial({ color: '#ffe0b0' }));
  const lamps = new THREE.InstancedMesh(P.own(new THREE.BoxGeometry(0.42, 0.7, 0.1)), lampMat, lampSpots.length);
  const dummy = new THREE.Object3D();
  lampSpots.forEach(([x, z, th], i) => {
    const [lx, lz] = at(th, wallR + 0.42);
    dummy.position.set(lx, 3.65, lz);
    dummy.rotation.set(0, -th, 0);
    dummy.updateMatrix();
    lamps.setMatrixAt(i, dummy.matrix);
  });
  P.own(lamps);
  P.group.add(lamps);

  // --- Near the window: the telescope, the plaque, benches -------------------------------------------------
  {
    const th = -0.1;
    const [x, z] = at(th, Rg - 1.1);
    P.cyl(x, 0, z, 0.08, 0.14, 1.25, '#3a3c40', 8);
    P.add(box(0.5, 0.32, 0.7), { position: [x, 1.25, z], rotation: [0.15, -th, 0], color: '#4a6a8a' });
    P.add(cylinder(0.12, 0.12, 0.3, 8), { position: [x, 1.4, z], rotation: [Math.PI / 2, -th, 0], color: '#2a2c30' });
    P.block(x - 0.3, z - 0.3, x + 0.3, z + 0.3);
    const [sx, sz] = at(th, Rg - 1.55);
    P.sign('TELESCOPE · 0.5 CR · 2 MINUTES', sx, 0.9, sz, inward(th), 0.14, { bg: '#202428', ink: '#e0ecf8', double: true });
    const [ax, az] = at(th, Rg - 2.4);
    P.anchor('telescope', ax, az, outward(th), 1.6);
    P.lane({ id: 'telescope', kind: 'queue', points: [[ax, az], at(th + 0.008, Rg - 3.6), at(th + 0.016, Rg - 4.6), at(th + 0.03, Rg - 5.2)], width: 0.4, slots: 5 });
  }
  {
    const th = 0.06;
    const [x, z] = at(th, Rg - 2.8);
    P.solid(x, 0, z, 0.9, 1.0, 0.6, '#4a4c50');
    P.add(box(0.95, 0.06, 0.7), { position: [x, 1.0, z], rotationY: -th, color: brass });
    const plaque = P.canvasSign(256, 160, 0.82, x, 1.08, z, inward(th), (g, w, h) => {
      g.fillStyle = '#8a7448';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a2014';
      g.font = '600 20px Georgia, serif';
      g.textAlign = 'center';
      g.fillText('SENNET SPIRE · LEVEL −3', w / 2, 34);
      g.font = '16px Georgia, serif';
      g.fillText('The domes you see roof some', w / 2, 70);
      g.fillText('three hundred sectors.', w / 2, 92);
      g.fillText('The horizon is 27 km away.', w / 2, 120);
      g.fillText('The Palatine Reach is not.', w / 2, 142);
    }).mesh;
    plaque.rotation.order = 'YXZ';
    plaque.rotation.x = -0.5;
    const [ax, az] = at(th, Rg - 4.2);
    P.anchor('plaque', ax, az, outward(th), 1.6);
  }
  // A sign on a mullion, pointing to the glint.
  {
    const th = -0.21;
    const [x, z] = at(th, Rg - 0.35);
    P.sign('THE PALATINE REACH · 3,140 KM →', x, 2.6, z, inward(th), 0.26, { bg: '#202428', ink: '#f2d9a0', double: true });
  }
  // Benches facing the window, in three groups.
  const benchSeats = [];
  for (const th of [-0.28, -0.2, 0.0, 0.12, 0.26, 0.34]) {
    const [x, z] = at(th, Rg - 5.6);
    bench(P, x, z, 3.6, outward(th), { seat: '#5a5a5e', frame: '#2a2c30', back: false });
    benchSeats.push(...seats(x, z, 3.6, outward(th)));
  }
  {
    const th = 0.0;
    const [ax, az] = at(th, Rg - 6.7);
    P.anchor('bench', ax, az, outward(th), 1.7);
  }
  P.lane({ id: 'sitters', kind: 'loiter', points: benchSeats.filter((_, i) => i % 3 !== 1), width: 0.3, weight: 0.8, seated: true });
  // Planters with small trees, a rare luxury, along the inner side.
  const tree = shapeGeometry((add) => {
    add(box(1.4, 0.7, 1.4), { position: [0, 0, 0], color: '#3a3c40' });
    add(cylinder(0.08, 0.12, 1.6, 6), { position: [0, 0.7, 0], color: '#5a4a3a' });
    add(new THREE.IcosahedronGeometry(0.9, 0), { position: [0, 2.6, 0], scale: [1, 0.85, 1], color: '#4a7a44' });
    add(new THREE.IcosahedronGeometry(0.6, 0), { position: [0.4, 2.2, 0.3], color: '#5a8a4a' });
  });
  const trees = instanced(P, tree, 12);
  for (const th of [-0.32, -0.12, 0.1, 0.3]) {
    const [x, z] = at(th, wallR + 1.6);
    trees.push(x, 0, z, r() * 3);
    P.block(x - 0.75, z - 0.75, x + 0.75, z + 0.75);
  }
  trees.commit();

  // --- Walk: overlapping squares along the arc's midline ---------------------------------------------------
  const mid = Rg - depth / 2;
  for (let s = -galleryLength / 2 + 3; s <= galleryLength / 2 - 3; s += 3) {
    const th = s / Rg;
    const [x, z] = at(th, mid);
    const h = 3.6;
    P.walk(x - h, z - h, x + h, z + h);
  }
  // The window line itself is a wall: keep the body off the sill.
  // (The squares reach Rg − 6 ± 3.6√2 ≈ Rg − 0.9 at their corners, inside the sill.)

  // --- Lanes ------------------------------------------------------------------------------------------------
  const arcLane = (rho, from, to, n = 24) => Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n, rho));
  P.lane({ id: 'promenade', kind: 'flow', points: arcLane(Rg - 7.5, liftTh, -th0 * 0.9), width: 2.4, weight: 1 });
  P.lane({ id: 'window', kind: 'flow', points: arcLane(Rg - 3.4, -th0 * 0.9, th0 * 0.9), width: 1.4, weight: 0.6 });
  const leaners = [];
  for (let i = 0; i < 14; i++) leaners.push(at((r() - 0.5) * 2 * th0 * 0.9, Rg - 1.0));
  P.lane({ id: 'leaners', kind: 'loiter', points: leaners, width: 0.3, weight: 0.8, facing: 'out' });

  // --- Weather near the glass: snow or rain drifting past outside ---------------------------------------------
  const FLAKES = q(320);
  const flakes = softPoints(P, FLAKES, { color: '#f0f4ff', opacity: 0.9, fadeFrom: 40, fadeTo: 90 });
  const fv = new Float32Array(FLAKES);
  const spawnFlake = (i, top) => {
    const th = (r() - 0.5) * 2 * th0;
    const [x, z] = at(th, Rg + 2 + r() * 40);
    flakes.pos[i * 3] = x;
    flakes.pos[i * 3 + 1] = top ? 40 + r() * 10 : -20 + r() * 60;
    flakes.pos[i * 3 + 2] = z;
    fv[i] = 0.6 + r() * 0.8;
  };
  for (let i = 0; i < FLAKES; i++) spawnFlake(i, false);

  // --- Light: the gallery takes the sky's light, and its lamps come on as the sun goes ------------------------
  const sunLight = P.light('#fff4e0', 0, 400, 0, 200, -300, 0);
  P.onUpdate((dt, t, phase, clock) => {
    field.update(t, dt, clock);
    const s = field.state;
    const w = field.weather;
    glassUniforms.uTime.value = clock;
    glassUniforms.uRain.value = w.rain;
    if (sunLight && s.sunDir) {
      sunLight.position.set(C[0] + s.sunDir.x * 400, s.sunDir.y * 400, C[1] + s.sunDir.z * 400);
      sunLight.color.copy(s.sunColor);
      sunLight.intensity = Math.max(0, s.sunDir.y) * 2.2;
    }
    lampMat.color.setRGB(1, 0.88, 0.7).multiplyScalar(0.2 + (s.night ?? 0) * 1.4);
    // Snow drifts; rain is on the glass instead.
    const snowing = w.snow > 0;
    flakes.points.visible = snowing;
    if (snowing) {
      for (let i = 0; i < FLAKES; i++) {
        flakes.pos[i * 3 + 1] -= fv[i] * dt;
        flakes.pos[i * 3] += Math.sin(clock * 0.7 + i) * dt * 0.6;
        if (flakes.pos[i * 3 + 1] < -20) spawnFlake(i, true);
        flakes.size[i] = 0.12;
        flakes.alpha[i] = 0.9;
      }
      flakes.commit();
    }
  });

  // The hemisphere and the haze follow the real sky, not the sector's panels (after lighting.js has run).
  let hemiRef = null;
  const [vx, vz] = at(0.02, Rg - 9);
  const view = P.finish({
    hemi: ['#c8d8f0', '#4a4c50'],
    hemiScale: 1.2,
    fog: { color: '#a8b8c8', density: 0.0012, phaseMix: 0 },
    background: false,
    far: RENDER.overlookFar ?? 80000,
    ceilingY: 22,
    camera: { min: 1.6, max: 7, minPitch: -80, maxPitch: 85 },
    vantage: { pos: [vx, 5.5, vz], look: [C[0] + Math.sin(-0.15) * 20000, -eye - 400, C[1] - Math.cos(-0.15) * 20000] },
    onLight(light) {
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
