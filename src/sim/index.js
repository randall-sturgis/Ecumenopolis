// The sim facade (§11.3): the only module the stage imports from sim/. FROZEN after the skeleton —
// request signature changes in your package report; additive exports are allowed.
import { NEEDS, HOUSING, TIME, JOBS as JOBS_CONF } from '../config.js';
import { PLACES } from '../data/places.js';
import { cr, clock, dateLine, big, level as levelText } from '../core/format.js';
import { dayOf, hourOf, weekdayOf, weekdayIndex, sixdayOf, localHour, nextAt, lightPhaseAt } from './clock.js';
import { advance as simAdvance } from './simulate.js';
import { needLevel, placeAq, airGrade as gradeOf, variety } from './needs.js';
import { presentable } from './clothing.js';
import { totalDebt, toTenths } from './economy.js';
import { rentCr, dueAtH, owed } from './housing.js';
import { scheduleFor, getJob, performance, worksClosed } from './work.js';
import { choose } from './cards.js';
import { npcsAt as whoIsAt, npcsPresent } from './npcs.js';
import { planetPopulation, sectorPopulation, placeCensusAt } from './census.js';
import { hints as hintList, arcList } from './goals.js';
import { CONDITIONS } from './health.js';
import { listActions as list, perform as run } from './actions/registry.js';
import { exitCheck } from './actions/travel.js';
// Registering every action: each file calls register() at import.
import './actions/travel.js';
import './actions/body.js';
import './actions/health.js';
import './actions/commerce.js';
import './actions/housing.js';
import './actions/clothing.js';
import './actions/work.js';
import './actions/social.js';

export { createState, migrate, SCHEMA_VERSION } from './state.js';
// Convenience re-exports for the stage (pure helpers).
export { dayOf, hourOf, weekdayOf, sixdayOf, lightPhase, localHour, crowdDensity, isOpen, WEEKDAYS } from './clock.js';
export { route } from './routes.js';
export { checkRequirement } from './actions/registry.js';
export { lightPhaseAt } from './clock.js';
// Integration: helpers the stage (UI, debug) reaches through the facade.
export { arcList, endingWarnings } from './goals.js';
export { talkOptions, lineFor, sayLine, peopleKnown, corvelStories, npcsPresent } from './npcs.js';
export { placeCensusAt, censusLines } from './census.js';
export { startEvent, upcomingEvents } from './events.js';
export { hire, dismiss, addPosting } from './work.js';
export { lockOut, dueAtH, hasAddress } from './housing.js';
export { laundryReadyText, ticketCollectable } from './clothing.js';

/**
 * Advance the world. ctx = { activity: 'idle'|'walk'|'hurry'|'sleep'|'shift'|'queue'|'ride'|'sit', crowdDensity? }.
 * Substeps ≤ 0.1 h; state.busy's activity overrides; no-op while a card is pending or the life has ended.
 */
export function advance(state, hours, ctx = {}) {
  return simAdvance(state, hours, ctx);
}

/** Menu rows: listActions(state, { placeId, hotspotId?, exitId?, npcId? }) → ActionOption[]. */
export function listActions(state, ctx = {}) {
  return list(state, ctx);
}

/** Run an action string ('buy:yeastCake', 'travel', …) with ctx. Returns a Result. */
export function perform(state, actionId, ctx = {}) {
  return run(state, actionId, ctx);
}

/** { ok, reason?, fare, minutes, mode } for an exit of a place. */
export function canUseExit(state, placeId, exitId) {
  return exitCheck(state, placeId, exitId);
}

/** Named people present: [{ npcId, spot }]. With `state`, people who are away (ill, …) are left out. */
export function npcsAt(placeId, t, state) {
  return state ? npcsPresent(state, placeId, t) : whoIsAt(placeId, t);
}

/** Choose option `choiceIndex` of state.pendingCard. Returns a Result. */
export function chooseCard(state, choiceIndex) {
  return choose(state, choiceIndex);
}

// --- Selectors: pure and cheap; the UI calls them at 4 Hz ---------------------------------------

const NEED_LABELS = { air: 'Breath', water: 'Water', food: 'Food', shelter: 'Shelter', sleep: 'Rest', clothing: 'Clothes', employment: 'Work', health: 'Health' };

const hasCondition = (state, id) => state.body.conditions.some((c) => c.id === id);

