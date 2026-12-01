// Owner: P2. Garments and how others read you (§5.6).
// presentable = 0.6 × clean + 0.4 × wear, ×0.7 off-norm (anything but a suit in Kessendine), −10 masked in
// Kessendine, −10 with Skin Rash, capped at 15 when torn (wear 0).
//
// The Kessendine laundry drop keeps tickets in state.inventory.laundry: [{ uid, garment, droppedH, readyH,
// paidTenths, told }]. The garment itself leaves state.garments while it is away (so nothing soils, sells, steals
// or impounds it) and comes back, clean and pressed, when the ticket is collected.
import { CLOTHING, JOBS as J, TIME } from '../config.js';
import { GARMENTS } from '../data/items.js';
import { PLACES } from '../data/places.js';
import { clamp } from '../core/math.js';
import { clock } from '../core/format.js';
import { isOpen, localHour, localTime, localWeekday } from './clock.js';

export const defaults = { inventory: { laundry: [] } };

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
  const told = state.inventory.laundry?.length ? stepLaundry(state) : [];
  const g = state.garments.find((x) => x.where === 'worn');
  if (!g) return told;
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
  return told;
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

/** A garment's name mid-sentence: "work greys", but "Kessendine collar suit" keeps its capital. */
export function garmentNoun(id) {
  const name = GARMENTS[id]?.name ?? 'garment';
  return /^(Kessendine|Ostrevane)\b/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

/** Is the garment's name a plural ("work greys")? For "them"/"it" and "come"/"comes" in sentences. */
export function garmentPlural(id) {
  return GARMENTS[id]?.plural === true;
}

/** Display name for a garment instance: "Work greys (clean 55, wear 60)". */
export function garmentLabel(state, g) {
  const def = GARMENTS[g.id];
  const wet = g.wetUntilH > state.t ? ', wet' : '';
  const torn = g.wear <= 0 ? ', torn' : '';
  return `${def?.name ?? g.id} (clean ${Math.round(g.clean)}, wear ${Math.round(g.wear)}${wet}${torn})`;
}

// --- The laundry drop ----------------------------------------------------------------------------
const LAUNDRY = CLOTHING.laundry;

/** The laundry tickets (an old save without the list gets an empty one). */
export function laundryTickets(state) {
  if (!Array.isArray(state.inventory.laundry)) state.inventory.laundry = [];
  return state.inventory.laundry;
}

/** Hand a spare garment in: it leaves the pockets and becomes a ticket. Returns the ticket, or null. */
export function dropAtLaundry(state, uid, paidTenths = 0) {
  const i = state.garments.findIndex((g) => g.uid === uid);
  if (i < 0 || state.garments[i].where === 'worn') return null;
  const [g] = state.garments.splice(i, 1);
  const ticket = { uid: g.uid, garment: { ...g, where: 'laundry' }, droppedH: state.t, readyH: state.t + LAUNDRY.readyHours, paidTenths, told: false };
  laundryTickets(state).push(ticket);
  return ticket;
}

/** Collect a ready ticket: the garment back in the pockets, clean, dry and pressed. Returns it, or null. */
export function collectFromLaundry(state, uid) {
  const list = laundryTickets(state);
  const i = list.findIndex((tk) => tk.uid === uid);
  if (i < 0 || state.t < list[i].readyH) return null;
  const [ticket] = list.splice(i, 1);
  const g = { ...ticket.garment, where: 'carried', wetUntilH: 0 };
  g.clean = Math.max(g.clean, LAUNDRY.clean);
  if (g.wear > 0 && g.wear < LAUNDRY.pressCap) g.wear = Math.min(LAUNDRY.pressCap, g.wear + LAUNDRY.pressWear);
  // Its uid was kept free while it was away (inventory.addGarment checks the tickets); make sure anyway.
  if (state.garments.some((x) => x.uid === g.uid)) {
    state.inventory.nextUid ??= state.garments.length + 1;
    do g.uid = `g${state.inventory.nextUid++}`; while (state.garments.some((x) => x.uid === g.uid));
  }
  state.garments.push(g);
  return g;
}

// When a ticket can be collected: the wash is done at readyH, but the counter (its hotspot's hours, Kessendine
// time) has to be open too. Everything the player is told about a ticket (the drop-off line, the rows, the pockets
// panel, the thought) goes through these, so they never disagree.
const COUNTER = (() => {
  const place = PLACES.kessendine;
  const spot = place?.hotspots.find((h) => h.id === 'laundryDrop');
  return { spec: spot ? { hours: spot.hours, days: spot.days } : null, schedule: place?.lightSchedule ?? 'kessendine', zone: 'Kessendine' };
})();

/** Is the laundry counter open at time t? */
export function laundryOpen(t) {
  return isOpen(COUNTER.spec, t, COUNTER.schedule);
}

/** The first time at or after `fromH` the counter is open (absolute hours). */
export function laundryCollectFrom(fromH) {
  const hours = COUNTER.spec?.hours;
  if (!hours || laundryOpen(fromH)) return fromH;
  let at = fromH + ((hours[0] - localHour(fromH, COUNTER.schedule) + 24) % 24);
  for (let k = 0; k < 7 && !laundryOpen(at); k++) at += 24; // a closed weekday, if the counter ever gets one
  return at;
}

/** When a ticket can next be collected, from now: its readyH, or the counter's next opening after that. */
export function ticketCollectAt(state, ticket) {
  return laundryCollectFrom(Math.max(state.t, ticket.readyH));
}

/** Can this ticket be collected right now (done, and the counter open)? */
export function ticketCollectable(state, ticket) {
  return state.t >= ticket.readyH && laundryOpen(state.t);
}

/** "13:30, Kessendine time", "06:00 tomorrow, Kessendine time" or "06:00 Triday, …": when a garment done at
 * `readyH` can be collected, said from `now` (the counter's own clock and days). */
export function laundryReadyText(readyH, now = readyH) {
  const at = laundryCollectFrom(Math.max(readyH, now));
  const days = Math.floor(localTime(at, COUNTER.schedule) / 24) - Math.floor(localTime(now, COUNTER.schedule) / 24);
  const day = days <= 0 ? '' : days === 1 ? ' tomorrow' : ` ${TIME.weekdays[localWeekday(at, COUNTER.schedule)]}`;
  return `${clock(localHour(at, COUNTER.schedule))}${day}, ${COUNTER.zone} time`;
}

/** A thought, once, when a ticket can first be collected (done, and the counter open). Returns events. */
function stepLaundry(state) {
  const events = [];
  for (const ticket of laundryTickets(state)) {
    if (ticket.told || !ticketCollectable(state, ticket)) continue;
    ticket.told = true;
    const noun = garmentNoun(ticket.garment?.id);
    const text = `The Kessendine laundry will have your ${noun} pressed and waiting by now, and the counter is open.`;
    state.log.push({ t: state.t, text, kind: 'thought' });
    events.push({ type: 'log', text, kind: 'thought' });
  }
  return events;
}
