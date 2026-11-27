// Owner: P6 — minimal working version from the skeleton (a figure per present NPC; no nameplates yet).
import * as THREE from 'three';
import { npcsAt } from '../sim/index.js';
import { NPCS } from '../data/npcs.js';
import { buildPerson } from './human.js';

const NPC_COAT = '#8a4a3a'; // named people stand out from the crowd palette (fallback when a def has none)

/**
 * Draws the named people who are present in the current place (§8.2), standing at their spot anchor
 * (`npc:<id>` if the builder made one, else beside the hotspot named by their schedule spot).
 */
export class NpcActors {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'npcActors';
    this.actors = new Map(); // npcId → { person, spot }
    this.placeId = null;
    this.view = null;
    this.checkAt = -1;
  }

  setPlace(placeId, view) {
    this.clear();
    this.placeId = placeId;
    this.view = view;
    this.checkAt = -1;
    if (this.group.parent !== this.game.scene) this.game.scene.add(this.group);
  }

  clear() {
    for (const { person } of this.actors.values()) {
      this.group.remove(person.root);
      person.root.userData.dispose?.();
    }
    this.actors.clear();
  }

  anchorFor(npcId, spot) {
    const anchors = this.view?.anchors ?? {};
    const own = anchors[`npc:${npcId}`];
    if (own) return own;
    const near = anchors[spot];
    if (near) return { x: near.x + 0.9, y: near.y, z: near.z + 0.9, heading: near.heading ?? 0 };
    return null;
  }

  update(dt, t) {
    if (!this.view || !this.placeId) return;
    // Who is here changes slowly; check about every game minute.
    if (Math.abs(t - this.checkAt) > 1 / 60) {
      this.checkAt = t;
      let present = [];
      try {
        present = npcsAt(this.placeId, t) ?? [];
      } catch {
        present = [];
      }
      const ids = new Set(present.map((p) => p.npcId));
      for (const [id, actor] of this.actors) {
        if (ids.has(id)) continue;
        this.group.remove(actor.person.root);
        actor.person.root.userData.dispose?.();
        this.actors.delete(id);
      }
      for (const { npcId, spot } of present) {
        if (this.actors.has(npcId)) continue;
        const anchor = this.anchorFor(npcId, spot);
        if (!anchor) continue;
        const person = buildPerson({ coat: NPCS[npcId]?.palette ?? NPC_COAT });
        person.root.position.set(anchor.x, anchor.y ?? 0, anchor.z);
        person.root.rotation.y = anchor.heading ?? 0;
        this.group.add(person.root);
        this.actors.set(npcId, { person, spot });
      }
    }
    for (const { person } of this.actors.values()) person.animate(dt, 0, null);
  }

  /** The present NPC nearest a point, within `radius` metres (for talking). */
  nearest(x, z, radius = 2) {
    let best = null;
    let bestDistance = radius;
    for (const [npcId, { person }] of this.actors) {
      const d = Math.hypot(person.root.position.x - x, person.root.position.z - z);
      if (d < bestDistance) {
        best = npcId;
        bestDistance = d;
      }
    }
    return best;
  }
}
