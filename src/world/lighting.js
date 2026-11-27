// Owner: P4 — minimal working version from the skeleton (hemisphere colour, fog colour and strip glow per phase).
import * as THREE from 'three';
import { LIGHT } from '../config.js';
import { clamp, lerp } from '../core/math.js';

const BROWN = new THREE.Color('#5a4630'); // what bad air does to the haze
const PHASES = Object.fromEntries(LIGHT.phases.map((p) => [p.phase, p]));

/**
 * Drives the current place's light from the sector's ceiling-panel phase (§4): the hemisphere light, the fog
 * colour and density (browner and thicker in poor air), and the emissive strip materials the builder listed.
 */
export class Lighting {
  constructor(game) {
    this.game = game;
    this.view = null;
    this.hemiColor = new THREE.Color();
    this.fogColor = new THREE.Color();
    this.target = new THREE.Color();
    this.scratch = new THREE.Color();
    this.baseFog = new THREE.Color('#202024');
    this.baseDensity = 0.01;
    this.panels = 1; // current panel brightness 0..1, readable by others (audio, builders)
  }

  /** Take over a freshly built PlaceView. Snaps to the right light at the next apply(). */
  attach(view) {
    this.view = view;
    this.snap = true;
    this.baseFog.set(view?.fog?.color ?? '#202024');
    this.baseDensity = view?.fog?.density ?? 0.01;
    for (const material of view?.lights?.stripMaterials ?? []) {
      material.userData.baseColor ??= material.color.clone();
    }
  }

  apply(phaseInfo, aq = 55, dt = 0) {
    const view = this.view;
    if (!view || !phaseInfo) return;
    const def = PHASES[phaseInfo.phase] ?? PHASES.daybright;
    const k = clamp(phaseInfo.k ?? 0);
    const ease = this.snap ? 1 : clamp(dt * 2);
    this.snap = false;

    // Hemisphere light: colour and intensity ramp through the phase.
    this.target.set(def.hemi[0]).lerp(this.scratch.set(def.hemi[1]), k);
    this.hemiColor.lerp(this.target, ease);
    const intensity = lerp(def.intensity[0], def.intensity[1], k);
    const hemi = view.lights?.hemi;
    if (hemi) {
      hemi.color.copy(this.hemiColor);
      hemi.intensity = lerp(hemi.intensity, intensity * (view.lights.hemiScale ?? 1.6), ease);
    }

    // Panels: the strips glow with the sector's ceiling.
    this.panels = lerp(this.panels, lerp(def.panels[0], def.panels[1], k), ease);
    for (const material of view.lights?.stripMaterials ?? []) {
      if (material.userData.baseColor) material.color.copy(material.userData.baseColor).multiplyScalar(this.panels);
    }

    // Fog: half the place's own haze, half the phase's, browned and thickened by bad air.
    const phaseFog = def.fog === 'warm' ? LIGHT.warmFog : def.fog;
    this.target.copy(this.baseFog).lerp(this.scratch.set(phaseFog), 0.5);
    const bad = clamp((60 - aq) / 60);
    this.target.lerp(BROWN, bad * 0.35).multiplyScalar(lerp(0.35, 1, this.panels));
    this.fogColor.lerp(this.target, ease);
    const scene = this.game.scene;
    if (scene.fog) {
      scene.fog.color.copy(this.fogColor);
      if ('density' in scene.fog) scene.fog.density = this.baseDensity * (1 + bad * 0.6);
    }
    if (scene.background?.isColor) scene.background.copy(this.fogColor);
    else scene.background = this.fogColor.clone();
  }
}
