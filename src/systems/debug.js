// Owner: P8 — window.ecu, the console helpers (§13). Type `ecu.help()` in the browser console.
//
// DESIGN: the stage normally reaches the sim only through sim/index.js. These are developer tools that must
// reach a little further (start a condition, start an event, hire, lock out, run a bot), so this one file
// imports a few sim modules directly, and prefers each module's own function when it has one (feature
// detection), falling back to plain state edits that the next advance() then makes consistent.
import { advance, perform, chooseCard } from '../sim/index.js';
import * as health from '../sim/health.js';
import * as simEvents from '../sim/events.js';
import * as work from '../sim/work.js';
import * as housing from '../sim/housing.js';
import * as inventory from '../sim/inventory.js';
import * as policies from '../sim/policies.js';
import { ITEMS, GARMENTS } from '../data/items.js';
import { PLACES } from '../data/places.js';
import { JOBS, isClerkJob } from '../data/jobs.js';
import { CARDS, cardDef } from '../data/cards.js';
import { EVENTS } from '../data/events.js';
import { CONDITIONS } from '../sim/health.js';
import { HOUSING, NEEDS } from '../config.js';

const HELP = `ecu — Ecumenopolis console helpers
  ecu.game / ecu.state()           the game object / the sim state (plain JSON)
  ecu.give('cartridge', 3)         any item id; garment ids add a garment to your pockets
  ecu.credits(200)                 set credits (cr)
  ecu.needs({ air: 20 })           set stored needs (air water food sleep health)
  ecu.goto('vatWorks', 'fromJunction')
  ecu.time(6)                      advance 6 game hours through advance()
  ecu.setHour(5.5)                 jump forward to the next 05:30 (now, if it is 05:30 already)
  ecu.speed(20)                    time scale
  ecu.event('waterCut')            start a world event now
  ecu.ill('greyCough')             start a condition
  ecu.card('stickyValve')          force a card
  ecu.regard('corvel', 60)
  ecu.hire('clerk')
  ecu.evict()                      jump the housing state to lockedOut
  ecu.autoplay('frugal', 6)        run a bot policy for 6 days headless, then reload the place
  ecu.quality('low')               'low' | 'high'
  ecu.end('register')              end this life now ('register' | 'outshipped')
  ecu.save() / ecu.load() / ecu.wipe()
  ecu.info()                       draw calls, triangles, GPU memory, load time
  ecu.cue('coin') / ecu.mute()     sound
  ecu.places()                     every place id`;

