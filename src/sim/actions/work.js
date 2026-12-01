// Owner: P2. The time clock and the foreman, the Labor Exchange, day labour, the clerical course and exam,
// the Annex and the Kessendine permit (§5.7, §9.1).
import { register, ok, fail } from './registry.js';

// ok() fixes minutes at 0; took() leaves them undefined so the registry uses the def's own minutes (a timed action).
const took = (text, extra = {}) => ok(text, { minutes: undefined, ...extra });
import { JOBS as J, ECON, CLOTHING, GOALS } from '../../config.js';
import { PLACES } from '../../data/places.js';
import { VAT_JOBS, isClerkJob, sameJobFamily } from '../../data/jobs.js';
import { cr, clock, big } from '../../core/format.js';
import { chance } from '../../core/rng.js';
import { dayOf, sixdayOf, weekdayIndex, localHour, nextAt } from '../clock.js';
import { toTenths, earnTenths, garnishDetail, moneyEvent } from '../economy.js';
import { presentable } from '../clothing.js';
import { hasAddress, cellOpen } from '../housing.js';
import { npcsAt } from '../npcs.js';
import {
  getJob, canClockIn, clockIn, finishShift, labourDraw, runLabourDraw, postings, hire, examChance, interviewChance,
  scheduleFor, SHIFT_ACTION,
} from '../work.js';

const C = J.clerk;
const X = J.exchange;
const log = (state, text, kind = 'plain') => {
  state.log.push({ t: state.t, text, kind });
  return { type: 'log', text, kind };
};
const gaddHere = (state) => npcsAt('vatWorks', state.t).some((n) => n.npcId === 'gadd') || 'The foreman\'s desk is empty. Gadd keeps day hours.';
const localNow = (state, placeId) => localHour(state.t, PLACES[placeId]?.lightSchedule ?? 'ostrevane');

// --- The clock ------------------------------------------------------------------------------------
register({
  id: SHIFT_ACTION,
  label: (state) => {
    const job = getJob(state.job.id);
    const s = scheduleFor(state, dayOf(state.t));
    return job && s ? `Clock in · ${job.name} ${clock(s.startH)}–${clock(s.endH)}` : 'Clock in';
  },
  activity: 'shift',
  pose: 'work',
  visible: (state, ctx) => getJob(state.job.id)?.placeId === ctx.placeId || ctx.placeId === 'vatWorks',
  requires: (state, ctx) => canClockIn(state, ctx),
  detail: (state) => {
    const job = getJob(state.job.id);
    if (!job) return undefined;
    const s = scheduleFor(state, dayOf(state.t));
    const late = s && state.t - s.startH > J.standing.onTimeMinutes / 60 ? ' · late: standing −15' : '';
    return `${cr(toTenths(job.wageCr))} at the end${late}`;
  },
  start: (state, ctx) => clockIn(state, ctx),
  complete: (state) => finishShift(state),
});

const otWindow = (state) => state.job.lastShiftEndH != null && state.t - state.job.lastShiftEndH <= J.overtimeWindowMinutes / 60;

register({
  id: 'work:overtime',
  label: `Take overtime · a half shift`,
  minutes: J.overtime.hours * 60,
  activity: 'shift',
  pose: 'work',
  visible: (state) => VAT_JOBS.includes(state.job.id) && state.job.standing >= J.overtime.standing,
  requires: (state) => {
    if (state.job.shift) return 'Finish this shift first.';
    if (state.job.overtimeDay === dayOf(state.t)) return 'One overtime a day.';
    if (!otWindow(state)) return 'Overtime is offered at the end of your shift.';
    return true;
  },
  detail: () => `+${J.overtime.cr} cr · ${J.overtime.hours} h more on your feet`,
  start: (state) => {
    state.job.overtimeDay = dayOf(state.t);
    return took('Gadd nods once. You go back to your vat.', { label: 'Overtime', pose: { anchorId: 'vatStation', name: 'work' } });
  },
  complete: (state) => {
    const { net, parts } = garnishDetail(state, toTenths(J.overtime.cr));
    earnTenths(state, net, 'Overtime');
    const extra = parts.length ? ' (less what you owe)' : '';
    return [moneyEvent(net, 'Overtime'), log(state, `Overtime: ${cr(net)}${extra}. Your feet have opinions.`, 'plain')];
  },
});

