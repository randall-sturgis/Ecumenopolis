// Owner: P1. Moving between places (§7, §2 habit travel): `travel` through one exit, `travel:habit` along a
// known route as one skip, `busy:abandon` to give up a queue or a wait, and the hive's `lift:panel`.
import { register, ok, fail, checkRequirement } from './registry.js';
import { PLACES } from '../../data/places.js';
import { TRAVEL, CLOTHING } from '../../config.js';
import { cr, dur, clock, level } from '../../core/format.js';
import { canAfford, toTenths, earnTenths } from '../economy.js';
import { localHour } from '../clock.js';
import { presentable } from '../clothing.js';
import { route, routeProblem, habitDestinations, legFare, exitOf } from '../routes.js';

function requiresList(exit) {
  return exit.requires ? (Array.isArray(exit.requires) ? exit.requires : [exit.requires]) : [];
}

/** The fare for an exit in cr, including the Overlook ticket (free on the Emperor's Name-Day). */
export function exitFare(state, exit) {
  return legFare(state, exit);
}

/** The words a requirement is refused in, at the place where it is checked (the inspector, the usher). */
function refusal(state, placeId, exit, reqId) {
  const [kind, a] = String(reqId).split(':');
  const schedule = exit.schedule ?? PLACES[placeId]?.lightSchedule ?? 'ostrevane';
  if (placeId === 'kessGate' && kind === 'permit') return 'The inspector holds out a hand for your day permit. You have none for today. The booth sells them.';
  if (placeId === 'kessGate' && kind === 'presentable') {
    const p = Math.round(presentable(state, 'kessendine'));
    return `The inspector looks at your collar, then past you. "Not like that." (Presentable ${p} by Kessendine's measure; the gate asks ${a}.)`;
  }
  if (kind === 'hours' && placeId === 'exchange') {
    return `The Spire Spur runs ${a.replace('-', ':00–')}:00 by the sky's clock. Up there it is ${clock(localHour(state.t, schedule))}.`;
  }
  if (kind === 'presentable' && placeId === 'exchange') {
    return `The usher at the spur gate glances at your clothes and finds a reason to be busy. (Presentable ${Math.round(presentable(state))}; the Overlook asks ${CLOTHING.thresholds.overlook}.)`;
  }
  if (kind === 'ticket') return null; // the fare check below says it with the amount
  return exit.reason ?? null;
}

/** Can the player take this exit now? { ok, reason?, fare, minutes, mode }. Backs the facade's canUseExit. */
export function exitCheck(state, placeId, exitId) {
  const place = PLACES[placeId];
  const exit = exitOf(placeId, exitId);
  if (!exit) return { ok: false, reason: 'No way through here.', fare: 0, minutes: 0, mode: 'walk' };
  const base = { fare: exitFare(state, exit), minutes: exit.minutes ?? 0, mode: exit.mode ?? 'walk' };
  if (exit.locked || !exit.to) return { ok: false, reason: exit.locked ?? 'Locked.', ...base };
  for (const reqId of requiresList(exit)) {
    if (String(reqId).startsWith('ticket:')) continue; // charged as part of the fare
    const r = checkRequirement(state, reqId, { placeId, schedule: exit.schedule ?? place.lightSchedule });
    if (r !== true) return { ok: false, reason: refusal(state, placeId, exit, reqId) ?? r, ...base };
  }
  if (base.fare > 0 && !canAfford(state, base.fare)) {
    const ticket = requiresList(exit).includes('ticket:overlook') && base.fare > (exit.fare ?? 0);
    return { ok: false, reason: ticket ? `Spur fare and Overlook ticket: ${cr(toTenths(base.fare))}.` : `Fare ${cr(toTenths(base.fare))}.`, ...base };
  }
  return { ok: true, ...base };
}

const MODE_WORDS = { walk: 'on foot', express: 'Ring Line', lift: 'lift', freight: 'freight lift' };

