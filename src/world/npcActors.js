// Owner: P6 — the named people on stage (§8.2): each present NPC is a posable person in their own colours,
// standing (or sitting) at their spot, turning to look at you when you come near, with a nameplate that fades in
// at talking distance. They walk in when their hours begin and walk off when they end.
import * as THREE from 'three';
import { npcsAt } from '../sim/index.js';
import { NPCS } from '../data/npcs.js';
import { clamp, lerp, angleDelta } from '../core/math.js';
import { buildPerson } from './human.js';

const NPC_COAT = '#8a4a3a'; // named people stand out from the crowd palette (fallback when a def has none)
const PLATE_NEAR = 7; // metres: the nameplate shows inside this
const LOOK_NEAR = 4.5; // they look up at you inside this
const TURN_NEAR = 2.6; // and turn toward you inside this

// How each person holds themselves at work. 'ride' is seated facing forward (a stool, a table).
const POSTURE = {
  odile: { pose: 'lean' },
  brannoch: { pose: 'work', near: 'talk' },
  pell: { pose: 'work', near: 'talk' },
  hollis: { pose: 'stand', near: 'talk' },
  gadd: { pose: 'stand', near: 'talk' },
  tobin: { pose: 'work', near: 'talk', at: { tallowRow: { pose: 'lean', near: 'talk' } } },
  amaryn: { pose: 'stand', near: 'talk' },
  corvel: { pose: 'ride', near: 'ride', seated: true },
  fen: { pose: 'ride', near: 'ride', seated: true },
  imbry: { pose: 'stand', near: 'talk' },
  wick: { pose: 'queue', near: 'talk', scale: 0.74, look: { hairStyle: 'short', hem: false } },
  dask: { pose: 'stand', near: 'talk' },
  hessa: { pose: 'work', near: 'talk' },
  inspector: { pose: 'stand', near: 'talk', look: { hairStyle: 'cap', hem: true } },
  usher: { pose: 'stand', near: 'talk', look: { hairStyle: 'short', hem: true } },
};

// A few fixed looks so the regulars are recognisable from across the row.
const LOOKS = {
  odile: { hairStyle: 'scarf', hair: '#9a948a', skin: '#c99a74', hem: true },
  brannoch: { hairStyle: 'cap', skin: '#a87652', hem: false, legs: '#3a342c' },
  pell: { hairStyle: 'long', hair: '#2e2418', skin: '#d6aa86', hem: false },
  hollis: { hairStyle: 'short', hair: '#6a5440', skin: '#e3bd9b', hem: true, legs: '#2c3036' },
  gadd: { hairStyle: 'bald', skin: '#8a5a3c', hem: false, legs: '#34302c' },
  tobin: { hairStyle: 'short', hair: '#1e1a16', skin: '#b88660', hem: false },
  amaryn: { hairStyle: 'hood', skin: '#6a4430', hem: true, legs: '#c8ccd0' },
  corvel: { hairStyle: 'bald', skin: '#c2916a', hem: true, legs: '#3a3834' },
  fen: { hairStyle: 'long', hair: '#151515', skin: '#e3bd9b', hem: true, legs: '#2a2c2a' },
  imbry: { hairStyle: 'short', hair: '#b8b0a0', skin: '#f0caa8', hem: true, legs: '#20283a' },
  wick: { hairStyle: 'short', hair: '#5a3a28', skin: '#a87652', legs: '#47423a' },
  dask: { hairStyle: 'cap', skin: '#7c523a', hem: false, legs: '#2f2e2b' },
  hessa: { hairStyle: 'scarf', hair: '#4a3422', skin: '#c99a74', hem: false, legs: '#3c4044' },
};

