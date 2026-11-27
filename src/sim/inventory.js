// Owner: P2 — stub from skeleton (working basics). Carried items, garments, the shelf, flask and mask.
import { NEEDS } from '../config.js';
import { ITEMS, GARMENTS } from '../data/items.js';

export const defaults = {};

// --- Carried items ------------------------------------------------------------------------------
export function count(state, itemId) {
  return state.inventory.items[itemId] ?? 0;
}

export function add(state, itemId, qty = 1) {
  state.inventory.items[itemId] = count(state, itemId) + qty;
  return true;
}

export function remove(state, itemId, qty = 1) {
  if (count(state, itemId) < qty) return false;
  const left = count(state, itemId) - qty;
  if (left > 0) state.inventory.items[itemId] = left;
  else delete state.inventory.items[itemId];
  return true;
}

// --- Garments -----------------------------------------------------------------------------------
export function addGarment(state, id, { clean, wear, where = 'carried' } = {}) {
  const def = GARMENTS[id];
  const uid = `g${state.inventory.nextUid++}`;
  const garment = { uid, id, clean: clean ?? def?.clean ?? 100, wear: wear ?? def?.wear ?? 100, wetUntilH: 0, where };
  state.garments.push(garment);
  return garment;
}

/** The worn garment, or null. */
export function worn(state) {
  return state.garments.find((g) => g.where === 'worn') ?? null;
}

/** Put on garment `uid`; the previous one goes to the pockets. Returns false if it cannot be worn. */
export function wear(state, uid) {
  const next = state.garments.find((g) => g.uid === uid);
  if (!next || next.where === 'hold' || next.wetUntilH > state.t) return false;
  const current = worn(state);
  if (current && current !== next) current.where = 'carried';
  next.where = 'worn';
  return true;
}

// --- The shelf ----------------------------------------------------------------------------------
export function store(state, itemId, boughtAt = state.t) {
  if (state.shelf.length >= NEEDS.food.shelfSlots) return false;
  state.shelf.push({ itemId, boughtAt });
  return true;
}

/** Take the shelf entry at `index` (or the first of `itemId`). Returns the entry or null. */
export function take(state, indexOrItemId) {
  const index = typeof indexOrItemId === 'number' ? indexOrItemId : state.shelf.findIndex((e) => e.itemId === indexOrItemId);
  if (index < 0 || index >= state.shelf.length) return null;
  return state.shelf.splice(index, 1)[0];
}

/** Has this shelf entry passed its keepsDays? */
export function isSpoiled(state, entry) {
  const keeps = ITEMS[entry.itemId]?.keepsDays;
  return keeps != null && keeps > 0 && state.t - entry.boughtAt > keeps * 24;
}

// --- Flask and mask -----------------------------------------------------------------------------
/** Pour litres into the flask; returns how much fitted. */
export function flaskAdd(state, litres) {
  const room = Math.max(0, state.water.flaskCap - state.water.flaskLitres);
  const added = Math.min(room, litres);
  state.water.flaskLitres += added;
  return added;
}

/** Drink up to `litres` from the flask; returns how much was drunk. */
export function flaskDrink(state, litres) {
  const drunk = Math.min(state.water.flaskLitres, litres);
  state.water.flaskLitres -= drunk;
  return drunk;
}

/** Is the mask doing anything (owned, on, cartridge hours left)? */
export function maskActive(state) {
  const m = state.inventory.mask;
  return Boolean(m.owned && m.on && m.cartridgeHours > 0);
}

export function maskHours(state) {
  return state.inventory.mask.cartridgeHours;
}

/** Burn cartridge hours while masked. Returns events. */
export function stepMask(state, hours) {
  const m = state.inventory.mask;
  if (!maskActive(state)) return [];
  m.cartridgeHours = Math.max(0, m.cartridgeHours - hours);
  if (m.cartridgeHours === 0) return [{ type: 'log', text: 'The mask cartridge is spent. You are breathing the corridor again.', kind: 'warn' }];
  return [];
}
