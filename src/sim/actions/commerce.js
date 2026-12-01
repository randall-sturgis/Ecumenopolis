// Owner: P2. Buying and selling, the dole, the lender and the shelf.
//   buy:<itemId>            vendor = ctx.hotspotId; food and drink go to the pockets (with a purchase time, so they
//                           spoil), tools install themselves, garments go in the bag, on-the-spot meals are eaten now.
//                           At Brannoch's, a second row puts it on the slate (regard ≥ 60, ≤ 5 cr).
//   sell:garment            one row per spare garment the buyer (the hotspot) takes: the Rag Exchange anything at
//                           floor(price × wear/100 × 0.3); the Kessendine outfitter collars only (ECON.garmentBuyers)
//   dole:queue              60–90 min in line, then a dole bar (two on the Name-Day); once a day
//   lender:borrow/repay     Sallow Fen
//   shelf:open              the pockets panel with the shelf column
//   shelf:store / shelf:take  move food or a garment between the pockets and the shelf (cell only)
import { register, ok, fail } from './registry.js';

// ok() fixes minutes at 0; took() leaves them undefined so the registry uses the def's own minutes (a timed action).
const took = (text, extra = {}) => ok(text, { minutes: undefined, ...extra });
import { ITEMS, GARMENTS, itemDef } from '../../data/items.js';
import { ECON, CLOTHING, NEEDS, EVENTS as EV } from '../../config.js';
import { cr, dur } from '../../core/format.js';
import { randInt } from '../../core/rng.js';
import { dayOf } from '../clock.js';
import {
  price, toTenths, slateRoom, sellValue, garmentBuyer, buyerTakes, NOT_THEIR_LINE, earn, moneyEvent, canBorrow, borrow, repay,
} from '../economy.js';
import {
  acquire, canAcquire, add, count, storeFromPockets, takeToPockets, shelfFree, shelfRows, reachableGarments, dropGarment,
} from '../inventory.js';
import { presentable, garmentLabel } from '../clothing.js';
import { cellOpen } from '../housing.js';
import { doleEligible } from '../work.js';
import { eatFood } from '../needs.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const NEED_WORDS = { food: 'Food', water: 'Water', sleep: 'Rest', health: 'Health', air: 'Breath' };

/** "Food +18 · keeps 4 d" style effect text for an item or garment. */
export function itemDetail(itemId) {
  const def = itemDef(itemId);
  if (!def) return undefined;
  if (GARMENTS[itemId]) {
    const norm = { ostrevane: 'Ostrevane wear', work: 'work wear', kessendine: 'Kessendine dress' }[def.norm] ?? def.norm;
    return `Wear ${def.wear}, clean ${def.clean} · ${norm}`;
  }
  const parts = Object.entries(def.effects ?? {}).map(([k, v]) => `${NEED_WORDS[k] ?? cap(k)} ${v >= 0 ? '+' : ''}${v}`);
  if (def.maskHours) parts.push(`+${def.maskHours} mask hours`);
  if (def.treats) parts.push(`treats ${def.treats.replace(/([A-Z])/g, ' $1').toLowerCase()}`);
  if (def.uses) parts.push(`${def.uses} uses`);
  if (itemId === 'purifier') parts.push('next 4 L safe');
  if (itemId === 'flask2') parts.push('carry 2 L');
  if (itemId === 'blackoutShade') parts.push('daytime sleep in the cell');
  if (itemId === 'maskFrame') parts.push('enables the mask (F)');
  if (def.onSpot) parts.push(`eaten here, ${dur(def.eatMinutes)}`);
  else if (def.keepsDays) parts.push(`keeps ${def.keepsDays} d`);
  return parts.join(' · ') || def.desc;
}

const atHome = (state, ctx) => (ctx.placeId ?? state.location.placeId) === state.housing.home && cellOpen(state);

// --- buy ------------------------------------------------------------------------------------------
const buyPrice = (state, ctx) => (ctx.arg ? price(state, ctx.arg, ctx.hotspotId) : 0);

