// Kessendine additions: the laundry drop, selling collars to the outfitter, the steam counter, and promotion from
// clerk to senior clerk; and that a save from before all four loads and uses them.
import { describe, it, expect } from 'vitest';
import { createState, migrate, perform, listActions, advance } from '../src/sim/index.js';
import { hire, canClockIn, stepWork, addPosting } from '../src/sim/work.js';
import { addGarment, wear, worn, count } from '../src/sim/inventory.js';
import { stepClothing, laundryTickets, presentable } from '../src/sim/clothing.js';
import { sellValue, toTenths, price } from '../src/sim/economy.js';
import { laundryReadyText, ticketCollectable } from '../src/sim/clothing.js';
import { JOBS, isClerkJob, CLERK_JOBS, PROMOTIONS, sameJobFamily } from '../src/data/jobs.js';
import { ITEMS, GARMENTS } from '../src/data/items.js';
import { PLACES } from '../src/data/places.js';
import { CARDS } from '../src/data/cards.js';
import { CLOTHING, JOBS as J } from '../src/config.js';
import { dayOf } from '../src/sim/clock.js';

const KESS = 'kessendine';
const at = (hotspotId) => ({ placeId: KESS, hotspotId });
/** Ostrevane t for a Kessendine local hour on a game day (Kessendine runs 3 h ahead). */
const kessTime = (day, localHour) => (day - 1) * 24 + localHour - 3;

/** A clerk on the concourse: a worn collar, a spare collar and the work greys in the bag, 200 cr. */
function clerkOnConcourse(seed = 11) {
  const s = createState({ seed });
  Object.assign(s.needs, { air: 80, water: 80, food: 50, sleep: 90, health: 90 });
  s.job.certificate = true;
  s.job.letter = true;
  hire(s, 'clerk');
  s.credits = toTenths(200);
  const suit = addGarment(s, 'collarSuit', { clean: 85, wear: 80 });
  wear(s, suit.uid); // the work greys go to the bag
  const spare = addGarment(s, 'collarSuit', { clean: 40, wear: 70, where: 'carried' });
  s.t = kessTime(2, 13); // Duoday, 13:00 Kessendine
  s.location = { placeId: KESS, entryId: 'fromGate' };
  s.permits.kessendineDay = dayOf(s.t);
  return { s, suit, spare };
}

const rows = (s, hotspotId, id) => listActions(s, at(hotspotId)).filter((o) => o.id === id);

describe('the concourse has the new counters', () => {
  it('lists the laundry drop and the steam counter with hours, and the outfitter buys', () => {
    const spots = Object.fromEntries(PLACES.kessendine.hotspots.map((h) => [h.id, h]));
    expect(spots.laundryDrop.actions).toEqual(['laundry:drop', 'laundry:collect']);
    expect(spots.laundryDrop.hours).toEqual([6, 20]);
    expect(spots.steamCounter.actions).toEqual(['buy:steamedDumplings', 'buy:cressRoll']);
    expect(spots.steamCounter.hours).toEqual([7, 20]);
    expect(spots.outfitter.actions).toContain('sell:garment');
    // The old ids are untouched.
    for (const id of ['annexDesk', 'outfitter', 'teaKiosk', 'bench', 'carrels']) expect(spots[id]).toBeTruthy();
  });
});

