// P2: garments, presentable with dress norms, soiling, washing and mending (§5.6).
import { describe, it, expect } from 'vitest';
import { createState, perform, advance } from '../src/sim/index.js';
import { presentable, suits, soil, stepClothing, garmentPresentable, normFor } from '../src/sim/clothing.js';
import { addGarment, wear, worn } from '../src/sim/inventory.js';

const fresh = () => createState({ seed: 2 });
const setWorn = (s, clean, wearV) => Object.assign(worn(s), { clean, wear: wearV });

describe('presentable', () => {
  it('is 0.6 × clean + 0.4 × wear', () => {
    const s = fresh();
    expect(presentable(s, 'ostrevane')).toBeCloseTo(0.6 * 55 + 0.4 * 60);
    setWorn(s, 100, 100);
    expect(presentable(s, 'ostrevane')).toBe(100);
  });

  it('applies the dress norms: only a suit suits Kessendine', () => {
    expect(suits('ostrevane', 'ostrevane')).toBe(true);
    expect(suits('work', 'ostrevane')).toBe(true);
    expect(suits('work', 'kessendine')).toBe(false);
    expect(suits('kessendine', 'ostrevane')).toBe(true);
    const s = fresh();
    setWorn(s, 100, 100);
    expect(presentable(s, 'kessendine')).toBeCloseTo(70);
    expect(presentable(s, 'kessGate')).toBeCloseTo(70); // by place id
    const suit = addGarment(s, 'collarSuit');
    wear(s, suit.uid);
    expect(presentable(s, 'kessendine')).toBe(100);
    expect(presentable(s, 'tallowRow')).toBe(100);
  });

  it('takes 10 for a mask in Kessendine and 10 for a rash; torn caps at 15', () => {
    const s = fresh();
    const suit = addGarment(s, 'collarSuit');
    wear(s, suit.uid);
    s.inventory.mask.on = true;
    expect(presentable(s, 'kessendine')).toBe(90);
    expect(presentable(s, 'ostrevane')).toBe(100);
    s.inventory.mask.on = false;
    s.body.conditions.push({ id: 'skinRash', sinceH: 0, untilH: 72, treated: false });
    expect(presentable(s, 'ostrevane')).toBe(90);
    s.body.conditions = [];
    suit.wear = 0;
    expect(presentable(s, 'ostrevane')).toBe(15);
  });

  it('the current place sets the norm by default', () => {
    const s = fresh();
    setWorn(s, 100, 100);
    s.location = { placeId: 'kessendine', entryId: 'fromGate' };
    expect(normFor(s)).toBe('kessendine');
    expect(presentable(s)).toBeCloseTo(70);
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    expect(presentable(s)).toBe(100);
  });

  it('scores a garment on its own for the mirror', () => {
    expect(garmentPresentable({ id: 'usedTunic', clean: 60, wear: 50 })).toBeCloseTo(56);
    expect(garmentPresentable({ id: 'usedTunic', clean: 60, wear: 50 }, 'kessendine')).toBeCloseTo(39.2);
  });
});

describe('decay', () => {
  it('soils by the shift table', () => {
    const s = fresh();
    setWorn(s, 100, 100);
    soil(s, 'vat');
    expect(worn(s)).toMatchObject({ clean: 80, wear: 96 });
    soil(s, 'duct');
    expect(worn(s)).toMatchObject({ clean: 56, wear: 88 });
    soil(s, 'clerk');
    soil(s, 'dayLabour');
    expect(worn(s)).toMatchObject({ clean: 36, wear: 84 });
  });

  it('wears off shift at −0.5 clean, −0.1 wear an hour', () => {
    const s = fresh();
    setWorn(s, 100, 100);
    stepClothing(s, 10);
    expect(worn(s).clean).toBeCloseTo(95);
    expect(worn(s).wear).toBeCloseTo(99);
  });

  it('spreads a shift\'s soiling over its hours', () => {
    const s = fresh();
    setWorn(s, 100, 100);
    s.job.shift = { jobId: 'vatTender', startH: 6.5, endH: 14.5, clockedInH: 6.5, soilKind: 'vat' };
    s.t = 7;
    for (let i = 0; i < 80; i++) stepClothing(s, 0.1);
    expect(worn(s).clean).toBeCloseTo(80);
    expect(worn(s).wear).toBeCloseTo(96);
  });
});

