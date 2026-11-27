// P1 — the stored needs (§5.1–5.3, 5.5, 5.8): drain rates, the air formula, water, food and sleep quality.
import { describe, it, expect } from 'vitest';
import { createState, perform, advance } from '../src/sim/index.js';
import {
  stepNeeds, airRate, effectiveAq, placeAq, airGrade, variety, sleepQuality, drinkLitres, drawWater, feverChance,
  pourIntoFlask, drinkFromFlask, eatFood, litresToFill, needLevel,
} from '../src/sim/needs.js';
import { onset } from '../src/sim/health.js';

const env = (extra = {}) => ({ activity: 'idle', asleep: false, aq: 55, heat: 1, quality: 0, onShift: false, hurry: false, ...extra });

/** A state with every stored need at 60 and the mask off (so only the rates under test move things). */
function fresh(seed = 1) {
  const s = createState({ seed });
  Object.assign(s.needs, { air: 60, water: 60, food: 60, sleep: 60, health: 60 });
  s.inventory.mask.on = false;
  s.meals = ['yeast', 'algae', 'greens', 'protein'];
  return s;
}

function stepFor(s, hours, e) {
  for (let i = 0; i < hours * 10; i++) stepNeeds(s, 0.1, e);
}

describe('needs: drain rates over 10 h', () => {
  it('awake: water −4/h, food −3.5/h, sleep −4/h; neutral air holds', () => {
    const s = fresh();
    s.needs.water = 80; s.needs.food = 80; s.needs.sleep = 80;
    stepFor(s, 10, env());
    expect(s.needs.water).toBeCloseTo(40, 5);
    expect(s.needs.food).toBeCloseTo(45, 5);
    expect(s.needs.sleep).toBeCloseTo(40, 5);
    expect(s.needs.air).toBeCloseTo(60, 5);
  });

  it('asleep: water −1.5/h, food −1.2/h, rest +11 × quality', () => {
    const s = fresh();
    s.needs.sleep = 10;
    stepFor(s, 5, env({ asleep: true, activity: 'sleep', quality: 1 }));
    expect(s.needs.water).toBeCloseTo(52.5, 5);
    expect(s.needs.food).toBeCloseTo(54, 5);
    expect(s.needs.sleep).toBeCloseTo(65, 5);
    const bench = fresh();
    bench.needs.sleep = 10;
    stepFor(bench, 5, env({ asleep: true, activity: 'sleep', quality: 0.45 }));
    expect(bench.needs.sleep).toBeCloseTo(10 + 11 * 0.45 * 5, 5);
  });

  it('heat, shifts, hurrying, gut fever and bad air multiply the drains', () => {
    const vat = fresh();
    stepFor(vat, 10, env({ heat: 1.25, onShift: true }));
    expect(vat.needs.water).toBeCloseTo(60 - 4 * 1.25 * 10, 5);
    expect(vat.needs.food).toBeCloseTo(60 - 3.5 * 1.2 * 10, 5);
    expect(vat.needs.sleep).toBeCloseTo(60 - 4 * 1.25 * 10, 5);

    const sump = fresh();
    sump.needs.water = 100;
    stepFor(sump, 10, env({ heat: 1.8 }));
    expect(sump.needs.water).toBeCloseTo(100 - 4 * 1.8 * 10, 5);

    const fever = fresh();
    fever.needs.water = 100;
    onset(fever, 'gutFever');
    stepFor(fever, 10, env());
    expect(fever.needs.water).toBeCloseTo(100 - 4 * 1.5 * 10, 5);

    const hurry = fresh();
    hurry.needs.sleep = 100;
    stepFor(hurry, 10, env({ hurry: true }));
    expect(hurry.needs.sleep).toBeCloseTo(100 - 4 * 1.3 * 10, 5);

    const smoky = fresh();
    smoky.needs.sleep = 100;
    smoky.needs.air = 30;
    stepFor(smoky, 1, env({ aq: 55 }));
    expect(smoky.needs.sleep).toBeCloseTo(100 - 4 * 1.25, 5);
  });

  it('sitting rests +3/h', () => {
    const s = fresh();
    stepFor(s, 2, env({ activity: 'sit' }));
    expect(s.needs.sleep).toBeCloseTo(66, 5);
  });
});