/** A small canvas nameplate: the name, and the role underneath. */
function nameplate(name, role, accent) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  ctx.font = `600 40px ${sans}`;
  const nameWidth = ctx.measureText(name).width;
  ctx.font = `26px ${sans}`;
  const roleWidth = role ? ctx.measureText(role).width : 0;
  canvas.width = Math.ceil(Math.max(nameWidth, roleWidth) + 48);
  canvas.height = role ? 96 : 60;
  ctx.fillStyle = 'rgba(14, 13, 11, 0.78)';
  const r = 14;
  ctx.beginPath();
  ctx.roundRect?.(0, 0, canvas.width, canvas.height, r);
  if (!ctx.roundRect) ctx.rect(0, 0, canvas.width, canvas.height);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 6, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f2e4c4';
  ctx.font = `600 40px ${sans}`;
  ctx.fillText(name, canvas.width / 2 + 3, role ? 32 : 31);
  if (role) {
    ctx.fillStyle = '#b8a888';
    ctx.font = `26px ${sans}`;
    ctx.fillText(role, canvas.width / 2 + 3, 72);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false, opacity: 0 });
  const sprite = new THREE.Sprite(material);
  const height = role ? 0.3 : 0.19;
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
  sprite.renderOrder = 10;
  sprite.userData.dispose = () => {
    texture.dispose();
    material.dispose();
  };
  return sprite;
}

/**
 * Draws the named people who are present in the current place (§8.2), at their spot anchor (`npc:<id>` if the
 * builder made one, else just across the hotspot named by their schedule spot, facing the player's side).
 */
