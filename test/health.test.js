// P1 — health (§5.8, §9.3): conditions with a seeded rng, treatment and resolution, the forced stops, and
// the collapse into the Sector Hospital.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance, listActions } from '../src/sim/index.js';
import {
  CONDITIONS, onset, treat, shorten, cure, has, stepHealth, coughRate, hazard, collapse, exhaustionCollapse, checkForcedStops,
} from '../src/sim/health.js';

function healthy(seed = 1) {
  const s = createState({ seed });
  Object.assign(s.needs, { air: 70, water: 80, food: 80, sleep: 80, health: 80 });
  s.inventory.mask.on = false;
  s.meals = ['yeast', 'algae', 'greens', 'protein'];
  return s;
}

/** Run stepHealth for `hours` in 0.1 h substeps, moving the clock. Returns the events. */
function run(s, hours, env = {}) {
  const events = [];
  for (let i = 0; i < Math.round(hours * 10); i++) {
    s.t += 0.1;
    events.push(...stepHealth(s, 0.1, env));
  }
  return events;
}

describe('conditions: onset, treatment, resolution', () => {
  it('each condition runs its untreated course and resolves', () => {
    const cases = { greyCough: 96, gutFever: 48, exhaustion: 24, skinRash: 72 };
    for (const [id, hours] of Object.entries(cases)) {
      const s = healthy();
      const ev = onset(s, id);
      expect(ev[0]).toEqual({ type: 'condition', id, phase: 'onset' });
      expect(onset(s, id)).toEqual([]); // no double onset
      expect(s.body.conditions[0]).toMatchObject({ id, sinceH: s.t, untilH: s.t + hours, treated: false });
      run(s, hours - 0.2);
      expect(has(s, id), `${id} still running`).toBe(true);
      const events = run(s, 0.3);
      expect(events.some((e) => e.type === 'condition' && e.id === id && e.phase === 'resolved'), id).toBe(true);
      expect(has(s, id)).toBe(false);
      expect(s.body.recoveries).toBe(1);
    }
  });

  it('treatment shortens the course to its treated length', () => {
    const s = healthy();
    onset(s, 'greyCough');
    run(s, 10);
    const ev = treat(s, 'greyCough');
    expect(ev[0]).toEqual({ type: 'condition', id: 'greyCough', phase: 'treated' });
    expect(s.body.conditions[0].untilH).toBeCloseTo(s.t + 24);
    expect(treat(s, 'greyCough')).toEqual([]);
    shorten(s, 'greyCough', 24); // a lung tonic on top
    run(s, 0.2);
    expect(has(s, 'greyCough')).toBe(false);
  });

  it('symptoms: health per day, the cough takes air, exhaustion caps rest at 70', () => {
    const s = healthy();
    onset(s, 'gutFever');
    onset(s, 'greyCough');
    onset(s, 'skinRash');
    run(s, 6);
    expect(s.needs.health).toBeCloseTo(80 - ((8 + 4 + 2) / 24) * 6, 4);
    expect(s.needs.air).toBeCloseTo(70 - 6, 4);
    const tired = healthy();
    tired.needs.sleep = 95;
    onset(tired, 'exhaustion');
    run(tired, 0.1);
    expect(tired.needs.sleep).toBe(70);
  });

  it('Grey Cough: 3% an hour under 25 air, 0.4% from 25 to 40, none above; doubled in an outbreak', () => {
    expect(coughRate(20)).toBe(0.03);
    expect(coughRate(30)).toBe(0.004);
    expect(coughRate(45)).toBe(0);
    expect(hazard(0.03, 1)).toBeCloseTo(0.03);
    expect(hazard(0.15, 24, 24)).toBeCloseTo(0.15);
    // With a seeded rng: in bad air, most of 60 lives cough within 48 h; in good air none do.
    let bad = 0;
    let good = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const smoky = healthy(seed);
      for (let i = 0; i < 480 && !has(smoky, 'greyCough'); i++) {
        smoky.needs.air = 15;
        smoky.t += 0.1;
        stepHealth(smoky, 0.1, {});
      }
      if (has(smoky, 'greyCough')) bad++;
      const clean = healthy(seed);
      run(clean, 48);
      if (has(clean, 'greyCough')) good++;
    }
    expect(bad).toBeGreaterThan(40); // 1 − 0.97^48 ≈ 0.77
    expect(good).toBe(0);
  });

  it('is deterministic for a seed', () => {
    const a = healthy(42);
    const b = healthy(42);
    for (const s of [a, b]) {
      for (let i = 0; i < 300; i++) {
        s.needs.air = 20;
        s.t += 0.1;
        stepHealth(s, 0.1, {});
      }
    }
    expect(a.body.conditions).toEqual(b.body.conditions);
    expect(a.rng).toBe(b.rng);
  });

  it('malnutrition: variety 1 brings it on, 48 h of variety ≥ 3 lifts it', () => {
    let caught = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = healthy(seed);
      s.meals = ['yeast', 'yeast', 'yeast'];
      run(s, 24 * 4);
      if (has(s, 'malnutrition')) caught++;
    }
    expect(caught).toBeGreaterThan(10); // 1 − 0.85^4 ≈ 0.48
    const s = healthy();
    onset(s, 'malnutrition');
    expect(s.body.conditions[0].untilH).toBe(null);
    s.meals = ['yeast', 'algae', 'greens'];
    run(s, 47);
    expect(has(s, 'malnutrition')).toBe(true);
    run(s, 1.2);
    expect(has(s, 'malnutrition')).toBe(false);
  });

  it('skin rash comes only after a day of presentable < 20', () => {
    let caught = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = healthy(seed);
      for (let i = 0; i < 24 * 10 * 6; i++) {
        s.needs.clothing = 10;
        s.t += 0.1;
        stepHealth(s, 0.1, {});
        if (i === 230) expect(has(s, 'skinRash')).toBe(false);
      }
      if (has(s, 'skinRash')) caught++;
    }
    expect(caught).toBeGreaterThan(5); // 1 − 0.9^5 ≈ 0.41
  });

  it('the hospital cures everything', () => {
    const s = healthy();
    onset(s, 'gutFever');
    onset(s, 'skinRash');
    const ev = cure(s, 'gutFever');
    expect(ev[0]).toEqual({ type: 'condition', id: 'gutFever', phase: 'resolved' });
    expect(Object.keys(CONDITIONS)).toEqual(['greyCough', 'gutFever', 'exhaustion', 'malnutrition', 'skinRash']);
  });
});

