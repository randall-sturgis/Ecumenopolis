// Owner: P3. The numbers behind the census strip and Observe (§3, §7.4): Trantor and Ostrevane only ever
// grow; births and deaths run hour by hour; each place has its own count.
import { CENSUS } from '../config.js';
import { PLACES } from '../data/places.js';
import { crowdDensity } from './clock.js';
import { big } from '../core/format.js';

export const defaults = {};

const hourOfDay = (t) => ((t % 24) + 24) % 24;

/** Trantor's population at game time t (births minus deaths; it only ever ticks upward). */
export function planetPopulation(t) {
  return Math.floor(CENSUS.planetAtStart + Math.max(0, t) * CENSUS.planetGrowthPerHour);
}

/** Ostrevane's population at game time t. */
export function sectorPopulation(t) {
  return Math.floor(CENSUS.sectorAtStart + Math.max(0, t) * CENSUS.sectorGrowthPerHour);
}

/** Births on Trantor so far today. */
export function birthsToday(t) {
  return Math.floor(hourOfDay(t) * CENSUS.birthsPerHour);
}

/** Deaths on Trantor so far today. */
export function deathsToday(t) {
  return Math.floor(hourOfDay(t) * CENSUS.deathsPerHour);
}

/** Deaths in the current hour so far, for the register's card ("some 51,000 deaths that hour"). */
export function deathsPerHour() {
  return CENSUS.deathsPerHour;
}

/** A place's census line: { label, value }. */
export function placeCensus(placeId) {
  return PLACES[placeId]?.census ?? { label: '', value: 0 };
}

/**
 * The same, with time: places whose figure is a flow (`census.flow`: a daily total) count up through the day
 * along the crowd curve, roughly. { label, value }.
 */
export function placeCensusAt(placeId, t) {
  const c = placeCensus(placeId);
  if (!c.flow) return c;
  const h = hourOfDay(t);
  let share = 0;
  for (let x = 0; x < h; x += 0.5) share += crowdDensity(x) * 0.5;
  let total = 0;
  for (let x = 0; x < 24; x += 0.5) total += crowdDensity(x) * 0.5;
  return { label: c.label, value: Math.floor((c.value * share) / total) };
}

/** Extra lines for the Observe card: the day's births and deaths, and the place's share of the planet. */
export function censusLines(placeId, t) {
  const c = placeCensusAt(placeId, t);
  const lines = [];
  lines.push(`Born on Trantor today: ${big(birthsToday(t))} · died: ${big(deathsToday(t))}`);
  if (c.value > 0) {
    const share = c.value / planetPopulation(t);
    const pct = share * 100;
    lines.push(`${pct >= 0.0001 ? pct.toPrecision(2) : pct.toFixed(Math.min(12, 1 - Math.floor(Math.log10(pct))))}% of Trantor`);
  }
  return lines;
}
