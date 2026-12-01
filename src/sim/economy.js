// Owner: P2. Money, prices, the ledger and debts (§6).
// Money is an integer count of tenths of a credit (state.credits). Prices in config/data are written in cr;
// toTenths() is the only conversion. Never store floats in credits.
//
// Debts (state.debts, all in tenths):
//   lender:   { amount, dueH } | null — Sallow Fen. 30 now, 36 owed in 6 days; unpaid on the due date it
//             rolls over at +20% for another 6 days. At most 90 outstanding.
//   hospital: no interest; 25% of each wage is garnished while any is owed.
//   advance:  the foreman's advance (+ fee), taken whole from the next wage.
//   slate:    Brannoch's slate (≤ 5 cr), settled whole from the next wage.
import { ECON, CLOTHING } from '../config.js';
import { ITEMS, GARMENTS, VENDORS } from '../data/items.js';
import { cr } from '../core/format.js';
import { presentable } from './clothing.js';

export const defaults = {};

const DAY = 24;

/** cr → tenths, e.g. 1.5 → 15. */
export function toTenths(crAmount) {
  return Math.round((crAmount ?? 0) * 10);
}

/** tenths → cr. */
export function toCr(tenths) {
  return tenths / 10;
}

export function canAfford(state, crAmount) {
  return state.credits >= toTenths(crAmount);
}

/** Add a ledger line (ring of ECON.ledgerSize). */
export function addLedger(state, deltaTenths, reason) {
  state.ledger.push({ t: state.t, delta: deltaTenths, reason });
  if (state.ledger.length > ECON.ledgerSize) state.ledger.splice(0, state.ledger.length - ECON.ledgerSize);
}

/** Pay `crAmount`; returns false (and changes nothing) if it cannot be afforded. */
export function spend(state, crAmount, reason = 'spent') {
  return spendTenths(state, toTenths(crAmount), reason);
}

/** Pay an amount already in tenths. */
export function spendTenths(state, tenths, reason = 'spent') {
  tenths = Math.round(tenths);
  if (tenths <= 0) return true;
  if (state.credits < tenths) return false;
  state.credits -= tenths;
  state.stats.spent += tenths;
  addLedger(state, -tenths, reason);
  return true;
}

/** Receive `crAmount`. Returns the tenths actually received. */
export function earn(state, crAmount, reason = 'earned') {
  return earnTenths(state, toTenths(crAmount), reason);
}

/** Receive an amount already in tenths. Returns it. */
export function earnTenths(state, tenths, reason = 'earned') {
  tenths = Math.round(tenths);
  if (tenths <= 0) return 0;
  state.credits += tenths;
  state.stats.earned += tenths;
  addLedger(state, tenths, reason);
  return tenths;
}

/** Take up to `crAmount` (a fine you cannot dodge): whatever you have, up to the amount. Returns tenths taken. */
export function takeUpTo(state, crAmount, reason) {
  const tenths = Math.min(state.credits, toTenths(crAmount));
  if (tenths > 0) spendTenths(state, tenths, reason);
  return tenths;
}

/** A money SimEvent. */
export function moneyEvent(deltaTenths, reason) {
  return { type: 'money', delta: deltaTenths, reason };
}

// --- Prices -------------------------------------------------------------------------------------

/** Is this vendor a stall (the < 40 presentable markup applies)? */
export function isStall(vendorId) {
  return ECON.stallVendors.includes(vendorId);
}

/** List price in cr before any modifier: the vendor's own price, else the item's. */
export function listPrice(itemId, vendorId) {
  const def = ITEMS[itemId] ?? GARMENTS[itemId];
  if (!def) return 0;
  return VENDORS[vendorId]?.[itemId] ?? def.price ?? 0;
}

/** The only way to read a price, in cr: vendor list price × world price mods × the stall markup. */
export function price(state, itemId, vendorId) {
  const def = ITEMS[itemId] ?? GARMENTS[itemId];
  if (!def) return 0;
  let p = listPrice(itemId, vendorId);
  for (const tag of def.tags ?? []) p *= state.world.mods.price?.[tag] ?? 1;
  if (vendorId && isStall(vendorId) && presentable(state) < CLOTHING.thresholds.stall) p *= ECON.stallMarkup;
  return Math.round(p * 10) / 10;
}

/** A garment buyer's terms (ECON.garmentBuyers), by hotspot id; anything unlisted buys like the Rag Exchange. */
export function garmentBuyer(buyerId) {
  return ECON.garmentBuyers?.[buyerId] ?? { norms: null, factor: ECON.garmentSellFactor, cleanWeight: 0, minWear: 0 };
}

export const NOT_THEIR_LINE = 'Not their line.';

