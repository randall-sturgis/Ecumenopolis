// Owner: P1. Getting seen to (§5.8): the Tallow Row Infirmary (free, a number and a long wait, one condition
// treated, a sick chit), the Sector Hospital (40 cr, everything cured), its debt desk, and the hidden
// `hospital:recover` that covers the twelve hours after a collapse (§9.3).
import { register, ok, fail } from './registry.js';
import { HEALTH, NEEDS, JOBS as J } from '../../config.js';
import { clock, cr, dur } from '../../core/format.js';
import { randInt } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { dayOf, localHour } from '../clock.js';
import { toTenths, payDebt } from '../economy.js';
import { scheduleFor, jobWords } from '../work.js';
import { CONDITIONS, TREATABLE, treat, cureAll, hospitalWake, logLine } from '../health.js';

const I = HEALTH.infirmary;

/** Is Sister Amaryn calling you to the front (health < 15)? */
const calledForward = (state) => state.needs.health < NEEDS.health.desaturateBelow;

/** The infirmary queue in hours right now: [min, max] (damp season ×1.5; Amaryn's regard ≥ 60 halves it). */
export function infirmaryQueueHours(state) {
  if (calledForward(state)) return HEALTH.calledForwardMinutes.map((m) => m / 60);
  let [a, b] = I.queueHours;
  const mul = (state.world.mods.queueMul ?? 1) * ((state.npcs.amaryn?.regard ?? 0) >= I.halveRegard ? I.halveMul : 1);
  return [a * mul, b * mul];
}

/** The first untreated condition the infirmary would treat, or null. */
function toTreat(state) {
  for (const id of TREATABLE) {
    const c = state.body.conditions.find((x) => x.id === id && !x.treated);
    if (c) return c.id;
  }
  return null;
}

/**
 * The sick chit: if today's shift was missed, or will be (not yet worked, not on it now), the infirmary writes
 * one. A chit for a shift already marked absent amends the foreman's book (−35 becomes −10). Returns events.
 */
function sickChit(state) {
  const j = state.job;
  if (!j.id) return [];
  const day = dayOf(state.t);
  const sched = scheduleFor(state, day);
  if (!sched || j.sickChitDay === day) return [];
  const missed = state.body.missedShiftDay === day;
  const willMiss = !j.shift && !(j.lastShiftDay >= day) && state.t < sched.endH;
  if (!missed && !willMiss) return [];
  j.sickChitDay = day;
  if (missed) {
    j.standing = clamp(j.standing + (J.standing.absentWithChit - J.standing.absent), 0, 100);
    const boss = jobWords(j.id).boss;
    return [logLine(state, `Sister Amaryn signs a sick chit for today. ${boss.charAt(0).toUpperCase() + boss.slice(1)} will grumble and amend the book.`, 'good')];
  }
  return [logLine(state, 'Sister Amaryn signs a sick chit for today\'s shift. Absent with a chit costs less than absent without.', 'good')];
}

register({
  id: 'infirmary:queue',
  label: (state) => (calledForward(state) ? 'Take a number (Sister Amaryn waves you forward)' : 'Take a number'),
  minutes: (state) => {
    const [a, b] = infirmaryQueueHours(state);
    return Math.round(((a + b) / 2) * 60);
  },
  activity: 'queue',
  pose: 'queue',
  requires: (state, ctx) => {
    if (calledForward(state)) return true;
    const close = 20;
    const h = localHour(state.t, 'ostrevane');
    if (h >= close - HEALTH.infirmaryLastNumberHours && h < close) return `The last numbers went out at ${clock(close - HEALTH.infirmaryLastNumberHours)}. Back at 08:00.`;
    return true;
  },
  detail: (state) => {
    const [a, b] = infirmaryQueueHours(state);
    const id = toTreat(state);
    const bits = [`free · wait ${dur(a * 60)}–${dur(b * 60)}`];
    bits.push(id ? `treats ${CONDITIONS[id].name}` : 'a check-up');
    bits.push(`Health +${I.health}`);
    return bits.join(' · ');
  },
  start: (state, ctx) => {
    const [a, b] = infirmaryQueueHours(state);
    const minutes = randInt(state, Math.round(a * 60), Math.round(b * 60));
    const words = calledForward(state)
      ? 'Sister Amaryn takes one look at you and calls you past the benches. Nobody in the line objects.'
      : `Number ${4882 + randInt(state, 20, 140)}. The board says 4,882. You find a place on the bench.`;
    return ok(words, { minutes, activity: 'queue', label: 'Waiting for your number', pose: { anchorId: ctx.hotspotId ?? 'ticket', name: 'queue' } });
  },
  complete: (state) => {
    const events = [];
    const id = toTreat(state);
    if (id) events.push(...treat(state, id));
    state.needs.health = Math.min(100, state.needs.health + I.health);
    events.push(...sickChit(state));
    const others = state.body.conditions.filter((c) => !c.treated && c.id !== id && TREATABLE.includes(c.id));
    const words = id
      ? `Your number comes up. A curtained bay, a cold stethoscope, ${CONDITIONS[id].name.toLowerCase()} written on a card.${others.length ? ' One thing per visit, she says, not unkindly.' : ''}`
      : 'Your number comes up. Sister Amaryn listens to your chest, looks in your eyes, and tells you to drink more water. Everyone is told that.';
    events.push(logLine(state, words, 'plain'));
    return events;
  },
});

