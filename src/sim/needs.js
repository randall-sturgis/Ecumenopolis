// Owner: P1 — stub from skeleton (basic drains per §5; conditions, faints and collapse are P1's).
// Stored needs (air, water, food, sleep, health) change here; derived ones (shelter, clothing,
// employment) are recomputed from housing, clothing and job state by recomputeDerived().
import { NEEDS, CROWD, HOUSING } from '../config.js';
import { clamp } from '../core/math.js';
import { PLACES } from '../data/places.js';
import { crowdDensity, localHour } from './clock.js';
import { maskActive, stepMask } from './inventory.js';
import { shelterValue } from './housing.js';
import { presentable } from './clothing.js';

export const defaults = {};

/** 'ok' | 'warn' | 'critical' for a need value. */
export function needLevel(value) {
  if (value < NEEDS.critical) return 'critical';
  if (value < NEEDS.warn) return 'warn';
  return 'ok';
}

/** Distinct food tags among the last meals (state.meals). */
export function variety(state) {
  return new Set(state.meals.slice(-NEEDS.food.mealsKept)).size;
}

/** A place's air quality right now: base AQ, levy, vent fix, world mods and rush. */
export function placeAq(state, placeId = state.location.placeId) {
  const place = PLACES[placeId];
  if (!place) return NEEDS.air.neutralAq;
  let aq = place.aq;
  if (placeId === 'cell') {
    if (state.housing.status !== 'housed') aq = HOUSING.unpaidLevyAq;
    if (state.flags.ventFixed) aq += HOUSING.ventFixAq;
  }
  aq += state.world.mods.aq?.[placeId] ?? 0;
  if (place.rushAq && crowdDensity(localHour(state.t, place.lightSchedule)) >= CROWD.rushDensity) aq += place.rushAq;
  return clamp(aq, 0, 100);
}

/** AQ as a letter grade: A ≥ 80, B ≥ 65, C ≥ 45, D ≥ 30, E below. */
export function airGrade(aq) {
  for (const [min, grade] of NEEDS.air.grades) if (aq >= min) return grade;
  return 'E';
}

/**
 * Step the stored needs by `hours`. env = { activity, asleep, aq, heat, quality, onShift, hurry }.
 * Returns SimEvent[] (level-change events are emitted by simulate.js).
 */
export function stepNeeds(state, hours, env) {
  const n = state.needs;
  const events = [...stepMask(state, hours)];
  const asleep = env.asleep;

  // Air: per hour, (effAQ − 55) × 0.25.
  const effAq = env.aq + (maskActive(state) ? NEEDS.air.maskAqBonus : 0);
  n.air += (effAq - NEEDS.air.neutralAq) * NEEDS.air.rate * hours;

  // Water.
  let water = asleep ? NEEDS.water.asleepPerHour : NEEDS.water.awakePerHour;
  water *= env.heat ?? 1;
  if (state.body.conditions.some((c) => c.id === 'gutFever')) water *= NEEDS.water.gutFeverMul;
  n.water += water * hours;

  // Food.
  let food = asleep ? NEEDS.food.asleepPerHour : NEEDS.food.awakePerHour;
  if (env.onShift) food *= NEEDS.food.shiftMul;
  n.food += food * hours;

  // Sleep.
  if (asleep) {
    n.sleep += NEEDS.sleep.asleepGain * (env.quality ?? 1) * hours;
  } else if (env.activity === 'sit') {
    n.sleep += NEEDS.sleep.sitPerHour * hours;
  } else {
    let sleep = NEEDS.sleep.awakePerHour;
    if (env.onShift) sleep *= NEEDS.sleep.shiftMul;
    if (env.hurry) sleep *= NEEDS.sleep.hurryMul;
    if (n.air < NEEDS.sleep.badAirBelow) sleep *= NEEDS.sleep.badAirMul;
    n.sleep += sleep * hours;
  }

  // Health: damage from neglected needs, regeneration when all is well.
  let health = 0;
  if (n.air < NEEDS.air.severeBelow) health -= NEEDS.air.severeDamagePerHour;
  else if (n.air < NEEDS.air.damageBelow) health -= NEEDS.air.damagePerHour;
  if (n.water <= 0) health -= NEEDS.water.zeroDamagePerHour;
  else if (n.water < NEEDS.water.damageBelow) health -= NEEDS.water.damagePerHour;
  if (n.food <= 0) health -= NEEDS.food.zeroDamagePerHour;
  else if (n.food < NEEDS.food.damageBelow) health -= NEEDS.food.damagePerHour;
  const min = NEEDS.health.regenNeedsMin;
  if (health === 0 && n.air >= min && n.water >= min && n.food >= min && n.sleep >= min && state.body.conditions.length === 0) {
    const v = NEEDS.food.variety[Math.min(3, Math.max(1, variety(state)))];
    health += (asleep ? NEEDS.health.regenAsleep : NEEDS.health.regenAwake) * v.regen;
  }
  n.health += health * hours;

  for (const key of NEEDS.stored) n[key] = clamp(n[key], 0, 100);
  return events;
}

/** Recompute shelter, clothing and employment from housing, garments and job. */
export function recomputeDerived(state) {
  const n = state.needs;
  n.shelter = shelterValue(state);
  n.clothing = presentable(state);
  n.employment = state.job.id ? state.job.standing : state.job.registration;
  for (const key of NEEDS.derived) n[key] = clamp(n[key], 0, 100);
}
