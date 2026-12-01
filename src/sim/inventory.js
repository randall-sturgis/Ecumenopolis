// Owner: P2. Carried items, garments, the shelf, flask and mask.
//
// Carried items live in state.inventory.items ({ itemId: qty }). Perishable food also keeps a FIFO list of
// purchase times in state.inventory.bought ({ itemId: [t, …] }, oldest first) so pocket food spoils like
// shelf food does; remove() always takes the oldest. The shelf (cell only, 6 slots) is state.shelf, a list of
// { itemId, boughtAt }. Garments are instances in state.garments: { uid, id, clean, wear, wetUntilH, where }.
import { NEEDS } from '../config.js';
import { ITEMS, GARMENTS } from '../data/items.js';

export const defaults = { inventory: { bought: {} } };

const perishable = (itemId) => {
  const keeps = ITEMS[itemId]?.keepsDays;
  return keeps != null && keeps > 0;
};

// --- Carried items ------------------------------------------------------------------------------
export function count(state, itemId) {
  return state.inventory.items[itemId] ?? 0;
}

export function add(state, itemId, qty = 1, boughtAt = state.t) {
  if (!(qty > 0)) return false;
  state.inventory.items[itemId] = count(state, itemId) + qty;
  if (perishable(itemId)) {
    const list = (state.inventory.bought ??= {})[itemId] ?? [];
    for (let i = 0; i < qty; i++) list.push(boughtAt);
    list.sort((a, b) => a - b);
    state.inventory.bought[itemId] = list;
  }
  return true;
}

export function remove(state, itemId, qty = 1) {
  if (count(state, itemId) < qty) return false;
  const left = count(state, itemId) - qty;
  if (left > 0) state.inventory.items[itemId] = left;
  else delete state.inventory.items[itemId];
  const list = state.inventory.bought?.[itemId];
  if (list) {
    list.splice(0, qty);
    if (!list.length || left <= 0) delete state.inventory.bought[itemId];
  }
  return true;
}

/** When the oldest carried unit of an item was bought (null for non-perishables or none carried). */
export function oldestBoughtAt(state, itemId) {
  if (!count(state, itemId)) return null;
  return state.inventory.bought?.[itemId]?.[0] ?? null;
}

/** Has the oldest carried unit of an item passed its keepsDays? */
export function carriedSpoiled(state, itemId) {
  const at = oldestBoughtAt(state, itemId);
  return at != null && isSpoiled(state, { itemId, boughtAt: at });
}

/** Carried items as rows: [{ itemId, qty, name, spoiled }]. */
export function carried(state) {
  return Object.entries(state.inventory.items)
    .filter(([, qty]) => qty > 0)
    .map(([itemId, qty]) => ({ itemId, qty, name: ITEMS[itemId]?.name ?? itemId, spoiled: carriedSpoiled(state, itemId) }));
}

/**
 * Take one food (or drink) item to consume: from the pockets by item id, or from the shelf by index or item id.
 * source = 'pockets' | 'shelf'. Returns { itemId, boughtAt, spoiled } or null.
 */
export function takeFood(state, source, indexOrItemId) {
  if (source === 'shelf') {
    const entry = take(state, indexOrItemId);
    return entry ? { ...entry, spoiled: isSpoiled(state, entry) } : null;
  }
  const itemId = indexOrItemId;
  if (!count(state, itemId)) return null;
  const boughtAt = oldestBoughtAt(state, itemId);
  const spoiled = carriedSpoiled(state, itemId);
  remove(state, itemId, 1);
  return { itemId, boughtAt, spoiled };
}

// --- Purchases ----------------------------------------------------------------------------------

/** Can this item be bought right now (tools you already own say no)? true or a reason. */
export function canAcquire(state, itemId) {
  const inv = state.inventory;
  if (itemId === 'maskFrame' && inv.mask.owned) return 'You already have a mask.';
  if (itemId === 'flask2' && state.water.flaskCap >= NEEDS.water.flaskBigCap) return 'Your flask already holds 2 L.';
  if (itemId === 'blackoutShade' && inv.shade) return 'Your shade is already up.';
  if (itemId === 'blackoutShade' && !state.housing.home) return 'You have no cell to hang it in.';
  return true;
}

