// Owner: P3. Cards (§8.3): dealing (offer), the effects vocabulary (applyEffects) and choosing (choose).
// A pending card (state.pendingCard) pauses the sim until it is chosen. Cards that come up while another is
// pending, or while you are busy, wait in state.world.cardQueue and are dealt when you are free.
import { CARDS, cardDef } from '../data/cards.js';
import { PLACES } from '../data/places.js';
import { NEEDS, CARDS as C } from '../config.js';
import { clamp } from '../core/math.js';
import { cr } from '../core/format.js';
import { chance, weighted } from '../core/rng.js';
import { dayOf, localHour, localWeekday } from './clock.js';
import { earn, spend, toTenths, canAfford } from './economy.js';
import { add, remove, count } from './inventory.js';
import { onset } from './health.js';

export const defaults = {
  world: {
    cardsSeen: {}, // cardId → game day last dealt
    cardQueue: [], // [{ cardId, pool, ctx }] waiting for a free moment
    momentDay: 0,
    momentsToday: 0,
    roamSince: null, // when the current stretch of free roam began (see goals.evaluate)
  },
};

const LOG_SIZE = 80;
// DESIGN: moments are a free-roam thing (§8.3). advance() is called in tiny steps while the player walks the
// Row; bulk advances (debug time jumps, the balance bots) step 0.1 h at a time. Moments are only dealt when
// the last substep was shorter than this, so a headless jump of hours never stops on a moment card.
export const FREE_ROAM_MAX_STEP = 0.05;
const ROAM_SETTLE_HOURS = 0.25;
// Days before the same card can come round again, by pool (a card's own cooldownDays wins).
const COOLDOWN = { moment: 4, queue: 2, shift: 2, npc: 0 };

/** Push a line onto the message log ring and return its SimEvent. */
export function logEvent(state, text, kind = 'plain') {
  state.log.push({ t: state.t, text, kind });
  if (state.log.length > LOG_SIZE) state.log.splice(0, state.log.length - LOG_SIZE);
  return { type: 'log', text, kind };
}

/** Is the player coughing (low breath or the grey cough)? */
export function coughing(state) {
  return state.needs.air < NEEDS.air.coughBelow || state.body.conditions.some((c) => c.id === 'greyCough');
}

function inHours(h, [a, b]) {
  return a <= b ? h >= a && h < b : h >= a || h < b;
}

/** The job whose shift is running (day labour may run without a job id), else the held job. */
function jobNow(state, ctx) {
  return ctx.jobId ?? state.job.shift?.jobId ?? state.job.id;
}

/** Does `card` fit this moment? (`when` is described in data/cards.js.) */
export function eligible(state, card, ctx = {}, { ignoreCooldown = false } = {}) {
  const w = card.when ?? {};
  const placeId = ctx.placeId ?? state.location.placeId;
  const place = PLACES[placeId];
  const seen = state.world.cardsSeen?.[card.id];
  const day = dayOf(state.t);
  if (card.once && seen != null) return false;
  const cooldown = card.cooldownDays ?? COOLDOWN[card.pool] ?? 0;
  // ignoreCooldown lifts only the pool's default; a card's own cooldownDays (a story that should not come
  // round again soon) always holds.
  if ((!ignoreCooldown || card.cooldownDays != null) && seen != null && cooldown > 0 && day - seen < cooldown) return false;
  if (w.places && !w.places.includes(placeId)) return false;
  if (w.jobs && !w.jobs.includes(jobNow(state, ctx))) return false;
  if (w.minDay != null && day < w.minDay) return false;
  if (w.maxDay != null && day > w.maxDay) return false;
  for (const [need, v] of Object.entries(w.needBelow ?? {})) if (!(state.needs[need] < v)) return false;
  for (const [need, v] of Object.entries(w.needAbove ?? {})) if (!(state.needs[need] > v)) return false;
  for (const [key, v] of Object.entries(w.flags ?? {})) if (state.flags[key] !== v) return false;
  for (const key of w.notFlags ?? []) if (state.flags[key]) return false;
  if (w.hours && !inHours(localHour(state.t, place?.lightSchedule), w.hours)) return false;
  if (w.weekdays && !w.weekdays.includes(localWeekday(state.t, place?.lightSchedule))) return false;
  for (const [npcId, min] of Object.entries(w.regard ?? {})) if ((state.npcs[npcId]?.regard ?? 0) < min) return false;
  for (const [npcId, max] of Object.entries(w.regardBelow ?? {})) if ((state.npcs[npcId]?.regard ?? 0) >= max) return false;
  if (w.housed === true && state.housing.status !== 'housed') return false;
  if (w.homeless === true && !['lockedOut', 'evicted'].includes(state.housing.status)) return false;
  if (w.hotspots && !w.hotspots.includes(ctx.hotspotId)) return false;
  if (w.actions && !w.actions.includes(ctx.actionId)) return false;
  if (w.condition && !state.body.conditions.some((c) => c.id === w.condition)) return false;
  if (w.credits != null && !canAfford(state, w.credits)) return false;
  if (w.coughing === true && !coughing(state)) return false;
  // home: the player lives there (an address: housed, in arrears or under notice), e.g. 'cell' for the hive.
  if (w.home != null && !(state.housing.home === w.home && ['housed', 'arrears', 'notice'].includes(state.housing.status))) return false;
  if (w.masked === true && !(state.inventory.mask?.owned && state.inventory.mask?.on)) return false;
  if (w.items && !w.items.some((id) => count(state, id) > 0)) return false;
  // shiftPhase: 'mid' for the half-shift card, 'late' for the 75% one (ctx.shiftPhase, set by work.stepWork).
  if (w.shiftPhase && ctx.shiftPhase !== w.shiftPhase) return false;
  return true;
}

