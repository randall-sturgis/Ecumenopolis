// Owner: P8 — headless smoke harness from the skeleton. Open http://localhost:5175/?smoke=1 (or run headless
// Chrome with --dump-dom on that URL) and read the console: it ends with one line, `SMOKE OK {…}` or
// `SMOKE FAIL {…}`, and sets <body data-smoke="ok|fail">. It never touches your real save (it is restored).
//
// What it does, through the same paths the game uses:
//   1. begins a new life and dismisses the intro cards;
//   2. builds every place (travel.arrive), renders one frame of each, and records draw calls and anchors;
//   3. lists every hotspot's and exit's actions and performs each one on a throwaway copy of the state;
//   4. walks real exits through the driver (cell → hive → Tallow Row → junction → vat works → junction →
//      Exchange → junction → Tallow Row → hive → cell), then tries a habit route back;
//   5. lives 48 game hours with wait and sleep (cards answered with their first choice);
//   6. writes and reloads the save.
// Any thrown error, console.error, window error or unhandled rejection fails the run.
import { PLACES } from '../data/places.js';
import { SAVE } from '../config.js';
import { listActions, perform, canUseExit } from '../sim/index.js';

const TOUR = [
  ['cell', 'door'], ['hive', 'toRow'], ['tallowRow', 'toJunction'], ['junction', 'rideWorks'], ['vatWorks', 'rideHome'],
  ['junction', 'rideExchange'], ['exchange', 'rideHome'], ['junction', 'toRow'], ['tallowRow', 'toHive'], ['hive', 'toCell'],
];

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const clone = (value) => JSON.parse(JSON.stringify(value));

