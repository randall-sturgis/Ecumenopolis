// The whole simulation state: plain JSON, and the save itself (§11.2). FROZEN after the skeleton.
// Packages P1–P3 may add fields inside their own sub-objects by exporting `defaults` from their module,
// shaped like a partial state, e.g. `export const defaults = { body: { coughHours: 0 } }`. createState and
// migrate fill in every missing field from those defaults (existing values are never overwritten).
import { TIME, NEEDS, ECON, HOUSING, JOBS as J, NPCS as N } from '../config.js';
import { seedFrom } from '../core/rng.js';
import { GARMENTS } from '../data/items.js';
import { NPCS } from '../data/npcs.js';
import * as needs from './needs.js';
import * as health from './health.js';
import * as simulate from './simulate.js';
import * as routes from './routes.js';
import * as economy from './economy.js';
import * as inventory from './inventory.js';
import * as clothing from './clothing.js';
import * as housing from './housing.js';
import * as work from './work.js';
import * as cards from './cards.js';
import * as events from './events.js';
import * as npcs from './npcs.js';
import * as news from './news.js';
import * as census from './census.js';
import * as goals from './goals.js';

export const SCHEMA_VERSION = 1;

// Modules whose `defaults` export is merged into every new or loaded state, in this order.
const DEFAULT_SOURCES = [needs, health, simulate, routes, economy, inventory, clothing, housing, work, cards, events, npcs, news, census, goals];

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Copy fields from `defaults` into `target` wherever `target` lacks them (deep for plain objects). */
export function fillDefaults(target, defaults) {
  for (const [key, value] of Object.entries(defaults ?? {})) {
    if (!(key in target) || target[key] === undefined) {
      target[key] = value === undefined ? value : JSON.parse(JSON.stringify(value));
    } else if (isPlainObject(target[key]) && isPlainObject(value)) {
      fillDefaults(target[key], value);
    }
  }
  return target;
}

/** Apply every package's `defaults` to a state (used by createState and migrate). */
export function applyModuleDefaults(state) {
  for (const source of DEFAULT_SOURCES) {
    const defaults = source.defaults;
    if (isPlainObject(defaults)) fillDefaults(state, defaults);
  }
  return state;
}

function garment(uid, id, clean, wear, where) {
  return { uid, id, clean, wear, wetUntilH: 0, where };
}

/** A fresh life: day 1, Primday 05:30, in cell 4417-K (§6.1). */
export function createState({ seed, name } = {}) {
  const seedValue = typeof seed === 'number' ? seed >>> 0 : seedFrom(String(seed ?? 'ecumenopolis'));
  const t = (TIME.startDay - 1) * 24 + TIME.startHour;

  const npcState = {};
  for (const def of Object.values(NPCS)) {
    npcState[def.id] = { regard: def.regardStart ?? N.regardStart, lastTalkDay: null, flags: {} };
  }

  const state = {
    version: SCHEMA_VERSION,
    seed: seedValue,
    rng: seedValue || 1,
    t,
    name: name || 'Teo Vey',
    location: { placeId: 'cell', entryId: 'start' },
    needs: {
      air: NEEDS.start.air,
      water: NEEDS.start.water,
      food: NEEDS.start.food,
      shelter: 0, // derived; recomputed below
      sleep: NEEDS.start.sleep,
      clothing: 0, // derived
      employment: 0, // derived
      health: NEEDS.start.health,
    },
    credits: Math.round(ECON.startCredits * 10), // tenths
    debts: { lender: null, hospital: 0, advance: 0, slate: 0 },
    ledger: [],
    water: {
      allotmentLeft: NEEDS.water.allotmentLitres,
      allotmentDay: TIME.startDay,
      purifiedLitres: 0,
      flaskCap: NEEDS.water.flaskStartCap,
      flaskLitres: NEEDS.water.flaskStartLitres,
    },
    // DESIGN: §6.1 gives no meal history. A short yeast-heavy one (variety 2) is the agent's choice.
    meals: ['yeast', 'yeast', 'algae', 'yeast'],
    body: { conditions: [], lowSleepHours: 0, lowClothesHours: 0, collapses: [], calmNight: false },
    inventory: {
      items: {},
      mask: { owned: true, on: false, cartridgeHours: NEEDS.air.startCartridgeHours },
      soapUses: 1,
      mendUses: 0,
      shade: false,
      nextUid: 3, // garment uids are 'g1', 'g2', …
    },
    shelf: [
      { itemId: 'yeastCake', boughtAt: -10 },
      { itemId: 'yeastCake', boughtAt: -10 },
    ],
    garments: [
      garment('g1', 'workGreys', 55, 60, 'worn'),
      garment('g2', 'plainTunic', GARMENTS.plainTunic.clean, GARMENTS.plainTunic.wear, 'shelf'),
    ],
    housing: {
      home: 'cell',
      status: 'housed',
      paidUntilH: HOUSING.startPaidUntilH,
      rent: HOUSING.rentCr + HOUSING.levyCr,
      lateFeeCharged: false,
      graceUsedSixday: null,
      hold: [],
    },
    job: {
      id: 'vatTender',
      standing: J.standingStart,
      registration: J.registration.start,
      shift: null,
      sickChitDay: null,
      advanceSixday: null,
      highStandingSixdays: 0,
      certificate: false,
      classes: 0,
      studies: 0,
      letter: false,
      pass: false,
      examFailedDay: null,
      reportedDay: null,
    },
    permits: { kessendineDay: null, upperside: false, sponsor: false },
    busy: null,
    pendingCard: null,
    world: {
      active: [],
      mods: { aq: {}, price: {}, allotment: null, queueMul: 1, coughMul: 1, rentDelta: 0, works: 'open' },
      rentReviewAtH: null,
    },
    npcs: npcState,
    goals: {},
    flags: {},
    known: { places: { cell: true }, edges: {} },
    stats: { day: TIME.startDay, shifts: 0, earned: 0, spent: 0, peoplePassed: 0, spokenTo: 0, kmTravelled: 0, rentStreak: 0, nightsHome: 0 },
    news: [],
    log: [],
    ended: null,
  };

  for (const arc of goals.ARCS) state.goals[arc.id] = { progress: 0, done: false, doneAt: null };

  applyModuleDefaults(state);
  needs.recomputeDerived(state);
  return state;
}

/**
 * Bring loaded save data up to the current schema. Returns a State, or null if it cannot be used
 * (the UI then offers "begin again"). Missing fields are filled from a fresh state and module defaults.
 */
export function migrate(data) {
  if (!isPlainObject(data)) return null;
  if (typeof data.version !== 'number' || data.version > SCHEMA_VERSION) return null;
  if (typeof data.t !== 'number' || !isPlainObject(data.needs) || !isPlainObject(data.location)) return null;
  const state = JSON.parse(JSON.stringify(data));
  // Future versions: step migrations here, e.g. if (state.version === 1) { …; state.version = 2; }
  fillDefaults(state, createState({ seed: state.seed ?? 1, name: state.name }));
  applyModuleDefaults(state);
  state.version = SCHEMA_VERSION;
  return state;
}
