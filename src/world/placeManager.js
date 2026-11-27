// Owner: P8 — the place lifecycle (§7.1, §11.7): exactly one place in memory, built, completed, hooked up to the
// stage, and torn down with its GPU resources when the next one is built.
import * as THREE from 'three';
import { RENDER, CAMERA } from '../config.js';
import { PLACES } from '../data/places.js';
import { NPCS } from '../data/npcs.js';
import { makeRng, seedFrom } from '../core/rng.js';
import { BUILDERS } from './builders/index.js';
import * as geometry from './kit/geometry.js';
import * as materials from './kit/materials.js';
import * as textures from './kit/textures.js';
import * as instancing from './kit/instancing.js';
import * as backdrop from './backdrop.js';

const DEG = Math.PI / 180;
const TEXTURE_SLOTS = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'emissiveMap', 'lightMap', 'normalMap', 'specularMap', 'envMap', 'displacementMap', 'roughnessMap', 'metalnessMap', 'gradientMap'];

/** What every builder receives as `kit`. Builders may also import the kit modules directly. */
export const KIT = { THREE, geometry, materials, textures, instancing, backdrop };

// DESIGN (§7.4.6): the renderer is made once in main.js without a logarithmic depth buffer, and three.js fixes
// that choice at construction. Instead, a place whose far plane is very long (the Overlook's 80 km dome field)
// gets a longer near plane, which keeps the depth ratio near 1:160,000 — enough for the haze-softened domes.
const LONG_FAR = 10000;
const LONG_FAR_NEAR = 0.5;

// DESIGN: the quality toggle (§11.11) halves far counts and the crowd cap (builders and crowd read
// RENDER.quality) and also drops the pixel ratio to 1 on 'low'.
const LOW_PIXEL_RATIO = 1;

/**
 * Builds exactly one place at a time (§7.1) and hooks it up to the stage: scene, fog, near and far planes,
 * lighting, crowd, NPC actors and camera limits. It never reads or writes the sim.
 *
 * Disposal: when a place is replaced, every geometry, material and texture reachable from its group (and the
 * builder's own `dispose()`) is released, except resources the next place, the player, the crowd or any
 * other object still in the scene uses, resources flagged `userData.shared` / `userData.keep`, and resources
 * that have already appeared in two different places (the kit's caches: re-uploading them would only cost).
 */
export class PlaceManager {
  constructor(game) {
    this.game = game;
    this.current = null; // { placeId, entryId, def, view }
    this.loads = 0;
    this.lastLoadMs = 0;
    this.failures = []; // [{ placeId, stage, message }] for ecu.places()
    this.seenIn = new WeakMap(); // resource → Set(placeId): two or more means a shared kit resource
  }

  /** Build `placeId`, dispose the previous place, and return the new PlaceView. */
  load(placeId, entryId) {
    const { game } = this;
    const started = now();
    let def = PLACES[placeId];
    if (!def) {
      console.warn(`[places] unknown place "${placeId}"; loading the cell instead`);
      def = PLACES.cell;
      placeId = 'cell';
    }
    const previous = this.current;
    if (previous) game.bus.emit('place:leaving', { placeId: previous.placeId });

    // Build the new place first, so anything it shares with the old one survives the teardown.
    const view = this.#build(def);
    this.#noteResources(view.group, def.id);
    if (previous) {
      game.scene.remove(previous.view.group);
      this.current = null;
    }
    game.scene.add(view.group);
    if (previous) this.#release(previous);

    this.#applyStage(view);
    this.current = { placeId, entryId, def, view };
    game.view = view;
    game.def = def;
    this.#hookUp(view, def, placeId);
    this.loads++;
    this.lastLoadMs = now() - started;
    return view;
  }

  /** Tear down the current place (geometry, materials, textures, the group). */
  dispose() {
    const current = this.current;
    if (!current) return;
    const { game } = this;
    game.scene.remove(current.view.group);
    this.current = null;
    this.#release(current);
    try {
      game.crowd?.setView?.({ lanes: [], farLanes: [], anchors: {}, walk: { floorY: 0, rects: [], blocks: [] } }, { crowd: { peak: 0 } });
    } catch (error) {
      console.error('[places] clearing the crowd failed', error);
    }
    game.npcActors?.clear?.();
    game.view = null;
    game.def = null;
  }

