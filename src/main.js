// FROZEN after the skeleton (§14.0): the renderer, the game object, the frame loop and the key bindings.
import * as THREE from 'three';
import { CAMERA, RENDER } from './config.js';
import { Emitter } from './core/events.js';
import { big, cr, dur, level, dateLine } from './core/format.js';
import { createState, select, censusLines } from './sim/index.js';
import { INTRO_CARDS, NAMES } from './data/text.js';
import { PlaceManager } from './world/placeManager.js';
import { Lighting } from './world/lighting.js';
import { Crowd } from './world/crowd.js';
import { NpcActors } from './world/npcActors.js';
import { RideScene } from './world/ride.js';
import { Input } from './player/input.js';
import { Player } from './player/player.js';
import { CameraRig } from './player/cameraRig.js';
import { Interaction } from './player/interaction.js';
import { SimDriver } from './systems/simDriver.js';
import { Travel } from './systems/travel.js';
import { Save } from './systems/save.js';
import { installDebug } from './systems/debug.js';
import { UI } from './ui/ui.js';
import { Audio } from './audio/audio.js';

// --- Renderer ------------------------------------------------------------------------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, RENDER.pixelRatioMax));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false; // §11.11: no shadow maps; blob shadows under people
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#08090a');
const camera = new THREE.PerspectiveCamera(CAMERA.fov, innerWidth / innerHeight, CAMERA.near, RENDER.far);

// --- The game: one object every system reaches the others through (§11.5) ---------------------
const game = {
  renderer, scene, camera, canvas,
  mode: 'title', // 'title' | 'playing' | 'skipping' | 'riding' | 'ended'
  timeScale: 1, // ecu.speed
  quality: RENDER.quality,
  bus: new Emitter(),
  sim: null, // plain JSON State; replaced wholesale on load, so systems read game.sim each time
  places: null, view: null, def: null,
  player: null, cameraRig: null, input: null, interaction: null,
  crowd: null, npcActors: null, lighting: null, ride: null,
  driver: null, travel: null, ui: null, audio: null, save: null,

  /** Begin a new life in cell 4417-K: new seed, the given name (or a fresh one from data/text.js). */
  newLife(name) {
    const previous = game.sim?.name;
    const chosen = name || NAMES.filter((n) => n !== previous)[Math.floor(Math.random() * (NAMES.length - 1))] || NAMES[0];
    const seed = ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0x100000000)) >>> 0;
    resetStage();
    game.sim = createState({ seed, name: chosen });
    game.mode = 'playing';
    game.audio.start();
    game.travel.arrive(game.sim.location);
    showIntro(0);
  },

  /** Load the autosave (Continue), or with { dawn: true } the dawn save ("Wake at the last dawn"). */
  continueLife({ dawn = false } = {}) {
    resetStage();
    game.mode = 'playing';
    game.audio.start();
    if (!game.save.load({ dawn })) {
      game.ui.showCard({
        kicker: 'Ostrevane Sector',
        title: 'The record is unreadable',
        paragraphs: ['Whatever was saved cannot be read any more. The cell is still there.'],
        buttons: [{ label: 'Begin a new life', run: () => game.newLife() }],
      });
      return;
    }
    game.ui.say(dawn ? 'Back to the last dawn. The panels are coming up.' : 'You pick up the day where you left it.', 'thought');
  },
};

game.input = new Input(canvas);
game.cameraRig = new CameraRig(camera, game);
game.places = new PlaceManager(game);
game.lighting = new Lighting(game);
game.crowd = new Crowd(game);
game.npcActors = new NpcActors(game);
game.ride = new RideScene(game);
game.player = new Player(game);
game.interaction = new Interaction(game);
game.driver = new SimDriver(game);
game.travel = new Travel(game);
game.ui = new UI(game);
game.audio = new Audio(game);
game.save = new Save(game);
scene.add(game.player.model.root);
installDebug(game);

/** Clear transient stage state before a new life or a load. */
function resetStage() {
  game.ui.closePanels();
  game.ui.hideSkip();
  game.ui.hideObserve();
  game.ui.clearLog(); // the last life's lines are not this one's
  game.driver.rateOverride = null;
  game.driver.pose = null;
  // A journey cut short (an ending mid-ride): end the ride scene and its sound with it.
  const journey = game.travel.moving || game.travel.trip || game.ride.active;
  game.travel.moving = false;
  game.travel.trip = null;
  if (journey) {
    game.ride.finish();
    game.bus.emit('ride:end', {});
  }
  game.cameraRig.orbit(false);
  game.player.setPose(null);
  game.ui.fadeIn(0.4);
}