/** Distance for the km-travelled stat. */
function kmFor(mode, minutes) {
  return ((TRAVEL.kmPerHour[mode] ?? TRAVEL.kmPerHour.walk) * minutes) / 60;
}

/** Arrive somewhere: location, what you know, the stat. Returns the `arrive` event. */
function arriveAt(state, placeId, entryId) {
  state.location = { placeId, entryId: entryId ?? null };
  state.known.places[placeId] = true;
  return { type: 'arrive', placeId, entryId: entryId ?? null };
}

register({
  id: 'travel',
  label: (state, ctx) => exitOf(ctx.placeId, ctx.exitId)?.label ?? 'Go',
  minutes: (state, ctx) => exitOf(ctx.placeId, ctx.exitId)?.minutes ?? 0,
  costCr: (state, ctx) => exitFare(state, exitOf(ctx.placeId, ctx.exitId)),
  activity: 'walk',
  ignoreHours: true,
  requires: (state, ctx) => {
    if (ctx.placeId !== state.location.placeId) return 'You are not there.';
    const check = exitCheck(state, ctx.placeId, ctx.exitId);
    return check.ok || check.reason;
  },
  detail: (state, ctx) => {
    const exit = exitOf(ctx.placeId, ctx.exitId);
    if (!exit?.to) return undefined;
    const ticket = requiresList(exit).includes('ticket:overlook') ? (legFare(state, exit) > (exit.fare ?? 0) ? ' · Overlook ticket included' : ' · ticket free today') : '';
    return `${PLACES[exit.to]?.name ?? exit.to} · ${MODE_WORDS[exit.mode] ?? exit.mode}${ticket}`;
  },
  start: (state, ctx) => {
    const exit = exitOf(ctx.placeId, ctx.exitId);
    if (!exit?.to) return fail('No way through here.');
    const minutes = exit.minutes ?? 0;
    const words = exit.mode === 'walk' ? exit.label : `${exit.label}. ${dur(minutes)}.`;
    return ok(words ?? 'You go.', { minutes, activity: exit.mode === 'walk' ? 'walk' : 'ride' });
  },
  complete: (state, ctx) => {
    const exit = exitOf(ctx.placeId, ctx.exitId);
    if (!exit?.to) return [];
    state.known.edges[`${ctx.placeId}>${exit.id}`] = true;
    state.stats.kmTravelled += kmFor(exit.mode, exit.minutes ?? 0);
    return [arriveAt(state, exit.to, exit.entry)];
  },
});

// --- travel:habit (H) ---------------------------------------------------------------------------
// The fastest route over edges already used by hand, run as one skip with summed minutes and fares. Each
// leg is re-checked at the time it would be reached (route()), and blocked destinations still show, greyed,
// with the reason. Each variant carries its destination in ctx.to (the stage reads ctx.to).
const habitTo = (ctx) => ctx.to ?? ctx.toPlaceId ?? ctx.arg;
const habitRoute = (state, ctx) => {
  const to = habitTo(ctx);
  return to ? route(state, ctx.placeId ?? state.location.placeId, to) : null;
};

