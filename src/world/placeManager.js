// Owner: P8 — working version from the skeleton (one place at a time; dispose; fallbacks).
import * as THREE from 'three';
import { RENDER, CAMERA } from '../config.js';
import { PLACES } from '../data/places.js';
import { makeRng, seedFrom } from '../core/rng.js';
import { BUILDERS } from './builders/index.js';
import * as geometry from './kit/geometry.js';
import * as materials from './kit/materials.js';
import * as textures from './kit/textures.js';
import * as instancing from './kit/instancing.js';
import * as backdrop from './backdrop.js';

const DEG = Math.PI / 180;

/** What every builder receives as `kit`. Builders may also import the kit modules directly. */
export const KIT = { THREE, geometry, materials, textures, instancing, backdrop };

/**
 * Builds exactly one place at a time (§7.1) and hooks it up to the stage: scene, fog, far plane, lighting,
 * crowd, NPC actors and camera limits. It never reads or writes the sim.
 */
export class PlaceManager {
  constructor(game) {
    this.game = game;
    this.current = null; // { placeId, entryId, def, view }
  }

  /** Build `placeId`, dispose the previous place, and return the new PlaceView. */
  load(placeId, entryId) {
    const { game } = this;
    let def = PLACES[placeId];
    if (!def) {
      console.warn(`[places] unknown place "${placeId}"; loading the cell instead`);
      def = PLACES.cell;
      placeId = 'cell';
    }
    if (this.current) game.bus.emit('place:leaving', { placeId: this.current.placeId });
    this.dispose();

    const view = this.#build(def);
    game.scene.add(view.group);
    game.scene.fog = new THREE.FogExp2(new THREE.Color(view.fog.color), view.fog.density);
    game.scene.background = new THREE.Color(view.fog.color);
    game.camera.far = view.far ?? RENDER.far;
    game.camera.updateProjectionMatrix();

    this.current = { placeId, entryId, def, view };
    game.view = view;
    game.def = def;
    game.lighting?.attach(view);
    game.crowd?.setView(view, def);
    game.npcActors?.setPlace(placeId, view);
    game.cameraRig?.setLimits(view.camera);
    return view;
  }

  /** Tear down the current place (geometry, textures, the group). */
  dispose() {
    const current = this.current;
    if (!current) return;
    const { game } = this;
    game.scene.remove(current.view.group);
    try {
      current.view.dispose?.();
    } catch (error) {
      console.error(`[places] dispose of "${current.placeId}" failed`, error);
    }
    game.crowd?.setView?.({ lanes: [], anchors: {}, walk: { floorY: 0 } }, { crowd: { peak: 0 } });
    game.npcActors?.clear?.();
    this.current = null;
    game.view = null;
    game.def = null;
  }

  /** Rebuild the current place in place (e.g. after a quality change). */
  reload() {
    if (!this.current) return null;
    return this.load(this.current.placeId, this.current.entryId);
  }

  #build(def) {
    const builder = BUILDERS[def.builder] ?? BUILDERS.stub;
    const rng = makeRng(seedFrom(def.id));
    let view;
    try {
      view = builder(def, KIT, rng);
    } catch (error) {
      console.error(`[places] builder "${def.builder}" failed for "${def.id}"; using the stub room`, error);
      view = BUILDERS.stub(def, KIT, makeRng(seedFrom(def.id)));
    }
    return this.#complete(view, def);
  }

  /** Fill any field a builder left out, and give every id an anchor (warning about the missing ones). */
  #complete(view, def) {
    view.group ??= new THREE.Group();
    view.anchors ??= {};
    view.walk ??= {};
    view.walk.rects ??= [[-15, -15, 15, 15]];
    view.walk.blocks ??= [];
    view.walk.floorY ??= 0;
    view.walk.ceilingY ??= 6;
    view.lanes ??= [];
    view.farLanes ??= [];
    view.lights ??= {};
    view.lights.points ??= [];
    view.lights.stripMaterials ??= [];
    view.fog ??= { color: '#202024', density: 0.01 };
    view.far ??= RENDER.far;
    view.camera ??= {};
    view.camera.min ??= CAMERA.zoom[0];
    view.camera.max ??= CAMERA.zoom[1];
    view.camera.minPitch ??= CAMERA.pitchDeg[0] * DEG;
    view.camera.maxPitch ??= CAMERA.pitchDeg[1] * DEG;
    view.vantage ??= { pos: [0, 8, 10], look: [0, 1, 0] };
    view.update ??= () => {};
    view.dispose ??= () => {};
    if (!view.lights.hemi) {
      view.lights.hemi = new THREE.HemisphereLight('#e8f0ff', '#404040', 1);
      view.group.add(view.lights.hemi);
    }

    const ids = [...(def.entries ?? []), ...(def.exits ?? []).map((e) => e.id), ...(def.hotspots ?? []).map((h) => h.id)];
    const missing = ids.filter((id) => !view.anchors[id]);
    if (missing.length) console.warn(`[places] ${def.id}: builder "${def.builder}" made no anchor for ${missing.join(', ')}; using fallbacks`);
    missing.forEach((id, i) => {
      const angle = (i / Math.max(1, missing.length)) * Math.PI * 2;
      view.anchors[id] = { x: Math.sin(angle) * 2, y: view.walk.floorY, z: Math.cos(angle) * 2, heading: angle + Math.PI, radius: 1.5 };
    });
    if (!view.anchors.vantage) {
      const [x, y, z] = view.vantage.pos;
      view.anchors.vantage = { x, y, z, heading: 0, radius: 0 };
    }
    return view;
  }
}