function needReason(state, id, value) {
  const n = Math.round(value);
  switch (id) {
    case 'air': {
      const aq = placeAq(state);
      const mask = state.inventory.mask;
      const maskText = mask.on ? (mask.cartridgeHours > 0 ? ` Masked, ${mask.cartridgeHours.toFixed(1)} h left.` : ' Cartridge spent.') : '';
      return `Air grade ${gradeOf(aq)} here (${Math.round(aq)}).${maskText}`;
    }
    case 'water': return `${state.water.flaskLitres.toFixed(2)} L in the flask; ${state.water.allotmentLeft} L of allotment left today.`;
    case 'food': return `Variety ${variety(state)} over your last meals.`;
    case 'shelter': return state.housing.status === 'housed' ? `Rent paid until ${dateLine(state.housing.paidUntilH)} ${clock(state.housing.paidUntilH)}.` : `Housing: ${state.housing.status}.`;
    case 'sleep': return n < 30 ? 'Your eyes keep closing on their own.' : 'Bedtime pays for the evening.';
    case 'clothing': return `Presentable ${n} here.`;
    case 'employment': return state.job.id ? `Standing with the ${getJob(state.job.id)?.name ?? 'employer'}.` : 'Registration with the Occupation Registry.';
    case 'health': return state.body.conditions.length ? `Ill: ${state.body.conditions.map((c) => CONDITIONS[c.id]?.name ?? c.id).join(', ')}.` : 'Health is what every neglected need charges.';
    default: return '';
  }
}

/** The eight bars in HUD order: [{ id, label, value, level, reason }]. */
function needs(state) {
  return NEEDS.ids.map((id) => {
    const value = state.needs[id];
    const label = id === 'employment' ? (state.job.id ? 'Standing' : 'Registration') : NEED_LABELS[id];
    return { id, label, value, level: needLevel(value), reason: needReason(state, id, value) };
  });
}

