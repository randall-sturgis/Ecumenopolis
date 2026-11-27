// Owner: P3 — stub from skeleton (simple growth). The numbers behind the census strip and Observe.
import { CENSUS } from '../config.js';
import { PLACES } from '../data/places.js';

export const defaults = {};

/** Trantor's population at game time t (it only ever ticks upward). */
export function planetPopulation(t) {
  return Math.floor(CENSUS.planetAtStart + Math.max(0, t) * CENSUS.planetGrowthPerHour);
}

/** Ostrevane's population at game time t. */
export function sectorPopulation(t) {
  return Math.floor(CENSUS.sectorAtStart + Math.max(0, t) * CENSUS.sectorGrowthPerHour);
}

/** Births on Trantor so far today. */
export function birthsToday(t) {
  const hour = ((t % 24) + 24) % 24;
  return Math.floor(hour * CENSUS.birthsPerHour);
}

/** A place's census line: { label, value }. */
export function placeCensus(placeId) {
  return PLACES[placeId]?.census ?? { label: '', value: 0 };
}
