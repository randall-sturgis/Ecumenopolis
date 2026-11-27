// Owner: P7 — basic working version from the skeleton.
import * as THREE from 'three';
import { CAMERA } from '../config.js';
import { clamp, smoothstep } from '../core/math.js';

const DEG = Math.PI / 180;
const SHOULDER = 0.45; // metres to the right of the head, so Teo does not block the middle of the view
const ARM_STEPS = 12;
const LIFT = 0.35; // the camera sits a little above the eye line so the head clears the middle of the view
const ARM_MARGIN = 0.4; // how far outside the walk rects the camera may sit
const DEFAULT_PITCH = 6 * DEG; // a slight upward tilt keeps ceilings and upper galleries in frame (§3)

/**
 * Third-person follow camera (§3): yaw and pitch from drag or arrows, wheel zoom, a spring arm held inside
 * the place, per-place limits (the cell's fixed corner), crane to the vantage, orbit during skips, and a
 * first-person gaze. `yaw` is the direction the camera looks: forward on the ground is (sin yaw, cos yaw).
 */
export class CameraRig {
  constructor(camera, game) {
    this.camera = camera;
    this.game = game;
    this.yaw = 0;
    this.pitch = DEFAULT_PITCH; // view pitch: + looks up
    this.distance = CAMERA.distance;
    this.limits = { min: CAMERA.zoom[0], max: CAMERA.zoom[1], minPitch: CAMERA.pitchDeg[0] * DEG, maxPitch: CAMERA.pitchDeg[1] * DEG, fixed: null };
    this.focus = new THREE.Vector3();
    this.firstPerson = false;
    this.orbiting = false;
    this.craneTarget = null; // { pos, look } while craning to a vantage
    this.craneK = 0; // 0 follow … 1 at the vantage
    this.time = 0;
    this.direction = new THREE.Vector3();
    this.followPosition = new THREE.Vector3();
    this.followLook = new THREE.Vector3();
    this.scratch = new THREE.Vector3();
  }

  /** Mouse drag or arrow keys, in pixels. */
  look(dx, dy) {
    if (this.limits.fixed || this.craneTarget) return;
    this.yaw -= dx * 0.005;
    this.pitch = clamp(this.pitch - dy * 0.004, this.limits.minPitch, this.limits.maxPitch);
  }

  /** Wheel: +1 out, −1 in. */
  zoom(direction) {
    this.distance = clamp(this.distance * (direction > 0 ? 1.12 : 0.89), this.limits.min, this.limits.max);
  }

  /** Per-place camera limits from the PlaceView: { min, max, minPitch, maxPitch, fixed?: { pos, look } }. */
  setLimits(limits = {}) {
    this.limits = {
      min: limits.min ?? CAMERA.zoom[0],
      max: limits.max ?? CAMERA.zoom[1],
      minPitch: limits.minPitch ?? CAMERA.pitchDeg[0] * DEG,
      maxPitch: limits.maxPitch ?? CAMERA.pitchDeg[1] * DEG,
      fixed: limits.fixed ?? null,
    };
    this.distance = clamp(this.distance, this.limits.min, this.limits.max);
    this.pitch = clamp(this.pitch, this.limits.minPitch, this.limits.maxPitch);
    this.craneTarget = null;
    this.craneK = 0;
  }

  /** Observe (Q): crane to the place's vantage over CAMERA.craneSeconds. Pass null to come back. */
  crane(vantage) {
    this.craneTarget = vantage ?? null;
    if (vantage) this.craneFrom = vantage;
  }

  get craning() {
    return Boolean(this.craneTarget) || this.craneK > 0.001;
  }

  /** A slow orbit around the posed player (time skips). */
  orbit(on) {
    this.orbiting = Boolean(on);
  }

  toggleFirstPerson() {
    this.firstPerson = !this.firstPerson;
    if (this.firstPerson) this.pitch = clamp(this.pitch, this.limits.minPitch, this.limits.maxPitch);
    return this.firstPerson;
  }