/** Would this buyer take this garment at all? true, or the reason they will not (NOT_THEIR_LINE: the wrong kind). */
export function buyerTakes(garment, buyerId) {
  const def = GARMENTS[garment?.id];
  const b = garmentBuyer(buyerId);
  if (!def) return 'They do not know what that is.';
  if (b.norms && !b.norms.includes(def.norm)) return NOT_THEIR_LINE;
  if ((garment.wear ?? 0) < b.minWear) return 'Too worn for them.';
  return true;
}

/**
 * What a buyer pays for a garment instance, in whole cr. The Rag Exchange (the default): floor(price × wear/100 × 0.3).
 * Others (ECON.garmentBuyers) also weigh cleanliness; a buyer who would not take it pays 0. Never above the list price.
 */
export function sellValue(garment, buyerId) {
  const def = GARMENTS[garment?.id];
  if (!def) return 0;
  if (buyerId && buyerTakes(garment, buyerId) !== true) return 0;
  const b = garmentBuyer(buyerId);
  const base = def.price ?? def.value ?? ECON.plainTunicValueCr;
  const cleanK = 1 - b.cleanWeight + b.cleanWeight * ((garment.clean ?? 100) / 100);
  return Math.max(0, Math.min(base, Math.floor(base * (garment.wear / 100) * b.factor * cleanK + 1e-9)));
}

// --- Debts --------------------------------------------------------------------------------------

/** Total debt in tenths (lender + hospital + advance + slate). */
export function totalDebt(state) {
  const d = state.debts;
  return (d.lender?.amount ?? 0) + (d.hospital ?? 0) + (d.advance ?? 0) + (d.slate ?? 0);
}

// Fen's book keeps each loan on its own line ({ amount, dueH }), so a second loan has its own six days and only
// an overdue line rolls over. state.debts.lender stays { amount, dueH, loans } with amount the total and dueH the
// earliest due line (what the ledger and the UI show).
function loanLines(loan) {
  if (!Array.isArray(loan.loans)) loan.loans = [{ amount: loan.amount, dueH: loan.dueH }];
  return loan.loans;
}

function syncLoan(state) {
  const loan = state.debts.lender;
  if (!loan) return;
  const lines = loanLines(loan).filter((x) => x.amount > 0).sort((a, b) => a.dueH - b.dueH);
  if (!lines.length) {
    state.debts.lender = null;
    return;
  }
  loan.loans = lines;
  loan.amount = lines.reduce((sum, x) => sum + x.amount, 0);
  loan.dueH = lines[0].dueH;
}

function addLoan(state, tenths, dueH) {
  const loan = state.debts.lender;
  if (!loan) state.debts.lender = { amount: tenths, dueH, loans: [{ amount: tenths, dueH }] };
  else {
    loanLines(loan).push({ amount: tenths, dueH });
    syncLoan(state);
  }
}

/** Can Sallow Fen lend again? true or a reason. */
export function canBorrow(state) {
  const L = ECON.debts.lender;
  const owed = state.debts.lender?.amount ?? 0;
  if (owed + toTenths(L.owedCr) > toTenths(L.maxOutstandingCr)) {
    return `Fen does not lend past ${cr(toTenths(L.maxOutstandingCr))}. You owe ${cr(owed)}.`;
  }
  return true;
}

/** Lender loan: 30 now, 36 owed in 6 days. Returns events (empty if refused). */
export function borrow(state) {
  const L = ECON.debts.lender;
  if (canBorrow(state) !== true) return [];
  addLoan(state, toTenths(L.owedCr), state.t + L.dueDays * DAY);
  earn(state, L.borrowCr, 'Loan from Sallow Fen');
  return [moneyEvent(toTenths(L.borrowCr), 'Loan from Sallow Fen')];
}

/** Repay the lender: `crAmount` (or everything, if omitted), as far as credits allow. Returns events. */
export function repay(state, crAmount) {
  const loan = state.debts.lender;
  if (!loan) return [];
  const want = crAmount == null ? loan.amount : Math.min(loan.amount, toTenths(crAmount));
  const paid = Math.min(want, state.credits);
  if (paid <= 0) return [];
  spendTenths(state, paid, 'Repaid Sallow Fen');
  let left = paid;
  for (const line of loanLines(loan)) { // the oldest line first
    const take = Math.min(left, line.amount);
    line.amount -= take;
    left -= take;
  }
  syncLoan(state);
  const events = [moneyEvent(-paid, 'Repaid Sallow Fen')];
  if (!state.debts.lender) {
    events.push({ type: 'log', text: 'Fen strikes your name through. "Come again," she says, meaning it.', kind: 'good' });
  }
  return events;
}

