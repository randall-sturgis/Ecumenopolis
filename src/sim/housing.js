// Owner: P2. The tenancy and its state machine (§5.4, §9.2).
//
//   housed    rent is paid past the due time (paidUntilH, pushed 24 h by a grace)
//   arrears   from the due time, unpaid: a 6 cr late fee is added at once; grace runs to the next Duoday 20:00
//   notice    from that Duoday 20:00: a Notice of Removal on the door, and Hollis comes by
//   lockedOut from the next Quartday 08:00: the door is sealed, the shelf and spare outfits go to the hold
//   evicted   one more full sixday unpaid after the lock-out: the hold is sold against the debt, home is gone
//
// Paying everything owed (every unpaid sixday + the fee, + the 15 cr hold release once locked out) puts you
// back to `housed`. After eviction, re-renting costs a 60 cr deposit plus a sixday's rent.
import { TIME, NEEDS, HOUSING, ECON } from '../config.js';
import { GARMENTS, ITEMS } from '../data/items.js';
import { HOME_DOORS } from '../data/text.js';
import { clamp } from '../core/math.js';
import { cr, clock } from '../core/format.js';
import { nextAt, weekdayOf, sixdayOf } from './clock.js';
import { rand } from '../core/rng.js';
import { spendTenths, toTenths, moneyEvent, sellValue, stepDebts } from './economy.js';

export const defaults = {
  housing: { graceForH: null, arrearsSinceH: null, noticeAtH: null, lockedAtH: null, evictAtH: null, lastNotice: null },
};

const SIXDAY = TIME.hoursPerSixday;
const ADDRESS = ['housed', 'arrears', 'notice'];

export function status(state) {
  return state.housing.status;
}

/** Do you have an address the Exchange accepts (a home that is not sealed)? */
export function hasAddress(state) {
  return Boolean(state.housing.home) && ADDRESS.includes(state.housing.status);
}

/** Can you use your cell (sleep, shelf, terminal)? */
export function cellOpen(state) {
  return hasAddress(state);
}

/** When the current rent runs out (game hours), including a granted day's grace. */
export function dueAtH(state) {
  const h = state.housing;
  return h.paidUntilH + (h.graceForH != null && h.graceForH === h.paidUntilH ? HOUSING.grace.hours : 0);
}

/** The derived shelter need, 0..100. */
export function shelterValue(state) {
  const h = state.housing;
  const S = NEEDS.shelter;
  switch (h.status) {
    case 'housed':
      return Math.max(S.housedFloor, clamp(((dueAtH(state) - state.t) / S.fullHours) * 100, 0, 100));
    case 'arrears': return S.arrears;
    case 'notice': return S.notice;
    default: return 0;
  }
}

/** Rent for one sixday, in cr (including the levy and any rent review). */
export function rentCr(state) {
  return state.housing.rent + (state.world.mods.rentDelta ?? 0);
}

/** How many whole sixdays are unpaid at t (0 while housed). */
export function unpaidSixdays(state) {
  const h = state.housing;
  if (!['arrears', 'notice', 'lockedOut'].includes(h.status)) return 0;
  return Math.max(1, Math.floor((state.t - h.paidUntilH) / SIXDAY) + 1);
}

/** Everything owed to the steward right now, in tenths: { rent, fee, release, total, sixdays }. */
export function owed(state) {
  const h = state.housing;
  const sixdays = unpaidSixdays(state);
  const rent = sixdays * toTenths(rentCr(state));
  const fee = h.lateFeeCharged && sixdays > 0 ? toTenths(HOUSING.lateFeeCr) : 0;
  const release = h.status === 'lockedOut' ? toTenths(HOUSING.holdReleaseCr) : 0;
  return { rent, fee, release, total: rent + fee + release, sixdays };
}

/** A late fee still on the account while housed again (a grace lifted the arrears; the fee stays owing), in tenths. */
export function feeOwedHoused(state) {
  const h = state.housing;
  return h.status === 'housed' && h.lateFeeCharged ? toTenths(HOUSING.lateFeeCr) : 0;
}

/** Cost to re-rent after eviction, in tenths. */
export function reRentTenths(state) {
  return toTenths(HOUSING.reRentDepositCr) + toTenths(HOUSING.rentCr + HOUSING.levyCr + (state.world.mods.rentDelta ?? 0));
}

/** A fresh lease from now: paid until the next Restday 12:00, or the one after if that is too close. */
function leaseEnd(state) {
  let end = nextAt(state.t, HOUSING.dueHour, HOUSING.dueWeekday);
  if (end - state.t < HOUSING.newLeaseMinHours) end += SIXDAY;
  return end;
}

function log(state, text, kind = 'plain') {
  state.log.push({ t: state.t, text, kind });
  return { type: 'log', text, kind };
}