  /** Rebuild the current place in place (e.g. after a quality change). Keeps the player where they stand. */
  reload() {
    if (!this.current) return null;
    const { game } = this;
    const player = game.player;
    const spot = player ? { x: player.position.x, z: player.position.z, heading: player.heading } : null;
    const view = this.load(this.current.placeId, this.current.entryId);
    if (spot && player) {
      const stand = player.isWalkable?.(spot.x, spot.z) ? spot : view.anchors[this.current.entryId] ?? spot;
      player.teleport(stand);
    }
    return view;
  }

  /** 'low' | 'high': halves far counts and the crowd cap, lowers the pixel ratio, rebuilds the place. */
  setQuality(level = 'high') {
    const { game } = this;
    const quality = level === 'low' ? 'low' : 'high';
    const changed = RENDER.quality !== quality;
    RENDER.quality = quality;
    game.quality = quality;
    this.#applyPixelRatio();
    if (changed) {
      game.crowd?.setQuality?.(quality);
      this.reload();
    }
    return quality;
  }

  /** Numbers for the debug console: draw calls, triangles, GPU memory counts, the last load time. */
  stats() {
    const info = this.game.renderer?.info;
    return {
      placeId: this.current?.placeId ?? null,
      builder: this.current?.def?.builder ?? null,
      quality: RENDER.quality,
      calls: info?.render?.calls ?? 0,
      triangles: info?.render?.triangles ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0,
      programs: info?.programs?.length ?? 0,
      loads: this.loads,
      lastLoadMs: Math.round(this.lastLoadMs),
      near: this.game.camera?.near,
      far: this.game.camera?.far,
      failures: this.failures.slice(-10),
    };
  }

  // --- Building ---------------------------------------------------------------------------------

