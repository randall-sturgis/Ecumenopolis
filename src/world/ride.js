// Owner: P6 — the ride scenes (§7.4.5, §4 "express and lift rides"). While game.mode === 'riding' and `active` is
// true, main.js draws this scene and camera instead of the place.
//
//   express  seated in an enclosed Ring Line car, free look in a ±120° cone. A conveyor pool of 40 tunnel
//            segments recycled at 60 m/s; cross-corridors flash past every 3–5 s with their own palette; station
//            platforms you cannot get off at; an opposing car with a Doppler whoosh; an odometer. On the
//            Kessendine route the Great Hollow opens for 6 s: a 3 km atrium of layered impostor planes of light.
//   lift     an open gravitic disc in a light well (or the spire shaft, or the freight cage), the camera orbiting
//            it while the levels pass.
//   montage  habit travel: quick cuts through each leg of a known route, with the legs captioned.
//
// The ride's timeline follows the sim's busy action (progress = how far the trip's minutes have run), so a card that
// pauses the sim also holds the ride; the ride fades to black just before the sim arrives.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAMERA, RENDER, TIME } from '../config.js';
import { clamp, lerp } from '../core/math.js';
import { makeRng, seedFrom } from '../core/rng.js';
import { PLACES } from '../data/places.js';
import { RING_STOPS, SECTORS } from '../data/sectors.js';
import * as M from './kit/materials.js';
import { createCrowdMaterial, crowdInstancedGeometry, paintCrowdInstance, buildPerson, CROWD_POSE } from './human.js';
import { makeCar } from './builders/station.js';

const SEG = 12; // tunnel segment length (m)
const KM_PER_MINUTE = 0.55; // the odometer's notion of distance (flavour)
const DEG = Math.PI / 180;
const CONE = (CAMERA.rideConeDeg ?? 120) * DEG;

// Tunnel frame (camera's car fixed at the origin, the world streaming toward +z):
const TUN = { left: -3.4, right: 7.0, floor: -0.45, roof: 4.8, oppX: 3.7 };

// --- Geometry helpers ------------------------------------------------------------------------------------

function colored(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
  return g;
}

/** A box between two corners [x0,y0,z0]–[x1,y1,z1], vertex-coloured. */
function slab(x0, y0, z0, x1, y1, z1, color) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return colored(g, color);
}

function merged(parts) {
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return g;
}

/** One tunnel segment variant (spanning z −SEG/2 … SEG/2): 'solid', 'openL' (no left wall) or 'bridge'. */
function segmentGeometry(variant) {
  const h = SEG / 2;
  const { left, right, floor, roof, oppX } = TUN;
  const p = [];
  p.push(slab(left - 0.5, floor - 0.6, -h, right + 0.5, floor, h, variant === 'bridge' ? '#3a3834' : '#2a2824'));
  for (const tx of [0, oppX]) {
    p.push(slab(tx - 1.0 - 0.07, floor, -h, tx - 1.0 + 0.07, floor + 0.16, h, '#8a8478'));
    p.push(slab(tx + 1.0 - 0.07, floor, -h, tx + 1.0 + 0.07, floor + 0.16, h, '#8a8478'));
    for (let z = -h + 1; z < h; z += 2) p.push(slab(tx - 1.3, floor, z - 0.12, tx + 1.3, floor + 0.08, z + 0.12, '#3e3830'));
  }
  if (variant === 'bridge') {
    for (const x of [left - 0.3, right + 0.3]) {
      p.push(slab(x - 0.05, floor, -h, x + 0.05, floor + 1.1, h, '#6a675f'));
      p.push(slab(x - 0.08, floor + 1.05, -h, x + 0.08, floor + 1.15, h, '#c98a3a'));
    }
    p.push(slab(left - 0.5, floor - 6, -0.4, right + 0.5, floor - 0.6, 0.4, '#2e2c28')); // the girder under the deck
    return merged(p);
  }
  if (variant !== 'openL') p.push(slab(left - 0.4, floor, -h, left, roof, h, '#3e3a34'));
  else {
    p.push(slab(left - 0.4, floor, h - 0.8, left, roof, h, '#4a463e')); // a pier at the segment end
    p.push(slab(left - 0.4, roof - 0.8, -h, left, roof, h, '#3e3a34')); // lintel
  }
  p.push(slab(right, floor, -h, right + 0.4, roof, h, '#3e3a34'));
  p.push(slab(left - 0.4, roof, -h, right + 0.4, roof + 0.4, h, '#26241f'));
  // The rib, cables and a ledge.
  p.push(slab(left, roof - 0.35, -0.3, right, roof, 0.3, '#4e4a42'));
  p.push(slab(right - 0.3, floor, -0.3, right, roof, 0.3, '#4e4a42'));
  if (variant !== 'openL') p.push(slab(left, floor, -0.3, left + 0.3, roof, 0.3, '#4e4a42'));
  p.push(slab(right - 0.25, 2.2, -h, right, 2.35, h, '#1e1c1a'));
  p.push(slab(right - 0.2, 2.6, -h, right, 2.7, h, '#2a2622'));
  return merged(p);
}

function segmentLamps(variant) {
  const p = [];
  if (variant === 'bridge') {
    p.push(slab(TUN.left - 0.4, TUN.floor + 1.0, -0.15, TUN.left - 0.2, TUN.floor + 1.2, 0.15, '#ffd9a0'));
    p.push(slab(TUN.right + 0.2, TUN.floor + 1.0, -0.15, TUN.right + 0.4, TUN.floor + 1.2, 0.15, '#ffd9a0'));
    return merged(p);
  }
  p.push(slab(TUN.right - 0.12, 1.5, -0.5, TUN.right - 0.02, 1.62, 0.5, '#ffd9a0'));
  p.push(slab(TUN.right - 0.1, 3.4, -2.2, TUN.right - 0.02, 3.44, 2.2, '#7a6a50'));
  if (variant !== 'openL') {
    p.push(slab(TUN.left + 0.02, 1.45, -0.6, TUN.left + 0.12, 1.6, 0.6, '#ffd9a0'));
    p.push(slab(TUN.left + 0.02, 0.9, -SEG / 2, TUN.left + 0.06, 0.94, SEG / 2, '#5a4a36'));
    p.push(slab(TUN.left + 0.02, 2.6, -1.0, TUN.left + 0.08, 2.75, 1.0, '#9fd8d0'));
  }
  p.push(slab(1.2, TUN.roof - 0.42, -1.6, 1.8, TUN.roof - 0.36, 1.6, '#ffe8c0'));
  return merged(p);
}

