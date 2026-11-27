// Owner: P6 — stub from skeleton (play() resolves at once; travel.js shows a fade instead).
import * as THREE from 'three';

/**
 * The expressway and lift ride scenes (§7.4.5). It owns its own scene and camera; main.js renders those
 * instead of the place while game.mode === 'riding' and `active` is true.
 */
export class RideScene {
  constructor(game) {
    this.game = game;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 3000);
    this.active = false; // true while the ride scene, not the place, should be drawn
  }

  /** Play a ride. Resolves when it is over (or skipped). { from, to, exit, seconds, hollow } */
  play({ from, to, exit, seconds, hollow } = {}) {
    this.active = false;
    return Promise.resolve();
  }

  /** Called each frame while riding. */
  update(dt) {}

  /** Skip the rest of this ride (E, after the first ride of a route). */
  skip() {}

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