function clearArrears(state) {
  const h = state.housing;
  h.status = 'housed';
  h.lateFeeCharged = false;
  h.arrearsSinceH = null;
  h.noticeAtH = null;
  h.lockedAtH = null;
  h.evictAtH = null;
}

/** Give back what the steward holds: shelf entries return to the shelf, garments to the shelf hook. */
function returnHold(state) {
  const h = state.housing;
  for (const entry of h.hold) {
    if (entry.kind === 'garment') {
      const g = state.garments.find((x) => x.uid === entry.uid);
      if (g) g.where = 'shelf';
    } else if (entry.itemId) {
      if (state.shelf.length < NEEDS.food.shelfSlots) state.shelf.push({ itemId: entry.itemId, boughtAt: entry.boughtAt });
    }
  }
  h.hold = [];
}

/**
 * Pay rent. While housed this pays the coming sixday; in arrears or under notice it pays everything owed;
 * locked out it pays everything plus the hold release and gives the hold back; evicted it re-rents.
 * Returns { ok, text, events }.
 */
export function payRent(state) {
  const h = state.housing;
  const events = [];
  if (h.status === 'evicted' || !h.home) {
    const cost = reRentTenths(state);
    if (!spendTenths(state, cost, 'Deposit and rent, cell 4417-K')) return { ok: false, text: `Re-renting takes ${cr(cost)}.`, events };
    h.home = 'cell';
    h.rent = HOUSING.rentCr + HOUSING.levyCr;
    h.paidUntilH = leaseEnd(state);
    h.graceForH = null;
    clearArrears(state);
    events.push(moneyEvent(-cost, 'Deposit and rent, cell 4417-K'), { type: 'housing', status: 'housed' });
    events.push(log(state, 'Hollis slides a new key card under the glass. The same cell; somebody else\'s scratches on the door.', 'good'));
    return { ok: true, text: `Cell 4417-K is yours again, paid to ${weekdayOf(h.paidUntilH)} ${clock(h.paidUntilH)}.`, events };
  }
  if (h.status === 'housed') {
    const fee = feeOwedHoused(state);
    const cost = toTenths(rentCr(state)) + fee;
    if (!spendTenths(state, cost, 'Rent')) return { ok: false, text: fee ? `Rent and the late fee come to ${cr(cost)}.` : `Rent is ${cr(cost)}.`, events };
    h.paidUntilH += SIXDAY;
    h.lateFeeCharged = false;
    state.stats.rentStreak = (state.stats.rentStreak ?? 0) + 1;
    events.push(moneyEvent(-cost, 'Rent'));
    return { ok: true, text: `Rent paid. The door is yours until ${weekdayOf(dueAtH(state))} ${clock(dueAtH(state))}.`, events };
  }
  // arrears, notice, lockedOut
  const due = owed(state);
  const wasLocked = h.status === 'lockedOut';
  if (!spendTenths(state, due.total, wasLocked ? 'Arrears and hold release' : 'Rent arrears')) {
    return { ok: false, text: `You owe ${cr(due.total)}.`, events };
  }
  h.paidUntilH += due.sixdays * SIXDAY;
  if (h.paidUntilH <= state.t) h.paidUntilH = leaseEnd(state); // never leave a payment still in arrears
  clearArrears(state);
  state.stats.rentStreak = 0;
  events.push(moneyEvent(-due.total, wasLocked ? 'Arrears and hold release' : 'Rent arrears'), { type: 'housing', status: 'housed' });
  if (wasLocked) {
    returnHold(state);
    events.push(log(state, 'Hollis peels the seal off your door himself and hands back a crate with your things in it.', 'good'));
    return { ok: true, text: 'Paid in full. The seal comes off and your things come back.', events };
  }
  events.push(log(state, 'Hollis takes the Notice of Removal down. "Good," he says, and writes something in his book.', 'good'));
  return { ok: true, text: `Arrears paid. Housed until ${weekdayOf(dueAtH(state))} ${clock(dueAtH(state))}.`, events };
}

/** Can you prepay another sixday? (At most two sixdays beyond the one in hand.) true or a reason. */
export function canPrepay(state) {
  const h = state.housing;
  if (h.status !== 'housed' || !h.home) return 'Clear what you owe first.';
  if (h.paidUntilH - state.t + SIXDAY > SIXDAY * (1 + HOUSING.prepayMaxSixdays)) return 'Hollis takes no more than two sixdays ahead.';
  return true;
}

/** Pay one sixday ahead. Returns { ok, text, events }. */
export function prepay(state) {
  const can = canPrepay(state);
  if (can !== true) return { ok: false, text: can, events: [] };
  return payRent(state);
}