// --- The foreman ----------------------------------------------------------------------------------
const A = ECON.debts.advance;
register({
  id: 'work:advance',
  label: (state) => `Ask for an advance · ${A.cr} cr`,
  minutes: J.advanceMinutes,
  activity: 'wait',
  visible: (state) => VAT_JOBS.includes(state.job.id),
  requires: (state) => {
    const here = gaddHere(state);
    if (here !== true) return here;
    if (state.job.advanceSixday === sixdayOf(state.t)) return 'One advance a sixday.';
    if ((state.debts.advance ?? 0) > 0) return 'You have not worked off the last one.';
    return true;
  },
  detail: (state) => (state.job.standing >= A.waiveStanding ? 'From your next wage · no fee' : `From your next wage + ${A.fee} cr fee`),
  start: () => took('Gadd opens the cash tin, and the ledger beside it.', { label: 'At the foreman\'s desk' }),
  complete: (state) => {
    const fee = state.job.standing >= A.waiveStanding ? 0 : A.fee;
    state.job.advanceSixday = sixdayOf(state.t);
    state.debts.advance = (state.debts.advance ?? 0) + toTenths(A.cr + fee);
    earnTenths(state, toTenths(A.cr), 'Foreman\'s advance');
    return [moneyEvent(toTenths(A.cr), 'Foreman\'s advance'), log(state, `${A.cr} cr now${fee ? `, ${A.cr + fee} off the next wage` : ', and no fee: "You\'re good for it."'}`, 'plain')];
  },
});

register({
  id: 'work:letter',
  label: 'Ask for a hiring letter',
  minutes: J.letterMinutes,
  activity: 'wait',
  visible: (state) => VAT_JOBS.includes(state.job.id) && !state.job.letter,
  requires: (state) => {
    const here = gaddHere(state);
    if (here !== true) return here;
    if (state.job.standing < J.letterStanding) return `Gadd writes letters for standing ${J.letterStanding} and up. You are at ${Math.round(state.job.standing)}.`;
    return true;
  },
  detail: () => 'For the Annex application',
  start: () => took('Gadd finds a pen that works on the third try.', { label: 'A letter' }),
  complete: (state) => {
    state.job.letter = true;
    return [{ type: 'job', kind: 'letter', jobId: state.job.id }, log(state, '"Reliable. Turns up." Two lines, signed, sealed with the works stamp. Gadd seems almost proud.', 'good')];
  },
});

// --- The Labor Exchange ---------------------------------------------------------------------------
register({
  id: 'exchange:report',
  label: 'Report to the Exchange',
  minutes: X.reportMinutes,
  activity: 'queue',
  pose: 'queue',
  visible: (state) => !state.job.id,
  requires: (state) => (state.job.reportedDay === dayOf(state.t) ? 'You have reported today.' : true),
  detail: (state) => `Registration ${Math.round(state.job.registration)} → ${Math.min(100, Math.round(state.job.registration + J.registration.report))}`,
  start: () => took('You take a number for the reporting window.', { label: 'Reporting' }),
  complete: (state) => {
    state.job.reportedDay = dayOf(state.t);
    state.job.registration = Math.min(100, state.job.registration + J.registration.report);
    return [log(state, 'A stamp in the Registry book: present, available, not a vagrant. For today.', 'plain')];
  },
});

register({
  id: 'exchange:register',
  label: 'Register with the Exchange',
  minutes: X.registerMinutes,
  activity: 'queue',
  pose: 'queue',
  visible: (state) => !state.job.id,
  requires: (state) => (state.job.registered === false ? true : `You are on the register (${Math.round(state.job.registration)}).`),
  detail: () => 'Restores the dole',
  start: () => took('Forms. A photograph. Your Tally card read twice.', { label: 'Registering' }),
  complete: (state) => {
    state.job.registered = true;
    return [log(state, 'Back on the Occupation Register. The dole window will see you again.', 'good')];
  },
});

function postingLines(state) {
  const live = postings(state);
  const lines = live.map((p) => `${p.label} · ${p.posts} post${p.posts > 1 ? 's' : ''} · ${big(p.applicants)} applicants`);
  if (!live.some((p) => p.jobId === 'clerk')) lines.push('Clerk, Kessendine Annex · apply at the Annex desk with a certificate and a letter · 2,906 applicants');
  lines.push(`Day labour, porterage · draws at ${J.dayLabour.drawHours.map((h) => clock(h)).join(' and ')}`);
  return lines;
}

register({
  id: 'exchange:postings',
  label: 'Read the postings',
  minutes: 0,
  detail: (state) => `${postings(state).length} posting${postings(state).length === 1 ? '' : 's'} on the board`,
  start: (state) => ok(postingLines(state).join(' · ')),
});

