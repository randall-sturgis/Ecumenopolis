// The action registry (§11.4). FROZEN after the skeleton: packages register defs in their own files.
//
// ActionDef: { id, label: string | (state, ctx) => string, minutes: n | fn, costCr: n | fn, activity, pose,
//   requires?: (state, ctx) => true | 'reason',   // custom check, shown greyed when it fails
//   requirements?: ['presentable:55', …],          // requirement ids, via checkRequirement
//   hours?: [open, close] | fn,                    // action-level hours (local), on top of the hotspot's
//   start: (state, ctx) => Result,                 // instant actions do all their work here
//   complete?: (state, ctx) => SimEvent[],         // timed actions: applied by advance() when busy ends
//   detail?: (state, ctx) => 'Food +18',           // menu effect text
//   variants?: (state, ctx) => [ctx, …],           // one menu row per ctx (e.g. sleep: until 05:30 / nap 2 h)
//   visible?: (state, ctx) => bool,                // hide the row entirely (e.g. study before the course)
//   anywhere?: bool,                               // listed when no hotspot/exit/npc is given (R, Z, F…)
//   allowWhileBusy?: bool, allowDuringCard?: bool, ignoreHours?: bool,
//   selfCharge?: bool }                            // start() charges money itself; the registry won't
//
// perform() does the common checks (ended, pending card, busy, opening hours, requirements, cost), calls
// start(), then — when the result is ok — charges costCr (unless selfCharge or result.charged) and, if the
// result has minutes > 0 and start() did not set state.busy itself, sets state.busy so the driver skips.
// Action strings are `id` or `id:arg`; ids may contain colons and are matched by longest registered prefix.
import { PLACES } from '../../data/places.js';
import { JOBS } from '../../data/jobs.js';
import { ECON } from '../../config.js';
import { cr, clock } from '../../core/format.js';
import { isOpen, localHour, dayOf } from '../clock.js';
import { canAfford, spend, toTenths } from '../economy.js';
import { presentable } from '../clothing.js';

export const ACTIONS = {};

export const NOT_BUILT = 'Not yet built.';

/** Register (or replace) an action definition. */
export function register(def) {
  if (!def || typeof def.id !== 'string') throw new Error('register: def.id is required');
  ACTIONS[def.id] = def;
  return def;
}

/** Register a placeholder that shows in menus and answers "Not yet built." */
export function stub(id, extra = {}) {
  return register({
    id,
    label: extra.label ?? humanize(id),
    minutes: 0,
    costCr: 0,
    start: () => fail(NOT_BUILT),
    ...extra,
  });
}

/** A failed Result. */
export function fail(text, extra = {}) {
  return { ok: false, text, minutes: 0, events: [], ...extra };
}

/** A successful Result. */
export function ok(text, extra = {}) {
  return { ok: true, text, minutes: 0, events: [], ...extra };
}

