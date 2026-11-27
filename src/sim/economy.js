// Owner: P2 — stub from skeleton (money and the ledger work; debts are placeholders).
// Money is an integer count of tenths of a credit (state.credits). Prices in config/data are in cr.
import { ECON, CLOTHING } from '../config.js';
import { ITEMS, GARMENTS, VENDORS } from '../data/items.js';
import { presentable } from './clothing.js';

export const defaults = {};

/** cr → tenths, e.g. 1.5 → 15. */
export function toTenths(crAmount) {
  return Math.round(crAmount * 10);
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
  const tenths = toTenths(crAmount);
  if (tenths <= 0) return true;
  if (state.credits < tenths) return false;
  state.credits -= tenths;
  state.stats.spent += tenths;
  addLedger(state, -tenths, reason);
  return true;
}

/** Receive `crAmount`. Returns the tenths actually received. */
export function earn(state, crAmount, reason = 'earned') {
  const tenths = toTenths(crAmount);
  if (tenths <= 0) return 0;
  state.credits += tenths;
  state.stats.earned += tenths;
  addLedger(state, tenths, reason);
  return tenths;
}

/** The only way to read a price, in cr: vendor list price × world price mods × the stall markup. */
export function price(state, itemId, vendorId) {
  const def = ITEMS[itemId] ?? GARMENTS[itemId];
  if (!def) return 0;
  let p = VENDORS[vendorId]?.[itemId] ?? def.price ?? 0;
  for (const tag of def.tags ?? []) p *= state.world.mods.price?.[tag] ?? 1;
  if (vendorId && presentable(state) < CLOTHING.thresholds.stall) p *= ECON.stallMarkup;
  return Math.round(p * 10) / 10;
}

/** Total debt in tenths (lender + hospital + advance + slate). */
export function totalDebt(state) {
  const d = state.debts;
  return (d.lender?.amount ?? 0) + (d.hospital ?? 0) + (d.advance ?? 0) + (d.slate ?? 0);
}

/** Lender loan. Returns events. P2 implements limits, due dates and rollover. */
export function borrow(state) {
  return [];
}

/** Repay the lender as far as credits allow. Returns events. */
export function repay(state) {
  return [];
}

/** Take garnishment from a wage (tenths) for hospital debt, advance and slate; returns the net tenths. */
export function garnish(state, wageTenths) {
  return wageTenths;
}
