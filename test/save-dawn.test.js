// The dawn slot (§9.3 "Wake at the last dawn"): the Continue slot moves with every autosave, the dawn slot only at
// dawn (and at the start of a life), so an ending's wake button never lands you an hour before the ending.
// Plus a few prompt texts the playtest caught.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createState, advance, listActions, checkRequirement } from '../src/sim/index.js';
import { SAVE } from '../src/config.js';
import { Save, DAWN_KEY } from '../src/systems/save.js';
import { PLACES } from '../src/data/places.js';

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

function fakeGame(sim) {
  const calls = [];
  return {
    calls,
    game: {
      sim,
      quality: 'high',
      mode: 'playing',
      def: { id: sim.location.placeId },
      view: { anchors: {} },
      bus: { emit: () => {} },
      audio: { muted: false, setMuted(m) { this.muted = m; } },
      player: { position: { x: 0, y: 0, z: 0 }, heading: 0, isWalkable: () => true, teleport: () => {}, setPose: () => {} },
      driver: { pose: null, saveDue: null, enterSkip: () => {}, showPendingCard: () => {}, showEnding: () => {} },
      travel: { arrive: (where) => calls.push(where) },
    },
  };
}

describe('the dawn slot', () => {
  let saved;
  beforeEach(() => {
    saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true, writable: true });
  });
  afterEach(() => {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
    else delete globalThis.localStorage;
  });

  it('a life\'s first save is also its dawn; later saves leave the dawn alone until the next dawn', () => {
    expect(DAWN_KEY).toBe('ecumenopolis.dawn.v1');
    const sim = createState({ seed: 31 });
    const { game } = fakeGame(sim);
    const save = new Save(game);
    expect(save.write()).toBe(true);
    expect(JSON.parse(localStorage.getItem(DAWN_KEY)).sim.t).toBe(sim.t);
    advance(sim, 15, { activity: 'idle', crowdDensity: 0.5 });
    save.write();
    expect(JSON.parse(localStorage.getItem(SAVE.key)).sim.t).toBe(sim.t);
    expect(JSON.parse(localStorage.getItem(DAWN_KEY)).sim.t).toBe(5.5);
    save.write({ dawn: true });
    expect(JSON.parse(localStorage.getItem(DAWN_KEY)).sim.t).toBe(sim.t);
    expect(save.dawnExists(sim)).toBe(true);
    expect(save.dawnExists(createState({ seed: 32 }))).toBe(false);
  });

  it('a new life replaces another life\'s dawn at its first save', () => {
    const first = createState({ seed: 1 });
    advance(first, 30, { activity: 'idle', crowdDensity: 0.5 });
    new Save(fakeGame(first).game).write({ dawn: true });
    const second = createState({ seed: 2 });
    new Save(fakeGame(second).game).write();
    expect(JSON.parse(localStorage.getItem(DAWN_KEY)).sim.seed).toBe(second.seed);
  });

  it('load({ dawn: true }) restores the dawn, Continue the latest', () => {
    const sim = createState({ seed: 9 });
    const { game } = fakeGame(sim);
    const save = new Save(game);
    save.write();
    advance(sim, 10, { activity: 'idle', crowdDensity: 0.5 });
    save.write();
    const later = sim.t;

    const a = fakeGame(createState({ seed: 3 }));
    expect(new Save(a.game).load({ dawn: true })).toBe(true);
    expect(a.game.sim.t).toBe(5.5);
    const b = fakeGame(createState({ seed: 3 }));
    expect(new Save(b.game).load()).toBe(true);
    expect(b.game.sim.t).toBe(later);
  });

  it('clear() forgets both slots', () => {
    const save = new Save(fakeGame(createState({ seed: 4 })).game);
    save.write();
    save.clear();
    expect(save.exists).toBe(false);
    expect(save.dawnExists()).toBe(false);
  });
});

describe('prompt texts', () => {
  it('a minor person is "the inspector" mid-sentence', () => {
    const s = createState({ seed: 5 });
    s.location = { placeId: 'kessGate', entryId: PLACES.kessGate.entries[0] };
    const labels = PLACES.kessGate.hotspots.flatMap((h) => listActions(s, { placeId: 'kessGate', hotspotId: h.id })).map((o) => o.label);
    const talk = labels.filter((l) => /^Talk to/.test(l));
    expect(talk.length).toBeGreaterThan(0);
    for (const label of talk) expect(label).not.toMatch(/Talk to The /);
  });

  it('a door that was never yours does not say "any more"', () => {
    const s = createState({ seed: 6 });
    expect(checkRequirement(s, 'cellOpen:lanternCell')).toBe('Not your door.');
    s.flags.livedLantern = true;
    s.housing.home = 'cell';
    expect(checkRequirement(s, 'cellOpen:lanternCell')).toBe('Not your door any more.');
  });
});
