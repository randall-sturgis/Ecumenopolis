// Owner: P8 — the headless smoke harness. Open http://localhost:5175/?smoke=1 (or run headless Chrome with
// --dump-dom on that URL) and read the console: it ends with one line, `SMOKE OK {…}` or `SMOKE FAIL {…}`,
// and sets <body data-smoke="ok|fail">. It never touches your real save (it is put back afterwards).
//
// What it does, through the same paths the game uses:
//   1. begins a new life and dismisses the intro cards;
//   2. builds every place (travel.arrive), renders one frame of each, and records draw calls and anchors
//      (warning when a place goes over the §11.11 budget of 150 draw calls or 500k triangles);
//   3. builds every place a second time and checks GPU memory (geometries, textures) did not grow: the
//      place lifecycle disposes what it built; then flips the quality to low and back;
//   4. lists every hotspot's and exit's actions and performs each one on a throwaway copy of the state;
//   5. walks real exits through the driver (cell → hive → Tallow Row → junction → vat works → junction →
//      Exchange → junction → Tallow Row → hive → cell), then tries a habit route back;
//   6. uses one exit the way E does (Travel.useExit with its fades); a wait is abandoned with Esc;
//   7. lives 48 game hours with wait and sleep (cards answered with their first choice; the body is kept
//      fed and watered here, because this is a test of the plumbing, not of the balance — that is §12's);
//   8. writes and reloads the save, mid-wait: place, position, time, money, needs and the busy skip return;
//   9. calls every `ecu` helper of §13, and ends a life to check the ending card's "Wake at the last dawn";
//  10. starts the sound, plays every cue and every place's ambience for a moment.
// Any thrown error, console.error, window error or unhandled rejection fails the run. A busy action that
// never completes fails it too.
import { PLACES } from '../data/places.js';
import { SAVE, RENDER, NEEDS } from '../config.js';
import { listActions, perform, canUseExit } from '../sim/index.js';

const TOUR = [
  ['cell', 'door'], ['hive', 'toRow'], ['tallowRow', 'toJunction'], ['junction', 'rideWorks'], ['vatWorks', 'rideHome'],
  ['junction', 'rideExchange'], ['exchange', 'rideHome'], ['junction', 'toRow'], ['tallowRow', 'toHive'], ['hive', 'toCell'],
];
const CUES = ['chime', 'clack', 'coin', 'meter', 'cough', 'buy', 'door', 'lift', 'express', 'alarm', 'cardIn', 'collapse', 'heartbeat', 'click', 'punch', 'step'];
const BUDGET = RENDER.budget ?? { drawCalls: 150, triangles: 500000 };
const STUCK_HOURS = 72; // a busy action still running this long after its own end is stuck

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const clone = (value) => JSON.parse(JSON.stringify(value));

