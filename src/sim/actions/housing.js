// Owner: P2. Rent, grace, the hold, Lantern Close and the cell terminal (§5.4).
// rent:pay works at the steward's office (anything owed, or re-renting after eviction) and at the cell terminal
// (only while housed: arrears can be paid only at the steward's office).
import { register, ok, fail } from './registry.js';

// ok() fixes minutes at 0; took() leaves them undefined so the registry uses the def's own minutes (a timed action).
const took = (text, extra = {}) => ok(text, { minutes: undefined, ...extra });
import { HOUSING, TIME } from '../../config.js';
import { cr, clock } from '../../core/format.js';
import { weekdayOf } from '../clock.js';
import { toTenths, debtLines, totalDebt } from '../economy.js';
import {
  payRent, prepay, canPrepay, feeOwedHoused, canGrace, grantGrace, moveToLantern, owed, rentCr, reRentTenths, dueAtH, statusLine,
} from '../housing.js';

const TIME_SIXDAY = TIME.hoursPerSixday;
const atTerminal = (ctx) => ctx.hotspotId === 'terminal';

function rentLabel(state) {
  const h = state.housing;
  switch (h.status) {
    case 'housed': return 'Pay rent';
    case 'arrears':
    case 'notice': return 'Pay the arrears';
    case 'lockedOut': return 'Pay the arrears and release the hold';
    default: return 'Re-rent cell 4417-K';
  }
}

function rentDueCr(state) {
  const h = state.housing;
  if (h.status === 'housed') return rentCr(state) + feeOwedHoused(state) / 10;
  if (h.status === 'evicted' || !h.home) return reRentTenths(state) / 10;
  return owed(state).total / 10;
}

register({
  id: 'rent:pay',
  label: (state) => rentLabel(state),
  costCr: (state) => rentDueCr(state),
  selfCharge: true,
  requires: (state, ctx) => {
    const h = state.housing;
    if (atTerminal(ctx) && h.status !== 'housed') return 'Arrears are paid at the steward\'s office.';
    if (atTerminal(ctx) && ctx.placeId !== h.home) return 'Not your terminal.';
    if (h.status === 'housed' && h.paidUntilH - state.t > TIME_SIXDAY) return `Paid until ${weekdayOf(dueAtH(state))} ${clock(dueAtH(state))}. Pay ahead instead.`;
    return true;
  },
  detail: (state) => {
    const h = state.housing;
    if (h.status === 'housed') return `Covers to ${weekdayOf(h.paidUntilH + TIME_SIXDAY)} ${clock(h.paidUntilH + TIME_SIXDAY)}${feeOwedHoused(state) ? ` · with the ${cr(feeOwedHoused(state))} late fee` : ''}`;
    if (h.status === 'evicted' || !h.home) return `Deposit ${HOUSING.reRentDepositCr} + a sixday`;
    const o = owed(state);
    const bits = [`${o.sixdays} sixday${o.sixdays > 1 ? 's' : ''} ${cr(o.rent)}`];
    if (o.fee) bits.push(`late fee ${cr(o.fee)}`);
    if (o.release) bits.push(`hold release ${cr(o.release)}`);
    return bits.join(' + ');
  },
  start: (state) => {
    const r = payRent(state);
    return r.ok ? ok(r.text, { events: r.events, sound: 'coin' }) : fail(r.text);
  },
});

register({
  id: 'rent:prepay',
  label: 'Pay a sixday ahead',
  costCr: (state) => rentCr(state),
  selfCharge: true,
  visible: (state) => state.housing.status === 'housed' && Boolean(state.housing.home),
  requires: (state, ctx) => {
    if (atTerminal(ctx) && ctx.placeId !== state.housing.home) return 'Not your terminal.';
    if (state.housing.paidUntilH - state.t <= TIME_SIXDAY) return 'Pay this sixday\'s rent first.';
    return canPrepay(state);
  },
  detail: (state) => `Covers to ${weekdayOf(state.housing.paidUntilH + TIME_SIXDAY)} ${clock(state.housing.paidUntilH + TIME_SIXDAY)}`,
  start: (state) => {
    const r = prepay(state);
    return r.ok ? ok(r.text, { events: r.events, sound: 'coin' }) : fail(r.text);
  },
});

register({
  id: 'rent:grace',
  label: 'Ask Hollis for a day\'s grace',
  visible: (state) => Boolean(state.housing.home),
  requires: (state) => canGrace(state),
  detail: () => `Due time +${HOUSING.grace.hours} h · once a sixday`,
  start: (state) => {
    const events = grantGrace(state);
    const due = dueAtH(state);
    return ok(`Hollis sighs, then writes it in. "${weekdayOf(due)}, ${clock(due)}. Not a minute after."`, { events });
  },
});

register({
  id: 'hold:reclaim',
  label: 'Reclaim your door and your things',
  costCr: (state) => (state.housing.status === 'lockedOut' ? owed(state).total / 10 : 0),
  selfCharge: true,
  visible: (state) => state.housing.status === 'lockedOut' || state.housing.hold.length > 0,
  requires: (state) => (state.housing.status === 'lockedOut' ? true : 'Nothing in the hold.'),
  detail: (state) => {
    const o = owed(state);
    return `Arrears ${cr(o.rent + o.fee)} + release ${cr(o.release)} · ${state.housing.hold.length} things in the hold`;
  },
  start: (state) => {
    const r = payRent(state);
    return r.ok ? ok(r.text, { events: r.events, sound: 'coin' }) : fail(r.text);
  },
});

register({
  id: 'home:lantern',
  label: 'Take a cell in Lantern Close',
  costCr: () => HOUSING.lantern.depositCr + HOUSING.lantern.rentCr,
  selfCharge: true,
  minutes: HOUSING.lanternMinutes,
  visible: (state) => state.housing.home !== 'lanternCell',
  requires: (state) => {
    if (state.housing.status !== 'housed') return 'Hollis will not recommend a tenant in arrears.';
    return true;
  },
  detail: () => `Level −53 · air 70 · ${HOUSING.lantern.depositCr} deposit + ${HOUSING.lantern.rentCr} a sixday`,
  start: (state) => {
    if (state.credits < toTenths(HOUSING.lantern.depositCr + HOUSING.lantern.rentCr)) return fail('Not enough for the deposit.');
    return took('Forms in triplicate. Hollis stamps each one as if it pleased him, which it does.', { activity: 'wait', label: 'Lantern Close paperwork' });
  },
  complete: (state) => {
    const r = moveToLantern(state);
    if (!r.ok) {
      state.log.push({ t: state.t, text: r.text, kind: 'warn' });
      return [{ type: 'log', text: r.text, kind: 'warn' }];
    }
    return [...r.events, { type: 'log', text: r.text, kind: 'good' }];
  },
});

register({
  id: 'terminal:bills',
  label: 'Bills and notices',
  requires: (state, ctx) => (ctx.placeId === state.housing.home ? true : 'Not your terminal.'),
  start: (state) => {
    const lines = [statusLine(state)];
    for (const d of debtLines(state)) lines.push(`${d.label}: ${cr(d.tenths)}${d.dueH != null ? `, due ${weekdayOf(d.dueH)} ${clock(d.dueH)}` : ''}`);
    if (!totalDebt(state)) lines.push('No debts.');
    return ok(lines.join(' · '), { after: { panel: 'ledger' } });
  },
});