/**
 * "Begin a new life" from the title or the pause menu: there is one save, and the new life's first arrival writes
 * over it, so ask first when there is a life to lose. `onKeep` runs if the player keeps it.
 */
function confirmNewLife(name, onKeep = null) {
  const saved = game.save.read()?.sim;
  if (!saved || saved.ended) return game.newLife(name);
  const days = Math.max(1, Math.floor((saved.t ?? 0) / 24) + 1);
  game.ui.showCard({
    kicker: 'Ostrevane Sector',
    title: 'Begin again?',
    paragraphs: [
      `${saved.name ?? 'This life'}, ${dateLine(saved.t ?? 0)}, ${days} day${days === 1 ? '' : 's'} in, ${cr(saved.credits ?? 0)} to the name. There is one record, and a new life writes over it. This one will be forgotten.`,
    ],
    buttons: [
      { label: 'Keep this life', run: () => onKeep?.() },
      { label: 'Begin a new life', run: () => game.newLife(name) },
    ],
  });
}

function showIntro(index) {
  const card = INTRO_CARDS[index];
  if (!card) {
    game.ui.say('W A S D to walk, drag to look. E uses what is in front of you. Q: stop and look around.', 'hint');
    return;
  }
  game.ui.showCard({
    kicker: index === 0 ? `Sixday 31 · Primday · ${game.sim.name}` : '',
    title: card.title,
    paragraphs: [card.text],
    onClose: () => showIntro(index + 1),
  });
}

// --- Controls (§3) ---------------------------------------------------------------------------
const { input, ui, driver, cameraRig, interaction } = game;
input.onLook = (dx, dy) => cameraRig.look(dx, dy);
input.onZoom = (direction) => (ui.map.isOpen ? ui.map.zoom(direction) : cameraRig.zoom(direction));

/** Free-roam keys: only while playing, and not behind a card or the title. */
const playing = (action) => () => {
  if (game.mode === 'playing' && !ui.card && !ui.titleShown) action();
};
/** Keys that act in the world: also not while a menu or panel is open. */
const inWorld = (action) => playing(() => !ui.isModal && action());

input.onPress('KeyE', () => {
  if (game.mode === 'riding') return game.ride.skip();
  if (game.mode === 'playing' && !ui.isModal) interaction.use();
});
for (let n = 1; n <= 10; n++) {
  // 0 is the tenth row (shop menus run to ten).
  input.onPress(`Digit${n % 10}`, () => ui.pressNumber(n));
  input.onPress(`Numpad${n % 10}`, () => ui.pressNumber(n));
}
input.onPress('Enter', () => ui.confirmCard());
input.onPress('NumpadEnter', () => ui.confirmCard());
input.onPress('Space', () => ui.confirmCard());

// Q: Observe — crane to the vantage, show the place's note and its numbers.
input.onPress('KeyQ', playing(() => {
  if (ui.observing) return ui.hideObserve();
  if (ui.isModal || !game.view || !game.def) return;
  cameraRig.crane(game.view.vantage);
  ui.showObserve(game.def, observeNumbers());
}));
input.onPress('KeyV', inWorld(() => ui.toast(cameraRig.toggleFirstPerson() ? 'Looking (V to step back)' : 'Third person')));
input.onPress('KeyF', inWorld(() => driver.run('mask:toggle')));

// R: sleep here — the bunk, the sleep-hall cot or a bench, whichever is in reach; else the anywhere options.
input.onPress('KeyR', inWorld(() => {
  const target = interaction.target;
  let options = target?.kind === 'hotspot' ? interaction.optionsAt(target.id).filter((o) => o.id.startsWith('sleep')) : [];
  if (!options.length) options = anywhere().filter((o) => o.id.startsWith('sleep'));
  if (!options.length) return ui.toast('Nowhere to sleep here. A bunk, a cot or a bench.');
  ui.showActionMenu('Sleep', options);
}));
// Z: wait — 15 min, 1 h, or until a chosen hour (the sim's `wait` variants).
input.onPress('KeyZ', inWorld(() => {
  const options = anywhere().filter((o) => o.id === 'wait');
  if (!options.length) return ui.toast('Waiting is not built yet.');
  ui.showActionMenu('Wait', options);
}));
// H: habit travel — the known destinations from here.
input.onPress('KeyH', inWorld(() => {
  const options = anywhere().filter((o) => o.id === 'travel:habit');
  if (!options.length) return ui.toast('No known routes yet. Walk or ride one by hand first.');
  ui.openMenu('Go by habit', ['Known routes from here.'], options.map((o) => ({
    label: o.label, detail: o.detail ?? '', costText: o.costCr ? cr(Math.round(o.costCr * 10)) : '', timeText: o.minutes ? dur(o.minutes) : '',
    enabled: o.enabled !== false, reason: o.reason ?? '',
    run: () => game.travel.habit(o.ctx?.to ?? o.ctx?.toPlaceId ?? o.ctx?.arg),
  })));
}));