register({
  id: 'buy',
  label: (state, ctx) => `${itemDef(ctx.arg)?.name ?? ctx.arg ?? 'Something'}${ctx.slate ? ' · on the slate' : ''}`,
  costCr: (state, ctx) => (ctx.slate ? 0 : buyPrice(state, ctx)),
  minutes: (state, ctx) => (ITEMS[ctx.arg]?.onSpot ? ITEMS[ctx.arg].eatMinutes : 0),
  variants: (state, ctx) => {
    const rows = [ctx];
    if (ctx.hotspotId === 'brannoch' && ITEMS[ctx.arg]?.kind === 'food' && (state.npcs.brannoch?.regard ?? 0) >= ECON.debts.slate.regard) {
      rows.push({ ...ctx, slate: true });
    }
    return rows;
  },
  requires: (state, ctx) => {
    const def = itemDef(ctx.arg);
    if (!def) return 'Not sold here.';
    const can = canAcquire(state, ctx.arg);
    if (can !== true) return can;
    if (ctx.arg === 'noodleBowl' && presentable(state) < CLOTHING.thresholds.pell) return 'Pell will not seat you like that. "Wash, then noodles."';
    if (ctx.slate) {
      const room = slateRoom(state);
      if (room < toTenths(buyPrice(state, ctx))) return `The slate has ${cr(room)} of room.`;
    }
    return true;
  },
  detail: (state, ctx) => itemDetail(ctx.arg),
  start: (state, ctx) => {
    const def = itemDef(ctx.arg);
    const p = buyPrice(state, ctx);
    const events = [];
    if (ctx.slate) {
      state.debts.slate = (state.debts.slate ?? 0) + toTenths(p);
      events.push({ type: 'log', text: `Brannoch chalks ${cr(toTenths(p))} on the slate under your number.`, kind: 'plain' });
    }
    if (ITEMS[ctx.arg]?.onSpot) {
      const eaten = eatFood(state, ctx.arg);
      events.push(...(eaten.events ?? []));
      return took(eaten.text, { events, sound: 'buy', pose: { anchorId: ctx.hotspotId ?? null, name: 'eat' }, label: `Eating: ${def.name}` });
    }
    const said = acquire(state, ctx.arg);
    return ok(said ?? `${def.name}, ${cr(toTenths(p))}.`, { events, sound: 'buy' });
  },
  complete: () => [],
});

// --- sell:garment ---------------------------------------------------------------------------------
// The buyer is the hotspot: the Rag Exchange takes anything spare; the Kessendine outfitter only its own collars
// (ECON.garmentBuyers), and pays by wear and cleanliness.
const BUYER_WORDS = {
  ragExchange: {
    none: 'Nothing spare to sell. (They will not take what you are wearing.)',
    paid: (v) => `The Rag Exchange counts out ${v} and folds it onto a pile.`,
  },
  outfitter: {
    none: 'Nothing they would buy. The outfitter takes collar suits, and not the one you are wearing.',
    paid: (v) => `The outfitter turns the collar to the light, runs a thumb along the cuffs and pays ${v}. It will be pressed and on a hanger by Primday.`,
    worn: 'The outfitter looks at the cuffs and shakes her head. "We do not buy rags. The Row will."',
    line: 'The outfitter only buys collar suits.',
  },
};
const buyerOf = (ctx) => (ECON.garmentBuyers?.[ctx.hotspotId] ? ctx.hotspotId : 'ragExchange');
const wordsOf = (ctx) => BUYER_WORDS[buyerOf(ctx)] ?? BUYER_WORDS.ragExchange;
const valueAt = (g, ctx) => sellValue(g, buyerOf(ctx) === 'ragExchange' ? undefined : buyerOf(ctx));