export class NpcActors {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'npcActors';
    this.actors = new Map(); // npcId → actor
    this.leaving = [];
    this.placeId = null;
    this.view = null;
    this.checkAt = -1;
    this.age = 0; // seconds since the place was set: arrivals before ~1 s just "were there"
  }

  setPlace(placeId, view) {
    this.clear();
    this.placeId = placeId;
    this.view = view;
    this.checkAt = -1;
    this.age = 0;
    if (this.group.parent !== this.game.scene) this.game.scene.add(this.group);
  }

  clear() {
    for (const actor of this.actors.values()) this.#drop(actor);
    for (const actor of this.leaving) this.#drop(actor);
    this.actors.clear();
    this.leaving = [];
  }

  #drop(actor) {
    this.group.remove(actor.root);
    actor.person.dispose();
    actor.plate.userData.dispose();
  }

  /** Where someone stands for a spot: { x, y, z, heading }. */
  anchorFor(npcId, spot) {
    const anchors = this.view?.anchors ?? {};
    const own = anchors[`npc:${npcId}`];
    if (own) return { x: own.x, y: own.y ?? 0, z: own.z, heading: own.heading ?? 0, own: true };
    const near = anchors[spot];
    if (!near) return null;
    // The hotspot anchor is where the player stands, facing the hotspot: stand across from it, facing back.
    const h = near.heading ?? 0;
    const back = POSTURE[npcId]?.seated ? 1.05 : 1.25;
    return { x: near.x + Math.sin(h) * back, y: near.y ?? 0, z: near.z + Math.cos(h) * back, heading: h + Math.PI };
  }

  #make(npcId, spot, anchor, walkIn) {
    const def = NPCS[npcId] ?? {};
    const posture = { ...(POSTURE[npcId] ?? { pose: 'stand', near: 'talk' }), ...(POSTURE[npcId]?.at?.[this.placeId] ?? {}) };
    const person = buildPerson({ seed: `npc:${npcId}`, coat: def.palette ?? NPC_COAT, ...(LOOKS[npcId] ?? {}), ...(posture.look ?? {}) });
    const root = new THREE.Group();
    root.name = `npc:${npcId}`;
    root.add(person.root);
    if (posture.scale) person.root.scale.setScalar(posture.scale);
    const plate = nameplate(def.name ?? npcId, def.role ?? '', def.palette ?? NPC_COAT);
    plate.position.y = 2.2 * (posture.scale ?? 1) + 0.12;
    root.add(plate);
    root.position.set(anchor.x, anchor.y ?? 0, anchor.z);
    root.rotation.y = anchor.heading ?? 0;
    const actor = { npcId, spot, person, plate, root, anchor, posture, pace: 0, heading: anchor.heading ?? 0, walk: null };
    if (walkIn) {
      // Walk in from a few metres behind the spot.
      const h = anchor.heading ?? 0;
      root.position.set(anchor.x - Math.sin(h) * 5, anchor.y ?? 0, anchor.z - Math.cos(h) * 5);
      actor.walk = { x: anchor.x, z: anchor.z, then: null };
    }
    this.group.add(root);
    return actor;
  }

  update(dt, t) {
    if (!this.view || !this.placeId) return;
    this.age += dt;
    // Who is here changes slowly; check about every game minute.
    if (Math.abs(t - this.checkAt) > 1 / 60) {
      this.checkAt = t;
      let present = [];
      try {
        present = npcsAt(this.placeId, t, this.game.sim) ?? [];
      } catch {
        present = [];
      }
      const ids = new Set(present.map((p) => p.npcId));
      for (const [id, actor] of this.actors) {
        if (ids.has(id)) continue;
        this.actors.delete(id);
        if (this.age < 1 || this.game.mode !== 'playing') {
          this.#drop(actor);
          continue;
        }
        // Off home: walk away from the spot and fade out of the scene.
        const h = actor.heading;
        actor.walk = { x: actor.root.position.x - Math.sin(h) * 6, z: actor.root.position.z - Math.cos(h) * 6, then: 'gone' };
        actor.life = 5;
        this.leaving.push(actor);
      }
      for (const { npcId, spot } of present) {
        if (this.actors.has(npcId)) continue;
        const anchor = this.anchorFor(npcId, spot);
        if (!anchor) continue;
        this.actors.set(npcId, this.#make(npcId, spot, anchor, this.age > 1 && this.game.mode === 'playing'));
      }
    }

    const p = this.game.player?.position;
    const playing = this.game.mode === 'playing' || this.game.mode === 'skipping';
    for (const actor of this.actors.values()) this.#animate(actor, dt, p, playing);
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const actor = this.leaving[i];
      actor.life -= dt;
      this.#animate(actor, dt, null, false);
      if (actor.life <= 0 || !actor.walk) {
        this.#drop(actor);
        this.leaving.splice(i, 1);
      }
    }
  }

  #animate(actor, dt, p, playing) {
    const { root, person, plate, posture } = actor;
    let pose = posture.pose === 'stand' ? null : posture.pose;
    let pace = 0;
    if (actor.walk) {
      const dx = actor.walk.x - root.position.x;
      const dz = actor.walk.z - root.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) {
        actor.walk = null;
      } else {
        const step = Math.min(d, 1.2 * dt);
        root.position.x += (dx / d) * step;
        root.position.z += (dz / d) * step;
        root.rotation.y += angleDelta(root.rotation.y, Math.atan2(dx, dz)) * clamp(dt * 8);
        pace = 0.55;
        pose = null;
      }
    }
    let distance = Infinity;
    if (p) distance = Math.hypot(p.x - root.position.x, p.z - root.position.z);
    if (!actor.walk) {
      // Turn toward the player when they come close (seated people only turn their heads).
      let want = actor.heading;
      if (distance < TURN_NEAR && !posture.seated && playing) want = Math.atan2(p.x - root.position.x, p.z - root.position.z);
      root.rotation.y += angleDelta(root.rotation.y, want) * clamp(dt * 3);
      if (distance < TURN_NEAR && posture.near && playing) pose = posture.near === 'stand' ? null : posture.near;
    }
    person.lookAt(distance < LOOK_NEAR && playing ? p.x : null, p?.z);
    person.animate(dt, pace, pose);
    // The nameplate fades in at talking distance.
    const want = distance < PLATE_NEAR && playing ? 1 : 0;
    plate.material.opacity = lerp(plate.material.opacity, want, clamp(dt * 5));
    plate.visible = plate.material.opacity > 0.02;
  }

  /** The present NPC nearest a point, within `radius` metres (for talking). */
  nearest(x, z, radius = 2) {
    let best = null;
    let bestDistance = radius;
    for (const [npcId, { root }] of this.actors) {
      const d = Math.hypot(root.position.x - x, root.position.z - z);
      if (d < bestDistance) {
        best = npcId;
        bestDistance = d;
      }
    }
    return best;
  }
}
