// Owner: P1. The five stored needs (§5.1–5.3, 5.5, 5.8): air, water, food, sleep and health drain and
// recover here, every substep. The three derived ones (shelter, clothing, employment) are recomputed from
// housing, clothing and job state by recomputeDerived(), which calls P2's modules.
// Also the small pure helpers every body action shares: drinking, drawing water, eating, sleep quality.
import { NEEDS, CROWD, HOUSING, HEALTH } from '../config.js';
import { clamp } from '../core/math.js';
import { chance } from '../core/rng.js';
import { PLACES } from '../data/places.js';
import { ITEMS } from '../data/items.js';
import { crowdDensity, localHour, lightPhaseAt } from './clock.js';
import { maskActive, stepMask } from './inventory.js';
import { shelterValue } from './housing.js';
import { presentable } from './clothing.js';
import { onset, has } from './health.js';

// Additive schema (§14.0): the risk of what is in the flask, per litre (grey water stays grey in a flask).
export const defaults = { water: { flaskRisk: 0 }, body: { saidLow: {} } };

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

/** The variety row of §5.3 (1, 2 or ≥ 3) as { regen, malnutritionPerDay? }. */
export function varietyFactor(state) {
  return NEEDS.food.variety[Math.min(3, Math.max(1, variety(state)))];
}

