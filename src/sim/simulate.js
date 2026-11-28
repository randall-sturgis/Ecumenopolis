// Owner: P1. advance() steps the world in substeps of ≤ 0.1 h and returns every SimEvent that happened.
// Each substep, in order: stored needs (needs.js) → conditions (health.js) → clothing, work and housing
// (P2's modules) → day roll-over (allotment, P3's events and news) → hourly hooks (world mods, moment cards)
// → light phase → the queue card at a queue's midpoint → busy completion → forced stops (faint, exhaustion,
// collapse) → derived needs → need-level events → P3's goals and ending check.
import { TIME, NEEDS, CROWD } from '../config.js';
import { PLACES } from '../data/places.js';
import { dayOf, weekdayOf, localHour, crowdDensity, lightPhaseAt } from './clock.js';
import { stepNeeds, recomputeDerived, needLevel, placeAq, sleepQuality, thresholdLines } from './needs.js';
import { stepHealth, checkForcedStops, logLine as healthLog } from './health.js';
import { stepClothing } from './clothing.js';
import { stepHousing } from './housing.js';
import { stepWork } from './work.js';
import { rollDaily, activeMods } from './events.js';
import { dailyNews } from './news.js';
import { offer } from './cards.js';
import { evaluate, checkEnding } from './goals.js';
import { ACTIONS, perform } from './actions/registry.js';

export const defaults = {};

const NEWS_SIZE = 40;
const AWAKE_IN_CROWD = { walk: 1, hurry: 1.2, idle: 0.3, queue: 0.25, ride: 0.6, wait: 0.3, sit: 0.2 };

/** Where the player effectively is: during habit travel, the place of the current leg. */
export function effectivePlace(state) {
  const busy = state.busy;
  if (busy?.actionId === 'travel:habit' && Array.isArray(busy.ctx?.legs) && busy.ctx.legs.length) {
    let elapsed = (state.t - busy.startH) * 60;
    for (const leg of busy.ctx.legs) {
      if (elapsed < leg.minutes) return leg.placeId;
      elapsed -= leg.minutes;
    }
    return busy.ctx.legs[busy.ctx.legs.length - 1].placeId;
  }
  return state.location.placeId;
}

/** The bed a sleeping busy is using: 'cell' | 'lanternCell' | 'hall' | 'bench' | 'floor' | 'hospital'. */
function bedOf(state) {
  const ctx = state.busy?.ctx ?? {};
  return ctx.bed ?? (ctx.arg === 'hall' || ctx.arg === 'bench' ? ctx.arg : null) ?? (state.location.placeId === state.housing.home ? state.housing.home : 'bench');
}

/** The conditions of the current place and activity that the need and health steps read. */
export function environment(state, activity, ctx = {}) {
  const placeId = effectivePlace(state);
  const place = PLACES[placeId];
  const asleep = activity === 'sleep';
  const bed = asleep ? bedOf(state) : null;
  return {
    activity,
    asleep,
    bed,
    hospital: state.busy?.actionId === 'hospital:recover',
    hurry: activity === 'hurry',
    // On shift from the bell: clocked in early, you are waiting at the clock, not working yet.
    onShift: state.job.shift ? state.t >= state.job.shift.startH - 1e-9 : activity === 'shift',
    // Sitting rests (+3/h) on a bench or a stool; at a desk (study, a class, the exam, mending) you are awake and working.
    restful: activity === 'sit' && ACTIONS[state.busy?.actionId]?.restful !== false,
    placeId,
    aq: placeAq(state, placeId),
    heat: place?.heat ?? 1,
    norm: place?.dressNorm ?? 'ostrevane',
    crowdDensity: ctx.crowdDensity ?? crowdDensity(localHour(state.t, place?.lightSchedule)),
    quality: asleep ? sleepQuality(state, bed, placeId) : 0,
  };
}

/** Append to the message log ring and return the matching SimEvent. */
export function logLine(state, text, kind = 'plain') {
  return healthLog(state, text, kind);
}

/** Finish the busy action: call its complete(), clear busy, then run any chained `then`. */
export function completeBusy(state) {
  const busy = state.busy;
  if (!busy) return [];
  state.busy = null; // cleared first, so complete() may start a new busy (e.g. overtime runs on)
  const def = ACTIONS[busy.actionId];
  const events = [...(def?.complete?.(state, busy.ctx ?? {}, busy) ?? [])];
  events.push({ type: 'busy', phase: 'done', actionId: busy.actionId });
  if (busy.then && !state.busy) {
    const r = perform(state, busy.then.actionId, busy.then.ctx ?? {});
    events.push(...(r.events ?? []));
  }
  return events;
}

/** 00:00: the day event, P3's daily events and mods, the water allotment, and the news. */
function onNewDay(state, day) {
  const events = [{ type: 'day', day, weekday: weekdayOf(state.t) }];
  state.stats.day = day;
  events.push(...(rollDaily(state) ?? []));
  state.world.mods = activeMods(state);
  // The allotment resets at midnight and unused litres are lost; a water cut shrinks it (§5.2).
  state.water.allotmentDay = day;
  state.water.allotmentLeft = state.world.mods.allotment ?? NEEDS.water.allotmentLitres;
  for (const item of dailyNews(state) ?? []) {
    state.news.push(item);
    events.push({ type: 'news', tier: item.tier, text: item.text });
  }
  if (state.news.length > NEWS_SIZE) state.news.splice(0, state.news.length - NEWS_SIZE);
  return events;
}

