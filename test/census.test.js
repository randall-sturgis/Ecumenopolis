// P3: census, sectors, stops and news (§7.4, §8.5).
import { describe, it, expect } from 'vitest';
import { createState } from '../src/sim/index.js';
import { planetPopulation, sectorPopulation, birthsToday, placeCensus, placeCensusAt, censusLines } from '../src/sim/census.js';
import { dailyNews, fillTemplate } from '../src/sim/news.js';
import { SECTORS, RING_STOPS, MY_STOPS, OFFICES } from '../src/data/sectors.js';
import { TEMPLATES } from '../src/data/news.js';
import { PLACES } from '../src/data/places.js';
import { NEWS } from '../src/config.js';

describe('census', () => {
  it('only ever grows', () => {
    let last = planetPopulation(0);
    let lastSector = sectorPopulation(0);
    for (let t = 0.37; t < 24 * 60; t += 0.37) {
      const p = planetPopulation(t);
      const q = sectorPopulation(t);
      expect(p).toBeGreaterThanOrEqual(last);
      expect(q).toBeGreaterThanOrEqual(lastSector);
      last = p;
      lastSector = q;
    }
    expect(last).toBeGreaterThan(planetPopulation(0));
  });

  it('starts near forty-one billion', () => {
    expect(planetPopulation(0)).toBe(41206113904);
    expect(birthsToday(12)).toBeGreaterThan(0);
  });

  it('has a census line for every place', () => {
    for (const id of Object.keys(PLACES)) {
      const c = placeCensus(id);
      expect(c.label, id).toBeTruthy();
      expect(c.value, id).toBeGreaterThan(0);
      expect(placeCensusAt(id, 30).value, id).toBeGreaterThanOrEqual(0);
      expect(censusLines(id, 30).length, id).toBeGreaterThan(0);
    }
  });

  it('gives every place an Observe note', () => {
    for (const place of Object.values(PLACES)) expect(place.observe?.length, place.id).toBeGreaterThan(40);
  });
});

describe('sectors and stops', () => {
  it('names at least 120 sectors, all different', () => {
    expect(SECTORS.length).toBeGreaterThanOrEqual(120);
    expect(new Set(SECTORS).size).toBe(SECTORS.length);
    expect(SECTORS[0]).toBe('Ostrevane');
    expect(OFFICES.length).toBeGreaterThanOrEqual(4);
  });

  it('lists 140 Ring Line stops with your five lit', () => {
    expect(RING_STOPS).toHaveLength(140);
    expect(new Set(RING_STOPS.map((s) => s.name)).size).toBe(140);
    expect(RING_STOPS.filter((s) => s.placeId)).toHaveLength(MY_STOPS.length);
    for (const s of RING_STOPS) if (!s.placeId) expect(s.note, s.name).toBeTruthy();
    expect(RING_STOPS.find((s) => s.name === 'Orme Deep').note).toBe('6.1 cr');
    expect(RING_STOPS.find((s) => s.name === 'Caddamore').note).toBe('TRANSIT PERMIT');
    expect(RING_STOPS.find((s) => s.name === 'The Palatine Reach').note).toBe('AUTHORISED PERSONS ONLY');
  });
});

describe('news', () => {
  it('has at least 60 templates across all three tiers', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(NEWS.minTemplates);
    for (const tier of ['wire', 'bulletin', 'row']) expect(TEMPLATES.filter((t) => t.tier === tier).length, tier).toBeGreaterThanOrEqual(15);
  });

  it('fills every slot', () => {
    const s = createState({ seed: 5 });
    for (const tpl of TEMPLATES) {
      for (let i = 0; i < 3; i++) expect(fillTemplate(s, tpl.text), tpl.text).not.toMatch(/[{}]/);
    }
  });

  it('writes up to four items a day, once a day, mixing the tiers', () => {
    const s = createState({ seed: 5 });
    const tiers = new Set();
    for (let d = 1; d <= 12; d++) {
      s.t = (d - 1) * 24 + 0.01;
      const items = dailyNews(s);
      expect(items.length).toBeLessThanOrEqual(NEWS.perDay);
      expect(dailyNews(s)).toEqual([]);
      for (const item of items) {
        tiers.add(item.tier);
        s.news.push(item);
      }
    }
    expect([...tiers].sort()).toEqual(['bulletin', 'row', 'wire']);
  });

  it('explains a yeast price rise on the wire while it lasts', () => {
    const s = createState({ seed: 9 });
    s.world.mods.price = { yeast: 1.33 };
    let explained = false;
    for (let d = 1; d <= 10 && !explained; d++) {
      s.t = (d - 1) * 24 + 0.01;
      explained = dailyNews(s).some((n) => n.tier === 'wire' && /yeast/i.test(n.text));
    }
    expect(explained).toBe(true);
  });
});