/** Ask Hollis for a day's grace: pushes the current due time 24 h, once per sixday. true or a reason. */
export function canGrace(state) {
  const h = state.housing;
  if ((state.npcs.hollis?.regard ?? 0) < HOUSING.grace.regard) return 'Hollis does not know you well enough for favours.';
  if (h.graceUsedSixday === sixdayOf(state.t)) return 'You have had your grace this sixday.';
  if (h.status === 'housed' && h.paidUntilH - state.t > HOUSING.graceWindowHours) return 'Rent is not due yet.';
  if (!['housed', 'arrears', 'notice'].includes(h.status)) return 'Past grace now.';
  // A day's grace pushes the due time 24 h; once that is already behind you, there is nothing left to push.
  if (h.paidUntilH + HOUSING.grace.hours <= state.t) return 'Past grace now. Hollis wants the arrears, not promises.';
  if (h.graceForH === h.paidUntilH) return 'You already have a day.';
  return true;
}

export function grantGrace(state) {
  const h = state.housing;
  const events = [];
  h.graceUsedSixday = sixdayOf(state.t);
  h.graceForH = h.paidUntilH;
  if (h.status !== 'housed' && dueAtH(state) > state.t) {
    // Back to housed until the new due time; the late fee already charged stays on the account
    // (lateFeeCharged), collected with the next rent:pay.
    h.status = 'housed';
    h.arrearsSinceH = null;
    h.noticeAtH = null;
    events.push({ type: 'housing', status: 'housed' });
  }
  return events;
}

/** Move up to Lantern Close: 120 deposit + 100 for the first sixday. Returns { ok, text, events }. */
export function moveToLantern(state) {
  const h = state.housing;
  const cost = toTenths(HOUSING.lantern.depositCr + HOUSING.lantern.rentCr);
  if (!spendTenths(state, cost, 'Lantern Close deposit and rent')) return { ok: false, text: `Lantern Close takes ${cr(cost)} up front.`, events: [] };
  h.home = 'lanternCell';
  state.flags.livedLantern = true; // so its door and bunk can later say 'any more'
  h.rent = HOUSING.lantern.rentCr;
  // The 100 cr buys a Lantern sixday on top of whatever the cell rent had already paid for.
  h.paidUntilH = Math.max(h.paidUntilH + SIXDAY, leaseEnd(state));
  h.graceForH = null;
  const fee = h.lateFeeCharged;
  clearArrears(state);
  h.lateFeeCharged = fee; // a late fee lifted by a grace is still owed
  const events = [moneyEvent(-cost, 'Lantern Close deposit and rent'), { type: 'housing', status: 'housed' }];
  events.push(log(state, 'Level −53. Nine levels up, the air tastes of nothing at all, which is the point.', 'good'));
  return { ok: true, text: 'Lantern Close. Your crate goes up in the lift ahead of you.', events };
}

/** Seal the door now (the lock-out step; also used by ecu.evict). Returns events. */
export function lockOut(state) {
  const h = state.housing;
  const events = [];
  h.status = 'lockedOut';
  h.lockedAtH = state.t;
  h.evictAtH = state.t + HOUSING.evictAfterHours;
  // The shelf and spare outfits go to the steward's hold.
  for (const entry of state.shelf) h.hold.push({ kind: 'item', itemId: entry.itemId, boughtAt: entry.boughtAt });
  state.shelf = [];
  for (const g of state.garments) {
    if (g.where === 'shelf') {
      g.where = 'hold';
      h.hold.push({ kind: 'garment', uid: g.uid });
    }
  }
  events.push({ type: 'housing', status: 'lockedOut' });
  events.push(log(state, 'Your door is sealed. A strip of red tape, a stamp, a number to call. Your things are in the steward\'s hold.', 'warn'));
  // If you are inside, you are shown out.
  if (state.location.placeId === h.home) {
    if (state.busy && state.busy.activity !== 'shift') state.busy = null;
    const gallery = h.home === 'lanternCell' ? 'lanternGallery' : 'hive';
    state.location = { placeId: gallery, entryId: 'fromCell' };
    events.push({ type: 'arrive', placeId: gallery, entryId: 'fromCell' });
  }
  return events;
}

