// Owner: P7 — basic working version from the skeleton.
import * as THREE from 'three';
import { PLAYER, NEEDS, TRAVEL } from '../config.js';
import { clamp, lerp, angleDelta } from '../core/math.js';
import { buildPerson } from '../world/human.js';
import { select } from '../sim/index.js';

const RADIUS = 0.3; // the body's footprint, for blocks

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
    this.model = buildPerson({ coat: '#6a6458', legs: '#3c3a36' });
  }

  /** Is the body free to move this frame? */
  get canMove() {
    const { game } = this;
    return game.mode === 'playing' && !this.pose && !game.ui?.isModal && !game.cameraRig?.firstPerson && !game.cameraRig?.craning;
  }

  /** Walk-speed multiplier from the body's state (§5), via select.effects; falls back to the raw needs. */
  speedFactor() {
    const state = this.game.sim;
    if (!state) return 1;
    try {
      const walkMul = select.effects?.(state)?.walkMul;
      if (typeof walkMul === 'number') return walkMul;
    } catch {
      // fall through to the plain reading below
    }
    const needs = state.needs;
    let factor = 1;
    if (needs.sleep < 30) factor *= PLAYER.slowMul;
    if (needs.water < 15) factor *= PLAYER.slowMul;
    if (needs.air < 10) factor *= PLAYER.slowMul;
    if (needs.health < 30) factor *= PLAYER.healthSlowMul;
    return factor;
  }

  update(dt) {
    const { game } = this;
    const view = game.view;
    let moved = false;
    let hurrying = false;

    if (view && this.canMove) {
      const intent = game.input.moveVector();
      const forward = game.cameraRig.forward;
      const right = game.cameraRig.right;
      const dx = forward.x * intent.y + right.x * intent.x;
      const dz = forward.z * intent.y + right.z * intent.x;
      const length = Math.hypot(dx, dz);
      hurrying = game.input.hurrying && length > 0;
      let speed = PLAYER.walkSpeed * this.speedFactor() * (hurrying ? PLAYER.hurryMul ?? NEEDS.hurrySpeedMul : 1);
      let vx = 0;
      let vz = 0;
      if (length > 0) {
        vx = (dx / length) * speed;
        vz = (dz / length) * speed;
        this.heading += angleDelta(this.heading, Math.atan2(dx, dz)) * clamp(dt * 10);
      }
      // Slidewalks carry you toward their far end, on top of your own feet.
      for (const belt of view.walk.slidewalks ?? []) {
        const [x0, z0, x1, z1] = belt.rect;
        if (this.position.x >= x0 && this.position.x <= x1 && this.position.z >= z0 && this.position.z <= z1) {
          const beltSpeed = PLAYER.walkSpeed * (belt.speed ?? TRAVEL.slidewalkMul);
          vx += belt.dir[0] * beltSpeed;
          vz += belt.dir[1] * beltSpeed;
          break;
        }
      }
      if (vx || vz) {
        moved = this.#tryStep(vx * dt, vz * dt) || this.#tryStep(vx * dt, 0) || this.#tryStep(0, vz * dt);
      }
      speed = moved ? speed : 0;
      this.pace = lerp(this.pace, moved && length > 0 ? clamp(speed / (PLAYER.walkSpeed * PLAYER.hurryMul)) : 0, clamp(dt * 8));
    } else {
      this.pace = lerp(this.pace, 0, clamp(dt * 8));
    }

    this.activity = moved ? (hurrying ? 'hurry' : 'walk') : 'idle';
    if (view) this.position.y = view.walk.floorY ?? 0;

    const root = this.model.root;
    root.position.copy(this.position);
    root.rotation.y = this.heading;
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
    if (!this.isWalkable(x, z)) return false;
    this.position.x = x;
    this.position.z = z;
    return true;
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
      this.position.set(anchor.x, this.game.view?.walk?.floorY ?? anchor.y ?? 0, anchor.z);
      if (anchor.heading != null) this.heading = anchor.heading;
    }
  }
}