export async function runSmoke(game) {
  const problems = [];
  const warnings = [];
  const notes = [];
  const summary = { places: {}, memory: null, actionsTried: 0, actionsOk: 0, tour: [], habit: null, hours: 0, cards: 0, collapses: 0, save: false, ecu: [], audio: false, saves: 0 };
  const savedRaw = readSave();
  const offSave = game.bus.on('save:written', () => summary.saves++);
  const offCollapse = game.bus.on('sim:collapse', () => summary.collapses++);

  // Catch everything that would show up as a console error.
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...args) => {
    problems.push(`console.error: ${args.map(String).join(' ')}`.slice(0, 600));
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
      problems.push(`${name}: ${error?.stack ?? error}`.slice(0, 1200));
    }
  };

  // 1. A new life.
  await step('newLife', () => {
    game.ui.hideTitle();
    game.newLife('Smoke Test');
    dismissCards(game);
  });

  // 2. Every place builds and renders, within budget.
  for (const id of Object.keys(PLACES)) {
    await step(`place ${id}`, () => {
      const before = warnings.length;
      goto(game, id, PLACES[id].entries?.[0] ?? 'start');
      if (game.def?.id !== id) throw new Error(`arrive loaded ${game.def?.id}`);
      renderOnce(game);
      const info = game.renderer.info.render;
      summary.places[id] = {
        calls: info.calls,
        triangles: info.triangles,
        anchors: Object.keys(game.view.anchors).length,
        fallbackAnchors: Object.values(game.view.anchors).filter((a) => a.fallback).length,
        fallbackWarnings: warnings.slice(before).filter((w) => w.includes('[places]')).length,
        far: game.camera.far,
      };
      if (info.calls > BUDGET.drawCalls) notes.push(`${id}: ${info.calls} draw calls (budget ${BUDGET.drawCalls})`);
      if (info.triangles > BUDGET.triangles) notes.push(`${id}: ${info.triangles} triangles (budget ${BUDGET.triangles})`);
    });
    await tick();
  }

  // 3. The lifecycle releases what it builds: a second lap of every place must not grow GPU memory.
  await step('lifecycle', async () => {
    const lap = async () => {
      for (const id of Object.keys(PLACES)) {
        goto(game, id, PLACES[id].entries?.[0] ?? 'start');
        renderOnce(game);
        await tick();
      }
      goto(game, 'cell', 'start');
      renderOnce(game);
      const m = game.renderer.info.memory;
      return { geometries: m.geometries, textures: m.textures };
    };
    const first = await lap();
    const second = await lap();
    summary.memory = { first, second };
    if (second.geometries > first.geometries + 8 || second.textures > first.textures + 4) {
      throw new Error(`GPU memory grew between laps: ${JSON.stringify(first)} → ${JSON.stringify(second)}`);
    }
    // Quality: low halves the far counts and the crowd cap, then back to high; the place rebuilds in place.
    goto(game, 'tallowRow', PLACES.tallowRow.entries?.[0] ?? 'start');
    renderOnce(game);
    const high = game.renderer.info.render.triangles;
    game.places.setQuality('low');
    renderOnce(game);
    const low = game.renderer.info.render.triangles;
    if (game.def?.id !== 'tallowRow' || RENDER.quality !== 'low') throw new Error('quality low did not rebuild the place');
    game.places.setQuality('high');
    renderOnce(game);
    summary.quality = { high, low };
  });

  // 4. Every menu row, performed on a throwaway copy.
  await step('menus', () => {
    const base = clone(game.sim);
    base.credits = 5000; // so cost checks do not hide the action bodies
    base.pendingCard = null; // and a card waiting for an answer does not block them all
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

  // 5. Walk real exits through the driver, then a habit route back.
  await step('tour', async () => {
    goto(game, 'cell', 'start');
    feed(game);
    game.sim.credits = Math.max(game.sim.credits, 500);
    for (const [placeId, exitId] of TOUR) {
      if (game.def.id !== placeId) throw new Error(`tour expected ${placeId}, at ${game.def.id}`);
      const exit = PLACES[placeId].exits.find((e) => e.id === exitId);
      answerCards(game);
      const r = game.driver.run('travel', { placeId, exitId }, { mode: 'riding', seconds: 0.2 });
      if (!r?.ok) throw new Error(`travel ${placeId}>${exitId}: ${r?.text}`);
      pump(game, problems);
      if (game.def.id !== exit.to) throw new Error(`travel ${placeId}>${exitId} ended at ${game.def.id}`);
      summary.tour.push(`${placeId}>${exitId}`);
      await tick();
    }
    const habits = listActions(game.sim, { placeId: game.def.id }).filter((o) => o.id === 'travel:habit');
    const target = habits.find((o) => (o.ctx.to ?? o.ctx.toPlaceId) === 'vatWorks' && o.enabled);
    if (!target) throw new Error(`no habit route to vatWorks (${habits.map((o) => o.ctx.to).join(', ')})`);
    answerCards(game);
    const r = game.driver.run('travel:habit', target.ctx, { mode: 'riding', seconds: 0.2 });
    if (!r?.ok) throw new Error(`habit: ${r?.text}`);
    pump(game, problems);
    if (game.def.id !== 'vatWorks') throw new Error(`habit ended at ${game.def.id}`);
    summary.habit = `cell → vatWorks, ${target.minutes} min`;
  });

  // 6a. One exit the way E uses it: Travel.useExit with its fades, driven by the real frame loop.
  await step('useExit', async () => {
    goto(game, 'cell', 'start');
    const used = await game.travel.useExit('door');
    if (!used) throw new Error('useExit(door) refused');
    // Headless Chrome throttles requestAnimationFrame, so step the sim here as the frame loop would.
    for (let i = 0; i < 200 && (game.def?.id !== 'hive' || game.travel.moving); i++) {
      if (game.mode === 'riding' || game.mode === 'skipping') game.driver.tickSkip(0.05);
      game.ride?.update?.(0.05);
      await new Promise((r) => setTimeout(r, 50));
    }
    if (game.def?.id !== 'hive' || game.mode !== 'playing') throw new Error(`useExit ended at ${game.def?.id} in mode ${game.mode}`);
    summary.useExit = true;
  });

  // 6b. The Z menu and Esc: wait rows exist, a wait can be abandoned part-way.
  await step('wait/abandon', () => {
    goto(game, 'cell', 'start');
    const waits = listActions(game.sim, { placeId: 'cell' }).filter((o) => o.id === 'wait');
    if (waits.length < 3 || !waits.some((o) => o.ctx.until != null)) throw new Error(`wait rows: ${waits.map((o) => o.label).join(', ')}`);
    answerCards(game);
    const r = game.driver.run('wait', waits[1].ctx);
    if (!r?.ok || game.mode !== 'skipping') throw new Error(`wait did not skip: ${r?.text}`);
    game.driver.tickSkip(0.1);
    game.driver.abandon();
    if (game.sim.busy || game.mode !== 'playing') throw new Error('abandon left the wait running');
  });

  // 7. 48 game hours of waiting and sleeping.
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
      feed(game);
      if (!game.sim.busy) {
        if (game.def.id !== 'cell') goto(game, 'cell', 'start');
        const hour = game.sim.t % 24;
        const night = hour >= 21 || hour < 5;
        const r = night ? game.driver.run('sleep', { placeId: 'cell', hotspotId: 'bunk' }) : game.driver.run('wait', { placeId: 'cell', hours: 1 });
        if (!r?.ok) throw new Error(`${night ? 'sleep' : 'wait'} at ${hour.toFixed(2)}: ${r?.text}`);
      }
      pump(game, problems, start + 60);
      renderOnce(game);
      await tick();
    }
    game.timeScale = timeScale;
    summary.hours = Math.round((game.sim.t - start) * 10) / 10;
    if (summary.hours < 48 && !game.sim.ended) throw new Error(`only ${summary.hours} h passed`);
    summary.ended = game.sim.ended;
    summary.needs = Object.fromEntries(Object.entries(game.sim.needs).map(([k, v]) => [k, Math.round(v)]));
  });

  // 8. Save and load: idle, then mid-wait (the skip resumes), position kept.
  await step('save', () => {
    if (game.sim.ended) game.newLife('Smoke Test');
    dismissCards(game);
    goto(game, 'tallowRow', PLACES.tallowRow.entries?.[0] ?? 'start');
    const anchor = Object.values(game.view.anchors).find((a) => !a.fallback && game.player.isWalkable(a.x + 0.5, a.z + 0.5));
    if (anchor) game.player.teleport({ x: anchor.x + 0.5, z: anchor.z + 0.5, heading: 1 });
    answerCards(game);
    const before = { t: game.sim.t, credits: game.sim.credits, needs: { ...game.sim.needs }, x: game.player.position.x, z: game.player.position.z };
    if (!game.save.write()) throw new Error('write failed');
    game.sim.credits += 999; // to be undone by the load
    if (!game.save.load()) throw new Error('load failed');
    if (Math.abs(game.sim.t - before.t) > 1e-9) throw new Error('time changed across the save');
    if (game.sim.credits !== before.credits) throw new Error('credits changed across the save');
    if (JSON.stringify(game.sim.needs) !== JSON.stringify(before.needs)) throw new Error('needs changed across the save');
    if (game.def?.id !== 'tallowRow') throw new Error(`loaded into ${game.def?.id}`);
    if (Math.hypot(game.player.position.x - before.x, game.player.position.z - before.z) > 0.01) throw new Error('position not restored');

    const waits = listActions(game.sim, { placeId: 'tallowRow' }).filter((o) => o.id === 'wait');
    answerCards(game);
    const r = game.driver.run('wait', waits[1]?.ctx ?? { hours: 1 });
    if (r?.ok && game.sim.busy) {
      game.driver.tickSkip(0.1);
      const busy = clone(game.sim.busy);
      if (!game.save.write()) throw new Error('write (busy) failed');
      game.driver.endSkip();
      game.sim.busy = null;
      if (!game.save.load()) throw new Error('load (busy) failed');
      if (JSON.stringify(game.sim.busy) !== JSON.stringify(busy)) throw new Error('busy not restored');
      if (game.mode !== 'skipping') throw new Error(`busy load left mode ${game.mode}`);
      pump(game, problems);
    }
    summary.save = true;
  });

  // 9. Every console helper (§13), then an ending and the way back from it.
  await step('ecu', async () => {
    const ecu = window.ecu;
    goto(game, 'cell', 'start');
    const calls = [
      ['give', () => ecu.give('cartridge', 2) >= 2],
      ['give garment', () => ecu.give('usedTunic') >= 1],
      ['credits', () => ecu.credits(200) === 200 && game.sim.credits === 2000],
      ['needs', () => Math.round(ecu.needs({ air: 33 }).air) === 33],
      ['goto', () => ecu.goto('vatWorks', 'fromJunction') === 'vatWorks' && game.def.id === 'vatWorks'],
      ['time', () => {
        const t = game.sim.t;
        feed(game);
        ecu.time(2);
        return game.sim.t > t;
      }],
      ['setHour', () => {
        feed(game);
        ecu.setHour(5.5);
        return Math.abs((game.sim.t % 24) - 5.5) < 0.05 || game.sim.pendingCard || game.sim.busy;
      }],
      ['speed', () => ecu.speed(3) === 3 && ecu.speed(1) === 1],
      ['event', () => ecu.event('waterCut')?.includes('waterCut')],
      ['ill', () => ecu.ill('gutFever')?.includes('gutFever')],
      ['card', () => ecu.card('stickyValve') === 'stickyValve' && game.sim.pendingCard?.cardId === 'stickyValve'],
      ['regard', () => {
        if (game.sim.pendingCard) game.driver.chooseCard(1);
        dismissCards(game);
        return ecu.regard('corvel', 60) === 60;
      }],
      ['hire', () => ecu.hire('clerk') === 'clerk'],
      ['evict', () => ecu.evict() === 'lockedOut'],
      ['quality', () => ecu.quality('low') === 'low' && ecu.quality('high') === 'high'],
      ['autoplay', () => {
        const s = ecu.autoplay('frugal', 1);
        return s && s.hours >= 12;
      }],
      ['info', () => typeof ecu.info().calls === 'number'],
      ['places', () => ecu.places().length === Object.keys(PLACES).length],
    ];
    for (const [name, call] of calls) {
      let ok = false;
      try {
        ok = Boolean(call());
      } catch (error) {
        throw new Error(`ecu.${name} threw: ${error?.stack ?? error}`);
      }
      if (game.sim.pendingCard) game.driver.chooseCard(0);
      dismissCards(game);
      game.driver.endSkip();
      summary.ecu.push(`${name}:${ok ? 'ok' : 'off'}`);
      if (!ok) notes.push(`ecu.${name} did not have its effect`);
      await tick();
    }

    // The ending card, and "Wake at the last dawn" (the autosave).
    game.newLife('Smoke Test');
    dismissCards(game);
    goto(game, 'cell', 'start');
    if (!game.save.write()) throw new Error('save before ending failed');
    ecu.end('register');
    if (game.mode !== 'ended' || !game.ui.card) throw new Error('ending card did not show');
    const wake = [...(game.ui.nodes?.['card-buttons']?.querySelectorAll('button') ?? [])].find((b) => /dawn/i.test(b.textContent));
    if (!wake) throw new Error('ending card has no "Wake at the last dawn"');
    wake.click();
    dismissCards(game);
    if (game.sim.ended || game.mode === 'ended') throw new Error('waking at the last dawn did not bring the life back');
  });

  // 10. Sound: start the context, set every place's ambience, play every cue, run the mixer.
  await step('audio', async () => {
    const audio = game.audio;
    audio.start();
    audio.waiting?.(); // headless: there is no gesture to wait for
    if (!audio.ctx) {
      notes.push('audio: no AudioContext here');
      return;
    }
    for (const id of Object.keys(PLACES)) {
      goto(game, id, PLACES[id].entries?.[0] ?? 'start');
      for (let i = 0; i < 4; i++) audio.update(0.1);
    }
    for (const id of CUES) audio.cue(id);
    game.bus.emit('phase', { phase: 'rising', k: 0 });
    for (const mode of ['express', 'lift', 'freight', 'walk', 'habit']) {
      game.bus.emit('ride:start', { from: 'junction', to: 'vatWorks', mode });
      audio.update(0.2);
      game.bus.emit('ride:end', {});
    }
    audio.setCrowd(1);
    for (let i = 0; i < 10; i++) audio.update(0.1);
    audio.toggleMute();
    audio.toggleMute();
    summary.audio = audio.ctx.state;
  });

  // Put things back.
  offSave();
  offCollapse();
  restoreSave(savedRaw);
  console.error = origError;
  console.warn = origWarn;
  removeEventListener('error', onError);
  removeEventListener('unhandledrejection', onRejection);
  const fallbacks = warnings.filter((w) => w.includes('[places]'));
  const ok = problems.length === 0;
  document.body.dataset.smoke = ok ? 'ok' : 'fail';
  const report = { ...summary, warnings: fallbacks.length, notes, problems };
  console.log(`SMOKE ${ok ? 'OK' : 'FAIL'} ${JSON.stringify(report)}`);
  window.smokeReport = report;
  return report;
}