/** Evict: the hold is sold against the arrears, the home is gone. Returns events. */
export function evict(state) {
  const h = state.housing;
  const door = HOME_DOORS[h.home]?.door;
  let sold = 0;
  for (const entry of h.hold) {
    if (entry.kind === 'garment') {
      const i = state.garments.findIndex((g) => g.uid === entry.uid);
      if (i >= 0) {
        sold += sellValue(state.garments[i]);
        state.garments.splice(i, 1);
      }
    } else {
      sold += Math.floor((ITEMS[entry.itemId]?.price ?? 0) * ECON.garmentSellFactor);
    }
  }
  h.hold = [];
  h.status = 'evicted';
  h.home = null;
  h.graceForH = null;
  h.lateFeeCharged = false;
  h.evictAtH = null;
  state.stats.rentStreak = 0;
  const text = sold > 0
    ? `Evicted. The steward's hold was sold for ${cr(toTenths(sold))} against what you owed; the rest is written off with your name.`
    : `Evicted. ${door ? `Cell ${door}` : 'Your old cell'} has a new name on the door by evening.`;
  return [{ type: 'housing', status: 'evicted' }, log(state, text, 'warn')];
}

/** Advance the housing state machine (and the lender's due date). Returns events. */
export function stepHousing(state) {
  const h = state.housing;
  const events = [...stepDebts(state)];
  if (!h.home && h.status !== 'evicted') return events;

  if (h.status === 'housed' && h.home && state.t >= dueAtH(state)) {
    h.status = 'arrears';
    h.arrearsSinceH = dueAtH(state);
    h.noticeAtH = nextAt(h.arrearsSinceH, HOUSING.graceEnds.hour, HOUSING.graceEnds.weekday);
    h.lockedAtH = null;
    state.stats.rentStreak = 0;
    if (!h.lateFeeCharged) h.lateFeeCharged = true;
    events.push({ type: 'housing', status: 'arrears' });
    events.push(log(state, `Rent is past due. A ${cr(toTenths(HOUSING.lateFeeCr))} late fee goes on the account; the steward expects you by ${weekdayOf(h.noticeAtH)} ${clock(h.noticeAtH)}.`, 'warn'));
  }
  if (h.status === 'arrears' && state.t >= (h.noticeAtH ?? Infinity)) {
    h.status = 'notice';
    h.lockedAtH = nextAt(h.noticeAtH, HOUSING.lockOutAt.hour, HOUSING.lockOutAt.weekday);
    events.push({ type: 'housing', status: 'notice' });
    events.push(log(state, `A Notice of Removal is pasted to your door. Hollis Vane knocks, apologises for knocking, and says ${weekdayOf(h.lockedAtH)} ${clock(h.lockedAtH)}.`, 'warn'));
  }
  if (h.status === 'notice' && state.t >= (h.lockedAtH ?? Infinity)) {
    events.push(...lockOut(state));
  }
  if (h.status === 'lockedOut' && state.t >= (h.evictAtH ?? Infinity)) {
    events.push(...evict(state));
  }
  return events;
}

/** A small night-out risk for the sleep hall or a bench (§5.4): a lost stack, a warden's fine. Returns events. */
export function roughNightRisks(state, bed) {
  const events = [];
  const conf = bed === 'hall' ? HOUSING.sleepHall : bed === 'bench' ? HOUSING.bench : null;
  if (!conf) return events;
  if (bed === 'bench' && rand(state) < conf.fineChance) {
    const tenths = Math.min(state.credits, toTenths(conf.fineCr));
    if (tenths > 0) {
      spendTenths(state, tenths, 'Warden\'s fine');
      events.push(moneyEvent(-tenths, 'Warden\'s fine'));
    }
    events.push(log(state, 'A warden\'s torch in your face, a fine slip in your hand. Benches are for sitting.', 'warn'));
  }
  if (rand(state) < conf.lossChance) {
    const stacks = Object.keys(state.inventory.items);
    if (stacks.length) {
      const itemId = stacks[Math.floor(rand(state) * stacks.length)];
      const qty = state.inventory.items[itemId];
      delete state.inventory.items[itemId];
      if (state.inventory.bought) delete state.inventory.bought[itemId];
      events.push(log(state, `You wake lighter: ${qty} × ${ITEMS[itemId]?.name ?? GARMENTS[itemId]?.name ?? itemId} gone in the night.`, 'warn'));
    }
  }
  return events;
}

/** A one-line status for the door light and the terminal. */
export function statusLine(state) {
  const h = state.housing;
  switch (h.status) {
    case 'housed': return `Paid until ${weekdayOf(dueAtH(state))} ${clock(dueAtH(state))} · ${cr(toTenths(rentCr(state)))} a sixday`;
    case 'arrears': return `In arrears · ${cr(owed(state).total)} owed · notice ${weekdayOf(h.noticeAtH)} ${clock(h.noticeAtH)}`;
    case 'notice': return `Notice of Removal · ${cr(owed(state).total)} owed · sealed ${weekdayOf(h.lockedAtH)} ${clock(h.lockedAtH)}`;
    case 'lockedOut': return `Locked out · ${cr(owed(state).total)} to reclaim the door and the hold`;
    case 'evicted': return `No address · re-renting takes ${cr(reRentTenths(state))}`;
    default: return h.status;
  }
}
