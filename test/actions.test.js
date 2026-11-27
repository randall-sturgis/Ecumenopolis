// P2: every livelihood action is built (no stubs), menus show sensible rows, and the commerce actions work.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance, listActions } from '../src/sim/index.js';
import { ACTIONS, NOT_BUILT } from '../src/sim/actions/registry.js';
import { PLACES } from '../src/data/places.js';
import { count } from '../src/sim/inventory.js';

const P2_ACTIONS = [
  'buy', 'sell:garment', 'dole:queue', 'lender:borrow', 'lender:repay', 'shelf:open', 'shelf:store', 'shelf:take',
  'rent:pay', 'rent:prepay', 'rent:grace', 'hold:reclaim', 'home:lantern', 'terminal:bills',
  'wash:hall', 'wash:trough', 'mend:kit', 'outfit:change',
  'work:clockIn', 'work:overtime', 'work:advance', 'work:letter', 'exchange:report', 'exchange:postings',
  'exchange:apply', 'exchange:dayLabour', 'exchange:register', 'exchange:sponsor', 'class:attend', 'study', 'exam:sit',
  'annex:apply', 'permit:kessendine',
];

const fresh = () => createState({ seed: 21 });
const row = (s, t) => {
  s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
  s.t = t;
};

describe('registration', () => {
  it('registers every P2 action with a real start()', () => {
    const s = fresh();
    for (const id of P2_ACTIONS) {
      expect(ACTIONS[id], id).toBeTruthy();
      const r = ACTIONS[id].start ? ACTIONS[id].start : null;
      expect(typeof r, id).toBe('function');
    }
    // None of them answers "Not yet built." when performed from a sensible spot.
    const r = perform(s, 'terminal:bills', { placeId: 'cell', hotspotId: 'terminal' });
    expect(r.text).not.toBe(NOT_BUILT);
  });

  it('lists a menu at every hotspot of every place without throwing', () => {
    const s = fresh();
    for (const place of Object.values(PLACES)) {
      for (const h of place.hotspots) {
        const options = listActions(s, { placeId: place.id, hotspotId: h.id });
        for (const o of options) {
          expect(o.label, `${place.id}/${h.id}/${o.id}`).toBeTruthy();
          if (!o.enabled) expect(o.reason, `${place.id}/${h.id}/${o.id}`).not.toBe('Unavailable.');
        }
      }
    }
  });

  it('shows prices and effects in the shop menus', () => {
    const s = fresh();
    row(s, 10);
    const cakes = listActions(s, { placeId: 'tallowRow', hotspotId: 'brannoch' }).find((o) => o.ctx.arg === 'yeastCake');
    expect(cakes).toMatchObject({ costCr: 1.5, enabled: true });
    expect(cakes.detail).toMatch(/Food \+18/);
    const kiosk = listActions(s, { placeId: 'junction', hotspotId: 'kiosk' }).find((o) => o.ctx.arg === 'cartridge');
    expect(kiosk.costCr).toBe(3.5);
  });
});

