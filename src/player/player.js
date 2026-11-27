// Owner: P7 — Teo's body on the stage: walking (Shift hurries), slidewalks, the crowd's drag, need-driven speed and
// sway, coughing, and the poses held during a skip. His needs live in the sim (game.sim.needs); this only reads
// them through select.effects.
import * as THREE from 'three';
import { PLAYER, NEEDS, TRAVEL } from '../config.js';
import { clamp, lerp, angleDelta } from '../core/math.js';
import { buildPerson } from '../world/human.js';
import { select } from '../sim/index.js';

const RADIUS = 0.3; // the body's footprint, for blocks
const DENSE_FROM = 0.55; // crowd density where flow lanes start to drag at you…
const DENSE_FULL = 0.95; // …and where they hold you to PLAYER.denseCrowdMul
const SWAY_RATE = 1.3; // radians per second of the tired drift
const COUGH_EVERY = [7, 14]; // seconds between coughing fits while coughing
const COUGH_SECONDS = 0.9;

/**
 * Teo: where he stands, how he walks, and the pose he holds during a skip. His needs live in the sim
 * (game.sim.needs); this only reads them for speed.
 */
export class Player {
  constructor(game) {
    this.game = game;
    this.position = new THREE.Vector3();
    this.heading = 0; // radians; forward is (sin h, cos h) on x/z
    this.pose = null; // null | 'queue' | 'sleep' | 'work' | 'sit' | 'wash' | 'eat'
    this.activity = 'idle'; // 'idle' | 'walk' | 'hurry' — what tickFree passes to the sim
    this.pace = 0; // 0 still → 1 hurrying, for animation
    this.onBelt = false; // standing on a slidewalk
    this.inCrowd = 0; // 0 … 1: how hard the crowd is dragging at you
    this.time = 0;
    this.coughIn = 5;
    this.coughing = 0; // seconds left of a coughing fit
    this.effectsCache = null;
    this.effectsAt = -1;
    this.model = buildPerson({ coat: '#6a6458', legs: '#3c3a36' });
  }

  /** Is the body free to move this frame? */
  get canMove() {
    const { game } = this;
    return game.mode === 'playing' && !this.pose && !game.ui?.isModal && !game.cameraRig?.firstPerson && !game.cameraRig?.craning && !game.travel?.moving;
  }

