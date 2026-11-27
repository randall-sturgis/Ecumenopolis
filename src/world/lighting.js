// Owner: P4 — the light-phase driver (§4): hemisphere light, ceiling strips (rising wave, night pattern),
// fog colour and density with the air-quality haze tint.
import * as THREE from 'three';
import { LIGHT } from '../config.js';
import { clamp, lerp } from '../core/math.js';

const BROWN = new THREE.Color('#5a4630'); // what bad air does to the haze
const PHASES = Object.fromEntries(LIGHT.phases.map((p) => [p.phase, p]));
const NIGHT_TINT = new THREE.Color('#6a7aa8');
const WAVE_DONE = 1e9;

/**
 * Drives the current place's light from the sector's ceiling-panel phase (§4):
 *
 * - the hemisphere light's colour and intensity ramp through the phase;
 * - the strips: every material in `view.lights.stripMaterials`. Strip materials made by `materials.strip()`
 *   (StripSet) get shader uniforms: panel level, the rising wave (strips light in a front travelling away from
 *   the player at LIGHT.stripWaveSpeed m/s when the phase turns from dim to rising), and the night pattern
 *   (every third strip lit blue). Plain materials are simply multiplied by the panel level;
 * - the fog: half the place's own haze, half the phase's (`view.fog.phaseMix` overrides the half), browned
 *   and thickened by bad air (AQ below 60), darkened with the panels.
 *
 * After applying, it calls `view.onLight?.(light)` with { phase, k, panels, night, hemiColor, fogColor, aq }
 * so a builder can tint things the lights cannot reach (the shaft rings' depth haze, sky panels).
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
    this.night = 0; // 0..1, how far into the night strip pattern
    this.phase = null; // last phase seen while attached
    this.wave = null; // { start (s), origin: Vector3 } while a rising wave runs
    this.clock = 0; // real seconds since attach
    this.aq = 55;
    this.light = { phase: 'daybright', k: 0, panels: 1, night: 0, hemiColor: this.hemiColor, fogColor: this.fogColor, aq: 55, wave: null };
  }

  /** Take over a freshly built PlaceView. Snaps to the right light at the next apply(). */
  attach(view) {
    this.view = view;
    this.snap = true;
    this.phase = null;
    this.wave = null;
    this.baseFog.set(view?.fog?.color ?? '#202024');
    this.baseDensity = view?.fog?.density ?? 0.01;
    for (const material of view?.lights?.stripMaterials ?? []) {
      material.userData.baseColor ??= material.color.clone();
    }
  }

  apply(phaseInfo, aq = 55, dt = 0) {
    const view = this.view;
    if (!view || !phaseInfo) return;
    this.clock += dt;
    const def = PHASES[phaseInfo.phase] ?? PHASES.daybright;
    const k = clamp(phaseInfo.k ?? 0);
    const ease = this.snap ? 1 : clamp(dt * 2);
    const snapped = this.snap;
    this.snap = false;

    // The rising wave starts when we watch the panels come up from dim (§4).
    if (this.phase === 'dim' && phaseInfo.phase === 'rising') this.#startWave();
    this.phase = phaseInfo.phase;

    // Hemisphere light: colour and intensity ramp through the phase.
    this.target.set(def.hemi[0]).lerp(this.scratch.set(def.hemi[1]), k);
    this.hemiColor.lerp(this.target, ease);
    // A floor under the phase's intensity, so the dim hours stay playable (the panels, not the eyes, go dark).
    const intensity = Math.max(lerp(def.intensity[0], def.intensity[1], k), view.lights?.minIntensity ?? 0.5);
    const hemi = view.lights?.hemi;
    if (hemi) {
      hemi.color.copy(this.hemiColor);
      hemi.intensity = lerp(hemi.intensity, intensity * (view.lights.hemiScale ?? 1.6), ease);
    }

    // Panels: the strips glow with the sector's ceiling.
    this.panels = lerp(this.panels, lerp(def.panels[0], def.panels[1], k), ease);

    // Night pattern: on through the dim hours, and ahead of a rising wave.
    let waveRadius = WAVE_DONE;
    if (this.wave) {
      waveRadius = (this.clock - this.wave.start) * LIGHT.stripWaveSpeed;
      if (waveRadius > (view.lights?.waveReach ?? 6000)) {
        this.wave = null;
        waveRadius = WAVE_DONE;
      }
    }
    const nightTarget = phaseInfo.phase === 'dim' || (phaseInfo.phase === 'rising' && this.wave) ? 1 : 0;
    this.night = snapped || this.wave ? nightTarget : lerp(this.night, nightTarget, clamp(dt * 3));

    const preLevel = PHASES.dim?.panels?.[0] ?? 0.15;
    for (const material of view.lights?.stripMaterials ?? []) {
      const u = material.userData.stripUniforms;
      if (u) {
        // Behind the wave front the strips come on at once (the relays close), then follow the ramp.
        u.uPanels.value = this.wave ? Math.max(this.panels, 0.6) : this.panels;
        u.uPre.value = preLevel;
        u.uNight.value = this.night;
        u.uWave.value = waveRadius;
        if (this.wave) u.uOrigin.value.copy(this.wave.origin);
      } else if (material.userData.baseColor) {
        material.color.copy(material.userData.baseColor).multiplyScalar(this.panels);
        if (this.night > 0) material.color.lerp(this.scratch.copy(NIGHT_TINT).multiplyScalar(0.25), this.night * 0.4);
      }
    }

    // Fog: the place's own haze mixed with the phase's, browned and thickened by bad air.
    const phaseFog = def.fog === 'warm' ? LIGHT.warmFog : def.fog;
    this.target.copy(this.baseFog).lerp(this.scratch.set(phaseFog), view.fog?.phaseMix ?? 0.5);
    const bad = clamp((60 - aq) / 60);
    this.target.lerp(BROWN, bad * 0.35).multiplyScalar(lerp(0.35, 1, this.panels));
    this.fogColor.lerp(this.target, ease);
    const scene = this.game.scene;
    if (scene.fog) {
      scene.fog.color.copy(this.fogColor);
      if ('density' in scene.fog) scene.fog.density = this.baseDensity * (1 + bad * 0.6);
    }
    if (view.background !== false) {
      if (scene.background?.isColor) scene.background.copy(this.fogColor);
      else scene.background = this.fogColor.clone();
    }

    this.aq = aq;
    const light = this.light;
    light.phase = phaseInfo.phase;
    light.k = k;
    light.panels = this.panels;
    light.night = this.night;
    light.aq = aq;
    light.bad = bad;
    light.wave = this.wave ? waveRadius : null;
    light.snap = snapped;
    view.onLight?.(light, dt);
  }

  #startWave() {
    const origin = new THREE.Vector3();
    const p = this.game.player?.position;
    if (p) origin.copy(p);
    this.wave = { start: this.clock, origin };
    this.game.bus?.emit('lights:wave', { x: origin.x, z: origin.z, speed: LIGHT.stripWaveSpeed });
  }
}
