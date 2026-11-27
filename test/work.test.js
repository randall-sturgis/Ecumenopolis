// P2: jobs, shifts, lateness, absence, pay, standing, dismissal, the Exchange and the clerical path (§5.7, §9.1).
import { describe, it, expect } from 'vitest';
import { createState, perform, advance } from '../src/sim/index.js';
import {
  clockIn, finishShift, stepWork, performance, scheduleFor, hire, dismiss, doleEligible, examChance, interviewChance,
  labourDraw, runLabourDraw, addPosting, postings, SHIFT_ACTION,
} from '../src/sim/work.js';
import { JOBS as J } from '../src/config.js';

const fresh = (seed = 3) => {
  const s = createState({ seed });
  // Keep the body out of it: these tests are about the job.
  Object.assign(s.needs, { air: 80, water: 80, food: 80, sleep: 90, health: 90 });
  return s;
};
const atWorks = (s, t) => {
  s.location = { placeId: 'vatWorks', entryId: 'fromJunction' };
  s.t = t;
};
const ctx = { placeId: 'vatWorks', hotspotId: 'timeClock' };

/** Run the busy (the shift) to its end, answering any card with its last choice. */
function finish(s) {
  const events = [];
  let guard = 0;
  while ((s.busy || s.pendingCard) && guard++ < 500) {
    if (s.pendingCard) {
      s.pendingCard = null;
      continue;
    }
    events.push(...advance(s, Math.min(0.5, s.busy.untilH - s.t + 1e-6), {}));
  }
  return events;
}