register({
  id: 'exchange:apply',
  label: (state, ctx) => {
    const p = postings(state).find((x) => x.id === ctx.postingId);
    return p ? `Apply: ${p.label}` : 'Apply for a posting';
  },
  minutes: X.applyMinutes,
  activity: 'queue',
  pose: 'queue',
  variants: (state, ctx) => {
    const list = postings(state).filter((p) => !sameJobFamily(p.jobId, state.job.id)); // not your own post, nor the one below it
    return list.length ? list.map((p) => ({ ...ctx, postingId: p.id })) : [ctx];
  },
  requires: (state, ctx) => {
    const p = postings(state).find((x) => x.id === ctx.postingId);
    if (!p) return 'Nothing on the board for you today.';
    if (!hasAddress(state)) return 'No address, no posting. Only day labour.';
    if (p.jobId === 'clerk') return 'Annex posts are applied for at the Annex desk.';
    if (p.requires && p.requires === 'certificate' && !state.job.certificate) return 'Needs the clerical certificate.';
    const last = state.job.appliedDay?.[p.id];
    if (last != null && dayOf(state.t) - last < X.applyRetryDays) return 'You applied today. They will not read you twice.';
    return true;
  },
  detail: (state, ctx) => {
    const p = postings(state).find((x) => x.id === ctx.postingId);
    if (!p) return undefined;
    const job = getJob(p.jobId);
    return `${cr(toTenths(job.wageCr))} a shift · ${big(p.applicants)} applicants`;
  },
  start: (state, ctx) => {
    const h = localNow(state, 'exchange');
    ctx.early = h >= C.earlyApplication.hours[0] && h < C.earlyApplication.hours[1];
    return took(ctx.early ? 'You are near the front. Imbry is at the window already, and nods.' : 'You join the applicants\' line.', { label: 'Applying' });
  },
  complete: (state, ctx) => {
    const p = postings(state).find((x) => x.id === ctx.postingId);
    if (!p) return [log(state, 'The posting is gone from the board by the time you reach the window.', 'warn')];
    (state.job.appliedDay ??= {})[p.id] = dayOf(state.t);
    const base = X.applyChance[p.jobId] ?? 0.4;
    const pChance = Math.min(0.95, base + (ctx.early ? C.earlyApplication.bonus : 0));
    if (!chance(state, pChance)) return [log(state, `"We will be in touch," says the window, to ${big(p.applicants)} people.`, 'plain')];
    p.posts -= 1;
    const events = hire(state, p.jobId);
    const job = getJob(p.jobId);
    const extra = job.requires?.garment ? ` Report in a ${job.requires.garment === 'ductCoverall' ? 'duct coverall' : 'uniform'}.` : '';
    events.push(log(state, `Hired: ${job.name}, starting tomorrow.${extra}`, 'good'));
    return events;
  },
});

register({
  id: 'exchange:dayLabour',
  label: (state) => {
    const d = labourDraw(state);
    return typeof d === 'string' ? 'Day-labour draw' : `Day-labour draw at ${clock(d.drawH)}`;
  },
  minutes: (state) => {
    const d = labourDraw(state);
    return typeof d === 'string' ? 0 : Math.max(1, Math.round((d.drawH - state.t) * 60));
  },
  activity: 'queue',
  pose: 'queue',
  // The porter yard's drum keeps its own hours (labourDraw: names go in from 05:00 for the 06:00 draw),
  // not the Exchange windows' 06:00–18:00.
  ignoreHours: true,
  noQueueCards: true, // a lottery, not a line: no clerk's shutter, no places for sale, no moving the draw
  requires: (state) => {
    if (state.job.shift) return 'You are on shift.';
    const d = labourDraw(state);
    if (typeof d === 'string') return d;
    if (state.job.labourDay === dayOf(state.t) && state.job.labourDrawH === d.drawH) return 'Your name is already in.';
    return true;
  },
  detail: (state) => `${hasAddress(state) ? Math.round(J.dayLabour.housedChance * 100) : Math.round(J.dayLabour.chance * 100)}% · ${J.dayLabour.hours} h · ${J.dayLabour.payCr} cr cash`,
  start: (state, ctx) => {
    const d = labourDraw(state);
    Object.assign(ctx, { draw: d });
    state.job.labourDay = dayOf(state.t);
    state.job.labourDrawH = d.drawH;
    return took('You put your name in the drum with everyone else\'s.', { label: 'Waiting on the draw' });
  },
  complete: (state, ctx) => {
    const r = runLabourDraw(state, ctx.draw);
    return r.events;
  },
});