describe('commerce', () => {
  it('buys tools that install themselves', () => {
    const s = fresh();
    s.credits = 500;
    row(s, 10);
    const at = { placeId: 'tallowRow' };
    expect(perform(s, 'buy:maskFrame', { ...at, hotspotId: 'apothecary' }).ok).toBe(false); // already owned
    expect(perform(s, 'buy:flask2', { ...at, hotspotId: 'apothecary' }).ok).toBe(true);
    expect(s.water.flaskCap).toBe(2);
    expect(s.water.flaskLitres).toBe(0.5);
    expect(perform(s, 'buy:soap', { ...at, hotspotId: 'apothecary' }).ok).toBe(true);
    expect(s.inventory.soapUses).toBe(5);
    expect(perform(s, 'buy:mendKit', { ...at, hotspotId: 'ragExchange' }).ok).toBe(true);
    expect(s.inventory.mendUses).toBe(5);
    expect(perform(s, 'buy:blackoutShade', { ...at, hotspotId: 'ragExchange' }).ok).toBe(true);
    expect(s.inventory.shade).toBe(true);
    expect(perform(s, 'buy:cartridge', { ...at, hotspotId: 'apothecary' }).ok).toBe(true);
    expect(count(s, 'cartridge')).toBe(1);
  });

  it('eats on-the-spot meals at Pell\'s, which refuses the shabby', () => {
    const s = fresh();
    row(s, 12);
    s.needs.food = 30;
    const r = perform(s, 'buy:noodleBowl', { placeId: 'tallowRow', hotspotId: 'pell' });
    expect(r.ok).toBe(true);
    expect(s.needs.food).toBe(62);
    expect(r.busy).toBe(true);
    expect(s.meals[s.meals.length - 1]).toBe('algae');
    advance(s, 0.5, {});
    const g = s.garments.find((x) => x.where === 'worn');
    g.clean = 5;
    g.wear = 5;
    expect(perform(s, 'buy:noodleBowl', { placeId: 'tallowRow', hotspotId: 'pell' }).ok).toBe(false);
  });

  it('queues for the dole once a day and is handed a bar', () => {
    const s = fresh();
    row(s, 16.2);
    const r = perform(s, 'dole:queue', { placeId: 'tallowRow', hotspotId: 'provisionHall' });
    expect(r.ok).toBe(true);
    expect(r.activity).toBe('queue');
    const mins = (s.busy.untilH - s.t) * 60;
    expect(mins).toBeGreaterThanOrEqual(60);
    expect(mins).toBeLessThanOrEqual(90);
    advance(s, 1.6, {});
    expect(count(s, 'doleBar')).toBe(1);
    expect(perform(s, 'dole:queue', { placeId: 'tallowRow', hotspotId: 'provisionHall' }).ok).toBe(false);
    s.t = 24 + 15;
    expect(perform(s, 'dole:queue', { placeId: 'tallowRow', hotspotId: 'provisionHall' }).ok).toBe(false); // closed
  });

  it('gives two bars on the Name-Day', () => {
    const s = fresh();
    row(s, 16.2);
    s.world.active.push({ id: 'nameDay', untilH: 40 });
    perform(s, 'dole:queue', { placeId: 'tallowRow', hotspotId: 'provisionHall' });
    advance(s, 1.6, {});
    expect(count(s, 'doleBar')).toBe(2);
  });

  it('moves food and spare clothes between the pockets and the shelf at home', () => {
    const s = fresh();
    s.location = { placeId: 'cell', entryId: 'start' };
    const at = { placeId: 'cell', hotspotId: 'shelf' };
    expect(perform(s, 'shelf:take', { ...at, index: 0 }).ok).toBe(true);
    expect(count(s, 'yeastCake')).toBe(1);
    expect(s.shelf.length).toBe(1);
    expect(perform(s, 'shelf:store', { ...at, arg: 'yeastCake' }).ok).toBe(true);
    expect(s.shelf.length).toBe(2);
    expect(s.shelf[1].boughtAt).toBe(-10); // keeps its purchase time
    const tunic = s.garments.find((g) => g.where === 'shelf');
    expect(perform(s, 'shelf:take', { ...at, uid: tunic.uid }).ok).toBe(true);
    expect(tunic.where).toBe('carried');
    expect(perform(s, 'shelf:open', at).after).toEqual({ panel: 'pockets' });
    s.location = { placeId: 'hive', entryId: 'fromCell' };
    expect(perform(s, 'shelf:store', { placeId: 'hive', arg: 'yeastCake' }).ok).toBe(false);
  });

  it('reads the postings and the bills', () => {
    const s = fresh();
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 10;
    const r = perform(s, 'exchange:postings', { placeId: 'exchange', hotspotId: 'laborExchange' });
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/2,906 applicants/);
    s.location = { placeId: 'cell', entryId: 'start' };
    const b = perform(s, 'terminal:bills', { placeId: 'cell', hotspotId: 'terminal' });
    expect(b.text).toMatch(/Paid until Restday 12:00/);
  });

  it('the cell terminal offers study only once the course has begun', () => {
    const s = fresh();
    const ids = () => listActions(s, { placeId: 'cell', hotspotId: 'terminal' }).map((o) => o.id);
    expect(ids()).not.toContain('study');
    s.job.classes = 1;
    expect(ids()).toContain('study');
  });

  it('the Labor Exchange menu works around its hours: classes run 18–20 upstairs', () => {
    const s = fresh();
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 24 + 18.1; // Duoday
    const cls = listActions(s, { placeId: 'exchange', hotspotId: 'laborExchange' }).find((o) => o.id === 'class:attend');
    expect(cls.enabled).toBe(true);
    expect(cls.costCr).toBe(10);
  });
});