register({
  id: 'travel:habit',
  anywhere: true,
  activity: 'ride',
  label: (state, ctx) => `To ${PLACES[habitTo(ctx)]?.name ?? habitTo(ctx) ?? 'somewhere known'}`,
  minutes: (state, ctx) => habitRoute(state, ctx)?.minutes ?? 0,
  costCr: (state, ctx) => habitRoute(state, ctx)?.fare ?? 0,
  // One row per known place with a known route from here (none until a route has been used by hand).
  variants: (state, ctx) => habitDestinations(state, ctx.placeId ?? state.location.placeId).map((id) => ({ ...ctx, to: id })),
  requires: (state, ctx) => {
    const from = ctx.placeId ?? state.location.placeId;
    if (from !== state.location.placeId) return 'You are not there.';
    if (!habitTo(ctx) || !PLACES[habitTo(ctx)]) return 'Where to?';
    if (habitTo(ctx) === from) return 'You are already here.';
    const r = habitRoute(state, ctx);
    if (!r || !r.exits.length) return routeProblem(state, from, habitTo(ctx)) ?? 'No known route there.';
    return true;
  },
  detail: (state, ctx) => {
    const r = habitRoute(state, ctx);
    if (!r) return undefined;
    const via = r.exits.slice(0, -1).map((leg) => PLACES[leg.to]?.name).filter(Boolean);
    return via.length ? `via ${via.join(', ')}` : 'direct';
  },
  start: (state, ctx) => {
    const r = habitRoute(state, ctx);
    if (!r || !r.exits.length) return fail('No known route there.');
    ctx.legs = r.exits.map((leg) => ({ placeId: leg.placeId, exitId: leg.exitId, to: leg.to, minutes: leg.minutes, mode: leg.mode }));
    const walking = r.exits.every((leg) => leg.mode === 'walk');
    return ok(`By habit to ${PLACES[habitTo(ctx)]?.name ?? habitTo(ctx)}: ${dur(r.minutes)}${r.fare ? `, ${cr(toTenths(r.fare))} in fares` : ''}.`, {
      minutes: Math.max(r.minutes, 1),
      activity: walking ? 'walk' : 'ride',
    });
  },
  complete: (state, ctx) => {
    const legs = ctx.legs ?? habitRoute(state, ctx)?.exits ?? [];
    const last = legs[legs.length - 1];
    const exit = last ? exitOf(last.placeId, last.exitId) : null;
    if (!exit?.to) return [];
    for (const leg of legs) {
      const e = exitOf(leg.placeId, leg.exitId);
      if (e) state.stats.kmTravelled += kmFor(e.mode, e.minutes ?? 0);
      if (leg.to) state.known.places[leg.to] = true;
    }
    return [arriveAt(state, exit.to, exit.entry)];
  },
});

register({
  id: 'busy:abandon',
  label: 'Give up and go',
  allowWhileBusy: true,
  ignoreHours: true,
  // DESIGN: §11.3 names queues and waits; sitting is open-ended too, so it can be cut short the same way
  // (the stage's Esc offers it for exactly these three activities).
  requires: (state) => (state.busy && ['queue', 'wait', 'sit'].includes(state.busy.activity)) || 'Nothing to give up.',
  start: (state) => {
    const { actionId, activity, paidTenths, label } = state.busy;
    state.busy = null;
    const events = [{ type: 'busy', phase: 'abandoned', actionId }];
    let text = activity === 'queue' ? 'You leave the line. The time is gone either way.' : 'You get up and go on.';
    // A service paid for up front but not yet given (a permit, a class, the exam, a wash, a stake) comes back.
    if (paidTenths > 0) {
      const reason = `Refund: ${label ?? actionId}`;
      earnTenths(state, paidTenths, reason);
      events.push({ type: 'money', delta: paidTenths, reason });
      text = activity === 'queue'
        ? `You leave the line. The clerk slides your ${cr(paidTenths)} back; the time is gone either way.`
        : `You get up and go, and take your ${cr(paidTenths)} back with you.`;
    }
    return ok(text, { events });
  },
});

// --- lift:panel -------------------------------------------------------------------------------------
register({
  id: 'lift:panel',
  label: 'Read the lift panel',
  detail: () => '120 buttons',
  start: (state) => {
    const lantern = state.housing.home === 'lanternCell' && checkRequirement(state, 'home:lanternClose') === true;
    const lit = lantern ? `two buttons answer: ${level(-62)} and ${level(-53)}` : `one button answers: ${level(-62)}, which is where you are`;
    return ok(
      `A hundred and twenty buttons, ${level(-20)} to ${level(-140)}. Your Tally card is read, and ${lit}. ` +
        'The rest stay grey. Residence grade B and above; works levels by pass. Someone has scratched a small star beside −41.',
    );
  },
});