const SP = ECON;
register({
  id: 'exchange:sponsor',
  refundOnAbandon: true, // paid up front, given at completion
  label: (state, ctx) => (ctx.kind === 'permit' ? `Buy the Upperside permit · ${SP.uppersidePermit} cr` : 'Ask for a sponsor stamp'),
  costCr: (state, ctx) => (ctx.kind === 'permit' ? SP.uppersidePermit : 0),
  minutes: X.sponsorMinutes,
  activity: 'queue',
  variants: (state, ctx) => [{ ...ctx, kind: 'stamp' }, { ...ctx, kind: 'permit' }],
  visible: (state) => state.credits >= toTenths(GOALS.uppersideRevealCr) || state.permits.sponsor || state.permits.upperside,
  requires: (state, ctx) => {
    if (ctx.kind === 'permit') {
      if (state.permits.upperside) return 'You hold the permit.';
      if (!state.permits.sponsor) return 'The permit office wants an Exchange sponsor stamp first.';
      return true;
    }
    if (state.permits.sponsor) return 'Stamped already.';
    if (!state.job.id || state.job.standing < SP.sponsorStanding) return `A sponsor stamp needs a post and standing ${SP.sponsorStanding}.`;
    return true;
  },
  detail: (state, ctx) => (ctx.kind === 'permit' ? 'Two hours on the dome skin, through the Overlook hatch' : 'Free, with a post and good standing'),
  start: (state, ctx) => took(ctx.kind === 'permit' ? 'A long form about weather, liability and next of kin.' : 'Imbry reads your record and reaches for the stamp.', { label: 'At the Exchange' }),
  complete: (state, ctx) => {
    if (ctx.kind === 'permit') {
      state.permits.upperside = true;
      return [log(state, 'An Upperside permit: a stiff card with a hole punched for the date. You keep touching your pocket.', 'good')];
    }
    state.permits.sponsor = true;
    return [log(state, 'Sponsored: the Exchange vouches that you will come back down.', 'good')];
  },
});

// --- The clerical course --------------------------------------------------------------------------
const classTodayOk = (state) => {
  const h = localNow(state, 'exchange');
  const wd = weekdayIndex(state.t);
  if (!C.classWeekdays.includes(wd)) return 'Classes are Duoday, Quartday and Restday, 18:00–20:00.';
  if (h < C.classHours[0]) return `Class starts at ${clock(C.classHours[0])}.`;
  if (h > C.classHours[0] + J.classJoinLateMinutes / 60) return 'Too late to join tonight\'s class.';
  return true;
};

register({
  id: 'class:attend',
  restful: false, // seated, but awake and working: the ordinary awake drain on sleep
  refundOnAbandon: true, // paid up front, given at completion
  label: (state) => `Clerical class ${Math.min(C.classes, state.job.classes + 1)} of ${C.classes}`,
  costCr: C.classCr,
  ignoreHours: true, // the Exchange window shuts at 18:00; the classroom upstairs opens then
  minutes: (state) => {
    const end = Math.floor(state.t / 24) * 24 + C.classHours[1];
    return Math.max(30, Math.round((end - state.t) * 60));
  },
  activity: 'sit',
  pose: 'sit',
  visible: (state) => state.job.classes < C.classes && !state.job.certificate,
  requires: (state) => {
    if (state.job.classDay === dayOf(state.t)) return 'One class a night.';
    return classTodayOk(state);
  },
  detail: () => 'Forms, filing, the Imperial hand · then study at your terminal',
  start: () => took('Twenty-two of you at narrow desks, copying a ledger page in the Imperial hand.', { label: 'Clerical class' }),
  complete: (state) => {
    state.job.classes += 1;
    state.job.classDay = dayOf(state.t);
    const done = state.job.classes >= C.classes;
    return [log(state, done
      ? 'The course is done. The exam is Restday at 10:00, and Imbry says presentable means presentable.'
      : `Class ${state.job.classes} of ${C.classes}. Your hand aches in a new place.`, done ? 'good' : 'plain')];
  },
});

register({
  id: 'study',
  restful: false, // seated, but awake and working: the ordinary awake drain on sleep
  label: 'Study for the exam',
  minutes: C.studyHours * 60,
  activity: 'sit',
  pose: 'sit',
  visible: (state) => state.job.classes >= 1 && !state.job.certificate,
  requires: (state, ctx) => {
    if (ctx.placeId !== state.housing.home || !cellOpen(state)) return 'At your own terminal.';
    return true;
  },
  detail: (state) => `Pass chance ${Math.round(examChance(state) * 100)}% → ${Math.round(Math.min(C.exam.maxPass, examChance(state) + C.exam.perStudy) * 100)}%`,
  start: () => took('Practice forms on the terminal, one after another, until they blur.', { label: 'Studying' }),
  complete: (state) => {
    const counts = examChance(state) < C.exam.maxPass;
    state.job.studies += 1;
    return [log(state, counts ? `An hour of forms. Pass chance ${Math.round(examChance(state) * 100)}%.` : 'You know this now. More would only be nerves.', 'plain')];
  },
});

