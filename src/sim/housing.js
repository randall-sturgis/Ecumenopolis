// Owner: P2 — stub from skeleton (shelter value per §5.4; the state machine is P2's).
import { TIME, NEEDS } from '../config.js';
import { clamp } from '../core/math.js';
import { spend } from './economy.js';

export const defaults = {};

export function status(state) {
  return state.housing.status;
}

/** When the current rent runs out (game hours). */
export function dueAtH(state) {
  return state.housing.paidUntilH;
}

/** The derived shelter need, 0..100. */
export function shelterValue(state) {
  const h = state.housing;
  const S = NEEDS.shelter;
  switch (h.status) {
    case 'housed':
      return Math.max(S.housedFloor, clamp(((h.paidUntilH - state.t) / S.fullHours) * 100, 0, 100));
    case 'arrears': return S.arrears;
    case 'notice': return S.notice;
    default: return 0;
  }
}

/** Rent for one sixday, in cr (including the levy and any rent review). */
export function rentCr(state) {
  return state.housing.rent + (state.world.mods.rentDelta ?? 0);
}

/** Pay one sixday of rent. Returns { ok, text, events }. P2 adds arrears, fees and limits. */
export function payRent(state) {
  const amount = rentCr(state);
  if (!spend(state, amount, 'Rent')) return { ok: false, text: 'Not enough for the rent.', events: [] };
  state.housing.paidUntilH += TIME.hoursPerSixday;
  return { ok: true, text: 'Rent paid.', events: [{ type: 'money', delta: -Math.round(amount * 10), reason: 'Rent' }] };
}

/** Advance the housing state machine. Returns events. P2 implements arrears → notice → lockedOut → evicted. */
export function stepHousing(state) {
  return [];
}