/** A place's air quality right now: base AQ, levy, vent fix, world mods and rush. */
export function placeAq(state, placeId = state.location.placeId) {
  const place = PLACES[placeId];
  if (!place) return NEEDS.air.neutralAq;
  let aq = place.aq;
  if (placeId === 'cell') {
    // DESIGN: the levy is collected with rent, so anything short of 'housed' means it is unpaid (AQ 40).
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

/** Change per game hour of the air need at a given effective AQ: (effAQ − 55) × 0.25. */
export function airRate(effAq) {
  return (effAq - NEEDS.air.neutralAq) * NEEDS.air.rate;
}

/** The AQ your lungs get: the place's, +20 while masked with cartridge hours left. */
export function effectiveAq(state, aq = placeAq(state)) {
  return aq + (maskActive(state) ? NEEDS.air.maskAqBonus : 0);
}

// --- Sleep ----------------------------------------------------------------------------------------

/**
 * Sleep quality for a bed at a place right now (§5.5): the bed's own figure times air < 40 (×0.8),
 * Grey Cough (×0.85), shelter < 30 (×0.9), a noise night (×0.8), daybright without a blackout shade
 * (×0.85) and the Overlook's calm (×1.1). Beds: 'cell', 'lanternCell', 'hall', 'bench', 'floor', 'hospital'.
 * `atT` judges the light at another time (for a sleep planned ahead); the rest is as things stand now.
 */
export function sleepQuality(state, bed, placeId = state.location.placeId, atT = state.t) {
  const S = NEEDS.sleep;
  let q = S.quality[bed] ?? S.quality.bench;
  if (bed === 'hospital') return q;
  if (state.needs.air < S.badAirBelow) q *= S.badAirQualityMul;
  if (has(state, 'greyCough')) q *= S.coughQualityMul;
  if (state.needs.shelter < S.lowShelterBelow) q *= S.lowShelterQualityMul;
  // DESIGN: §5.5 lists a "noise event" without naming one; any world mod `noise` (or flag `noisyNight`) counts.
  if (state.world.mods.noise || state.flags.noisyNight) q *= S.noiseQualityMul;
  const place = PLACES[placeId];
  const shaded = state.inventory.shade && (bed === 'cell' || bed === 'lanternCell');
  if (!shaded && lightPhaseAt(state, atT, place?.lightSchedule ?? 'ostrevane').phase === 'daybright') q *= S.daybrightQualityMul;
  if (state.body.calmNight) q *= S.calmQualityMul;
  return q;
}

/** Hourly sleep drain multiplier while awake (shift, hurry, bad air, exhaustion, malnutrition). */
export function sleepDrainMul(state, env = {}) {
  const S = NEEDS.sleep;
  const C = HEALTH.conditions;
  let m = 1;
  if (env.onShift) m *= S.shiftMul;
  if (env.hurry) m *= S.hurryMul;
  if (state.needs.air < S.badAirBelow) m *= S.badAirMul;
  if (has(state, 'exhaustion')) m *= C.exhaustion.sleepDrainMul;
  if (has(state, 'malnutrition')) m *= C.malnutrition.sleepDrainMul;
  return m;
}

// --- Water ----------------------------------------------------------------------------------------

/** Per-litre gut-fever chance of a water source: 'tap' (allotment), 'grey', 'meter', 'sealed'. */
export function sourceRisk(source) {
  const W = NEEDS.water;
  return { tap: W.allotmentFeverPerLitre, grey: W.greyFeverPerLitre }[source] ?? 0;
}

/** Chance of catching gut fever from `litres` at `perLitre` risk: 1 − (1 − p)^L. */
export function feverChance(perLitre, litres) {
  if (!(perLitre > 0) || !(litres > 0)) return 0;
  return 1 - Math.pow(1 - perLitre, litres);
}

/**
 * Draw `litres` from a source, using up armed purifier litres first. Returns the per-litre risk of what
 * was drawn (averaged), so it can be drunk now or carried in the flask.
 */
export function drawWater(state, litres, source) {
  const risk = sourceRisk(source);
  if (!(litres > 0)) return 0;
  if (risk <= 0) return 0;
  const purified = Math.min(state.water.purifiedLitres ?? 0, litres);
  state.water.purifiedLitres = Math.max(0, (state.water.purifiedLitres ?? 0) - purified);
  return (risk * (litres - purified)) / litres;
}

/** Drink `litres` with a per-litre risk: water +30 a litre, and a gut-fever roll. Returns events. */
export function drinkLitres(state, litres, perLitreRisk = 0) {
  const events = [];
  if (!(litres > 0)) return events;
  state.needs.water = clamp(state.needs.water + litres * NEEDS.water.perLitre, 0, 100);
  const p = feverChance(perLitreRisk, litres);
  if (p > 0 && chance(state, p)) events.push(...onset(state, 'gutFever'));
  return events;
}

/** Litres it takes to drink your fill (to 100), never more than `max`. Rounded to 0.05 L. */
export function litresToFill(state, max = Infinity) {
  const want = Math.max(0, (100 - state.needs.water) / NEEDS.water.perLitre);
  return Math.max(0, Math.min(max, Math.ceil(want * 20) / 20));
}

/** Pour litres of a given risk into the flask. Returns litres added. */
export function pourIntoFlask(state, litres, perLitreRisk = 0) {
  const w = state.water;
  const room = Math.max(0, w.flaskCap - w.flaskLitres);
  const added = Math.min(room, litres);
  if (added <= 0) return 0;
  const before = w.flaskLitres;
  w.flaskRisk = before + added > 0 ? ((w.flaskRisk ?? 0) * before + perLitreRisk * added) / (before + added) : 0;
  w.flaskLitres = Math.round((before + added) * 1000) / 1000;
  return added;
}

/** Drink up to `litres` from the flask. Returns { litres, events }. */
export function drinkFromFlask(state, litres) {
  const w = state.water;
  const drunk = Math.min(w.flaskLitres, litres);
  if (drunk <= 0) return { litres: 0, events: [] };
  w.flaskLitres = Math.max(0, Math.round((w.flaskLitres - drunk) * 1000) / 1000);
  const events = drinkLitres(state, drunk, w.flaskRisk ?? 0);
  if (w.flaskLitres <= 0) w.flaskRisk = 0;
  return { litres: drunk, events };
}

// --- Food -----------------------------------------------------------------------------------------

/**
 * Eat one food item: its effects on the stored needs, its tag into the meal history (last 8), and a
 * gut-fever roll if it had spoiled. Shared by `eat` and by P2's on-the-spot meals (noodles, slop, dole).
 * Returns { text, events }.
 */
export function eatFood(state, itemId, { spoiled = false } = {}) {
  const def = ITEMS[itemId];
  const events = [];
  if (!def) return { text: 'Nothing to eat.', events };
  for (const [need, delta] of Object.entries(def.effects ?? {})) {
    if (NEEDS.stored.includes(need)) state.needs[need] = clamp(state.needs[need] + delta, 0, 100);
  }
  if (def.tags?.length) {
    state.meals.push(def.tags[0]);
    if (state.meals.length > NEEDS.food.mealsKept) state.meals.splice(0, state.meals.length - NEEDS.food.mealsKept);
  }
  if (spoiled && chance(state, NEEDS.food.spoiledFeverChance)) events.push(...onset(state, 'gutFever'));
  const text = spoiled ? `${def.name}, past its days. You eat it anyway.` : `${def.name}. ${def.desc ?? ''}`.trim();
  return { text, events };
}

// --- The step -------------------------------------------------------------------------------------

/**
 * Step the stored needs by `hours`. env = { activity, asleep, aq, heat, quality, onShift, hurry, hospital }.
 * Returns SimEvent[] (level-change events are emitted by simulate.js).
 */
export function stepNeeds(state, hours, env) {
  const n = state.needs;
  const asleep = env.asleep;
  const W = NEEDS.water;
  const F = NEEDS.food;
  const S = NEEDS.sleep;
  const A = NEEDS.air;

  // Air: per hour, (effAQ − 55) × 0.25, with effAQ = AQ + 20 while masked with cartridge hours left.
  // (The mask is judged before this substep burns its cartridge.)
  n.air += airRate(effectiveAq(state, env.aq)) * hours;
  const events = [...stepMask(state, hours)];

  // On a hospital cot after a collapse, the drip and the oxygen bring water, food and air up to a floor, and
  // health climbs toward the 30 you wake with. DESIGN: §9.3 does not say what else the ward does; without
  // this a resident who collapsed from bad air wakes into the same air and goes down again within hours.
  if (env.hospital) {
    const drip = HEALTH.hospitalFeeds;
    for (const key of ['water', 'food', 'air']) if (n[key] < drip[key]) n[key] = Math.min(drip[key], n[key] + drip.perHour * hours);
    n.health = Math.min(HEALTH.collapse.health, n.health + (HEALTH.collapse.health / HEALTH.collapse.wakeHours) * hours);
  } else {
    // Water: −4 awake, −1.5 asleep; × place heat (vat works 1.25, sump 1.8); × 1.5 with gut fever.
    let water = asleep ? W.asleepPerHour : W.awakePerHour;
    water *= env.heat ?? 1;
    if (has(state, 'gutFever')) water *= W.gutFeverMul;
    n.water += water * hours;

    // Food: −3.5 awake, −1.2 asleep; × 1.2 on any shift.
    let food = asleep ? F.asleepPerHour : F.awakePerHour;
    if (env.onShift) food *= F.shiftMul;
    n.food += food * hours;
  }

  // Sleep: +11 × quality asleep; +3 sitting; −4 awake × the drain multipliers.
  if (asleep) {
    n.sleep += S.asleepGain * (env.quality ?? 1) * hours;
  } else if (env.activity === 'sit' && env.restful !== false) {
    n.sleep += S.sitPerHour * hours;
  } else {
    n.sleep += S.awakePerHour * sleepDrainMul(state, env) * hours;
  }

  // Health: damage from neglected needs (the worst band of each applies), regeneration when all is well.
  let health = 0;
  if (!env.hospital) {
    if (n.air < A.severeBelow) health -= A.severeDamagePerHour;
    else if (n.air < A.damageBelow) health -= A.damagePerHour;
    if (n.water <= 0) health -= W.zeroDamagePerHour;
    else if (n.water < W.damageBelow) health -= W.damagePerHour;
    if (n.food <= 0) health -= F.zeroDamagePerHour;
    else if (n.food < F.damageBelow) health -= F.damagePerHour;
  }
  const min = NEEDS.health.regenNeedsMin;
  if (health === 0 && !env.hospital && n.air >= min && n.water >= min && n.food >= min && n.sleep >= min && state.body.conditions.length === 0) {
    health += (asleep ? NEEDS.health.regenAsleep : NEEDS.health.regenAwake) * varietyFactor(state).regen;
  }
  n.health += health * hours;

  for (const key of NEEDS.stored) n[key] = clamp(n[key], 0, 100);
  return events;
}

/** Recompute shelter, clothing and employment from housing, garments and job (P2's modules). */
export function recomputeDerived(state) {
  const n = state.needs;
  n.shelter = shelterValue(state);
  n.clothing = presentable(state);
  n.employment = state.job.id ? state.job.standing : state.job.registration;
  for (const key of NEEDS.derived) n[key] = clamp(Number.isFinite(n[key]) ? n[key] : 0, 0, 100);
}

// --- Thresholds in words ----------------------------------------------------------------------------
// One line the first time a stored need falls through one of its own thresholds (§5.1–5.3, 5.5, 5.8).
// The bars already pulse at 40 and 20; these are what the body says about it.
export const THRESHOLD_LINES = [
  { need: 'air', below: NEEDS.air.coughBelow, kind: 'thought', text: 'A cough starts somewhere low in your chest and will not quite finish.' },
  { need: 'air', below: NEEDS.air.damageBelow, kind: 'warn', text: 'Every breath tastes of the vents. This is doing you harm now.' },
  { need: 'air', below: NEEDS.air.severeBelow, kind: 'warn', text: 'The edges of things darken. You need better air, soon.' },
  { need: 'water', below: NEEDS.water.headacheBelow, kind: 'thought', text: 'A headache settles in behind your eyes. Thirst, mostly.' },
  { need: 'water', below: NEEDS.water.damageBelow, kind: 'warn', text: 'Your mouth is dry as a ration slip. Your legs have noticed.' },
  { need: 'water', below: 0.5, kind: 'warn', text: 'No water left in you to speak of. Every hour of this is costing your health.' },
  { need: 'food', below: NEEDS.food.perfBelow, kind: 'thought', text: 'Hungry enough to think about it between every other thought.' },
  { need: 'food', below: NEEDS.food.damageBelow, kind: 'warn', text: 'Light-headed with hunger. Your body has started eating its savings.' },
  { need: 'food', below: 0.5, kind: 'warn', text: 'Nothing left in you. People faint like this.' },
  { need: 'sleep', below: NEEDS.sleep.slowBelow, kind: 'thought', text: 'Your feet are slow and your thoughts slower. Bedtime was some time ago.' },
  { need: 'sleep', below: NEEDS.sleep.collapseBelow, kind: 'warn', text: 'You are asleep on your feet. Lie down somewhere before somewhere lies you down.' },
  { need: 'health', below: NEEDS.health.slowBelow, kind: 'warn', text: 'Something is wrong, and you can feel it in your knees.' },
  { need: 'health', below: NEEDS.health.desaturateBelow, kind: 'warn', text: 'The colour goes out of things. The infirmary would see you at once like this.' },
];

/**
 * Lines for every threshold crossed downward since the last substep. Each line is said once, then re-armed
 * only after the need climbs 5 back above it (state.body.saidLow), so hovering at a line stays quiet.
 */
export function thresholdLines(state, before, after) {
  const said = (state.body.saidLow ??= {});
  const out = [];
  for (const line of THRESHOLD_LINES) {
    const key = `${line.need}:${line.below}`;
    if (said[key] && after[line.need] >= line.below + 5) delete said[key];
    if (!said[key] && before[line.need] >= line.below && after[line.need] < line.below) {
      said[key] = true;
      out.push(line);
    }
  }
  return out;
}
