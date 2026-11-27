// Owner: P3 — stub from skeleton. Who is where (working), talk lines and regard.
import { NPCS } from '../data/npcs.js';
import { PLACES } from '../data/places.js';
import { NPCS as N } from '../config.js';
import { clamp } from '../core/math.js';
import { localHour, localWeekday } from './clock.js';

export const defaults = {};

function inSpan(h, from, to) {
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

/** Named people present at a place at time t: [{ npcId, spot }]. Schedules are in the place's local hours. */
export function npcsAt(placeId, t) {
  const place = PLACES[placeId];
  if (!place) return [];
  const hour = localHour(t, place.lightSchedule);
  const weekday = localWeekday(t, place.lightSchedule);
  const present = [];
  for (const npc of Object.values(NPCS)) {
    const slot = npc.schedule.find((s) => s.placeId === placeId && (s.days === 'all' || s.days.includes(weekday)) && inSpan(hour, s.from, s.to));
    if (slot) present.push({ npcId: npc.id, spot: slot.spot });
  }
  return present;
}

export function regard(state, npcId) {
  return state.npcs[npcId]?.regard ?? 0;
}

/** Move regard by delta (0..100). Returns the new value. */
export function changeRegard(state, npcId, delta) {
  if (!state.npcs[npcId]) state.npcs[npcId] = { regard: N.regardStart, lastTalkDay: null, flags: {} };
  const rec = state.npcs[npcId];
  rec.regard = clamp(rec.regard + delta, 0, 100);
  return rec.regard;
}

/** What talking to someone offers: { line, options: [{ label, actionId, ctx }] }. P3 makes lines state-aware. */
export function talkOptions(state, npcId) {
  const npc = NPCS[npcId];
  if (!npc) return { line: '', options: [] };
  const lines = npc.lines.default;
  return { line: lines[0] ?? '', options: [] };
}