function inText(hours) {
  const m = Math.max(0, Math.round(hours * 60));
  return `in ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

/** The next thing due: { kind: 'shift'|'rent', label, atH, inHours, text, overdue?, urgent? } or null. */
function nextObligation(state) {
  const items = [];
  const shift = state.job.shift;
  if (shift) {
    items.push({ kind: 'shift', label: 'On shift', atH: shift.endH, inHours: shift.endH - state.t, text: `On shift · until ${clock(shift.endH)}` });
  } else if (state.job.id) {
    const today = dayOf(state.t);
    for (let d = today; d <= today + 6; d++) {
      const s = scheduleFor(state, d);
      if (!s || d <= (state.job.lastShiftDay ?? 0)) continue; // no shift, or already worked, missed or excused
      if (s.startH > state.t) {
        const when = d === today ? clock(s.startH) : `${weekdayOf(s.startH)} ${clock(s.startH)}`;
        items.push({ kind: 'shift', label: 'Shift', atH: s.startH, inHours: s.startH - state.t, text: `Shift ${when} · ${inText(s.startH - state.t)}` });
        break;
      }
      // Past the bell, but the clock still takes a late card until startH + lateMaxHours.
      const by = s.startH + JOBS_CONF.standing.lateMaxHours;
      if (state.t <= by && !worksClosed(state)) {
        items.push({
          kind: 'shift', label: 'Late for shift', atH: s.startH, inHours: by - state.t, overdue: true, urgent: true,
          text: `Late for shift ${clock(s.startH)} · clock in by ${clock(by)}`,
        });
        break;
      }
    }
  }
  if (state.housing.home) {
    const status = state.housing.status;
    if (status === 'housed') {
      const due = dueAtH(state);
      items.push({ kind: 'rent', label: 'Rent', atH: due, inHours: due - state.t, text: `Rent · ${weekdayOf(due)} ${clock(due)} · ${cr(toTenths(rentCr(state)))}` });
    } else {
      // Past due: no countdown, just what the steward wants (arrears, the fee, the hold release).
      const total = owed(state)?.total ?? toTenths(rentCr(state));
      const what = status === 'arrears' ? 'Rent overdue' : status === 'notice' ? 'Notice of Removal' : 'Door sealed';
      items.push({ kind: 'rent', label: what, atH: state.t, inHours: 0, text: `${what} · ${cr(total)} owed` });
    }
  }
  items.sort((a, b) => a.atH - b.atH);
  return items[0] ?? null;
}

function presentableHere(state) {
  return Math.round(presentable(state));
}

/** The census strip: { placeId, name, level, aq, grade, label, value, planet, sector, line }. */
function placeCensus(state) {
  const placeId = state.location.placeId;
  const place = PLACES[placeId];
  const census = placeCensusAt(placeId, state.t);
  const aq = Math.round(placeAq(state));
  const grade = gradeOf(aq);
  const planet = planetPopulation(state.t);
  return {
    placeId,
    name: place?.name ?? placeId,
    level: place?.level ?? 0,
    aq,
    grade,
    label: census.label,
    value: census.value,
    planet,
    sector: sectorPopulation(state.t),
    line: `${place?.name ?? placeId} · Lv ${levelText(place?.level ?? 0)} · Air ${grade} ${aq} · ${big(census.value)} ${census.label} · Trantor ${big(planet)}`,
  };
}

/** { aq, grade, masked } for where you stand. */
function airGrade(state) {
  const aq = Math.round(placeAq(state));
  const m = state.inventory.mask;
  return { aq, grade: gradeOf(aq), masked: Boolean(m.on && m.cartridgeHours > 0) };
}

/** { credits (tenths), text, debt (tenths), debtText }. */
function money(state) {
  const debt = totalDebt(state);
  return { credits: state.credits, text: cr(state.credits), debt, debtText: cr(debt) };
}

/** Rough sums to the next Restday noon: { untilH, wages, rent, net, text } (tenths). */
function forecast(state) {
  const untilH = nextAt(state.t, HOUSING.dueHour, HOUSING.dueWeekday);
  let wages = 0;
  const job = getJob(state.job.id);
  if (job) {
    for (let d = dayOf(state.t); d <= dayOf(untilH); d++) {
      const s = scheduleFor(state, d);
      if (s && s.endH > state.t && s.endH <= untilH && !(state.job.shift && d === dayOf(state.t) && s.startH < state.t)) wages += toTenths(job.wageCr);
    }
  }
  const rentDue = state.housing.home && state.housing.paidUntilH <= untilH ? toTenths(rentCr(state)) : 0;
  const net = state.credits + wages - rentDue;
  return { untilH, wages, rent: rentDue, net, text: `By ${weekdayOf(untilH)} ${clock(untilH)}: ${cr(net)}` };
}

/** Things on my mind: [{ id, title, steps, progress, done }] (hidden arcs left out until revealed). */
function arcs(state) {
  return arcList(state);
}

/** [{ id, name, treated, sinceH, untilH, hoursLeft }]. */
function conditions(state) {
  return state.body.conditions.map((c) => ({
    id: c.id,
    name: CONDITIONS[c.id]?.name ?? c.id,
    treated: c.treated,
    sinceH: c.sinceH,
    untilH: c.untilH,
    hoursLeft: c.untilH == null ? null : Math.max(0, c.untilH - state.t),
  }));
}

/** Clock line for the HUD: { t, day, weekday, sixday, hour, clock, phase, k, line, localClock }. */
function time(state) {
  const place = PLACES[state.location.placeId];
  const schedule = place?.lightSchedule ?? 'ostrevane';
  const { phase, k } = lightPhaseAt(state, state.t, schedule);
  const phaseName = phase.charAt(0).toUpperCase() + phase.slice(1);
  return {
    t: state.t,
    day: dayOf(state.t),
    weekday: weekdayOf(state.t),
    weekdayIndex: weekdayIndex(state.t),
    sixday: sixdayOf(state.t),
    hour: hourOf(state.t),
    clock: clock(state.t),
    localClock: clock(localHour(state.t, schedule)),
    schedule,
    phase,
    k,
    year: TIME.yearLabel,
    line: `${dateLine(state.t)} ${clock(state.t)} · ${phaseName}`,
  };
}

/** Body effects for the stage: { walkMul, sway, coughing, vignette, desaturate, perf }. */
function effects(state) {
  const n = state.needs;
  let walkMul = 1;
  if (n.water < NEEDS.water.damageBelow) walkMul *= NEEDS.water.walkMul;
  if (n.sleep < NEEDS.sleep.slowBelow) walkMul *= NEEDS.sleep.walkMul;
  if (n.air < NEEDS.air.severeBelow) walkMul *= NEEDS.air.severeWalkMul;
  if (n.health < NEEDS.health.slowBelow) walkMul *= NEEDS.health.walkMul;
  return {
    walkMul,
    sway: n.sleep < NEEDS.sleep.slowBelow,
    coughing: n.air < NEEDS.air.coughBelow || hasCondition(state, 'greyCough'),
    vignette: n.air < NEEDS.air.severeBelow,
    desaturate: n.health < NEEDS.health.desaturateBelow,
    perf: performance(state),
  };
}

function hints(state) {
  return hintList(state);
}

export const select = { needs, nextObligation, presentableHere, placeCensus, airGrade, money, forecast, arcs, conditions, time, effects, hints };