/**
 * Put a bought item where it belongs: tools install themselves (mask frame, big flask, shade), soap and
 * mending kits become uses, garments become instances in the pockets, everything else goes in the pockets.
 * Returns a short text of what happened.
 */
export function acquire(state, itemId, qty = 1) {
  const inv = state.inventory;
  const def = ITEMS[itemId];
  if (GARMENTS[itemId]) {
    for (let i = 0; i < qty; i++) addGarment(state, itemId, { where: 'carried' });
    return `${GARMENTS[itemId].name}, folded into your bag.`;
  }
  switch (itemId) {
    case 'maskFrame':
      inv.mask.owned = true;
      return 'The mask frame fits. It wants a cartridge.';
    case 'flask2': {
      const had = state.water.flaskLitres;
      state.water.flaskCap = def.flaskCap ?? NEEDS.water.flaskBigCap;
      state.water.flaskLitres = had;
      return 'Two litres of carrying. You pour the old flask into the new.';
    }
    case 'blackoutShade':
      inv.shade = true;
      return 'The shade goes up over the panel grille. Daytime sleep, at last.';
    case 'soap':
      inv.soapUses += (def.uses ?? 4) * qty;
      return `${inv.soapUses} trough washes' worth of soap.`;
    case 'mendKit':
      inv.mendUses += (def.uses ?? 5) * qty;
      return `${inv.mendUses} mends left in the kit.`;
    default:
      add(state, itemId, qty);
      return null;
  }
}

// --- Garments -----------------------------------------------------------------------------------
export function addGarment(state, id, { clean, wear, where = 'carried' } = {}) {
  const def = GARMENTS[id];
  state.inventory.nextUid ??= state.garments.length + 1;
  let uid = `g${state.inventory.nextUid++}`;
  const taken = (u) => state.garments.some((g) => g.uid === u) || (state.inventory.laundry ?? []).some((tk) => tk.uid === u);
  while (taken(uid)) uid = `g${state.inventory.nextUid++}`;
  const garment = { uid, id, clean: clean ?? def?.clean ?? 100, wear: wear ?? def?.wear ?? 100, wetUntilH: 0, where };
  state.garments.push(garment);
  return garment;
}

/** The worn garment, or null. */
export function worn(state) {
  return state.garments.find((g) => g.where === 'worn') ?? null;
}

export function garment(state, uid) {
  return state.garments.find((g) => g.uid === uid) ?? null;
}

/** Is the garment still wet from the trough? */
export function isWet(state, g) {
  return Boolean(g && g.wetUntilH > state.t);
}

/** Garments you can reach from here: worn and carried always; the shelf's when you stand in your home cell. */
export function reachableGarments(state, placeId = state.location.placeId) {
  const atHome = placeId === state.housing.home && ['housed', 'arrears', 'notice'].includes(state.housing.status);
  return state.garments.filter((g) => g.where === 'worn' || g.where === 'carried' || (atHome && g.where === 'shelf'));
}

/** Put on garment `uid`; the previous one goes to the pockets. Returns false if it cannot be worn. */
export function wear(state, uid, previousTo = 'carried') {
  const next = garment(state, uid);
  if (!next || next.where === 'hold' || isWet(state, next)) return false;
  const current = worn(state);
  if (current && current !== next) current.where = previousTo;
  next.where = 'worn';
  return true;
}

/** Remove a garment instance entirely (sold, lost). */
export function dropGarment(state, uid) {
  const i = state.garments.findIndex((g) => g.uid === uid);
  if (i < 0) return null;
  return state.garments.splice(i, 1)[0];
}

// --- The shelf ----------------------------------------------------------------------------------
export function shelfFree(state) {
  return Math.max(0, NEEDS.food.shelfSlots - state.shelf.length);
}

