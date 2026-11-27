// P3: named people (§8.2) — the roster, their lines and schedules, talk and regard, favours and stories.
import { describe, it, expect } from 'vitest';
import { createState, perform, listActions, advance } from '../src/sim/index.js';
import { NPCS, NPC_IDS } from '../src/data/npcs.js';
import { PLACES } from '../src/data/places.js';
import { NPCS as N } from '../src/config.js';
import { npcsAt, npcsPresent, talkOptions, lineFor, changeRegard, peopleKnown, corvelStories, stepNpcs } from '../src/sim/npcs.js';
import { startEvent } from '../src/sim/events.js';

const at = (s, placeId, hour, day = 1) => {
  s.t = (day - 1) * 24 + hour;
  s.location = { placeId, entryId: PLACES[placeId].entries[0] };
  return s;
};

function lineCount(npc) {
  const L = npc.lines;
  return [L.default, L.low, L.warm, L.close, ...Object.values(L.situations ?? {})].reduce((n, list) => n + (list?.length ?? 0), 0);
}

describe('the roster', () => {
  it('has every named person in §8.2', () => {
    for (const id of ['odile', 'brannoch', 'pell', 'hollis', 'gadd', 'tobin', 'amaryn', 'corvel', 'fen', 'imbry', 'wick', 'dask', 'hessa']) {
      expect(NPCS[id], id).toBeTruthy();
    }
  });

  it('gives everyone at least 12 lines, no blanks, no repeats', () => {
    for (const npc of Object.values(NPCS)) {
      expect(lineCount(npc), npc.id).toBeGreaterThanOrEqual(12);
      const all = [npc.lines.default, npc.lines.low, npc.lines.warm, npc.lines.close, ...Object.values(npc.lines.situations ?? {})].flat().filter(Boolean);
      expect(new Set(all).size, npc.id).toBe(all.length);
      for (const line of all) expect(line.trim().length, npc.id).toBeGreaterThan(3);
    }
  });

  it('places people where the schedule says', () => {
    const ids = (placeId, hour, day = 1) => npcsAt(placeId, (day - 1) * 24 + hour).map((p) => p.npcId);
    expect(ids('hive', 18)).toContain('odile');
    expect(ids('hive', 12)).not.toContain('odile');
    expect(ids('tallowRow', 9)).toEqual(expect.arrayContaining(['brannoch', 'corvel']));
    expect(ids('tallowRow', 14)).not.toContain('corvel');
    expect(ids('tallowRow', 19)).toEqual(expect.arrayContaining(['tobin', 'wick', 'pell', 'corvel']));
    expect(ids('vatWorks', 8)).toEqual(expect.arrayContaining(['gadd', 'tobin']));
    expect(ids('vatWorks', 8, 6)).not.toContain('gadd'); // Restday
    expect(ids('infirmary', 10, 6)).not.toContain('amaryn');
    // The usher keeps sky hours (+7): 03:00 Ostrevane is 10:00 at the Overlook.
    expect(ids('overlook', 3)).toContain('usher');
    expect(ids('overlook', 12)).not.toContain('usher');
  });

  it('keeps Corvel away while he is ill', () => {
    const s = at(createState({ seed: 1 }), 'tallowRow', 9);
    expect(npcsPresent(s, 'tallowRow').map((p) => p.npcId)).toContain('corvel');
    startEvent(s, 'corvelIll');
    expect(npcsPresent(s, 'tallowRow').map((p) => p.npcId)).not.toContain('corvel');
    const row = listActions(s, { placeId: 'tallowRow', hotspotId: 'corvelStool' });
    expect(row[0].enabled).toBe(false);
    expect(row[0].reason).toMatch(/stool is empty/);
  });
});

