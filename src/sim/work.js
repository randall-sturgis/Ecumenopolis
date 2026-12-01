// Owner: P2. Jobs, shifts, performance, pay, standing and registration (§5.7), the Exchange, day labour and
// the clerical path (§9.1 "The Collar").
//
// A shift is state.job.shift = { jobId, kind, startH, endH, clockedInH, cardsAt, cardsDone, late, perfSum,
// perfHours, presentableIn, day, soilKind, station }. On clock-in a busy with activity 'shift' covers it (actionId
// SHIFT_ACTION); stepWork deals shift cards at their times; the busy's completion calls finishShift (pay,
// standing, soiling done along the way by clothing.stepClothing). Day labour runs through the same record.
import { JOBS as J, TIME, NEEDS } from '../config.js';
import { JOBS, POSTINGS, VAT_JOBS, PROMOTIONS, isClerkJob } from '../data/jobs.js';
import { clamp } from '../core/math.js';
import { cr, clock } from '../core/format.js';
import { chance } from '../core/rng.js';
import { dayOf, sixdayOf } from './clock.js';
import { earnTenths, toTenths, garnishDetail, takeUpTo, moneyEvent } from './economy.js';
import { presentable } from './clothing.js';
import { offer } from './cards.js';

export const defaults = {
  job: {
    lastShiftDay: 0, // the last game day whose scheduled shift was settled (worked, missed or excused)
    lastShiftEndH: null,
    overtimeDay: null,
    warned: false,
    registered: true,
    doleDay: null,
    classDay: null,
    tobinCoverSixday: null,
    lastDay: 1,
    postings: [],
    appliedDay: {},
    annexFailedDay: null,
    vagrancyDay: null,
    hiredDay: null,
  },
};

export const SHIFT_ACTION = 'work:clockIn';