describe('the laundry drop', () => {
  it('offers one row per spare garment, never the one you wear', () => {
    const { s, suit, spare } = clerkOnConcourse();
    const drop = rows(s, 'laundryDrop', 'laundry:drop');
    const uids = drop.map((o) => o.ctx.uid);
    expect(uids).toContain(spare.uid);
    expect(uids).not.toContain(suit.uid);
    expect(drop.every((o) => o.enabled)).toBe(true);
    expect(drop[0].costCr).toBe(CLOTHING.laundry.costCr);
    expect(perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: suit.uid }).ok).toBe(false);
  });

  it('takes the garment and the fee, gives a ticket, and hands it back clean and pressed when ready', () => {
    const { s, spare } = clerkOnConcourse();
    const before = s.credits;
    const r = perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Ready from 19:00');
    expect(s.credits).toBe(before - toTenths(CLOTHING.laundry.costCr));
    expect(Number.isInteger(s.credits)).toBe(true);
    expect(s.ledger.at(-1)).toMatchObject({ delta: -50, reason: 'Laundry' });
    expect(s.garments.some((g) => g.uid === spare.uid)).toBe(false);
    expect(laundryTickets(s)).toHaveLength(1);
    expect(laundryTickets(s)[0].readyH).toBeCloseTo(s.t + CLOTHING.laundry.readyHours);
    expect(s.busy).toBeNull(); // a drop-off, not a sit-and-wait

    // Not yet.
    s.t += 2;
    const early = rows(s, 'laundryDrop', 'laundry:collect');
    expect(early).toHaveLength(1);
    expect(early[0].enabled).toBe(false);
    expect(early[0].reason).toContain('Not ready until 19:00');
    expect(perform(s, 'laundry:collect', { ...at('laundryDrop'), ticket: spare.uid }).ok).toBe(false);

    // Ready: back in the bag, clean, dry and pressed a little.
    s.t += 4;
    const r2 = perform(s, 'laundry:collect', { ...at('laundryDrop'), ticket: spare.uid });
    expect(r2.ok).toBe(true);
    const back = s.garments.find((g) => g.uid === spare.uid);
    expect(back).toMatchObject({ id: 'collarSuit', where: 'carried', clean: 100, wear: 75, wetUntilH: 0 });
    expect(laundryTickets(s)).toHaveLength(0);
    // Clean enough for the Annex desk once worn.
    expect(rows(s, 'laundryDrop', 'laundry:collect')).toHaveLength(0);
  });

  it('keeps the garment exactly as it was while it is away (no soiling, no theft, no hold)', () => {
    const { s, spare } = clerkOnConcourse();
    perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid });
    const snapshot = { ...laundryTickets(s)[0].garment };
    stepClothing(s, 30);
    expect(laundryTickets(s)[0].garment).toEqual(snapshot);
    // A new garment never takes the uid of one at the laundry.
    s.inventory.nextUid = Number(spare.uid.slice(1));
    const fresh = addGarment(s, 'usedTunic');
    expect(fresh.uid).not.toBe(spare.uid);
  });

  it('is shut outside its hours, both ways; a late drop is ready from the next opening', () => {
    const { s, spare } = clerkOnConcourse();
    s.t = kessTime(2, 16.5);
    const r = perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Ready from 06:00 tomorrow');
    s.t = kessTime(2, 23);
    const shut = perform(s, 'laundry:collect', { ...at('laundryDrop'), ticket: spare.uid });
    expect(shut.ok).toBe(false);
    expect(shut.text).toContain('Closed');
    expect(laundryReadyText(kessTime(2, 22.5), kessTime(3, 2))).toBe('06:00, Kessendine time');
    s.t = kessTime(3, 6.25);
    expect(perform(s, 'laundry:collect', { ...at('laundryDrop'), ticket: spare.uid }).ok).toBe(true);
  });

  it('thinks of it once when it comes ready', () => {
    const { s, spare } = clerkOnConcourse();
    perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid });
    s.t += 6.5; // 19:30 Kessendine: done and the counter still open
    const ev = stepClothing(s, 0.1);
    expect(ev.some((e) => e.text?.includes('Kessendine laundry will have your Kessendine collar suit'))).toBe(true);
    expect(stepClothing(s, 0.1).some((e) => e.text?.includes('laundry'))).toBe(false);
  });

  // Review fix: everything said about a ticket follows the counter's hours, not just the 6 h wash.
  it('says nothing is ready while the counter is shut; the thought waits for it to open', () => {
    const { s, spare } = clerkOnConcourse();
    s.t = kessTime(2, 17); // done at 23:00 Kessendine, when the counter is shut
    const r = perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid });
    expect(r.text).toContain('Ready from 06:00 tomorrow, Kessendine time.');
    const tk = laundryTickets(s)[0];
    const thought = () => s.log.filter((l) => l.kind === 'thought' && l.text.includes('Kessendine laundry'));
    for (const h of [23, 24.5, 29.9]) { // 23:00, 00:30, 05:54 Kessendine
      s.t = kessTime(2, h);
      stepClothing(s, 0.1);
      expect(thought(), `at ${h}`).toHaveLength(0);
      expect(ticketCollectable(s, tk)).toBe(false);
      const row = rows(s, 'laundryDrop', 'laundry:collect')[0];
      expect(row.detail).toBe('Ticket · collect from 06:00 tomorrow, Kessendine time'.replace(' tomorrow', h >= 24 ? '' : ' tomorrow'));
      expect(row.enabled).toBe(false);
    }
    s.t = kessTime(3, 6);
    stepClothing(s, 0.1);
    expect(thought()).toHaveLength(1);
    expect(ticketCollectable(s, tk)).toBe(true);
    expect(rows(s, 'laundryDrop', 'laundry:collect')[0].detail).toBe('Ticket · ready · clean and pressed');
    // Done but left past closing: not "ready" again until the next morning, and no second thought.
    s.t = kessTime(3, 21);
    stepClothing(s, 0.1);
    expect(thought()).toHaveLength(1);
    expect(ticketCollectable(s, tk)).toBe(false);
    expect(rows(s, 'laundryDrop', 'laundry:collect')[0].detail).toBe('Ticket · collect from 06:00 tomorrow, Kessendine time');
  });

  it('gives the time of day in Kessendine time wherever it says one', () => {
    const { s, spare } = clerkOnConcourse();
    const drop = rows(s, 'laundryDrop', 'laundry:drop').find((o) => o.ctx.uid === spare.uid);
    expect(drop.detail).toBe('Clean → 100, pressed · ready from 19:00, Kessendine time');
    perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid });
    s.t += 1;
    expect(rows(s, 'laundryDrop', 'laundry:collect')[0].reason).toBe('Not ready until 19:00, Kessendine time.');
  });

  it('treats the plural work greys as plural', () => {
    const { s } = clerkOnConcourse();
    const greys = s.garments.find((g) => g.id === 'workGreys');
    const r = perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: greys.uid });
    expect(r.text).toContain('your work greys, pins a numbered ticket to them and');
    s.t += 6;
    const back = perform(s, 'laundry:collect', { ...at('laundryDrop'), ticket: greys.uid });
    expect(back.text).toContain('Your work greys come back over the counter');
    const suit = s.garments.find((g) => g.where === 'carried' && g.id === 'collarSuit');
    expect(perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: suit.uid }).text).toContain('ticket to it and');
  });

  it('puts no price on the placeholder row when nothing is spare', () => {
    const { s } = clerkOnConcourse();
    s.garments = s.garments.filter((g) => g.where === 'worn');
    const [row] = rows(s, 'laundryDrop', 'laundry:drop');
    expect(row.enabled).toBe(false);
    expect(row.costCr).toBe(0);
    expect(row.detail).toBeUndefined();
    expect(row.reason).toContain('Nothing spare');
  });

  it('refuses torn things, a fourth ticket, and empty pockets', () => {
    const { s, spare } = clerkOnConcourse();
    spare.wear = 0;
    expect(perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: spare.uid }).ok).toBe(false);
    spare.wear = 50;
    const extra = [addGarment(s, 'usedTunic'), addGarment(s, 'usedTunic')];
    for (const g of [spare, ...extra]) expect(perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: g.uid }).ok).toBe(true);
    const greys = s.garments.find((g) => g.id === 'workGreys');
    const fourth = perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: greys.uid });
    expect(fourth.ok).toBe(false);
    expect(fourth.text).toContain('tickets already');
    s.credits = 10;
    laundryTickets(s).splice(0);
    expect(perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: greys.uid }).ok).toBe(false);
  });
});