describe('needs: air', () => {
  it('follows (effAQ − 55) × 0.25 an hour', () => {
    expect(airRate(55)).toBe(0);
    expect(airRate(38) * 8).toBeCloseTo(-34); // an unmasked vat shift
    expect(airRate(38 + 20) * 8).toBeCloseTo(6); // a masked one
    expect(airRate(60) * 8).toBeCloseTo(10); // a night in the cell
  });

  it('adds 20 to the AQ only while masked with cartridge hours left', () => {
    const s = fresh();
    s.location.placeId = 'vatWorks';
    expect(placeAq(s)).toBe(38);
    expect(effectiveAq(s)).toBe(38);
    s.inventory.mask.on = true;
    expect(effectiveAq(s)).toBe(58);
    s.inventory.mask.cartridgeHours = 0;
    expect(effectiveAq(s)).toBe(38);
  });

  it('runs an 8 h vat shift to about −34 unmasked and +6 masked', () => {
    const bare = fresh();
    bare.needs.air = 80;
    stepFor(bare, 8, env({ aq: 38 }));
    expect(bare.needs.air).toBeCloseTo(46, 4);

    const masked = fresh();
    masked.needs.air = 50;
    masked.inventory.mask = { owned: true, on: true, cartridgeHours: 16 };
    stepFor(masked, 8, env({ aq: 38 }));
    expect(masked.needs.air).toBeCloseTo(56, 4);
    expect(masked.inventory.mask.cartridgeHours).toBeCloseTo(8, 4);
  });

  it('a spent cartridge stops helping mid-shift', () => {
    const s = fresh();
    s.needs.air = 60;
    s.inventory.mask = { owned: true, on: true, cartridgeHours: 2 };
    stepFor(s, 4, env({ aq: 38 }));
    // two masked hours at +0.75, two bare at −4.25
    expect(s.needs.air).toBeCloseTo(60 + 2 * 0.75 - 2 * 4.25, 4);
  });

  it('grades the air and throttles an unpaid cell to 40', () => {
    expect(airGrade(88)).toBe('A');
    expect(airGrade(70)).toBe('B');
    expect(airGrade(48)).toBe('C');
    expect(airGrade(38)).toBe('D');
    expect(airGrade(28)).toBe('E');
    const s = fresh();
    expect(placeAq(s, 'cell')).toBe(60);
    s.housing.status = 'arrears';
    expect(placeAq(s, 'cell')).toBe(40);
    s.housing.status = 'housed';
    s.flags.ventFixed = true;
    expect(placeAq(s, 'cell')).toBe(66);
  });

  it('takes 6 off Tallow Row at rush', () => {
    const s = fresh();
    s.t = 6; // density 1
    expect(placeAq(s, 'tallowRow')).toBe(42);
    s.t = 11; // density 0.6
    expect(placeAq(s, 'tallowRow')).toBe(48);
    s.world.mods.aq.tallowRow = -10;
    expect(placeAq(s, 'tallowRow')).toBe(38);
  });
});

describe('needs: health from the others', () => {
  it('charges health for neglected needs, worst band only', () => {
    const s = fresh();
    Object.assign(s.needs, { air: 20, water: 10, food: 0, sleep: 60, health: 80 });
    stepFor(s, 1, env({ aq: 55 }));
    expect(s.needs.health).toBeCloseTo(80 - 1 - 2 - 4, 5);
    const worse = fresh();
    Object.assign(worse.needs, { air: 5, water: 0, food: 10, sleep: 60, health: 80 });
    stepFor(worse, 1, env({ aq: 55 }));
    expect(worse.needs.health).toBeCloseTo(80 - 3 - 6 - 1.5, 5);
  });

  it('regenerates when all is well, scaled by variety', () => {
    const s = fresh();
    Object.assign(s.needs, { water: 100, food: 100, sleep: 100, health: 50 });
    stepFor(s, 10, env());
    expect(s.needs.health).toBeCloseTo(54, 5); // +0.4/h awake, variety ≥ 3
    const asleep = fresh();
    asleep.needs.health = 50;
    stepFor(asleep, 5, env({ asleep: true, quality: 1 }));
    expect(asleep.needs.health).toBeCloseTo(54, 5); // +0.8/h
    const two = fresh();
    two.meals = ['yeast', 'algae', 'yeast'];
    Object.assign(two.needs, { water: 100, food: 100, sleep: 100, health: 50 });
    stepFor(two, 10, env());
    expect(two.needs.health).toBeCloseTo(50 + 4 * 0.6, 5);
    const one = fresh();
    one.meals = ['yeast', 'yeast'];
    one.needs.health = 50;
    stepFor(one, 10, env());
    expect(one.needs.health).toBeCloseTo(50, 5);
    const ill = fresh();
    ill.needs.health = 50;
    onset(ill, 'exhaustion');
    stepNeeds(ill, 1, env());
    expect(ill.needs.health).toBe(50);
  });

  it('counts variety over the last 8 meals', () => {
    const s = fresh();
    s.meals = [];
    for (const id of ['yeastCake', 'yeastCake', 'algaePaste']) eatFood(s, id);
    expect(variety(s)).toBe(2);
    for (let i = 0; i < 8; i++) eatFood(s, 'yeastCake');
    expect(s.meals.length).toBe(8);
    expect(variety(s)).toBe(1);
  });

  it('levels: warn below 40, critical below 20', () => {
    expect(needLevel(40)).toBe('ok');
    expect(needLevel(39.9)).toBe('warn');
    expect(needLevel(19.9)).toBe('critical');
  });
});