/**
 * On each new game hour: refresh the world mods, and give the corridor a chance at a moment. Moments come
 * only in free roam (§8.3): not busy, on your feet, in a corridor, and only when this advance() call is a
 * real-time frame (≤ TIME.freeRoamMaxCallHours), so skips, bots and debug jumps never deal one.
 */
function onNewHour(state, env, activity, callHours) {
  const events = [];
  state.world.mods = activeMods(state);
  const place = PLACES[env.placeId];
  const freeRoam = !state.busy && ['idle', 'walk', 'hurry'].includes(activity) && callHours <= TIME.freeRoamMaxCallHours;
  if (freeRoam && place?.corridor && !state.pendingCard) {
    const card = offer(state, 'moment', { placeId: env.placeId, hour: Math.floor(state.t), stepHours: callHours });
    if (state.pendingCard) events.push({ type: 'moment', cardId: state.pendingCard.cardId ?? card?.id });
  }
  return events;
}

/** A queue's card: once per queue, at its midpoint (P3's offer decides whether one is dealt). */
function queueCard(state) {
  const busy = state.busy;
  if (!busy || busy.activity !== 'queue' || busy.cardRolled || state.pendingCard) return [];
  if (ACTIONS[busy.actionId]?.noQueueCards) return [];
  if (state.t < (busy.startH + busy.untilH) / 2) return [];
  busy.cardRolled = true;
  const card = offer(state, 'queue', { placeId: state.location.placeId, actionId: busy.actionId, hotspotId: busy.ctx?.hotspotId });
  return state.pendingCard ? [{ type: 'card', cardId: state.pendingCard.cardId ?? card?.id }] : [];
}

/** People passed in a crowd (for the end-of-day line): peak-scaled by the place and the hour. */
function countPassers(state, env, activity, dt) {
  const peak = PLACES[env.placeId]?.crowd?.peak ?? 0;
  const k = AWAKE_IN_CROWD[activity];
  if (!peak || !k) return;
  state.stats.peoplePassed += CROWD.passedPerHourAtPeak * env.crowdDensity * Math.min(1, peak / 300) * k * dt;
}

/**
 * Advance the world by `hours`. ctx = { activity, crowdDensity? }. While state.busy, its activity wins.
 * No-op while a card is pending or the life has ended. Returns SimEvent[].
 */
export function advance(state, hours, ctx = {}) {
  const events = [];
  if (!(hours > 0) || state.pendingCard || state.ended) return events;

  let remaining = hours;
  let guard = Math.ceil(hours / TIME.substepHours) * 4 + 100; // busy ends shorten substeps; never spin forever
  while (remaining > 1e-9 && !state.pendingCard && !state.ended && guard-- > 0) {
    let dt = Math.min(remaining, TIME.substepHours);
    // Land exactly on the busy end, so completion happens at untilH.
    if (state.busy && state.busy.untilH > state.t) dt = Math.min(dt, state.busy.untilH - state.t);
    dt = Math.max(dt, 0);
    remaining -= dt;

    const activity = state.busy?.activity ?? ctx.activity ?? 'idle';
    const env = environment(state, activity, ctx);
    const before = {};
    for (const id of NEEDS.ids) before[id] = needLevel(state.needs[id]);
    const valuesBefore = { ...state.needs };
    const prevT = state.t;
    const prevDay = dayOf(prevT);
    const prevPhase = lightPhaseAt(state, prevT, 'ostrevane').phase;

    state.t += dt;

    events.push(...stepNeeds(state, dt, env));
    events.push(...stepHealth(state, dt, env));
    events.push(...(stepClothing(state, dt) ?? []));
    const workEvents = stepWork(state, dt) ?? [];
    if (workEvents.some((e) => e.type === 'shift' && e.phase === 'missed')) state.body.missedShiftDay = dayOf(state.t);
    events.push(...workEvents);
    events.push(...(stepHousing(state) ?? []));
    countPassers(state, env, activity, dt);

    const day = dayOf(state.t);
    if (day !== prevDay) events.push(...onNewDay(state, day));
    if (Math.floor(state.t) !== Math.floor(prevT)) events.push(...onNewHour(state, env, activity, hours));

    const phase = lightPhaseAt(state, state.t, 'ostrevane').phase;
    if (phase !== prevPhase) events.push({ type: 'phase', phase });

    events.push(...queueCard(state));
    const tick = state.busy && !state.pendingCard ? ACTIONS[state.busy.actionId]?.tick : null;
    if (tick) events.push(...(tick(state, state.busy.ctx ?? {}, state.busy) ?? []));
    if (state.busy && !state.pendingCard && state.t >= state.busy.untilH - 1e-9) events.push(...completeBusy(state));
    events.push(...checkForcedStops(state, dt, env));

    recomputeDerived(state);
    for (const line of thresholdLines(state, valuesBefore, state.needs)) events.push(logLine(state, line.text, line.kind));
    for (const id of NEEDS.ids) {
      const level = needLevel(state.needs[id]);
      if (level !== before[id]) events.push({ type: 'need', need: id, level });
    }

    events.push(...(evaluate(state) ?? []));
    const ending = checkEnding(state);
    if (ending && !state.ended) {
      state.ended = { id: ending, t: state.t };
      state.busy = null;
      events.push({ type: 'ending', id: ending });
    }
  }

  return events;
}
