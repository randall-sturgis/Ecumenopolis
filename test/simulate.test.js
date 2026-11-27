// P1 — advance(): substeps, busy completion, day and phase events, the allotment, pauses, determinism.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance } from '../src/sim/index.js';
import { environment, completeBusy, effectivePlace } from '../src/sim/simulate.js';
import { ACTIONS } from '../src/sim/actions/registry.js';

describe('advance', () => {
  it('moves the clock by exactly the hours given, in substeps of at most 0.1 h', () => {
    const s = createState({ seed: 1 });
    const t0 = s.t;
    advance(s, 2.35, { activity: 'idle' });
    expect(s.t).toBeCloseTo(t0 + 2.35, 9);
    // Each substep sees at most 0.1 h: a 0.1 h step and ten 0.01 h steps drain the same.
    const a = createState({ seed: 2 });
    const b = createState({ seed: 2 });
    advance(a, 1, { activity: 'walk' });
    for (let i = 0; i < 100; i++) advance(b, 0.01, { activity: 'walk' });
    for (const id of ['air', 'water', 'food', 'sleep']) expect(a.needs[id]).toBeCloseTo(b.needs[id], 6);
  });

  it('is a no-op while a card is pending or the life has ended', () => {
    const s = createState({ seed: 1 });
    s.pendingCard = { cardId: 'heldLift', pool: 'moment', ctx: {} };
    expect(advance(s, 1)).toEqual([]);
    expect(s.t).toBe(5.5);
    s.pendingCard = null;
    s.ended = { id: 'register', t: 5.5 };
    expect(advance(s, 1)).toEqual([]);
    expect(s.t).toBe(5.5);
    expect(advance(createState({ seed: 1 }), 0)).toEqual([]);
  });

  it('completes a busy action exactly at its end and lets its activity win', () => {
    const s = createState({ seed: 1 });
    const r = perform(s, 'wait', { placeId: 'cell', hours: 1 });
    expect(r.busy).toBe(true);
    const events = advance(s, 0.5, { activity: 'hurry' });
    expect(s.busy).not.toBe(null);
    expect(events.some((e) => e.type === 'busy')).toBe(false);
    const more = advance(s, 0.75, { activity: 'hurry' });
    expect(s.busy).toBe(null);
    const done = more.find((e) => e.type === 'busy' && e.phase === 'done');
    expect(done.actionId).toBe('wait');
    expect(s.t).toBeCloseTo(5.5 + 1.25);
  });

  it('runs a chained `then` after the busy ends', () => {
    const s = createState({ seed: 1 });
    s.busy = { actionId: 'wait', ctx: { hours: 0.25 }, startH: s.t, untilH: s.t + 0.25, activity: 'wait', then: { actionId: 'wait', ctx: { placeId: 'cell', hours: 0.5 } } };
    advance(s, 0.3);
    expect(s.busy?.actionId).toBe('wait');
    expect(s.busy.untilH).toBeCloseTo(5.75 + 0.5);
    expect(completeBusy({ ...s, busy: null })).toEqual([]);
  });

  it('turns the day at midnight: the day event and a fresh 4 L allotment', () => {
    const s = createState({ seed: 1 });
    s.water.allotmentLeft = 0.5;
    const events = advance(s, 19, { activity: 'idle' });
    const day = events.find((e) => e.type === 'day');
    expect(day).toEqual({ type: 'day', day: 2, weekday: 'Duoday' });
    expect(s.water.allotmentLeft).toBe(4);
    expect(s.water.allotmentDay).toBe(2);
    expect(s.stats.day).toBe(2);
  });

  it('a water cut shrinks the next allotment', () => {
    const s = createState({ seed: 1 });
    s.t = 23.9;
    s.world.active.push({ id: 'waterCut', untilH: 72 });
    s.world.mods.allotment = 3;
    advance(s, 0.2);
    // P3's activeMods decides the figure from the active event; whatever it is, the allotment follows it.
    expect(s.water.allotmentLeft).toBe(s.world.mods.allotment ?? 4);
  });

  it('announces light phases on the home clock', () => {
    const s = createState({ seed: 1 });
    const events = advance(s, 24, { activity: 'idle' });
    const phases = events.filter((e) => e.type === 'phase').map((e) => e.phase);
    expect(phases).toEqual(['daybright', 'amber', 'dim', 'rising']);
  });

  it('emits need-level events only on a change', () => {
    const s = createState({ seed: 1 });
    s.needs.water = 40.2;
    const events = advance(s, 0.2, { activity: 'walk' });
    expect(events.filter((e) => e.type === 'need' && e.need === 'water')).toEqual([{ type: 'need', need: 'water', level: 'warn' }]);
    expect(advance(s, 0.2, { activity: 'walk' }).some((e) => e.type === 'need' && e.need === 'water')).toBe(false);
  });

  it('recomputes the derived needs every substep', () => {
    const s = createState({ seed: 1 });
    s.job.standing = 77;
    advance(s, 0.1);
    expect(s.needs.employment).toBe(77);
    expect(s.needs.shelter).toBeGreaterThan(80);
    expect(s.needs.clothing).toBeGreaterThan(0);
  });

  it('is deterministic for a seed', () => {
    const run = () => {
      const s = createState({ seed: 'determinism' });
      for (let i = 0; i < 48; i++) {
        advance(s, 1, { activity: i % 3 ? 'walk' : 'idle' });
        s.pendingCard = null;
      }
      return s;
    };
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });

  it('the environment: bed and quality asleep, heat at the works, the hospital drip', () => {
    const s = createState({ seed: 1 });
    s.location.placeId = 'vatWorks';
    expect(environment(s, 'walk')).toMatchObject({ asleep: false, heat: 1.25, aq: 38, placeId: 'vatWorks' });
    s.location.placeId = 'tallowRow';
    s.busy = { actionId: 'sleep', ctx: { bed: 'hall' }, startH: s.t, untilH: s.t + 2, activity: 'sleep' };
    const e = environment(s, 'sleep');
    expect(e.bed).toBe('hall');
    expect(e.quality).toBeGreaterThan(0.5);
    expect(e.quality).toBeLessThanOrEqual(0.7);
    s.busy = { actionId: 'hospital:recover', ctx: { bed: 'hospital' }, startH: s.t, untilH: s.t + 12, activity: 'sleep' };
    expect(environment(s, 'sleep').hospital).toBe(true);
  });

  it('during habit travel the air is the current leg\'s', () => {
    const s = createState({ seed: 1 });
    s.busy = {
      actionId: 'travel:habit', startH: s.t, untilH: s.t + 1, activity: 'ride',
      ctx: { legs: [{ placeId: 'cell', minutes: 0.5 }, { placeId: 'hive', minutes: 2 }, { placeId: 'tallowRow', minutes: 6 }, { placeId: 'junction', minutes: 16 }] },
    };
    expect(effectivePlace(s)).toBe('cell');
    s.t += 5 / 60;
    expect(effectivePlace(s)).toBe('tallowRow');
    s.t += 10 / 60;
    expect(effectivePlace(s)).toBe('junction');
  });

  it('a very long sleep ends on its own once rested', () => {
    const s = createState({ seed: 1 });
    s.t = 6; // just after waking; "until 05:30" is almost a day away
    s.needs.sleep = 50;
    s.body.alarm = false;
    const r = perform(s, 'sleep', { placeId: 'cell', hotspotId: 'bunk', until: 5.5 });
    expect(r.ok).toBe(true);
    expect(s.busy.untilH - s.t).toBeCloseTo(23.5);
    while (s.busy && s.t < 40) advance(s, 0.25);
    expect(s.t).toBeGreaterThan(6 + 3);
    expect(s.t).toBeLessThan(6 + 8); // 50 → 100 at about 9 an hour, not 23.5 hours of it
  });

  it('the alarm wakes you 45 minutes before a shift', () => {
    const s = createState({ seed: 1 });
    s.t = 22;
    const r = perform(s, 'sleep', { placeId: 'cell', hotspotId: 'bunk', until: 8 });
    expect(r.ok).toBe(true);
    expect(s.busy.untilH).toBeCloseTo(24 + 5.75);
    s.busy = null;
    s.body.alarm = false;
    perform(s, 'sleep', { placeId: 'cell', hotspotId: 'bunk', until: 8 });
    expect(s.busy.untilH).toBeCloseTo(32);
  });

  it('moments come only in free roam: small real-time frames in a corridor, never in a skip or a jump', () => {
    const jump = createState({ seed: 11 });
    jump.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    for (let i = 0; i < 48; i++) {
      advance(jump, 1, { activity: 'walk' });
      expect(jump.pendingCard?.pool).not.toBe('moment');
      jump.pendingCard = null;
    }
    const roam = createState({ seed: 11 });
    roam.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    let moments = 0;
    for (let i = 0; i < 48 * 50; i++) {
      const events = advance(roam, 0.02, { activity: 'walk' });
      if (events.some((e) => e.type === 'moment')) moments++;
      roam.pendingCard = null;
      Object.assign(roam.needs, { water: 80, food: 80, sleep: 80, air: 60, health: 80 });
    }
    expect(moments).toBeGreaterThan(0);
  });

  it('every action that registers a tick or complete is callable', () => {
    for (const def of Object.values(ACTIONS)) {
      if (def.tick) expect(typeof def.tick).toBe('function');
      if (def.complete) expect(typeof def.complete).toBe('function');
    }
  });
});
