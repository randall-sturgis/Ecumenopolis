// Regression tests for the sim review fixes: rent and Lantern Close, grace and the late fee, standing from
// any source, Fen's per-loan due dates, refunds on abandoning a paid wait, postings, desk work and rest,
// early clock-in, the obligation line, and the card conditions that keep text true to the moment.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance, select } from '../src/sim/index.js';
import { stepHousing, payRent, owed, canGrace, grantGrace, moveToLantern, dueAtH } from '../src/sim/housing.js';
import { borrow, stepDebts, repay } from '../src/sim/economy.js';
import { stepWork, clockIn, postings, SHIFT_ACTION } from '../src/sim/work.js';
import { applyEffects, eligible, offer } from '../src/sim/cards.js';
import { cardDef } from '../src/data/cards.js';
import { stepNpcs } from '../src/sim/npcs.js';
import { fillTemplate } from '../src/sim/news.js';
import { sectorPopulation } from '../src/sim/census.js';
import { FAR_SECTORS } from '../src/data/sectors.js';
import { big } from '../src/core/format.js';
import { HOUSING, JOBS as J } from '../src/config.js';

const fresh = (seed = 5) => {
  const s = createState({ seed });
  Object.assign(s.needs, { air: 80, water: 80, food: 80, sleep: 90, health: 90 });
  return s;
};

describe('housing', () => {
  it('the first Lantern sixday adds a sixday past the rent already paid', () => {
    const s = fresh();
    s.credits = 3000;
    s.t = 34;
    const before = s.housing.paidUntilH;
    expect(moveToLantern(s).ok).toBe(true);
    expect(s.housing.paidUntilH).toBe(before + 144);
  });

  it('grace refuses once the due time is more than a day gone, and keeps the late fee owing', () => {
    const s = fresh();
    s.npcs.hollis.regard = 70;
    s.t = 133; // Restday 13:00: an hour into arrears
    stepHousing(s);
    expect(s.housing.status).toBe('arrears');
    expect(owed(s).fee).toBe(60);
    expect(canGrace(s)).toBe(true);
    grantGrace(s);
    expect(s.housing.status).toBe('housed');
    s.credits = 5000;
    const c0 = s.credits;
    expect(payRent(s).ok).toBe(true);
    expect(c0 - s.credits).toBe(660 + 60); // the sixday and the fee
    expect(s.housing.lateFeeCharged).toBe(false);

    const t = fresh();
    t.npcs.hollis.regard = 70;
    t.t = 178; // Duoday 10:00, 46 h past due
    stepHousing(t);
    expect(canGrace(t)).toMatch(/Past grace/);
  });
});

describe('standing from any source', () => {
  it('a card that takes standing to 0 off shift dismisses on the next step', () => {
    const s = fresh();
    s.job.standing = 4;
    applyEffects(s, { standing: -6 });
    advance(s, 0.2);
    expect(s.job.id).toBe(null);
  });

  it('standing that reaches 0 on shift loses the post when the shift ends, even after a good shift', () => {
    const s = fresh();
    s.location = { placeId: 'vatWorks', entryId: 'x' };
    s.t = 6.4;
    expect(clockIn(s, { placeId: 'vatWorks', hotspotId: 'timeClock' }).ok).toBe(true);
    s.job.standing = 3;
    applyEffects(s, { standing: -5 });
    while (s.job.shift) {
      Object.assign(s.needs, { air: 80, water: 80, food: 80, sleep: 90, health: 90 });
      advance(s, 0.25);
      s.pendingCard = null;
    }
    expect(s.job.id).toBe(null);
  });

  it('a standing under 15 from a card brings the written warning', () => {
    const s = fresh();
    s.job.standing = 16;
    applyEffects(s, { standing: -4 });
    stepWork(s, 0.01);
    expect(s.job.warned).toBe(true);
  });
});

describe("Fen's book", () => {
  it('a second loan has its own six days; only the overdue line rolls over', () => {
    const s = fresh();
    s.t = 10;
    borrow(s);
    s.t = 154;
    borrow(s);
    expect(s.debts.lender.amount).toBe(720);
    s.t = 155;
    stepDebts(s);
    expect(s.debts.lender.amount).toBe(360 + 432);
    expect(s.debts.lender.dueH).toBeCloseTo(154 + 144);
    s.credits = 5000;
    repay(s);
    expect(s.debts.lender).toBe(null);
  });
});

describe('abandoning a paid wait', () => {
  it('hands back the Upperside permit fee', () => {
    const s = fresh();
    s.permits.sponsor = true;
    s.credits = 5000;
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 10;
    const r = perform(s, 'exchange:sponsor', { placeId: 'exchange', hotspotId: 'laborExchange', kind: 'permit' });
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(1000);
    advance(s, 0.1);
    expect(perform(s, 'busy:abandon').ok).toBe(true);
    expect(s.credits).toBe(5000);
    expect(s.permits.upperside).toBeFalsy();
  });
});

