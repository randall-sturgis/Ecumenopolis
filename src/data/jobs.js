// Jobs and Exchange postings (§5.7). Owner: P2 — stub from skeleton (final shapes).
// JobDef: { id, name, placeId, clockHotspot, shift: { start, end, days }, wageCr, soil: { clean, wear },
//   requires: { garment?, presentable? }, standingStart, cash?, words: { boss, stand } (for the job's own log lines) }
// Shift hours are Ostrevane time; days are weekday indices (0 Primday … 5 Restday).
import { JOBS as J, TIME } from '../config.js';

const WEEKDAYS = [0, 1, 2, 3, 4];
const ALL_DAYS = [0, 1, 2, 3, 4, 5];

export const JOBS = {
  vatTender: {
    words: { boss: 'the foreman', stand: 'stood at your vat' },
    id: 'vatTender', name: 'Vat tender', placeId: 'vatWorks', clockHotspot: 'timeClock',
    shift: { start: TIME.shifts.dawn[0], end: TIME.shifts.dawn[1], days: WEEKDAYS },
    wageCr: J.wages.vatTender, soil: J.soil.vat, requires: {}, standingStart: J.standingStart, soilKind: 'vat',
  },
  leadTender: {
    words: { boss: 'the foreman', stand: 'stood at your vat' },
    id: 'leadTender', name: 'Lead tender', placeId: 'vatWorks', clockHotspot: 'timeClock',
    shift: { start: TIME.shifts.dawn[0], end: TIME.shifts.dawn[1], days: WEEKDAYS },
    wageCr: J.wages.leadTender, soil: J.soil.vat, requires: {}, standingStart: J.standingStart, soilKind: 'vat',
  },
  ductCrew: {
    words: { boss: 'Crew Chief Dask', stand: 'took your place on the catwalk' },
    id: 'ductCrew', name: 'Duct crew', placeId: 'sump', clockHotspot: 'crewClock',
    shift: { start: TIME.shifts.swing[0], end: TIME.shifts.swing[1], days: WEEKDAYS },
    wageCr: J.wages.ductCrew, soil: J.soil.duct, requires: { garment: 'ductCoverall' }, standingStart: J.standingStart, soilKind: 'duct',
  },
  clerk: {
    words: { boss: 'the supervisor', stand: 'sat at your desk' },
    id: 'clerk', name: 'Clerk, Kessendine Records Annex', placeId: 'kessendine', clockHotspot: 'annexDesk',
    shift: { start: TIME.shifts.clerk[0], end: TIME.shifts.clerk[1], days: WEEKDAYS },
    wageCr: J.wages.clerk, soil: J.soil.clerk, requires: { presentable: J.clerk.presentable }, standingStart: J.standingStart, soilKind: 'clerk',
  },
  seniorClerk: {
    words: { boss: 'the supervisor', stand: 'sat at your desk' },
    id: 'seniorClerk', name: 'Senior clerk, Kessendine Records Annex', placeId: 'kessendine', clockHotspot: 'annexDesk',
    shift: { start: TIME.shifts.clerk[0], end: TIME.shifts.clerk[1], days: WEEKDAYS },
    wageCr: J.wages.seniorClerk, soil: J.soil.clerk, requires: { presentable: J.seniorClerk.presentable }, standingStart: J.standingStart, soilKind: 'clerk',
  },
  dayLabour: {
    words: { boss: 'the yard boss', stand: 'carried your crates' },
    id: 'dayLabour', name: 'Day labour, porterage', placeId: 'exchange', clockHotspot: 'porterYard',
    shift: { start: TIME.dayLabourShifts[0][0], end: TIME.dayLabourShifts[0][1], days: ALL_DAYS, alt: TIME.dayLabourShifts[1] },
    wageCr: J.wages.dayLabour, soil: J.soil.dayLabour, requires: {}, standingStart: 0, soilKind: 'dayLabour', cash: true,
  },
};

// Families of posts: a promotion keeps you in the family, so everything meant for a vat tender (Gadd, Tobin,
// the foreman's overtime, the vat cards) or for a clerk (the pass, the Annex desk, the clerks' cards, the sister's
// letter) asks these lists, never a single id.
export const VAT_JOBS = ['vatTender', 'leadTender'];
export const CLERK_JOBS = ['clerk', 'seniorClerk'];
export const isVatJob = (jobId) => VAT_JOBS.includes(jobId);
export const isClerkJob = (jobId) => CLERK_JOBS.includes(jobId);
/** Are two posts in the same family (the same post, or one a promotion of the other)? */
export const sameJobFamily = (a, b) => a === b || (isVatJob(a) && isVatJob(b)) || (isClerkJob(a) && isClerkJob(b));

// Promotions (work.js onNewDay): after J.promotion.sixdays Primdays running at standing ≥ J.promotion.standing,
// `from` becomes `to`, standing kept, and the line is logged in the voice of the place.
export const PROMOTIONS = {
  vatTender: { to: 'leadTender', line: 'Lead tender. Gadd tells you at the clock, as if it were a weather report. Six more a shift.' },
  clerk: {
    to: 'seniorClerk',
    line: 'Senior clerk. The supervisor tells you at the desk, between two files, and goes back to the second. Ten more a shift, a stamp with your own number on it, and the window seat nobody else wanted.',
  },
};

// Posting templates that the jobOpening event and the Exchange board draw on.
// Posting: { id, jobId, label, posts, applicants, requires? }
export const POSTINGS = [
  { id: 'ductCrewPosting', jobId: 'ductCrew', label: 'Duct crew, Sump Deck −104 · Swing', posts: 2, applicants: 311 },
  { id: 'annexClerkPosting', jobId: 'clerk', label: 'Clerk, Kessendine Annex', posts: 1, applicants: 2906, requires: 'certificate' },
];

export function jobDef(id) {
  return JOBS[id] ?? null;
}