describe('talk', () => {
  it('says a state-aware line and gives +3 regard once a day', () => {
    const s = at(createState({ seed: 2 }), 'hive', 18);
    const r1 = perform(s, 'talk:odile', { placeId: 'hive', hotspotId: 'odileDoor' });
    expect(r1.ok).toBe(true);
    expect(r1.text.length).toBeGreaterThan(10);
    expect(s.npcs.odile.regard).toBe(N.regardStart + N.talkGain);
    expect(s.stats.spokenTo).toBe(1);
    perform(s, 'talk:odile', { placeId: 'hive', hotspotId: 'odileDoor' });
    expect(s.npcs.odile.regard).toBe(N.regardStart + N.talkGain);
    expect(s.stats.spokenTo).toBe(1);
  });

  it('cannot talk to someone who is not there, and says when they will be', () => {
    const s = at(createState({ seed: 2 }), 'hive', 10);
    const options = listActions(s, { placeId: 'hive', hotspotId: 'odileDoor' });
    expect(options).toHaveLength(1);
    expect(options[0].enabled).toBe(false);
    expect(options[0].reason).toMatch(/17:00/);
    expect(perform(s, 'talk:odile', { placeId: 'hive', hotspotId: 'odileDoor' }).ok).toBe(false);
  });

  it('prefers a situation line when one applies', () => {
    const s = at(createState({ seed: 2 }), 'tallowRow', 9);
    s.housing.status = 'lockedOut';
    const lines = new Set();
    for (let d = 0; d < 12; d++) {
      s.t = d * 24 + 9;
      lines.add(lineFor(s, 'corvel'));
    }
    expect([...lines].some((l) => /Bench two/.test(l))).toBe(true);
  });

  it('opens favours with regard: Odile mends at 40', () => {
    const s = at(createState({ seed: 2 }), 'hive', 18);
    const mend = () => talkOptions(s, 'odile').options.find((o) => o.opt === 'mend');
    expect(mend().enabled).toBe(false);
    changeRegard(s, 'odile', 25);
    expect(mend().enabled).toBe(true);
    const g = s.garments.find((x) => x.where === 'worn');
    g.wear = 40;
    const r = perform(s, 'talk', { placeId: 'hive', hotspotId: 'odileDoor', arg: 'odile', opt: 'mend' });
    expect(r.ok).toBe(true);
    expect(g.wear).toBe(70);
    expect(s.credits).toBe(340 - 10);
  });

  it('tells Corvel\'s stories one by one into the journal', () => {
    const s = at(createState({ seed: 2 }), 'tallowRow', 18);
    const r = perform(s, 'talk', { placeId: 'tallowRow', hotspotId: 'corvelStool', arg: 'corvel', opt: 'sit' });
    expect(r.busy).toBe(true);
    advance(s, 0.5, { activity: 'sit' });
    expect(s.pendingCard?.cardId).toMatch(/^story:heatGoes:Teo/);
    expect(corvelStories(s)).toHaveLength(1);
    expect(s.npcs.corvel.regard).toBeGreaterThanOrEqual(N.regardStart + N.corvel.sitRegard);
    expect(peopleKnown(s).map((p) => p.id)).toContain('corvel');
  });

  it('sells Wick\'s rumour about what is scheduled', () => {
    const s = at(createState({ seed: 2 }), 'tallowRow', 16);
    s.world.lastRollDay = 1;
    s.world.upcoming = [{ id: 'yeastShock', fromH: 24, untilH: 168 }];
    const r = perform(s, 'talk', { placeId: 'tallowRow', npcId: 'wick', arg: 'wick', opt: 'rumour' });
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/yeast/i);
    expect(s.credits).toBe(340 - 5);
  });

  it('lets Odile ask for a loan, and pays it back (or not) with good grace', () => {
    let asked = false;
    for (let seed = 1; seed < 40 && !asked; seed++) {
      const s = at(createState({ seed }), 'hive', 18);
      changeRegard(s, 'odile', 20);
      stepNpcs(s, s.t - 0.01);
      if (s.pendingCard?.cardId === 'odileBorrow') asked = true;
    }
    expect(asked).toBe(true);
  });

  it('has talk options for every person, chat first', () => {
    const s = createState({ seed: 1 });
    for (const id of NPC_IDS) {
      const { line, options } = talkOptions(s, id);
      expect(line.length, id).toBeGreaterThan(5);
      expect(options[0].opt, id).toBe('chat');
      expect(options.length, id).toBeLessThanOrEqual(4);
    }
  });
});