describe('the vat shift', () => {
  it('schedules Dawn 06:30–14:30, Primday to Quinday', () => {
    const s = fresh();
    expect(scheduleFor(s, 1)).toEqual({ startH: 6.5, endH: 14.5 });
    expect(scheduleFor(s, 5)).toEqual({ startH: 4 * 24 + 6.5, endH: 4 * 24 + 14.5 });
    expect(scheduleFor(s, 6)).toBe(null); // Restday
  });

  it('pays 40 at the end of an on-time shift and raises standing', () => {
    const s = fresh();
    atWorks(s, 6.4);
    const r = perform(s, SHIFT_ACTION, ctx);
    expect(r.ok).toBe(true);
    expect(r.busy).toBe(true);
    expect(s.busy.activity).toBe('shift');
    expect(s.busy.untilH).toBe(14.5);
    expect(s.job.shift).not.toBe(null);
    const events = finish(s);
    const end = events.find((e) => e.type === 'shift' && e.phase === 'end');
    expect(end).toBeTruthy();
    expect(s.job.shift).toBe(null);
    const wage = s.ledger.find((l) => /Wage/.test(l.reason));
    expect(wage.delta).toBe(end.pay);
    expect(end.pay === 400 || end.pay === 360).toBe(true);
    expect(s.stats.shifts).toBe(1);
    // Soiled: about −20 clean, −4 wear over the shift.
    const g = s.garments.find((x) => x.where === 'worn');
    expect(g.clean).toBeLessThan(55 - 15);
    expect(g.wear).toBeLessThan(60 - 3);
  });

  it('docks 10% for low performance or shabby clothes (not both)', () => {
    const s = fresh();
    atWorks(s, 6.5);
    clockIn(s, ctx);
    s.job.shift.perfSum = 0.5;
    s.job.shift.perfHours = 1;
    s.job.shift.presentableIn = 20;
    s.t = 14.5;
    const ev = finishShift(s);
    expect(ev.find((e) => e.type === 'shift').pay).toBe(360);
    // standing: on time but perf < 0.6 → −5, and the foreman's −3 for the clothes
    expect(s.job.standing).toBe(50 - 5 - 3);
  });

  it('takes 15 standing for a late clock-in, and refuses after 2 hours', () => {
    const s = fresh();
    atWorks(s, 7.0);
    const r = clockIn(s, ctx);
    expect(r.ok).toBe(true);
    expect(s.job.standing).toBe(35);
    expect(r.events.some((e) => e.type === 'shift' && e.phase === 'late')).toBe(true);
    const t2 = fresh();
    atWorks(t2, 8.6);
    expect(clockIn(t2, ctx).ok).toBe(false);
  });

  it('Tobin covers one late arrival a sixday at regard 40', () => {
    const s = fresh();
    s.npcs.tobin.regard = 45;
    atWorks(s, 7.0);
    clockIn(s, ctx);
    expect(s.job.standing).toBe(50);
    expect(s.job.shift.late).toBe(false);
  });

  it('marks an absence (−35), or −10 with a sick chit, once the 2-hour window passes', () => {
    const s = fresh();
    s.t = 8.4;
    stepWork(s, 0.1);
    expect(s.job.standing).toBe(50);
    s.t = 8.6;
    const ev = stepWork(s, 0.1);
    expect(ev.some((e) => e.type === 'shift' && e.phase === 'missed')).toBe(true);
    expect(s.job.standing).toBe(15);
    s.t = 24 + 8.6;
    s.job.sickChitDay = 2;
    stepWork(s, 0.1);
    expect(s.job.standing).toBe(5);
  });

  it('dismisses at standing 0, and registration starts at 60', () => {
    const s = fresh();
    s.job.standing = 20;
    s.t = 8.6;
    const ev = stepWork(s, 0.1);
    expect(ev.some((e) => e.type === 'job' && e.kind === 'dismissed')).toBe(true);
    expect(s.job.id).toBe(null);
    expect(s.job.registration).toBe(60);
    expect(s.needs.employment).toBeDefined();
  });

  it('warns once below 15', () => {
    const s = fresh();
    s.job.standing = 30;
    s.t = 8.6;
    const ev = stepWork(s, 0.1); // 30 − 35 hits 0: straight to dismissal, no warning
    expect(ev.some((e) => e.type === 'job' && e.kind === 'dismissed')).toBe(true);
    const t = fresh();
    t.job.standing = 48;
    t.t = 8.6;
    const ev2 = stepWork(t, 0.1);
    expect(t.job.standing).toBe(13);
    expect(ev2.some((e) => e.type === 'job' && e.kind === 'warning')).toBe(true);
  });

  it('does not count the shift when the works are closed', () => {
    const s = fresh();
    s.world.mods.works = 'closed';
    atWorks(s, 6.4);
    expect(clockIn(s, ctx).ok).toBe(false);
    s.t = 8.6;
    stepWork(s, 0.1);
    expect(s.job.standing).toBe(50);
  });

  it('garnishes the advance and hospital debt from the wage', () => {
    const s = fresh();
    s.debts.advance = 220;
    s.debts.hospital = 600;
    atWorks(s, 6.5);
    clockIn(s, ctx);
    s.t = 14.5;
    const ev = finishShift(s);
    const pay = ev.find((e) => e.type === 'shift').pay;
    expect(pay).toBe(400 - 220 - 100);
    expect(s.debts.advance).toBe(0);
    expect(s.debts.hospital).toBe(500);
  });

  it('performance loses 0.15 for each neglected need, down to 0.3', () => {
    const s = fresh();
    expect(performance(s)).toBe(1);
    s.needs.water = 20;
    s.needs.sleep = 20;
    expect(performance(s)).toBeCloseTo(0.7);
    Object.assign(s.needs, { air: 10, food: 10, health: 10 });
    s.body.conditions.push({ id: 'gutFever', sinceH: 0, untilH: 99, treated: false });
    expect(performance(s)).toBe(0.3);
  });
});

