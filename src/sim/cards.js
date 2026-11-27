// Owner: P3 — stub from skeleton. offer() never deals yet; choose() and applyEffects() work.
import { CARDS, cardDef } from '../data/cards.js';
import { NEEDS } from '../config.js';
import { clamp } from '../core/math.js';
import { chance } from '../core/rng.js';
import { earn, spend, toTenths } from './economy.js';
import { add } from './inventory.js';
import { onset } from './health.js';

export const defaults = {};

/** Maybe deal a card from `pool` ('shift' | 'queue' | 'moment' | 'npc'). Sets state.pendingCard. Returns the card or null. */
export function offer(state, pool, ctx = {}) {
  return null;
}

/** Apply an effects object (§8.3 vocabulary). Returns SimEvent[]. */
export function applyEffects(state, effects = {}) {
  const events = [];
  if (effects.credits) {
    const ok = effects.credits > 0 ? earn(state, effects.credits, 'card') : spend(state, -effects.credits, 'card');
    if (ok) events.push({ type: 'money', delta: toTenths(effects.credits), reason: 'card' });
  }
  for (const [need, delta] of Object.entries(effects.needs ?? {})) {
    if (NEEDS.stored.includes(need)) state.needs[need] = clamp(state.needs[need] + delta, 0, 100);
  }
  if (effects.standing && state.job.id) state.job.standing = clamp(state.job.standing + effects.standing, 0, 100);
  for (const [npcId, delta] of Object.entries(effects.regard ?? {})) {
    if (state.npcs[npcId]) state.npcs[npcId].regard = clamp(state.npcs[npcId].regard + delta, 0, 100);
  }
  if (effects.minutes) {
    if (state.busy) state.busy.untilH = Math.max(state.t, state.busy.untilH + effects.minutes / 60);
    else state.t += Math.max(0, effects.minutes) / 60;
  }
  if (effects.item) add(state, effects.item.id, effects.item.qty ?? 1);
  if (effects.condition) events.push(...onset(state, effects.condition));
  if (effects.flag) Object.assign(state.flags, effects.flag);
  if (effects.log) {
    state.log.push({ t: state.t, text: effects.log, kind: 'plain' });
    events.push({ type: 'log', text: effects.log, kind: 'plain' });
  }
  if (effects.chance) {
    const branch = chance(state, effects.chance.p) ? effects.chance.effects : effects.chance.else;
    if (branch) events.push(...applyEffects(state, branch));
  }
  return events;
}

/** Choose option `choiceIndex` of the pending card. Returns a Result. */
export function choose(state, choiceIndex) {
  const pending = state.pendingCard;
  if (!pending) return { ok: false, text: 'No card to choose.', minutes: 0, events: [] };
  const card = cardDef(pending.cardId);
  const choice = card?.choices?.[choiceIndex];
  if (!choice) return { ok: false, text: 'No such choice.', minutes: 0, events: [] };
  state.pendingCard = null;
  const events = applyEffects(state, choice.effects);
  return { ok: true, text: choice.label, minutes: choice.effects?.minutes ?? 0, events };
}

export { CARDS };
