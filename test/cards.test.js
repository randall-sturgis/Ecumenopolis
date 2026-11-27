// P3: cards (§8.3) — the decks are big enough and well formed, the effects vocabulary does what it says,
// dealing respects the pools and their conditions, and choosing applies a choice exactly once.
import { describe, it, expect } from 'vitest';
import { createState } from '../src/sim/index.js';
import { CARDS, cardDef } from '../src/data/cards.js';
import { NPCS } from '../src/data/npcs.js';
import { ITEMS } from '../src/data/items.js';
import { PLACES } from '../src/data/places.js';
import { CONDITIONS } from '../src/sim/health.js';
import { applyEffects, offer, choose, dealCard, queueCard, stepCards, eligible } from '../src/sim/cards.js';

const KEYS = new Set(['credits', 'needs', 'standing', 'regard', 'minutes', 'item', 'condition', 'flag', 'log', 'chance']);
const fresh = (seed = 11) => createState({ seed });

function walkEffects(effects, visit) {
  if (!effects) return;
  visit(effects);
  if (effects.chance) {
    walkEffects(effects.chance.effects, visit);
    walkEffects(effects.chance.else, visit);
  }
}

describe('the decks', () => {
  const pool = (p) => CARDS.filter((c) => c.pool === p);

  it('has at least 20 shift, 10 queue and 40 moment cards', () => {
    expect(pool('shift').length).toBeGreaterThanOrEqual(20);
    expect(pool('queue').length).toBeGreaterThanOrEqual(10);
    expect(pool('moment').length).toBeGreaterThanOrEqual(40);
  });

  it('has at least as many kind moments as unkind ones', () => {
    const kind = pool('moment').filter((c) => c.kind === 'kind').length;
    const unkind = pool('moment').filter((c) => c.kind === 'unkind').length;
    expect(kind).toBeGreaterThanOrEqual(unkind);
    expect(kind).toBeGreaterThanOrEqual(20);
  });

  it('uses unique ids, a title, text and at least one choice', () => {
    const ids = CARDS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const card of CARDS) {
      expect(card.title, card.id).toBeTruthy();
      expect(card.text.length, card.id).toBeGreaterThan(20);
      expect(card.choices.length, card.id).toBeGreaterThan(0);
    }
  });

  it('uses only the effects vocabulary, real people, items, conditions and places', () => {
    for (const card of CARDS) {
      for (const place of card.when?.places ?? []) expect(PLACES[place], `${card.id} place ${place}`).toBeTruthy();
      for (const npcId of Object.keys(card.when?.regard ?? {})) expect(NPCS[npcId], card.id).toBeTruthy();
      for (const choice of card.choices) {
        expect(choice.label, card.id).toBeTruthy();
        walkEffects(choice.effects, (e) => {
          for (const key of Object.keys(e)) expect(KEYS.has(key), `${card.id}: ${key}`).toBe(true);
          for (const npcId of Object.keys(e.regard ?? {})) expect(NPCS[npcId], `${card.id} regard ${npcId}`).toBeTruthy();
          if (e.item) expect(ITEMS[e.item.id], `${card.id} item`).toBeTruthy();
          if (e.condition) expect(CONDITIONS[e.condition], `${card.id} condition`).toBeTruthy();
        });
      }
    }
  });

  it('always offers a choice that costs nothing', () => {
    for (const card of CARDS) {
      expect(card.choices.some((c) => !(c.effects?.credits < 0)), card.id).toBe(true);
    }
  });
});

describe('applyEffects', () => {
  it('moves credits in tenths, needs, standing, regard, items, flags and the log', () => {
    const s = fresh();
    const credits = s.credits;
    const air = s.needs.air;
    const events = applyEffects(s, { credits: -1.5, needs: { air: -6, shelter: 50 }, standing: 3, regard: { tobin: 5 }, item: { id: 'yeastCake', qty: 2 }, flag: { drawing: true }, log: 'A line.' });
    expect(s.credits).toBe(credits - 15);
    expect(s.needs.air).toBeCloseTo(air - 6);
    expect(s.job.standing).toBe(53);
    expect(s.npcs.tobin.regard).toBe(25);
    expect(s.inventory.items.yeastCake).toBe(2);
    expect(s.flags.drawing).toBe(true);
    expect(events.some((e) => e.type === 'money' && e.delta === -15)).toBe(true);
    expect(events.some((e) => e.type === 'log' && e.text === 'A line.')).toBe(true);
    expect(s.log.at(-1).text).toBe('A line.');
  });

  it('never takes credits below zero', () => {
    const s = fresh();
    s.credits = 5;
    applyEffects(s, { credits: -2 });
    expect(s.credits).toBe(0);
  });

  it('starts a condition', () => {
    const s = fresh();
    const events = applyEffects(s, { condition: 'greyCough' });
    expect(s.body.conditions.some((c) => c.id === 'greyCough')).toBe(true);
    expect(events.some((e) => e.type === 'condition' && e.phase === 'onset')).toBe(true);
  });

  it('turns extra minutes into a wait when idle, and stretches a busy action otherwise', () => {
    const s = fresh();
    applyEffects(s, { minutes: 30 }, { label: 'A drill' });
    expect(s.busy.activity).toBe('wait');
    expect(s.busy.untilH - s.t).toBeCloseTo(0.5);
    const until = s.busy.untilH;
    applyEffects(s, { minutes: -10 });
    expect(s.busy.untilH).toBeCloseTo(until - 10 / 60);
  });

  it('resolves chance branches deterministically for a seed', () => {
    const outcome = (seed) => {
      const s = fresh(seed);
      const out = [];
      for (let i = 0; i < 20; i++) {
        applyEffects(s, { chance: { p: 0.5, effects: { log: 'yes' }, else: { log: 'no' } } });
        out.push(s.log.at(-1).text);
      }
      return out.join(',');
    };
    expect(outcome(5)).toBe(outcome(5));
    expect(outcome(5)).toMatch(/yes/);
    expect(outcome(5)).toMatch(/no/);
  });
});