/** Press through any card on screen (intro cards, moments) with its first button. */
function dismissCards(game) {
  for (let i = 0; i < 20 && game.ui.card; i++) {
    if (game.sim?.pendingCard) game.driver.chooseCard(0);
    else if (game.ui.confirmCard() === false) break;
  }
}

/** Answer any card the sim has dealt (moments, queue offers) with its first choice. */
function answerCards(game) {
  for (let i = 0; i < 20 && game.sim?.pendingCard; i++) game.driver.chooseCard(0);
  dismissCards(game);
}

/** Keep the body going (this is a smoke test of the plumbing, not the balance). */
function feed(game) {
  const needs = game.sim?.needs;
  if (!needs) return;
  for (const id of NEEDS.stored) needs[id] = Math.max(needs[id], 60);
}

/** Run the skip until the busy action (and its arrival) completes. Records a stuck busy as a problem. */
function pump(game, problems, untilT = Infinity) {
  const busy = game.sim.busy;
  for (let i = 0; i < 2000 && game.sim.busy && !game.sim.ended && game.sim.t < untilT; i++) {
    if (game.sim.pendingCard) {
      game.driver.chooseCard(0);
      dismissCards(game);
    }
    game.driver.tickSkip(0.1);
    const b = game.sim.busy;
    if (b && game.sim.t > (b.untilH ?? game.sim.t) + STUCK_HOURS) {
      problems?.push(`busy "${b.actionId}" still running ${Math.round(game.sim.t - b.untilH)} h after its end`);
      game.sim.busy = null;
      break;
    }
  }
  if (busy && game.sim.busy === busy && game.sim.t >= untilT) game.sim.busy = null;
  game.driver.endSkip();
}

function goto(game, placeId, entryId) {
  answerCards(game);
  game.sim.location = { placeId, entryId };
  game.sim.busy = null;
  game.driver.endSkip();
  game.travel.moving = false;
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
  game.audio.update(1 / 60);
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
