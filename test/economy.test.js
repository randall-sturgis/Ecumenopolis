// P2: money in tenths, prices, the ledger and debts (§6).
import { describe, it, expect } from 'vitest';
import { createState, perform, advance } from '../src/sim/index.js';
import {
  toTenths, canAfford, spend, earn, price, sellValue, totalDebt, borrow, repay, canBorrow, garnishDetail, garnish,
  stepDebts, slateRoom, payDebt, addDebt, ledgerSummary,
} from '../src/sim/economy.js';
import { add, count, remove, carriedSpoiled, takeFood, store, isSpoiled, storeFromPockets, discardSpoiled } from '../src/sim/inventory.js';
import { ECON } from '../src/config.js';

const fresh = () => createState({ seed: 11 });

describe('money in tenths', () => {
  it('starts with 34.0 cr as an integer of tenths', () => {
    const s = fresh();
    expect(s.credits).toBe(340);
    expect(Number.isInteger(s.credits)).toBe(true);
  });

  it('converts and never drifts', () => {
    expect(toTenths(1.5)).toBe(15);
    expect(toTenths(0.1)).toBe(1);
    const s = fresh();
    for (let i = 0; i < 100; i++) spend(s, 0.1, 'coin');
    expect(s.credits).toBe(240);
    expect(Number.isInteger(s.credits)).toBe(true);
  });

  it('refuses to spend what you do not have and writes the ledger', () => {
    const s = fresh();
    expect(spend(s, 35, 'too much')).toBe(false);
    expect(s.credits).toBe(340);
    expect(spend(s, 4, 'noodles')).toBe(true);
    earn(s, 40, 'wage');
    expect(s.credits).toBe(700);
    expect(canAfford(s, 70)).toBe(true);
    expect(canAfford(s, 70.1)).toBe(false);
    const sum = ledgerSummary(s);
    expect(sum.income).toBe(400);
    expect(sum.spending).toBe(40);
  });
});

describe('prices', () => {
  it('reads vendor prices, world mods and the stall markup', () => {
    const s = fresh();
    expect(price(s, 'yeastCake', 'brannoch')).toBe(1.5);
    expect(price(s, 'yeastCake', 'kiosk')).toBe(2);
    expect(price(s, 'greensPouch', 'growers')).toBe(3);
    s.world.mods.price = { yeast: 1.33 };
    expect(price(s, 'yeastCake', 'brannoch')).toBe(2);
    s.world.mods.price = {};
    // Presentable under 40: stallkeepers add 10%.
    const g = s.garments.find((x) => x.where === 'worn');
    g.clean = 10;
    g.wear = 10;
    expect(price(s, 'cartridge', 'apothecary')).toBe(3.3);
    expect(price(s, 'worksSlop', 'canteen')).toBe(2); // the canteen is not a stall
  });

  it('values garments for resale as floor(price × wear/100 × 0.3)', () => {
    expect(sellValue({ id: 'collarSuit', wear: 100 })).toBe(17);
    expect(sellValue({ id: 'workGreys', wear: 60 })).toBe(2);
    expect(sellValue({ id: 'usedTunic', wear: 10 })).toBe(0);
  });

  it('buys through perform and charges the listed price', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 10;
    const r = perform(s, 'buy:yeastCake', { placeId: 'tallowRow', hotspotId: 'brannoch' });
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(325);
    expect(count(s, 'yeastCake')).toBe(1);
  });
});