describe('treatment actions', () => {
  it('the infirmary treats one condition, gives health +10 and a sick chit', () => {
    const s = healthy();
    s.t = 24 * 2 + 9; // Triday 09:00, the shift already missed
    s.job.lastShiftDay = 2;
    const standing = s.job.standing;
    s.location = { placeId: 'infirmary', entryId: 'fromRow' };
    onset(s, 'gutFever');
    onset(s, 'greyCough');
    s.needs.health = 50;
    const opts = listActions(s, { placeId: 'infirmary', hotspotId: 'ticket' });
    expect(opts[0].enabled).toBe(true);
    expect(opts[0].detail).toMatch(/Gut Fever/);
    const r = perform(s, 'infirmary:queue', { placeId: 'infirmary', hotspotId: 'ticket' });
    expect(r.ok).toBe(true);
    expect(r.minutes).toBeGreaterThanOrEqual(90);
    expect(r.minutes).toBeLessThanOrEqual(240);
    s.pendingCard = null;
    for (let i = 0; i < 60 && s.busy; i++) {
      advance(s, 0.1, { activity: 'idle' });
      s.pendingCard = null;
    }
    expect(s.busy).toBe(null);
    expect(s.body.conditions.find((c) => c.id === 'gutFever').treated).toBe(true);
    expect(s.body.conditions.find((c) => c.id === 'greyCough').treated).toBe(false);
    expect(s.needs.health).toBeGreaterThan(55);
    expect(s.job.sickChitDay).toBe(3);
    expect(s.job.standing).toBe(standing - 10); // the chit amended the absence (−35 → −10)
  });

  it('the infirmary is shut on Restday and halves its queue for a friend', () => {
    const s = healthy();
    s.t = 24 * 5 + 10; // Restday
    s.location = { placeId: 'infirmary', entryId: 'fromRow' };
    expect(listActions(s, { placeId: 'infirmary', hotspotId: 'ticket' })[0].enabled).toBe(false);
    s.t = 24 * 6 + 10;
    const normal = listActions(s, { placeId: 'infirmary', hotspotId: 'ticket' })[0].minutes;
    s.npcs.amaryn.regard = 60;
    expect(listActions(s, { placeId: 'infirmary', hotspotId: 'ticket' })[0].minutes).toBe(Math.round(normal / 2));
  });

  it('remedies from the pockets treat what they are for', () => {
    const s = healthy();
    s.inventory.items = { salts: 1, salve: 1, lungTonic: 1 };
    expect(perform(s, 'use:item', { arg: 'salts' }).ok).toBe(false); // nothing to treat
    onset(s, 'gutFever');
    onset(s, 'skinRash');
    onset(s, 'greyCough');
    expect(perform(s, 'use:item', { arg: 'salts' }).ok).toBe(true);
    advance(s, 0.1);
    expect(s.body.conditions.find((c) => c.id === 'gutFever').treated).toBe(true);
    expect(perform(s, 'use:item', { arg: 'salve' }).ok).toBe(true);
    advance(s, 0.1);
    const before = s.body.conditions.find((c) => c.id === 'greyCough').untilH;
    expect(perform(s, 'use:item', { arg: 'lungTonic' }).ok).toBe(true);
    expect(s.body.conditions.find((c) => c.id === 'greyCough').untilH).toBeCloseTo(before - 24);
    expect(s.inventory.items).toEqual({});
  });

  it('the hospital consult costs 40 and cures every condition', () => {
    const s = healthy();
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.credits = 500;
    onset(s, 'gutFever');
    onset(s, 'malnutrition');
    const r = perform(s, 'hospital:consult', { placeId: 'exchange', hotspotId: 'hospital' });
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(100);
    advance(s, 0.6);
    expect(s.body.conditions).toEqual([]);
  });
});