export function getJob(id) {
  return JOBS[id] ?? null;
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** Who keeps the book and where you stand, for the job's own lines: { boss, stand }. */
export function jobWords(jobId) {
  return JOBS[jobId]?.words ?? { boss: 'the foreman', stand: 'stood at your post' };
}

const log = (state, text, kind = 'plain') => {
  state.log.push({ t: state.t, text, kind });
  return { type: 'log', text, kind };
};

const weekdayOfDay = (day) => (((day - 1) % 6) + 6) % 6;

/** The current job's shift on game day `day`: { startH, endH } in absolute hours, or null. */
export function scheduleFor(state, day) {
  const job = getJob(state.job.id);
  if (!job || job.id === 'dayLabour') return null;
  if (!job.shift.days.includes(weekdayOfDay(day))) return null;
  const base = (day - 1) * 24;
  return { startH: base + job.shift.start, endH: base + job.shift.end };
}

/** Is the works shut for this job today (the shiftCancelled event)? */
export function worksClosed(state, jobId = state.job.id) {
  return VAT_JOBS.includes(jobId) && state.world.mods?.works === 'closed';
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

function changeStanding(state, delta) {
  state.job.standing = clamp(state.job.standing + delta, 0, 100);
}

// --- Hiring and dismissal -------------------------------------------------------------------------

/** Take a post. Returns events. Used by the Exchange, the Annex and ecu.hire (a promotion goes through promote()). */
export function hire(state, jobId) {
  const def = getJob(jobId);
  if (!def) return [];
  const j = state.job;
  const from = j.id;
  j.id = jobId;
  j.standing = PROMOTIONS[from]?.to === jobId ? j.standing : def.standingStart;
  j.shift = null;
  j.lastShiftDay = dayOf(state.t); // a new post starts tomorrow
  j.hiredDay = dayOf(state.t);
  j.highStandingSixdays = 0;
  j.warned = false;
  j.registered = true;
  if (isClerkJob(jobId)) j.pass = true;
  return [{ type: 'job', kind: 'hired', jobId }];
}

/** Dismissal: the post is gone, registration starts at 60. Returns events. */
export function dismiss(state, why) {
  const j = state.job;
  const jobId = j.id;
  if (!jobId) return [];
  j.id = null;
  j.shift = null;
  j.registration = J.registration.start;
  j.registered = true;
  j.highStandingSixdays = 0;
  j.warned = false;
  j.pass = false;
  const text = why ?? (VAT_JOBS.includes(jobId)
    ? 'Gadd hands you a slip with your last pay on it and does not look up. "The Exchange opens at six."'
    : 'Your card is not in the rack this morning. A clerk you have never met says you may collect your things.');
  return [{ type: 'job', kind: 'dismissed', jobId }, log(state, text, 'warn')];
}

/**
 * Warnings and dismissal after a standing change, whatever made it (a shift, an absence, a card, a collapse):
 * stepWork runs it every step. Standing that reaches 0 on shift marks the shift, and the post goes when it ends,
 * whatever the shift's own standing would have been.
 */
function checkStanding(state) {
  const j = state.job;
  if (!j.id) return [];
  const events = [];
  if (j.standing <= J.standing.dismissedAt) {
    if (!j.shift) return dismiss(state);
    j.shift.dismissAtEnd = true;
  }
  if (j.standing < J.standing.warningBelow && !j.warned) {
    j.warned = true;
    events.push({ type: 'job', kind: 'warning', jobId: j.id });
    events.push(log(state, 'A final warning, in writing, signed twice. One more bad day and the post goes to someone in the Exchange queue.', 'warn'));
  } else if (j.standing >= J.standing.warningBelow + 10) {
    j.warned = false;
  }
  return events;
}

// --- Clocking in ----------------------------------------------------------------------------------

/** Why the clock will not take your card right now (or true). ctx.placeId is where you stand. */
export function canClockIn(state, ctx = {}) {
  const j = state.job;
  const job = getJob(j.id);
  if (!job) return 'You have no post.';
  if (j.shift) return 'You are already on shift.';
  const placeId = ctx.placeId ?? state.location.placeId;
  if (placeId !== job.placeId) return 'This is not your clock.';
  const day = dayOf(state.t);
  const sched = scheduleFor(state, day);
  if (!sched) return 'No shift today.';
  if (j.lastShiftDay >= day) return j.hiredDay === day ? 'You start tomorrow.' : 'Today\'s shift is settled.';
  if (worksClosed(state)) return 'The works are closed: contamination. No shift today.';
  if (state.t < sched.startH - J.clockInEarlyHours) return `Too early. The clock opens at ${clock(sched.startH - J.clockInEarlyHours)}.`;
  if (state.t > sched.startH + J.standing.lateMaxHours) return 'More than two hours late. The clock will not take your card.';
  if (job.requires?.garment) {
    const worn = state.garments.find((g) => g.where === 'worn');
    if (worn?.id !== job.requires.garment) return 'Dask will not let you on the catwalk without a duct coverall.';
  }
  if (job.requires?.presentable) {
    const p = Math.round(presentable(state, job.placeId));
    if (p < job.requires.presentable) return `The Annex desk looks at your collar. Presentable ${p}; ${job.requires.presentable} required.`;
  }
  return true;
}

/** Start a shift record and its busy. Shared by clock-in and day labour. Returns the busy label. */
function beginShift(state, { jobId, startH, endH, late = false, station, actionId = SHIFT_ACTION, ctx = {} }) {
  const job = getJob(jobId);
  const effStart = Math.max(state.t, startH);
  const len = endH - effStart;
  const cardsAt = [effStart + len * J.shiftCards.first];
  if (chance(state, J.shiftCards.secondChance)) cardsAt.push(effStart + len * J.shiftCards.second);
  state.job.shift = {
    jobId, kind: jobId === 'dayLabour' ? 'labour' : 'post', startH, endH, lengthH: endH - startH, clockedInH: state.t, cardsAt, cardsDone: 0, late,
    perfSum: 0, perfHours: 0, presentableIn: Math.round(presentable(state, job.placeId)), day: dayOf(state.t),
    soilKind: job.soilKind, station,
  };
  const label = jobId === 'dayLabour' ? 'Day labour, porterage' : `${job.name} shift`;
  state.busy = { actionId, ctx, startH: state.t, untilH: endH, activity: 'shift', label };
  return label;
}

const STATION = { vatWorks: 'vatStation', sump: 'crewClock', kessendine: 'carrels', exchange: 'porterYard' };

/** Clock in for the current job. Returns a Result. Sets state.job.shift and a 'shift' busy. */
export function clockIn(state, ctx = {}) {
  const can = canClockIn(state, ctx);
  if (can !== true) return { ok: false, text: can, minutes: 0, events: [] };
  const j = state.job;
  const job = getJob(j.id);
  const day = dayOf(state.t);
  const sched = scheduleFor(state, day);
  const events = [];
  const lateBy = state.t - sched.startH;
  let late = lateBy > J.standing.onTimeMinutes / 60;
  let text = `You punch in. ${clock(sched.startH)} to ${clock(sched.endH)}.`;
  if (late) {
    const tobin = state.npcs.tobin?.regard ?? 0;
    if (VAT_JOBS.includes(j.id) && tobin >= J.tobinCover.regard && j.tobinCoverSixday !== sixdayOf(state.t)) {
      j.tobinCoverSixday = sixdayOf(state.t);
      late = false;
      text = `Your card is already punched at ${clock(sched.startH)}. Tobin does not look up from his vat. You owe him.`;
    } else {
      changeStanding(state, J.standing.late);
      events.push({ type: 'shift', phase: 'late' });
      text = `Late by ${Math.round(lateBy * 60)} minutes. The clock prints it in red, and ${jobWords(j.id).boss}'s book takes it down.`;
    }
  }
  j.lastShiftDay = day;
  const station = STATION[job.placeId] ?? null;
  const label = beginShift(state, { jobId: j.id, startH: sched.startH, endH: sched.endH, late, station, ctx });
  events.push({ type: 'shift', phase: 'start' });
  events.push(...checkStanding(state));
  return {
    ok: true, text, minutes: 0, events, busy: true, activity: 'shift', label,
    pose: { anchorId: station, name: 'work' },
  };
}

// --- Ending a shift -----------------------------------------------------------------------------

/** Pay, standing and the payslip at the end of a shift (or a cut-short one). Returns events. */
export function finishShift(state, { cut = false } = {}) {
  const j = state.job;
  const shift = j.shift;
  if (!shift) return [];
  const job = getJob(shift.jobId);
  const events = [];
  const perf = shift.perfHours > 0 ? shift.perfSum / shift.perfHours : performance(state);
  const worked = Math.max(0, Math.min(state.t, shift.endH) - Math.max(shift.clockedInH, shift.startH));
  const length = Math.max(0.01, shift.endH - Math.max(shift.clockedInH, shift.startH));
  const fraction = cut ? clamp(worked / length, 0, 1) : 1;
  j.shift = null;
  j.lastShiftEndH = state.t;

  let wage = toTenths(job.wageCr) * fraction;
  const lowPerf = perf < J.payLowPerfBelow;
  const shabby = shift.presentableIn < J.payLowPresentableBelow;
  if (lowPerf || shabby) wage *= J.payLowMul; // the two do not stack
  wage = Math.round(wage);

  if (shift.kind === 'labour') {
    earnTenths(state, wage, 'Day labour (cash)');
    events.push(moneyEvent(wage, 'Day labour (cash)'));
    events.push({ type: 'shift', phase: 'end', pay: wage, perf });
    events.push(log(state, `Six hours of crates. The yard boss counts ${cr(wage)} into your hand.`, 'plain'));
    events.push(...checkStanding(state));
    return events;
  }

  const { net, parts } = garnishDetail(state, wage);
  if (net > 0) earnTenths(state, net, `Wage, ${job.name}`);
  events.push(moneyEvent(net, `Wage, ${job.name}`));
  state.stats.shifts = (state.stats.shifts ?? 0) + 1;

  // Standing for an on-time shift, by performance (none once the post is already lost).
  if (shift.dismissAtEnd) j.standing = 0;
  else if (!shift.late && !cut) {
    if (perf >= J.standing.goodPerf) changeStanding(state, J.standing.good);
    else if (perf >= J.standing.okPerf) changeStanding(state, J.standing.ok);
    else changeStanding(state, J.standing.bad);
  }
  if (shabby && VAT_JOBS.includes(shift.jobId)) changeStanding(state, J.foremanDockStanding);

  const gross = Math.round(wage / (1 - J.headTithe));
  const bits = [`Payslip: ${cr(gross)} gross, tithe ${cr(gross - wage)}`];
  if (lowPerf || shabby) bits.push(shabby && VAT_JOBS.includes(shift.jobId) ? 'docked 10% for your clothes' : 'docked 10%');
  for (const p of parts) bits.push(`${{ advance: 'advance', slate: 'slate', hospital: 'hospital' }[p.kind]} −${cr(p.tenths)}`);
  bits.push(`${cr(net)} in hand`);
  events.push({ type: 'shift', phase: 'end', pay: net, perf });
  events.push(log(state, `${bits.join(', ')}.`, lowPerf || shabby ? 'warn' : 'plain'));
  events.push(...checkStanding(state));
  return events;
}

// --- Day labour -----------------------------------------------------------------------------------

/** The next day-labour draw you could enter now: { drawH, startH, endH } in absolute hours, or a reason string. */
export function labourDraw(state) {
  const hour = state.t - (dayOf(state.t) - 1) * 24;
  const base = (dayOf(state.t) - 1) * 24;
  const windows = J.exchange.drawEntryHours;
  for (let i = 0; i < windows.length; i++) {
    const [from, to] = windows[i];
    if (hour >= from && hour < to) {
      const drawHour = J.dayLabour.drawHours[i];
      const [s, e] = TIME.dayLabourShifts[i];
      return { drawH: Math.max(state.t + J.exchange.drawMinutesAfter / 60, base + drawHour), startH: base + s, endH: base + e };
    }
  }
  return `Draws at ${J.dayLabour.drawHours.map((h) => clock(h)).join(' and ')}. Names go in the hour before.`;
}

/** The draw itself, at completion of the wait. Picked: the labour shift starts at once. Returns { picked, events }. */
export function runLabourDraw(state, draw) {
  const p = state.housing.home && ['housed', 'arrears', 'notice'].includes(state.housing.status) ? J.dayLabour.housedChance : J.dayLabour.chance;
  if (!chance(state, p)) {
    return { picked: false, events: [log(state, 'The yard boss reads forty names. Not yours. The rest of you drift back toward the plaza.', 'plain')] };
  }
  beginShift(state, { jobId: 'dayLabour', startH: draw.startH, endH: draw.endH, station: 'porterYard', actionId: SHIFT_ACTION, ctx: { placeId: 'exchange', labour: true } });
  return { picked: true, events: [log(state, `Your name is called. Porterage, ${clock(draw.startH)} to ${clock(draw.endH)}, thirty cash.`, 'good'), { type: 'shift', phase: 'start' }] };
}

// --- Postings -----------------------------------------------------------------------------------

/** Postings on the Exchange board now (expired ones dropped). */
export function postings(state) {
  const list = (state.job.postings ?? []).filter((p) => p.untilH > state.t && p.posts > 0);
  state.job.postings = list;
  return list;
}

/** Put a posting on the board (the jobOpening event, a rumour, ecu), up for J.postingDays or until `untilH`. Returns the posting. */
export function addPosting(state, jobId, untilH = Infinity) {
  const template = POSTINGS.find((p) => p.jobId === jobId) ?? POSTINGS[0];
  const list = postings(state);
  const existing = list.find((p) => p.jobId === template.jobId);
  const until = Math.min(state.t + J.postingDays * 24, untilH ?? Infinity);
  if (existing) {
    existing.untilH = until;
    return existing;
  }
  const posting = { ...template, untilH: until };
  list.push(posting);
  return posting;
}

// --- The clerical path ---------------------------------------------------------------------------

/** Exam pass chance: 0.6 + 0.1 per study session, at most 0.9. */
export function examChance(state) {
  const E = J.clerk.exam;
  return Math.min(E.maxPass, E.basePass + E.perStudy * state.job.studies);
}

/** Annex interview chance: 70%, +10% if Imbry's regard ≥ 40. */
export function interviewChance(state) {
  const I = J.clerk.interview;
  return Math.min(1, I.chance + ((state.npcs.imbry?.regard ?? 0) >= I.imbryRegard ? I.imbryBonus : 0));
}

/** Is the dole open to you (earning under 45 a shift, or no post; not barred by a vagrancy notice)? */
export function doleEligible(state) {
  const j = state.job;
  if (!j.id && j.registered === false) return 'Struck off by the vagrancy notice. Register at the Exchange first.';
  const job = getJob(j.id);
  if (job && job.wageCr >= NEEDS.food.doleMaxWageCr) return `The dole is for those earning under ${NEEDS.food.doleMaxWageCr} cr a shift.`;
  return true;
}

// --- The step ------------------------------------------------------------------------------------

function vagrancy(state) {
  const j = state.job;
  j.registration = J.registration.vagrancyResetTo;
  j.registered = false;
  j.vagrancyDay = dayOf(state.t);
  const taken = takeUpTo(state, J.registration.fineCr, 'Vagrancy fine');
  const events = [];
  if (taken > 0) events.push(moneyEvent(-taken, 'Vagrancy fine'));
  events.push(log(state, `A vagrancy notice from the Occupation Registry: a ${cr(toTenths(J.registration.fineCr))} fine, and your name struck from the dole. Register again at the Exchange.`, 'warn'));
  return events;
}

function onNewDay(state, day) {
  const j = state.job;
  const events = [];
  // A posting from the jobOpening event.
  const opening = state.world.active?.find((e) => e.id === 'jobOpening');
  if (opening) {
    const jobId = state.flags?.openingJob ?? (day % 2 === 0 ? 'ductCrew' : 'clerk');
    if (!postings(state).some((p) => p.jobId === jobId)) addPosting(state, jobId, opening.untilH);
  }
  // A new sixday (Primday): high standing counts toward promotion.
  if (weekdayOfDay(day) === 0 && j.id) {
    if (j.standing >= J.promotion.standing) j.highStandingSixdays = (j.highStandingSixdays ?? 0) + 1;
    else j.highStandingSixdays = 0;
    const promotion = PROMOTIONS[j.id];
    if (promotion && j.highStandingSixdays >= J.promotion.sixdays) events.push(...promote(state, promotion));
  }
  return events;
}

/**
 * A promotion within the same family of posts (PROMOTIONS): same place, clock and shift, standing kept, the
 * count toward the next one restarts. Unlike hire() it does not push the first shift to tomorrow: today's shift is
 * worked in the new post. Returns events.
 */
export function promote(state, promotion = PROMOTIONS[state.job.id]) {
  const j = state.job;
  if (!promotion || !getJob(promotion.to)) return [];
  j.id = promotion.to;
  j.highStandingSixdays = 0;
  if (isClerkJob(j.id)) j.pass = true;
  return [{ type: 'job', kind: 'promoted', jobId: promotion.to }, log(state, promotion.line, 'good')];
}

/** Settle scheduled shifts that passed without a clock-in: absent (−35, or −10 with a sick chit) or excused. */
function settleMissed(state) {
  const j = state.job;
  const events = [];
  if (!j.id || j.shift) return events;
  const today = dayOf(state.t);
  for (let d = Math.max(j.lastShiftDay + 1, today - 6); d <= today; d++) {
    const sched = scheduleFor(state, d);
    if (!sched) {
      if (d < today) j.lastShiftDay = d;
      continue;
    }
    if (state.t <= sched.startH + J.standing.lateMaxHours) break;
    j.lastShiftDay = d;
    if (worksClosed(state) && d === today) {
      events.push(log(state, 'The works stayed shut. No shift, no pay, no mark against you.', 'plain'));
      continue;
    }
    const chit = j.sickChitDay === d;
    changeStanding(state, chit ? J.standing.absentWithChit : J.standing.absent);
    events.push({ type: 'shift', phase: 'missed' });
    const words = jobWords(j.id);
    events.push(log(state, chit
      ? `Absent, with a sick chit. ${cap(words.boss)} files it and frowns at the file.`
      : `Absent from your shift. Somebody else ${words.stand}, and ${words.boss} wrote your name in the book.`, 'warn'));
    events.push(...checkStanding(state));
    if (!j.id) break;
  }
  return events;
}

/** Lateness, absence, card times, end-of-shift pay, registration and promotion. Returns events. */
export function stepWork(state, hours) {
  const j = state.job;
  const events = [];

  const day = dayOf(state.t);
  if ((j.lastDay ?? day) !== day) {
    j.lastDay = day;
    events.push(...onNewDay(state, day));
  }

  const shift = j.shift;
  if (shift) {
    const covered = state.busy && state.busy.actionId === SHIFT_ACTION;
    if (!covered && !state.pendingCard) {
      // The shift's busy ended without completing it (a collapse, an escort): cut it short.
      events.push(...finishShift(state, { cut: true }));
    } else {
      shift.perfSum += performance(state) * hours;
      shift.perfHours += hours;
      if (shift.cardsDone < shift.cardsAt.length && state.t >= shift.cardsAt[shift.cardsDone] && !state.pendingCard) {
        shift.cardsDone++;
        const shiftPhase = shift.cardsDone === 1 ? 'mid' : 'late';
        const card = offer(state, 'shift', { jobId: shift.jobId, placeId: getJob(shift.jobId)?.placeId, shiftPhase });
        if (card) events.push({ type: 'card', cardId: card.id });
      }
    }
  }

  if (j.id) {
    events.push(...settleMissed(state));
    events.push(...checkStanding(state));
  } else {
    // Unemployed: registration lapses 10 a day; at 0, a vagrancy notice.
    j.registration = clamp(j.registration + (J.registration.perDay / 24) * hours, 0, 100);
    if (j.registration <= 0) events.push(...vagrancy(state));
  }
  return events;
}