describe('debts', () => {
  it('lender: 30 now, 36 owed in 6 days, rollover +20%, at most 90 out', () => {
    const s = fresh();
    borrow(s);
    expect(s.credits).toBe(640);
    expect(s.debts.lender.amount).toBe(360);
    expect(s.debts.lender.dueH).toBeCloseTo(s.t + 144);
    borrow(s);
    expect(s.debts.lender.amount).toBe(720);
    expect(canBorrow(s)).not.toBe(true); // 72 + 36 > 90
    s.t = s.debts.lender.dueH + 0.01;
    stepDebts(s);
    expect(s.debts.lender.amount).toBe(864);
    repay(s, 10);
    expect(s.debts.lender.amount).toBe(764);
    s.credits = 5000;
    repay(s);
    expect(s.debts.lender).toBe(null);
  });

  it('garnishes the advance and the slate in full and 25% for the hospital', () => {
    const s = fresh();
    s.debts.advance = 220;
    s.debts.slate = 30;
    s.debts.hospital = 600;
    const { net, parts } = garnishDetail(s, 400);
    // 400 − 220 − 30 = 150; then 25% of the 400 wage = 100 for the hospital.
    expect(net).toBe(50);
    expect(parts.map((p) => p.kind)).toEqual(['advance', 'slate', 'hospital']);
    expect(s.debts).toMatchObject({ advance: 0, slate: 0, hospital: 500 });
    expect(garnish(s, 400)).toBe(300);
    expect(totalDebt(s)).toBe(400);
  });

  it('slate room needs Brannoch\'s regard ≥ 60', () => {
    const s = fresh();
    expect(slateRoom(s)).toBe(0);
    s.npcs.brannoch.regard = 60;
    expect(slateRoom(s)).toBe(toTenths(ECON.debts.slate.maxCr));
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 10;
    const r = perform(s, 'buy:yeastCake', { placeId: 'tallowRow', hotspotId: 'brannoch', slate: true });
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(340);
    expect(s.debts.slate).toBe(15);
  });

  it('adds and pays hospital debt directly', () => {
    const s = fresh();
    addDebt(s, 'hospital', 60);
    expect(s.debts.hospital).toBe(600);
    expect(payDebt(s, 'hospital', 20)).toBe(200);
    expect(s.debts.hospital).toBe(400);
  });

  it('borrows at Fen\'s table through perform', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 12;
    expect(perform(s, 'lender:borrow', { placeId: 'tallowRow', hotspotId: 'sallowFen' }).ok).toBe(true);
    expect(s.credits).toBe(640);
    expect(perform(s, 'lender:repay', { placeId: 'tallowRow', hotspotId: 'sallowFen' }).ok).toBe(true);
    expect(s.debts.lender).toBe(null);
    expect(s.credits).toBe(280);
  });
});

describe('pockets, shelf and spoilage', () => {
  it('pocket food keeps its purchase time and spoils, oldest first', () => {
    const s = fresh();
    s.t = 100;
    add(s, 'greensPouch', 1, 10); // bought long ago: spoiled (keeps 2 days)
    add(s, 'greensPouch', 1, 99);
    expect(count(s, 'greensPouch')).toBe(2);
    expect(carriedSpoiled(s, 'greensPouch')).toBe(true);
    const first = takeFood(s, 'pockets', 'greensPouch');
    expect(first.spoiled).toBe(true);
    expect(carriedSpoiled(s, 'greensPouch')).toBe(false);
    expect(remove(s, 'greensPouch')).toBe(true);
    expect(count(s, 'greensPouch')).toBe(0);
  });

  it('the shelf holds 6 and yeast keeps 4 days', () => {
    const s = fresh();
    expect(s.shelf.length).toBe(2);
    s.t = 4 * 24 - 10 + 0.5;
    expect(isSpoiled(s, s.shelf[0])).toBe(true);
    for (let i = 0; i < 4; i++) expect(store(s, 'algaePaste')).toBe(true);
    expect(store(s, 'algaePaste')).toBe(false);
    add(s, 'doleBar', 1);
    expect(storeFromPockets(s, 'doleBar')).toBe(false);
    expect(discardSpoiled(s)).toBe(2);
    expect(storeFromPockets(s, 'doleBar')).toBe(true);
  });

  it('advance never breaks the integer credits', () => {
    const s = fresh();
    advance(s, 30, { activity: 'idle' });
    expect(Number.isInteger(s.credits)).toBe(true);
  });
});