describe('needs: water', () => {
  it('a litre is +30, and grey water gives gut fever about 12% of the time', () => {
    let fevers = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const s = fresh(seed);
      s.needs.water = 0;
      const risk = drawWater(s, 1, 'grey');
      drinkLitres(s, 1, risk);
      expect(s.needs.water).toBeCloseTo(30);
      if (s.body.conditions.some((c) => c.id === 'gutFever')) fevers++;
    }
    expect(fevers / 400).toBeGreaterThan(0.07);
    expect(fevers / 400).toBeLessThan(0.18);
  });

  it('a purifier strip covers the next 4 L drawn', () => {
    const s = fresh();
    s.water.purifiedLitres = 4;
    expect(drawWater(s, 3, 'grey')).toBe(0);
    expect(s.water.purifiedLitres).toBeCloseTo(1);
    expect(drawWater(s, 2, 'grey')).toBeCloseTo(0.06); // half purified
    expect(s.water.purifiedLitres).toBe(0);
    expect(feverChance(0.12, 0)).toBe(0);
    expect(feverChance(0.12, 2)).toBeCloseTo(1 - 0.88 * 0.88);
  });

  it('the flask keeps the risk of what was put in it', () => {
    const s = fresh();
    s.water.flaskLitres = 0;
    s.water.flaskRisk = 0;
    pourIntoFlask(s, 0.5, 0.12);
    pourIntoFlask(s, 0.5, 0);
    expect(s.water.flaskLitres).toBeCloseTo(1);
    expect(s.water.flaskRisk).toBeCloseTo(0.06);
    expect(pourIntoFlask(s, 1, 0)).toBe(0); // full at 1 L
    s.needs.water = 10;
    const { litres } = drinkFromFlask(s, 0.25);
    expect(litres).toBe(0.25);
    expect(s.needs.water).toBeCloseTo(17.5);
    expect(litresToFill(s)).toBeCloseTo(2.75);
  });

  it('the tap gallery draws from the 4 L allotment, after the queue', () => {
    const s = createState({ seed: 5 });
    s.location = { placeId: 'tallowRow', entryId: 'fromHive' };
    s.needs.water = 40;
    const r = perform(s, 'drink:tap', { placeId: 'tallowRow', hotspotId: 'tapGallery' });
    expect(r.ok).toBe(true);
    expect(r.busy).toBe(true);
    expect(r.minutes).toBeGreaterThanOrEqual(5 + 3);
    expect(s.water.allotmentLeft).toBe(4); // nothing yet: you are in the line
    advance(s, 1, { activity: 'idle' });
    expect(s.busy).toBe(null);
    expect(s.needs.water).toBeGreaterThan(90);
    expect(s.water.allotmentLeft).toBeGreaterThan(1.8);
    expect(s.water.allotmentLeft).toBeLessThan(2.05);
  });
});

describe('needs: sleep quality', () => {
  it('multiplies the bed by air, cough, shelter, noise, daybright and calm', () => {
    const s = fresh();
    s.t = 2; // dim
    s.needs.shelter = 80;
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(1);
    expect(sleepQuality(s, 'hall', 'tallowRow')).toBeCloseTo(0.7);
    expect(sleepQuality(s, 'bench', 'tallowRow')).toBeCloseTo(0.45);
    expect(sleepQuality(s, 'lanternCell', 'lanternCell')).toBeCloseTo(1.1);
    s.needs.air = 30;
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(0.8);
    s.needs.air = 60;
    onset(s, 'greyCough');
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(0.85);
    s.body.conditions = [];
    s.needs.shelter = 20;
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(0.9);
    s.needs.shelter = 80;
    s.t = 12; // daybright
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(0.85);
    s.inventory.shade = true;
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(1);
    expect(sleepQuality(s, 'bench', 'tallowRow')).toBeCloseTo(0.45 * 0.85);
    s.body.calmNight = true;
    expect(sleepQuality(s, 'cell', 'cell')).toBeCloseTo(1.1);
  });

  it('a night in the cell: bed at 22:00, the alarm before the shift', () => {
    const s = createState({ seed: 2 });
    s.t = 22;
    s.needs.sleep = 10;
    const r = perform(s, 'sleep', { placeId: 'cell', hotspotId: 'bunk', until: 5.5 });
    expect(r.ok).toBe(true);
    expect(s.busy.untilH).toBeCloseTo(29.5);
    const events = advance(s, 8, { activity: 'idle' });
    expect(s.busy).toBe(null);
    expect(events.some((e) => e.type === 'busy' && e.phase === 'done' && e.actionId === 'sleep')).toBe(true);
    expect(s.needs.sleep).toBeGreaterThan(10 + 7.5 * 11 - 3); // then half an hour awake
    expect(s.stats.nightsHome).toBeGreaterThanOrEqual(1);
  });
});
