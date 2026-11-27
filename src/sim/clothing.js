// Owner: P2 — stub from skeleton (presentable is per §5.6; soiling is basic).
import { CLOTHING, JOBS as J } from '../config.js';
import { GARMENTS } from '../data/items.js';
import { PLACES } from '../data/places.js';
import { clamp } from '../core/math.js';

export const defaults = {};

const NORMS = ['ostrevane', 'kessendine', 'work'];

/** Which dress norm applies: a norm id, a place id, or (default) the current place. */
function normFor(state, normOrPlaceId) {
  if (NORMS.includes(normOrPlaceId)) return normOrPlaceId;
  const place = PLACES[normOrPlaceId ?? state.location.placeId];
  return place?.dressNorm ?? 'ostrevane';
}

/** Does a garment norm suit a place norm? Ostrevane and work suit everywhere but Kessendine; a suit suits all. */
export function suits(garmentNorm, placeNorm) {
  if (garmentNorm === 'kessendine') return true;
  return placeNorm !== 'kessendine';
}

/** How others read you here, 0..100 (§5.6). */
export function presentable(state, normOrPlaceId) {
  const g = state.garments.find((x) => x.where === 'worn');
  if (!g) return 0;
  const def = GARMENTS[g.id];
  const norm = normFor(state, normOrPlaceId);
  let p = CLOTHING.cleanWeight * g.clean + CLOTHING.wearWeight * g.wear;
  if (def && !suits(def.norm, norm)) p *= CLOTHING.normMismatchMul;
  if (norm === 'kessendine' && state.inventory.mask.on) p += CLOTHING.maskedInKessendine;
  if (state.body.conditions.some((c) => c.id === 'skinRash')) p += CLOTHING.rash;
  if (g.wear <= 0) p = Math.min(p, CLOTHING.tornCap);
  return clamp(p, 0, 100);
}

/** Apply one shift's soiling to the worn garment: kind is 'vat' | 'duct' | 'clerk' | 'dayLabour'. */
export function soil(state, kind) {
  const g = state.garments.find((x) => x.where === 'worn');
  const s = J.soil[kind];
  if (!g || !s) return;
  g.clean = clamp(g.clean + s.clean, 0, 100);
  g.wear = clamp(g.wear + s.wear, 0, 100);
}

/** Off-shift decay of the worn garment. Returns events. */
export function stepClothing(state, hours) {
  const g = state.garments.find((x) => x.where === 'worn');
  if (!g || state.job.shift) return [];
  g.clean = clamp(g.clean + J.soil.offShift.clean * hours, 0, 100);
  g.wear = clamp(g.wear + J.soil.offShift.wear * hours, 0, 100);
  return [];
}
