// P3: things on my mind (§9.1) and the endings (§9.3).
import { describe, it, expect } from 'vitest';
import { createState, select } from '../src/sim/index.js';
import { ARCS, hints, evaluate, checkEnding, endingWarnings, arcList } from '../src/sim/goals.js';
import { HINTS, ARC_TEXT, ARC_DONE, ENDINGS, INTRO_CARDS } from '../src/data/text.js';
import { HEALTH, GOALS } from '../src/config.js';

/** Step evaluate() through time without the rest of the sim. */
function walk(s, toT, step = 0.1) {
  const events = [];
  evaluate(s);
  while (s.t < toT - 1e-9) {
    s.t = Math.min(toT, s.t + step);
    events.push(...evaluate(s));
  }
  return events;
}

describe('arcs', () => {
  it('lists the ten ambitions, with text and a done card for each', () => {
    expect(ARCS).toHaveLength(10);
    for (const arc of ARCS) {
      expect(ARC_TEXT[arc.id], arc.id).toBeTruthy();
      expect(ARC_DONE[arc.id], arc.id).toBeTruthy();
      expect(arc.stepLabels.length, arc.id).toBe(arc.steps);
    }
    expect(ARCS.find((a) => a.id === 'upperside').hidden).toBe(true);
  });

  it('shows the opening hints and lets them go', () => {
    const s = createState({ seed: 1 });
    expect(hints(s)).toEqual(HINTS);
    s.needs.water = 90;
    s.inventory.items.cartridge = 1;
    s.stats.shifts = 1;
    s.housing.paidUntilH += 144;
    expect(hints(s)).toEqual([]);
    s.t = GOALS.hintDays * 24 + 1;
    expect(hints(s)).toEqual([]);
  });

  it('counts rent paid on time, Restday after Restday', () => {
    const s = createState({ seed: 1 });
    for (let k = 0; k < 4; k++) {
      s.housing.paidUntilH = 132 + 144 * (k + 1);
      walk(s, 132 + 144 * k + 0.5);
      expect(s.goals.keepTheDoor.progress).toBe(k + 1);
    }
    expect(s.goals.keepTheDoor.done).toBe(true);
    expect(s.world.cardQueue.some((q) => q.cardId === 'goal:keepTheDoor') || s.pendingCard?.cardId === 'goal:keepTheDoor').toBe(true);
  });

  it('breaks the rent streak on a late Restday', () => {
    const s = createState({ seed: 1 });
    s.housing.paidUntilH = 276;
    walk(s, 132.5);
    expect(s.goals.keepTheDoor.progress).toBe(1);
    walk(s, 276.5); // paidUntilH not moved: late
    expect(s.goals.keepTheDoor.progress).toBe(0);
  });

  it('marks the sky seen, three friends known, and something put by', () => {
    const s = createState({ seed: 1 });
    s.location = { placeId: 'overlook', entryId: 'fromLift' };
    evaluate(s);
    expect(s.goals.seeTheSky.done).toBe(true);
    for (const id of ['odile', 'corvel', 'brannoch']) s.npcs[id].regard = 65;
    s.npcs.usher.regard = 90; // the minor people don't count
    evaluate(s);
    expect(s.goals.knownOnTheRow.done).toBe(true);
    s.credits = 3000;
    evaluate(s);
    expect(s.goals.somethingPutBy.done).toBe(true);
    expect(s.goals.upperside.revealed).toBe(true);
    expect(select.arcs(s).some((a) => a.id === 'upperside')).toBe(true);
    expect(arcList(s).find((a) => a.id === 'theCollar').stepLabels).toHaveLength(6);
  });

  it('counts a fever weathered only without a collapse', () => {
    const s = createState({ seed: 1 });
    s.body.conditions.push({ id: 'gutFever', sinceH: s.t, untilH: s.t + 10, treated: false });
    evaluate(s);
    s.body.conditions = [];
    s.t += 10;
    evaluate(s);
    expect(s.goals.weatherAFever.done).toBe(true);

    const t = createState({ seed: 1 });
    t.body.conditions.push({ id: 'gutFever', sinceH: t.t, untilH: t.t + 10, treated: false });
    evaluate(t);
    t.body.collapses.push(t.t + 1);
    t.body.conditions = [];
    t.t += 10;
    evaluate(t);
    expect(t.goals.weatherAFever.done).toBe(false);
  });

  it('deals the sixday card on Restday at 22:00', () => {
    const s = createState({ seed: 1 });
    s.t = 5 * 24 + 21.5;
    s.stats.earned = 2000;
    s.stats.spent = 900;
    walk(s, 5 * 24 + 22.2);
    const card = s.pendingCard?.cardId ?? s.world.cardQueue.find((q) => q.cardId.startsWith('sixday'))?.cardId;
    expect(card).toMatch(/^sixday:31:2000:900:/);
  });
});

describe('endings', () => {
  it('has the intro cards and both ending cards', () => {
    expect(INTRO_CARDS).toHaveLength(4);
    expect(ENDINGS.register.text).toContain('51,000 deaths that hour');
    expect(ENDINGS.outshipped.title).toBeTruthy();
    expect(ENDINGS.buttons.wake).toBe('Wake at the last dawn');
  });

  it('enters you in the register on a third collapse inside twelve days', () => {
    const s = createState({ seed: 1 });
    s.body.collapses.push(30);
    expect(checkEnding(s)).toBeNull();
    s.body.collapses.push(80);
    expect(checkEnding(s)).toBeNull();
    expect(endingWarnings(s).length).toBeGreaterThan(0);
    s.body.collapses.push(200);
    expect(checkEnding(s)).toBe('register');
  });

  it('does not count collapses more than twelve days apart', () => {
    const s = createState({ seed: 1 });
    for (const t of [10, 200, 400]) {
      s.body.collapses.push(t);
      expect(checkEnding(s)).toBeNull();
    }
  });

  it('enters you in the register on a collapse while hospital debt stands at 150', () => {
    const s = createState({ seed: 1 });
    s.debts.hospital = HEALTH.endings.deathHospitalDebtCr * 10;
    expect(checkEnding(s)).toBeNull();
    s.body.collapses.push(s.t);
    s.debts.hospital += 600; // this collapse's bill
    expect(checkEnding(s)).toBe('register');
  });

  it('does not count the collapse\'s own bill toward the 150', () => {
    const s = createState({ seed: 1 });
    s.debts.hospital = 1000;
    checkEnding(s);
    s.body.collapses.push(s.t);
    s.debts.hospital += 600;
    expect(checkEnding(s)).toBeNull();
  });

  it('outships you after six days begun without a door and over 200 cr in debt', () => {
    const s = createState({ seed: 1 });
    s.housing.status = 'evicted';
    s.housing.home = null;
    s.debts.lender = { amount: 2100, dueH: 9999 };
    let ending = null;
    evaluate(s);
    for (let d = 1; d <= 7 && !ending; d++) {
      walk(s, d * 24 + 0.2, 0.5);
      ending = checkEnding(s);
      if (d < 6) expect(ending).toBeNull();
    }
    expect(ending).toBe('outshipped');
  });
});