export async function runSmoke(game) {
  const problems = [];
  const warnings = [];
  const summary = { places: {}, actionsTried: 0, actionsOk: 0, tour: [], habit: null, hours: 0, cards: 0, save: false };
  const savedRaw = readSave();

  // Catch everything that would show up as a console error.
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...args) => {
    problems.push(`console.error: ${args.map(String).join(' ')}`);
    origError(...args);
  };
  console.warn = (...args) => {
    warnings.push(args.map(String).join(' '));
    origWarn(...args);
  };
  const onError = (e) => problems.push(`window error: ${e.message ?? e}`);
  const onRejection = (e) => problems.push(`unhandled rejection: ${e.reason?.stack ?? e.reason}`);
  addEventListener('error', onError);
  addEventListener('unhandledrejection', onRejection);

  const step = async (name, fn) => {
    try {
      await fn();
    } catch (error) {
      problems.push(`${name}: ${error?.stack ?? error}`);
    }
  };

  // 1. A new life.
  await step('newLife', () => {
    game.ui.hideTitle();
    game.newLife('Smoke Test');
    dismissCards(game);
  });

  // 2. Every place builds and renders.
  for (const id of Object.keys(PLACES)) {
    await step(`place ${id}`, () => {
      const def = PLACES[id];
      const entryId = def.entries?.[0] ?? 'start';
      game.sim.location = { placeId: id, entryId };
      game.sim.busy = null;
      game.mode = 'playing';
      const before = warnings.length;
      game.travel.arrive({ placeId: id, entryId }, { autosave: false });
      if (game.def?.id !== id) throw new Error(`arrive loaded ${game.def?.id}`);
      renderOnce(game);
      summary.places[id] = {
        calls: game.renderer.info.render.calls,
        triangles: game.renderer.info.render.triangles,
        anchors: Object.keys(game.view.anchors).length,
        fallbackWarnings: warnings.slice(before).filter((w) => w.includes('[places]')).length,
      };
    });
    await tick();
  }

  // 3. Every menu row, performed on a throwaway copy.
  await step('menus', () => {
    const base = clone(game.sim);
    base.credits = 5000; // so cost checks do not hide the action bodies
    for (const def of Object.values(PLACES)) {
      const state = clone(base);
      state.location = { placeId: def.id, entryId: def.entries?.[0] ?? 'start' };
      const wheres = [
        ...def.hotspots.map((h) => ({ placeId: def.id, hotspotId: h.id })),
        ...def.exits.map((e) => ({ placeId: def.id, exitId: e.id })),
        { placeId: def.id },
      ];
      for (const e of def.exits) canUseExit(state, def.id, e.id);
      for (const where of wheres) {
        for (const option of listActions(state, where)) {
          summary.actionsTried++;
          const r = perform(clone(state), option.id, option.ctx);
          if (!r || typeof r.ok !== 'boolean' || !Array.isArray(r.events)) throw new Error(`${def.id} ${option.id}: bad Result`);
          if (r.ok) summary.actionsOk++;
        }
      }
    }
  });

  // 4. Walk real exits through the driver, then a habit route back.
  await step('tour', async () => {
    goto(game, 'cell', 'start');
    game.sim.credits = Math.max(game.sim.credits, 500);
    for (const [placeId, exitId] of TOUR) {
      if (game.def.id !== placeId) throw new Error(`tour expected ${placeId}, at ${game.def.id}`);
      const exit = PLACES[placeId].exits.find((e) => e.id === exitId);
      const r = game.driver.run('travel', { placeId, exitId }, { mode: 'riding', seconds: 0.2 });
      if (!r?.ok) throw new Error(`travel ${placeId}>${exitId}: ${r?.text}`);
      pump(game);
      if (game.def.id !== exit.to) throw new Error(`travel ${placeId}>${exitId} ended at ${game.def.id}`);
      summary.tour.push(`${placeId}>${exitId}`);
      await tick();
    }
    const habits = listActions(game.sim, { placeId: game.def.id }).filter((o) => o.id === 'travel:habit');
    const target = habits.find((o) => o.ctx.to === 'vatWorks' && o.enabled);
    if (!target) throw new Error(`no habit route to vatWorks (${habits.map((o) => o.ctx.to).join(', ')})`);
    const r = game.driver.run('travel:habit', target.ctx, { mode: 'riding', seconds: 0.2 });
    if (!r?.ok) throw new Error(`habit: ${r?.text}`);
    pump(game);
    if (game.def.id !== 'vatWorks') throw new Error(`habit ended at ${game.def.id}`);
    summary.habit = `cell → vatWorks, ${target.minutes} min`;
  });

  // 4a. One exit the way E uses it: Travel.useExit with its fades, driven by the real frame loop.
  await step('useExit', async () => {
    goto(game, 'cell', 'start');
    const used = await game.travel.useExit('door');
    if (!used) throw new Error('useExit(door) refused');
    // Headless Chrome throttles requestAnimationFrame, so step the sim here as the frame loop would.
    for (let i = 0; i < 200 && (game.def?.id !== 'hive' || game.travel.moving); i++) {
      if (game.mode === 'riding' || game.mode === 'skipping') game.driver.tickSkip(0.05);
      await new Promise((r) => setTimeout(r, 50));
    }
    if (game.def?.id !== 'hive' || game.mode !== 'playing') throw new Error(`useExit ended at ${game.def?.id} in mode ${game.mode}`);
    summary.useExit = true;
  });

  // 4b. The Z menu and Esc: wait rows exist, a wait can be abandoned part-way.
  await step('wait/abandon', () => {
    goto(game, 'cell', 'start');
    const waits = listActions(game.sim, { placeId: 'cell' }).filter((o) => o.id === 'wait');
    if (waits.length < 3 || !waits.some((o) => o.ctx.until != null)) throw new Error(`wait rows: ${waits.map((o) => o.label).join(', ')}`);
    const r = game.driver.run('wait', waits[1].ctx);
    if (!r?.ok || game.mode !== 'skipping') throw new Error(`wait did not skip: ${r?.text}`);
    game.driver.tickSkip(0.1);
    game.driver.abandon();
    if (game.sim.busy || game.mode !== 'playing') throw new Error('abandon left the wait running');
  });

  // 5. 48 game hours of waiting and sleeping.
  await step('48h', async () => {
    goto(game, 'cell', 'start');
    const start = game.sim.t;
    const timeScale = game.timeScale;
    game.timeScale = 40;
    let guard = 0;
    while (game.sim.t - start < 48 && !game.sim.ended && guard++ < 400) {
      if (game.sim.pendingCard || game.ui.card) {
        summary.cards++;
        if (game.sim.pendingCard) game.driver.chooseCard(0);
        dismissCards(game);
      }
      if (!game.sim.busy) {
        if (game.def.id !== 'cell') goto(game, 'cell', 'start');
        const hour = game.sim.t % 24;
        const night = hour >= 21 || hour < 5;
        const r = night ? game.driver.run('sleep', { placeId: 'cell', hotspotId: 'bunk' }) : game.driver.run('wait', { placeId: 'cell', hours: 1 });
        if (!r?.ok) throw new Error(`${night ? 'sleep' : 'wait'} at ${hour.toFixed(2)}: ${r?.text}`);
      }
      pump(game);
      renderOnce(game);
      await tick();
    }
    game.timeScale = timeScale;
    summary.hours = Math.round((game.sim.t - start) * 10) / 10;
    if (summary.hours < 48 && !game.sim.ended) throw new Error(`only ${summary.hours} h passed`);
    summary.ended = game.sim.ended;
    summary.needs = Object.fromEntries(Object.entries(game.sim.needs).map(([k, v]) => [k, Math.round(v)]));
  });

  // 6. Save and load.
  await step('save', () => {
    if (!game.save.write()) throw new Error('write failed');
    const t = game.sim.t;
    if (!game.save.load()) throw new Error('load failed');
    if (Math.abs(game.sim.t - t) > 1e-9) throw new Error('time changed across the save');
    summary.save = true;
  });

  // Put things back.
  restoreSave(savedRaw);
  console.error = origError;
  console.warn = origWarn;
  removeEventListener('error', onError);
  removeEventListener('unhandledrejection', onRejection);
  const fallbacks = warnings.filter((w) => w.includes('[places]'));
  const ok = problems.length === 0;
  document.body.dataset.smoke = ok ? 'ok' : 'fail';
  const report = { ...summary, warnings: fallbacks.length, problems };
  console.log(`SMOKE ${ok ? 'OK' : 'FAIL'} ${JSON.stringify(report)}`);
  window.smokeReport = report;
  return report;
}

