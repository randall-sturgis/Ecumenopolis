// Owner: P1. Health's account book (§5.8): conditions (onset, symptoms, treatment, resolution), the forced
// stops — fainting, the exhaustion collapse, the full collapse — and the hospital wake (§9.3).
// Conditions are { id, sinceH, untilH, treated }; untilH null means "until something else ends it".
import { HEALTH, NEEDS } from '../config.js';
import { clamp } from '../core/math.js';
import { chance, pick } from '../core/rng.js';
import { ITEMS, GARMENTS } from '../data/items.js';
import { toTenths } from './economy.js';
import { scheduleFor } from './work.js';
import { dayOf } from './clock.js';

// Additive schema (§14.0), inside `body`, which is P1's.
export const defaults = {
  body: {
    alarm: NEEDS.sleep.alarmDefault, // wake 45 min before a shift
    goodVarietyHours: 0, // malnutrition lifts after variety ≥ 3 has held for 48 h
    recoveries: 0, // conditions seen through to the end (for "Weather a Fever")
    lastRecovery: null, // { id, t, collapsedSince: bool }
    lastCollapse: null, // { t, cause, hospitalDebtBefore } — the register ending reads the debt before the bill
    faints: 0,
    missedShiftDay: null, // the day a shift was marked absent (an infirmary chit later that day amends it)
  },
};

const C = HEALTH.conditions;

export const CONDITIONS = {
  greyCough: {
    id: 'greyCough', name: 'Grey Cough', ...C.greyCough,
    onsetText: 'A tickle in the chest that will not clear. The Grey Cough: half the Row has it every damp season.',
    treatedText: 'The cough has a name on a chit now, and a course of something bitter. A day, they say.',
    resolvedText: 'You take a full breath without coughing, and only notice afterwards.',
  },
  gutFever: {
    id: 'gutFever', name: 'Gut Fever', ...C.gutFever,
    onsetText: 'Your stomach turns over like a vat on the wrong cycle. Gut fever. Water goes through you now.',
    treatedText: 'Salts and something chalky. The fever should break within the day.',
    resolvedText: 'The gut fever is gone. Food is food again.',
  },
  exhaustion: {
    id: 'exhaustion', name: 'Exhaustion', untreatedHours: C.exhaustion.hours, treatedHours: C.exhaustion.hours, ...C.exhaustion,
    onsetText: 'Something in you has given out. Rest will not go above seventy for a day, however long you lie down.',
    treatedText: 'Rest, they tell you, as if you had not thought of it.',
    resolvedText: 'The heaviness lifts. You are only tired now, which is ordinary.',
  },
  malnutrition: {
    id: 'malnutrition', name: 'Malnutrition', untreatedHours: Infinity, treatedHours: Infinity, ...C.malnutrition,
    onsetText: 'The same food, day after day, has started to cost you. Your gums ache. Something green would help.',
    treatedText: 'They tell you what you already know: eat more than one kind of thing.',
    resolvedText: 'Two days of real variety, and your body has stopped complaining about the menu.',
  },
  skinRash: {
    id: 'skinRash', name: 'Skin Rash', ...C.skinRash,
    onsetText: 'An itch where the collar rubs, then a red rash. Clothes that are never clean will do that.',
    treatedText: 'The salve stings, then cools. A day or so.',
    resolvedText: 'The rash has faded to nothing.',
  },
};

/** Treatable at the infirmary, in the order it chooses. */
export const TREATABLE = HEALTH.treatOrder;

export function has(state, id) {
  return state.body.conditions.some((c) => c.id === id);
}

export function get(state, id) {
  return state.body.conditions.find((c) => c.id === id) ?? null;
}

/** Any condition at all (treated ones are still running their course). */
export function isIll(state) {
  return state.body.conditions.length > 0;
}

/** Append to the message log ring (80) and return the matching SimEvent. */
export function logLine(state, text, kind = 'plain') {
  state.log.push({ t: state.t, text, kind });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
  return { type: 'log', text, kind };
}

/** Start a condition (no-op if already present). Returns events. */
export function onset(state, id) {
  const def = CONDITIONS[id];
  if (!def || has(state, id)) return [];
  const until = Number.isFinite(def.untreatedHours) ? state.t + def.untreatedHours : null;
  state.body.conditions.push({ id, sinceH: state.t, untilH: until, treated: false });
  if (id === 'malnutrition') state.body.goodVarietyHours = 0;
  return [{ type: 'condition', id, phase: 'onset' }, logLine(state, def.onsetText, 'warn')];
}