register({
  id: 'sell:garment',
  label: (state, ctx) => {
    const g = state.garments.find((x) => x.uid === ctx.uid);
    return g ? `Sell ${garmentLabel(state, g)}` : buyerOf(ctx) === 'outfitter' ? 'Sell a collar suit' : 'Sell a garment';
  },
  variants: (state, ctx) => {
    const norms = garmentBuyer(buyerOf(ctx)).norms;
    const spare = reachableGarments(state).filter((g) => g.where !== 'worn' && (!norms || norms.includes(GARMENTS[g.id]?.norm)));
    return spare.length ? spare.map((g) => ({ ...ctx, uid: g.uid })) : [ctx];
  },
  requires: (state, ctx) => {
    const g = state.garments.find((x) => x.uid === ctx.uid);
    const words = wordsOf(ctx);
    if (!g) return words.none;
    if (g.where === 'worn') return 'Not the one you are wearing.';
    const takes = buyerTakes(g, buyerOf(ctx));
    if (takes !== true) return (takes === NOT_THEIR_LINE ? words.line : words.worn) ?? takes;
    if (valueAt(g, ctx) <= 0) return 'Worn to nothing. They would not give you a tenth for it.';
    return true;
  },
  // Only a price this buyer would actually pay: a refused row shows its reason, not "+0 cr".
  detail: (state, ctx) => {
    const g = state.garments.find((x) => x.uid === ctx.uid);
    const value = g && buyerTakes(g, buyerOf(ctx)) === true ? valueAt(g, ctx) : 0;
    return value > 0 ? `+${value} cr` : undefined;
  },
  start: (state, ctx) => {
    const g = state.garments.find((x) => x.uid === ctx.uid);
    const value = valueAt(g, ctx);
    const reason = `Sold ${GARMENTS[g.id]?.name ?? g.id}`;
    dropGarment(state, g.uid);
    earn(state, value, reason);
    return ok(wordsOf(ctx).paid(cr(toTenths(value))), { events: [moneyEvent(toTenths(value), reason)], sound: 'buy' });
  },
});

// --- dole:queue -----------------------------------------------------------------------------------
const nameDay = (state) => state.world.active?.some((e) => e.id === 'nameDay');

register({
  id: 'dole:queue',
  label: 'Queue for the dole',
  activity: 'queue',
  pose: 'queue',
  minutes: () => Math.round((NEEDS.food.doleQueueMinutes[0] + NEEDS.food.doleQueueMinutes[1]) / 2),
  requires: (state) => {
    const e = doleEligible(state);
    if (e !== true) return e;
    if (state.job.doleDay === dayOf(state.t)) return 'One bar a day. You have had today\'s.';
    return true;
  },
  detail: (state) => `Free · ${nameDay(state) ? 'two dole bars today' : 'a dole bar'} (Food +22, keeps 2 d)`,
  start: (state) => {
    const [a, b] = NEEDS.food.doleQueueMinutes;
    const minutes = randInt(state, a, b);
    return ok('You take your place in the line. It moves when it moves.', { minutes, activity: 'queue', label: 'The dole line' });
  },
  complete: (state) => {
    const bars = nameDay(state) ? EV.nameDay.doleMul ?? 2 : 1;
    add(state, 'doleBar', bars);
    state.job.doleDay = dayOf(state.t);
    const text = bars > 1
      ? 'Two bars today, for the Emperor\'s Name-Day. The clerk says "Long may he" without looking up.'
      : 'A dole bar, stamped with the Provender Ministry seal, pushed across the counter.';
    state.log.push({ t: state.t, text, kind: 'good' });
    return [{ type: 'log', text, kind: 'good' }];
  },
});

// --- lender ---------------------------------------------------------------------------------------
const L = ECON.debts.lender;

register({
  id: 'lender:borrow',
  label: `Borrow ${L.borrowCr} cr`,
  requires: (state) => canBorrow(state),
  detail: () => `Owe ${L.owedCr} in ${L.dueDays} days · +${Math.round(L.rollover * 100)}% if late`,
  start: (state) => {
    const events = borrow(state);
    if (!events.length) return fail('Fen shakes her head.');
    return ok(`Fen counts out ${L.borrowCr} cr and writes ${L.owedCr} in her book. "Six days, love."`, { events, sound: 'coin' });
  },
});