// The panels (§3): Tab pockets, T tally, L ledger, J journal, N news, M map.
for (const [code, name] of [['Tab', 'pockets'], ['KeyT', 'tally'], ['KeyL', 'ledger'], ['KeyJ', 'journal'], ['KeyN', 'news'], ['KeyM', 'map']]) {
  input.onPress(code, playing(() => !ui.menu && ui.togglePanel(name)));
}
for (const code of ['Equal', 'NumpadAdd']) input.onPress(code, () => ui.map.isOpen && ui.map.zoom(-1));
for (const code of ['Minus', 'NumpadSubtract']) input.onPress(code, () => ui.map.isOpen && ui.map.zoom(1));

input.onPress('Escape', () => {
  if (ui.dismiss()) return;
  if (game.mode === 'skipping') return driver.abandon();
  if (game.mode !== 'playing') return;
  ui.openMenu('Paused', ['The panels keep their schedule. The clock waits for you.'], [
    { label: 'Go on', enabled: true, run: () => {} },
    { label: 'Save now', enabled: true, run: () => ui.toast(game.save.write() ? 'Saved.' : 'Could not save.') },
    { label: game.audio.muted ? 'Sound: off' : 'Sound: on', enabled: true, run: () => ui.toast(game.audio.toggleMute() ? 'Sound off.' : 'Sound on.') },
    { label: `Detail: ${game.quality === 'low' ? 'low' : 'high'}`, enabled: true, run: () => ui.toast(`Detail ${game.places.setQuality(game.quality === 'low' ? 'high' : 'low')}.`) },
    { label: 'Begin a new life (this one is forgotten)', enabled: true, run: () => confirmNewLife() },
  ]);
});

/** The place-wide actions (sleep rough, wait, habit routes, the mask): listActions with no hotspot. */
function anywhere() {
  return game.sim ? interaction.optionsAt(undefined) : [];
}

function observeNumbers() {
  const def = game.def;
  const lines = [];
  let census = null;
  try {
    census = select.placeCensus(game.sim);
  } catch {
    // the place's own figure is enough
  }
  const value = census?.value ?? def.census?.value;
  if (value != null) lines.push(`${big(value)} ${census?.label ?? def.census?.label ?? ''}`.trim());
  if (census?.aq != null) lines.push(`Air grade ${census.grade} (${census.aq})`);
  if (census?.sector != null) lines.push(`${big(census.sector)} in Ostrevane Sector`);
  if (census?.planet != null) lines.push(`Trantor ${big(census.planet)}`);
  try {
    lines.push(...(censusLines(def.id, game.sim.t) ?? []));
  } catch {
    // the planet's figures are enough
  }
  lines.push(`Level ${level(def.level ?? 0)}${def.district ? ` · ${def.district}` : ''}`);
  return lines;
}

/** The current place's effective air quality (for the haze). */
function currentAq() {
  try {
    const grade = game.sim ? select.airGrade(game.sim) : null;
    if (grade && typeof grade.aq === 'number') return grade.aq;
  } catch {
    // fall back to the place's own figure
  }
  return game.def?.aq ?? 55;
}

// --- Title -----------------------------------------------------------------------------------
// Behind the title, the hive well (whatever its builder is today) drifts past.
// The saved sound and detail settings hold from the title on, whether you continue or begin again.
game.save.applySettings();
game.places.load('hive', 'fromRow');
function showTitle() {
  ui.showTitle({ canContinue: game.save.exists, onBegin: (name) => confirmNewLife(name, showTitle), onContinue: () => game.continueLife() });
}
showTitle();

// ?smoke=1: the headless smoke run (systems/smoke.js) — every place, every menu row, a tour, 48 h, a save.
if (new URLSearchParams(location.search).has('smoke')) {
  import('./systems/smoke.js').then((m) => m.runSmoke(game)).catch((error) => console.log(`SMOKE FAIL ${error?.stack ?? error}`));
}