function humanize(id) {
  const words = id.replace(/[:]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const valueOf = (v, state, ctx) => (typeof v === 'function' ? v(state, ctx) : v);

/** Split an action string by longest registered prefix: 'fill:flask:grey' → { id: 'fill:flask', arg: 'grey' }. */
export function resolveAction(actionString) {
  if (typeof actionString !== 'string') return null;
  if (ACTIONS[actionString]) return { def: ACTIONS[actionString], id: actionString, arg: undefined };
  let cut = actionString.lastIndexOf(':');
  while (cut > 0) {
    const id = actionString.slice(0, cut);
    if (ACTIONS[id]) return { def: ACTIONS[id], id, arg: actionString.slice(cut + 1) };
    cut = actionString.lastIndexOf(':', cut - 1);
  }
  return null;
}

/**
 * Shared requirement checks for exits and actions. Returns true, or a reason string.
 * Ids: 'job:<jobId>', 'home:lanternClose', 'permit:kessendine', 'permit:upperside', 'presentable:<n>',
 * 'hours:<a>-<b>', 'ticket:overlook', 'credits:<cr>', 'standing:<n>', 'regard:<npcId>:<n>', 'flag:<key>',
 * 'housed', 'certificate'. ctx may carry { placeId, norm, schedule }.
 */
export function checkRequirement(state, reqId, ctx = {}) {
  const [kind, a, b] = String(reqId).split(':');
  const placeId = ctx.placeId ?? state.location.placeId;
  const place = PLACES[placeId];
  switch (kind) {
    case 'job':
      return state.job.id === a || `Needs the ${JOBS[a]?.name ?? a} post.`;
    case 'home':
      if (a === 'lanternClose') return state.housing.home === 'lanternCell' || 'You do not live in Lantern Close.';
      return state.housing.home === a || 'Not your home.';
    case 'permit':
      if (a === 'kessendine') return state.permits.kessendineDay === dayOf(state.t) || 'No Kessendine day permit for today.';
      if (a === 'upperside') return (state.permits.upperside && state.permits.sponsor) || 'Needs an Upperside permit and a sponsor stamp.';
      return `No ${a} permit.`;
    case 'presentable': {
      const need = Number(a);
      const value = Math.round(presentable(state, ctx.norm ?? placeId));
      return value >= need || `Presentable ${value}; ${need} required.`;
    }
    case 'hours': {
      const [open, close] = a.split('-').map(Number);
      const schedule = ctx.schedule ?? place?.lightSchedule ?? 'ostrevane';
      return isOpen([open, close], state.t, schedule) || `Open ${clock(open)}–${clock(close)}.`;
    }
    case 'ticket':
      if (a === 'overlook') {
        const free = state.world.active.some((e) => e.id === 'nameDay');
        return free || canAfford(state, ECON.overlookTicket) || `Overlook ticket ${cr(toTenths(ECON.overlookTicket))}.`;
      }
      return `No ${a} ticket.`;
    case 'credits':
      return canAfford(state, Number(a)) || `Needs ${cr(toTenths(Number(a)))}.`;
    case 'standing':
      return (state.job.id && state.job.standing >= Number(a)) || `Standing ${Number(a)} required.`;
    case 'regard':
      return (state.npcs[a]?.regard ?? 0) >= Number(b) || 'You are not that close yet.';
    case 'flag':
      return Boolean(state.flags[a]) || 'Not yet.';
    case 'housed':
      return state.housing.status === 'housed' || 'Needs a paid-up address.';
    case 'cellOpen': {
      // 'cellOpen' or 'cellOpen:<homeId>': your own door opens while the tenancy stands (housed/arrears/notice).
      const h = state.housing;
      // 'any more' only for a door that was once yours (the start cell always was; Lantern Close once you moved).
      if (a && h.home !== a && (h.home || a === 'lanternCell')) return a === 'cell' || state.flags?.livedLantern ? 'Not your door any more.' : 'Not your door.';
      return (['housed', 'arrears', 'notice'].includes(h.status) && (!a || h.home === a)) || 'The door is sealed. Notice of Removal, Hive 12 Steward.';
    }
    case 'certificate':
      return state.job.certificate || 'Needs the clerical certificate.';
    default:
      return `Unknown requirement ${reqId}.`;
  }
}

/** Check a requirement id, a list of them, or nothing. Returns true or the first failing reason. */
export function checkRequirements(state, reqs, ctx = {}) {
  if (!reqs) return true;
  for (const reqId of Array.isArray(reqs) ? reqs : [reqs]) {
    const r = checkRequirement(state, reqId, ctx);
    if (r !== true) return r;
  }
  return true;
}

/** The common checks. Returns null when the action may run, or a reason string. */
function blocked(state, def, ctx) {
  if (state.ended) return 'This life has ended.';
  if (state.pendingCard && !def.allowDuringCard) return 'Choose first.';
  if (state.busy && !def.allowWhileBusy) return `Busy: ${state.busy.label ?? state.busy.actionId}.`;

  const place = PLACES[ctx.placeId];
  const schedule = place?.lightSchedule ?? 'ostrevane';
  if (!def.ignoreHours && ctx.hotspotId && place) {
    const hotspot = place.hotspots.find((h) => h.id === ctx.hotspotId);
    if (hotspot && (hotspot.hours || hotspot.days) && !isOpen({ hours: hotspot.hours, days: hotspot.days }, state.t, schedule)) {
      return hotspot.hours ? `Closed. Open ${clock(hotspot.hours[0])}–${clock(hotspot.hours[1])}.` : 'Closed today.';
    }
  }
  const hours = valueOf(def.hours, state, ctx);
  if (hours && !isOpen(hours, state.t, schedule)) {
    return `Only ${clock(hours[0])}–${clock(hours[1])}. It is ${clock(localHour(state.t, schedule))}.`;
  }
  const reqs = checkRequirements(state, def.requirements, ctx);
  if (reqs !== true) return reqs;
  if (def.requires) {
    const r = def.requires(state, ctx);
    if (r === false) return 'Not available.';
    if (typeof r === 'string') return r;
  }
  const cost = valueOf(def.costCr, state, ctx) ?? 0;
  if (cost > 0 && !canAfford(state, cost)) return `Needs ${cr(toTenths(cost))}.`;
  return null;
}

function labelOf(def, state, ctx) {
  const label = valueOf(def.label, state, ctx);
  return typeof label === 'string' && label ? label : humanize(def.id);
}

function optionFor(state, def, ctx) {
  let reason = null;
  let detail;
  try {
    reason = blocked(state, def, ctx);
    detail = def.detail ? def.detail(state, ctx) : undefined;
  } catch (error) {
    reason = 'Unavailable.';
  }
  return {
    id: def.id,
    ctx,
    label: labelOf(def, state, ctx),
    costCr: valueOf(def.costCr, state, ctx) ?? 0,
    minutes: valueOf(def.minutes, state, ctx) ?? 0,
    enabled: !reason,
    ...(reason ? { reason } : {}),
    ...(detail ? { detail } : {}),
  };
}

/**
 * Menu rows for a hotspot, an exit, a named person, or (with only placeId) the place-wide actions.
 * ActionOption = { id, ctx, label, costCr, minutes, enabled, reason?, detail? }.
 */
export function listActions(state, { placeId, hotspotId, exitId, npcId } = {}) {
  const pid = placeId ?? state.location.placeId;
  const place = PLACES[pid];
  if (!place) return [];

  let strings;
  if (exitId) strings = ['travel'];
  else if (hotspotId) strings = place.hotspots.find((h) => h.id === hotspotId)?.actions ?? [];
  else if (npcId) strings = [`talk:${npcId}`];
  else strings = Object.values(ACTIONS).filter((d) => d.anywhere).map((d) => d.id);

  const options = [];
  for (const actionString of strings) {
    const resolved = resolveAction(actionString);
    if (!resolved) {
      options.push({ id: actionString, ctx: {}, label: actionString, costCr: 0, minutes: 0, enabled: false, reason: 'Unknown action.' });
      continue;
    }
    const base = { placeId: pid };
    if (hotspotId) base.hotspotId = hotspotId;
    if (exitId) base.exitId = exitId;
    if (npcId) base.npcId = npcId;
    if (resolved.arg !== undefined) base.arg = resolved.arg;
    const def = resolved.def;
    if (def.visible && !def.visible(state, base)) continue;
    const variants = def.variants ? def.variants(state, base) : [base];
    for (const ctx of variants) options.push(optionFor(state, def, ctx));
  }
  return options;
}

/** Run an action. Returns a Result: { ok, text, minutes, activity?, busy?, after?, events, sound?, pose? }. */
export function perform(state, actionId, ctx = {}) {
  const resolved = resolveAction(actionId);
  if (!resolved) return fail(`Unknown action ${actionId}.`);
  const def = resolved.def;
  const fullCtx = { ...ctx, placeId: ctx.placeId ?? state.location.placeId };
  if (fullCtx.arg === undefined && resolved.arg !== undefined) fullCtx.arg = resolved.arg;

  const reason = blocked(state, def, fullCtx);
  if (reason) return fail(reason);

  const raw = def.start ? def.start(state, fullCtx) : fail(NOT_BUILT);
  const result = { ok: false, text: '', minutes: 0, events: [], ...raw };
  result.events = result.events ?? [];
  if (!result.ok) return result;

  // Charge the listed cost.
  const cost = valueOf(def.costCr, state, fullCtx) ?? 0;
  let paidTenths = 0;
  if (cost > 0 && !def.selfCharge && !result.charged) {
    const reasonText = labelOf(def, state, fullCtx);
    if (spend(state, cost, reasonText)) {
      paidTenths = toTenths(cost);
      result.events.push({ type: 'money', delta: -paidTenths, reason: reasonText });
    }
  }

  if (raw.minutes === undefined) result.minutes = valueOf(def.minutes, state, fullCtx) ?? 0;

  // Timed actions become a busy skip that advance() completes.
  if (!state.busy && !result.busy && result.minutes > 0) {
    const activity = result.activity ?? def.activity ?? 'wait';
    state.busy = {
      actionId: def.id,
      ctx: fullCtx,
      startH: state.t,
      untilH: state.t + result.minutes / 60,
      activity,
      label: result.label ?? labelOf(def, state, fullCtx),
    };
    // What was paid up front for a service that only arrives at completion: busy:abandon hands it back.
    if (def.refundOnAbandon && paidTenths > 0) state.busy.paidTenths = paidTenths;
    result.activity = activity;
    result.busy = true;
  }
  if (result.busy && state.busy && !result.events.some((e) => e.type === 'busy')) {
    result.events.push({ type: 'busy', phase: 'start', actionId: def.id, text: state.busy.label });
  }
  if (!result.pose && def.pose) result.pose = { anchorId: fullCtx.hotspotId ?? null, name: def.pose };
  return result;
}