register({
  id: 'hospital:consult',
  label: 'Hospital consult',
  costCr: HEALTH.hospital.costCr,
  minutes: HEALTH.hospital.minutes,
  activity: 'clinic',
  pose: 'queue',
  detail: (state) => (state.body.conditions.length ? `cures every condition · Health +${HEALTH.hospital.health}` : `Health +${HEALTH.hospital.health} · nothing to cure`),
  start: () => ok('You pay at the desk. A doctor who has seen a thousand of you today sees you anyway.', {
    minutes: HEALTH.hospital.minutes,
    activity: 'clinic',
    label: 'Sector Hospital, consulting room',
  }),
  complete: (state) => {
    const had = state.body.conditions.length;
    const events = cureAll(state);
    state.needs.health = Math.min(100, state.needs.health + HEALTH.hospital.health);
    events.push(logLine(state, had ? 'Tablets, a shot, a printed sheet of advice. Whatever it was, it is gone.' : 'Nothing wrong, they say, that rest and air would not fix. Forty credits to be told so.', 'good'));
    return events;
  },
});

register({
  id: 'hospital:payDebt',
  label: (state, ctx) => (ctx.all ? 'Pay the hospital debt in full' : `Pay ${cr(toTenths(ctx.amount ?? 10))} off the hospital debt`),
  minutes: 0,
  ignoreHours: true,
  selfCharge: true,
  variants: (state, ctx) => {
    if (ctx.all != null || ctx.amount != null) return [ctx];
    const owed = state.debts.hospital ?? 0;
    const rows = [];
    if (owed > toTenths(10)) rows.push({ ...ctx, amount: 10 });
    rows.push({ ...ctx, all: true });
    return rows;
  },
  costCr: (state, ctx) => (ctx.all ? (state.debts.hospital ?? 0) / 10 : Math.min(ctx.amount ?? 10, (state.debts.hospital ?? 0) / 10)),
  requires: (state) => ((state.debts.hospital ?? 0) > 0 || 'You owe the hospital nothing.'),
  detail: (state) => `${cr(state.debts.hospital ?? 0)} owed · 25% of each wage is garnished while any is owed`,
  start: (state, ctx) => {
    const paid = payDebt(state, 'hospital', ctx.all ? undefined : ctx.amount ?? 10);
    if (!paid) return fail('You cannot pay anything just now.');
    const left = state.debts.hospital ?? 0;
    return ok(left > 0 ? `Paid ${cr(paid)}. ${cr(left)} still owed.` : `Paid ${cr(paid)}. The clerk stamps your file CLEARED and does not look up.`, {
      minutes: 0,
      charged: true,
      events: [{ type: 'money', delta: -paid, reason: 'Hospital debt' }],
    });
  },
});

// Hidden: the twelve hours after a collapse (health.collapse sets this busy). Not on any hotspot.
register({
  id: 'hospital:recover',
  label: 'Sector Hospital, ward cot',
  minutes: HEALTH.collapse.wakeHours * 60,
  activity: 'sleep',
  pose: 'sleep',
  visible: () => false,
  requires: () => 'Not something you choose.',
  start: () => fail('Not something you choose.'),
  complete: (state) => hospitalWake(state),
});
