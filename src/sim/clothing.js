// Owner: P2. Garments and how others read you (§5.6).
// presentable = 0.6 × clean + 0.4 × wear, ×0.7 off-norm (anything but a suit in Kessendine), −10 masked in
// Kessendine, −10 with Skin Rash, capped at 15 when torn (wear 0).
import { CLOTHING, JOBS as J } from '../config.js';
import { GARMENTS } from '../data/items.js';
import { PLACES } from '../data/places.js';
import { clamp } from '../core/math.js';

export const defaults = {};

export const NORMS = ['ostrevane', 'kessendine', 'work'];

/** Which dress norm applies: a norm id, a place id, or (default) the current place. */
export function normFor(state, normOrPlaceId) {
  if (NORMS.includes(normOrPlaceId)) return normOrPlaceId === 'work' ? 'ostrevane' : normOrPlaceId;
  const place = PLACES[normOrPlaceId ?? state.location.placeId];
  return place?.dressNorm ?? 'ostrevane';
}

/** Does a garment norm suit a place norm? Ostrevane and work suit everywhere but Kessendine; a suit suits all. */
export function suits(garmentNorm, placeNorm) {
  if (garmentNorm === 'kessendine') return true;
  return placeNorm !== 'kessendine';
}

/** A garment instance's own score, before place and body: 0.6 × clean + 0.4 × wear. */
export function garmentScore(g) {
  if (!g) return 0;
  return CLOTHING.cleanWeight * g.clean + CLOTHING.wearWeight * g.wear;
}

/** How a given garment instance would read under a norm (no mask or rash), 0..100. */
export function garmentPresentable(g, norm = 'ostrevane') {
  if (!g) return 0;
  const def = GARMENTS[g.id];
  let p = garmentScore(g);
  if (def && !suits(def.norm, norm)) p *= CLOTHING.normMismatchMul;
  if (g.wear <= 0) p = Math.min(p, CLOTHING.tornCap);
  return clamp(p, 0, 100);
}

/** How others read you here, 0..100 (§5.6). normOrPlaceId: a norm id or place id; default the current place. */
export function presentable(state, normOrPlaceId) {
  const g = state.garments.find((x) => x.where === 'worn');
  if (!g) return 0;
  const def = GARMENTS[g.id];
  const norm = normFor(state, normOrPlaceId);
  let p = garmentScore(g);
  if (def && !suits(def.norm, norm)) p *= CLOTHING.normMismatchMul;
  if (norm === 'kessendine' && state.inventory.mask.owned && state.inventory.mask.on) p += CLOTHING.maskedInKessendine;
  if (state.body.conditions.some((c) => c.id === 'skinRash')) p += CLOTHING.rash;
  if (g.wear <= 0) p = Math.min(p, CLOTHING.tornCap);
  return clamp(p, 0, 100);
}

/** A one-line reading for the mirror and the gate: "Presentable 62 · Kessendine wants 55". */
export function presentableLine(state, normOrPlaceId) {
  const norm = normFor(state, normOrPlaceId);
  const value = Math.round(presentable(state, norm));
  const g = state.garments.find((x) => x.where === 'worn');
  const def = GARMENTS[g?.id];
  const bits = [`Presentable ${value}`];
  if (def && !suits(def.norm, norm)) bits.push(`${def.name} reads as Ostrevane here`);
  if (norm === 'kessendine') bits.push(`the gate wants ${CLOTHING.thresholds.gate}, the Annex ${CLOTHING.thresholds.clerk}`);
  if (g && g.wear <= 0) bits.push('torn');
  return bits.join(' · ');
}

/** Apply one whole shift's soiling to the worn garment: kind is 'vat' | 'duct' | 'clerk' | 'dayLabour'. */
export function soil(state, kind, fraction = 1) {
  const g = state.garments.find((x) => x.where === 'worn');
  const s = J.soil[kind];
  if (!g || !s) return;
  g.clean = clamp(g.clean + s.clean * fraction, 0, 100);
  g.wear = clamp(g.wear + s.wear * fraction, 0, 100);
}

/**
 * Decay of the worn garment. Off shift: −0.5 clean and −0.1 wear per hour. On a shift (state.job.shift), the
 * shift's soiling is spread evenly across its scheduled hours (from the bell, not an early clock-in), so a full
 * shift costs exactly the §5.6 table. Returns events.
 */
export function stepClothing(state, hours) {
  const g = state.garments.find((x) => x.where === 'worn');
  if (!g) return [];
  const shift = state.job.shift;
  let offHours = hours;
  if (shift && shift.soilKind) {
    // Only the hours after the shift starts soil at the shift's rate: waiting at the clock before the bell
    // (clocked in early) is ordinary wear.
    const from = Math.max(shift.startH, shift.clockedInH);
    const onHours = clamp(state.t - from, 0, hours);
    if (onHours > 0) soil(state, shift.soilKind, onHours / Math.max(0.5, shift.lengthH ?? shift.endH - shift.startH));
    offHours = hours - onHours;
  }
  if (offHours > 0) {
    g.clean = clamp(g.clean + J.soil.offShift.clean * offHours, 0, 100);
    g.wear = clamp(g.wear + J.soil.offShift.wear * offHours, 0, 100);
  }
  return [];
}

/** Wash a garment instance to `cleanTo`; wet for `wetHours` (0: dry at once). */
export function washGarment(state, uid, cleanTo, wetHours = 0) {
  const g = state.garments.find((x) => x.uid === uid);
  if (!g) return false;
  g.clean = Math.max(g.clean, cleanTo);
  g.wetUntilH = wetHours > 0 ? state.t + wetHours : 0;
  return true;
}

/** Mend a garment: wear + amount, up to cap (never lowers it). Returns the new wear or null. */
export function mendGarment(state, uid, amount, cap) {
  const g = uid ? state.garments.find((x) => x.uid === uid) : state.garments.find((x) => x.where === 'worn');
  if (!g) return null;
  if (g.wear < cap) g.wear = Math.min(cap, g.wear + amount);
  return g.wear;
}

/** Display name for a garment instance: "Work greys (clean 55, wear 60)". */
export function garmentLabel(state, g) {
  const def = GARMENTS[g.id];
  const wet = g.wetUntilH > state.t ? ', wet' : '';
  const torn = g.wear <= 0 ? ', torn' : '';
  return `${def?.name ?? g.id} (clean ${Math.round(g.clean)}, wear ${Math.round(g.wear)}${wet}${torn})`;
}
