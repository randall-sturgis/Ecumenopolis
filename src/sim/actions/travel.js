// Owner: P1 — skeleton implements `travel` and `travel:habit` minimally (fare, minutes, arrive) and
// busy:abandon; lift:panel is a stub.
import { register, stub, ok, fail, checkRequirements } from './registry.js';
import { PLACES } from '../../data/places.js';
import { ECON } from '../../config.js';
import { cr, dur } from '../../core/format.js';
import { canAfford, toTenths } from '../economy.js';
import { route } from '../routes.js';

function exitOf(placeId, exitId) {
  return PLACES[placeId]?.exits.find((e) => e.id === exitId) ?? null;
}

function requiresList(exit) {
  return exit.requires ? (Array.isArray(exit.requires) ? exit.requires : [exit.requires]) : [];
}

/** The fare for an exit in cr, including the Overlook ticket (free on the Emperor's Name-Day). */
export function exitFare(state, exit) {
  let fare = exit?.fare ?? 0;
  if (exit && requiresList(exit).includes('ticket:overlook') && !state.world.active.some((e) => e.id === 'nameDay')) {
    fare += ECON.overlookTicket;
  }
  return fare;
}

/** Can the player take this exit now? { ok, reason?, fare, minutes, mode }. Backs the facade's canUseExit. */
export function exitCheck(state, placeId, exitId) {
  const place = PLACES[placeId];
  const exit = exitOf(placeId, exitId);
  if (!exit) return { ok: false, reason: 'No way through here.', fare: 0, minutes: 0, mode: 'walk' };
  const base = { fare: exitFare(state, exit), minutes: exit.minutes ?? 0, mode: exit.mode ?? 'walk' };
  if (exit.locked || !exit.to) return { ok: false, reason: exit.locked ?? 'Locked.', ...base };
  const req = checkRequirements(state, exit.requires, { placeId, schedule: exit.schedule ?? place.lightSchedule });
  if (req !== true) return { ok: false, reason: exit.reason ?? req, ...base };
  if (base.fare > 0 && !canAfford(state, base.fare)) return { ok: false, reason: `Fare ${cr(toTenths(base.fare))}.`, ...base };
  return { ok: true, ...base };
}

register({
  id: 'travel',
  label: (state, ctx) => exitOf(ctx.placeId, ctx.exitId)?.label ?? 'Go',
  minutes: (state, ctx) => exitOf(ctx.placeId, ctx.exitId)?.minutes ?? 0,
  costCr: (state, ctx) => exitFare(state, exitOf(ctx.placeId, ctx.exitId)),
  activity: 'walk',
  requires: (state, ctx) => {
    const check = exitCheck(state, ctx.placeId, ctx.exitId);
    return check.ok || check.reason;
  },
  detail: (state, ctx) => {
    const exit = exitOf(ctx.placeId, ctx.exitId);
    return exit?.to ? `${PLACES[exit.to]?.name ?? exit.to} · ${dur(exit.minutes ?? 0)}` : undefined;
  },
  start: (state, ctx) => {
    const exit = exitOf(ctx.placeId, ctx.exitId);
    if (!exit?.to) return fail('No way through here.');
    return ok(exit.label ?? 'You go.', { minutes: exit.minutes ?? 0, activity: exit.mode === 'walk' ? 'walk' : 'ride' });
  },
  complete: (state, ctx) => {
    const exit = exitOf(ctx.placeId, ctx.exitId);
    if (!exit?.to) return [];
    state.location = { placeId: exit.to, entryId: exit.entry ?? null };
    state.known.places[exit.to] = true;
    state.known.edges[`${ctx.placeId}>${exit.id}`] = true;
    return [{ type: 'arrive', placeId: exit.to, entryId: exit.entry ?? null }];
  },
});

// --- travel:habit (H) ---------------------------------------------------------------------------
// Minimal: the fastest route over edges already used by hand, run as one skip with summed minutes and
// fares. Each variant carries its destination in ctx.to (the stage reads ctx.to). P1 adds per-leg checks.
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
  variants: (state, ctx) => Object.keys(state.known.places)
    .filter((id) => id !== ctx.placeId && PLACES[id])
    .filter((id) => {
      const r = route(state, ctx.placeId, id);
      return r && r.exits.length > 0;
    })
    .map((id) => ({ ...ctx, to: id })),
  requires: (state, ctx) => {
    const r = habitRoute(state, ctx);
    if (!r || !r.exits.length) return 'No known route there.';
    return true;
  },
  detail: (state, ctx) => {
    const r = habitRoute(state, ctx);
    return r ? `${r.exits.length} leg${r.exits.length === 1 ? '' : 's'}` : undefined;
  },
  start: (state, ctx) => {
    const r = habitRoute(state, ctx);
    if (!r || !r.exits.length) return fail('No known route there.');
    return ok(`By habit to ${PLACES[habitTo(ctx)]?.name ?? habitTo(ctx)}.`, { minutes: Math.max(r.minutes, 1), activity: 'ride' });
  },
  complete: (state, ctx) => {
    const r = habitRoute(state, ctx);
    const lastLeg = r?.exits[r.exits.length - 1];
    const exit = lastLeg ? exitOf(lastLeg.placeId, lastLeg.exitId) : null;
    if (!exit?.to) return [];
    state.location = { placeId: exit.to, entryId: exit.entry ?? null };
    state.known.places[exit.to] = true;
    return [{ type: 'arrive', placeId: exit.to, entryId: exit.entry ?? null }];
  },
});

register({
  id: 'busy:abandon',
  label: 'Give up and go',
  allowWhileBusy: true,
  // DESIGN: §11.3 names queues and waits; sitting is open-ended too, so it can be cut short the same way
  // (the stage's Esc offers it for exactly these three activities).
  requires: (state) => (state.busy && ['queue', 'wait', 'sit'].includes(state.busy.activity)) || 'Nothing to give up.',
  start: (state) => {
    const { actionId, activity } = state.busy;
    state.busy = null;
    const text = activity === 'queue' ? 'You leave the line. The time is gone either way.' : 'You get up and go on.';
    return ok(text, { events: [{ type: 'busy', phase: 'abandoned', actionId }] });
  },
});

stub('lift:panel', { label: 'Lift panel' });