/** A canvas of a station's name board. */
function stationSign(name, sub) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const g = canvas.getContext('2d');
  g.fillStyle = '#16140f';
  g.fillRect(0, 0, 1024, 192);
  g.strokeStyle = '#c98a3a';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 1016, 184);
  const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  g.fillStyle = '#f2d9a0';
  g.font = `600 72px ${sans}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let text = name.toUpperCase();
  while (g.measureText(text).width > 980 && text.length > 4) text = text.slice(0, -1);
  g.fillText(text, 512, 78);
  g.fillStyle = '#b8a070';
  g.font = `30px ${sans}`;
  g.fillText(sub, 512, 150);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A canvas of a distant wall of lit windows, for the Great Hollow's layers. */
function hollowLayerTexture(seed, { warm = '#ffd9a0', cool = '#cfe0ff', density = 0.4, rows = 90, cols = 240, towers = 9 } = {}) {
  const r = makeRng(seed);
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 768;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 2048, 768);
  const cw = 2048 / cols;
  const ch = 768 / rows;
  // Towers and gaps: columns of facade with dark slots between them.
  const gaps = [];
  for (let i = 0; i < towers; i++) gaps.push([r() * 2048, 20 + r() * 90]);
  for (let row = 0; row < rows; row++) {
    const levelLit = r() < 0.85 ? density * (0.5 + r()) : density * 0.15;
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      if (gaps.some(([gx, gw]) => x > gx && x < gx + gw)) continue;
      if (r() > levelLit) continue;
      g.fillStyle = r() < 0.72 ? warm : cool;
      g.globalAlpha = 0.35 + r() * 0.65;
      g.fillRect(x + cw * 0.2, row * ch + ch * 0.25, cw * 0.55, ch * 0.45);
    }
  }
  // Bridges spanning the void: bright dotted lines.
  g.globalAlpha = 0.9;
  for (let i = 0; i < 7; i++) {
    const y = 60 + r() * 640;
    g.fillStyle = '#ffe8c0';
    for (let x = 0; x < 2048; x += 6) if (r() < 0.6) g.fillRect(x, y, 3, 2);
  }
  // Lift columns: soft vertical glows.
  for (let i = 0; i < 5; i++) {
    const x = r() * 2048;
    const grad = g.createLinearGradient(x - 10, 0, x + 10, 0);
    grad.addColorStop(0, 'rgba(120,170,255,0)');
    grad.addColorStop(0.5, 'rgba(120,170,255,0.5)');
    grad.addColorStop(1, 'rgba(120,170,255,0)');
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(x - 10, 0, 20, 768);
  }
  g.globalAlpha = 1;
  // Fade toward the top (the panels' glare) and the bottom (the depths): it reads as a void, not a wall.
  const fadeV = g.createLinearGradient(0, 0, 0, 768);
  fadeV.addColorStop(0, 'rgba(0,0,0,1)');
  fadeV.addColorStop(0.18, 'rgba(0,0,0,0.15)');
  fadeV.addColorStop(0.55, 'rgba(0,0,0,0)');
  fadeV.addColorStop(0.85, 'rgba(0,0,0,0.55)');
  fadeV.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fadeV;
  g.fillRect(0, 0, 2048, 768);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

// --- The ride scene ---------------------------------------------------------------------------------------

/**
 * The expressway and lift ride scenes (§7.4.5). It owns its own scene and camera; main.js renders those
 * instead of the place while game.mode === 'riding' and `active` is true.
 */
export class RideScene {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050505');
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov ?? 62, innerWidth / innerHeight, 0.1, 6000);
    this.active = false; // true while the ride scene, not the place, should be drawn
    this.kind = null; // 'express' | 'lift' | 'montage'
    this.express = null; // built on first use
    this.lift = null;
    this.look = { yaw: 0, pitch: 0, lastInput: -10 };
    this.elapsed = 0;
    this.seconds = 1;
    this.resolve = null;
    this.fading = false;
    this.skippable = false;
    this.skipping = false;
    this.hud = null;
    this.#bindInput();
  }

  // --- Public -----------------------------------------------------------------------------------

  /**
   * Play a ride. Resolves when it is over (or skipped).
   * { from, to, exit, seconds, hollow, mode: 'express'|'lift'|'freight'|'montage', skippable, legs, fromLevel, toLevel }
   */
  play({ from, to, exit, seconds, hollow = false, mode, skippable = false, legs = null, fromLevel, toLevel } = {}) {
    this.finish(); // never two at once
    mode ??= exit?.mode ?? 'express';
    this.mode = mode;
    this.kind = mode === 'montage' ? 'montage' : mode === 'express' ? 'express' : 'lift';
    this.from = from;
    this.to = to;
    this.exit = exit;
    this.seconds = Math.max(0.5, seconds ?? TIME.rideSeconds?.[mode] ?? 10);
    this.elapsed = 0;
    this.fading = false;
    this.skippable = skippable;
    this.skipping = false;
    this.hollow = Boolean(hollow);
    this.look = { yaw: 0, pitch: 0, lastInput: -10 };
    this.busyAt = this.game.sim?.busy ? { startH: this.game.sim.busy.startH, untilH: this.game.sim.busy.untilH } : null;
    this.rng = makeRng(seedFrom(`${from}>${to}:${Math.floor((this.game.sim?.t ?? 0) * 60)}`));
    for (const child of [...this.scene.children]) this.scene.remove(child);
    if (this.kind === 'express') this.#startExpress();
    else if (this.kind === 'lift') this.#startLift(fromLevel ?? PLACES[from]?.level ?? -60, toLevel ?? PLACES[to]?.level ?? -60, mode);
    else this.#startMontage(legs ?? []);
    this.active = true;
    this.#showHud(true);
    this.update(0);
    return new Promise((resolve) => {
      this.resolve = resolve;
    });
  }

  /** Stop drawing the ride (the place is about to show). Resolves play(). */
  finish() {
    if (!this.active && !this.resolve) return;
    this.active = false;
    this.#showHud(false);
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.();
  }

  /** Skip the rest of this ride (E, after the first ride of a route). */
  skip() {
    if (!this.active || this.skipping) return;
    if (!this.skippable) {
      this.#flash('First time on this route. You watch it all.');
      return;
    }
    this.skipping = true;
    this.fading = true;
    const { game } = this;
    game.ui?.fadeOut(0.25).then(() => {
      // Let the sim run out the rest of the trip at once; arrival follows next frame.
      if (game.sim?.busy) game.driver.rateOverride = 1e6;
    });
  }

  /** Real seconds left, from the sim's busy action. */
  get remaining() {
    const state = this.game.sim;
    const busy = state?.busy;
    const rate = this.game.driver?.rateOverride;
    if (busy && rate && rate < 1e5) return Math.max(0, (busy.untilH - state.t) / (rate * (this.game.timeScale || 1)));
    return Math.max(0, this.seconds - this.elapsed);
  }

  /** 0 → 1 through the trip (the sim's progress through the busy action when there is one). */
  get progress() {
    const state = this.game.sim;
    const busy = state?.busy;
    if (busy && this.busyAt && busy.untilH > busy.startH) return clamp((state.t - busy.startH) / (busy.untilH - busy.startH));
    return clamp(this.elapsed / this.seconds);
  }

  /** Called each frame while riding. */
  update(dt) {
    if (!this.active) return;
    dt = Math.min(dt, 0.1);
    const paused = Boolean(this.game.sim?.pendingCard);
    if (!paused) this.elapsed += dt;
    const p = this.progress;
    if (this.kind === 'express') this.#updateExpress(dt, p);
    else if (this.kind === 'lift') this.#updateLift(dt, p);
    else this.#updateMontage(dt, p);
    this.#updateHud(p);
    // Fade out just before the sim arrives, so the cut to the place is hidden.
    if (!this.fading && !paused && this.remaining < 0.45 && p > 0.5) {
      this.fading = true;
      this.game.ui?.fadeOut(0.4);
    }
    // Safety: if the sim has no busy trip (or it vanished), end on our own clock.
    if (!this.game.sim?.busy && this.elapsed > this.seconds + 1.5) this.finish();
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  // --- Input: free look while seated ----------------------------------------------------------------

  #bindInput() {
    const canvas = this.game.canvas;
    if (!canvas?.addEventListener) return;
    let dragging = false;
    canvas.addEventListener('pointerdown', () => {
      dragging = true;
    });
    addEventListener('pointerup', () => {
      dragging = false;
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!dragging || !this.active) return;
      this.#lookBy(event.movementX, event.movementY);
    });
  }

  #lookBy(dx, dy) {
    this.look.yaw = clamp(this.look.yaw - dx * 0.0042, -CONE, CONE);
    this.look.pitch = clamp(this.look.pitch - dy * 0.0035, -0.6, 0.7);
    this.look.lastInput = this.elapsed;
  }

  #keysLook(dt) {
    const held = this.game.input?.held;
    if (!held) return;
    const x = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0);
    const y = (held.has('ArrowDown') ? 1 : 0) - (held.has('ArrowUp') ? 1 : 0);
    if (x || y) this.#lookBy(x * 260 * dt, y * 260 * dt);
  }

  // =================================================================================================
  // Express
  // =================================================================================================

  #buildExpress() {
    const E = { group: new THREE.Group() };
    const lit = M.vertexLambert();
    E.variants = {};
    for (const v of ['solid', 'openL', 'bridge']) {
      const mesh = new THREE.InstancedMesh(segmentGeometry(v), lit, 40);
      mesh.frustumCulled = false;
      mesh.count = 0;
      const lamps = new THREE.InstancedMesh(segmentLamps(v), M.vertexGlow ? M.vertexGlow({ fogResist: 0.5 }) : M.emissive('#ffd9a0'), 40);
      lamps.frustumCulled = false;
      lamps.count = 0;
      E.variants[v] = { mesh, lamps };
      E.group.add(mesh, lamps);
    }
    E.segments = Array.from({ length: RENDER.ride?.tunnelSegments ?? 40 }, (_, i) => ({ z: -i * SEG + SEG }));

    // Cross-corridors: a long lit street running off to the left, three in the pool.
    E.crosses = [];
    for (let i = 0; i < 3; i++) {
      const parts = [
        slab(-300, TUN.floor - 0.3, -4, TUN.left - 0.4, TUN.floor, 4, '#3a3630'),
        slab(-300, TUN.floor, -4.4, TUN.left - 0.4, 9, -4, '#4a453c'),
        slab(-300, TUN.floor, 4, TUN.left - 0.4, 9, 4.4, '#4a453c'),
        slab(-300, 9, -4.4, TUN.left - 0.4, 9.4, 4.4, '#2a2722'),
      ];
      const shell = new THREE.Mesh(merged(parts), lit);
      const glowParts = [];
      for (let x = TUN.left - 6; x > -300; x -= 9) {
        glowParts.push(slab(x - 3, 0.2, -4.0, x, 2.4, -3.9, '#ffffff'));
        glowParts.push(slab(x - 6, 0.2, 3.9, x - 3, 2.4, 4.0, '#ffffff'));
        glowParts.push(slab(x - 2.5, 8.7, -0.3, x, 8.8, 0.3, '#ffffff'));
      }
      const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: '#ffd9a0' });
      const glows = new THREE.Mesh(merged(glowParts), glowMat);
      const end = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      end.position.set(-280, 4, 0);
      end.rotation.y = Math.PI / 2;
      const cross = new THREE.Group();
      cross.add(shell, glows, end);
      cross.visible = false;
      E.group.add(cross);
      E.crosses.push({ group: cross, glowMat, endMat: end.material, z: 0, active: false });
    }

    // Station platforms you pass without stopping (and the one you stop at).
    E.stations = [];
    for (let i = 0; i < 3; i++) {
      const parts = [
        slab(-9, TUN.floor, -30, TUN.left - 0.2, 0, 30, '#5a564e'),
        slab(TUN.left - 1.0, 0, -30, TUN.left - 0.2, 0.01, 30, '#c9a23a'),
        slab(-9.4, TUN.floor, -32, -9, 6, 32, '#5d5850'),
        slab(-9.4, 6, -32, TUN.left, 6.4, 32, '#3e3a34'),
        ...[-24, -12, 0, 12, 24].map((z) => slab(-6.4, 0, z - 0.3, -5.8, 6, z + 0.3, '#4a463e')),
      ];
      const shell = new THREE.Mesh(merged(parts), lit);
      const glowParts = [];
      for (let z = -28; z < 28; z += 6) glowParts.push(slab(-8.9, 4.6, z, -8.85, 5.4, z + 4, '#ffffff'));
      glowParts.push(slab(-8, 5.8, -30, -4, 5.9, 30, '#ffffff'));
      const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: '#ffe2b0' });
      const glows = new THREE.Mesh(merged(glowParts), glowMat);
      const signMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      const signs = [];
      for (const z of [-15, 15]) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 1.22), signMat);
        sign.position.set(-8.85, 3.2, z);
        sign.rotation.y = Math.PI / 2;
        signs.push(sign);
      }
      const station = new THREE.Group();
      station.add(shell, glows, ...signs);
      station.visible = false;
      E.group.add(station);
      E.stations.push({ group: station, signMat, glowMat, z: 0, active: false, name: '' });
    }

    // People on the platforms and in the corridor mouths (static poses, riding with their feature).
    E.crowdMat = createCrowdMaterial();
    E.people = new THREE.InstancedMesh(crowdInstancedGeometry(160), E.crowdMat, 160);
    E.people.frustumCulled = false;
    E.people.count = 0;
    E.people.setColorAt(0, new THREE.Color('#888'));
    for (let i = 0; i < 160; i++) paintCrowdInstance(E.people, i, `ride:${i}`, M.palette('ostrevane'));
    E.group.add(E.people);

    // The opposing car on the other track.
    E.oppOwned = [];
    E.opposing = makeCar({ length: 60, width: 3.0, height: 3.2, body: '#4e5256', band: '#a83a2a', windows: '#ffe2b0', doorEvery: 9 }, M, E.oppOwned);
    E.opposing.position.set(TUN.oppX, TUN.floor + 0.1, -2000);
    E.opposing.visible = false;
    E.group.add(E.opposing);

    // The car you are sitting in.
    E.car = this.#buildCarInterior();
    E.group.add(E.car.group);

    // The Great Hollow: layered impostor planes of light, out past the bridge, on both sides.
    E.hollow = new THREE.Group();
    E.hollow.visible = false;
    E.hollowLayers = [];
    const layers = [
      { d: 90, h: 220, k: 0.55, seed: 3, density: 0.12 },
      { d: 260, h: 640, k: 0.6, seed: 5, density: 0.2 },
      { d: 560, h: 1300, k: 0.55, seed: 7, density: 0.26 },
      { d: 1100, h: 2400, k: 0.5, seed: 11, density: 0.32 },
      { d: 2000, h: 3900, k: 0.42, seed: 13, density: 0.38 },
      { d: 3000, h: 5600, k: 0.36, seed: 17, density: 0.42 },
    ];
    for (const side of [-1, 1]) {
      for (const L of layers) {
        const texture = hollowLayerTexture(L.seed + (side > 0 ? 50 : 0), { density: L.density, rows: 50 + Math.round(L.d / 30), cols: 140 + Math.round(L.d / 10), towers: 6 + Math.round(L.d / 400) });
        const width = Math.max(1600, L.d * 3);
        texture.repeat.set(width / 1600, 1);
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: new THREE.Color(L.k, L.k, L.k) });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, L.h), material);
        mesh.position.set(side * L.d, TUN.floor + L.h * 0.12, 0);
        mesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        E.hollow.add(mesh);
        E.hollowLayers.push({ mesh, material, base: L.k, d: L.d, side });
      }
    }
    // A haze wall behind it all, lit from above, and a shaft of panel light falling through the middle.
    const hazeMat = new THREE.MeshBasicMaterial({ color: '#2a3040', transparent: true, opacity: 0, fog: false, depthWrite: false });
    for (const side of [-1, 1]) {
      const haze = new THREE.Mesh(new THREE.PlaneGeometry(12000, 8000), hazeMat);
      haze.position.set(side * 3400, 0, 0);
      haze.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      haze.renderOrder = -1;
      E.hollow.add(haze);
    }
    E.hazeMat = hazeMat;
    const shaftMat = new THREE.MeshBasicMaterial({ color: '#ffe8c0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    for (const [x, w] of [[-600, 140], [-1500, 260], [900, 200]]) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w, 4000), shaftMat);
      shaft.position.set(x, 1200, -400);
      E.hollow.add(shaft);
    }
    E.shaftMat = shaftMat;
    E.group.add(E.hollow);

    E.hemi = new THREE.HemisphereLight('#fff0dc', '#4a4034', 1.5);
    E.group.add(E.hemi);
    E.fog = new THREE.FogExp2('#0c0b0a', 0.011);
    return E;
  }

  #buildCarInterior() {
    const group = new THREE.Group();
    const length = 22;
    const z0 = 5;
    const z1 = z0 - length;
    const w = 1.5;
    const camZ = -2.0; // your seat, by the left window
    const parts = [];
    parts.push(slab(-w, -0.15, z1, w, 0, z0, '#4a4036')); // floor
    parts.push(slab(-w, 2.5, z1, w, 2.65, z0, '#b8b0a0')); // ceiling
    parts.push(slab(-0.5, 0, z1, 0.5, 0.01, z0, '#6a5a44')); // aisle runner
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -w - 0.08 : w;
      const x1 = sx < 0 ? -w : w + 0.08;
      parts.push(slab(x0, 0, z1, x1, 0.78, z0, '#6a6255'));
      parts.push(slab(x0, 1.98, z1, x1, 2.5, z0, '#8a8274'));
      // Pillars between windows, the windows centred on your seat.
      for (let z = camZ + 1.15; z < z0; z += 2.3) parts.push(slab(x0, 0.78, z - 0.09, x1, 1.98, z + 0.09, '#5a5348'));
      for (let z = camZ - 1.15; z > z1; z -= 2.3) parts.push(slab(x0, 0.78, z - 0.09, x1, 1.98, z + 0.09, '#5a5348'));
      parts.push(slab(sx * (w - 0.02) - 0.05, 0.76, z1, sx * (w - 0.02) + 0.05, 0.8, z0, '#b0a68a')); // sill
      // Grab rail.
      parts.push(slab(sx * (w - 0.35) - 0.02, 2.05, z1, sx * (w - 0.35) + 0.02, 2.09, z0, '#c8bc9a'));
    }
    // End bulkheads with a door window.
    for (const [z, d] of [[z1, 1], [z0, -1]]) {
      parts.push(slab(-w, 0, z, -0.5, 2.5, z + d * 0.08, '#6a6255'));
      parts.push(slab(0.5, 0, z, w, 2.5, z + d * 0.08, '#6a6255'));
      parts.push(slab(-0.5, 2.0, z, 0.5, 2.5, z + d * 0.08, '#6a6255'));
    }
    // Seats: pairs facing forward on both sides of the aisle, one row level with you.
    const seats = [];
    for (let k = -8; k <= 6; k++) {
      const z = camZ + k * 1.15;
      if (z > z0 - 0.8 || z < z1 + 0.8) continue;
      for (const sx of [-1, 1]) {
        const xc = sx * 0.95;
        parts.push(slab(xc - 0.48, 0.38, z - 0.22, xc + 0.48, 0.46, z + 0.24, '#7a5236'));
        parts.push(slab(xc - 0.48, 0.46, z + 0.2, xc + 0.48, 0.92, z + 0.28, '#7a5236'));
        parts.push(slab(xc - 0.06, 0, z - 0.06, xc + 0.06, 0.38, z + 0.06, '#3a3632'));
        seats.push({ x: xc - 0.24, z }, { x: xc + 0.24, z });
      }
    }
    const shell = new THREE.Mesh(merged(parts), M.vertexLambert());
    group.add(shell);
    const lamps = new THREE.Mesh(merged([slab(-0.1, 2.47, z1 + 0.5, 0.1, 2.49, z0 - 0.5, '#d8c8a8'), slab(-0.4, 0.4, z1 + 0.09, 0.4, 1.9, z1 + 0.1, '#3a3022')]), new THREE.MeshBasicMaterial({ vertexColors: true }));
    group.add(lamps);
    const glow = new THREE.PointLight('#ffe2b8', 6, 14, 1.6);
    glow.position.set(0, 2.2, camZ - 2);
    group.add(glow);
    // Passengers.
    const mat = createCrowdMaterial();
    const people = new THREE.InstancedMesh(crowdInstancedGeometry(40), mat, 40);
    people.frustumCulled = false;
    people.setColorAt(0, new THREE.Color('#888'));
    group.add(people);
    return { group, seats, people, mat, camSeat: { x: -1.19, z: camZ } };
  }

  #startExpress() {
    if (!this.express) this.express = this.#buildExpress();
    const E = this.express;
    const rng = this.rng;
    this.scene.add(E.group);
    this.scene.fog = E.fog;
    this.scene.background = new THREE.Color('#0c0b0a');
    this.camera.far = 6000;
    this.camera.updateProjectionMatrix();
    E.speed = RENDER.ride?.speed ?? 60;
    E.time = 0;
    E.segments.forEach((s, i) => {
      s.z = SEG - i * SEG;
    });
    for (const c of E.crosses) {
      c.active = false;
      c.group.visible = false;
    }
    for (const s of E.stations) {
      s.active = false;
      s.group.visible = false;
    }
    E.hollow.visible = false;
    E.hollowState = null;
    E.car.group.visible = true;
    for (const V of Object.values(E.variants)) {
      V.mesh.visible = true;
      V.lamps.visible = true;
    }
    // Passengers: fill some seats (the camera's seat stays empty), a couple standing.
    const { seats, people, camSeat } = E.car;
    const dummy = new THREE.Object3D();
    const anim = people.geometry.attributes.aAnim;
    let n = 0;
    for (const seat of seats) {
      if (Math.hypot(seat.x - camSeat.x, seat.z - camSeat.z) < 0.3) continue;
      if (Math.abs(seat.x - camSeat.x) < 0.3 && seat.z < camSeat.z && seat.z > camSeat.z - 1.5) continue; // keep the view ahead clear
      if (rng() > 0.55 || n >= 34) continue;
      dummy.position.set(seat.x, 0, seat.z + 0.05);
      dummy.rotation.set(0, Math.PI, 0);
      dummy.updateMatrix();
      people.setMatrixAt(n, dummy.matrix);
      anim.setXYZW(n, 0, 0, CROWD_POSE.sit, rng());
      paintCrowdInstance(people, n, `pass:${Math.floor(rng() * 1e6)}`, M.palette(rng() < 0.2 ? 'kessendine' : 'ostrevane'));
      n++;
    }
    for (let i = 0; i < 2 + Math.floor(rng() * 3); i++) {
      dummy.position.set((rng() - 0.5) * 0.4, 0, -6 - rng() * 10);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      people.setMatrixAt(n, dummy.matrix);
      anim.setXYZW(n, 0, 0, CROWD_POSE.hold, rng());
      paintCrowdInstance(people, n, `stand:${Math.floor(rng() * 1e6)}`, M.palette('ostrevane'));
      n++;
    }
    people.count = n;
    people.instanceMatrix.needsUpdate = true;
    anim.needsUpdate = true;
    if (people.instanceColor) people.instanceColor.needsUpdate = true;
    people.geometry.attributes.aLegs.needsUpdate = true;
    people.geometry.attributes.aSkin.needsUpdate = true;

    // The timeline of things passing: stations not stopped at, cross corridors, the opposing car, the Hollow.
    const stopOf = (placeId) => RING_STOPS.find((s) => s.placeId === placeId)?.stop ?? 1;
    const a = stopOf(this.from);
    const b = stopOf(this.to);
    const between = [];
    const step = b > a ? 1 : -1;
    const ring = RING_STOPS.length || 1;
    if (a !== b) for (let s = a + step; s !== b && between.length < 6; s += step) between.push(RING_STOPS[(((s - 1) % ring) + ring) % ring]);
    const halts = [];
    for (const s of between.filter(Boolean)) halts.push({ name: s.name, sub: s.placeId ? `RING LINE · STOP ${s.stop} · THE EXPRESS DOES NOT STOP` : `STOP ${s.stop} · ${s.note ?? ''} · THE EXPRESS DOES NOT STOP` });
    while (halts.length < 2) {
      const name = `${SECTORS[Math.floor(rng() * SECTORS.length)]} Local`;
      halts.push({ name, sub: 'LOCAL HALT · SHUTTLE ONLY · THE EXPRESS DOES NOT STOP' });
    }
    E.events = [];
    const S = this.seconds;
    halts.forEach((h, i) => E.events.push({ at: (0.18 + (0.62 * (i + 0.5)) / halts.length), kind: 'station', ...h }));
    const [c0, c1] = RENDER.ride?.crossEverySeconds ?? [3, 5];
    for (let t = c0 * 0.6; t < S * 0.84; t += c0 + rng() * (c1 - c0)) E.events.push({ at: t / S, kind: 'cross', palette: ['#ffd9a0', '#9fd8d0', '#ff9ac8', '#e8f0ff', '#ffb070', '#b8e890'][Math.floor(rng() * 6)] });
    E.events.push({ at: 0.32 + rng() * 0.08, kind: 'opposing' });
    if (S > 14) E.events.push({ at: 0.68 + rng() * 0.08, kind: 'opposing' });
    if (this.hollow) {
      const hollowS = RENDER.ride?.hollowSeconds ?? 6;
      const at = 0.42;
      E.events = E.events.filter((e) => e.kind !== 'cross' || e.at < at - 0.06 || e.at > at + (hollowS + 1.5) / S);
      E.events = E.events.filter((e) => e.kind !== 'station' || Math.abs(e.at - at) > (hollowS + 2) / S);
      E.events.push({ at, kind: 'hollow', seconds: hollowS });
    }
    E.events.sort((x, y) => x.at - y.at);
    E.lead = (E.speed * 4.5) / S; // spawn features this far ahead (in progress units) so they arrive on time
    E.dest = null;
    E.odo = 0;
  }

  /** Speed profile: full speed, then a braking run into the destination platform over the last 14%. */
  #speedAt(p) {
    const V = this.express.speed;
    if (p < 0.86) return V;
    return lerp(V, V * 0.04, clamp((p - 0.86) / 0.14));
  }

  /** Metres still to run from progress p to the end, under the speed profile. */
  #distanceLeft(p) {
    const S = this.seconds;
    let d = 0;
    const steps = 24;
    for (let i = 0; i < steps; i++) {
      const q = p + ((1 - p) * (i + 0.5)) / steps;
      d += this.#speedAt(q) * ((1 - p) * S) / steps;
    }
    return d;
  }

  #updateExpress(dt, p) {
    const E = this.express;
    const paused = Boolean(this.game.sim?.pendingCard);
    const v = paused ? this.#speedAt(p) * 0.6 : this.#speedAt(p);
    const dz = v * dt;
    E.time += dt;
    E.odo = p;

    // Fire scheduled things whose spawn time has come (they appear far ahead and travel to you).
    for (const ev of E.events) {
      if (ev.done) continue;
      const travel = ev.kind === 'opposing' ? 0 : 4.5; // seconds from spawn to reaching the camera
      if (p * this.seconds < ev.at * this.seconds - travel) continue;
      ev.done = true;
      const ahead = -v * travel;
      if (ev.kind === 'cross') {
        const c = E.crosses.find((x) => !x.active);
        if (c) {
          Object.assign(c, { active: true, z: ahead });
          c.glowMat.color.set(ev.palette);
          c.endMat.color.set(ev.palette);
          c.group.visible = true;
          this.#peopleFor(c, 'cross');
        }
      } else if (ev.kind === 'station') {
        const s = E.stations.find((x) => !x.active);
        if (s) {
          s.signMat.map?.dispose();
          s.signMat.map = stationSign(ev.name, ev.sub);
          s.signMat.needsUpdate = true;
          Object.assign(s, { active: true, z: ahead - 30, name: ev.name });
          s.group.visible = true;
          this.#peopleFor(s, 'station');
        }
      } else if (ev.kind === 'opposing') {
        E.opposing.visible = true;
        E.opposing.position.z = -900;
        E.oppSpeed = v + 60;
        E.whooshed = false;
      } else if (ev.kind === 'hollow') {
        E.hollowState = { start: ahead - SEG, length: (ev.seconds ?? 6) * v, t: 0 };
        for (const layer of E.hollowLayers) layer.mesh.position.z = E.hollowState.start - E.hollowState.length / 2;
        E.hollow.visible = true;
        this.#flash('The Great Hollow · three kilometres across', 5);
      }
    }
    // The destination platform: placed so it arrives exactly as the trip ends.
    if (p > 0.8 && !E.dest) {
      const s = E.stations.find((x) => !x.active);
      if (s) {
        const destName = PLACES[this.to]?.name ?? this.to;
        s.signMat.map?.dispose();
        s.signMat.map = stationSign(RING_STOPS.find((x) => x.placeId === this.to)?.name ?? destName, `RING LINE · ${destName.toUpperCase()} · ALIGHT HERE`);
        s.signMat.needsUpdate = true;
        Object.assign(s, { active: true, dest: true });
        s.group.visible = true;
        this.#peopleFor(s, 'station');
        E.dest = s;
      }
    }
    if (E.dest) E.dest.z = -this.#distanceLeft(p) + 4;

    // Stream the world toward +z.
    const span = E.segments.length * SEG;
    for (const s of E.segments) {
      s.z += dz;
      if (s.z > SEG * 1.5) s.z -= span;
    }
    for (const c of E.crosses) {
      if (!c.active) continue;
      c.z += dz;
      if (c.z > 80) {
        c.active = false;
        c.group.visible = false;
      }
      c.group.position.z = c.z;
    }
    for (const s of E.stations) {
      if (!s.active) continue;
      if (!s.dest) s.z += dz;
      if (s.z > 120 && !s.dest) {
        s.active = false;
        s.group.visible = false;
      }
      s.group.position.z = s.z;
    }
    if (E.opposing.visible) {
      E.opposing.position.z += E.oppSpeed * dt;
      if (!E.whooshed && E.opposing.position.z > -120) {
        E.whooshed = true;
        this.game.audio?.pass?.(); // the Doppler whoosh, in step with the car on screen
      }
      if (E.opposing.position.z > 200) E.opposing.visible = false;
    }
    // The Hollow: bridge segments while it is alongside; layers fade in and out.
    let hollowK = 0;
    if (E.hollowState) {
      const H = E.hollowState;
      H.start += dz;
      const z0 = H.start;
      const z1 = H.start - H.length;
      // How far the open stretch is from enveloping the camera.
      if (z0 > -40 && z1 < 40) hollowK = 1;
      else if (z1 >= 40) hollowK = clamp(1 - (z1 - 40) / 120);
      else hollowK = clamp(1 - (-40 - z0) / 160);
      for (const L of E.hollowLayers) {
        L.material.opacity = hollowK * L.base;
        L.mesh.position.z += dz; // parallax for free: every layer is fixed in the world
      }
      E.hazeMat.opacity = hollowK * 0.8;
      E.shaftMat.opacity = hollowK * 0.18;
      if (z1 > 400) {
        E.hollowState = null;
        E.hollow.visible = false;
      }
    }
    // Segment variants: open on the left beside a corridor or platform; a bridge across the Hollow.
    const counts = { solid: 0, openL: 0, bridge: 0 };
    const m = new THREE.Matrix4();
    for (const s of E.segments) {
      let variant = 'solid';
      if (E.hollowState && s.z <= E.hollowState.start + SEG / 2 && s.z >= E.hollowState.start - E.hollowState.length - SEG / 2) variant = 'bridge';
      else {
        for (const c of E.crosses) if (c.active && Math.abs(s.z - c.z) < SEG / 2 + 4) variant = 'openL';
        for (const st of E.stations) if (st.active && Math.abs(s.z - st.z) < SEG / 2 + 30) variant = 'openL';
      }
      const V = E.variants[variant];
      const i = counts[variant]++;
      m.makeTranslation(0, 0, s.z);
      V.mesh.setMatrixAt(i, m);
      V.lamps.setMatrixAt(i, m);
    }
    for (const [name, V] of Object.entries(E.variants)) {
      V.mesh.count = counts[name];
      V.lamps.count = counts[name];
      V.mesh.instanceMatrix.needsUpdate = true;
      V.lamps.instanceMatrix.needsUpdate = true;
    }
    this.#placeFeaturePeople();
    E.crowdMat.userData.uniforms.uTime.value = E.time;
    E.car.mat.userData.uniforms.uTime.value = E.time;

    // Light: the Hollow opens up the dark; the fog lifts while it is alongside.
    this.scene.fog.density = lerp(0.011, 0.00035, hollowK);
    this.scene.background.set('#0c0b0a').lerp(new THREE.Color('#1a1e28'), hollowK);
    E.hemi.intensity = 1.5 + hollowK * 0.4;

    // The camera: seated, a little sway, free look in a cone; it turns to the Hollow if you are not looking about.
    this.#keysLook(dt);
    const seat = E.car.camSeat;
    const idle = this.elapsed - this.look.lastInput > 2.5;
    if (idle) {
      const oncoming = E.opposing.visible && E.opposing.position.z > -260 && E.opposing.position.z < 40;
      const wantYaw = hollowK > 0.3 ? -1.3 : oncoming ? -0.75 : 0.62; // the Hollow reads best across the car, through the right-hand windows
      this.look.yaw = lerp(this.look.yaw, wantYaw, clamp(dt * 0.9));
      this.look.pitch = lerp(this.look.pitch, hollowK > 0.3 ? 0.1 : -0.02, clamp(dt * 0.9));
    }
    const sway = Math.sin(E.time * 1.7) * 0.012 + Math.sin(E.time * 13.1) * 0.003 * (v / 60);
    this.camera.position.set(seat.x + 0.08 + sway, 1.22 + Math.sin(E.time * 9.3) * 0.004 * (v / 60), seat.z + 0.05);
    this.camera.rotation.set(this.look.pitch, this.look.yaw, sway * 0.5, 'YXZ');
  }

  /** Assign standing figures to a corridor mouth or a platform. */
  #peopleFor(feature, kind) {
    const rng = this.rng;
    const list = [];
    const n = kind === 'station' ? 18 + Math.floor(rng() * 14) : 6 + Math.floor(rng() * 8);
    for (let i = 0; i < n; i++) {
      if (kind === 'station') list.push({ x: -8.2 + rng() * 4.2, z: -26 + rng() * 52, h: Math.PI / 2 + (rng() - 0.5) * 1.6, pose: rng() < 0.15 ? CROWD_POSE.walk : CROWD_POSE.hold, amp: 0 });
      else list.push({ x: TUN.left - 4 - rng() * 40, z: -3 + rng() * 6, h: rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2, pose: CROWD_POSE.walk, amp: 0.8, phase: rng() * 6 });
    }
    feature.people = list;
  }

  #placeFeaturePeople() {
    const E = this.express;
    const people = E.people;
    const anim = people.geometry.attributes.aAnim;
    const dummy = this.dummy ?? (this.dummy = new THREE.Object3D());
    let n = 0;
    for (const f of [...E.crosses, ...E.stations]) {
      if (!f.active || !f.people) continue;
      for (const person of f.people) {
        if (n >= 160) break;
        if (person.amp) person.x += Math.sign(Math.sin(person.h)) * 1.2 * (1 / 60);
        dummy.position.set(person.x, f === E.dest || E.stations.includes(f) ? 0 : TUN.floor, f.z + person.z);
        dummy.rotation.set(0, person.h, 0);
        dummy.updateMatrix();
        people.setMatrixAt(n, dummy.matrix);
        person.phase = (person.phase ?? 0) + (person.amp ? 0.09 : 0);
        anim.setXYZW(n, person.phase, person.amp, person.pose, (n * 0.137) % 1);
        n++;
      }
    }
    people.count = n;
    people.instanceMatrix.needsUpdate = true;
    anim.needsUpdate = true;
  }

  // =================================================================================================
  // Lift
  // =================================================================================================

  #buildLift() {
    const L = { group: new THREE.Group() };
    const lit = M.vertexLambert();
    // One gallery ring (a 4 m ledge with a rail and a wall of doors), instanced per level.
    const ringParts = [];
    const R0 = 15;
    const R1 = 19.5;
    const segs = 48;
    const ring = new THREE.RingGeometry(R0, R1, segs, 1).rotateX(-Math.PI / 2);
    ringParts.push(colored(ring, '#4a4640'));
    const under = new THREE.RingGeometry(R0, R1, segs, 1).rotateX(Math.PI / 2).translate(0, -0.35, 0);
    ringParts.push(colored(under, '#2a2824'));
    ringParts.push(colored(new THREE.CylinderGeometry(R0, R0, 0.35, segs, 1, true).translate(0, -0.175, 0), '#5d5850'));
    ringParts.push(colored(new THREE.CylinderGeometry(R0 + 0.05, R0 + 0.05, 0.06, segs, 1, true).translate(0, 1.05, 0), '#9a8a6a'));
    const wall = new THREE.CylinderGeometry(R1, R1, 4, segs, 1, true).translate(0, 2, 0);
    // Flip the wall to face inward.
    const idx = wall.index.array;
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 2]] = [idx[i + 2], idx[i]];
    ringParts.push(colored(wall, '#5a554c'));
    L.ringGeo = merged(ringParts);
    L.rings = new THREE.InstancedMesh(L.ringGeo, lit, 80);
    L.rings.frustumCulled = false;
    L.rings.setColorAt(0, new THREE.Color('#fff'));
    L.group.add(L.rings);
    // Doors and windows: lit quads on the ring walls, instanced (one per door, per level in view).
    const quad = new THREE.PlaneGeometry(1.1, 1.6);
    L.windowMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    L.windows = new THREE.InstancedMesh(quad, L.windowMat, 80 * 24);
    L.windows.frustumCulled = false;
    L.windows.setColorAt(0, new THREE.Color('#000'));
    L.group.add(L.windows);
    L.doorAngles = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2 + 0.07);
    // The gravitic column you ride in, and the other two.
    const beam = new THREE.CylinderGeometry(2.6, 2.6, 900, 24, 1, true);
    const beamTex = (() => {
      const c = document.createElement('canvas');
      c.width = 8;
      c.height = 128;
      const g = c.getContext('2d');
      for (let y = 0; y < 128; y++) {
        const v = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(y / 8)), 6);
        g.fillStyle = `rgba(140, 180, 255, ${v * 0.5})`;
        g.fillRect(0, y, 8, 1);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 40);
      return t;
    })();
    L.beamTex = beamTex;
    L.beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: '#7aa8ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    L.columns = [];
    for (const [x, z] of [[0, 0], [-7.5, 4.33], [-7.5, -4.33]]) {
      const col = new THREE.Mesh(beam, L.beamMat);
      col.position.set(x, 0, z);
      L.group.add(col);
      L.columns.push(col);
    }
    // Other discs gliding in the other columns.
    const discGeo = merged([
      colored(new THREE.CylinderGeometry(2.2, 2.0, 0.25, 24), '#6a675f'),
      colored(new THREE.CylinderGeometry(2.25, 2.25, 0.05, 24, 1, true).translate(0, 1.05, 0), '#c98a3a'),
      colored(new THREE.CylinderGeometry(1.0, 1.0, 0.06, 16).translate(0, -0.15, 0), '#9ac0ff'),
    ]);
    L.discGeo = discGeo;
    L.others = new THREE.InstancedMesh(discGeo, lit, 8);
    L.others.frustumCulled = false;
    L.group.add(L.others);
    L.otherDiscs = Array.from({ length: 8 }, (_, i) => ({ col: 1 + (i % 2), y: (i - 4) * 30, v: (i % 3 === 0 ? -1 : 1) * (2 + (i % 4) * 1.5) }));
    // Your disc: a platform with a rail, a lamp underneath; the cage for the freight lift.
    L.disc = new THREE.Group();
    const disc = new THREE.Mesh(discGeo, lit);
    L.disc.add(disc);
    const posts = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      posts.push(colored(new THREE.CylinderGeometry(0.03, 0.03, 1.05, 6).translate(Math.sin(a) * 2.2, 0.55, Math.cos(a) * 2.2), '#9a8a6a'));
    }
    L.disc.add(new THREE.Mesh(merged(posts), lit));
    const cageParts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      cageParts.push(colored(new THREE.BoxGeometry(0.06, 3.0, 0.06).translate(Math.sin(a) * 2.3, 1.6, Math.cos(a) * 2.3), '#5a3a2a'));
    }
    cageParts.push(colored(new THREE.CylinderGeometry(2.35, 2.35, 0.2, 24, 1, true).translate(0, 3.1, 0), '#6a3a2a'));
    for (const [x, z, s] of [[0.9, 0.6, 0.8], [1.2, -0.5, 0.6], [0.6, -1.0, 0.5]]) cageParts.push(colored(new THREE.BoxGeometry(s, s * 0.8, s).translate(x, 0.12 + s * 0.4, z), '#6a5a40'));
    L.cage = new THREE.Mesh(merged(cageParts), lit);
    L.disc.add(L.cage);
    L.redLamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff4020' }));
    L.redLamp.position.set(0, 3.3, 0);
    L.disc.add(L.redLamp);
    L.group.add(L.disc);
    // Riders: you, and a few others.
    L.player = buildPerson({ seed: 'player', coat: '#6a6458', legs: '#3c3a36' });
    L.player.root.position.set(0.4, 0.13, 0.3);
    L.disc.add(L.player.root);
    L.crowdMat = createCrowdMaterial();
    L.riders = new THREE.InstancedMesh(crowdInstancedGeometry(6), L.crowdMat, 6);
    L.riders.frustumCulled = false;
    L.riders.setColorAt(0, new THREE.Color('#888'));
    L.disc.add(L.riders);
    L.hemi = new THREE.HemisphereLight('#e8f0ff', '#3a3530', 1.1);
    L.group.add(L.hemi);
    L.glowCard = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshBasicMaterial({ color: '#fff4dc', transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    L.glowCard.rotation.x = Math.PI / 2;
    L.group.add(L.glowCard);
    L.fog = new THREE.FogExp2('#1a1c22', 0.012);
    return L;
  }

  #startLift(fromLevel, toLevel, mode) {
    if (!this.lift) this.lift = this.#buildLift();
    const L = this.lift;
    const rng = this.rng;
    this.scene.add(L.group);
    this.scene.fog = L.fog;
    this.camera.far = 3000;
    this.camera.updateProjectionMatrix();
    const style = mode === 'freight' ? 'freight' : this.from === 'exchange' || this.to === 'exchange' ? 'spire' : 'well';
    L.style = style;
    L.from = fromLevel;
    L.to = toLevel;
    L.time = 0;
    L.orbit = rng() * Math.PI * 2;
    // Look and feel per shaft.
    const looks = {
      well: { fog: '#2a2c34', density: 0.01, ring: '#ffffff', beam: 0.35, windows: 0.42, bg: '#1a1c22' },
      spire: { fog: '#3a4250', density: 0.008, ring: '#dfe6ee', beam: 0.28, windows: 0.55, bg: '#2a3240' },
      freight: { fog: '#2a120c', density: 0.03, ring: '#8a5a48', beam: 0.0, windows: 0.06, bg: '#120806' },
    }[style];
    L.look = looks;
    L.fog.color.set(looks.fog);
    L.fog.density = looks.density;
    this.scene.background = new THREE.Color(looks.bg);
    L.beamMat.opacity = looks.beam;
    for (const c of L.columns.slice(1)) c.visible = style === 'well';
    L.others.visible = style === 'well';
    L.cage.visible = style === 'freight';
    L.redLamp.visible = style === 'freight';
    // Ring radius: the hive's well is 30 m across; the spire shaft and freight shaft are narrow.
    L.scale = style === 'well' ? 1 : style === 'spire' ? 0.55 : 0.32;
    L.center = style === 'well' ? [-5, 0] : [0, 0];
    // Window lights for every door slot of every level in view (lit by a per-level hash).
    L.riders.count = style === 'freight' ? 1 : 1 + Math.floor(rng() * 4);
    const dummy = new THREE.Object3D();
    const anim = L.riders.geometry.attributes.aAnim;
    for (let i = 0; i < L.riders.count; i++) {
      const a = 2 + i * 1.3 + rng() * 0.6;
      dummy.position.set(Math.sin(a) * 1.3, 0.13, Math.cos(a) * 1.3);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.updateMatrix();
      L.riders.setMatrixAt(i, dummy.matrix);
      anim.setXYZW(i, 0, 0, CROWD_POSE.hold, rng());
      paintCrowdInstance(L.riders, i, `lift:${Math.floor(rng() * 1e6)}`, M.palette(style === 'freight' ? 'sump' : 'ostrevane'));
    }
    L.riders.instanceMatrix.needsUpdate = true;
    anim.needsUpdate = true;
    if (L.riders.instanceColor) L.riders.instanceColor.needsUpdate = true;
    L.riders.geometry.attributes.aLegs.needsUpdate = true;
    L.riders.geometry.attributes.aSkin.needsUpdate = true;
  }

  #updateLift(dt, p) {
    const L = this.lift;
    L.time += dt;
    const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const level = lerp(L.from, L.to, ease);
    L.level = level;
    const pitch = RENDER.well?.levelPitch ?? 4;
    const up = L.to > L.from ? 1 : -1;
    // Rings: one per level around the current one; your disc stays at y = 0.
    const dummy = this.dummy ?? (this.dummy = new THREE.Object3D());
    const base = Math.floor(level);
    const color = new THREE.Color();
    let n = 0;
    let w = 0;
    const [cx, cz] = L.center;
    for (let k = -38; k <= 38; k++) {
      const lv = base + k;
      if (lv > -1 || lv < -150) continue;
      const y = (lv - level) * pitch - 1.0;
      dummy.position.set(cx, y, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(L.scale, 1, L.scale);
      dummy.updateMatrix();
      L.rings.setMatrixAt(n, dummy.matrix);
      // Higher is cleaner and lighter; lower is darker.
      const k2 = clamp(1 + (lv + 62) / 120, 0.35, 1.25);
      color.set(L.look.ring).multiplyScalar(k2);
      L.rings.setColorAt(n, color);
      n++;
      for (let d = 0; d < L.doorAngles.length && w < 80 * 24; d++) {
        const a = L.doorAngles[d];
        const r = 19.4 * L.scale;
        dummy.position.set(cx + Math.sin(a) * r, y + 1.0, cz + Math.cos(a) * r);
        dummy.rotation.set(0, a + Math.PI, 0);
        dummy.scale.set(L.scale < 0.5 ? 0.6 : 1, 1, 1);
        dummy.updateMatrix();
        L.windows.setMatrixAt(w, dummy.matrix);
        const h = Math.abs(Math.sin(lv * 12.9898 + d * 78.233) * 43758.5453) % 1;
        const litW = h < L.look.windows;
        color.set(litW ? (h < L.look.windows * 0.3 ? '#cfe0ff' : '#ffd9a0') : '#0c0c0e').multiplyScalar(litW ? 0.8 + h : 1);
        L.windows.setColorAt(w, color);
        w++;
      }
    }
    dummy.scale.set(1, 1, 1);
    L.rings.count = n;
    L.windows.count = w;
    L.rings.instanceMatrix.needsUpdate = true;
    L.windows.instanceMatrix.needsUpdate = true;
    if (L.rings.instanceColor) L.rings.instanceColor.needsUpdate = true;
    if (L.windows.instanceColor) L.windows.instanceColor.needsUpdate = true;
    // The column's light runs past you.
    const speed = Math.abs(L.to - L.from) * pitch / this.seconds;
    L.beamTex.offset.y = (L.beamTex.offset.y - (up * speed * dt) / 22) % 1;
    // Other discs.
    let o = 0;
    if (L.others.visible) {
      for (const d of L.otherDiscs) {
        d.y += (d.v - up * speed * (p > 0.05 && p < 0.95 ? 1 : 0.4)) * dt;
        if (d.y > 140) d.y -= 280;
        if (d.y < -140) d.y += 280;
        const col = L.columns[d.col];
        dummy.position.set(col.position.x, d.y, col.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        L.others.setMatrixAt(o++, dummy.matrix);
      }
      L.others.count = o;
      L.others.instanceMatrix.needsUpdate = true;
    }
    // The top of the spire: light floods in.
    const top = L.style === 'spire' && L.to > L.from ? clamp((level + 12) / 10) : 0;
    L.glowCard.position.set(0, 30 - top * 10, 0);
    L.glowCard.material.opacity = top * 0.8;
    L.fog.density = L.look.density * (1 - top * 0.7);
    if (L.style === 'freight') L.redLamp.material.color.setRGB(1, 0.25 + 0.2 * Math.sin(L.time * 6), 0.1);
    L.crowdMat.userData.uniforms.uTime.value = L.time;
    L.player.animate(dt, 0, 'queue');
    // Camera: orbit the disc; drag to swing round; look toward where you are going.
    this.#keysLook(dt);
    L.orbit += dt * 0.16;
    const yaw = L.orbit + this.look.yaw;
    const dist = L.style === 'freight' ? 3.6 : 5.6;
    const height = 1.9 + this.look.pitch * 3;
    this.camera.position.set(Math.sin(yaw) * dist, height, Math.cos(yaw) * dist);
    this.camera.lookAt(0, 1.2 + up * 0.8, 0);
  }

  // =================================================================================================
  // Habit montage
  // =================================================================================================

  #startMontage(legs) {
    this.legs = legs.length ? legs : [{ mode: 'walk', label: 'On your way', minutes: 0 }];
    const total = this.legs.reduce((n, l) => n + Math.max(1, l.minutes ?? 1), 0);
    let acc = 0;
    this.shots = this.legs.map((leg) => {
      const share = Math.max(1, leg.minutes ?? 1) / total;
      const shot = { leg, from: acc, to: acc + share };
      acc += share;
      return shot;
    });
    this.shotIndex = -1;
  }

  #updateMontage(dt, p) {
    // Even cuts by time, weighted by minutes; at least a third of a second each.
    const shot = this.shots.findIndex((s) => p >= s.from && p < s.to + 1e-9);
    const index = shot < 0 ? this.shots.length - 1 : shot;
    if (index !== this.shotIndex) {
      this.shotIndex = index;
      const leg = this.shots[index].leg;
      for (const child of [...this.scene.children]) this.scene.remove(child);
      if (leg.mode === 'lift' || leg.mode === 'freight') {
        this.from = leg.placeId;
        this.to = leg.to;
        this.#startLift(PLACES[leg.placeId]?.level ?? -60, PLACES[leg.to]?.level ?? -60, leg.mode);
        this.subKind = 'lift';
      } else {
        this.from = leg.placeId;
        this.to = leg.to;
        this.hollow = false;
        this.#startExpress();
        this.express.events = [];
        const walking = leg.mode === 'walk';
        // On foot: no car, no rails; down the middle of a lit street at walking pace.
        this.express.car.group.visible = !walking;
        for (const V of Object.values(this.express.variants)) {
          V.mesh.visible = !walking;
          V.lamps.visible = !walking;
        }
        if (walking) {
          const c = this.express.crosses[0];
          Object.assign(c, { active: true, z: 0 });
          c.group.position.z = 0;
          c.group.visible = true;
          c.glowMat.color.set('#ffd9a0');
          c.endMat.color.set('#ffd9a0');
          this.#peopleFor(c, 'cross');
          for (const person of c.people) person.x -= 6;
          this.scene.fog.density = 0.018;
          this.scene.background.set('#2a241c');
        }
        this.subKind = leg.mode === 'walk' ? 'walk' : 'express';
      }
      this.#flash(`${leg.label}`, 1.2);
      if (!this.fading && index > 0) {
        // A quick dip between legs: a cut, not a dissolve.
        this.game.ui?.fadeTo?.(0.7, 0);
        this.game.ui?.fadeTo?.(0, 0.22);
      }
    }
    const s = this.shots[index];
    const local = clamp((p - s.from) / Math.max(1e-6, s.to - s.from));
    if (this.subKind === 'lift') this.#updateLift(dt, local);
    else if (this.subKind === 'walk') {
      const E = this.express;
      E.time += dt;
      this.#placeFeaturePeople();
      E.crowdMat.userData.uniforms.uTime.value = E.time;
      const x = -8 - local * 26;
      this.camera.position.set(x, 1.62 + Math.abs(Math.sin(E.time * 5.4)) * 0.035, 0.4 + Math.sin(E.time * 2.7) * 0.05);
      this.camera.rotation.set(-0.02, Math.PI / 2 + Math.sin(E.time * 0.6) * 0.18, 0, 'YXZ');
    } else {
      const keep = this.seconds;
      this.seconds = 40; // keeps the braking profile out of the montage
      this.#updateExpress(dt, 0.3);
      this.seconds = keep;
    }
  }

  // =================================================================================================
  // HUD: the odometer, the route, what you are passing, how to skip
  // =================================================================================================

  #ensureHud() {
    if (this.hud || typeof document === 'undefined') return this.hud;
    const root = document.createElement('div');
    root.id = 'ride-hud';
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;font:13px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#f2d9a0;display:none;';
    root.innerHTML = `
      <div data-k="card" style="position:absolute;right:24px;bottom:58px;min-width:300px;max-width:440px;padding:12px 16px;background:rgba(14,13,11,.72);border-left:3px solid #c98a3a;">
        <div data-k="line" style="font-size:11px;letter-spacing:.14em;color:#b8a070;text-transform:uppercase"></div>
        <div data-k="route" style="font:600 17px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;margin:3px 0 8px;color:#f6e6c0"></div>
        <div style="height:3px;background:rgba(242,217,160,.18);margin-bottom:7px"><div data-k="bar" style="height:3px;width:0;background:#e8b04a"></div></div>
        <div data-k="odo" style="display:flex;justify-content:space-between;gap:16px;color:#d8c090"></div>
        <div data-k="legs" style="margin-top:8px;color:#b8a070;white-space:pre-line"></div>
      </div>
      <div data-k="flash" style="position:absolute;left:50%;top:22%;transform:translateX(-50%);font:500 20px system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;letter-spacing:.06em;color:#f6e6c0;text-shadow:0 1px 8px rgba(0,0,0,.8);opacity:0;transition:opacity .5s;text-align:center;white-space:nowrap"></div>
      <div data-k="skip" style="position:absolute;right:24px;bottom:30px;padding:3px 10px;color:#b8a070;font-size:12px"></div>`;
    (document.getElementById('ui') ?? document.body).appendChild(root);
    const q = (k) => root.querySelector(`[data-k="${k}"]`);
    this.hud = { root, line: q('line'), route: q('route'), bar: q('bar'), odo: q('odo'), legs: q('legs'), flash: q('flash'), skip: q('skip'), flashUntil: 0 };
    return this.hud;
  }

  #showHud(on) {
    const hud = this.#ensureHud();
    if (!hud) return;
    hud.root.style.display = on ? 'block' : 'none';
    if (!on) return;
    const fromName = PLACES[this.from]?.name ?? this.from ?? '';
    const toName = PLACES[this.to]?.name ?? this.to ?? '';
    const mode = this.mode;
    hud.line.textContent = mode === 'express' ? 'Ring Line express' : mode === 'freight' ? 'Freight lift' : mode === 'montage' ? 'By habit' : 'Gravitic lift';
    hud.route.textContent = `${fromName} → ${toName}`;
    hud.legs.textContent = mode === 'montage' ? (this.legs ?? []).map((l) => `· ${l.label}${l.minutes ? ` · ${l.minutes} min` : ''}`).join('\n') : '';
    hud.skip.textContent = mode === 'montage' ? '' : this.skippable ? 'E · skip the ride' : 'First time on this route';
    hud.flash.style.opacity = '0';
  }

  #flash(text, seconds = 3) {
    const hud = this.#ensureHud();
    if (!hud) return;
    hud.flash.textContent = text;
    hud.flash.style.opacity = '1';
    hud.flashUntil = this.elapsed + seconds;
  }

  #updateHud(p) {
    const hud = this.hud;
    if (!hud) return;
    hud.bar.style.width = `${(p * 100).toFixed(1)}%`;
    const minutes = this.exit?.minutes ?? this.totalMinutes ?? 0;
    if (this.mode === 'express') {
      const km = minutes * KM_PER_MINUTE;
      hud.odo.innerHTML = `<span>${(km * p).toFixed(1)} / ${km.toFixed(1)} km</span><span>${Math.round(minutes * p)} of ${minutes} min</span>`;
    } else if (this.kind === 'lift' || this.subKind === 'lift') {
      const lv = Math.round(this.lift?.level ?? 0);
      hud.odo.innerHTML = `<span>Level ${lv < 0 ? '−' + Math.abs(lv) : lv}</span><span>${this.lift?.to > this.lift?.from ? 'rising' : 'descending'}</span>`;
    } else {
      const total = (this.legs ?? []).reduce((n, l) => n + (l.minutes ?? 0), 0);
      hud.odo.innerHTML = `<span>${Math.round(total * p)} of ${total} min</span><span>${this.legs?.[this.shotIndex]?.label ?? ''}</span>`;
    }
    // Passing a station: name it.
    if (this.kind === 'express' && this.express) {
      for (const s of this.express.stations) {
        if (s.active && !s.dest && !s.named && s.z > -60 && s.z < 10) {
          s.named = true;
          this.#flash(`${s.name} — the express does not stop`, 2.2);
        }
        if (!s.active) s.named = false;
      }
    }
    if (hud.flashUntil && this.elapsed > hud.flashUntil) {
      hud.flash.style.opacity = '0';
      hud.flashUntil = 0;
    }
  }
}