// ?place=<id>[&entry=<id>][&hour=<h>][&vantage=1]: dev shortcut straight into a place (for screenshots of builders,
// e.g. headless Chrome --screenshot). Skips the title and intro cards; never writes the save.
const devParams = new URLSearchParams(location.search);
if (devParams.has('place') && !devParams.has('smoke')) {
  // The player's real save is never touched: writing is stubbed before the new life's first arrival autosave.
  game.save.write = () => false;
  game.ui.hideTitle();
  game.newLife('Teo Vey');
  for (let i = 0; i < 12 && game.ui.confirmCard?.() !== false; i++);
  const ecuApi = window.ecu;
  const place = devParams.get('place');
  const entry = devParams.get('entry') ?? undefined;
  ecuApi.goto(place, entry);
  if (devParams.has('hour')) {
    // Hold the body steady through the jump (a long idle jump would otherwise collapse you into the hospital),
    // then make sure we are still standing in the place asked for.
    ecuApi.setHour(Number(devParams.get('hour')), { hold: true });
    if (game.def?.id !== place || game.mode !== 'playing') ecuApi.goto(place, entry);
  }
  if (devParams.has('vantage')) {
    // The place may still be loading: crane once it has been entered (and now, if it already has).
    const off = game.bus.on('place:entered', () => {
      off?.();
      if (game.view?.vantage) game.cameraRig.crane(game.view.vantage);
    });
    if (game.view?.vantage && game.def?.id === devParams.get('place')) game.cameraRig.crane(game.view.vantage);
  }
}

// Builders that show sim facts (the cell's door light, shelf, terminal) read them through view.sync(sim):
// on arrival and about once a second. Builders never import the sim themselves.
function syncView() {
  if (!game.sim || !game.view?.sync) return;
  try {
    game.view.sync(game.sim);
  } catch (error) {
    if (!syncView.warned) console.warn('[main] view.sync failed', error);
    syncView.warned = true;
  }
}
game.bus.on('place:entered', syncView);
let syncClock = 0;

const titleView = { angle: 0 };
function driftTitleCamera(dt) {
  titleView.angle += dt * 0.04;
  const view = game.view;
  const [x, y, z] = view?.vantage?.look ?? [0, 1, 0];
  camera.position.set(x + Math.cos(titleView.angle) * 9, y + 3.5, z + Math.sin(titleView.angle) * 9);
  camera.lookAt(x, y + 1.5, z);
}

// --- The loop (§11.8) --------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(Math.max(0, (now - last) / 1000), 0.1);
  last = now;
  const modal = ui.isModal;

  // 1. Input.
  input.enabled = game.mode === 'playing' && !modal;
  input.poll(dt);

  // 2. The sim.
  if (game.mode === 'playing' && !modal) driver.tickFree(dt);
  else if (game.mode === 'skipping' && !modal) driver.tickSkip(dt);
  else if (game.mode === 'riding') {
    game.ride.update(dt);
    driver.tickSkip(dt);
  }

  // 3. The player and what is in front of them.
  if (game.mode !== 'title') {
    game.player.update(dt);
    interaction.update();
  }

  // 4–6. The place, its people, its light.
  const phaseInfo = driver.refreshPhase();
  const t = game.sim?.t ?? 0;
  syncClock += dt;
  if (syncClock >= 1) {
    syncClock = 0;
    syncView();
  }
  game.view?.update(dt, t, phaseInfo);
  game.crowd.update(dt, t, game.sim ? driver.density : 0.6);
  if (game.sim) game.npcActors.update(dt, t);
  game.lighting.apply(phaseInfo, currentAq(), dt);

  // 7. Camera.
  if (game.mode === 'title') driftTitleCamera(dt);
  else cameraRig.update(dt, game.player.position);

  // 8–9. HUD and sound.
  ui.update(dt);
  game.audio.update(dt);

  // 10. Draw.
  if (game.mode === 'riding' && game.ride.active) renderer.render(game.ride.scene, game.ride.camera);
  else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Closing or hiding the tab keeps the minute you left at (when calm: not mid-ride, not mid-journey).
const saveOnLeave = () => {
  try {
    game.driver.saveNow('leave');
  } catch (error) {
    console.warn('[main] save on leave failed', error);
  }
};
addEventListener('pagehide', saveOnLeave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveOnLeave();
});

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  game.ride.resize(innerWidth, innerHeight);
});
