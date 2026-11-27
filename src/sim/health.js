// Owner: P1 — stub from skeleton. Conditions: onset, treatment and expiry (§5.8). Onset rolls are P1's.
import { HEALTH } from '../config.js';

export const defaults = {};

export const CONDITIONS = {
  greyCough: { id: 'greyCough', name: 'Grey Cough', ...HEALTH.conditions.greyCough },
  gutFever: { id: 'gutFever', name: 'Gut Fever', ...HEALTH.conditions.gutFever },
  exhaustion: { id: 'exhaustion', name: 'Exhaustion', untreatedHours: HEALTH.conditions.exhaustion.hours, treatedHours: HEALTH.conditions.exhaustion.hours, ...HEALTH.conditions.exhaustion },
  malnutrition: { id: 'malnutrition', name: 'Malnutrition', untreatedHours: Infinity, treatedHours: Infinity, ...HEALTH.conditions.malnutrition },
  skinRash: { id: 'skinRash', name: 'Skin Rash', ...HEALTH.conditions.skinRash },
};

export function has(state, id) {
  return state.body.conditions.some((c) => c.id === id);
}

/** Start a condition (no-op if already present). Returns events. */
export function onset(state, id) {
  const def = CONDITIONS[id];
  if (!def || has(state, id)) return [];
  const until = Number.isFinite(def.untreatedHours) ? state.t + def.untreatedHours : null;
  state.body.conditions.push({ id, sinceH: state.t, untilH: until, treated: false });
  return [{ type: 'condition', id, phase: 'onset' }];
}

/** Treat a condition: it ends `treatedHours` from now at the latest. Returns events. */
export function treat(state, id) {
  const c = state.body.conditions.find((x) => x.id === id);
  if (!c || c.treated) return [];
  const def = CONDITIONS[id];
  c.treated = true;
  if (Number.isFinite(def?.treatedHours)) c.untilH = Math.min(c.untilH ?? Infinity, state.t + def.treatedHours);
  return [{ type: 'condition', id, phase: 'treated' }];
}

/** Condition effects, onset rolls and expiry. Returns events. (Skeleton: expiry only.) */
export function stepHealth(state, hours, env) {
  const events = [];
  state.body.conditions = state.body.conditions.filter((c) => {
    if (c.untilH != null && state.t >= c.untilH) {
      events.push({ type: 'condition', id: c.id, phase: 'resolved' });
      return false;
    }
    return true;
  });
  return events;
}
