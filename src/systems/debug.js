// Owner: P8 — partial version from the skeleton (§13). Helpers that need sim internals log 'not yet'.
import { advance } from '../sim/index.js';
import { ITEMS } from '../data/items.js';
import { PLACES } from '../data/places.js';
import { RENDER } from '../config.js';

const notYet = (name) => () => console.log(`ecu.${name}: not yet`);

/** Install window.ecu, the console helpers. */
export function installDebug(game) {
  const state = () => game.sim;

  /** Advance the sim through advance() (so it stays consistent) and route the events. */
  const passHours = (hours) => {
    let left = hours;
    while (left > 0 && state() && !state().ended) {
      const step = Math.min(left, 1);
      game.driver.route(advance(state(), step, { activity: 'idle', crowdDensity: game.driver.density }) ?? []);
      left -= step;
      if (state().pendingCard) break; // the sim is paused until the card is chosen
    }
  };

  const ecu = {
    game,
    state,

    give(id, qty = 1) {
      if (!ITEMS[id]) return console.log(`ecu.give: "${id}" is not an item (garments: not yet)`);
      const items = state().inventory.items;
      items[id] = (items[id] ?? 0) + qty;
      return items[id];
    },

    credits(cr) {
      state().credits = Math.round(cr * 10);
      return state().credits;
    },

    needs(values) {
      Object.assign(state().needs, values);
      return { ...state().needs };
    },

    goto(placeId, entryId) {
      if (!PLACES[placeId]) return console.log(`ecu.goto: no place "${placeId}" (${Object.keys(PLACES).join(', ')})`);
      const entry = entryId ?? PLACES[placeId].entries?.[0] ?? 'start';
      state().location = { placeId, entryId: entry };
      state().known.places[placeId] = true;
      state().busy = null;
      game.driver.endSkip();
      game.mode = state().ended ? 'ended' : 'playing';
      return game.travel.arrive({ placeId, entryId: entry }) && placeId;
    },

    time(hours) {
      passHours(hours);
      return state().t;
    },

    setHour(hour) {
      const now = state().t % 24;
      passHours(((hour - now + 24) % 24) || 24);
      return state().t;
    },

    speed(scale = 1) {
      game.timeScale = scale;
      return scale;
    },

    regard(npcId, value) {
      const npcs = state().npcs;
      npcs[npcId] ??= { regard: 0, lastTalkDay: -1, flags: {} };
      npcs[npcId].regard = value;
      return value;
    },

    evict() {
      state().housing.status = 'lockedOut';
      return state().housing.status;
    },

    card(cardId) {
      state().pendingCard = { cardId, pool: 'moment', ctx: {} };
      game.driver.showPendingCard();
    },

    quality(level = 'high') {
      RENDER.quality = level === 'low' ? 'low' : 'high';
      game.quality = RENDER.quality;
      game.places.reload();
      if (game.view) game.player.teleport({ x: game.player.position.x, z: game.player.position.z, heading: game.player.heading });
      return RENDER.quality;
    },

    event: notYet('event'),
    ill: notYet('ill'),
    hire: notYet('hire'),
    autoplay: notYet('autoplay'),
  };

  window.ecu = ecu;
  return ecu;
}