/** Add to a debt ('hospital' | 'advance' | 'slate'), in cr. */
export function addDebt(state, kind, crAmount) {
  if (kind === 'lender') {
    addLoan(state, toTenths(crAmount), state.t + ECON.debts.lender.dueDays * DAY);
    return;
  }
  state.debts[kind] = (state.debts[kind] ?? 0) + toTenths(crAmount);
}

/** Pay a debt directly ('hospital' | 'slate' | 'advance' | 'lender'), up to `crAmount` (all if omitted). Returns tenths paid. */
export function payDebt(state, kind, crAmount) {
  if (kind === 'lender') {
    const before = state.debts.lender?.amount ?? 0;
    repay(state, crAmount);
    return before - (state.debts.lender?.amount ?? 0);
  }
  const owed = state.debts[kind] ?? 0;
  const want = crAmount == null ? owed : Math.min(owed, toTenths(crAmount));
  const paid = Math.min(want, state.credits);
  if (paid <= 0) return 0;
  spendTenths(state, paid, `Paid ${kind} debt`);
  state.debts[kind] = owed - paid;
  return paid;
}

/** Room left on Brannoch's slate, in tenths (0 if his regard is below 60). */
export function slateRoom(state) {
  const S = ECON.debts.slate;
  if ((state.npcs.brannoch?.regard ?? 0) < S.regard) return 0;
  return Math.max(0, toTenths(S.maxCr) - (state.debts.slate ?? 0));
}

/**
 * Take what is owed out of a wage (tenths): the advance and the slate in full, then 25% for the hospital.
 * Mutates the debts. Returns { net, parts: [{ kind, tenths }] }. Cash day labour is not garnished.
 */
export function garnishDetail(state, wageTenths) {
  let net = Math.max(0, Math.round(wageTenths));
  const parts = [];
  const take = (kind, want) => {
    const t = Math.min(net, Math.max(0, Math.round(want)));
    if (t <= 0) return;
    net -= t;
    state.debts[kind] -= t;
    parts.push({ kind, tenths: t });
  };
  take('advance', state.debts.advance ?? 0);
  take('slate', state.debts.slate ?? 0);
  if ((state.debts.hospital ?? 0) > 0) take('hospital', Math.min(state.debts.hospital, Math.round(wageTenths * ECON.debts.hospital.garnish)));
  return { net, parts };
}

/** Take garnishment from a wage (tenths) for hospital debt, advance and slate; returns the net tenths. */
export function garnish(state, wageTenths) {
  return garnishDetail(state, wageTenths).net;
}

/** Lender rollover: a line unpaid on its due date grows 20% and is due again in 6 days. Returns events. */
export function stepDebts(state) {
  const loan = state.debts.lender;
  if (!loan || state.t < loan.dueH) return [];
  const L = ECON.debts.lender;
  let before = 0;
  let after = 0;
  for (const line of loanLines(loan)) {
    if (state.t < line.dueH) continue;
    before += line.amount;
    line.amount = Math.round(line.amount * (1 + L.rollover));
    after += line.amount;
    line.dueH += L.dueDays * DAY;
  }
  syncLoan(state);
  const text = `Sallow Fen's loan rolls over: ${cr(before)} is now ${cr(after)}.`;
  state.log.push({ t: state.t, text, kind: 'warn' });
  return [{ type: 'log', text, kind: 'warn' }];
}

/** Debts as display rows: [{ kind, label, tenths, dueH? }] (only the ones owed). */
export function debtLines(state) {
  const d = state.debts;
  const rows = [];
  if (d.lender?.amount > 0) rows.push({ kind: 'lender', label: 'Sallow Fen', tenths: d.lender.amount, dueH: d.lender.dueH });
  if (d.hospital > 0) rows.push({ kind: 'hospital', label: 'Sector Hospital (25% of wages)', tenths: d.hospital });
  if (d.advance > 0) rows.push({ kind: 'advance', label: "Foreman's advance (next wage)", tenths: d.advance });
  if (d.slate > 0) rows.push({ kind: 'slate', label: "Brannoch's slate (next wage)", tenths: d.slate });
  return rows;
}

/** Income and spending since `sinceH`, from the ledger: { income, spending, net, byReason: { reason: tenths } }. */
export function ledgerSummary(state, sinceH = -Infinity) {
  let income = 0;
  let spending = 0;
  const byReason = {};
  for (const line of state.ledger) {
    if (line.t < sinceH) continue;
    if (line.delta > 0) income += line.delta;
    else spending -= line.delta;
    byReason[line.reason] = (byReason[line.reason] ?? 0) + line.delta;
  }
  return { income, spending, net: income - spending, byReason };
}
