// P1 — route finding (§2 habit travel): shortest paths, known edges only, legs re-checked, sums of minutes
// and fares, and the habit action itself.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance, listActions, canUseExit } from '../src/sim/index.js';
import { graphFrom, route, legFare, legCheck, routeProblem, habitDestinations } from '../src/sim/routes.js';

/** Walk exits by hand, as the player would, so the edges become known. */
function walk(s, hops) {
  for (const [placeId, exitId] of hops) {
    const r = perform(s, 'travel', { placeId, exitId });
    expect(r.ok, `${placeId}.${exitId}: ${r.text}`).toBe(true);
    advance(s, 1, { activity: 'walk' });
    s.pendingCard = null;
  }
}

const TO_WORKS = [['cell', 'door'], ['hive', 'toRow'], ['tallowRow', 'toJunction'], ['junction', 'rideWorks']];
const BACK = [['vatWorks', 'rideHome'], ['junction', 'toRow'], ['tallowRow', 'toHive'], ['hive', 'toCell']];

describe('routes', () => {
  it('builds the graph without locked exits', () => {
    const g = graphFrom();
    expect(g.tallowRow.map((e) => e.exitId)).toEqual(['toHive', 'toInfirmary', 'toJunction']);
    expect(g.junction.find((e) => e.exitId === 'rideKessendine')).toMatchObject({ to: 'kessGate', minutes: 34, fare: 2, mode: 'express' });
  });

  it('finds the fastest path over the whole graph and sums minutes and fares', () => {
    const r = route(null, 'cell', 'vatWorks');
    expect(r.exits.map((l) => l.exitId)).toEqual(['door', 'toRow', 'toJunction', 'rideWorks']);
    expect(r.minutes).toBeCloseTo(0.5 + 2 + 6 + 16);
    expect(r.fare).toBe(1);
    expect(route(null, 'cell', 'cell')).toEqual({ exits: [], minutes: 0, fare: 0 });
    expect(route(null, 'cell', 'nowhere')).toBe(null);
    const k = route(null, 'cell', 'kessendine');
    expect(k.exits.map((l) => l.to)).toEqual(['hive', 'tallowRow', 'junction', 'kessGate', 'kessendine']);
    expect(k.fare).toBe(2);
  });

  it('with a state, only uses edges walked by hand', () => {
    const s = createState({ seed: 3 });
    expect(route(s, 'cell', 'vatWorks')).toBe(null);
    expect(routeProblem(s, 'cell', 'vatWorks')).toMatch(/by hand/);
    s.credits = 1000;
    walk(s, TO_WORKS);
    expect(s.location.placeId).toBe('vatWorks');
    // Known one way only: the ride home has not been taken yet.
    expect(route(s, 'vatWorks', 'cell')).toBe(null);
    walk(s, BACK);
    const home = route(s, 'vatWorks', 'cell');
    expect(home.exits.length).toBe(4);
    expect(home.minutes).toBeCloseTo(16 + 6 + 2 + 0.5);
    expect(home.fare).toBe(1);
    expect(habitDestinations(s, 'cell').sort()).toEqual(['hive', 'junction', 'tallowRow', 'vatWorks']);
  });

  it('re-checks each leg: the Kessendine gate wants a permit, the sump a duct-crew post', () => {
    const s = createState({ seed: 4 });
    s.known.edges = { 'junction>rideKessendine': true, 'kessGate>toConcourse': true, 'junction>toSump': true };
    expect(route(s, 'junction', 'kessGate')).not.toBe(null);
    expect(route(s, 'junction', 'kessendine')).toBe(null);
    expect(routeProblem(s, 'junction', 'kessendine')).toMatch(/permit/i);
    expect(legCheck(s, 'junction', 'toSump')).toBe('DUCT CREW PASSES ONLY');
    s.permits.kessendineDay = 1;
    s.garments.find((g) => g.where === 'worn').id = 'collarSuit';
    s.garments.find((g) => g.where === 'worn').clean = 100;
    s.garments.find((g) => g.where === 'worn').wear = 100;
    expect(route(s, 'junction', 'kessendine')).not.toBe(null);
  });

  it('judges a leg by the time you would reach it', () => {
    const s = createState({ seed: 5 });
    s.known.edges = { 'junction>rideExchange': true, 'exchange>spireLift': true };
    s.credits = 1000;
    for (const g of s.garments) { g.clean = 100; g.wear = 100; }
    // 01:30 Ostrevane is 08:30 by the sky clock; after the 10-min ride it is 08:40 there, and the spur (09–17) is shut.
    s.t = 24 + 1.5;
    expect(legCheck(s, 'exchange', 'spireLift')).not.toBe(true);
    expect(route(s, 'junction', 'overlook')).toBe(null);
    s.t = 24 + 1.9; // 08:54 sky; the spur is reached at 09:04 sky
    expect(legCheck(s, 'exchange', 'spireLift')).not.toBe(true);
    expect(route(s, 'junction', 'overlook')).not.toBe(null);
    expect(route(s, 'junction', 'overlook').fare).toBe(1 + 2 + 20); // fares + the Overlook ticket
  });

  it('counts the Overlook ticket in the spur fare, free on the Name-Day', () => {
    const s = createState({ seed: 1 });
    const spur = { fare: 2, requires: ['hours:9-17', 'presentable:40', 'ticket:overlook'] };
    expect(legFare(s, spur)).toBe(22);
    s.world.active.push({ id: 'nameDay', untilH: 999 });
    expect(legFare(s, spur)).toBe(2);
    expect(legFare(s, { fare: 1 })).toBe(1);
  });

  it('exit checks name their reasons', () => {
    const s = createState({ seed: 1 });
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    expect(canUseExit(s, 'tallowRow', 'gateVent').reason).toMatch(/VENTILATION WORKS/);
    expect(canUseExit(s, 'hive', 'liftLantern').reason).toBe('Residence grade B. Levels −53 to −40.');
    s.credits = 0;
    expect(canUseExit(s, 'junction', 'rideWorks')).toMatchObject({ ok: false, fare: 1, minutes: 16, mode: 'express' });
    s.credits = 50;
    expect(canUseExit(s, 'kessGate', 'toConcourse').reason).toMatch(/permit/);
  });
});

