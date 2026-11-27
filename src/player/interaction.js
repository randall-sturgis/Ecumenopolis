// Owner: P7 — minimal working version from the skeleton (nearest anchor → prompt; E → menu or exit).
import { PLAYER } from '../config.js';
import { listActions } from '../sim/index.js';
import { NPCS } from '../data/npcs.js';

const FACING_WEIGHT = 0.6; // metres of "nearness" credited to something straight ahead

/**
 * What E would use right now: the nearest hotspot, exit or named person within reach, preferring what the
 * player faces. Shows the prompt line; E opens the hotspot's action menu or uses the exit.
 */
export class Interaction {
  constructor(game) {
    this.game = game;
    this.target = null; // { kind: 'hotspot' | 'exit' | 'npc', id, label, item }
  }

  update() {
    const { game } = this;
    if (game.mode !== 'playing' || game.ui.isModal || !game.view || !game.def) {
      this.target = null;
      game.ui.setPrompt(null);
      return;
    }
    this.target = this.#find();
    game.ui.setPrompt(this.target ? this.#promptFor(this.target) : null);
  }

  #find() {
    const { game } = this;
    const { view, def, player } = game;
    const p = player.position;
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    let best = null;
    let bestScore = Infinity;
    const consider = (kind, item, anchor, label) => {
      if (!anchor) return;
      const dx = anchor.x - p.x;
      const dz = anchor.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > (anchor.radius || PLAYER.reach)) return;
      const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      const score = d - facing * FACING_WEIGHT;
      if (score < bestScore) {
        bestScore = score;
        best = { kind, id: item.id, label, item };
      }
    };
    for (const hotspot of def.hotspots ?? []) {
      if (!hotspot.actions?.length) continue; // pose-only anchors (bay, vatStation, carrels)
      consider('hotspot', hotspot, view.anchors[hotspot.id], hotspot.label ?? hotspot.id);
    }
    for (const exit of def.exits ?? []) consider('exit', exit, view.anchors[exit.id], exit.label ?? exit.to ?? exit.id);
    // Named people standing nearby can be talked to directly.
    const npcId = game.npcActors?.nearest?.(p.x, p.z, PLAYER.reach);
    if (npcId && !best) best = { kind: 'npc', id: npcId, label: NPCS[npcId]?.name ?? npcId, item: { id: npcId } };
    return best;
  }

  #promptFor(target) {
    if (target.kind === 'exit') return target.item.locked ? `${target.label} · locked` : target.label;
    if (target.kind === 'npc') return `Talk to ${target.label}`;
    return target.label;
  }

  /** E: use what is in front of you. */
  use() {
    const { game } = this;
    const target = this.target;
    if (!target || game.mode !== 'playing' || game.ui.isModal) return;
    if (target.kind === 'exit') {
      game.travel.useExit(target.id);
      return;
    }
    const placeId = game.def.id;
    const where = target.kind === 'npc' ? { placeId, npcId: target.id } : { placeId, hotspotId: target.id };
    let options = [];
    try {
      options = listActions(game.sim, where) ?? [];
    } catch (error) {
      console.error('[interaction] listActions failed', error);
    }
    game.ui.showActionMenu(target.label, options);
  }

  /** Action options for a hotspot of the current place (used by R and other shortcuts). */
  optionsAt(hotspotId) {
    const { game } = this;
    try {
      return listActions(game.sim, { placeId: game.def.id, hotspotId }) ?? [];
    } catch {
      return [];
    }
  }
}