/** Treat a condition: it ends `treatedHours` from now at the latest. Returns events. */
export function treat(state, id) {
  const c = get(state, id);
  if (!c || c.treated) return [];
  const def = CONDITIONS[id];
  c.treated = true;
  if (Number.isFinite(def?.treatedHours)) c.untilH = Math.min(c.untilH ?? Infinity, state.t + def.treatedHours);
  return [{ type: 'condition', id, phase: 'treated' }, logLine(state, def?.treatedText ?? 'Treated.', 'good')];
}

/** Take `hours` off a condition's course (the lung tonic: Grey Cough −1 day). Returns events. */
export function shorten(state, id, hours) {
  const c = get(state, id);
  if (!c || c.untilH == null) return [];
  c.untilH = Math.max(state.t, c.untilH - hours);
  return [];
}

function resolve(state, c, kind = 'good') {
  const def = CONDITIONS[c.id];
  state.body.recoveries = (state.body.recoveries ?? 0) + 1;
  const collapsedSince = state.body.collapses.some((t) => t >= c.sinceH);
  state.body.lastRecovery = { id: c.id, t: state.t, collapsedSince };
  return [{ type: 'condition', id: c.id, phase: 'resolved' }, logLine(state, def?.resolvedText ?? 'You are well again.', kind)];
}

/** End a condition now (the hospital cures everything). Returns events. */
export function cure(state, id) {
  const index = state.body.conditions.findIndex((c) => c.id === id);
  if (index < 0) return [];
  const [c] = state.body.conditions.splice(index, 1);
  return resolve(state, c);
}

export function cureAll(state) {
  return [...state.body.conditions].flatMap((c) => cure(state, c.id));
}

/** Per-substep probability from a per-hour (or per-day) rate: 1 − (1 − p)^(hours / per). */
export function hazard(rate, hours, per = 1) {
  if (!(rate > 0) || !(hours > 0)) return 0;
  return 1 - Math.pow(1 - Math.min(rate, 1), hours / per);
}

/** Grey Cough onset rate per hour at an air level (§5.8), before the outbreak multiplier. */
export function coughRate(air) {
  if (air < NEEDS.air.damageBelow) return C.greyCough.onsetBelow25PerHour;
  if (air < NEEDS.air.coughBelow) return C.greyCough.onsetBelow40PerHour;
  return 0;
}

/**
 * Condition effects, onset rolls, trackers and expiry. env = simulate's environment (asleep, hospital).
 * Returns events.
 */
export function stepHealth(state, hours, env = {}) {
  const events = [];
  const n = state.needs;
  const body = state.body;

  // Symptoms.
  if (!env.hospital) {
    let perDay = 0;
    for (const c of body.conditions) perDay += CONDITIONS[c.id]?.healthPerDay ?? 0;
    n.health += (perDay / 24) * hours;
    if (has(state, 'greyCough')) n.air += C.greyCough.airPerHour * hours;
  }
  if (has(state, 'exhaustion')) n.sleep = Math.min(n.sleep, C.exhaustion.sleepCap);

  // Trackers.
  const presentableLow = n.clothing < C.skinRash.presentableBelow;
  body.lowClothesHours = presentableLow ? (body.lowClothesHours ?? 0) + hours : 0;
  const v = new Set(state.meals.slice(-NEEDS.food.mealsKept)).size;
  body.goodVarietyHours = v >= C.malnutrition.recoverVariety ? (body.goodVarietyHours ?? 0) + hours : 0;
  body.lowSleepHours = !env.asleep && n.sleep < NEEDS.sleep.collapseBelow ? (body.lowSleepHours ?? 0) + hours : 0;

  // Onset rolls (never on a hospital cot).
  if (!env.hospital) {
    const coughMul = state.world.mods.coughMul ?? 1;
    const rate = coughRate(n.air) * coughMul;
    if (rate > 0 && !has(state, 'greyCough') && chance(state, hazard(rate, hours))) events.push(...onset(state, 'greyCough'));
    if (v <= 1 && !has(state, 'malnutrition') && chance(state, hazard(C.malnutrition.onsetPerDay, hours, 24))) events.push(...onset(state, 'malnutrition'));
    if (body.lowClothesHours >= C.skinRash.afterHours && !has(state, 'skinRash') && chance(state, hazard(C.skinRash.onsetPerDay, hours, 24))) {
      events.push(...onset(state, 'skinRash'));
    }
  }

  // Expiry, and malnutrition's own way out.
  const keep = [];
  for (const c of body.conditions) {
    const over = (c.untilH != null && state.t >= c.untilH - 1e-9)
      || (c.id === 'malnutrition' && body.goodVarietyHours >= C.malnutrition.recoverHours);
    if (over) events.push(...resolve(state, c));
    else keep.push(c);
  }
  body.conditions = keep;

  for (const key of NEEDS.stored) n[key] = clamp(n[key], 0, 100);
  return events;
}