describe('collapse and the forced stops', () => {
  it('health 0: the Sector Hospital, 12 h, health 30, 60 cr of debt, all treated', () => {
    const s = healthy();
    s.t = 24 + 15; // Duoday 15:00, after the shift
    s.job.lastShiftDay = 2;
    s.needs.health = 0.05;
    s.needs.water = 0;
    onset(s, 'gutFever');
    const standing = s.job.standing;
    const events = advance(s, 0.2, { activity: 'walk' });
    const c = events.find((e) => e.type === 'collapse');
    expect(c).toBeTruthy();
    expect(s.location).toEqual({ placeId: 'exchange', entryId: 'fromHospital' });
    expect(s.busy.actionId).toBe('hospital:recover');
    expect(s.debts.hospital).toBe(600);
    expect(s.body.collapses.length).toBe(1);
    expect(s.body.lastCollapse.hospitalDebtBefore).toBe(0);
    expect(s.body.conditions.every((x) => x.treated)).toBe(true);
    expect(s.job.standing).toBe(standing - 10);
    advance(s, 12.5, { activity: 'idle' });
    expect(s.busy).toBe(null);
    expect(s.needs.health).toBeGreaterThanOrEqual(29);
    expect(s.needs.water).toBeGreaterThanOrEqual(50);
    expect(s.body.collapses.length).toBe(1);
  });

  it('a collapse with a shift in the next 12 h costs the absence instead of −10', () => {
    const s = healthy();
    s.t = 22; // Primday 22:00; tomorrow's dawn shift starts in 8.5 h
    s.job.lastShiftDay = 1;
    const standing = s.job.standing;
    collapse(s);
    expect(s.job.standing).toBe(standing);
  });

  it('sleep under 10 for two hours drops you where you stand for four', () => {
    const s = healthy();
    s.t = 24 + 15;
    s.job.lastShiftDay = 2;
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.needs.sleep = 9;
    const events = [];
    for (let i = 0; i < 30 && !s.busy; i++) events.push(...advance(s, 0.1, { activity: 'walk' }));
    expect(s.busy?.ctx?.forced).toBe('exhaustion');
    expect(s.busy.untilH - s.busy.startH).toBeCloseTo(4);
    expect(s.location.placeId).toBe('tallowRow');
    expect(has(s, 'exhaustion')).toBe(true);
    expect(s.needs.health).toBeLessThan(80 - 9);
    advance(s, 4.2);
    expect(s.busy).toBe(null);
    expect(s.needs.sleep).toBeGreaterThan(9 - 8 + 4 * 11 * 0.45 * 0.85 - 1); // two hours awake, then four on the floor in daybright
    expect(s.needs.sleep).toBeLessThanOrEqual(70);
  });

  it('never stops you mid-ride, and never twice', () => {
    const s = healthy();
    s.needs.health = 0;
    s.busy = { actionId: 'travel', ctx: {}, startH: s.t, untilH: s.t + 0.2, activity: 'ride' };
    expect(checkForcedStops(s, 0.1, {})).toEqual([]);
    s.busy = null;
    expect(checkForcedStops(s, 0.1, {}).some((e) => e.type === 'collapse')).toBe(true);
    expect(checkForcedStops(s, 0.1, {})).toEqual([]); // already on the ward
    const t = healthy();
    exhaustionCollapse(t);
    t.needs.sleep = 0;
    t.body.lowSleepHours = 5;
    expect(checkForcedStops(t, 0.1, {})).toEqual([]);
  });
});