/** Install window.ecu, the console helpers. */
export function installDebug(game) {
  const state = () => game.sim;
  const need = () => {
    if (!game.sim) throw new Error('No life yet: begin one first (or open ?place=cell).');
    return game.sim;
  };

  /** After a direct state edit: let derived needs and the HUD catch up without passing visible time. */
  const settle = () => {
    const s = state();
    if (!s || s.ended) return;
    const pending = s.pendingCard;
    s.pendingCard = null; // a zero-length advance is a no-op; a tiny one recomputes the derived needs
    game.driver.route(advance(s, 1e-6, { activity: 'idle', crowdDensity: game.driver.density }) ?? []);
    if (pending && !s.pendingCard) s.pendingCard = pending;
  };

  /**
   * Advance the sim through advance() (so it stays consistent) and route the events. With `hold` (the ?hour dev
   * hook), the body is kept as it was at each step (no collapse into the hospital on a long idle jump) and any card
   * dealt on the way is answered with its first choice, so the jump always lands at the hour asked for.
   */
  const passHours = (hours, { hold = false } = {}) => {
    let left = hours;
    const kept = hold && state() ? { ...state().needs } : null;
    let guard = 0;
    while (left > 1e-9 && state() && !state().ended && guard++ < 10000) {
      const step = Math.min(left, 1);
      const before = state().t;
      game.driver.route(advance(state(), step, { activity: 'idle', crowdDensity: game.driver.density }) ?? []);
      left -= Math.max(state().t - before, 0);
      let answered = false;
      if (kept) {
        for (const id of NEEDS.stored) if (id in kept) state().needs[id] = Math.max(state().needs[id] ?? 0, kept[id]);
        // Answer whatever is pending (one card can deal the next, e.g. two goal cards on arriving Upperside),
        // then go round again: the card paused the step, so time may not have moved.
        for (let k = 0; k < 8 && state().pendingCard; k++) {
          if (!chooseCard(state(), 0)?.ok) state().pendingCard = null;
          answered = true;
        }
      }
      if (state().pendingCard) break; // the sim is paused until the card is chosen
      if (state().t === before && !answered) break; // nothing moved: do not spin
    }
    if (kept) settle();
    afterJump();
  };

  /** Bring the stage back in line after time has jumped. */
  const afterJump = () => {
    const s = state();
    if (!s) return;
    if (!s.busy && (game.mode === 'skipping' || game.mode === 'riding')) game.driver.endSkip();
    if (s.busy && game.mode === 'playing') game.driver.enterSkip({ activity: s.busy.activity, label: s.busy.label });
    if (s.pendingCard) game.driver.showPendingCard();
  };

  const ecu = {
    game,
    state,

    help() {
      console.log(HELP);
      return HELP;
    },

    give(id, qty = 1) {
      const s = need();
      if (GARMENTS[id]) {
        const made = [];
        for (let i = 0; i < qty; i++) {
          if (inventory.addGarment) made.push(inventory.addGarment(s, id, { where: 'carried' }));
          else {
            const uid = `g${s.inventory.nextUid ?? s.garments.length + 1}`;
            s.inventory.nextUid = (s.inventory.nextUid ?? s.garments.length + 1) + 1;
            s.garments.push({ uid, id, clean: GARMENTS[id].clean ?? 100, wear: GARMENTS[id].wear ?? 100, wetUntilH: 0, where: 'carried' });
          }
        }
        settle();
        return s.garments.filter((g) => g.id === id).length;
      }
      if (!ITEMS[id]) {
        console.log(`ecu.give: "${id}" is not an item or garment. Items: ${Object.keys(ITEMS).join(', ')}; garments: ${Object.keys(GARMENTS).join(', ')}`);
        return null;
      }
      // acquire() installs tools (mask frame, big flask, shade) and turns soap and kits into uses.
      if (inventory.acquire) inventory.acquire(s, id, qty);
      else s.inventory.items[id] = (s.inventory.items[id] ?? 0) + qty;
      settle();
      return s.inventory.items[id] ?? true;
    },

    credits(cr) {
      const s = need();
      s.credits = Math.round(Number(cr) * 10);
      return s.credits / 10;
    },

    needs(values = {}) {
      const s = need();
      for (const [id, value] of Object.entries(values)) {
        if (!NEEDS.ids.includes(id)) console.log(`ecu.needs: no need "${id}"`);
        else if (!NEEDS.stored.includes(id)) console.log(`ecu.needs: ${id} is derived (from housing, clothing or the job); set those instead`);
        else s.needs[id] = Math.max(0, Math.min(100, Number(value)));
      }
      settle();
      return { ...s.needs };
    },

    goto(placeId, entryId) {
      const s = need();
      if (!PLACES[placeId]) return console.log(`ecu.goto: no place "${placeId}" (${Object.keys(PLACES).join(', ')})`);
      const def = PLACES[placeId];
      const entry = entryId && (def.entries ?? []).includes(entryId) ? entryId : entryId ?? def.entries?.[0] ?? 'start';
      s.location = { placeId, entryId: entry };
      s.known.places[placeId] = true;
      s.busy = null;
      game.driver.endSkip();
      game.travel.moving = false;
      game.mode = s.ended ? 'ended' : 'playing';
      game.travel.arrive({ placeId, entryId: entry });
      return placeId;
    },

    time(hours = 1) {
      need();
      passHours(Number(hours));
      return state().t;
    },

    /** Jump forward to the next `hour` (already there, within a minute: stay). opts.hold: see passHours. */
    setHour(hour = 5.5, opts = {}) {
      const s = need();
      const now = ((s.t % 24) + 24) % 24;
      const ahead = (((Number(hour) - now) % 24) + 24) % 24;
      if (ahead > 1 / 60 && ahead < 24 - 1 / 60) passHours(ahead, opts);
      return state().t;
    },

    speed(scale = 1) {
      game.timeScale = Math.max(0, Number(scale) || 0);
      return game.timeScale;
    },

    event(id) {
      const s = need();
      if (!EVENTS[id]) return console.log(`ecu.event: no event "${id}" (${Object.keys(EVENTS).join(', ')})`);
      const start = simEvents.startEvent;
      let events = [];
      if (typeof start === 'function') {
        events = start(s, id) ?? [];
      } else {
        const def = EVENTS[id];
        const hours = def.hours ?? (def.days ?? def.nights ?? 1) * 24;
        s.world.active = s.world.active.filter((a) => a.id !== id);
        s.world.active.push({ id, untilH: s.t + hours, sinceH: s.t });
        s.world.mods = simEvents.activeMods(s);
        events = [{ type: 'event', id, phase: 'start' }];
        if (def.board) events.push({ type: 'news', tier: 'row', text: def.board });
      }
      game.driver.route(events);
      settle();
      return s.world.active.map((a) => a.id);
    },

    ill(id = 'greyCough') {
      const s = need();
      if (!CONDITIONS[id]) return console.log(`ecu.ill: no condition "${id}" (${Object.keys(CONDITIONS).join(', ')})`);
      game.driver.route(health.onset(s, id) ?? []);
      return s.body.conditions.map((c) => c.id);
    },

    card(cardId) {
      const s = need();
      const def = cardDef(cardId);
      if (!def) return console.log(`ecu.card: no card "${cardId}". Some: ${CARDS.slice(0, 12).map((c) => c.id).join(', ')}…`);
      s.pendingCard = { cardId, pool: def.pool ?? 'moment', ctx: {} };
      game.driver.showPendingCard();
      return cardId;
    },

    regard(npcId, value) {
      const s = need();
      s.npcs[npcId] ??= { regard: 0, lastTalkDay: null, flags: {} };
      if (value == null) return s.npcs[npcId].regard;
      s.npcs[npcId].regard = Math.max(0, Math.min(100, Number(value)));
      return s.npcs[npcId].regard;
    },

    hire(jobId = 'clerk') {
      const s = need();
      const job = JOBS[jobId];
      if (!job) return console.log(`ecu.hire: no job "${jobId}" (${Object.keys(JOBS).join(', ')})`);
      const hire = work.hire;
      let events = [];
      if (typeof hire === 'function') {
        events = hire(s, jobId) ?? [];
        if (!Array.isArray(events)) events = events.events ?? [];
      } else {
        s.job.id = jobId;
        s.job.standing = job.standingStart ?? s.job.standing ?? 50;
        s.job.shift = null;
        if (isClerkJob(jobId)) {
          s.job.pass = true;
          s.job.certificate = true;
        }
        events = [{ type: 'job', kind: 'hired', jobId }];
      }
      game.driver.route(events);
      settle();
      return s.job.id;
    },

    evict() {
      const s = need();
      const lock = housing.lockOut ?? housing.evict;
      if (typeof lock === 'function') {
        game.driver.route(lock(s) ?? []);
      } else {
        // Rent went unpaid a little over three days and twenty hours ago: past arrears and notice, into lockout.
        const lockOffset = ((HOUSING.lockOutAt.weekday + 6 - HOUSING.dueWeekday) % 6) * 24 + HOUSING.lockOutAt.hour - HOUSING.dueHour;
        s.housing.paidUntilH = Math.min(s.housing.paidUntilH, s.t - lockOffset - 0.5);
        s.housing.lateFeeCharged = true;
        s.housing.status = 'lockedOut';
        // The shelf and the spare outfits go to the steward's hold.
        for (const entry of s.shelf.splice(0)) s.housing.hold.push({ kind: 'item', ...entry });
        for (const g of s.garments) if (g.where === 'shelf') g.where = 'hold';
        game.driver.route([{ type: 'housing', status: 'lockedOut' }]);
      }
      settle();
      return s.housing.status;
    },

    autoplay(policyName = 'frugal', days = 1) {
      const s = need();
      const policy = policies.POLICIES?.[policyName] ?? policies[policyName];
      if (typeof policy !== 'function') return console.log(`ecu.autoplay: no policy "${policyName}" (${Object.keys(policies.POLICIES ?? {}).join(', ')})`);
      const started = s.t;
      const endH = s.t + Number(days) * 24;
      game.driver.endSkip();
      game.mode = 'playing';
      let actions = 0;
      let failures = 0;
      let cards = 0;
      let report = null;
      if (typeof policies.autoplay === 'function') {
        // P2's bot runner: the same loop the balance tests use (runs to the end of the day `days` from now).
        report = policies.autoplay(s, policyName, Number(days));
        actions = Object.values(report?.actions ?? {}).reduce((a, b) => a + b, 0);
      } else {
        for (let guard = 0; s.t < endH && !s.ended && guard < 200000; guard++) {
          if (s.pendingCard) {
            cards++;
            if (!chooseCard(s, 0)?.ok) s.pendingCard = null;
            continue;
          }
          if (s.busy) {
            advance(s, Math.min(Math.max(s.busy.untilH - s.t, 0.01), endH - s.t) + 1e-6, { activity: s.busy.activity ?? 'idle', crowdDensity: 0.6 });
            continue;
          }
          let next = null;
          try {
            next = policy(s, {});
          } catch (error) {
            console.warn('ecu.autoplay: the policy threw', error);
          }
          if (next?.actionId && !next.wait) {
            actions++;
            const r = perform(s, next.actionId, { placeId: s.location.placeId, ...(next.ctx ?? {}) });
            if (r?.ok) continue;
            failures++;
          }
          advance(s, Math.min(0.25, endH - s.t) + 1e-6, { activity: 'idle', crowdDensity: 0.6 });
        }
      }
      // Rebuild the stage from wherever the bot left you.
      game.travel.moving = false;
      game.travel.arrive({ placeId: s.location.placeId, entryId: s.location.entryId }, { autosave: false });
      afterJump();
      if (s.ended) game.driver.showEnding(s.ended.id);
      const summary = {
        policy: policyName,
        hours: Math.round((s.t - started) * 10) / 10,
        actions,
        failures,
        cards,
        credits: s.credits / 10,
        housing: s.housing.status,
        job: s.job.id,
        conditions: s.body.conditions.map((c) => c.id),
        needs: Object.fromEntries(Object.entries(s.needs).map(([k, v]) => [k, Math.round(v)])),
        ended: s.ended,
        report,
      };
      console.log('ecu.autoplay', summary);
      return summary;
    },

    quality(level = 'high') {
      return game.places.setQuality(level);
    },

    end(id = 'register') {
      const s = need();
      if (!['register', 'outshipped'].includes(id)) return console.log('ecu.end: "register" or "outshipped"');
      s.ended = { id, t: s.t };
      game.driver.route([{ type: 'ending', id }]);
      return id;
    },

    save() {
      return game.save.write();
    },

    load() {
      return game.continueLife();
    },

    wipe() {
      game.save.clear();
      return !game.save.exists;
    },

    info() {
      const stats = game.places.stats();
      console.table?.(stats);
      return stats;
    },

    cue(id = 'chime') {
      game.audio?.start?.();
      game.audio?.cue(id);
      return id;
    },

    mute(muted) {
      if (muted == null) return game.audio?.toggleMute();
      game.audio?.setMuted(muted);
      return game.audio?.muted;
    },

    places() {
      return Object.keys(PLACES);
    },
  };

  window.ecu = ecu;
  return ecu;
}