export function store(state, itemId, boughtAt = state.t) {
  if (state.shelf.length >= NEEDS.food.shelfSlots) return false;
  state.shelf.push({ itemId, boughtAt });
  return true;
}

/** Move one carried item onto the shelf (keeping its purchase time). Returns false if it does not fit. */
export function storeFromPockets(state, itemId) {
  if (!count(state, itemId) || shelfFree(state) <= 0) return false;
  const boughtAt = oldestBoughtAt(state, itemId) ?? state.t;
  remove(state, itemId, 1);
  return store(state, itemId, boughtAt);
}

/** Move a shelf entry into the pockets (keeping its purchase time). Returns false if there is none. */
export function takeToPockets(state, indexOrItemId) {
  const entry = take(state, indexOrItemId);
  if (!entry) return false;
  add(state, entry.itemId, 1, entry.boughtAt);
  return true;
}

/** Take the shelf entry at `index` (or the first of `itemId`). Returns the entry or null. */
export function take(state, indexOrItemId) {
  const index = typeof indexOrItemId === 'number' ? indexOrItemId : state.shelf.findIndex((e) => e.itemId === indexOrItemId);
  if (index < 0 || index >= state.shelf.length) return null;
  return state.shelf.splice(index, 1)[0];
}

/** Has this shelf entry (or { itemId, boughtAt }) passed its keepsDays? */
export function isSpoiled(state, entry) {
  const keeps = ITEMS[entry.itemId]?.keepsDays;
  return keeps != null && keeps > 0 && state.t - entry.boughtAt > keeps * 24;
}

/** Hours until an entry spoils (negative once spoiled; Infinity if it keeps). */
export function hoursToSpoil(state, entry) {
  const keeps = ITEMS[entry.itemId]?.keepsDays;
  if (keeps == null || keeps <= 0) return Infinity;
  return entry.boughtAt + keeps * 24 - state.t;
}

/** Shelf rows for the pockets panel: [{ index, itemId, name, boughtAt, spoiled, hoursLeft }]. */
export function shelfRows(state) {
  return state.shelf.map((e, index) => ({
    index,
    itemId: e.itemId,
    name: ITEMS[e.itemId]?.name ?? e.itemId,
    boughtAt: e.boughtAt,
    spoiled: isSpoiled(state, e),
    hoursLeft: hoursToSpoil(state, e),
  }));
}

/** Throw out spoiled food from the shelf and pockets. Returns how many were binned. */
export function discardSpoiled(state) {
  const before = state.shelf.length;
  state.shelf = state.shelf.filter((e) => !isSpoiled(state, e));
  let binned = before - state.shelf.length;
  for (const itemId of Object.keys(state.inventory.items)) {
    while (carriedSpoiled(state, itemId)) {
      remove(state, itemId, 1);
      binned++;
    }
  }
  return binned;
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

/** Fit a carried cartridge: +16 mask hours (a part-used one is swapped out and binned). Returns false if none. */
export function fitCartridge(state) {
  const m = state.inventory.mask;
  if (!m.owned || !remove(state, 'cartridge', 1)) return false;
  m.cartridgeHours = ITEMS.cartridge.maskHours ?? NEEDS.air.cartridgeHours;
  return true;
}

/** Burn cartridge hours while masked. Returns events. */
export function stepMask(state, hours) {
  const m = state.inventory.mask;
  if (!maskActive(state)) return [];
  const before = m.cartridgeHours;
  m.cartridgeHours = Math.max(0, m.cartridgeHours - hours);
  if (m.cartridgeHours === 0) {
    const text = 'The mask cartridge is spent. You are breathing the corridor again.';
    state.log.push({ t: state.t, text, kind: 'warn' });
    return [{ type: 'log', text, kind: 'warn' }];
  }
  if (before > 1 && m.cartridgeHours <= 1) {
    const text = 'The cartridge has an hour left in it. The air through it tastes of tin.';
    state.log.push({ t: state.t, text, kind: 'thought' });
    return [{ type: 'log', text, kind: 'thought' }];
  }
  return [];
}