register({
  id: 'lender:repay',
  label: (state, ctx) => (ctx.chunk ? `Repay ${ECON.repayChunkCr} cr` : `Repay all${state.debts.lender ? ` (${cr(state.debts.lender.amount)})` : ''}`),
  costCr: (state, ctx) => (state.debts.lender ? (ctx.chunk ? Math.min(ECON.repayChunkCr, state.debts.lender.amount / 10) : state.debts.lender.amount / 10) : 0),
  selfCharge: true,
  variants: (state, ctx) => {
    const rows = [ctx];
    if (state.debts.lender && state.debts.lender.amount > toTenths(ECON.repayChunkCr)) rows.push({ ...ctx, chunk: true });
    return rows;
  },
  requires: (state) => (state.debts.lender ? true : 'You owe Fen nothing.'),
  start: (state, ctx) => {
    const events = repay(state, ctx.chunk ? ECON.repayChunkCr : undefined);
    if (!events.length) return fail('Nothing to give her.');
    const left = state.debts.lender?.amount ?? 0;
    return ok(left > 0 ? `Fen takes it. ${cr(left)} still in the book.` : 'Paid off.', { events, sound: 'coin' });
  },
});

// --- the shelf ------------------------------------------------------------------------------------
register({
  id: 'shelf:open',
  label: 'Open the shelf',
  requires: (state, ctx) => (atHome(state, ctx) ? true : 'Not your shelf.'),
  detail: (state) => `${state.shelf.length}/${NEEDS.food.shelfSlots} slots`,
  start: (state) => {
    const rows = shelfRows(state);
    const food = rows.length ? rows.map((r) => `${r.name}${r.spoiled ? ' (spoiled)' : ''}`).join(', ') : 'nothing to eat';
    const spare = state.garments.filter((g) => g.where === 'shelf').length;
    return ok(`On the shelf: ${food}${spare ? `; ${spare} spare outfit${spare > 1 ? 's' : ''} on the hook` : ''}.`, { after: { panel: 'pockets' } });
  },
});

register({
  id: 'shelf:store',
  label: (state, ctx) => {
    if (ctx.uid) {
      const g = state.garments.find((x) => x.uid === ctx.uid);
      return g ? `Hang up ${GARMENTS[g.id]?.name ?? g.id}` : 'Hang up a garment';
    }
    return `Put ${ITEMS[ctx.arg]?.name ?? ctx.arg ?? 'it'} on the shelf`;
  },
  requires: (state, ctx) => {
    if (!atHome(state, ctx)) return 'The shelf is in your cell.';
    if (ctx.uid) {
      const g = state.garments.find((x) => x.uid === ctx.uid);
      if (!g || g.where !== 'carried') return 'Nothing to hang up.';
      return true;
    }
    if (!count(state, ctx.arg)) return 'You are not carrying one.';
    if (shelfFree(state) <= 0) return 'The shelf is full.';
    return true;
  },
  start: (state, ctx) => {
    if (ctx.uid) {
      state.garments.find((x) => x.uid === ctx.uid).where = 'shelf';
      return ok('Hung on the hook.');
    }
    storeFromPockets(state, ctx.arg);
    return ok(`${ITEMS[ctx.arg]?.name ?? ctx.arg} on the shelf.`);
  },
});

register({
  id: 'shelf:take',
  label: (state, ctx) => {
    if (ctx.uid) {
      const g = state.garments.find((x) => x.uid === ctx.uid);
      return g ? `Take ${GARMENTS[g.id]?.name ?? g.id}` : 'Take a garment';
    }
    const entry = typeof ctx.index === 'number' ? state.shelf[ctx.index] : state.shelf.find((e) => e.itemId === ctx.arg);
    return `Take ${ITEMS[entry?.itemId]?.name ?? 'it'} from the shelf`;
  },
  requires: (state, ctx) => {
    if (!atHome(state, ctx)) return 'The shelf is in your cell.';
    if (ctx.uid) return state.garments.some((x) => x.uid === ctx.uid && x.where === 'shelf') || 'Not on the hook.';
    const has = typeof ctx.index === 'number' ? Boolean(state.shelf[ctx.index]) : state.shelf.some((e) => e.itemId === ctx.arg);
    return has || 'Not on the shelf.';
  },
  start: (state, ctx) => {
    if (ctx.uid) {
      state.garments.find((x) => x.uid === ctx.uid).where = 'carried';
      return ok('Folded into your bag.');
    }
    takeToPockets(state, typeof ctx.index === 'number' ? ctx.index : ctx.arg);
    return ok('Into your pocket.');
  },
});