  #build(def) {
    const builder = BUILDERS[def.builder] ?? BUILDERS.stub;
    if (!BUILDERS[def.builder]) console.warn(`[places] no builder "${def.builder}" for "${def.id}"; using the stub room`);
    let view = null;
    try {
      view = builder(def, KIT, makeRng(seedFrom(def.id)));
      if (!view || typeof view !== 'object') throw new Error('builder returned no PlaceView');
    } catch (error) {
      this.#fail(def.id, 'build', error);
      console.error(`[places] builder "${def.builder}" failed for "${def.id}"; using the stub room`, error);
      view = null;
    }
    if (!view) {
      try {
        view = BUILDERS.stub(def, KIT, makeRng(seedFrom(def.id)));
      } catch (error) {
        console.error(`[places] even the stub room failed for "${def.id}"`, error);
        view = { group: new THREE.Group() };
      }
    }
    return this.#complete(view, def);
  }

  /** Fill any field a builder left out, guard its callbacks, and give every id an anchor (warning about missing ones). */
  #complete(view, def) {
    if (!(view.group instanceof THREE.Object3D)) view.group = new THREE.Group();
    view.group.name ||= `place:${def.id}`;
    view.anchors ??= {};
    view.walk ??= {};
    if (!Array.isArray(view.walk.rects) || !view.walk.rects.length) view.walk.rects = [[-15, -15, 15, 15]];
    view.walk.blocks ??= [];
    view.walk.floorY ??= 0;
    view.walk.ceilingY ??= 6;
    view.lanes ??= [];
    view.farLanes ??= [];
    view.lights ??= {};
    view.lights.points ??= [];
    view.lights.stripMaterials ??= [];
    view.fog = sanitizeFog(view.fog);
    view.far = Number.isFinite(view.far) && view.far > 1 ? view.far : def.id === 'overlook' || def.id === 'upperside' ? RENDER.overlookFar : RENDER.far;
    view.near = Number.isFinite(view.near) && view.near > 0 ? view.near : view.far > LONG_FAR ? LONG_FAR_NEAR : CAMERA.near;
    view.camera ??= {};
    view.camera.min ??= CAMERA.zoom[0];
    view.camera.max ??= CAMERA.zoom[1];
    view.camera.minPitch ??= CAMERA.pitchDeg[0] * DEG;
    view.camera.maxPitch ??= CAMERA.pitchDeg[1] * DEG;
    view.vantage ??= { pos: [0, 8, 10], look: [0, 1, 0] };
    if (!view.lights.hemi) {
      view.lights.hemi = new THREE.HemisphereLight('#e8f0ff', '#404040', 1);
      view.group.add(view.lights.hemi);
    }

    // A builder's per-frame update must never take the frame loop down with it: log once, carry on.
    const update = typeof view.update === 'function' ? view.update.bind(view) : null;
    let updateFailed = false;
    view.update = (dt, t, phaseInfo) => {
      if (!update || updateFailed) return;
      try {
        update(dt, t, phaseInfo);
      } catch (error) {
        updateFailed = true;
        this.#fail(def.id, 'update', error);
        console.error(`[places] ${def.id}: view.update threw; the place will hold still`, error);
      }
    };
    const dispose = typeof view.dispose === 'function' ? view.dispose.bind(view) : null;
    view.dispose = () => dispose?.();

    // Anchors: normalise what the builder made, then add fallbacks for every id it forgot.
    for (const [id, anchor] of Object.entries(view.anchors)) {
      if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.z)) {
        console.warn(`[places] ${def.id}: anchor "${id}" has no position; dropping it`);
        delete view.anchors[id];
        continue;
      }
      anchor.y ??= view.walk.floorY;
      anchor.heading ??= 0;
      anchor.radius ??= 1.5;
    }
    const spots = Object.values(NPCS ?? {}).flatMap((npc) => (npc.schedule ?? []).filter((s) => s.placeId === def.id).map((s) => s.spot));
    const ids = [...(def.entries ?? []), ...(def.exits ?? []).map((e) => e.id), ...(def.hotspots ?? []).map((h) => h.id)];
    const missing = [...new Set(ids)].filter((id) => !view.anchors[id]);
    if (missing.length) console.warn(`[places] ${def.id}: builder "${def.builder}" made no anchor for ${missing.join(', ')}; using fallbacks`);
    const [cx, cz] = fallbackCentre(view.walk.rects);
    missing.forEach((id, i) => {
      const angle = (i / Math.max(1, missing.length)) * Math.PI * 2;
      const r = Math.min(2, fallbackRadius(view.walk.rects));
      view.anchors[id] = { x: cx + Math.sin(angle) * r, y: view.walk.floorY, z: cz + Math.cos(angle) * r, heading: angle + Math.PI, radius: 1.5, fallback: true };
    });
    for (const spot of new Set(spots)) {
      if (spot && !view.anchors[spot]) view.anchors[spot] = { x: cx, y: view.walk.floorY, z: cz, heading: 0, radius: 1.5, fallback: true };
    }
    if (!view.anchors.start) {
      const first = view.anchors[def.entries?.[0]];
      if (first) view.anchors.start = { ...first };
    }
    if (!view.anchors.vantage) {
      const [x, y, z] = view.vantage.pos;
      view.anchors.vantage = { x, y, z, heading: 0, radius: 0 };
    }
    return view;
  }

  #applyStage(view) {
    const { game } = this;
    const fogColor = new THREE.Color(view.fog.color);
    game.scene.fog = new THREE.FogExp2(fogColor, view.fog.density);
    game.scene.background = fogColor.clone();
    game.camera.far = view.far;
    game.camera.near = view.near;
    game.camera.updateProjectionMatrix();
    this.#applyPixelRatio();
  }

  #applyPixelRatio() {
    const renderer = this.game.renderer;
    if (!renderer?.setPixelRatio) return;
    const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    const target = Math.min(dpr, RENDER.quality === 'low' ? LOW_PIXEL_RATIO : RENDER.pixelRatioMax);
    if (renderer.getPixelRatio?.() !== target) renderer.setPixelRatio(target);
  }

  /** Hand the view to everyone who draws in it. A failure in one system never stops the others. */
  #hookUp(view, def, placeId) {
    const { game } = this;
    const hooks = [
      ['lighting', () => game.lighting?.attach(view)],
      ['crowd', () => game.crowd?.setView(view, def)],
      ['npcActors', () => game.npcActors?.setPlace(placeId, view)],
      ['cameraRig', () => game.cameraRig?.setLimits(view.camera)],
    ];
    for (const [name, hook] of hooks) {
      try {
        hook();
      } catch (error) {
        this.#fail(placeId, name, error);
        console.error(`[places] ${placeId}: ${name} could not take the new place`, error);
      }
    }
  }

  // --- Teardown ---------------------------------------------------------------------------------

  /** Remember where each resource has been seen; ones seen in two places are the kit's shared ones. */
  #noteResources(root, placeId) {
    const { geometries, materials: mats, textures: texs } = collect(root);
    for (const resource of [...geometries, ...mats, ...texs]) {
      let places = this.seenIn.get(resource);
      if (!places) this.seenIn.set(resource, (places = new Set()));
      places.add(placeId);
    }
  }

  #release(previous) {
    const { game } = this;
    const { view, placeId } = previous;
    try {
      view.dispose?.();
    } catch (error) {
      this.#fail(placeId, 'dispose', error);
      console.error(`[places] dispose of "${placeId}" failed`, error);
    }
    const old = collect(view.group);
    // Anything still drawn elsewhere (the new place, the player, crowd, NPCs, the ride scene) stays.
    const live = collect(game.scene);
    if (game.ride?.scene) mergeInto(live, collect(game.ride.scene));
    const keep = (resource, liveSet) =>
      liveSet.has(resource) || resource.userData?.shared || resource.userData?.keep || (this.seenIn.get(resource)?.size ?? 0) > 1;
    let freed = 0;
    for (const g of old.geometries) if (!keep(g, live.geometries)) (g.dispose(), freed++);
    for (const m of old.materials) if (!keep(m, live.materials)) (m.dispose(), freed++);
    for (const t of old.textures) if (!keep(t, live.textures)) (t.dispose(), freed++);
    // Detach the old tree so nothing (an event listener, a stale reference) keeps it alive.
    view.group.traverse?.((o) => {
      if (o.isInstancedMesh) o.dispose?.();
    });
    view.group.clear?.();
    return freed;
  }

  #fail(placeId, stage, error) {
    this.failures.push({ placeId, stage, message: String(error?.message ?? error) });
    if (this.failures.length > 40) this.failures.shift();
  }
}