describe('the foreman', () => {
  it('advance: 20 now, 22 from the next wage, once a sixday', () => {
    const s = fresh();
    atWorks(s, 15);
    const r = perform(s, 'work:advance', { placeId: 'vatWorks', hotspotId: 'foreman' });
    if (!r.ok) {
      // Gadd keeps day hours on weekdays; 15:00 may be past his schedule in npcs data.
      s.t = 10;
      expect(perform(s, 'work:advance', { placeId: 'vatWorks', hotspotId: 'foreman' }).ok).toBe(true);
    }
    advance(s, 0.2, {});
    expect(s.debts.advance).toBe(220);
    expect(s.credits).toBe(540);
    advance(s, 0.2, {});
    expect(perform(s, 'work:advance', { placeId: 'vatWorks', hotspotId: 'foreman' }).ok).toBe(false);
  });

  it('writes a hiring letter at standing ≥ 60', () => {
    const s = fresh();
    atWorks(s, 10);
    expect(perform(s, 'work:letter', { placeId: 'vatWorks', hotspotId: 'foreman' }).ok).toBe(false);
    s.job.standing = 60;
    expect(perform(s, 'work:letter', { placeId: 'vatWorks', hotspotId: 'foreman' }).ok).toBe(true);
    advance(s, 0.5, {});
    expect(s.job.letter).toBe(true);
  });

  it('offers overtime at standing 80, at the end of the shift', () => {
    const s = fresh();
    s.job.standing = 85;
    atWorks(s, 6.5);
    clockIn(s, ctx);
    s.busy = null;
    s.t = 14.5;
    finishShift(s);
    const r = perform(s, 'work:overtime', ctx);
    expect(r.ok).toBe(true);
    const before = s.credits;
    finish(s);
    expect(s.credits - before).toBe(180);
  });

  it('promotes to lead tender after 3 sixdays at ≥ 80', () => {
    const s = fresh();
    s.job.standing = 90;
    s.job.highStandingSixdays = 2;
    s.job.lastDay = 6;
    s.job.lastShiftDay = 7;
    s.t = 6 * 24 + 0.05; // day 7, Primday
    const ev = stepWork(s, 0.05);
    expect(ev.some((e) => e.type === 'job' && e.kind === 'promoted')).toBe(true);
    expect(s.job.id).toBe('leadTender');
  });
});

describe('unemployment and the Exchange', () => {
  it('registration lapses 10 a day; reporting gives 40; at 0 a vagrancy notice', () => {
    const s = fresh();
    dismiss(s);
    expect(s.job.registration).toBe(60);
    stepWork(s, 24);
    expect(s.job.registration).toBeCloseTo(50);
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 10;
    expect(perform(s, 'exchange:report', { placeId: 'exchange', hotspotId: 'laborExchange' }).ok).toBe(true);
    advance(s, 0.5, {});
    expect(s.job.registration).toBeGreaterThan(85);
    expect(perform(s, 'exchange:report', { placeId: 'exchange', hotspotId: 'laborExchange' }).ok).toBe(false);
    s.job.registration = 0.01;
    s.credits = 340;
    stepWork(s, 0.1);
    expect(s.job.registration).toBe(30);
    expect(s.credits).toBe(140);
    expect(doleEligible(s)).not.toBe(true);
  });

  it('the dole is for the low-paid and the unemployed', () => {
    const s = fresh();
    expect(doleEligible(s)).toBe(true);
    hire(s, 'clerk');
    expect(doleEligible(s)).not.toBe(true);
    dismiss(s);
    expect(doleEligible(s)).toBe(true);
  });

  it('runs a day-labour draw and pays 30 cash', () => {
    const s = fresh(9);
    s.t = 5.5;
    const draw = labourDraw(s);
    expect(draw.drawH).toBe(6);
    expect(draw.startH).toBe(7);
    let picked = false;
    for (let seed = 1; seed < 40 && !picked; seed++) {
      const t = fresh(seed);
      t.t = 6;
      const r = runLabourDraw(t, draw);
      if (r.picked) {
        picked = true;
        expect(t.busy.activity).toBe('shift');
        const before = t.credits;
        finish(t);
        expect(t.credits - before).toBeGreaterThanOrEqual(270);
      }
    }
    expect(picked).toBe(true);
  });

  it('applies for a posting with an address only', () => {
    const s = fresh();
    addPosting(s, 'ductCrew');
    expect(postings(s).length).toBe(1);
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 10;
    const r = perform(s, 'exchange:apply', { placeId: 'exchange', hotspotId: 'laborExchange', postingId: 'ductCrewPosting' });
    expect(r.ok).toBe(true);
    s.housing.status = 'lockedOut';
    advance(s, 1, {});
    s.job.appliedDay = {};
    expect(perform(s, 'exchange:apply', { placeId: 'exchange', hotspotId: 'laborExchange', postingId: 'ductCrewPosting' }).ok).toBe(false);
  });
});