// --- Forced stops ---------------------------------------------------------------------------------

const isTravelling = (state) => Boolean(state.busy && /^travel/.test(state.busy.actionId ?? ''));
const isForced = (state) => Boolean(state.busy && (state.busy.actionId === 'hospital:recover' || state.busy.ctx?.forced));

/**
 * Going down on shift: the forced stop replaces the shift's busy, and P2's stepWork then cuts the shift
 * short (paid for the hours worked). Here only the words. Returns events.
 */
function leaveShift(state) {
  if (!state.job.shift) return [];
  return [logLine(state, 'They carry you off the floor. Somebody else finishes your shift.', 'warn')];
}

/** Lie where you stand for `hours` (a faint, or the exhaustion collapse). */
function forcedSleep(state, hours, forced, label) {
  state.busy = {
    actionId: 'sleep',
    ctx: { placeId: state.location.placeId, bed: NEEDS.sleep.collapseQualityBed, hours, forced },
    startH: state.t,
    untilH: state.t + hours,
    activity: 'sleep',
    label,
  };
  return [{ type: 'busy', phase: 'start', actionId: 'sleep', text: label }];
}

/** Lose one carried item stack, or with empty pockets a tenth of your credits. Returns events. */
export function stealFromPockets(state, why) {
  const stacks = Object.keys(state.inventory.items).filter((id) => state.inventory.items[id] > 0).sort();
  const carriedGarments = state.garments.filter((g) => g.where === 'carried');
  const pool = [...stacks.map((id) => ({ kind: 'item', id })), ...carriedGarments.map((g) => ({ kind: 'garment', g }))];
  if (pool.length) {
    const taken = pick(state, pool);
    if (taken.kind === 'item') {
      const qty = state.inventory.items[taken.id];
      delete state.inventory.items[taken.id];
      const name = ITEMS[taken.id]?.name ?? taken.id;
      return [logLine(state, `${why} Your ${qty > 1 ? `${qty} × ${name}` : name.toLowerCase()} went with whoever it was.`, 'warn')];
    }
    state.garments = state.garments.filter((g) => g !== taken.g);
    return [logLine(state, `${why} Your spare ${(GARMENTS[taken.g.id]?.name ?? 'garment').toLowerCase()} is gone.`, 'warn')];
  }
  const loss = Math.floor(state.credits * HEALTH.exhaustionTheftShare);
  if (loss <= 0) return [logLine(state, `${why} There was nothing on you worth taking. A small mercy.`, 'plain')];
  state.credits -= loss;
  state.ledger.push({ t: state.t, delta: -loss, reason: 'Stolen' });
  return [{ type: 'money', delta: -loss, reason: 'Stolen' }, logLine(state, `${why} Some of your credits are gone.`, 'warn')];
}

/** Sleep below 10 for two hours: you drop where you stand for four (§5.5). Returns events. */
export function exhaustionCollapse(state) {
  const S = NEEDS.sleep;
  const events = [...leaveShift(state)];
  state.body.lowSleepHours = 0;
  state.needs.health = clamp(state.needs.health + S.collapseHealth, 0, 100);
  events.push(logLine(state, 'The floor comes up to meet you. You were asleep before you reached it.', 'warn'));
  events.push(...onset(state, 'exhaustion'));
  if (chance(state, S.collapseTheftChance)) events.push(...stealFromPockets(state, 'Someone went through your pockets while you lay there.'));
  events.push(...forcedSleep(state, S.collapseSleepHours, 'exhaustion', 'Collapsed from exhaustion'));
  return events;
}

