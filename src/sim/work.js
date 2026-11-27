// Owner: P2 — stub from skeleton. Jobs, shifts, performance, standing and registration (§5.7).
import { JOBS as J, NEEDS } from '../config.js';
import { JOBS } from '../data/jobs.js';
import { clamp } from '../core/math.js';

export const defaults = {};

export function getJob(id) {
  return JOBS[id] ?? null;
}

/** The current job's shift on game day `day`: { startH, endH } in absolute hours, or null. */
export function scheduleFor(state, day) {
  const job = getJob(state.job.id);
  if (!job) return null;
  const weekday = (((day - 1) % 6) + 6) % 6;
  if (!job.shift.days.includes(weekday)) return null;
  const base = (day - 1) * 24;
  return { startH: base + job.shift.start, endH: base + job.shift.end };
}

/** Performance 0.3..1: −0.15 for each of water/food/sleep < 30, air < 40, health < 30, active illness. */
export function performance(state) {
  const n = state.needs;
  let p = 1;
  if (n.water < NEEDS.water.headacheBelow) p -= J.performance.penalty;
  if (n.food < NEEDS.food.perfBelow) p -= J.performance.penalty;
  if (n.sleep < NEEDS.sleep.slowBelow) p -= J.performance.penalty;
  if (n.air < NEEDS.air.coughBelow) p -= J.performance.penalty;
  if (n.health < NEEDS.health.slowBelow) p -= J.performance.penalty;
  if (state.body.conditions.some((c) => !c.treated)) p -= J.performance.penalty;
  return clamp(p, J.performance.min, 1);
}

export function standing(state) {
  return state.job.standing;
}

export function registration(state) {
  return state.job.registration;
}

/** Clock in for the current job. Returns a Result. P2 sets state.job.shift and a 'shift' busy. */
export function clockIn(state) {
  return { ok: false, text: 'Not yet built.', minutes: 0, events: [] };
}

/** Lateness, absence, card times and end-of-shift pay. Returns events. */
export function stepWork(state, hours) {
  return [];
}