/** Set a card pending now (or queue it if one already is). Returns SimEvent[] ({ type: 'card' } when dealt). */
export function dealCard(state, cardId, pool = null, ctx = {}) {
  const def = cardDef(cardId);
  if (!def) return [];
  const entry = { cardId, pool: pool ?? def.pool, ctx: { placeId: state.location.placeId, ...ctx } };
  if (state.pendingCard) {
    state.world.cardQueue ??= [];
    state.world.cardQueue.push(entry);
    return [];
  }
  state.pendingCard = entry;
  state.world.cardsSeen ??= {};
  state.world.cardsSeen[cardId] = dayOf(state.t);
  return [{ type: 'card', cardId }];
}

/** Queue a card to be dealt at the next free moment (not busy, nothing pending). */
export function queueCard(state, cardId, pool = null, ctx = {}) {
  const def = cardDef(cardId);
  if (!def) return;
  state.world.cardQueue ??= [];
  if (state.world.cardQueue.some((q) => q.cardId === cardId)) return;
  state.world.cardQueue.push({ cardId, pool: pool ?? def.pool, ctx: { placeId: state.location.placeId, ...ctx } });
}

/** Deal the next queued card if the player is free. Returns SimEvent[]. */
export function stepCards(state) {
  const queue = state.world.cardQueue;
  if (!queue?.length || state.pendingCard || state.busy || state.ended) return [];
  const next = queue.shift();
  return dealCard(state, next.cardId, next.pool, next.ctx);
}

function chanceFor(state, pool) {
  if (pool === 'moment') {
    const hour = localHour(state.t, PLACES[state.location.placeId]?.lightSchedule);
    // Kindnesses and indignities come 1–3 a day: a little more eagerly if none has come by the afternoon.
    return state.world.momentsToday === 0 && hour >= 12 ? C.moment.chancePerHour * 2 : C.moment.chancePerHour;
  }
  if (pool === 'queue') return C.queue.chance;
  return 1;
}

/**
 * Maybe deal a card from `pool` ('shift' | 'queue' | 'moment' | 'npc'). Sets state.pendingCard. Returns the
 * card or null. The pool's own odds apply (moment 12% an hour, queue 25%, shift and npc always) unless
 * ctx.force. ctx: { placeId?, hotspotId?, actionId?, jobId?, force? }.
 */
export function offer(state, pool, ctx = {}) {
  if (state.pendingCard || state.ended) return null;
  const day = dayOf(state.t);
  if (pool === 'moment' && !ctx.force) {
    if (state.world.momentDay !== day) {
      state.world.momentDay = day;
      state.world.momentsToday = 0;
    }
    if (state.world.momentsToday >= C.moment.perDay[1]) return null;
    const step = state.t - (state.world.lastEvalT ?? state.t);
    if (step > FREE_ROAM_MAX_STEP) return null;
    // … and only after a little while on foot: never in the first minutes after a jump, a ride or a load.
    if (state.t - (state.world.roamSince ?? -Infinity) < ROAM_SETTLE_HOURS) return null;
  }
  if (!ctx.force && !chance(state, chanceFor(state, pool))) return null;

  const full = { placeId: state.location.placeId, ...ctx };
  const fits = (opts) => CARDS.filter((card) => card.pool === pool && (card.weight ?? 1) > 0 && eligible(state, card, full, opts));
  let candidates = fits();
  // A shift always has its card: if every fitting card was seen lately, let the one seen longest ago come
  // round again (never a `once` card, nor one inside its own cooldownDays).
  if (!candidates.length && pool !== 'moment') {
    const seen = (card) => state.world.cardsSeen?.[card.id] ?? -Infinity;
    const again = fits({ ignoreCooldown: true });
    const oldest = Math.min(...again.map(seen));
    candidates = again.filter((card) => seen(card) === oldest);
  }
  if (!candidates.length) return null;
  if (pool === 'moment') {
    // Kind moments come up at least as often as indignities (§0): pick the side first, then the card.
    const kind = candidates.filter((c) => c.kind === 'kind');
    const other = candidates.filter((c) => c.kind !== 'kind');
    if (kind.length && other.length) candidates = chance(state, 0.5) ? kind : other;
  }
  const card = weighted(state, candidates);
  delete full.force;
  dealCard(state, card.id, pool, full);
  if (pool === 'moment') state.world.momentsToday = (state.world.momentsToday ?? 0) + 1;
  return card;
}