describe('selling collars to the outfitter', () => {
  it('buys only spare collar suits, by wear and cleanliness, and never above its new price', () => {
    const { s, spare } = clerkOnConcourse();
    const sell = rows(s, 'outfitter', 'sell:garment');
    expect(sell.map((o) => o.ctx.uid)).toEqual([spare.uid]); // not the work greys, not the worn suit
    // 58 × 0.5 × 0.70 × (0.5 + 0.5 × 0.40) = 14.2 → 14; the Rag Exchange would give floor(58 × 0.7 × 0.3) = 12.
    expect(sellValue(spare, 'outfitter')).toBe(14);
    expect(sellValue(spare)).toBe(12);
    expect(sell[0].detail).toBe('+14 cr');
    expect(sellValue({ id: 'collarSuit', clean: 100, wear: 100 }, 'outfitter')).toBe(29);
    expect(sellValue({ id: 'collarSuit', clean: 100, wear: 100 }, 'outfitter')).toBeLessThan(GARMENTS.collarSuit.price);
    expect(sellValue({ id: 'workGreys', clean: 100, wear: 100 }, 'outfitter')).toBe(0);
    const before = s.credits;
    const r = perform(s, 'sell:garment', { ...at('outfitter'), uid: spare.uid });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('outfitter');
    expect(s.credits - before).toBe(140);
    expect(s.garments.some((g) => g.uid === spare.uid)).toBe(false);
  });

  it('turns away a worn-out collar, and says so when there is nothing it would buy', () => {
    const { s, spare } = clerkOnConcourse();
    spare.wear = 30;
    const r = perform(s, 'sell:garment', { ...at('outfitter'), uid: spare.uid });
    expect(r.ok).toBe(false);
    expect(r.text).toContain('rags');
    // The refused row shows its reason and no "+0 cr" (the Rag Exchange would still pay for it).
    const refused = rows(s, 'outfitter', 'sell:garment').find((o) => o.ctx.uid === spare.uid);
    expect(refused.enabled).toBe(false);
    expect(refused.detail).toBeUndefined();
    expect(sellValue(spare)).toBeGreaterThan(0);
    s.garments.splice(s.garments.indexOf(spare), 1);
    const none = rows(s, 'outfitter', 'sell:garment');
    expect(none).toHaveLength(1);
    expect(none[0].enabled).toBe(false);
    expect(none[0].reason).toContain('collar suits');
  });

  it('pays the same as the Rag Exchange at clean 20, more above it and less below (DESIGN §6.4)', () => {
    for (const wear of [40, 70, 100]) {
      const at20 = { id: 'collarSuit', wear, clean: 20 };
      expect(sellValue(at20, 'outfitter'), `wear ${wear}`).toBe(sellValue(at20));
      expect(sellValue({ ...at20, clean: 60 }, 'outfitter')).toBeGreaterThan(sellValue({ ...at20, clean: 60 }));
      expect(sellValue({ ...at20, clean: 0 }, 'outfitter')).toBeLessThan(sellValue({ ...at20, clean: 0 }));
    }
  });

  it('leaves the Rag Exchange as it was', () => {
    const { s, spare } = clerkOnConcourse();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 24 + 10;
    const sell = listActions(s, { placeId: 'tallowRow', hotspotId: 'ragExchange' }).filter((o) => o.id === 'sell:garment');
    expect(sell.length).toBe(2); // the spare suit and the work greys
    expect(sell.find((o) => o.ctx.uid === spare.uid).detail).toBe('+12 cr');
    expect(sellValue({ id: 'collarSuit', wear: 100 })).toBe(17);
    const r = perform(s, 'sell:garment', { placeId: 'tallowRow', hotspotId: 'ragExchange', uid: spare.uid });
    expect(r.text).toContain('Rag Exchange');
  });
});

