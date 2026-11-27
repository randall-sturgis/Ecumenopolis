// Owner: P1 — stubs from skeleton, except `wait` and `sleep` (minimal: busy for N hours).
import { register, stub, ok, fail } from './registry.js';
import { NEEDS, ECON } from '../../config.js';
import { ITEMS } from '../../data/items.js';
import { clock, dur } from '../../core/format.js';
import { nextAt } from '../clock.js';

// --- wait (Z) -----------------------------------------------------------------------------------
function waitMinutes(state, ctx) {
  if (ctx.until != null) return (nextAt(state.t, ctx.until) - state.t) * 60;
  const hours = ctx.hours ?? (ctx.arg != null ? Number(ctx.arg) : NEEDS.sleep.waitChoices[0]);
  return Number.isFinite(hours) ? hours * 60 : 0;
}

register({
  id: 'wait',
  anywhere: true,
  activity: 'wait',
  label: (state, ctx) => (ctx.until != null ? `Wait until ${clock(ctx.until)}` : `Wait ${dur(waitMinutes(state, ctx))}`),
  minutes: waitMinutes,
  // DESIGN: "until a chosen hour" is offered as the next three whole hours after the longest fixed choice;
  // P7 may add a proper hour picker on top (ctx.until is any local hour).
  variants: (state, ctx) => {
    const rows = NEEDS.sleep.waitChoices.map((hours) => ({ ...ctx, hours }));
    const first = Math.ceil((state.t % 24) + Math.max(...NEEDS.sleep.waitChoices) + 1e-6);
    for (let i = 0; i < 3; i++) rows.push({ ...ctx, until: (first + i) % 24 });
    return rows;
  },
  start: (state, ctx) => {
    const minutes = waitMinutes(state, ctx);
    if (!(minutes > 0)) return fail('Wait how long?');
    return ok('You wait.', { minutes, activity: 'wait' });
  },
  complete: () => [],
});

// --- sleep (R) ----------------------------------------------------------------------------------
/** Which bed: 'cell' | 'lanternCell' (home), 'hall' (sleep hall), or 'bench' (rough). */
export function bedFor(state, ctx) {
  const bed = ctx.bed ?? ctx.arg;
  if (bed) return bed;
  const placeId = ctx.placeId ?? state.location.placeId;
  return placeId === state.housing.home ? placeId : 'bench';
}

function sleepMinutes(state, ctx) {
  if (ctx.hours != null) return ctx.hours * 60;
  const until = ctx.until ?? NEEDS.sleep.wakeHour;
  return (nextAt(state.t, until) - state.t) * 60;
}

register({
  id: 'sleep',
  anywhere: true,
  activity: 'sleep',
  pose: 'sleep',
  label: (state, ctx) => {
    const where = { hall: ' (sleep hall)', bench: ' (rough, on a bench)' }[bedFor(state, ctx)] ?? '';
    return ctx.hours != null ? `Nap ${dur(ctx.hours * 60)}${where}` : `Sleep until ${clock(ctx.until ?? NEEDS.sleep.wakeHour)}${where}`;
  },
  minutes: sleepMinutes,
  costCr: (state, ctx) => (bedFor(state, ctx) === 'hall' ? ECON.sleepHall : 0),
  variants: (state, ctx) => [{ ...ctx, until: NEEDS.sleep.wakeHour }, { ...ctx, hours: NEEDS.sleep.napHours }],
  requires: (state, ctx) => {
    const bed = bedFor(state, ctx);
    if (bed === 'cell' || bed === 'lanternCell') {
      if (state.location.placeId !== bed) return 'Not here.';
      if (['lockedOut', 'evicted'].includes(state.housing.status)) return 'The door is sealed.';
    }
    if (bed === 'hall' && state.location.placeId !== 'tallowRow') return 'The sleep hall is on Tallow Row.';
    return true;
  },
  detail: (state, ctx) => `Rest +${Math.round(NEEDS.sleep.asleepGain * (NEEDS.sleep.quality[bedFor(state, ctx)] ?? 1))}/h`,
  start: (state, ctx) => {
    const minutes = sleepMinutes(state, ctx);
    if (!(minutes > 0)) return fail('Not now.');
    ctx.bed = bedFor(state, ctx);
    return ok('You lie down.', { minutes, activity: 'sleep' });
  },
  complete: (state) => {
    state.log.push({ t: state.t, text: 'You wake.', kind: 'plain' });
    return [{ type: 'log', text: 'You wake.', kind: 'plain' }];
  },
});

// --- stubs (P1) ---------------------------------------------------------------------------------
const itemName = (id) => ITEMS[id]?.name ?? id;

stub('eat', { label: (state, ctx) => (ctx.arg ? `Eat ${itemName(ctx.arg)}` : 'Eat from the shelf'), pose: 'eat' });
stub('drink:tap', { label: 'Drink at the tap' });
stub('drink:flask', { label: 'Drink from the flask' });
stub('drink:grey', { label: 'Drink at the grey tap' });
stub('drink:meter', { label: 'Drink at the metered tap' });
stub('fill:flask', { label: (state, ctx) => ({ grey: 'Fill the flask (grey tap)', meter: 'Fill the flask (metered)' }[ctx.arg] ?? 'Fill the flask') });
stub('use:purifier', { label: 'Use a purifier strip' });
stub('use:item', { label: (state, ctx) => (ctx.arg ? `Use ${itemName(ctx.arg)}` : 'Use an item') });
stub('sit', { label: 'Sit', pose: 'sit' });
stub('mask:toggle', { label: (state) => (state.inventory.mask.on ? 'Take the mask off' : 'Put the mask on'), anywhere: true });
stub('observe', { label: 'Look' });
stub('observe:vent', { label: 'Check the vent register' });
stub('oxygen:booth', { label: 'Oxygen booth', costCr: NEEDS.air.oxygenBooth.costCr, minutes: NEEDS.air.oxygenBooth.minutes, detail: () => `Breath +${NEEDS.air.oxygenBooth.air}` });
