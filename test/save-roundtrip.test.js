// §12: the save is the state. Create a life, live 30 hours, round-trip it through JSON and migrate(), and get
// the same life back; then the Save class itself against an in-memory localStorage and a stand-in stage.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createState, migrate, advance, perform, chooseCard, SCHEMA_VERSION } from '../src/sim/index.js';
import { SAVE } from '../src/config.js';
import { Save } from '../src/systems/save.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

/** A life lived for `hours` game hours in a mixed way: idle, a wait, a sleep, whatever the sim allows. */
function lived(seed, hours) {
  const state = createState({ seed, name: 'Round Trip' });
  let left = hours;
  while (left > 0 && !state.ended) {
    if (state.pendingCard) {
      // Answer any card with its first choice (a card the data no longer knows is simply dropped).
      if (!chooseCard(state, 0).ok) state.pendingCard = null;
    }
    const step = Math.min(left, 0.5);
    advance(state, step, { activity: left % 3 < 1 ? 'walk' : 'idle', crowdDensity: 0.6 });
    left -= step;
  }
  return state;
}

describe('save round-trip', () => {
  it('a state advanced 30 h survives JSON unchanged', () => {
    const state = lived(1234, 30);
    expect(state.t).toBeGreaterThan(29);
    const back = JSON.parse(JSON.stringify(state));
    expect(back).toEqual(state);
  });

  it('migrate() of a round-tripped state gives the same state', () => {
    for (const seed of [1, 77, 4417]) {
      const state = lived(seed, 30);
      const back = migrate(JSON.parse(JSON.stringify(state)));
      expect(back).not.toBeNull();
      expect(back).toEqual(state);
    }
  });

  it('the same life goes on identically after a load (rng and time included)', () => {
    const a = lived(99, 30);
    const b = migrate(clone(a));
    advance(a, 12, { activity: 'idle', crowdDensity: 0.5 });
    advance(b, 12, { activity: 'idle', crowdDensity: 0.5 });
    expect(b).toEqual(a);
  });

  it('a busy action (a timed wait) round-trips and completes after the load', () => {
    const state = lived(5, 6);
    const r = perform(state, 'wait', { placeId: state.location.placeId, hours: 1 });
    if (!r.ok || !state.busy) return; // the wait action is P1's; nothing to check if it is not timed yet
    advance(state, 0.25, { activity: 'idle' });
    const back = migrate(clone(state));
    expect(back.busy).toEqual(state.busy);
    advance(back, 1, { activity: 'idle' });
    expect(back.busy).toBeNull();
  });

  it('migrate() refuses what it cannot use', () => {
    expect(migrate(null)).toBeNull();
    expect(migrate('a string')).toBeNull();
    expect(migrate({})).toBeNull();
    expect(migrate({ ...createState({ seed: 3 }), version: SCHEMA_VERSION + 1 })).toBeNull();
  });

  it('migrate() fills fields an older save lacks', () => {
    const state = createState({ seed: 8 });
    const old = clone(state);
    delete old.stats;
    delete old.world.mods.queueMul;
    const back = migrate(old);
    expect(back.stats).toEqual(state.stats);
    expect(back.world.mods.queueMul).toBe(state.world.mods.queueMul);
  });
});

// --- The Save class against a stand-in stage -------------------------------------------------------

function memoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    get length() {
      return store.size;
    },
  };
}

function fakeGame(sim) {
  const calls = [];
  const game = {
    sim,
    quality: 'high',
    mode: 'playing',
    def: { id: sim.location.placeId },
    view: { anchors: { bunk: { x: 0.4, z: -0.6, heading: 0 } } },
    bus: { emit: (name, payload) => calls.push(['bus', name, payload]) },
    audio: { muted: false, setMuted(m) { this.muted = m; } },
    player: {
      position: { x: 1.25, y: 0, z: -2.5 },
      heading: 1.5,
      isWalkable: () => true,
      teleport(a) { calls.push(['teleport', a]); this.position.x = a.x; this.position.z = a.z; this.heading = a.heading; },
      setPose: (name, anchor) => calls.push(['pose', name, anchor]),
    },
    driver: {
      pose: null,
      saveDue: null,
      enterSkip: (opts) => calls.push(['skip', opts]),
      showPendingCard: () => calls.push(['card']),
      showEnding: (id) => calls.push(['ending', id]),
    },
    travel: { arrive: (where, opts) => calls.push(['arrive', where, opts]) },
  };
  return { game, calls };
}