describe('the steam counter', () => {
  it('sells hot dumplings eaten at the counter and a cress roll that keeps, neither of them yeast', () => {
    const { s } = clerkOnConcourse();
    const buy = listActions(s, at('steamCounter'));
    expect(buy.map((o) => o.ctx.arg)).toEqual(['steamedDumplings', 'cressRoll']);
    expect(buy.every((o) => o.enabled)).toBe(true);
    expect(price(s, 'steamedDumplings', 'steamCounter')).toBe(6);
    expect(price(s, 'cressRoll', 'steamCounter')).toBe(5.5);
    expect(ITEMS.steamedDumplings.tags[0]).not.toBe(ITEMS.spicedLoaf.tags[0]);
    expect(ITEMS.cressRoll.tags[0]).not.toBe(ITEMS.spicedLoaf.tags[0]);

    const food = s.needs.food;
    const credits = s.credits;
    const r = perform(s, 'buy:steamedDumplings', at('steamCounter'));
    expect(r.ok).toBe(true);
    expect(s.credits).toBe(credits - 60);
    expect(s.needs.food).toBe(food + 34);
    expect(s.meals.at(-1)).toBe('protein');
    expect(s.busy?.untilH).toBeCloseTo(s.t + 15 / 60);
    s.busy = null;

    expect(perform(s, 'buy:cressRoll', at('steamCounter')).ok).toBe(true);
    expect(count(s, 'cressRoll')).toBe(1);
    expect(s.inventory.bought.cressRoll).toHaveLength(1);
  });

  it('is shut in the evening', () => {
    const { s } = clerkOnConcourse();
    s.t = kessTime(2, 21);
    const r = perform(s, 'buy:steamedDumplings', at('steamCounter'));
    expect(r.ok).toBe(false);
    expect(r.text).toContain('Closed');
  });
});

