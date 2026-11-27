// Owner: P3 — stub from skeleton. World events rolled at 00:00 (§8.4); rolls are P3's.
import { EVENTS } from '../data/events.js';

export const defaults = {};

/** Base world mods with nothing active. */
export function baseMods() {
  return { aq: {}, price: {}, allotment: null, queueMul: 1, coughMul: 1, rentDelta: 0, works: 'open' };
}

/** Roll the day's events (at most EVENTS.maxActive active). Returns SimEvent[]. */
export function rollDaily(state) {
  return [];
}

/** Recompute world.mods from state.world.active (and keep the standing rent delta). */
export function activeMods(state) {
  const mods = baseMods();
  mods.rentDelta = state.world.mods?.rentDelta ?? 0;
  for (const active of state.world.active) {
    const def = EVENTS[active.id];
    if (!def?.mods) continue;
    for (const [placeId, d] of Object.entries(def.mods.aq ?? {})) mods.aq[placeId] = (mods.aq[placeId] ?? 0) + d;
    for (const [tag, m] of Object.entries(def.mods.price ?? {})) mods.price[tag] = (mods.price[tag] ?? 1) * m;
    if (def.mods.allotment != null) mods.allotment = def.mods.allotment;
    if (def.mods.queueMul) mods.queueMul *= def.mods.queueMul;
    if (def.mods.coughMul) mods.coughMul *= def.mods.coughMul;
    if (def.mods.works) mods.works = def.mods.works;
  }
  return mods;
}