/** No food at all: a faint, two hours lost where you stand (§5.3). Returns events. */
export function faint(state) {
  const events = [...leaveShift(state)];
  state.body.faints = (state.body.faints ?? 0) + 1;
  events.push(logLine(state, 'The edges of things go grey, then the middle. You come to on the floor with a stranger\'s coat under your head.', 'warn'));
  events.push(...forcedSleep(state, NEEDS.food.faintHours, 'faint', 'Fainted'));
  return events;
}

/** What gave out, for the collapse event. */
function collapseCause(state) {
  const n = state.needs;
  const lowest = ['air', 'water', 'food', 'sleep'].reduce((a, b) => (n[b] < n[a] ? b : a));
  if (n[lowest] < NEEDS.critical) return lowest;
  return state.body.conditions[0]?.id ?? 'health';
}

/**
 * Health reached 0: you wake at the Sector Hospital 12 h later with health 30, 60 cr of hospital debt,
 * every condition treated, and standing −10 (unless a shift falls in those hours: then the missed shift's
 * absence penalty is the cost). Moves you to the hospital now; `hospital:recover` covers the 12 h.
 */
export function collapse(state, cause = collapseCause(state)) {
  const H = HEALTH.collapse;
  const events = [];
  const hospitalDebtBefore = state.debts.hospital ?? 0;
  state.body.collapses.push(state.t);
  state.body.lastCollapse = { t: state.t, cause, hospitalDebtBefore };
  state.body.lowSleepHours = 0;

  const wakeH = state.t + H.wakeHours;
  if (state.job.shift) {
    // The shift is cut short by P2's stepWork (paid for the hours worked); the collapse costs standing.
    events.push(...leaveShift(state));
    state.job.standing = clamp(state.job.standing + H.standing, 0, 100);
  } else if (state.job.id) {
    let shiftInWindow = false;
    for (let d = dayOf(state.t); d <= dayOf(wakeH); d++) {
      const s = scheduleFor(state, d);
      if (s && s.startH > state.t && s.startH < wakeH) shiftInWindow = true;
    }
    if (!shiftInWindow) state.job.standing = clamp(state.job.standing + H.standing, 0, 100);
  }

  state.debts.hospital = hospitalDebtBefore + toTenths(H.debtCr);
  for (const c of state.body.conditions) events.push(...treat(state, c.id));
  state.pendingCard = null;
  state.location = { placeId: 'exchange', entryId: 'fromHospital' };
  state.known.places.exchange = true;
  state.busy = {
    actionId: 'hospital:recover',
    ctx: { placeId: 'exchange', bed: 'hospital' },
    startH: state.t,
    untilH: wakeH,
    activity: 'sleep',
    label: 'Sector Hospital, ward cot',
  };
  events.unshift({ type: 'collapse', cause });
  events.push(logLine(state, 'You go down. The last thing you hear is someone calling for a stretcher, not urgently.', 'warn'));
  return events;
}

/** The 12 h on the ward are over: health 30, fed and watered, every condition treated. Returns events. */
export function hospitalWake(state) {
  const H = HEALTH.collapse;
  const n = state.needs;
  n.health = H.health;
  n.water = Math.max(n.water, HEALTH.hospitalFeeds.water);
  n.food = Math.max(n.food, HEALTH.hospitalFeeds.food);
  const events = [];
  for (const c of state.body.conditions) events.push(...treat(state, c.id));
  const owed = Math.round((state.debts.hospital ?? 0) / 10);
  events.push(logLine(state, `You wake on a ward cot at the Sector Hospital, twelve hours later. A clerk has already been: ${owed} cr owed, to be paid at the desk or taken from your wages.`, 'warn'));
  return events;
}

/**
 * The forced stops, checked once per substep after the needs have moved: collapse at health 0, the
 * exhaustion collapse after two hours under 10 rest, and the faint roll at 0 food. Never mid-ride and
 * never while already down. Returns events.
 */
export function checkForcedStops(state, hours, env = {}) {
  if (state.ended || state.busy?.actionId === 'hospital:recover' || isTravelling(state)) return [];
  if (state.needs.health <= NEEDS.health.collapseAt) return collapse(state);
  if (isForced(state)) return [];
  if (!env.asleep && state.body.lowSleepHours >= NEEDS.sleep.collapseAfterHours) return exhaustionCollapse(state);
  if (!env.asleep && state.needs.food <= 0 && chance(state, hazard(NEEDS.food.faintChancePerHour, hours))) return faint(state);
  return [];
}