describe('dealing and choosing', () => {
  it('offers only cards whose conditions fit', () => {
    const s = fresh();
    s.location = { placeId: 'vatWorks', entryId: 'fromJunction' };
    for (let i = 0; i < 30; i++) {
      s.pendingCard = null;
      const card = offer(s, 'shift', { placeId: 'vatWorks' });
      expect(card).toBeTruthy();
      expect(card.pool).toBe('shift');
      expect(card.when.jobs).toContain('vatTender');
    }
  });

  it('deals nothing while a card is pending', () => {
    const s = fresh();
    dealCard(s, 'tallyCheck');
    expect(offer(s, 'shift', { force: true })).toBeNull();
  });

  it('keeps clerk and duct cards off a vat tender', () => {
    const s = fresh();
    for (const card of CARDS.filter((c) => c.when?.jobs && !c.when.jobs.includes('vatTender'))) {
      expect(eligible(s, card, { placeId: 'vatWorks' }), card.id).toBe(false);
    }
  });

  it('respects place and coughing conditions on moments', () => {
    const s = fresh();
    const tapCough = CARDS.find((c) => c.id === 'tapCough');
    s.location.placeId = 'tallowRow';
    s.needs.air = 80;
    expect(eligible(s, tapCough)).toBe(false);
    s.needs.air = 30;
    expect(eligible(s, tapCough)).toBe(true);
    s.location.placeId = 'hive';
    expect(eligible(s, tapCough)).toBe(false);
  });

  it('applies a choice once and clears the card', () => {
    const s = fresh();
    s.location.placeId = 'tallowRow';
    dealCard(s, 'placeForSale', 'queue');
    s.busy = { actionId: 'drink:tap', ctx: {}, startH: s.t, untilH: s.t + 1, activity: 'queue', label: 'Tap' };
    const before = s.credits;
    const r = choose(s, 0);
    expect(r.ok).toBe(true);
    expect(s.pendingCard).toBeNull();
    expect(s.credits).toBe(before - 10);
    expect(s.busy.untilH).toBeCloseTo(s.t + 1 - 20 / 60);
    expect(choose(s, 0).ok).toBe(false);
  });

  it('refuses a choice you cannot afford and keeps the card', () => {
    const s = fresh();
    s.credits = 0;
    dealCard(s, 'placeForSale', 'queue');
    const r = choose(s, 0);
    expect(r.ok).toBe(false);
    expect(s.pendingCard?.cardId).toBe('placeForSale');
    expect(choose(s, 1).ok).toBe(true);
  });

  it('queues cards behind a pending one and deals them when free', () => {
    const s = fresh();
    dealCard(s, 'heldLift');
    queueCard(s, 'goal:seeTheSky', 'goal');
    expect(s.pendingCard.cardId).toBe('heldLift');
    const r = choose(s, 0);
    expect(r.events.some((e) => e.type === 'card' && e.cardId === 'goal:seeTheSky')).toBe(true);
    expect(s.pendingCard.cardId).toBe('goal:seeTheSky');
    choose(s, 0);
    expect(stepCards(s)).toEqual([]);
  });

  it('caps moments at three a day and never deals one during a long jump', () => {
    const s = fresh();
    s.location.placeId = 'tallowRow';
    s.world.lastEvalT = s.t;
    s.world.roamSince = s.t - 1;
    let dealt = 0;
    for (let i = 0; i < 200; i++) {
      s.pendingCard = null;
      if (offer(s, 'moment', { placeId: 'tallowRow' })) dealt++;
    }
    expect(dealt).toBe(3);
    const t = fresh();
    t.location.placeId = 'tallowRow';
    t.world.lastEvalT = t.t - 0.1; // a bulk advance's substep
    t.world.roamSince = t.t - 1;
    for (let i = 0; i < 200; i++) expect(offer(t, 'moment', { placeId: 'tallowRow' })).toBeNull();
  });
});

describe('generated cards', () => {
  it('builds goal, story and sixday cards from their ids', () => {
    expect(cardDef('goal:seeTheSky').title).toBe('The sky');
    expect(cardDef('story:heatGoes:Mira').text).toContain('Mira');
    const six = cardDef('sixday:31:2000:1500:5:4:23456:7:lean');
    expect(six.title).toBe('Sixday 31');
    expect(six.text).toContain('Earned 200 cr. Spent 150 cr.');
    expect(six.text).toContain('23,460');
    expect(six.choices).toHaveLength(1);
    expect(cardDef('goal:nonsense')).toBeNull();
    expect(cardDef('nope')).toBeNull();
  });
});