describe('promotion at the Annex', () => {
  /** A clerk on the eve of a Primday, standing high, `sixdays` already counted. */
  const eve = (sixdays = 2, standing = 90) => {
    const { s } = clerkOnConcourse();
    s.job.standing = standing;
    s.job.highStandingSixdays = sixdays;
    s.job.lastDay = 6;
    s.job.lastShiftDay = 6;
    s.t = 6 * 24 + 0.05; // day 7, Primday, before the shift
    return s;
  };

  it('makes a clerk a senior clerk after 3 sixdays at ≥ 80, standing kept', () => {
    const s = eve();
    const ev = stepWork(s, 0.05);
    expect(ev.some((e) => e.type === 'job' && e.kind === 'promoted' && e.jobId === 'seniorClerk')).toBe(true);
    expect(s.job.id).toBe('seniorClerk');
    expect(s.job.standing).toBe(90);
    expect(s.job.highStandingSixdays).toBe(0);
    expect(s.job.pass).toBe(true);
    expect(s.log.at(-1).text).toMatch(/^Senior clerk\./);
    expect(JOBS.seniorClerk.wageCr).toBeGreaterThan(JOBS.clerk.wageCr);
    // Today's shift is still worked: the post did not restart.
    expect(s.job.lastShiftDay).toBe(6); // unchanged by the promotion
  });

  it('does not promote below 80, nor past senior clerk', () => {
    const low = eve(2, 70);
    stepWork(low, 0.05);
    expect(low.job.id).toBe('clerk');
    expect(low.job.highStandingSixdays).toBe(0);
    const senior = eve(5);
    senior.job.id = 'seniorClerk';
    stepWork(senior, 0.05);
    expect(senior.job.id).toBe('seniorClerk');
    expect(PROMOTIONS.vatTender.to).toBe('leadTender');
  });

  it('is still a clerk everywhere a clerk is meant', () => {
    const s = eve();
    stepWork(s, 0.05);
    expect(isClerkJob(s.job.id)).toBe(true);
    expect(CLERK_JOBS).toEqual(['clerk', 'seniorClerk']);
    // Same desk, same shift, same dress line.
    expect(JOBS.seniorClerk).toMatchObject({ placeId: 'kessendine', clockHotspot: 'annexDesk', soilKind: 'clerk' });
    expect(JOBS.seniorClerk.shift).toEqual(JOBS.clerk.shift);
    expect(JOBS.seniorClerk.requires.presentable).toBeGreaterThanOrEqual(JOBS.clerk.requires.presentable);
    s.t = kessTime(7, 7.5);
    s.permits.kessendineDay = 7;
    expect(presentable(s, KESS)).toBeGreaterThanOrEqual(70);
    expect(canClockIn(s, { placeId: KESS })).toBe(true);
    const desk = listActions(s, at('annexDesk'));
    expect(desk.some((o) => o.id === 'annex:apply')).toBe(false);
    expect(desk.find((o) => o.id === 'work:clockIn')?.enabled).toBe(true);
    // The clerks' shift cards still come.
    const clerkCards = CARDS.filter((c) => c.when?.jobs?.includes('clerk'));
    expect(clerkCards.length).toBeGreaterThan(4);
    for (const c of clerkCards) expect(c.when.jobs).toContain('seniorClerk');
    // Applying at the Exchange still knows Annex posts go to the desk.
    expect(J.exchange.applyChance.seniorClerk).toBe(0);
  });

  it('does not offer a senior clerk the clerk posting at the Exchange', () => {
    const s = eve();
    stepWork(s, 0.05);
    expect(s.job.id).toBe('seniorClerk');
    addPosting(s, 'clerk');
    addPosting(s, 'ductCrew');
    s.location = { placeId: 'exchange', entryId: 'fromJunction' };
    s.t = 7 * 24 + 9;
    const apply = listActions(s, { placeId: 'exchange', hotspotId: 'laborExchange' }).filter((o) => o.id === 'exchange:apply');
    expect(apply.some((o) => o.label.includes('Clerk'))).toBe(false);
    expect(apply.some((o) => o.label.includes('Duct crew'))).toBe(true);
    expect(sameJobFamily('clerk', 'seniorClerk')).toBe(true);
    expect(sameJobFamily('leadTender', 'vatTender')).toBe(true);
    expect(sameJobFamily('clerk', 'ductCrew')).toBe(false);
  });

  it('a senior clerk is paid the senior wage', () => {
    const s = eve();
    stepWork(s, 0.05);
    s.t = kessTime(7, 7.9);
    s.permits.kessendineDay = 7;
    const r = perform(s, 'work:clockIn', at('annexDesk'));
    expect(r.ok).toBe(true);
    const before = s.credits;
    let guard = 0;
    while ((s.busy || s.pendingCard) && guard++ < 400) {
      if (s.pendingCard) s.pendingCard = null;
      else advance(s, 0.25, { activity: 'shift' });
    }
    expect(s.job.shift).toBeNull();
    const wage = s.ledger.find((e) => e.reason === `Wage, ${JOBS.seniorClerk.name}`);
    expect(wage).toBeTruthy();
    expect([toTenths(J.wages.seniorClerk), Math.round(toTenths(J.wages.seniorClerk) * J.payLowMul)]).toContain(wage.delta);
    expect(s.credits - before).toBeGreaterThanOrEqual(wage.delta - 30); // the clerks' tea card may cost a credit or two
  });
});