  /** Unit vector along the ground in the look direction: "forward" for movement. */
  get forward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  get right() {
    return new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }

  /** Jump straight to the target (after loading or teleporting), looking along `heading`. */
  snapTo(target, heading = null) {
    if (heading != null) this.yaw = heading;
    this.focus.set(target.x, target.y + CAMERA.height, target.z);
    this.pitch = clamp(DEFAULT_PITCH, this.limits.minPitch, this.limits.maxPitch);
  }

  update(dt, target) {
    this.time += dt;
    const camera = this.camera;
    const view = this.game.view;
    if (this.orbiting) this.yaw += dt * 0.12;

    // Where the follow camera wants to be.
    this.focus.lerp(this.scratch.set(target.x, target.y + CAMERA.height, target.z), clamp(dt * 10));
    const cosP = Math.cos(this.pitch);
    this.direction.set(Math.sin(this.yaw) * cosP, Math.sin(this.pitch), Math.cos(this.yaw) * cosP);
    const right = this.right;

    if (this.limits.fixed) {
      this.followPosition.fromArray(this.limits.fixed.pos);
      this.followLook.fromArray(this.limits.fixed.look);
    } else if (this.firstPerson) {
      this.followPosition.set(target.x, target.y + CAMERA.height - 0.08, target.z);
      this.followLook.copy(this.followPosition).add(this.direction);
    } else {
      const head = this.scratch.copy(this.focus).addScaledVector(right, SHOULDER);
      head.y += LIFT;
      this.followPosition.copy(this.#springArm(head, this.direction, this.distance, view));
      this.followLook.copy(this.followPosition).add(this.direction);
    }

    // Tiredness: a little sway and bob (§3).
    const sleep = this.game.sim?.needs?.sleep ?? 100;
    if (sleep < CAMERA.swayBelowSleep && !this.limits.fixed) {
      const amount = (CAMERA.swayBelowSleep - sleep) / CAMERA.swayBelowSleep;
      this.followPosition.y += Math.sin(this.time * 1.7) * 0.05 * amount;
      this.followLook.x += Math.sin(this.time * 0.6) * 0.06 * amount;
    }

    // Crane toward the vantage and back.
    this.craneK = clamp(this.craneK + (this.craneTarget ? 1 : -1) * (dt / CAMERA.craneSeconds));
    if (this.craneK > 0 && this.craneFrom) {
      const k = smoothstep(0, 1, this.craneK);
      this.followPosition.lerp(this.scratch.fromArray(this.craneFrom.pos), k);
      this.followLook.lerp(this.scratch.fromArray(this.craneFrom.look), k);
    }

    camera.position.copy(this.followPosition);
    camera.lookAt(this.followLook);
  }

  /** Back the camera off from `head` along −dir, stopping where it would leave the place. */
  #springArm(head, dir, distance, view) {
    const out = new THREE.Vector3().copy(head);
    const walk = view?.walk;
    for (let i = 1; i <= ARM_STEPS; i++) {
      const d = (distance * i) / ARM_STEPS;
      const x = head.x - dir.x * d;
      const z = head.z - dir.z * d;
      if (walk && !this.#inside(x, z, walk)) break;
      out.set(x, head.y - dir.y * d, z);
    }
    if (walk) out.y = clamp(out.y, (walk.floorY ?? 0) + 0.25, (walk.ceilingY ?? 1e6) - 0.15);
    return out;
  }

  #inside(x, z, walk) {
    const m = ARM_MARGIN;
    const inRect = walk.rects.some(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) - m && x <= Math.max(x0, x1) + m && z >= Math.min(z0, z1) - m && z <= Math.max(z0, z1) + m);
    // DESIGN: blocks are floor footprints (counters, pedestals) mostly below eye height, so the arm ignores them.
    return inRect;
  }
}

