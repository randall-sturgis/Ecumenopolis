// Owner: P3. World events (§8.4): rolled at 00:00 for the days ahead (so tomorrow is already known to Wick,
// to Brannoch and, where announced, to the bulletin), started and ended at their own hours, and folded into
// state.world.mods. Also the census night, theft in crowds and the Upperside escort.
//
// state.world.active   [{ id, fromH, untilH }]  only events running now (other packages test membership)
// state.world.upcoming [{ id, fromH, untilH }]  scheduled, not yet started
import { EVENTS, EVENT_IDS } from '../data/events.js';
import { PLACES } from '../data/places.js';
import { FAR_SECTORS, OFFICES, WORLDS, IMPERIAL_DISTRICT } from '../data/sectors.js';
import { CENSUS_LINES, HOME_DOORS, THEFT, UPPERSIDE } from '../data/text.js';
import { EVENTS as E, CROWD, HOUSING, TRAVEL } from '../config.js';
import { cr, big } from '../core/format.js';
import { chance, pick, randInt } from '../core/rng.js';
import { dayOf, weekdayOf, localHour, crowdDensity, nextAt } from './clock.js';
import { spend, toTenths } from './economy.js';
import { logEvent } from './cards.js';
import { addPosting } from './work.js';

export const defaults = {
  world: {
    upcoming: [],
    lastRollDay: 0,
    rentDelta: 0,
    eventsDone: {}, // once-only events that have happened
    censusHome: false,
    censusDay: null,
    uppersideUntilH: null,
    lastEvalT: null,
  },
};

const NEWS_SIZE = 40;

/** Base world mods with nothing active. */
export function baseMods() {
  return { aq: {}, price: {}, allotment: null, queueMul: 1, coughMul: 1, rentDelta: 0, works: 'open' };
}

const runningAt = (entry, t) => (entry.fromH == null || entry.fromH <= t) && (entry.untilH == null || entry.untilH > t);

/** Recompute world.mods from state.world.active (and keep the standing rent delta). */
export function activeMods(state) {
  const mods = baseMods();
  mods.rentDelta = state.world.rentDelta ?? state.world.mods?.rentDelta ?? 0;
  for (const entry of state.world.active ?? []) {
    const def = EVENTS[entry.id];
    if (!def?.mods || !runningAt(entry, state.t)) continue;
    if (entry.id === 'rentReview') continue; // applied once, into world.rentDelta, when it starts
    const m = def.mods;
    for (const [placeId, d] of Object.entries(m.aq ?? {})) mods.aq[placeId] = (mods.aq[placeId] ?? 0) + d;
    for (const [tag, mul] of Object.entries(m.price ?? {})) mods.price[tag] = (mods.price[tag] ?? 1) * mul;
    if (m.allotment != null) mods.allotment = mods.allotment == null ? m.allotment : Math.min(mods.allotment, m.allotment);
    if (m.queueMul) mods.queueMul *= m.queueMul;
    if (m.coughMul) mods.coughMul *= m.coughMul;
    if (m.works) mods.works = m.works;
    for (const key of ['dim', 'overlookFree', 'banners', 'census']) if (m[key]) mods[key] = true;
    if (m.doleMul) mods.doleMul = (mods.doleMul ?? 1) * m.doleMul;
  }
  return mods;
}

// --- Text -----------------------------------------------------------------------------------------

/** Fill an event text's slots ({sector} {world} {office} {district} {weekday} {n}). Spends randomness. */
export function fillText(state, text, entry = null) {
  return text.replace(/\{(\w+)\}/g, (m, key) => {
    switch (key) {
      case 'sector': return pick(state, FAR_SECTORS);
      case 'world': return pick(state, WORLDS);
      case 'office': return pick(state, OFFICES);
      case 'district': return IMPERIAL_DISTRICT;
      case 'weekday': return weekdayOf(entry?.fromH ?? state.t);
      case 'n': return big(randInt(state, 3, 40));
      default: return m;
    }
  });
}

/** Post a news item straight into state.news (ring of 40). Returns its SimEvent. */
export function postNews(state, tier, text) {
  state.news.push({ t: state.t, tier, text });
  if (state.news.length > NEWS_SIZE) state.news.splice(0, state.news.length - NEWS_SIZE);
  return { type: 'news', tier, text };
}

// --- Starting and ending --------------------------------------------------------------------------

function countsNow(state) {
  const all = [...(state.world.active ?? []), ...(state.world.upcoming ?? [])];
  return all.filter((e) => EVENTS[e.id]?.counts !== false && e.id !== 'rentReview').length;
}

const known = (state, id) => (state.world.active ?? []).some((e) => e.id === id) || (state.world.upcoming ?? []).some((e) => e.id === id);

