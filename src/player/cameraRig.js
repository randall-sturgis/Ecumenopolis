// Owner: P7 — the camera (§3): third-person follow with a spring arm, per-place limits (the cell's fixed corner,
// the well's open pitch), the Observe crane, a first-person gaze (V), the slow orbit during skips, and the sway
// of a tired body.
import * as THREE from 'three';
import { CAMERA } from '../config.js';
import { clamp, lerp, smoothstep } from '../core/math.js';

const DEG = Math.PI / 180;
const SHOULDER = 0.42; // metres to the right of the head, so Teo does not block the middle of the view
const ARM_STEPS = 16;
const LIFT = 0.3; // the camera sits a little above the eye line so the head clears the middle of the view
const ARM_MARGIN = 0.4; // how far outside the walk rects the camera may sit
const DEFAULT_PITCH = 6 * DEG; // a slight upward tilt keeps ceilings and upper galleries in frame (§3)
const EYE = 0.1; // first person: eyes sit this far below CAMERA.height (the top of the head)
const ORBIT_SPEED = 0.12; // radians per second around a posed player
const ORBIT_PITCH = -14 * DEG; // looking down a little at the pose
const ORBIT_DISTANCE = 4.2;
const FIXED_LOOK = 22 * DEG; // in a fixed-corner place, drag can still turn the view this far
const LOOK_SENS = { yaw: 0.005, pitch: 0.004 };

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
    this.arm = CAMERA.distance; // the spring arm's current length (shortened by walls, eased back out)
    this.limits = { min: CAMERA.zoom[0], max: CAMERA.zoom[1], minPitch: CAMERA.pitchDeg[0] * DEG, maxPitch: CAMERA.pitchDeg[1] * DEG, fixed: null };
    this.focus = new THREE.Vector3();
    this.firstPerson = false;
    this.orbiting = false;
    this.saved = null; // the follow pitch and distance from before an orbit
    this.craneTarget = null; // { pos, look } while craning to a vantage
    this.craneFrom = null;
    this.craneK = 0; // 0 follow … 1 at the vantage
    this.fixedYaw = 0; // drag offsets inside a fixed corner view
    this.fixedPitch = 0;
    this.time = 0;
    this.bob = 0;
    this.direction = new THREE.Vector3();
    this.followPosition = new THREE.Vector3();
    this.followLook = new THREE.Vector3();
    this.smoothPosition = new THREE.Vector3();
    this.smoothLook = new THREE.Vector3();
    this.hasSmooth = false;
    this.scratch = new THREE.Vector3();
    this.scratch2 = new THREE.Vector3();
  }

  /** Mouse drag or arrow keys, in pixels. */
  look(dx, dy) {
    if (this.craneTarget) return;
    if (this.limits.fixed && !this.firstPerson) {
      this.fixedYaw = clamp(this.fixedYaw - dx * LOOK_SENS.yaw, -FIXED_LOOK, FIXED_LOOK);
      this.fixedPitch = clamp(this.fixedPitch - dy * LOOK_SENS.pitch, -FIXED_LOOK * 0.7, FIXED_LOOK * 0.7);
      return;
    }
    this.yaw -= dx * LOOK_SENS.yaw;
    const [lo, hi] = this.#pitchRange();
    this.pitch = clamp(this.pitch - dy * LOOK_SENS.pitch, lo, hi);
  }

  /** Wheel: +1 out, −1 in. */
  zoom(direction) {
    if (this.limits.fixed || this.firstPerson) return;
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
    this.arm = this.distance;
    this.pitch = clamp(this.pitch, this.limits.minPitch, this.limits.maxPitch);
    this.craneTarget = null;
    this.craneK = 0;
    this.fixedYaw = 0;
    this.fixedPitch = 0;
    this.hasSmooth = false;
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
    const next = Boolean(on);
    if (next === this.orbiting) return;
    this.orbiting = next;
    if (next) {
      this.saved = { pitch: this.pitch, distance: this.distance };
      if (this.firstPerson) this.firstPerson = false;
    } else if (this.saved) {
      this.pitch = this.saved.pitch;
      this.distance = this.saved.distance;
      this.saved = null;
    }
  }

  toggleFirstPerson() {
    this.firstPerson = !this.firstPerson;
    const [lo, hi] = this.#pitchRange();
    if (this.firstPerson) {
      // Start the gaze where the fixed view was looking, so V in the cell does not spin you round.
      if (this.limits.fixed) {
        const [px, , pz] = this.limits.fixed.pos;
        const [lx, , lz] = this.limits.fixed.look;
        this.yaw = Math.atan2(lx - px, lz - pz);
      }
      this.pitch = clamp(this.pitch, lo, hi);
    } else {
      this.pitch = clamp(this.pitch, this.limits.minPitch, this.limits.maxPitch);
    }
    this.hasSmooth = false;
    return this.firstPerson;
  }

  /** First person may look nearly straight up and down even where the follow camera is held in. */
  #pitchRange() {
    if (this.firstPerson) return [Math.min(this.limits.minPitch, -70 * DEG), Math.max(this.limits.maxPitch, 85 * DEG)];
    return [this.limits.minPitch, this.limits.maxPitch];
  }

  /** Unit vector along the ground in the look direction: "forward" for movement. */
  get forward() {
    if (this.limits.fixed && !this.firstPerson) {
      const [px, , pz] = this.limits.fixed.pos;
      const [lx, , lz] = this.limits.fixed.look;
      const yaw = Math.atan2(lx - px, lz - pz) + this.fixedYaw;
      return new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    }
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  get right() {
    const f = this.forward;
    return new THREE.Vector3(-f.z, 0, f.x);
  }

  /** Jump straight to the target (after loading or teleporting), looking along `heading`. */
  snapTo(target, heading = null) {
    if (heading != null) this.yaw = heading;
    this.focus.set(target.x, target.y + CAMERA.height, target.z);
    this.pitch = clamp(DEFAULT_PITCH, this.limits.minPitch, this.limits.maxPitch);
    this.arm = this.distance;
    this.hasSmooth = false;
  }

  update(dt, target) {
    dt = Math.max(0, Number.isFinite(dt) ? dt : 0);
    this.time += dt;
    const camera = this.camera;
    const view = this.game.view;
    const player = this.game.player;
    const posed = Boolean(player?.pose);

    // The orbit: drift round the posed body, eased toward a lower, wider framing.
    if (this.orbiting) {
      this.yaw += dt * ORBIT_SPEED;
      this.pitch = lerp(this.pitch, clamp(ORBIT_PITCH, this.limits.minPitch, this.limits.maxPitch), clamp(dt * 1.5));
      this.distance = lerp(this.distance, clamp(Math.max(this.distance, ORBIT_DISTANCE), this.limits.min, this.limits.max), clamp(dt * 1.5));
    }

    // Where the follow camera wants to be.
    const headY = target.y + CAMERA.height * (posed && player.pose === 'sleep' ? 0.35 : posed && player.pose === 'sit' ? 0.7 : 1);
    this.focus.lerp(this.scratch.set(target.x, headY, target.z), clamp(dt * 10));
    const cosP = Math.cos(this.pitch);
    this.direction.set(Math.sin(this.yaw) * cosP, Math.sin(this.pitch), Math.cos(this.yaw) * cosP);
    const right = this.scratch2.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));

    let snap = false;
    if (this.firstPerson) {
      this.followPosition.set(target.x, target.y + CAMERA.height - EYE, target.z);
      // A slight bob while walking with a tired body.
      this.followLook.copy(this.followPosition).add(this.direction);
      snap = true;
    } else if (this.limits.fixed) {
      this.followPosition.fromArray(this.limits.fixed.pos);
      this.followLook.fromArray(this.limits.fixed.look);
      if (this.fixedYaw || this.fixedPitch) {
        // Turn the look direction about the fixed eye by the drag offsets.
        const d = this.scratch.copy(this.followLook).sub(this.followPosition);
        const len = d.length();
        const yaw = Math.atan2(d.x, d.z) + this.fixedYaw;
        const pitch = clamp(Math.asin(clamp(d.y / Math.max(len, 1e-6), -1, 1)) + this.fixedPitch, -80 * DEG, 80 * DEG);
        this.followLook.set(
          this.followPosition.x + Math.sin(yaw) * Math.cos(pitch) * len,
          this.followPosition.y + Math.sin(pitch) * len,
          this.followPosition.z + Math.cos(yaw) * Math.cos(pitch) * len,
        );
      }
    } else {
      const head = this.scratch.copy(this.focus).addScaledVector(right, this.orbiting ? 0 : SHOULDER);
      head.y += LIFT;
      const allowed = this.#armLength(head, this.direction, this.distance, view);
      // Walls pull the arm in at once; it eases back out.
      this.arm = allowed < this.arm ? allowed : lerp(this.arm, allowed, clamp(dt * 3));
      this.followPosition.copy(head).addScaledVector(this.direction, -this.arm);
      // Backed against a wall: rise a little instead, so Teo does not fill the frame.
      const short = Math.max(0, this.distance - this.arm);
      this.followPosition.y += Math.min(short * 0.35, 0.9);
      const walk = view?.walk;
      if (walk) this.followPosition.y = clamp(this.followPosition.y, (walk.floorY ?? 0) + 0.25, (walk.ceilingY ?? 1e6) - 0.15);
      this.followLook.copy(this.followPosition).add(this.direction);
    }

    // Tiredness: sway and head-bob below Rest 30 (§3), stronger the lower it goes and the faster you go.
    const sleep = this.game.sim?.needs?.sleep ?? 100;
    if (sleep < CAMERA.swayBelowSleep && !this.limits.fixed) {
      const amount = (CAMERA.swayBelowSleep - sleep) / CAMERA.swayBelowSleep;
      const pace = player?.pace ?? 0;
      this.bob += dt * (4 + pace * 6);
      this.followPosition.y += Math.sin(this.time * 1.7) * 0.05 * amount + Math.sin(this.bob * 2) * 0.03 * pace * amount;
      this.followLook.x += Math.sin(this.time * 0.6) * 0.07 * amount;
      this.followLook.y += Math.sin(this.time * 0.43 + 1) * 0.04 * amount;
    }

    // Crane toward the vantage and back.
    this.craneK = clamp(this.craneK + (this.craneTarget ? 1 : -1) * (dt / CAMERA.craneSeconds));
    if (this.craneK > 0 && this.craneFrom) {
      const k = smoothstep(0, 1, this.craneK);
      this.followPosition.lerp(this.scratch.fromArray(this.craneFrom.pos), k);
      this.followLook.lerp(this.scratch.fromArray(this.craneFrom.look), k);
    }

    // A little smoothing so the arm and the crane never jump.
    if (!this.hasSmooth || snap || this.craneK > 0) {
      this.smoothPosition.copy(this.followPosition);
      this.smoothLook.copy(this.followLook);
      this.hasSmooth = true;
    } else {
      const k = clamp(dt * 14);
      this.smoothPosition.lerp(this.followPosition, k);
      this.smoothLook.lerp(this.followLook, k);
    }
    camera.position.copy(this.smoothPosition);
    camera.lookAt(this.smoothLook);
  }

  /** How far the arm can reach back from `head` along −dir before it would leave the place. */
  #armLength(head, dir, distance, view) {
    const walk = view?.walk;
    if (!walk) return distance;
    let reach = 0;
    for (let i = 1; i <= ARM_STEPS; i++) {
      const d = (distance * i) / ARM_STEPS;
      const x = head.x - dir.x * d;
      const z = head.z - dir.z * d;
      const y = head.y - dir.y * d;
      if (!this.#inside(x, z, walk)) break;
      if (y < (walk.floorY ?? 0) + 0.2 && dir.y > 0) {
        // Looking up hard: the arm meets the floor; stop it there.
        reach = d;
        break;
      }
      reach = d;
    }
    return Math.max(reach, 0.3);
  }

  #inside(x, z, walk) {
    const m = ARM_MARGIN;
    // DESIGN: blocks are floor footprints (counters, pedestals) mostly below eye height, so the arm ignores them.
    return walk.rects.some(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) - m && x <= Math.max(x0, x1) + m && z >= Math.min(z0, z1) - m && z <= Math.max(z0, z1) + m);
  }
}