describe('travel:habit', () => {
  it('runs the whole route as one skip with the summed minutes and fares', () => {
    const s = createState({ seed: 8 });
    s.credits = 1000;
    walk(s, TO_WORKS);
    walk(s, BACK);
    expect(s.location.placeId).toBe('cell');
    const rows = listActions(s, { placeId: 'cell' }).filter((o) => o.id === 'travel:habit');
    const works = rows.find((o) => o.ctx.to === 'vatWorks');
    expect(works.enabled).toBe(true);
    expect(works.costCr).toBe(1);
    expect(works.minutes).toBeCloseTo(24.5);
    expect(works.detail).toMatch(/via/);
    const credits = s.credits;
    const km = s.stats.kmTravelled;
    const t0 = s.t;
    const r = perform(s, 'travel:habit', works.ctx);
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(credits - 10);
    expect(s.busy.untilH - t0).toBeCloseTo(24.5 / 60);
    const events = advance(s, 1, { activity: 'idle' });
    expect(events.find((e) => e.type === 'arrive')).toEqual({ type: 'arrive', placeId: 'vatWorks', entryId: 'fromJunction' });
    expect(s.location.placeId).toBe('vatWorks');
    expect(s.stats.kmTravelled).toBeGreaterThan(km);
  });

  it('greys out a destination whose route is blocked, with the reason', () => {
    const s = createState({ seed: 9 });
    s.location = { placeId: 'junction', entryId: 'fromRow' };
    s.known.places.kessendine = true;
    s.known.edges = { 'junction>rideKessendine': true, 'kessGate>toConcourse': true };
    const row = listActions(s, { placeId: 'junction' }).find((o) => o.id === 'travel:habit' && o.ctx.to === 'kessendine');
    expect(row.enabled).toBe(false);
    expect(row.reason).toMatch(/permit/i);
  });
});