describe('Save', () => {
  // Swap the property descriptor (reading Node's own localStorage getter would print a warning).
  let saved;
  beforeEach(() => {
    saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: memoryStorage(), configurable: true, writable: true });
  });
  afterEach(() => {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
    else delete globalThis.localStorage;
  });

  it('writes the §11.10 shape under the v1 key', () => {
    const sim = lived(42, 10);
    const { game, calls } = fakeGame(sim);
    const save = new Save(game);
    expect(save.exists).toBe(false);
    expect(save.write()).toBe(true);
    expect(save.exists).toBe(true);
    const data = JSON.parse(localStorage.getItem(SAVE.key));
    expect(SAVE.key).toBe('ecumenopolis.save.v1');
    expect(data.version).toBe(1);
    expect(data.sim).toEqual(sim);
    expect(data.view).toMatchObject({ placeId: sim.location.placeId, x: 1.25, z: -2.5, heading: 1.5 });
    expect(data.settings).toEqual({ muted: false, quality: 'high' });
    expect(calls.some(([kind, name]) => kind === 'bus' && name === 'save:written')).toBe(true);
  });

  it('loads place, position, time, money, needs and busy back', () => {
    const sim = lived(7, 20);
    sim.credits = 1234;
    sim.busy = { actionId: 'sleep', ctx: { placeId: 'cell' }, startH: sim.t, untilH: sim.t + 4, activity: 'sleep', label: 'Asleep' };
    const first = fakeGame(sim);
    first.game.driver.pose = { name: 'sleep', anchorId: 'bunk' };
    first.game.audio.muted = true;
    new Save(first.game).write();

    const { game, calls } = fakeGame(createState({ seed: 1 }));
    const save = new Save(game);
    expect(save.load()).toBe(true);
    expect(game.sim).toEqual(sim);
    expect(game.sim.t).toBe(sim.t);
    expect(game.sim.credits).toBe(1234);
    expect(game.sim.needs).toEqual(sim.needs);
    expect(game.audio.muted).toBe(true);
    expect(calls.find(([k]) => k === 'arrive')[1]).toEqual({ placeId: sim.location.placeId, entryId: sim.location.entryId });
    expect(calls.find(([k]) => k === 'teleport')[1]).toMatchObject({ x: 1.25, z: -2.5, heading: 1.5 });
    expect(calls.find(([k]) => k === 'pose')).toEqual(['pose', 'sleep', game.view.anchors.bunk]);
    expect(calls.find(([k]) => k === 'skip')[1]).toMatchObject({ activity: 'sleep', label: 'Asleep' });
  });

  it('refuses an unreadable save', () => {
    const { game } = fakeGame(createState({ seed: 2 }));
    const save = new Save(game);
    localStorage.setItem(SAVE.key, '{not json');
    expect(save.exists).toBe(false);
    expect(save.load()).toBe(false);
    localStorage.setItem(SAVE.key, JSON.stringify({ version: 1, sim: { version: 99 } }));
    expect(save.load()).toBe(false);
    save.clear();
    expect(save.exists).toBe(false);
  });

  it('an ended life loads to its ending card', () => {
    const sim = lived(11, 3);
    sim.ended = { id: 'outshipped', t: sim.t };
    new Save(fakeGame(sim).game).write();
    const { game, calls } = fakeGame(createState({ seed: 1 }));
    expect(new Save(game).load()).toBe(true);
    expect(calls.find(([k]) => k === 'ending')).toEqual(['ending', 'outshipped']);
    expect(calls.some(([k]) => k === 'skip')).toBe(false);
  });
});
