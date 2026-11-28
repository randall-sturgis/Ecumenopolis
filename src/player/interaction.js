// Owner: P7 — what E would use: the nearest hotspot, exit or named person in reach (favouring what you face), the
// prompt line with its second line (opening hours, who is there, the fare and minutes, a locked exit's reason),
// and E itself: a hotspot's menu from listActions, or the exit through the travel system.
import { PLAYER } from '../config.js';
import { clock, cr, dur } from '../core/format.js';
import { listActions, canUseExit, npcsAt, isOpen, talkOptions, select } from '../sim/index.js';
import { NPCS } from '../data/npcs.js';

const FACING_WEIGHT = 0.6; // metres of "nearness" credited to something straight ahead
const STICKY = 0.25; // metres of preference for the current target, so the prompt does not flicker between two
const MODE_TEXT = { walk: 'walk', lift: 'lift', express: 'Ring Line', freight: 'freight lift' };

/**
 * What E would use right now: the nearest hotspot, exit or named person within reach, preferring what the
 * player faces. Shows the prompt line; E opens the hotspot's action menu or uses the exit.
 */
export class Interaction {
  constructor(game) {
    this.game = game;
    this.target = null; // { kind: 'hotspot' | 'exit' | 'npc', id, label, item }
    this.subCache = { key: '', value: null };
  }

  update() {
    const { game } = this;
    if (game.mode !== 'playing' || game.ui.isModal || game.ui.observing || !game.view || !game.def || game.travel?.moving || game.player?.pose) {
      this.target = null;
      game.ui.setPrompt(null);
      return;
    }
    this.target = this.#find();
    if (!this.target) {
      game.ui.setPrompt(null);
      return;
    }
    const { main, sub, tone } = this.#promptFor(this.target);
    game.ui.setPrompt(main, 'E', sub, tone);
  }

  #find() {
    const { game } = this;
    const { view, def, player } = game;
    const p = player.position;
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    let best = null;
    let bestScore = Infinity;
    const previous = this.target;
    const consider = (kind, item, anchor, label) => {
      if (!anchor) return;
      const dx = anchor.x - p.x;
      const dz = anchor.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > Math.max(anchor.radius || 0, PLAYER.reach)) return;
      const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      let score = d - facing * FACING_WEIGHT;
      if (previous && previous.kind === kind && previous.id === item.id) score -= STICKY;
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
    // Named people standing nearby can be talked to directly, when nothing else is closer.
    const npcId = game.npcActors?.nearest?.(p.x, p.z, PLAYER.reach);
    if (npcId && NPCS[npcId]) {
      const spot = game.npcActors?.actors?.get?.(npcId)?.root?.position;
      const d = spot ? Math.hypot(spot.x - p.x, spot.z - p.z) : PLAYER.reach;
      if (!best || d + 0.4 < bestScore) best = { kind: 'npc', id: npcId, label: NPCS[npcId]?.name ?? npcId, item: { id: npcId } };
    }
    return best;
  }

  /** { main, sub, tone } for the prompt. Cached per target per game minute. */
  #promptFor(target) {
    const state = this.game.sim;
    const key = `${target.kind}:${target.id}:${state ? Math.floor(state.t * 60) : 0}:${state?.credits}`;
    if (this.subCache.key === key) return this.subCache.value;
    let value;
    try {
      value = this.#describe(target);
    } catch {
      value = { main: target.label, sub: '', tone: '' };
    }
    this.subCache = { key, value };
    return value;
  }

  #describe(target) {
    const { game } = this;
    const state = game.sim;
    const def = game.def;
    if (target.kind === 'npc') {
      const npc = NPCS[target.id];
      return { main: `Talk to ${target.label}`, sub: npc?.role ?? '', tone: '' };
    }
    if (target.kind === 'exit') {
      const exit = target.item;
      if (exit.locked) return { main: target.label, sub: exit.locked, tone: 'locked' };
      const check = state ? canUseExit(state, def.id, exit.id) : null;
      if (check && check.ok === false) return { main: target.label, sub: check.reason ?? exit.reason ?? 'The way is shut.', tone: 'locked' };
      const mode = check?.mode ?? exit.mode;
      const minutes = check?.minutes ?? exit.minutes;
      const fare = check?.fare ?? exit.fare;
      const parts = [MODE_TEXT[mode] ?? mode, minutes ? dur(minutes) : '', fare ? cr(Math.round(fare * 10)) : ''].filter(Boolean);
      return { main: target.label, sub: parts.join(' · '), tone: '' };
    }
    // A hotspot: its hours, and who is standing at it.
    const spot = target.item;
    const parts = [];
    let tone = '';
    if (spot.hours && state) {
      const schedule = def.lightSchedule ?? 'ostrevane';
      const open = isOpen({ hours: spot.hours, days: spot.days }, state.t, schedule);
      if (open) parts.push(`open until ${clock(spot.hours[1] % 24)}`);
      else {
        parts.push(`closed · opens ${clock(spot.hours[0])}${spot.days ? ' (not every day)' : ''}`);
        tone = 'closed';
      }
    } else if (spot.days && state) {
      const open = isOpen({ days: spot.days }, state.t, def.lightSchedule ?? 'ostrevane');
      if (!open) {
        parts.push('closed today');
        tone = 'closed';
      }
    }
    if (state) {
      try {
        // The short name ('Sister Amaryn', 'The inspector'), lower-cased after the first ('Hessa and the usher').
        const here = (npcsAt(def.id, state.t, state) ?? []).filter((n) => n.spot === spot.id)
          .map((n, i) => { const name = NPCS[n.npcId]?.short ?? NPCS[n.npcId]?.name ?? n.npcId; return i ? name.replace(/^The /, 'the ') : name; });
        if (here.length) parts.push(`${here.join(' and ')} ${here.length > 1 ? 'are' : 'is'} here`);
      } catch {
        // who is about is a nicety
      }
    }
    return { main: target.label, sub: parts.join(' · '), tone };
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
    const { sub } = this.#promptFor(target);
    const lines = [];
    if (sub) lines.push(sub.charAt(0).toUpperCase() + sub.slice(1) + '.');
    // Talking opens with one state-aware line from the person (§8.2), when they are here.
    const talkId = target.kind === 'npc' ? target.id : options.find((o) => o.id === 'talk' && o.enabled)?.ctx?.arg;
    if (talkId && options.some((o) => o.id === 'talk' && o.enabled)) {
      try {
        const line = talkOptions(game.sim, talkId)?.line;
        if (line) lines.push(line);
      } catch {
        // no line is fine
      }
    }
    // Clocking in bare-faced in bad air: the shift is hours in it, and F is easy to forget (§5.1).
    if (options.some((o) => o.id === 'work:clockIn' && o.enabled !== false)) {
      const warning = maskWarning(game.sim);
      if (warning) lines.push(warning);
    }
    game.ui.showActionMenu(target.label, options, lines);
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

/** 'Mask off in air D…' when the air here is bad and you own a mask you are not wearing; else ''. */
export function maskWarning(state) {
  const mask = state?.inventory?.mask;
  if (!mask?.owned || mask.on) return '';
  let air = null;
  try {
    air = select.airGrade(state);
  } catch {
    return '';
  }
  if (!air || !['D', 'E'].includes(air.grade)) return '';
  return mask.cartridgeHours > 0
    ? `Mask off, and the air here is ${air.grade} ${air.aq}. F puts it on before the hours start.`
    : `The air here is ${air.grade} ${air.aq}, and your mask cartridge is spent.`;
}