// --- Helpers ---------------------------------------------------------------------------------------

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function sanitizeFog(fog) {
  const out = { color: '#202024', density: 0.01 };
  if (fog && typeof fog === 'object') {
    if (typeof fog.color === 'string' || typeof fog.color === 'number' || fog.color?.isColor) out.color = fog.color?.isColor ? `#${fog.color.getHexString()}` : fog.color;
    if (Number.isFinite(fog.density) && fog.density >= 0) out.density = fog.density;
    if (Number.isFinite(fog.phaseMix)) out.phaseMix = fog.phaseMix;
  }
  return out;
}

/** The origin if it is walkable, else the centre of the first walk rect (fallback anchors go here). */
function fallbackCentre(rects) {
  const inside = rects.some(([x0, z0, x1, z1]) => 0 >= Math.min(x0, x1) && 0 <= Math.max(x0, x1) && 0 >= Math.min(z0, z1) && 0 <= Math.max(z0, z1));
  if (inside) return [0, 0];
  const [x0, z0, x1, z1] = rects[0];
  return [(x0 + x1) / 2, (z0 + z1) / 2];
}

function fallbackRadius(rects) {
  const [x0, z0, x1, z1] = rects[0];
  return Math.max(0.2, Math.min(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 2 - 0.3);
}

/** Every geometry, material and texture reachable from an object tree. */
function collect(root) {
  const geometries = new Set();
  const mats = new Set();
  const texs = new Set();
  const addMaterial = (material) => {
    if (!material || mats.has(material)) return;
    mats.add(material);
    for (const slot of TEXTURE_SLOTS) if (material[slot]?.isTexture) texs.add(material[slot]);
    for (const value of Object.values(material.uniforms ?? {})) {
      const v = value?.value;
      if (v?.isTexture) texs.add(v);
      else if (Array.isArray(v)) for (const item of v) if (item?.isTexture) texs.add(item);
    }
  };
  root?.traverse?.((object) => {
    if (object.geometry?.isBufferGeometry) geometries.add(object.geometry);
    if (Array.isArray(object.material)) object.material.forEach(addMaterial);
    else addMaterial(object.material);
    if (object.isScene) {
      if (object.background?.isTexture) texs.add(object.background);
      if (object.environment?.isTexture) texs.add(object.environment);
    }
  });
  return { geometries, materials: mats, textures: texs };
}

function mergeInto(into, from) {
  for (const key of ['geometries', 'materials', 'textures']) for (const item of from[key]) into[key].add(item);
}