describe('the clerical path', () => {
  it('class, study, exam, letter, Annex, permit', () => {
    const s = fresh();
    s.credits = 3000;
    // Duoday 18:00 class at the Exchange.
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 24 + 18;
    const c = perform(s, 'class:attend', { placeId: 'exchange', hotspotId: 'laborExchange' });
    expect(c.ok).toBe(true);
    advance(s, 2.1, {});
    expect(s.job.classes).toBe(1);
    // Not on a Triday.
    s.t = 2 * 24 + 18;
    expect(perform(s, 'class:attend', { placeId: 'exchange', hotspotId: 'laborExchange' }).ok).toBe(false);
    s.job.classes = 3;
    // Study at the cell terminal.
    s.location = { placeId: 'cell', entryId: 'start' };
    expect(perform(s, 'study', { placeId: 'cell', hotspotId: 'terminal' }).ok).toBe(true);
    advance(s, 1.05, {});
    expect(s.job.studies).toBe(1);
    expect(examChance(s)).toBeCloseTo(0.7);
    s.job.studies = 5;
    expect(examChance(s)).toBe(0.9);
    // The exam: Restday 10:00, presentable ≥ 70, sleep ≥ 50.
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 5 * 24 + 9.8;
    const g = s.garments.find((x) => x.where === 'worn');
    g.clean = 50;
    expect(perform(s, 'exam:sit', { placeId: 'exchange', hotspotId: 'laborExchange' }).ok).toBe(false);
    g.clean = 100;
    g.wear = 80;
    s.needs.sleep = 90;
    expect(perform(s, 'exam:sit', { placeId: 'exchange', hotspotId: 'laborExchange' }).ok).toBe(true);
    s.job.studies = 100; // force the pass chance to its cap; the roll may still fail
    advance(s, 2.5, {});
    expect(s.job.certificate || s.job.examFailedDay === 6).toBe(true);
    // The Annex.
    s.job.certificate = true;
    s.job.letter = true;
    s.location = { placeId: 'kessendine', entryId: 'fromGate' };
    s.t = 6 * 24 + 9;
    expect(perform(s, 'annex:apply', { placeId: 'kessendine', hotspotId: 'annexDesk' }).ok).toBe(false); // greys are not a suit
    s.garments.push({ uid: 'gs', id: 'collarSuit', clean: 100, wear: 100, wetUntilH: 0, where: 'carried' });
    g.where = 'carried';
    s.garments.find((x) => x.uid === 'gs').where = 'worn';
    expect(interviewChance(s)).toBeCloseTo(0.7);
    expect(perform(s, 'annex:apply', { placeId: 'kessendine', hotspotId: 'annexDesk' }).ok).toBe(true);
    advance(s, 1, {});
    expect(s.job.id === 'clerk' || s.job.annexFailedDay === 7).toBe(true);
  });

  it('the clerk checks presentable ≥ 70 at every clock-in and pays 70', () => {
    const s = fresh();
    hire(s, 'clerk');
    s.job.lastShiftDay = 0;
    expect(s.job.pass).toBe(true);
    s.location = { placeId: 'kessendine', entryId: 'fromGate' };
    s.t = 4.9;
    const kctx = { placeId: 'kessendine', hotspotId: 'annexDesk' };
    expect(clockIn(s, kctx).ok).toBe(false); // work greys in Kessendine
    s.garments.find((x) => x.where === 'worn').where = 'carried';
    s.garments.push({ uid: 'gs', id: 'collarSuit', clean: 100, wear: 100, wetUntilH: 0, where: 'worn' });
    expect(clockIn(s, kctx).ok).toBe(true);
    s.t = 13;
    const ev = finishShift(s);
    expect(ev.find((e) => e.type === 'shift').pay).toBe(700);
  });

  it('sells the Kessendine permit for 8, or 3 with the pass', () => {
    const s = fresh();
    s.location = { placeId: 'kessGate', entryId: 'fromJunction' };
    s.t = 10;
    const kctx = { placeId: 'kessGate', hotspotId: 'permitBooth' };
    expect(perform(s, 'permit:kessendine', kctx).ok).toBe(true);
    expect(s.credits).toBe(260);
    expect(perform(s, 'permit:kessendine', kctx).ok).toBe(false);
    s.job.pass = true;
    s.t = 34;
    expect(perform(s, 'permit:kessendine', kctx).ok).toBe(true);
    expect(s.credits).toBe(230);
  });

  it('pass and interview odds follow config', () => {
    const s = fresh();
    expect(examChance(s)).toBe(J.clerk.exam.basePass);
    s.npcs.imbry.regard = 45;
    expect(interviewChance(s)).toBeCloseTo(0.8);
  });
});