/** Press through any card on screen (intro cards, moments) with its first button. */
function dismissCards(game) {
  for (let i = 0; i < 20 && game.ui.card; i++) {
    if (game.sim?.pendingCard) game.driver.chooseCard(0);
    else game.ui.confirmCard();
  }
}

/** Run the skip until the busy action (and its arrival) completes. */
function pump(game) {
  for (let i = 0; i < 2000 && game.sim.busy && !game.sim.ended; i++) {
    if (game.sim.pendingCard) {
      game.driver.chooseCard(0);
      dismissCards(game);
    }
    game.driver.tickSkip(0.1);
  }
  game.driver.endSkip();
}

function goto(game, placeId, entryId) {
  game.sim.location = { placeId, entryId };
  game.sim.busy = null;
  game.driver.endSkip();
  game.mode = 'playing';
  game.travel.arrive({ placeId, entryId }, { autosave: false });
}

/** One frame of the §11.8 order, minus input and the sim tick. */
function renderOnce(game) {
  const phaseInfo = game.driver.refreshPhase();
  const t = game.sim?.t ?? 0;
  game.player.update(1 / 60);
  game.interaction.update();
  game.view?.update(1 / 60, t, phaseInfo);
  game.crowd.update(1 / 60, t, game.driver.density);
  game.npcActors.update(1 / 60, t);
  game.lighting.apply(phaseInfo, game.def?.aq ?? 55, 1 / 60);
  game.cameraRig.update(1 / 60, game.player.position);
  game.ui.update(1);
  game.renderer.render(game.scene, game.camera);
}

function readSave() {
  try {
    return localStorage.getItem(SAVE.key);
  } catch {
    return null;
  }
}

function restoreSave(raw) {
  try {
    if (raw == null) localStorage.removeItem(SAVE.key);
    else localStorage.setItem(SAVE.key, raw);
  } catch {
    // nothing to restore
  }
}