describe('postings, desk work, early clock-in', () => {
  it('a jobOpening posting is on the board as soon as the event begins', () => {
    const s = fresh();
    s.world.upcoming = [{ id: 'jobOpening', fromH: 24, untilH: 168 }];
    advance(s, 24.5 - s.t);
    expect(postings(s).length).toBe(1);
    expect(postings(s)[0].untilH).toBeLessThanOrEqual(168);
  });

  it('study at the terminal drains rest like any waking hour', () => {
    const s = fresh();
    s.job.classes = 3;
    s.location = { placeId: 'cell', entryId: 'door' };
    s.t = 40;
    s.needs.sleep = 50;
    expect(perform(s, 'study', { placeId: 'cell', hotspotId: 'terminal' }).ok).toBe(true);
    advance(s, 1);
    expect(s.needs.sleep).toBeLessThan(50);
  });

  it('clocking in early does not soil the clothes at the shift rate before the bell', () => {
    const run = (at) => {
      const s = fresh();
      s.location = { placeId: 'vatWorks', entryId: 'x' };
      s.t = at;
      s.garments[0].clean = 100;
      clockIn(s, { placeId: 'vatWorks', hotspotId: 'timeClock' });
      advance(s, 6.5 - at);
      return s.garments[0].clean;
    };
    expect(run(5.5)).toBeGreaterThan(99); // an hour waiting: ordinary off-shift wear only
  });
});

describe('the obligation line', () => {
  it('says late, with the deadline, between the bell and the end of the late window', () => {
    const s = fresh(1);
    advance(s, 7.2 - s.t);
    const o = select.nextObligation(s);
    expect(o.text).toBe('Late for shift 06:30 · clock in by 08:30');
    expect(o.overdue).toBe(true);
    const t = fresh(1);
    advance(t, 8.6 - t.t);
    expect(select.nextObligation(t).text).toMatch(/^Shift Duoday 06:30/);
  });

  it('a card that keeps you past the bell moves the shift end too', () => {
    const s = fresh();
    s.location = { placeId: 'vatWorks', entryId: 'x' };
    s.t = 6.4;
    clockIn(s, { placeId: 'vatWorks', hotspotId: 'timeClock' });
    applyEffects(s, { minutes: 40 });
    expect(s.job.shift.endH).toBeCloseTo(s.busy.untilH);
    expect(select.nextObligation(s).text).toBe('On shift · until 15:10');
  });
});

describe('cards fit the moment', () => {
  it('the mask strap needs a mask on; the break cake needs a cake', () => {
    const s = fresh();
    expect(eligible(s, cardDef('maskStrap'), { jobId: 'vatTender' })).toBe(false);
    s.inventory.mask.owned = true;
    s.inventory.mask.on = true;
    expect(eligible(s, cardDef('maskStrap'), { jobId: 'vatTender' })).toBe(true);
    s.inventory.items = {};
    expect(eligible(s, cardDef('breakCake'), { jobId: 'vatTender' })).toBe(false);
  });

  it('through the wall only for hive-cell tenants; end-of-shift cards only late in the shift', () => {
    const s = fresh();
    s.location = { placeId: 'hive', entryId: 'x' };
    s.t = 19;
    expect(eligible(s, cardDef('neighbourRow'))).toBe(true);
    s.housing.home = 'lanternCell';
    expect(eligible(s, cardDef('neighbourRow'))).toBe(false);
    expect(eligible(s, cardDef('souringVat'), { jobId: 'vatTender', shiftPhase: 'mid' })).toBe(false);
    expect(eligible(s, cardDef('souringVat'), { jobId: 'vatTender', shiftPhase: 'late' })).toBe(true);
  });

  it('one-off shift stories do not come round again', () => {
    const s = fresh();
    s.job.id = 'clerk';
    const seen = {};
    for (let day = 1; day <= 60; day++) {
      s.t = day * 24 + 12;
      s.pendingCard = null;
      const card = offer(s, 'shift', { jobId: 'clerk', placeId: 'kessendine', shiftPhase: 'mid' });
      if (card) seen[card.id] = (seen[card.id] ?? 0) + 1;
    }
    expect(seen.clerkTea ?? 0).toBeLessThanOrEqual(1);
    expect(seen.clerkFile ?? 0).toBeLessThanOrEqual(1);
  });

  it("the sister's letter waits for 300 cr (not 30), and the desk line is a clerk's", () => {
    const s = fresh();
    s.job.id = null;
    s.location = { placeId: 'cell', entryId: 'door' };
    s.world.letterDueDay = 1;
    s.credits = 340;
    s.t = 30;
    stepNpcs(s, 29.9);
    expect(s.pendingCard).toBe(null);
    s.credits = 3000;
    s.world.letterIndex = 2;
    s.job.id = 'vatTender';
    stepNpcs(s, 29.95);
    expect(s.pendingCard?.cardId).toBe('sisterLetter3Managing');
  });

  it("Hollis's sign comes out level, with the sixday's own figures", () => {
    const card = cardDef('hollisSign:3:1:2:2');
    expect(card.title).toBe('The population sign');
    expect(card.choices[0].effects.log).toMatch(/^"Three births and one new tenant\. Two deaths and two departures/);
  });
});

describe('news', () => {
  it('the bulletin population is the sector population; far sectors are not local ones', () => {
    const s = fresh();
    expect(fillTemplate(s, '{sectorPop}')).toBe(big(sectorPopulation(s.t)));
    expect(FAR_SECTORS).not.toContain('Marrow Reach');
    expect(FAR_SECTORS).not.toContain('Ostrevane');
  });
});

describe('the day-labour drum', () => {
  it('takes names from 05:00 for the 06:00 draw', () => {
    const s = fresh();
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 5.1;
    expect(perform(s, 'exchange:dayLabour', { placeId: 'exchange', hotspotId: 'laborExchange' }).ok).toBe(true);
  });
});

void dueAtH; void HOUSING; void J; void SHIFT_ACTION;
