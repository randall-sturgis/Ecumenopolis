// Owner: P1 — complete from skeleton. Time is one float, state.t: game hours since Primday 00:00 of day 1.
// Everything else (day, weekday, sixday, light phase, shifts, opening hours) is derived here.
import { TIME, LIGHT, CROWD } from '../config.js';
import { mod } from '../core/math.js';

export const WEEKDAYS = TIME.weekdays;

/** Game day number, starting at 1. */
export function dayOf(t) {
  return Math.floor(t / 24) + 1;
}

/** Hour of the day, 0 ≤ h < 24. */
export function hourOf(t) {
  return mod(t, 24);
}

/** Weekday index, 0 (Primday) … 5 (Restday). */
export function weekdayIndex(t) {
  return mod(dayOf(t) - 1, 6);
}

/** Weekday name, e.g. 'Triday'. */
export function weekdayOf(t) {
  return WEEKDAYS[weekdayIndex(t)];
}

/** Sixday number; the game opens in Sixday 31. */
export function sixdayOf(t) {
  return TIME.sixdayOffset + Math.floor((dayOf(t) - 1) / 6) + 1;
}

/** Hours to add to Ostrevane time for a light schedule ('ostrevane' | 'kessendine' | 'sky'). */
export function scheduleOffset(schedule) {
  return TIME.scheduleOffsets[schedule] ?? 0;
}

/** Local time as a float (Ostrevane t shifted by the schedule's offset). */
export function localTime(t, schedule = 'ostrevane') {
  return t + scheduleOffset(schedule);
}

/** Local hour of day for a schedule. */
export function localHour(t, schedule = 'ostrevane') {
  return hourOf(localTime(t, schedule));
}

/** Local weekday index for a schedule (Kessendine's day turns over three hours before yours). */
export function localWeekday(t, schedule = 'ostrevane') {
  return weekdayIndex(localTime(t, schedule));
}

function inSpan(hour, from, to) {
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** Light phase for a local hour: { phase, k }, where k (0–1) is progress through that phase. */
export function lightPhase(hour) {
  const h = mod(hour, 24);
  for (const p of LIGHT.phases) {
    if (!inSpan(h, p.from, p.to)) continue;
    const length = mod(p.to - p.from, 24) || 24;
    const k = mod(h - p.from, 24) / length;
    return { phase: p.phase, k };
  }
  return { phase: 'dim', k: 0 };
}

/** Which sector-wide shift is running at an Ostrevane hour: 'dawn' | 'swing' | 'night'. */
export function shiftOf(hour) {
  const h = mod(hour, 24);
  const { dawn, swing } = TIME.shifts;
  if (inSpan(h, dawn[0], dawn[1])) return 'dawn';
  if (inSpan(h, swing[0], swing[1])) return 'swing';
  return 'night';
}

/** Crowd density 0..1 from config.CROWD.curve, linearly interpolated and wrapping at 24. */
export function crowdDensity(hour) {
  const h = mod(hour, 24);
  const curve = CROWD.curve;
  for (let i = 0; i < curve.length - 1; i++) {
    const [h0, d0] = curve[i];
    const [h1, d1] = curve[i + 1];
    if (h >= h0 && h <= h1) return h1 === h0 ? d1 : d0 + ((h - h0) / (h1 - h0)) * (d1 - d0);
  }
  return curve[0][1];
}

/**
 * Is something open at t? hoursSpec is [open, close] in local hours, or { hours, days }, or null/undefined
 * (always open). close may pass midnight (e.g. [22, 4]) or be 24. `weekday` (an index) defaults to the
 * local weekday; a `days` list limits which weekdays it opens.
 */
export function isOpen(hoursSpec, t, schedule = 'ostrevane', weekday = undefined) {
  if (!hoursSpec) return true;
  const hours = Array.isArray(hoursSpec) ? hoursSpec : hoursSpec.hours;
  const days = Array.isArray(hoursSpec) ? null : hoursSpec.days;
  const wd = weekday ?? localWeekday(t, schedule);
  if (days && !days.includes(wd)) return false;
  if (!hours) return true;
  const [open, close] = hours;
  if (close - open >= 24) return true;
  return inSpan(localHour(t, schedule), open, close);
}

/** The next time strictly after t at which the hour of day is `hour` (and the weekday, if given, matches). */
export function nextAt(t, hour, weekday = undefined) {
  const dayStart = Math.floor(t / 24) * 24;
  let candidate = dayStart + hour;
  if (candidate <= t + 1e-9) candidate += 24;
  if (weekday !== undefined && weekday !== null) {
    while (weekdayIndex(candidate) !== weekday) candidate += 24;
  }
  return candidate;
}

/** Game hours from t until the next `hour` (and weekday, if given). */
export function hoursUntil(t, hour, weekday = undefined) {
  return nextAt(t, hour, weekday) - t;
}

/** Absolute time of `hour` on game day `day` (Ostrevane). */
export function timeOn(day, hour) {
  return (day - 1) * 24 + hour;
}

/**
 * The light phase at a place's schedule at time t, honouring world events: a `powerDip` takes the
 * sector's own panels (not the sky, and not another sector's) down to `dim` for its hours.
 * Returns { phase, k, dip? }.
 */
export function lightPhaseAt(state, t = state.t, schedule = 'ostrevane') {
  const dip = schedule === 'ostrevane' && (state?.world?.active ?? []).some((e) => e.id === 'powerDip' && (e.untilH == null || e.untilH > t) && (e.fromH == null || e.fromH <= t));
  if (dip) return { phase: 'dim', k: 0, dip: true };
  return lightPhase(localHour(t, schedule));
}
