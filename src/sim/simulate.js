// Owner: P1 — minimal working version from skeleton (clock, needs, busy completion, day/phase events).
// advance() steps the world in substeps of ≤ 0.1 h and returns every SimEvent that happened.
import { TIME, NEEDS } from '../config.js';
import { PLACES } from '../data/places.js';
import { dayOf, weekdayOf, lightPhase, localHour, crowdDensity } from './clock.js';
import { stepNeeds, recomputeDerived, needLevel, placeAq } from './needs.js';
import { stepHealth } from './health.js';
import { stepClothing } from './clothing.js';
import { stepHousing } from './housing.js';
import { stepWork } from './work.js';
import { rollDaily, activeMods } from './events.js';
import { dailyNews } from './news.js';
import { evaluate, checkEnding } from './goals.js';
import { ACTIONS, perform } from './actions/registry.js';

export const defaults = {};

const LOG_SIZE = 80;
const NEWS_SIZE = 40;

/** The conditions of the current place and activity that the need and health steps read. */
export function environment(state, activity, ctx = {}) {
  const place = PLACES[state.location.placeId];
  const asleep = activity === 'sleep';
  const bed = asleep ? state.busy?.ctx?.bed ?? state.busy?.ctx?.arg ?? state.housing.home ?? 'cell' : null;
  return {
    activity,
    asleep,
    hurry: activity === 'hurry',
    onShift: activity === 'shift' || Boolean(state.job.shift),
    placeId: state.location.placeId,
    aq: placeAq(state),
    heat: place?.heat ?? 1,
    norm: place?.dressNorm ?? 'ostrevane',
    crowdDensity: ctx.crowdDensity ?? crowdDensity(localHour(state.t, place?.lightSchedule)),
    quality: asleep ? NEEDS.sleep.quality[bed] ?? 1 : 0,
  };
}

/** Append to the message log ring and return the matching SimEvent. */
export function logLine(state, text, kind = 'plain') {
  state.log.push({ t: state.t, text, kind });
  if (state.log.length > LOG_SIZE) state.log.splice(0, state.log.length - LOG_SIZE);
  return { type: 'log', text, kind };
}

/** Finish the busy action: call its complete(), clear busy, then run any chained `then`. */
export function completeBusy(state) {
  const busy = state.busy;
  if (!busy) return [];
  state.busy = null; // cleared first, so complete() may start a new busy (e.g. overtime runs on)
  const def = ACTIONS[busy.actionId];
  const events = [...(def?.complete?.(state, busy.ctx) ?? [])];
  events.push({ type: 'busy', phase: 'done', actionId: busy.actionId });
  if (busy.then && !state.busy) {
    const r = perform(state, busy.then.actionId, busy.then.ctx ?? {});
    events.push(...(r.events ?? []));
  }
  return events;
}

function onNewDay(state, day) {
  const events = [{ type: 'day', day, weekday: weekdayOf(state.t) }];
  state.stats.day = day;
  state.water.allotmentDay = day;
  state.water.allotmentLeft = state.world.mods.allotment ?? NEEDS.water.allotmentLitres;
  events.push(...rollDaily(state));
  state.world.mods = activeMods(state);
  for (const item of dailyNews(state)) {
    state.news.push(item);
    events.push({ type: 'news', tier: item.tier, text: item.text });
  }
  if (state.news.length > NEWS_SIZE) state.news.splice(0, state.news.length - NEWS_SIZE);
  return events;
}

/**
 * Advance the world by `hours`. ctx = { activity, crowdDensity? }. While state.busy, its activity wins.
 * No-op while a card is pending or the life has ended. Returns SimEvent[].
 */
export function advance(state, hours, ctx = {}) {
  const events = [];
  if (!(hours > 0) || state.pendingCard || state.ended) return events;

  let remaining = hours;
  while (remaining > 1e-9 && !state.pendingCard && !state.ended) {
    let dt = Math.min(remaining, TIME.substepHours);
    // Land exactly on the busy end, so completion happens at untilH.
    if (state.busy && state.busy.untilH > state.t) dt = Math.min(dt, state.busy.untilH - state.t);
    remaining -= dt;

    const activity = state.busy?.activity ?? ctx.activity ?? 'idle';
    const env = environment(state, activity, ctx);
    const before = {};
    for (const id of NEEDS.ids) before[id] = needLevel(state.needs[id]);
    const prevDay = dayOf(state.t);
    const homeSchedule = 'ostrevane';
    const prevPhase = lightPhase(localHour(state.t, homeSchedule)).phase;

    state.t += dt;

    events.push(...stepNeeds(state, dt, env));
    events.push(...stepHealth(state, dt, env));
    events.push(...stepClothing(state, dt));
    events.push(...stepWork(state, dt));
    events.push(...stepHousing(state));

    const day = dayOf(state.t);
    if (day !== prevDay) events.push(...onNewDay(state, day));

    const phase = lightPhase(localHour(state.t, homeSchedule)).phase;
    if (phase !== prevPhase) events.push({ type: 'phase', phase });

    if (state.busy && state.t >= state.busy.untilH - 1e-9) events.push(...completeBusy(state));

    recomputeDerived(state);
    for (const id of NEEDS.ids) {
      const level = needLevel(state.needs[id]);
      if (level !== before[id]) events.push({ type: 'need', need: id, level });
    }

    events.push(...evaluate(state));
    const ending = checkEnding(state);
    if (ending && !state.ended) {
      state.ended = { id: ending, t: state.t };
      events.push({ type: 'ending', id: ending });
    }
  }

  return events;
}