/** Begin an event now (entry already timed). Side effects and news. Returns SimEvent[]. */
function begin(state, entry) {
  const def = EVENTS[entry.id];
  const events = [{ type: 'event', id: entry.id, phase: 'start' }];
  state.world.active = (state.world.active ?? []).filter((e) => e.id !== entry.id);
  state.world.active.push({ id: entry.id, fromH: entry.fromH ?? state.t, untilH: entry.untilH });
  switch (entry.id) {
    case 'rentReview':
      state.world.rentDelta = (state.world.rentDelta ?? 0) + (def.mods.rentDelta ?? 0);
      state.world.rentReviewAtH = null;
      break;
    case 'jobOpening':
      state.flags.openingJob = chance(state, 0.5) ? 'ductCrew' : 'clerk';
      addPosting(state, state.flags.openingJob, entry.untilH); // on the board the moment the bulletin says so
      break;
    case 'census':
      state.world.censusHome = false;
      state.world.censusDay = dayOf(entry.fromH ?? state.t);
      break;
    case 'corvelIll':
      state.world.eventsDone = { ...(state.world.eventsDone ?? {}), corvelIll: true };
      break;
    default:
      break;
  }
  if (def.board) events.push(postNews(state, 'row', fillText(state, def.board, entry)));
  if (def.wire) events.push(postNews(state, 'wire', fillText(state, def.wire, entry)));
  state.world.mods = activeMods(state);
  return events;
}

/** End an event. Returns SimEvent[]. */
function finish(state, entry) {
  const def = EVENTS[entry.id];
  state.world.active = (state.world.active ?? []).filter((e) => e !== entry);
  const events = [{ type: 'event', id: entry.id, phase: 'end' }];
  if (def?.ending) events.push(logEvent(state, def.ending, 'plain'));
  return events;
}

/** Start what is due and end what is over, at the current time. Returns SimEvent[]. */
function tick(state) {
  const events = [];
  const t = state.t;
  let changed = false;
  for (const entry of [...(state.world.active ?? [])]) {
    if (entry.untilH != null && entry.untilH <= t + 1e-9) {
      events.push(...finish(state, entry));
      changed = true;
    }
  }
  const due = (state.world.upcoming ?? []).filter((e) => e.fromH <= t + 1e-9);
  if (due.length) {
    state.world.upcoming = state.world.upcoming.filter((e) => e.fromH > t + 1e-9);
    for (const entry of due) {
      if (entry.untilH != null && entry.untilH <= t) continue; // missed entirely (a long skip): let it pass
      events.push(...begin(state, entry));
    }
    changed = true;
  }
  if (changed) state.world.mods = activeMods(state);
  return events;
}

/** Schedule event `id` for `lead` days from now (at its start hour). Returns the entry. */
function schedule(state, id) {
  const def = EVENTS[id];
  const day = dayOf(state.t);
  const startDay = day + (def.lead ?? 1);
  let fromH;
  if (id === 'rentReview') {
    fromH = nextAt((startDay - 1) * 24 - 1e-6, HOUSING.dueHour, HOUSING.dueWeekday);
    state.world.rentReviewAtH = fromH;
  } else if (def.startHours) {
    fromH = (startDay - 1) * 24 + randInt(state, def.startHours[0], def.startHours[1]);
  } else {
    fromH = (startDay - 1) * 24 + (def.startHour ?? 0);
  }
  if ((def.lead ?? 1) === 0) fromH = Math.max(fromH, state.t);
  const entry = { id, fromH, untilH: fromH + (def.hours ?? 24) };
  state.world.upcoming = [...(state.world.upcoming ?? []), entry];
  return entry;
}

/** Roll the day's events (at most EVENTS.maxActive active or announced). Idempotent per day. Returns SimEvent[]. */
export function rollDaily(state) {
  const day = dayOf(state.t);
  if ((state.world.lastRollDay ?? 0) >= day) return [];
  state.world.lastRollDay = day;
  state.world.upcoming ??= [];
  state.world.active ??= [];
  const events = [...tick(state)];

  for (const id of EVENT_IDS) {
    const def = EVENTS[id];
    const hit = chance(state, def.chance ?? 0); // always draws, so the sequence does not depend on state
    if (!hit) continue;
    if (def.once && state.world.eventsDone?.[id]) continue;
    if (def.afterDay != null && day <= def.afterDay) continue;
    if (known(state, id)) continue;
    if (def.counts !== false && countsNow(state) >= E.maxActive) continue;
    const entry = schedule(state, id);
    if (def.once) state.world.eventsDone = { ...(state.world.eventsDone ?? {}), [id]: true };
    events.push({ type: 'event', id, phase: 'announce' });
    if (def.announce) events.push(postNews(state, 'bulletin', fillText(state, def.announce, entry)));
  }
  events.push(...tick(state)); // events with no lead start today
  state.world.mods = activeMods(state);
  return events;
}