register({
  id: 'exam:sit',
  restful: false, // seated, but awake and working: the ordinary awake drain on sleep
  refundOnAbandon: true, // paid up front, given at completion
  label: 'Sit the clerical exam',
  costCr: C.exam.costCr,
  minutes: (state) => {
    const end = Math.floor(state.t / 24) * 24 + C.exam.hour + 2;
    return Math.max(60, Math.round((end - state.t) * 60));
  },
  activity: 'sit',
  pose: 'sit',
  visible: (state) => state.job.classes >= C.classes && !state.job.certificate,
  requires: (state) => {
    const wd = weekdayIndex(state.t);
    const h = localNow(state, 'exchange');
    if (wd !== C.exam.weekday || h < J.examWindow[0] || h > J.examWindow[1]) {
      const next = nextAt(state.t, C.exam.hour, C.exam.weekday);
      return `The exam sits Restday at ${clock(C.exam.hour)} (next: day ${dayOf(next)}).`;
    }
    const failed = state.job.examFailedDay;
    if (failed != null && dayOf(state.t) - failed < C.exam.retakeDays) return 'You may retake after a sixday.';
    const p = Math.round(presentable(state, 'exchange'));
    if (p < C.exam.presentable) return `Imbry looks at your collar. Presentable ${p}; ${C.exam.presentable} required.`;
    if (state.needs.sleep < C.exam.sleep) return 'You can barely keep your eyes on the page. Rest first.';
    return true;
  },
  detail: (state) => `Pass chance ${Math.round(examChance(state) * 100)}%`,
  start: () => took('Pens are handed out, and counted.', { label: 'The clerical exam' }),
  complete: (state) => {
    if (chance(state, examChance(state))) {
      state.job.certificate = true;
      return [{ type: 'job', kind: 'certificate', jobId: state.job.id }, log(state, 'Passed. A certificate with a ribbon of real cloth, and your name spelled right.', 'good')];
    }
    state.job.examFailedDay = dayOf(state.t);
    return [log(state, 'Not this time. Imbry tells you the mark, and that most pass on the second sitting.', 'warn')];
  },
});

// --- The Annex and the permit ---------------------------------------------------------------------
register({
  id: 'annex:apply',
  label: 'Apply for a clerk\'s post',
  minutes: J.interviewMinutes,
  activity: 'wait',
  visible: (state) => !isClerkJob(state.job.id),
  requires: (state) => {
    if (!state.job.certificate) return 'The desk wants a clerical certificate.';
    if (!state.job.letter) return 'The desk wants a hiring letter from your foreman.';
    const p = Math.round(presentable(state, 'kessendine'));
    if (p < CLOTHING.thresholds.interview) return `Presentable ${p} by Kessendine eyes; ${CLOTHING.thresholds.interview} required.`;
    const failed = state.job.annexFailedDay;
    if (failed != null && dayOf(state.t) - failed < J.annexRetryDays) return 'They will see you again in a day or two.';
    return true;
  },
  detail: (state) => `Interview · ${Math.round(interviewChance(state) * 100)}% · ${cr(toTenths(getJob('clerk').wageCr))} a shift`,
  start: () => took('A woman with ink on her cuff takes your certificate and your letter into a back room.', { label: 'The interview' }),
  complete: (state) => {
    if (!chance(state, interviewChance(state))) {
      state.job.annexFailedDay = dayOf(state.t);
      return [log(state, '"Not this intake." She returns your papers in a clean folder, which is something.', 'warn')];
    }
    const events = hire(state, 'clerk');
    events.push(log(state, 'Hired: clerk, Kessendine Records Annex. An employee pass with your face on it. Shift 08:00 Kessendine, which is 05:00 at home.', 'good'));
    return events;
  },
});

register({
  id: 'permit:kessendine',
  label: (state) => `Kessendine day permit${state.job.pass ? ' (employee pass)' : ''}`,
  costCr: (state) => (state.job.pass ? ECON.kessendinePermitPass : ECON.kessendinePermit),
  requires: (state) => (state.permits.kessendineDay === dayOf(state.t) ? 'You have today\'s permit.' : true),
  detail: () => 'Valid until midnight, Ostrevane time',
  start: (state) => {
    state.permits.kessendineDay = dayOf(state.t);
    return ok('A paper slip, stamped with today\'s date, and a look that lasts a second too long.', { sound: 'coin' });
  },
});