  /** select.effects, read at most a few times a second. */
  #effects() {
    const state = this.game.sim;
    if (!state) return null;
    if (this.effectsAt === state.t && this.effectsCache) return this.effectsCache;
    try {
      this.effectsCache = select.effects?.(state) ?? null;
    } catch {
      this.effectsCache = null;
    }
    this.effectsAt = state.t;
    return this.effectsCache;
  }

  /** Walk-speed multiplier from the body's state (§5), via select.effects; falls back to the raw needs. */
  speedFactor() {
    const state = this.game.sim;
    if (!state) return 1;
    const walkMul = this.#effects()?.walkMul;
    if (typeof walkMul === 'number') return walkMul;
    const needs = state.needs;
    let factor = 1;
    if (needs.sleep < 30) factor *= PLAYER.slowMul;
    if (needs.water < 15) factor *= PLAYER.slowMul;
    if (needs.air < 10) factor *= PLAYER.slowMul;
    if (needs.health < 30) factor *= PLAYER.healthSlowMul;
    return factor;
  }

  /** How hard the crowd drags at a point (0 … 1): inside a flow lane at rush. */
  crowdDrag(x, z) {
    const { game } = this;
    const fromCrowd = game.crowd?.dragAt?.(x, z);
    if (typeof fromCrowd === 'number') return clamp(fromCrowd);
    const density = game.driver?.density ?? 0;
    if (density < DENSE_FROM || !game.def?.crowd?.peak) return 0;
    let inside = false;
    for (const lane of game.view?.lanes ?? []) {
      if (lane.kind !== 'flow' || !lane.points || lane.points.length < 2) continue;
      const half = (lane.width ?? 3) / 2;
      for (let i = 1; i < lane.points.length && !inside; i++) {
        if (distToSegment(x, z, lane.points[i - 1], lane.points[i]) <= half) inside = true;
      }
      if (inside) break;
    }
    return inside ? clamp((density - DENSE_FROM) / (DENSE_FULL - DENSE_FROM)) : 0;
  }

  update(dt) {
    dt = Math.max(0, Number.isFinite(dt) ? dt : 0);
    const { game } = this;
    const view = game.view;
    let moved = false;
    let hurrying = false;
    let walking = false;
    this.time += dt;
    const state = game.sim;
    const effects = this.#effects();
    const tired = (state?.needs?.sleep ?? 100) < NEEDS.sleep.slowBelow;

    // Coughing fits: a stagger, a sound, a hunch (§5.1: crowds step away; that part is the crowd's).
    const coughing = Boolean(effects?.coughing) && game.mode === 'playing' && !game.ui?.isModal;
    if (coughing) {
      this.coughIn -= dt;
      if (this.coughIn <= 0) {
        this.coughing = COUGH_SECONDS;
        this.coughIn = COUGH_EVERY[0] + ((Math.sin(this.time * 12.9898) * 43758.5453) % 1 + 1) % 1 * (COUGH_EVERY[1] - COUGH_EVERY[0]);
        game.audio?.cue?.('cough');
      }
    }
    this.coughing = Math.max(0, this.coughing - dt);

    if (view && this.canMove) {
      const intent = game.input.moveVector();
      const forward = game.cameraRig.forward;
      const right = game.cameraRig.right;
      let dx = forward.x * intent.y + right.x * intent.x;
      let dz = forward.z * intent.y + right.z * intent.x;
      let length = Math.hypot(dx, dz);
      walking = length > 0;
      hurrying = game.input.hurrying && walking;

      // A tired body drifts off its line.
      if (walking && tired) {
        const drift = Math.sin(this.time * SWAY_RATE) * 0.22;
        const ndx = dx - dz * drift;
        const ndz = dz + dx * drift;
        dx = ndx;
        dz = ndz;
        length = Math.hypot(dx, dz);
      }

      this.inCrowd = lerp(this.inCrowd, this.crowdDrag(this.position.x, this.position.z), clamp(dt * 3));
      let speed = PLAYER.walkSpeed * this.speedFactor() * (hurrying ? PLAYER.hurryMul ?? NEEDS.hurrySpeedMul : 1);
      speed *= lerp(1, PLAYER.denseCrowdMul, this.inCrowd);
      if (this.coughing > 0) speed *= 0.3;
      let vx = 0;
      let vz = 0;
      if (walking) {
        vx = (dx / length) * speed;
        vz = (dz / length) * speed;
        this.heading += angleDelta(this.heading, Math.atan2(dx, dz)) * clamp(dt * 10);
      }
      // Slidewalks carry you toward their far end, on top of your own feet.
      // DESIGN: a belt's `speed` is read as a multiple of the walk speed (default TRAVEL.slidewalkMul, 2.5×).
      this.onBelt = false;
      for (const belt of view.walk.slidewalks ?? []) {
        const [x0, z0, x1, z1] = belt.rect;
        if (this.position.x >= Math.min(x0, x1) && this.position.x <= Math.max(x0, x1) && this.position.z >= Math.min(z0, z1) && this.position.z <= Math.max(z0, z1)) {
          const beltSpeed = PLAYER.walkSpeed * (belt.speed ?? TRAVEL.slidewalkMul);
          const len = Math.hypot(belt.dir[0], belt.dir[1]) || 1;
          vx += (belt.dir[0] / len) * beltSpeed;
          vz += (belt.dir[1] / len) * beltSpeed;
          this.onBelt = true;
          break;
        }
      }
      if (vx || vz) {
        moved = this.#tryStep(vx * dt, vz * dt) || this.#tryStep(vx * dt, 0) || this.#tryStep(0, vz * dt);
      }
      const footPace = moved && walking ? clamp(speed / (PLAYER.walkSpeed * PLAYER.hurryMul)) : 0;
      this.pace = lerp(this.pace, footPace, clamp(dt * 8));
    } else {
      this.pace = lerp(this.pace, 0, clamp(dt * 8));
      this.inCrowd = lerp(this.inCrowd, 0, clamp(dt * 3));
    }

    // What the sim hears: your own feet, not the belt's.
    this.activity = moved && walking ? (hurrying ? 'hurry' : 'walk') : 'idle';
    if (view) this.position.y = view.walk.floorY ?? 0;

    const root = this.model.root;
    root.position.copy(this.position);
    root.rotation.y = this.heading;
    // Sway when tired, hunch when coughing.
    root.rotation.z = tired && !this.pose ? Math.sin(this.time * SWAY_RATE) * 0.035 : 0;
    root.rotation.x = this.coughing > 0 ? Math.sin((this.coughing / COUGH_SECONDS) * Math.PI) * 0.22 : 0;
    root.visible = !game.cameraRig?.firstPerson;
    this.model.animate(dt, this.pace, this.pose);
  }

  /** Inside some walk rect and outside every block (with the body's radius)? */
  isWalkable(x, z) {
    const walk = this.game.view?.walk;
    if (!walk) return true;
    const inside = walk.rects.some(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && z >= Math.min(z0, z1) && z <= Math.max(z0, z1));
    if (!inside) return false;
    return !walk.blocks.some(([x0, z0, x1, z1]) => x > Math.min(x0, x1) - RADIUS && x < Math.max(x0, x1) + RADIUS && z > Math.min(z0, z1) - RADIUS && z < Math.max(z0, z1) + RADIUS);
  }

  #tryStep(dx, dz) {
    if (dx === 0 && dz === 0) return false;
    const x = this.position.x + dx;
    const z = this.position.z + dz;
    if (!this.isWalkable(x, z)) {
      // Started inside a block (an anchor set on a counter's edge)? Let the body walk out of it.
      if (this.isWalkable(this.position.x, this.position.z) || !this.#insideRects(x, z)) return false;
    }
    this.position.x = x;
    this.position.z = z;
    return true;
  }

  #insideRects(x, z) {
    const walk = this.game.view?.walk;
    if (!walk) return true;
    return walk.rects.some(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && z >= Math.min(z0, z1) && z <= Math.max(z0, z1));
  }

  /** Stand at an anchor ({ x, y, z, heading }), facing its heading. */
  teleport(anchor) {
    if (!anchor) return;
    this.position.set(anchor.x ?? 0, this.game.view?.walk?.floorY ?? anchor.y ?? 0, anchor.z ?? 0);
    if (anchor.heading != null) this.heading = anchor.heading;
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.heading;
    this.game.cameraRig?.snapTo(this.position, this.heading);
  }

  /** Hold a pose during a skip (in the queue, on the bunk, at the vat), optionally at an anchor. null releases. */
  setPose(name, anchor = null) {
    this.pose = name ?? null;
    if (name && anchor) {
      this.returnTo ??= { x: this.position.x, z: this.position.z, heading: this.heading };
      this.position.set(anchor.x, this.game.view?.walk?.floorY ?? anchor.y ?? 0, anchor.z);
      if (anchor.heading != null) this.heading = anchor.heading;
    }
    if (!name) {
      // Step off the bunk or out of the queue onto walkable floor, near where you were posed.
      if (this.game.view && !this.isWalkable(this.position.x, this.position.z)) {
        const back = this.returnTo;
        if (back && this.isWalkable(back.x, back.z)) this.position.set(back.x, this.position.y, back.z);
        else this.#nudgeFree();
      }
      this.returnTo = null;
    }
  }

  /** Find the nearest walkable spot in a small spiral (after a pose left the body on furniture). */
  #nudgeFree() {
    const { x, z } = this.position;
    for (let r = 0.3; r <= 3; r += 0.3) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        const nx = x + Math.sin(a) * r;
        const nz = z + Math.cos(a) * r;
        if (this.isWalkable(nx, nz)) {
          this.position.set(nx, this.position.y, nz);
          return;
        }
      }
    }
  }
}

function distToSegment(x, z, [ax, az], [bx, bz]) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / len2);
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}