/** Start event `id` right now, for its usual length or `hours` (ecu.event). Returns SimEvent[]. */
export function startEvent(state, id, hours = null) {
  const def = EVENTS[id];
  if (!def) return [];
  state.world.upcoming = (state.world.upcoming ?? []).filter((e) => e.id !== id);
  const entry = { id, fromH: state.t, untilH: state.t + (hours ?? def.hours ?? 24) };
  return begin(state, entry);
}

/** Scheduled events, soonest first: [{ id, fromH, untilH }]. */
export function upcomingEvents(state) {
  return [...(state.world.upcoming ?? [])].sort((a, b) => a.fromH - b.fromH);
}

export function isActive(state, id) {
  return (state.world.active ?? []).some((e) => e.id === id && runningAt(e, state.t));
}

// --- Every substep (from goals.evaluate) ----------------------------------------------------------

function crossedHour(prevT, t, h) {
  if (t <= prevT) return false;
  const k = Math.floor((prevT - h) / 24) + 1;
  return h + 24 * k <= t;
}

/**
 * Between midnights: events that start or end at other hours, the census check, theft in crowds and the
 * Upperside escort. `prevT` is the previous substep's time. Returns SimEvent[].
 */
export function stepEvents(state, prevT) {
  const events = [];
  const t = state.t;
  // A fallback, in case the day roll was not called at 00:00.
  if ((state.world.lastRollDay ?? 0) < dayOf(t)) events.push(...rollDaily(state));
  events.push(...tick(state));

  // Census night: be at home 20:00–22:00 or pay the fine.
  if (isActive(state, 'census') && state.world.censusDay === dayOf(t)) {
    const [from, to] = EVENTS.census.home;
    const hour = localHour(t, 'ostrevane');
    const home = state.housing.home && state.location.placeId === state.housing.home;
    if (home && hour >= from && hour < to && !state.world.censusHome) {
      state.world.censusHome = true;
      events.push(logEvent(state, CENSUS_LINES.counted.replace('{next}', HOME_DOORS[state.housing.home]?.next ?? 'the next door'), 'good'));
    }
    if (crossedHour(prevT, t, to) && !state.world.censusHome) {
      state.world.censusHome = true; // settled, one way or the other
      const fine = Math.min(toTenths(EVENTS.census.fineCr), state.credits);
      if (fine > 0 && spend(state, fine / 10, 'Census fine')) events.push({ type: 'money', delta: -fine, reason: 'Census fine' });
      events.push(logEvent(state, CENSUS_LINES.fined.replace('{fine}', cr(toTenths(EVENTS.census.fineCr))), 'warn'));
    }
  }

  // Theft in crowds: 3% per rush hour in a corridor's flow, unless Wick (regard ≥ 40) is watching.
  const place = PLACES[state.location.placeId];
  const step = t - prevT;
  if (place?.corridor && !state.busy && !state.pendingCard && step > 0 && step <= 0.05 && state.credits >= 10) {
    const density = crowdDensity(localHour(t, place.lightSchedule));
    if (density >= CROWD.rushDensity && chance(state, CROWD.theftPerRushHour * step)) {
      if ((state.npcs.wick?.regard ?? 0) >= CROWD.wickWarnRegard) {
        events.push(logEvent(state, THEFT.warned, 'good'));
      } else {
        const loss = Math.max(1, Math.floor(state.credits * CROWD.theftLoss));
        if (spend(state, loss / 10, 'Pickpocket')) {
          events.push({ type: 'money', delta: -loss, reason: 'Pickpocket' });
          events.push(logEvent(state, THEFT.lost.replace('{amount}', cr(loss)), 'warn'));
        }
      }
    }
  }

  // Upperside: two hours, then the escort brings you back down to the Overlook.
  if (state.location.placeId === 'upperside') {
    if (state.world.uppersideUntilH == null) state.world.uppersideUntilH = t + TRAVEL.uppersideHours;
    if (t >= state.world.uppersideUntilH && !state.busy) {
      state.world.uppersideUntilH = null;
      state.location = { placeId: 'overlook', entryId: 'fromHatch' };
      events.push(logEvent(state, UPPERSIDE.escort, 'plain'));
      events.push({ type: 'arrive', placeId: 'overlook', entryId: 'fromHatch' });
    }
  } else if (state.world.uppersideUntilH != null && state.location.placeId !== 'upperside') {
    state.world.uppersideUntilH = null;
  }
  return events;
}