function changeRegardBy(state, npcId, delta) {
  if (!state.npcs[npcId]) return;
  state.npcs[npcId].regard = clamp(state.npcs[npcId].regard + delta, 0, 100);
}

/**
 * Apply an effects object (§8.3 vocabulary: credits, needs, standing, regard, minutes, item, condition, flag,
 * log, chance). Returns SimEvent[]. opts.label names a wait that `minutes` starts when nothing is busy.
 */
export function applyEffects(state, effects = {}, opts = {}) {
  const events = [];
  if (!effects) return events;
  if (effects.credits) {
    if (effects.credits > 0) {
      const got = earn(state, effects.credits, opts.reason ?? 'A moment');
      if (got) events.push({ type: 'money', delta: got, reason: opts.reason ?? 'A moment' });
    } else {
      // Take what there is: a card never leaves credits negative.
      const want = Math.min(toTenths(-effects.credits), state.credits);
      if (want > 0 && spend(state, want / 10, opts.reason ?? 'A moment')) events.push({ type: 'money', delta: -want, reason: opts.reason ?? 'A moment' });
    }
  }
  for (const [need, delta] of Object.entries(effects.needs ?? {})) {
    if (NEEDS.stored.includes(need)) state.needs[need] = clamp(state.needs[need] + delta, 0, 100);
  }
  // (A warning or dismissal that this causes is settled by work.stepWork on the next step.)
  if (effects.standing && state.job.id) state.job.standing = clamp(state.job.standing + effects.standing, 0, 100);
  for (const [npcId, delta] of Object.entries(effects.regard ?? {})) changeRegardBy(state, npcId, delta);
  if (effects.minutes) {
    const hours = effects.minutes / 60;
    if (state.busy) {
      state.busy.untilH = Math.max(state.t, state.busy.untilH + hours);
      // Staying on (or leaving early) moves the end of the shift itself, so every clock agrees.
      if (state.busy.activity === 'shift' && state.job.shift) state.job.shift.endH = state.busy.untilH;
    } else if (hours > 0) {
      // Time passes properly (needs drain) as a short wait the driver skips through.
      state.busy = { actionId: 'card:choose', ctx: {}, startH: state.t, untilH: state.t + hours, activity: 'wait', label: opts.label ?? 'A while' };
      events.push({ type: 'busy', phase: 'start', actionId: 'card:choose', text: state.busy.label });
    }
  }
  if (effects.item?.id) {
    const qty = effects.item.qty ?? 1;
    if (qty < 0) remove(state, effects.item.id, -qty);
    else add(state, effects.item.id, qty);
  }
  if (effects.condition) events.push(...(onset(state, effects.condition) ?? []));
  if (effects.flag) Object.assign(state.flags, effects.flag);
  if (effects.log) events.push(logEvent(state, effects.log, 'plain'));
  if (effects.chance) {
    const branch = chance(state, effects.chance.p) ? effects.chance.effects : effects.chance.else;
    if (branch) events.push(...applyEffects(state, branch, opts));
  }
  return events;
}

/** The credits a choice costs up front (cr), counting only the certain part. */
export function choiceCost(choice) {
  const c = choice?.effects?.credits ?? 0;
  return c < 0 ? -c : 0;
}

/** Choose option `choiceIndex` of the pending card. Returns a Result. */
export function choose(state, choiceIndex) {
  const pending = state.pendingCard;
  if (!pending) return { ok: false, text: 'No card to choose.', minutes: 0, events: [] };
  const card = cardDef(pending.cardId);
  const choice = card?.choices?.[choiceIndex];
  if (!card) {
    state.pendingCard = null; // an unknown card must never strand the game
    return { ok: true, text: '', minutes: 0, events: stepCards(state) };
  }
  if (!choice) return { ok: false, text: 'No such choice.', minutes: 0, events: [] };
  const cost = choiceCost(choice);
  if (cost > 0 && !canAfford(state, cost)) return { ok: false, text: `You do not have ${cr(toTenths(cost))}.`, minutes: 0, events: [] };
  state.pendingCard = null;
  const events = applyEffects(state, choice.effects, { label: card.title, reason: card.title });
  events.push(...stepCards(state));
  return { ok: true, text: '', minutes: choice.effects?.minutes ?? 0, events };
}

export { CARDS, cardDef };
