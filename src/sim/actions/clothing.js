// Owner: P2. Washing, mending and changing (§5.6).
//   wash:hall      the worn garment, clean → 100, 45 min, 2 cr
//   wash:trough    a chosen garment, clean → 80, wet for 6 h; 2 L of allotment and a soap use. Washing the one
//                  you wear means changing into a dry spare first.
//   mend:kit       a chosen garment, wear +20 up to 85, one kit use
//   outfit:change  swap the worn garment (cell hook, works locker)
import { register, ok } from './registry.js';

// ok() fixes minutes at 0; took() leaves them undefined so the registry uses the def's own minutes (a timed action).
const took = (text, extra = {}) => ok(text, { minutes: undefined, ...extra });
import { CLOTHING } from '../../config.js';
import { GARMENTS } from '../../data/items.js';
import { clock } from '../../core/format.js';
import { worn, wear, isWet, reachableGarments, garment } from '../inventory.js';
import { washGarment, mendGarment, garmentLabel, garmentPresentable, normFor } from '../clothing.js';
import { cellOpen } from '../housing.js';

const nameOf = (g) => GARMENTS[g?.id]?.name ?? 'garment';
const atHome = (state, ctx) => (ctx.placeId ?? state.location.placeId) === state.housing.home && cellOpen(state);
const drySpare = (state, ctx, exceptUid) => reachableGarments(state, ctx.placeId)
  .find((g) => g.where !== 'worn' && g.uid !== exceptUid && !isWet(state, g));

// --- wash:hall ------------------------------------------------------------------------------------
const H = CLOTHING.wash.hall;
register({
  id: 'wash:hall',
  refundOnAbandon: true, // the wash is given at the end
  label: (state) => `Wash your ${nameOf(worn(state)).toLowerCase()}`,
  costCr: H.costCr,
  minutes: H.minutes,
  activity: 'wait',
  pose: 'wash',
  requires: (state) => {
    const g = worn(state);
    if (!g) return 'You are wearing nothing they can wash.';
    if (g.clean >= H.clean) return 'Already clean.';
    return true;
  },
  detail: (state) => `Clean ${Math.round(worn(state)?.clean ?? 0)} → ${H.clean} · you wait in a hall smock`,
  start: (state, ctx) => {
    ctx.uid = worn(state).uid;
    return took('You hand it over and sit in a borrowed smock among the drums.', { label: 'The wash-hall' });
  },
  complete: (state, ctx) => {
    washGarment(state, ctx.uid, H.clean, 0);
    const text = 'Warm from the drum, and it smells of nothing. A small luxury.';
    state.log.push({ t: state.t, text, kind: 'good' });
    return [{ type: 'log', text, kind: 'good' }];
  },
});

// --- wash:trough ----------------------------------------------------------------------------------
const T = CLOTHING.wash.trough;
register({
  id: 'wash:trough',
  label: (state, ctx) => {
    const g = garment(state, ctx.uid);
    return g ? `Wash ${nameOf(g).toLowerCase()} at the trough${g.where === 'worn' ? ' (change first)' : ''}` : 'Wash at the trough';
  },
  minutes: T.minutes,
  activity: 'wait',
  pose: 'wash',
  variants: (state, ctx) => {
    const list = reachableGarments(state, ctx.placeId).filter((g) => !isWet(state, g));
    return list.length ? list.map((g) => ({ ...ctx, uid: g.uid })) : [ctx];
  },
  requires: (state, ctx) => {
    const g = garment(state, ctx.uid);
    if (!g) return 'Nothing to wash.';
    if (state.water.allotmentLeft < T.litres) return `Needs ${T.litres} L of today's allotment.`;
    if (state.inventory.soapUses < T.soap) return 'No soap.';
    if (g.clean >= T.clean) return 'Cleaner than the trough would leave it.';
    if (g.where === 'worn' && !drySpare(state, ctx, g.uid)) return 'You would have nothing dry to wear.';
    return true;
  },
  detail: (state, ctx) => `${T.litres} L allotment + soap · clean → ${T.clean}, wet ${T.wetHours} h`,
  start: (state, ctx) => {
    const g = garment(state, ctx.uid);
    state.water.allotmentLeft -= T.litres;
    state.inventory.soapUses -= T.soap;
    if (g.where === 'worn') wear(state, drySpare(state, ctx, g.uid).uid, 'carried');
    return took('Cold water, grey soap, and your knuckles on the ridges of the trough.', { label: 'The trough' });
  },
  complete: (state, ctx) => {
    washGarment(state, ctx.uid, T.clean, T.wetHours);
    const g = garment(state, ctx.uid);
    const text = g ? `The ${nameOf(g).toLowerCase()} is clean and dripping. Dry by ${clock(g.wetUntilH)}.` : 'Done.';
    state.log.push({ t: state.t, text, kind: 'plain' });
    return [{ type: 'log', text, kind: 'plain' }];
  },
});