describe('tending clothes', () => {
  it('wash-hall: 2 cr, 45 min, clean → 100', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 16;
    const r = perform(s, 'wash:hall', { placeId: 'tallowRow', hotspotId: 'washHall' });
    expect(r.ok).toBe(true);
    expect(r.busy).toBe(true);
    expect(s.busy.untilH - s.t).toBeCloseTo(0.75);
    expect(s.credits).toBe(320);
    advance(s, 0.8, {});
    expect(worn(s).clean).toBeGreaterThan(99);
  });

  it('wash-hall is closed at night', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 22;
    expect(perform(s, 'wash:hall', { placeId: 'tallowRow', hotspotId: 'washHall' }).ok).toBe(false);
  });

  it('trough: 2 L and soap, clean → 80, wet 6 h; a wet garment cannot be worn', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 16;
    const spare = addGarment(s, 'usedTunic', { where: 'carried' });
    const greys = worn(s);
    const r = perform(s, 'wash:trough', { placeId: 'tallowRow', hotspotId: 'tapGallery', uid: greys.uid });
    expect(r.ok).toBe(true);
    expect(s.water.allotmentLeft).toBe(2);
    expect(s.inventory.soapUses).toBe(0);
    expect(worn(s).uid).toBe(spare.uid); // changed into the dry spare first
    advance(s, 0.7, {});
    expect(greys.clean).toBe(80);
    expect(greys.wetUntilH).toBeGreaterThan(s.t);
    expect(wear(s, greys.uid)).toBe(false);
    s.t = greys.wetUntilH + 0.01;
    expect(wear(s, greys.uid)).toBe(true);
  });

  it('trough refuses without a dry spare, soap or water', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 16;
    const greys = worn(s);
    expect(perform(s, 'wash:trough', { placeId: 'tallowRow', hotspotId: 'tapGallery', uid: greys.uid }).ok).toBe(false);
    s.water.allotmentLeft = 1;
    const spare = addGarment(s, 'usedTunic', { where: 'carried', clean: 40 });
    expect(perform(s, 'wash:trough', { placeId: 'tallowRow', hotspotId: 'tapGallery', uid: spare.uid }).ok).toBe(false);
  });

  it('mend: one kit use, wear +20 up to 85', () => {
    const s = fresh();
    s.inventory.mendUses = 2;
    s.t = 16;
    const r = perform(s, 'mend:kit', { placeId: 'cell', uid: worn(s).uid });
    expect(r.ok).toBe(true);
    advance(s, 0.7, {});
    expect(worn(s).wear).toBeGreaterThanOrEqual(79);
    expect(s.inventory.mendUses).toBe(1);
    perform(s, 'mend:kit', { placeId: 'cell', uid: worn(s).uid });
    advance(s, 0.7, {});
    expect(worn(s).wear).toBeCloseTo(85, 1);
  });

  it('outfit:change swaps at the hook; the old one goes on the shelf at home', () => {
    const s = fresh();
    s.location = { placeId: 'cell', entryId: 'start' };
    const tunic = s.garments.find((g) => g.id === 'plainTunic');
    const greys = worn(s);
    const r = perform(s, 'outfit:change', { placeId: 'cell', hotspotId: 'hook', uid: tunic.uid });
    expect(r.ok).toBe(true);
    advance(s, 0.1, {});
    expect(worn(s).uid).toBe(tunic.uid);
    expect(greys.where).toBe('shelf');
  });

  it('buys and sells garments at the Rag Exchange', () => {
    const s = fresh();
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.t = 10;
    expect(perform(s, 'buy:usedTunic', { placeId: 'tallowRow', hotspotId: 'ragExchange' }).ok).toBe(true);
    expect(s.credits).toBe(270);
    const t = s.garments.find((g) => g.id === 'usedTunic');
    expect(t).toMatchObject({ clean: 60, wear: 50, where: 'carried' });
    t.wear = 100;
    expect(perform(s, 'sell:garment', { placeId: 'tallowRow', hotspotId: 'ragExchange', uid: t.uid }).ok).toBe(true);
    expect(s.credits).toBe(290);
    expect(s.garments.some((g) => g.uid === t.uid)).toBe(false);
  });
});
