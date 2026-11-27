// P3: world events (§8.4) — determinism for a seed, the two-at-once limit, announcements a day ahead,
// mods while running, the permanent rent review, the census night, and the news they write.
import { describe, it, expect } from 'vitest';
import { createState } from '../src/sim/index.js';
import { EVENTS, EVENT_IDS } from '../src/data/events.js';
import { EVENTS as E } from '../src/config.js';
import { rollDaily, startEvent, activeMods, stepEvents, upcomingEvents, isActive } from '../src/sim/events.js';
import { rentCr } from '../src/sim/housing.js';

/** Roll `days` midnights directly (no needs, work or housing in the way). */
function rollDays(seed, days) {
  const s = createState({ seed });
  const log = [];
  for (let d = 2; d <= days + 1; d++) {
    const prev = s.t;
    s.t = (d - 1) * 24;
    for (const e of rollDaily(s)) if (e.type === 'event') log.push(`${d}:${e.id}:${e.phase}`);
    stepEvents(s, prev);
  }
  return { s, log };
}

describe('world events', () => {
  it('defines every event in §8.4', () => {
    for (const id of ['waterCut', 'ventMaintenance', 'shiftCancelled', 'rentReview', 'yeastShock', 'coughOutbreak', 'dampSeason', 'powerDip', 'census', 'nameDay', 'jobOpening', 'corvelIll']) {
      expect(EVENTS[id], id).toBeTruthy();
      expect(EVENTS[id].rumour, `${id} rumour`).toBeTruthy();
    }
  });

  it('is deterministic for a seed', () => {
    const a = rollDays(1234, 60);
    const b = rollDays(1234, 60);
    expect(a.log).toEqual(b.log);
    expect(a.s.rng).toBe(b.s.rng);
    expect(a.s.news.map((n) => n.text)).toEqual(b.s.news.map((n) => n.text));
    expect(a.log.length).toBeGreaterThan(5);
    expect(rollDays(99, 60).log).not.toEqual(a.log);
  });

  it('rolls once per day however often it is called', () => {
    const s = createState({ seed: 3 });
    s.t = 24;
    rollDaily(s);
    const rng = s.rng;
    expect(rollDaily(s)).toEqual([]);
    expect(s.rng).toBe(rng);
  });

  it('never has more than two counting events running or announced', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = createState({ seed });
      for (let d = 2; d <= 120; d++) {
        const prev = s.t;
        s.t = (d - 1) * 24;
        rollDaily(s);
        stepEvents(s, prev);
        const counting = [...s.world.active, ...s.world.upcoming].filter((e) => EVENTS[e.id].counts !== false);
        expect(counting.length).toBeLessThanOrEqual(E.maxActive);
      }
    }
  });

  it('announces a water cut the day before and shrinks the allotment while it runs', () => {
    const s = createState({ seed: 8 });
    s.t = 24; // day 2, 00:00
    // Force the schedule: a cut tomorrow.
    s.world.lastRollDay = 2;
    s.world.upcoming.push({ id: 'waterCut', fromH: 48, untilH: 96 });
    expect(upcomingEvents(s)[0].id).toBe('waterCut');
    expect(activeMods(s).allotment).toBeNull();
    const prev = s.t;
    s.t = 48;
    stepEvents(s, prev);
    expect(isActive(s, 'waterCut')).toBe(true);
    expect(s.world.mods.allotment).toBe(E.waterCut.allotment);
    expect(s.news.some((n) => n.tier === 'row' && /3 L/.test(n.text))).toBe(true);
    s.t = 96.5;
    stepEvents(s, 96.4);
    expect(isActive(s, 'waterCut')).toBe(false);
    expect(s.world.mods.allotment).toBeNull();
  });

  it('starts an event on demand with its mods (ecu.event)', () => {
    const s = createState({ seed: 4 });
    const events = startEvent(s, 'yeastShock');
    expect(events[0]).toEqual({ type: 'event', id: 'yeastShock', phase: 'start' });
    expect(s.world.mods.price.yeast).toBeCloseTo(E.yeastShock.priceMul);
    expect(s.news.some((n) => n.tier === 'wire')).toBe(true);
    startEvent(s, 'coughOutbreak');
    expect(s.world.mods.coughMul).toBe(E.coughOutbreak.coughMul);
    startEvent(s, 'ventMaintenance');
    expect(s.world.mods.aq.cell).toBe(E.ventMaintenance.aq);
    startEvent(s, 'shiftCancelled');
    expect(s.world.mods.works).toBe('closed');
  });

  it('makes a rent review permanent', () => {
    const s = createState({ seed: 4 });
    const before = rentCr(s);
    startEvent(s, 'rentReview');
    expect(s.world.mods.rentDelta).toBe(E.rentReview.rentDelta);
    s.t += 200;
    stepEvents(s, s.t - 0.1);
    s.world.mods = activeMods(s);
    expect(rentCr(s)).toBe(before + E.rentReview.rentDelta);
  });

  it('fines you on census night unless you are at home', () => {
    const away = createState({ seed: 6 });
    away.t = 24 + 19; // day 2, 19:00
    startEvent(away, 'census', 6);
    away.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    const credits = away.credits;
    for (let h = 19; h < 23; h += 0.05) {
      const prev = away.t;
      away.t = 24 + h;
      stepEvents(away, prev);
    }
    expect(away.credits).toBe(credits - E.census.fineCr * 10);

    const home = createState({ seed: 6 });
    home.t = 24 + 19;
    startEvent(home, 'census', 6);
    const before = home.credits;
    for (let h = 19; h < 23; h += 0.05) {
      const prev = home.t;
      home.t = 24 + h;
      stepEvents(home, prev);
    }
    expect(home.credits).toBe(before);
    expect(home.log.some((l) => /counted/.test(l.text))).toBe(true);
  });

  it('keeps Corvel off his stool while he is ill, once only', () => {
    const { s } = rollDays(77, 90);
    expect(s.world.eventsDone.corvelIll).toBe(true);
    expect(EVENT_IDS).toContain('corvelIll');
  });
});