describe('an existing save (from before these additions)', () => {
  /** A late-game clerk as an older build would have saved it: no laundry list, nothing of the new things. */
  function oldSave({ sixdays = 3, standing = 86 } = {}) {
    const { s, suit, spare } = clerkOnConcourse(29);
    s.job.standing = standing;
    s.job.highStandingSixdays = sixdays;
    s.credits = 4123; // 412.3 cr
    delete s.inventory.laundry;
    const data = JSON.parse(JSON.stringify(s));
    expect('laundry' in data.inventory).toBe(false);
    return { data, suit, spare };
  }

  it('loads with an empty laundry list and nothing lost', () => {
    const { data, suit, spare } = oldSave();
    const s = migrate(data);
    expect(s).not.toBeNull();
    expect(s.inventory.laundry).toEqual([]);
    expect(s.credits).toBe(4123);
    expect(s.job).toMatchObject({ id: 'clerk', standing: 86, highStandingSixdays: 3, pass: true, certificate: true });
    expect(worn(s).uid).toBe(suit.uid);
    expect(s.garments.map((g) => g.uid)).toEqual(data.garments.map((g) => g.uid));
    expect(s.location.placeId).toBe(KESS);
    // A list that is missing at run time (a hand-edited save) is made, not tripped over.
    delete s.inventory.laundry;
    expect(rows(s, 'laundryDrop', 'laundry:collect')).toHaveLength(0);
    expect(rows(s, 'laundryDrop', 'laundry:drop').some((o) => o.enabled)).toBe(true);
    expect(spare.uid).toBeTruthy();
  });

  it('can use every new action', () => {
    const { data, spare } = oldSave();
    const s = migrate(data);
    const greys = s.garments.find((g) => g.id === 'workGreys');
    expect(perform(s, 'laundry:drop', { ...at('laundryDrop'), uid: greys.uid }).ok).toBe(true);
    expect(perform(s, 'sell:garment', { ...at('outfitter'), uid: spare.uid }).ok).toBe(true);
    expect(perform(s, 'buy:cressRoll', at('steamCounter')).ok).toBe(true);
    expect(perform(s, 'buy:steamedDumplings', at('steamCounter')).ok).toBe(true);
    s.busy = null;
    s.t += CLOTHING.laundry.readyHours;
    expect(perform(s, 'laundry:collect', { ...at('laundryDrop'), ticket: greys.uid }).ok).toBe(true);
    expect(s.credits).toBe(4123 - 50 + 140 - 55 - 60);
    expect(Number.isInteger(s.credits)).toBe(true);
  });

  it('promotes at the next Primday when already eligible', () => {
    const { data } = oldSave({ sixdays: 3, standing: 86 });
    const s = migrate(data);
    s.t = 6 * 24 - 1.5; // Restday 22:30, Ostrevane
    s.job.lastDay = 6;
    s.job.lastShiftDay = 6;
    s.location = { placeId: 'kessGate', entryId: 'fromConcourse' };
    const t0 = s.t;
    let guard = 0;
    while (s.t < t0 + 2 && guard++ < 100) {
      if (s.pendingCard) s.pendingCard = null;
      advance(s, 0.25, { activity: 'idle' });
    }
    expect(dayOf(s.t)).toBe(7);
    expect(s.job.id).toBe('seniorClerk');
    expect(s.job.standing).toBeGreaterThanOrEqual(80);
    expect(s.log.some((e) => e.text.startsWith('Senior clerk.'))).toBe(true);
  });
});

describe('review fixes: words and the world', () => {
  it('the clerk ledger card no longer calls a senior clerk new', () => {
    const card = CARDS.find((c) => c.id === 'clerkLedger');
    expect(JSON.stringify(card)).not.toMatch(/new collar/);
    const tea = CARDS.find((c) => c.id === 'clerkTea');
    expect(JSON.stringify(tea)).not.toMatch(/up for senior/);
  });

  it('says the stall lines only at an open stall that is in the place', async () => {
    const { STALL_BARKS, BARKS } = await import('../src/world/crowd.js');
    const spots = new Set(PLACES.kessendine.hotspots.map((h) => h.id));
    for (const id of Object.keys(STALL_BARKS)) expect(spots.has(id), id).toBe(true);
    const all = Object.values(BARKS).flat();
    for (const line of Object.values(STALL_BARKS).flat()) {
      expect(all).not.toContain(line); // not in the place-wide pools (which play at any hour, and at the gate)
      expect(line.length).toBeLessThan(140);
    }
    expect(BARKS.kessendine.length).toBeGreaterThanOrEqual(3);
  });
});
