// P2: the housing state machine across a missed rent (§5.4), grace, the hold, eviction and Lantern Close.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance } from '../src/sim/index.js';
import {
  stepHousing, shelterValue, owed, dueAtH, lockOut, payRent, canPrepay, rentCr, hasAddress, roughNightRisks,
} from '../src/sim/housing.js';
import { addGarment } from '../src/sim/inventory.js';
import { HOUSING } from '../src/config.js';
import { weekdayOf, hourOf } from '../src/sim/clock.js';

const fresh = () => createState({ seed: 5 });

/** Move the clock and run the machine (without the rest of the sim, so needs cannot interfere). */
function jump(s, t) {
  s.t = t;
  return stepHousing(s);
}

describe('housing state machine', () => {
  it('starts housed, paid to the first Restday noon', () => {
    const s = fresh();
    expect(s.housing.status).toBe('housed');
    expect(dueAtH(s)).toBe(132);
    expect(weekdayOf(132)).toBe('Restday');
    expect(hourOf(132)).toBe(12);
    expect(shelterValue(s)).toBeGreaterThan(80);
  });

  it('walks the full ladder on a missed rent: arrears → notice → lockedOut → evicted', () => {
    const s = fresh();
    s.shelf.push({ itemId: 'algaePaste', boughtAt: 1 });
    const spare = s.garments.find((g) => g.where === 'shelf');
    expect(jump(s, 131.9)).toEqual([]);

    let ev = jump(s, 132.05);
    expect(s.housing.status).toBe('arrears');
    expect(s.housing.lateFeeCharged).toBe(true);
    expect(ev.some((e) => e.type === 'housing' && e.status === 'arrears')).toBe(true);
    expect(owed(s).total).toBe((66 + 6) * 10);
    expect(shelterValue(s)).toBe(12);

    // Grace runs to Duoday 20:00: day 8, 20:00 = 7×24 + 20 = 188.
    jump(s, 187.9);
    expect(s.housing.status).toBe('arrears');
    ev = jump(s, 188.05);
    expect(s.housing.status).toBe('notice');
    expect(weekdayOf(188)).toBe('Duoday');
    expect(shelterValue(s)).toBe(6);

    // Locked out from Quartday 08:00: day 10, 08:00 = 9×24 + 8 = 224.
    jump(s, 223.9);
    expect(s.housing.status).toBe('notice');
    s.location = { placeId: 'cell', entryId: 'start' };
    ev = jump(s, 224.05);
    expect(s.housing.status).toBe('lockedOut');
    expect(shelterValue(s)).toBe(0);
    expect(s.shelf).toEqual([]);
    expect(spare.where).toBe('hold');
    expect(s.housing.hold.length).toBe(4); // 2 cakes, the paste, the tunic
    expect(s.location.placeId).toBe('hive'); // shown out of the cell
    expect(ev.some((e) => e.type === 'arrive')).toBe(true);
    expect(hasAddress(s)).toBe(false);

    // One more full sixday unpaid: evicted, the hold sold.
    jump(s, 224.05 + 143.9);
    expect(s.housing.status).toBe('lockedOut');
    ev = jump(s, 224.05 + 144.1);
    expect(s.housing.status).toBe('evicted');
    expect(s.housing.home).toBe(null);
    expect(s.housing.hold).toEqual([]);
    expect(s.garments.some((g) => g.uid === spare.uid)).toBe(false);
  });

  it('reclaims the door and the hold by paying arrears + fee + 15 release', () => {
    const s = fresh();
    s.shelf = [{ itemId: 'yeastCake', boughtAt: 100 }];
    jump(s, 132.05);
    jump(s, 188.05);
    jump(s, 224.05);
    expect(s.housing.status).toBe('lockedOut');
    expect(owed(s).total).toBe((66 + 6 + 15) * 10);
    s.credits = 1000;
    s.location = { placeId: 'hive', entryId: 'fromCell' };
    s.t = 226; // Quartday 10:00, office open
    const r = perform(s, 'hold:reclaim', { placeId: 'hive', hotspotId: 'stewardOffice' });
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(1000 - 870);
    expect(s.housing.status).toBe('housed');
    expect(s.shelf.length).toBe(1);
    expect(s.garments.every((g) => g.where !== 'hold')).toBe(true);
    expect(dueAtH(s)).toBeGreaterThan(s.t);
  });

  it('pays arrears only at the steward\'s office, rent at the terminal while housed', () => {
    const s = fresh();
    s.credits = 2000;
    s.t = 100;
    s.location = { placeId: 'cell', entryId: 'start' };
    let r = perform(s, 'rent:pay', { placeId: 'cell', hotspotId: 'terminal' });
    expect(r.ok).toBe(true);
    expect(dueAtH(s)).toBe(132 + 144);
    expect(s.credits).toBe(2000 - 660);
    // Prepay: at most two sixdays beyond the one in hand.
    expect(perform(s, 'rent:prepay', { placeId: 'cell', hotspotId: 'terminal' }).ok).toBe(true);
    expect(canPrepay(s)).not.toBe(true);
    // Arrears: the terminal refuses.
    const t2 = fresh();
    t2.credits = 2000;
    jump(t2, 133);
    t2.location = { placeId: 'cell', entryId: 'start' };
    r = perform(t2, 'rent:pay', { placeId: 'cell', hotspotId: 'terminal' });
    expect(r.ok).toBe(false);
    t2.location = { placeId: 'hive', entryId: 'fromCell' };
    t2.t = 134;
    r = perform(t2, 'rent:pay', { placeId: 'hive', hotspotId: 'stewardOffice' });
    expect(r.ok).toBe(true);
    expect(t2.credits).toBe(2000 - 720);
    expect(t2.housing.status).toBe('housed');
    expect(dueAtH(t2)).toBe(132 + 144);
  });

  it('gives a day\'s grace once a sixday at Hollis\'s regard 60', () => {
    const s = fresh();
    s.location = { placeId: 'hive', entryId: 'fromCell' };
    s.t = 110; // Restday eve: due in 22 h
    expect(perform(s, 'rent:grace', { placeId: 'hive', hotspotId: 'stewardOffice' }).ok).toBe(false);
    s.npcs.hollis.regard = 60;
    expect(perform(s, 'rent:grace', { placeId: 'hive', hotspotId: 'stewardOffice' }).ok).toBe(true);
    expect(dueAtH(s)).toBe(132 + HOUSING.grace.hours);
    jump(s, 140);
    expect(s.housing.status).toBe('housed');
    jump(s, 156.1);
    expect(s.housing.status).toBe('arrears');
    s.t = 157;
    expect(perform(s, 'rent:grace', { placeId: 'hive', hotspotId: 'stewardOffice' }).ok).toBe(false); // used this sixday
  });

  it('re-rents after eviction for a 60 deposit plus a sixday', () => {
    const s = fresh();
    lockOut(s);
    s.t = 400;
    stepHousing(s);
    expect(s.housing.status).toBe('evicted');
    s.credits = 1500;
    const r = payRent(s);
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(1500 - 1260);
    expect(s.housing).toMatchObject({ status: 'housed', home: 'cell' });
    expect(dueAtH(s) - s.t).toBeGreaterThanOrEqual(HOUSING.newLeaseMinHours);
  });

  it('moves up to Lantern Close for 220 up front', () => {
    const s = fresh();
    s.credits = 2300;
    s.location = { placeId: 'hive', entryId: 'fromCell' };
    s.t = 33; // Duoday 09:00
    const r = perform(s, 'home:lantern', { placeId: 'hive', hotspotId: 'stewardOffice' });
    expect(r.ok).toBe(true);
    expect(r.busy).toBe(true);
    // Complete the paperwork through the busy machinery.
    advance(s, 1, {});
    expect(s.housing.home).toBe('lanternCell');
    expect(rentCr(s)).toBe(100);
    expect(s.credits).toBe(100);
  });

  it('the sleep hall and the bench carry their risks', () => {
    const s = fresh();
    s.credits = 1000;
    s.inventory.items = { yeastCake: 2, cartridge: 1 };
    let fines = 0;
    for (let i = 0; i < 200; i++) {
      s.credits = 1000;
      const before = s.credits;
      roughNightRisks(s, 'bench');
      if (s.credits < before) fines++;
      s.inventory.items = { yeastCake: 2, cartridge: 1 };
    }
    expect(fines).toBeGreaterThan(30);
    expect(fines).toBeLessThan(90);
  });

  it('a garment on the shelf follows the hold', () => {
    const s = fresh();
    const g = addGarment(s, 'usedTunic', { where: 'shelf' });
    lockOut(s);
    expect(g.where).toBe('hold');
  });
});