// --- mend:kit -------------------------------------------------------------------------------------
const M = CLOTHING.mend;
register({
  id: 'mend:kit',
  restful: false, // seated, but awake and working: the ordinary awake drain on sleep
  label: (state, ctx) => {
    const g = garment(state, ctx.uid);
    return g ? `Mend ${nameOf(g).toLowerCase()}` : 'Mend your clothes';
  },
  minutes: M.minutes,
  activity: 'sit',
  pose: 'sit',
  anywhere: true,
  visible: (state) => state.inventory.mendUses > 0,
  variants: (state, ctx) => {
    const list = reachableGarments(state, ctx.placeId).filter((g) => g.wear < M.cap);
    return list.length ? list.map((g) => ({ ...ctx, uid: g.uid })) : [ctx];
  },
  requires: (state, ctx) => {
    const g = garment(state, ctx.uid);
    if (!g) return 'Nothing needs mending.';
    if (state.inventory.mendUses <= 0) return 'The kit is empty.';
    if (g.wear >= M.cap) return 'As good as needle and thread will make it.';
    return true;
  },
  detail: (state, ctx) => {
    const g = garment(state, ctx.uid);
    return `Wear ${Math.round(g?.wear ?? 0)} → ${Math.min(M.cap, Math.round((g?.wear ?? 0) + M.wear))} · ${state.inventory.mendUses} uses left`;
  },
  start: (state) => {
    state.inventory.mendUses -= 1;
    return took('Needle, thread, and the patience you have left.', { label: 'Mending' });
  },
  complete: (state, ctx) => {
    mendGarment(state, ctx.uid, M.wear, M.cap);
    const text = 'The seam holds. It will not win prizes.';
    state.log.push({ t: state.t, text, kind: 'plain' });
    return [{ type: 'log', text, kind: 'plain' }];
  },
});

// --- outfit:change --------------------------------------------------------------------------------
register({
  id: 'outfit:change',
  label: (state, ctx) => {
    const g = garment(state, ctx.uid);
    return g ? `Put on ${garmentLabel(state, g).replace(/^./, (c) => c.toLowerCase())}` : 'Change clothes';
  },
  minutes: CLOTHING.outfitMinutes,
  activity: 'wait',
  variants: (state, ctx) => {
    const list = reachableGarments(state, ctx.placeId).filter((g) => g.where !== 'worn');
    return list.length ? list.map((g) => ({ ...ctx, uid: g.uid })) : [ctx];
  },
  requires: (state, ctx) => {
    const g = garment(state, ctx.uid);
    if (!g) return 'Nothing else to put on.';
    if (isWet(state, g)) return `Still wet until ${clock(g.wetUntilH)}.`;
    return true;
  },
  detail: (state, ctx) => {
    const g = garment(state, ctx.uid);
    return g ? `Presentable ${Math.round(garmentPresentable(g, normFor(state, ctx.placeId)))} here` : undefined;
  },
  start: () => took('You change.', { label: 'Changing' }),
  complete: (state, ctx) => {
    const g = garment(state, ctx.uid);
    if (!g || !wear(state, g.uid, atHome(state, ctx) ? 'shelf' : 'carried')) return [];
    const text = `${nameOf(g)} on.`;
    return [{ type: 'log', text, kind: 'plain' }];
  },
});
