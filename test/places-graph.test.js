// The place graph is whole (§12): exits land on real entries, every hotspot action resolves, buy/talk args
// are real, NPC schedules point at real spots, and every place can be reached from the cell.
import { describe, it, expect } from 'vitest';
import { PLACES } from '../src/data/places.js';
import { itemDef } from '../src/data/items.js';
import { NPCS } from '../src/data/npcs.js';
import { createState, listActions, perform, canUseExit, advance, select } from '../src/sim/index.js';
import { resolveAction, ACTIONS } from '../src/sim/actions/registry.js';

const places = Object.values(PLACES);

// Every action id named in §11.1 must be registered by the skeleton.
const LISTED_ACTIONS = [
  'eat', 'drink:tap', 'drink:flask', 'drink:grey', 'fill:flask', 'use:purifier', 'use:item', 'sleep', 'sit', 'wait',
  'mask:toggle', 'observe', 'observe:vent', 'oxygen:booth',
  'infirmary:queue', 'hospital:consult', 'hospital:payDebt',
  'travel', 'travel:habit', 'busy:abandon', 'lift:panel',
  'buy', 'sell:garment', 'dole:queue', 'lender:borrow', 'lender:repay', 'shelf:open',
  'rent:pay', 'rent:prepay', 'rent:grace', 'hold:reclaim', 'home:lantern', 'terminal:bills',
  'wash:hall', 'wash:trough', 'mend:kit', 'outfit:change',
  'work:clockIn', 'work:overtime', 'work:advance', 'work:letter', 'exchange:report', 'exchange:postings',
  'exchange:apply', 'exchange:dayLabour', 'exchange:register', 'exchange:sponsor', 'class:attend', 'study',
  'exam:sit', 'annex:apply', 'permit:kessendine',
  'talk', 'favour', 'dice', 'coin:drop', 'read:board', 'read:news', 'read:plaque', 'telescope', 'card:choose',
  'upperside:enter',
];

function anchorIds(place) {
  return [...place.entries, ...place.exits.map((e) => e.id), ...place.hotspots.map((h) => h.id)];
}

describe('places graph', () => {
  it('has the twelve required places', () => {
    const required = ['cell', 'hive', 'tallowRow', 'infirmary', 'junction', 'vatWorks', 'exchange', 'terraces', 'sump', 'kessGate', 'kessendine', 'overlook'];
    for (const id of required) expect(PLACES[id], id).toBeTruthy();
    for (const [id, place] of Object.entries(PLACES)) expect(place.id).toBe(id);
  });

  it('every exit lands on an existing place and entry', () => {
    for (const place of places) {
      for (const exit of place.exits) {
        if (exit.locked) {
          expect(typeof exit.locked, `${place.id}.${exit.id}`).toBe('string');
          continue;
        }
        expect(PLACES[exit.to], `${place.id}.${exit.id} → ${exit.to}`).toBeTruthy();
        expect(PLACES[exit.to].entries, `${place.id}.${exit.id} entry ${exit.entry}`).toContain(exit.entry);
        expect(['walk', 'lift', 'express', 'freight']).toContain(exit.mode);
        expect(exit.minutes).toBeGreaterThan(0);
      }
    }
  });

  it('anchor ids are unique within each place', () => {
    for (const place of places) {
      const ids = anchorIds(place);
      expect(new Set(ids).size, place.id).toBe(ids.length);
    }
  });

  it('registers every action listed in the design', () => {
    for (const id of LISTED_ACTIONS) expect(ACTIONS[id], id).toBeTruthy();
  });

  it('every hotspot action resolves in the registry', () => {
    for (const place of places) {
      for (const hotspot of place.hotspots) {
        for (const action of hotspot.actions) {
          expect(resolveAction(action), `${place.id}.${hotspot.id}: ${action}`).toBeTruthy();
        }
      }
    }
  });

  it('every buy: arg is an item and every talk: arg is a person', () => {
    for (const place of places) {
      for (const hotspot of place.hotspots) {
        for (const action of hotspot.actions) {
          const r = resolveAction(action);
          if (r.id === 'buy') expect(itemDef(r.arg), `${place.id}.${hotspot.id}: ${action}`).toBeTruthy();
          if (r.id === 'talk' || r.id === 'favour') expect(NPCS[r.arg], `${place.id}.${hotspot.id}: ${action}`).toBeTruthy();
        }
      }
    }
  });

  it('every NPC schedule points at an existing place and spot', () => {
    for (const npc of Object.values(NPCS)) {
      expect(npc.schedule.length, npc.id).toBeGreaterThan(0);
      for (const slot of npc.schedule) {
        const place = PLACES[slot.placeId];
        expect(place, `${npc.id} → ${slot.placeId}`).toBeTruthy();
        expect(anchorIds(place), `${npc.id} spot ${slot.spot}`).toContain(slot.spot);
      }
    }
  });

  it('every place is reachable from the cell', () => {
    const seen = new Set(['cell']);
    const queue = ['cell'];
    while (queue.length) {
      const here = PLACES[queue.shift()];
      for (const exit of here.exits) {
        if (exit.to && !exit.locked && !seen.has(exit.to)) {
          seen.add(exit.to);
          queue.push(exit.to);
        }
      }
      // Places entered by an action (the Upperside hatch) count as reached from the place offering it.
      for (const place of places) {
        if (place.enteredBy && !seen.has(place.id) && here.hotspots.some((h) => h.actions.includes(place.enteredBy))) {
          seen.add(place.id);
          queue.push(place.id);
        }
      }
    }
    for (const place of places) expect(seen.has(place.id), place.id).toBe(true);
  });

  it('every menu builds and every action runs without throwing', () => {
    for (const place of places) {
      for (const hotspot of place.hotspots) {
        const options = listActions(createState({ seed: 1 }), { placeId: place.id, hotspotId: hotspot.id });
        for (const option of options) {
          const state = createState({ seed: 1 });
          state.location = { placeId: place.id, entryId: place.entries[0] };
          const r = perform(state, option.id, option.ctx);
          expect(typeof r.ok, `${place.id}.${hotspot.id}: ${option.id}`).toBe('boolean');
          expect(Array.isArray(r.events)).toBe(true);
          advance(state, 0.5, { activity: 'idle' });
        }
      }
      for (const exit of place.exits) {
        const state = createState({ seed: 1 });
        state.location = { placeId: place.id, entryId: place.entries[0] };
        const check = canUseExit(state, place.id, exit.id);
        expect(typeof check.ok).toBe('boolean');
        expect(listActions(state, { placeId: place.id, exitId: exit.id }).length).toBe(1);
      }
    }
  });

  it('the stub world is walkable: cell to the vat works by travel', () => {
    const state = createState({ seed: 7 });
    const hops = [['cell', 'door'], ['hive', 'toRow'], ['tallowRow', 'toJunction'], ['junction', 'rideWorks']];
    for (const [placeId, exitId] of hops) {
      expect(state.location.placeId).toBe(placeId);
      const r = perform(state, 'travel', { placeId, exitId });
      expect(r.ok, `${placeId}.${exitId}: ${r.text}`).toBe(true);
      const events = advance(state, 1, { activity: 'idle' });
      expect(events.some((e) => e.type === 'arrive')).toBe(true);
    }
    expect(state.location.placeId).toBe('vatWorks');
    expect(state.credits).toBe(330); // one 1 cr fare
    for (const key of Object.keys(select)) expect(() => select[key](state)).not.toThrow();
  });
});
