// Owner: P7 — everything drawn over the world: the HUD (§3), the prompt, the log and toasts, fades, menus, cards,
// Observe, the skip overlay, the title, the pause menu and the ending card. Panels live in panels.js and the map
// in map.js. Public methods keep the skeleton's signatures (main.js, the driver and travel call them).
import { select } from '../sim/index.js';
import { CENSUS, NEEDS, TIME } from '../config.js';
import { cr, clock, dateLine, dur, big, level } from '../core/format.js';
import { clamp } from '../core/math.js';
import { PLACES } from '../data/places.js';
import { isVatJob } from '../data/jobs.js';
import * as CARD_DATA from '../data/cards.js';
import { Panels } from './panels.js';
import { MapView } from './map.js';

// The eight bars, in HUD order, with their labels (§5).
export const BARS = [
  ['air', 'Breath'], ['water', 'Water'], ['food', 'Food'], ['shelter', 'Shelter'],
  ['sleep', 'Rest'], ['clothing', 'Clothes'], ['employment', 'Work'], ['health', 'Health'],
];
const PHASE_LABEL = { rising: 'Rising', daybright: 'Daybright', amber: 'Amber', dim: 'Dim' };
const PHASE_NOTE = {
  rising: 'The ceiling panels come up, strip by strip.',
  daybright: 'Daybright. The panels hold steady.',
  amber: 'The panels go amber. The evening window.',
  dim: 'Night strips. Every third one lit, and blue.',
};
const SCHEDULE_NAME = { ostrevane: 'Ostrevane', kessendine: 'Kessendine', sky: 'Sky' };
const ACTIVITY_KICKER = {
  queue: 'In the queue', sleep: 'Asleep', shift: 'On shift', work: 'Working', wait: 'Waiting', wash: 'Washing',
  sit: 'Sitting', class: 'In class', walk: 'Walking', ride: 'Riding', eat: 'Eating', treat: 'Being seen',
};
const HUD_HZ = 4;
const LOG_LINES = 6;
const SIGNS = 3; // how many exits the signage strip shows
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const RIDE_LINE = { express: 'Ring Line', lift: 'Lift', freight: 'Freight lift', walk: 'On foot', habit: 'By habit' };
const BAD_AIR = ['D', 'E'];

const KEY_TABLE = [
  ['W A S D', 'walk · Shift hurries'], ['drag / arrows', 'look · wheel zooms'], ['E', 'use what is in front of you'],
  ['1–9 / click', 'choose'], ['Q', 'observe'], ['V', 'first-person gaze'], ['F', 'mask on or off'], ['R', 'sleep here'],
  ['Z', 'wait'], ['H', 'habit travel'], ['Tab', 'pockets'], ['T', 'tally'], ['L', 'ledger'], ['J', 'journal'], ['N', 'news'],
  ['M', 'map · wheel or + / −'], ['Esc', 'close · pause'],
];

export const el = (html) => {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
};
export const escapeHtml = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** select.* results may be strings or small objects; turn either into display text. */
const asText = (value) => (value == null ? '' : typeof value === 'string' || typeof value === 'number' ? String(value) : value.text ?? value.label ?? '');
/** A select.* call that never takes the HUD down. */
export const safe = (fn, fallback = null) => {
  try {
    return fn() ?? fallback;
  } catch (error) {
    if (!safe.warned) console.warn('[ui] a select.* call failed', error);
    safe.warned = true;
    return fallback;
  }
};

/** What a need below its thresholds is doing to you, in plain words (§5). Used by the tooltip and the tally. */
export function needEffects(id, value, state) {
  const out = [];
  const N = NEEDS;
  switch (id) {
    case 'air':
      if (value < N.air.severeBelow) out.push('Health −3/h. The edges of sight go dark. Walking slows.');
      else if (value < N.air.damageBelow) out.push('Health −1/h. The grey cough is looking for you.');
      if (value < N.air.coughBelow) out.push('Coughing. Rest drains faster. Shift performance −0.15.');
      break;
    case 'water':
      if (value <= 0) out.push('Health −6/h.');
      else if (value < N.water.damageBelow) out.push('Health −2/h. Walking slows.');
      if (value < N.water.headacheBelow) out.push('A headache behind the eyes. Shift performance −0.15.');
      break;
    case 'food':
      if (value <= 0) out.push('Health −4/h. You may faint where you stand.');
      else if (value < N.food.damageBelow) out.push('Health −1.5/h.');
      if (value < N.food.perfBelow) out.push('Light-headed. Shift performance −0.15.');
      break;
    case 'shelter':
      if (value < N.sleep.lowShelterBelow) out.push('Worry: sleep quality ×0.9 even at home.');
      break;
    case 'sleep':
      if (value < N.sleep.collapseBelow) out.push('Two hours like this and you will drop where you stand.');
      if (value < N.sleep.slowBelow) out.push('Walking slows, the floor sways. Shift performance −0.15.');
      break;
    case 'clothing':
      if (value < 20) out.push('Pell will not serve you at a table. A rash is possible.');
      if (value < 40) out.push('Stalls add 10%. The foreman docks a tenth of the shift.');
      else if (value < 55) out.push('Below the Kessendine gate (55).');
      else if (value < 70) out.push('Below the clerks’ line (70).');
      break;
    case 'employment':
      if (state?.job?.id) {
        if (value < 15) out.push('A final warning is coming. At 0 you are dismissed.');
        else if (value >= 80 && isVatJob(state.job.id)) out.push('The foreman offers overtime and a free advance.');
      } else if (value < 30) out.push('At 0: a vagrancy notice and a 20 cr fine.');
      break;
    case 'health':
      if (value < N.health.desaturateBelow) out.push('The world goes grey. At 0 you collapse.');
      if (value < N.health.slowBelow) out.push('Walking slows. Shift performance −0.15.');
      break;
    default:
      break;
  }
  return out;
}

/** Everything drawn over the world. */
export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.menu = null; // { title, lines, options }
    this.card = null; // { onClose, buttons }
    this.titleShown = false;
    this.paused = false;
    this.observing = false;
    this.skip = null; // { label, activity, startNeeds, startT }
    this.hudTimer = 0;
    this.fastTimer = 0;
    this.promptText = null;
    this.tipNeed = null;
    this.endingId = null;
    this.lastCredits = null;
    this.titleClock = 0;
    this.#build();
    this.panels = new Panels(game, this.root);
    this.map = new MapView(game, this.root);
    this.#listen();
    this.#devHook();
  }

  /**
   * ?ui=<what> (dev only, with ?place): open a panel or overlay a moment after loading, for headless screenshots.
   * pockets | tally | ledger | journal | news | map0…map4 | pause | skip | card | menu:<hotspotId> | observe | ending
   */
  #devHook() {
    let what = null;
    try {
      what = new URLSearchParams(location.search).get('ui');
    } catch {
      return;
    }
    if (!what) return;
    document.body.classList.add('still'); // headless virtual time does not run compositor animations
    setTimeout(() => {
      const { game } = this;
      if (!game.sim) return;
      if (/^map\d$/.test(what)) {
        this.map.level = Number(what[3]);
        this.openPanel('map');
      } else if (what === 'pause') {
        game.input.listeners.get('Escape')?.forEach((fn) => fn({}));
      } else if (what === 'skip') {
        game.driver.run('wait', { placeId: game.def.id, hours: 1 });
        if (!game.sim.busy) this.showSkip({ label: 'Waiting', activity: 'wait', abandonable: true });
      } else if (what === 'card') {
        this.showCard({ kicker: 'A moment', cardId: 'dev', title: 'A boy offers to sell you his place', paragraphs: ['He is about nine, and he has been standing here since before you came. One credit, he says, and he will go and stand somewhere else.'], buttons: [{ label: 'Pay him the credit', detail: '−1 cr · −20 min in the queue' }, { label: 'Shake your head' }] });
      } else if (what.startsWith('menu:')) {
        const id = what.slice(5);
        const spot = game.def.hotspots.find((h) => h.id === id);
        if (spot) game.ui.showActionMenu(spot.label, game.interaction.optionsAt(id), ['Open until 22:00 · Brannoch is here.']);
      } else if (what === 'observe') {
        game.input.listeners.get('KeyQ')?.forEach((fn) => fn({}));
      } else if (what === 'ending') {
        game.mode = 'ended';
        this.endingId = 'register';
        this.showCard({ kicker: 'Ostrevane Sector', title: 'Entered in the register', paragraphs: ['Resident 4417-K, Tallow Row, Ostrevane: entered in the sector register.'], buttons: [{ label: 'Wake at the last dawn' }, { label: 'Begin a new life' }] });
      } else if (what === 'walk' || what === 'hurry') {
        // Walk forward for two seconds (to see the gait, the crowd's drag, the camera following).
        game.input.held.add('KeyW');
        if (what === 'hurry') game.input.held.add('ShiftLeft');
        setTimeout(() => game.input.held.clear(), 2000);
      } else if (what === 'gaze') {
        game.input.listeners.get('KeyV')?.forEach((fn) => fn({}));
        game.cameraRig.look(0, -120);
      } else if (['pockets', 'tally', 'ledger', 'journal', 'news', 'map'].includes(what)) {
        this.openPanel(what);
      }
    }, 1200);
  }

  #build() {
    this.root.innerHTML = `
      <div id="vignette"></div>
      <div id="hud" hidden>
        <div id="topline">
          <div id="clock-date"></div>
          <div id="clock-row"><span id="clock-time"></span><span id="clock-phase"></span></div>
          <div id="clock-local"></div>
          <div id="clock"></div>
        </div>
        <div id="signage"></div>
        <div id="census"><div id="census-place"></div><div id="census-count"></div><div id="census-planet"></div></div>
        <div id="purse"><div id="credits"></div><div id="debt"></div><div id="obligation"></div></div>
        <div id="needs">${BARS.map(([id, label]) => `
          <div class="need" data-need="${id}"><span class="need-label">${label}</span><div class="bar"><i></i><s class="tick t20"></s><s class="tick t40"></s></div><b class="need-value"></b></div>`).join('')}
          <div id="status"></div>
        </div>
        <div id="need-tip" hidden></div>
        <div id="log"></div>
        <div id="prompt"><div class="prompt-main"></div><div class="prompt-sub"></div></div>
        <div id="toasts"></div>
        <div id="banner"><div class="banner-kicker"></div><div class="banner-name"></div></div>
        <div id="keys"></div>
      </div>
      <div id="fade"><span id="fade-text"></span></div>
      <div id="observe" hidden><div class="observe-inner"><div class="kicker" id="observe-kicker"></div><p id="observe-text"></p><div id="observe-numbers"></div><p class="hint"><kbd>Q</kbd>or <kbd>Esc</kbd>to come back</p></div></div>
      <div id="skip" hidden><div class="skip-inner">
        <div class="skip-dial">${dialSvg()}</div>
        <div class="skip-main">
          <div class="kicker" id="skip-kicker"></div><div id="skip-label"></div>
          <div id="skip-clock"></div>
          <div class="skip-bar"><i></i></div><div id="skip-left"></div>
        </div>
        <div id="skip-needs"></div>
        <button id="skip-stop" hidden>Stop here <kbd>Esc</kbd></button>
      </div></div>
      <div class="panel small" id="panel-menu" hidden>
        <div class="panel-head"><h2 id="menu-title"></h2><button class="close" data-close-menu>Esc</button></div>
        <div class="panel-body"><div id="menu-lines"></div><div id="menu-options"></div><div id="menu-extra"></div></div>
      </div>
      <div class="overlay" id="card" hidden><div class="card-inner">
        <div class="kicker" id="card-kicker"></div><h1 id="card-title"></h1><div id="card-text"></div>
        <div class="footnote" id="card-footnote"></div><div id="card-buttons"></div><div id="card-hint"></div>
      </div></div>
      <div class="overlay" id="title" hidden><div class="title-inner">
        <div class="kicker">Trantor · Ostrevane Sector · Level −62 · ${escapeHtml(TIME.yearLabel)}</div>
        <h1>Ecumenopolis</h1>
        <p class="subtitle">The daily life of an unremarkable person on a planet that is one city.</p>
        <div class="title-census"><span id="title-planet"></span><small>people under the metal. One of them is about to wake up.</small></div>
        <label class="name-field">Your name <input id="title-name" maxlength="28" spellcheck="false" autocomplete="off" /></label>
        <div id="title-buttons"></div>
        <p class="controls-brief"><kbd>W A S D</kbd>walk <kbd>drag</kbd>look <kbd>E</kbd>use <kbd>F</kbd>mask <kbd>H</kbd>a known route, by habit <kbd>Q</kbd>observe <kbd>Tab</kbd>pockets <kbd>M</kbd>map <kbd>Esc</kbd>pause · all keys</p>
      </div></div>`;

    const ids = ['hud', 'clock', 'clock-date', 'clock-time', 'clock-phase', 'clock-local', 'signage', 'census', 'census-place', 'census-count',
      'census-planet', 'credits', 'debt', 'obligation', 'needs', 'status', 'need-tip', 'log', 'prompt', 'toasts', 'banner', 'vignette', 'fade', 'fade-text',
      'observe', 'observe-kicker', 'observe-text', 'observe-numbers', 'skip', 'skip-kicker', 'skip-label', 'skip-clock', 'skip-left', 'skip-needs', 'skip-stop',
      'panel-menu', 'menu-title', 'menu-lines', 'menu-options', 'menu-extra', 'card', 'card-kicker', 'card-title', 'card-text', 'card-footnote', 'card-buttons', 'card-hint',
      'title', 'title-name', 'title-buttons', 'title-planet', 'topline', 'keys'];
    this.nodes = Object.fromEntries(ids.map((id) => [id, this.root.querySelector(`#${id}`)]));
    this.bars = Object.fromEntries(BARS.map(([id]) => [id, this.root.querySelector(`[data-need="${id}"]`)]));
    this.skipBar = this.root.querySelector('.skip-bar i');
    this.dial = { hour: this.root.querySelector('.dial-hour'), minute: this.root.querySelector('.dial-minute'), sweep: this.root.querySelector('.dial-sweep') };
    this.skipNeedRows = {};
    this.nodes['skip-needs'].innerHTML = BARS.map(([id, label]) => `<div class="sn" data-sn="${id}"><span>${label}</span><div class="bar"><i></i></div><b></b></div>`).join('');
    for (const [id] of BARS) this.skipNeedRows[id] = this.nodes['skip-needs'].querySelector(`[data-sn="${id}"]`);

    this.root.querySelector('[data-close-menu]').addEventListener('click', () => this.closeMenu());
    this.nodes['menu-options'].addEventListener('click', (event) => {
      const button = event.target.closest('[data-option]');
      if (button) this.#chooseOption(Number(button.dataset.option));
    });
    this.nodes['skip-stop'].addEventListener('click', () => this.game.driver?.abandon());

    // Hovering a bar shows its plain-words reason (§3).
    for (const [id] of BARS) {
      const bar = this.bars[id];
      bar.addEventListener('mouseenter', () => {
        this.tipNeed = id;
        this.#renderTip();
      });
      bar.addEventListener('mouseleave', () => {
        if (this.tipNeed === id) this.tipNeed = null;
        this.nodes['need-tip'].hidden = true;
      });
      bar.addEventListener('click', () => this.togglePanel('tally'));
    }
    this.nodes.credits.addEventListener('click', () => this.togglePanel('ledger'));
    // Menus also answer the arrow keys and Enter (main.js binds the digits; this adds the rest).
    addEventListener('keydown', (event) => {
      if (!this.menu || this.card || event.target instanceof HTMLInputElement) return;
      const n = this.menu.options.length;
      if (!n) return;
      if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
        event.preventDefault();
        const step = event.code === 'ArrowDown' ? 1 : -1;
        this.menuIndex = ((this.menuIndex ?? -1) + step + n) % n;
        this.#focusOption();
      } else if ((event.code === 'Enter' || event.code === 'NumpadEnter') && this.menuIndex != null) {
        event.preventDefault();
        this.#chooseOption(this.menuIndex);
      }
    });
    this.nodes['title-name'].addEventListener('keydown', (event) => {
      if (event.key === 'Enter') this.nodes['title-buttons'].querySelector('button.primary')?.click();
    });
  }

  #listen() {
    const bus = this.game.bus;
    bus.on('place:entered', ({ def }) => {
      this.#placeBanner(def);
      this.justEntered = true; // the phase event that follows an arrival is not news
    });
    bus.on('phase', ({ phase }) => {
      const news = this.lastPhase && phase !== this.lastPhase && !this.justEntered;
      this.justEntered = false;
      if (news && this.game.mode === 'playing' && PHASE_NOTE[phase]) this.say(PHASE_NOTE[phase], 'hint');
      this.lastPhase = phase;
      this.nodes['clock-phase']?.classList.add('flash');
      setTimeout(() => this.nodes['clock-phase']?.classList.remove('flash'), 1200);
    });
    bus.on('game:ended', ({ id }) => {
      this.endingId = id;
      this.tripMode = null; // a journey cut short by the ending was never made
    });
    bus.on('sim:money', ({ delta }) => this.#moneyDelta(delta));
    bus.on('sim:need', ({ need, level: lvl }) => {
      const bar = this.bars[need];
      if (!bar || lvl === 'ok') return;
      bar.classList.remove('jolt');
      void bar.offsetWidth;
      bar.classList.add('jolt');
    });
    bus.on('skip:start', () => this.panels?.markDirty?.());
    // One-time teaching (per life): habit travel after the first trip made by hand, the mask in bad air.
    bus.on('ride:start', ({ mode } = {}) => {
      this.tripMode = mode ?? null;
    });
    bus.on('place:entered', ({ def }) => {
      const mode = this.tripMode;
      this.tripMode = null;
      setTimeout(() => this.#teach(def, mode), 2600); // after the place banner has had its moment
    });
  }

  /** Hints the key strip alone does not carry, each once per life (keyed by the life's seed). */
  #teach(def, mode) {
    const { game } = this;
    const state = game.sim;
    if (!state || !def || game.mode !== 'playing' || this.titleShown || game.def !== def) return;
    const taught = (this.taught && this.taught.seed === state.seed) ? this.taught : (this.taught = { seed: state.seed });
    // After the first real journey by hand (a ride: the commute is made of them), not the first step out the door.
    if (['express', 'lift', 'freight'].includes(mode) && !taught.habit) {
      taught.habit = true;
      this.say('You know the way now. Next time, H goes by habit: any route you have made by hand, in one go.', 'hint');
      return;
    }
    const mask = state.inventory?.mask;
    const air = safe(() => select.airGrade(state), null);
    if (!taught.mask && mask?.owned && !mask.on && mask.cartridgeHours > 0 && BAD_AIR.includes(air?.grade)) {
      taught.mask = true;
      this.say(`The air here is ${air.grade}. F puts your mask on (and takes it off again).`, 'hint');
    }
  }

  // --- State -----------------------------------------------------------------------------------

  /** True while anything is open that stops free roam (§2: the clock pauses while a panel or menu is open). */
  get isModal() {
    return Boolean(this.menu || this.card || this.titleShown || this.paused || this.panels?.isOpen || this.map?.isOpen);
  }

  /** Open a named panel ('pockets' | 'tally' | 'ledger' | 'journal' | 'news' | 'map'), or close it if open. */
  togglePanel(name) {
    if (this.card || this.titleShown) return;
    if (this.game.mode !== 'playing' && !(this.panels.isOpen || this.map.isOpen)) {
      // Panels are for free roam; during a skip they would only freeze the clock behind them.
      if (this.game.mode === 'skipping' || this.game.mode === 'riding') return;
    }
    this.closeMenu();
    this.hideObserve();
    if (name === 'map') {
      this.panels.close();
      this.map.toggle();
    } else {
      this.map.close();
      this.panels.toggle(name);
    }
  }

  openPanel(name) {
    this.closeMenu();
    if (name === 'map') {
      this.panels.close();
      if (!this.map.isOpen) this.map.open();
    } else {
      this.map.close();
      this.panels.open(name);
    }
  }

  closePanels() {
    this.panels.close();
    this.map.close();
    this.closeMenu();
  }

  /** Esc: close whatever is open. Returns false if nothing was. */
  dismiss() {
    if (this.titleShown) return true;
    if (this.card) return true; // cards must be answered
    if (this.observing) {
      this.hideObserve();
      return true;
    }
    if (this.menu) {
      this.closeMenu();
      return true;
    }
    if (this.panels.isOpen || this.map.isOpen) {
      this.panels.close();
      this.map.close();
      return true;
    }
    if (this.game.cameraRig?.firstPerson) {
      this.game.cameraRig.toggleFirstPerson();
      this.toast('Third person');
      return true;
    }
    return false;
  }

  // --- Messages --------------------------------------------------------------------------------

  /** A line in the message log. kind: 'plain' | 'thought' | 'warn' | 'good' | 'hint'. */
  say(text, kind = 'plain') {
    if (!text) return;
    if (this.lastSaid === text && performance.now() - (this.lastSaidAt ?? 0) < 1500) return; // no stutter
    this.lastSaid = text;
    this.lastSaidAt = performance.now();
    const line = el(`<p class="line ${escapeHtml(kind)}"><time>${this.game.sim ? clock(this.game.sim.t) : ''}</time>${escapeHtml(text)}</p>`);
    this.nodes.log.append(line);
    while (this.nodes.log.children.length > LOG_LINES) this.nodes.log.firstElementChild.remove();
    const seconds = 8 + text.length * 0.06;
    setTimeout(() => line.classList.add('fading'), seconds * 1000);
    setTimeout(() => line.remove(), seconds * 1000 + 1600);
  }

  /** Empty the message log (a new life, or a load: the old lines belong to another day). */
  clearLog() {
    this.nodes.log.replaceChildren();
    this.nodes.toasts.replaceChildren();
    this.lastSaid = null;
    this.lastSaidAt = 0;
    this.tripMode = null;
  }

  /** A short note in the middle of the screen (results, refusals). */
  toast(text, kind = 'plain') {
    if (!text) return;
    const toast = el(`<div class="toast ${escapeHtml(kind)}">${escapeHtml(text)}</div>`);
    this.nodes.toasts.append(toast);
    while (this.nodes.toasts.children.length > 3) this.nodes.toasts.firstElementChild.remove();
    setTimeout(() => toast.remove(), 3400);
  }

  /**
   * The interaction prompt line. `text` null hides it. `sub` is an optional second line (hours, fare, a locked
   * exit's reason); `tone` 'locked' | 'closed' colours it.
   */
  setPrompt(text, key = 'E', sub = '', tone = '') {
    const value = text ? `${key}|${text}|${sub}|${tone}` : '';
    if (value === this.promptText) return;
    this.promptText = value;
    const prompt = this.nodes.prompt;
    prompt.querySelector('.prompt-main').innerHTML = text ? `<kbd>${escapeHtml(key)}</kbd>${escapeHtml(text)}` : '';
    prompt.querySelector('.prompt-sub').textContent = sub || '';
    prompt.querySelector('.prompt-sub').hidden = !sub;
    prompt.className = `${text ? 'shown' : ''} ${tone}`.trim();
  }

  // --- Fades ---------------------------------------------------------------------------------------

  /** Fade the screen to `opacity` (0 clear … 1 black) over `seconds`. Resolves when done. */
  fadeTo(opacity, seconds = 0.5, text = '') {
    const fade = this.nodes.fade;
    this.nodes['fade-text'].textContent = text;
    fade.style.transitionDuration = `${Math.max(0, seconds)}s`;
    void fade.offsetWidth;
    fade.style.opacity = String(clamp(opacity));
    fade.style.pointerEvents = opacity > 0.5 ? 'auto' : 'none';
    return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }

  fadeOut(seconds = 0.5, text = '') {
    return this.fadeTo(1, seconds, text);
  }

  fadeIn(seconds = 0.5) {
    return this.fadeTo(0, seconds);
  }

  // --- Menus -----------------------------------------------------------------------------------

  /**
   * A short list of choices. options: [{ label, detail?, costText?, timeText?, enabled, reason?, run }].
   * Number keys 1–9 pick; clicking works too.
   */
  openMenu(title, lines, options) {
    if (this.card || this.titleShown) return;
    this.panels.close();
    this.map.close();
    this.hideObserve();
    this.menu = { title, lines: lines ?? [], options: options ?? [] };
    this.nodes['panel-menu'].hidden = false;
    this.nodes.banner.classList.remove('shown');
    this.#renderMenu();
    this.game.bus.emit('ui:panel', { name: 'menu', open: true });
  }

  /** A menu built from the sim's ActionOptions (§11.3): each choice runs through the SimDriver. */
  showActionMenu(title, actionOptions, lines = []) {
    const options = (actionOptions ?? []).map((option) => ({
      label: option.label ?? option.id,
      detail: option.detail ?? '',
      costText: option.costCr ? cr(Math.round(option.costCr * 10)) : '',
      timeText: option.minutes ? dur(option.minutes) : '',
      enabled: option.enabled !== false,
      reason: option.reason ?? '',
      action: true,
      run: () => {
        this.game.driver.run(option.id, option.ctx ?? {});
        this.panels.markDirty();
      },
    }));
    if (!options.length) {
      this.toast('Nothing to do here.');
      return;
    }
    this.openMenu(title, lines, options);
  }

  closeMenu() {
    if (!this.menu) return;
    this.menu = null;
    this.nodes['panel-menu'].hidden = true;
    this.nodes['panel-menu'].classList.remove('pause');
    this.game.bus.emit('ui:panel', { name: 'menu', open: false });
  }

  #renderMenu() {
    const { title, lines, options } = this.menu;
    const pause = title === 'Paused';
    const panel = this.nodes['panel-menu'];
    panel.classList.toggle('pause', pause);
    panel.classList.toggle('long', options.length > 8); // tighter rows so a ten-item stall fits a 720p screen
    this.nodes['menu-title'].textContent = title;
    this.nodes['menu-lines'].innerHTML = lines.filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    this.nodes['menu-options'].innerHTML = options.map((option, i) => {
      const facts = [];
      if (option.action) {
        facts.push(option.costText ? `<span class="fact cost">${escapeHtml(option.costText)}</span>` : '<span class="fact cost free">free</span>');
        facts.push(option.timeText ? `<span class="fact time">${escapeHtml(option.timeText)}</span>` : '<span class="fact time free">now</span>');
      } else {
        if (option.costText) facts.push(`<span class="fact cost">${escapeHtml(option.costText)}</span>`);
        if (option.timeText) facts.push(`<span class="fact time">${escapeHtml(option.timeText)}</span>`);
      }
      if (option.detail) facts.push(`<span class="fact effect">${escapeHtml(option.detail)}</span>`);
      const key = i < 9 ? `<kbd>${i + 1}</kbd>` : i === 9 ? '<kbd>0</kbd>' : '<kbd> </kbd>';
      return `<button data-option="${i}" class="${option.enabled ? '' : 'unavailable'}" ${option.enabled ? '' : 'aria-disabled="true"'}>
        ${key}<span class="option-label">${escapeHtml(option.label)}</span>
        ${facts.length ? `<span class="option-facts">${facts.join('<i>·</i>')}</span>` : ''}
        ${!option.enabled && option.reason ? `<span class="option-reason">${escapeHtml(option.reason)}</span>` : ''}
      </button>`;
    }).join('');
    // Past ten rows the digits run out: say how to reach the rest (the list scrolls).
    const more = options.length > 10 ? '<p class="menu-more"><kbd>↑</kbd><kbd>↓</kbd>and <kbd>Enter</kbd>for the rest · the list scrolls</p>' : '';
    this.nodes['menu-extra'].innerHTML = pause ? this.#pauseExtra() : more;
    this.menuIndex = null;
  }

  #focusOption() {
    const buttons = this.nodes['menu-options'].querySelectorAll('[data-option]');
    buttons.forEach((b, i) => b.classList.toggle('focus', i === this.menuIndex));
    buttons[this.menuIndex]?.scrollIntoView?.({ block: 'nearest' });
  }

  #pauseExtra() {
    const state = this.game.sim;
    const stats = state?.stats ?? {};
    const facts = state ? [
      `${escapeHtml(state.name)} · ${dateLine(state.t)} ${clock(state.t)}`,
      `${stats.shifts ?? 0} shifts worked · ${big(stats.peoplePassed ?? 0)} people passed · ${stats.spokenTo ?? 0} spoken to`,
    ] : [];
    return `${facts.map((f) => `<p class="pause-fact">${f}</p>`).join('')}
      <div class="key-table">${KEY_TABLE.map(([k, v]) => `<div><kbd>${escapeHtml(k)}</kbd><span>${escapeHtml(v)}</span></div>`).join('')}</div>`;
  }

  #chooseOption(index) {
    const option = this.menu?.options[index];
    if (!option) return;
    if (!option.enabled) {
      if (option.reason) this.toast(option.reason, 'warn');
      return;
    }
    this.closeMenu();
    option.run?.();
  }

  /** Number keys: pick from an open menu, or a card's choice (0 is the tenth row). */
  pressNumber(n) {
    if (this.card) {
      this.nodes['card-buttons'].querySelectorAll('button')[n - 1]?.click();
      return;
    }
    if (this.menu) this.#chooseOption(n - 1);
  }

  // --- Cards -----------------------------------------------------------------------------------

  /** A full-screen card. buttons: [{ label, run, detail?, enabled? }]. */
  showCard({ kicker = '', title = '', paragraphs = [], footnote = '', button = 'Go on', buttons = null, onClose = null, cardId = null, tone = '' }) {
    this.closeMenu();
    this.panels.close();
    this.map.close();
    this.hideObserve();
    this.card = { onClose, cardId };
    const ending = this.game.mode === 'ended' && this.endingId;
    const cardNode = this.nodes.card;
    cardNode.className = `overlay ${tone || (ending ? 'ending' : cardId ? `pool-${poolOf(kicker)}` : 'plain')}`;
    this.nodes['card-kicker'].textContent = kicker;
    this.nodes['card-title'].textContent = title;
    this.nodes['card-text'].innerHTML = paragraphs.filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join('');
    this.nodes['card-footnote'].innerHTML = ending ? this.#lifeSummary() : escapeHtml(footnote);
    const choices = (buttons ?? [{ label: button, run: null }]).map((choice, i) => (choice.detail || !cardId ? choice : { ...choice, detail: choiceCosts(cardId, i) }));
    this.nodes['card-buttons'].innerHTML = '';
    this.nodes['card-hint'].textContent = '';
    this.nodes['card-hint'].classList.remove('flash');
    this.nodes.banner.classList.remove('shown');
    this.nodes['card-buttons'].classList.toggle('stacked', choices.length > 1);
    choices.forEach((choice, i) => {
      const number = choices.length > 1 ? `<kbd>${i + 1}</kbd>` : '';
      const detail = choice.detail ? `<small>${escapeHtml(choice.detail)}</small>` : '';
      const element = el(`<button class="${i === 0 ? 'primary' : ''}" ${choice.enabled === false ? 'disabled' : ''}>${number}<span>${escapeHtml(choice.label)}</span>${detail}</button>`);
      element.addEventListener('click', () => {
        if (this.card === null) return;
        const closing = this.card;
        this.card = null;
        cardNode.hidden = true;
        choice.run?.();
        closing?.onClose?.();
        this.panels.markDirty();
      });
      this.nodes['card-buttons'].append(element);
    });
    if (ending) this.endingId = null;
    cardNode.hidden = false;
    cardNode.classList.remove('arrive');
    void cardNode.offsetWidth;
    cardNode.classList.add('arrive');
    if (cardId) this.game.bus.emit('card:shown', { cardId });
  }

  #lifeSummary() {
    const state = this.game.sim;
    if (!state) return '';
    const s = state.stats ?? {};
    const days = Math.max(1, Math.floor(state.t / 24) + 1);
    return [
      `${escapeHtml(state.name)} · ${days} day${days === 1 ? '' : 's'} · ${s.shifts ?? 0} shifts`,
      `Earned ${cr(s.earned ?? 0)} · spent ${cr(s.spent ?? 0)} · ${s.nightsHome ?? 0} nights at home`,
      `Passed about ${big(s.peoplePassed ?? 0)} people. Spoke to ${s.spokenTo ?? 0}.`,
    ].map((line) => `<div>${line}</div>`).join('');
  }

  /**
   * Enter or Space presses a lone card button. Cards with several choices want a number or a click: the same
   * Space that taps through the intro must never pick the first (often the risky) choice for you, so it only
   * flashes the hint. Returns true if a button was pressed.
   */
  confirmCard() {
    if (!this.card) return false;
    const buttons = this.nodes['card-buttons'].querySelectorAll('button:not([disabled])');
    if (buttons.length === 1) {
      buttons[0].click();
      return true;
    }
    if (buttons.length > 1) {
      const count = this.nodes['card-buttons'].querySelectorAll('button').length;
      const hint = this.nodes['card-hint'];
      hint.textContent = `Choose ${Array.from({ length: count }, (_, i) => i + 1).join(count > 2 ? ', ' : ' or ').replace(/, (\d+)$/, ' or $1')}, or click.`;
      hint.classList.remove('flash');
      void hint.offsetWidth;
      hint.classList.add('flash');
    }
    return false;
  }

  get isCardOpen() {
    return Boolean(this.card);
  }

  // --- Observe (Q) -------------------------------------------------------------------------------

  showObserve(def, numbers = []) {
    if (!def) return;
    this.observing = true;
    this.nodes['observe-kicker'].textContent = `${def.name}${def.level != null ? ` · Level ${level(def.level)}` : ''}${def.district && !def.name.includes(def.district) ? ` · ${def.district}` : ''}`;
    this.nodes['observe-text'].textContent = def.observe ?? '';
    const vistas = (def.vistas ?? []).map((v) => `${v.label}${v.reason ? ` — ${v.reason}` : ''}`);
    this.nodes['observe-numbers'].innerHTML = [...numbers.map((n) => `<div>${escapeHtml(n)}</div>`), ...vistas.map((v) => `<div class="vista">${escapeHtml(v)}</div>`)].join('');
    this.nodes.observe.hidden = false;
    this.nodes.hud.classList.add('observing');
  }

  hideObserve() {
    if (!this.observing) return;
    this.observing = false;
    this.nodes.observe.hidden = true;
    this.nodes.hud.classList.remove('observing');
    this.game.cameraRig?.crane(null);
  }

  // --- Skip overlay ------------------------------------------------------------------------------

  /** Shown while the clock spins through a timed action. { label, activity, abandonable } */
  showSkip({ label = '', activity = '', abandonable = false } = {}) {
    const state = this.game.sim;
    this.skip = { label, activity, startNeeds: state ? { ...state.needs } : {}, startT: state?.t ?? 0 };
    this.nodes['skip-kicker'].textContent = ACTIVITY_KICKER[activity] ?? (activity ? activity : 'Time passes');
    this.nodes['skip-label'].textContent = label;
    this.nodes['skip-stop'].hidden = !abandonable;
    this.nodes.skip.hidden = false;
    this.nodes.skip.dataset.activity = activity;
    this.nodes.hud.classList.add('skipping');
    this.nodes.banner.classList.remove('shown');
    this.setPrompt(null);
    if (state) this.#updateSkip(state);
  }

  hideSkip() {
    this.skip = null;
    this.nodes.skip.hidden = true;
    this.nodes.hud.classList.remove('skipping');
  }

  // --- Title -----------------------------------------------------------------------------------

  /** onBegin(name) starts a new life; onContinue() loads the save. */
  showTitle({ canContinue, onBegin, onContinue, defaultName = 'Teo Vey' }) {
    this.titleShown = true;
    this.nodes.title.hidden = false;
    this.nodes.hud.hidden = true;
    this.nodes['title-name'].value = defaultName;
    const buttons = this.nodes['title-buttons'];
    buttons.innerHTML = '';
    const add = (label, primary, run) => {
      const button = el(`<button class="${primary ? 'primary' : ''}">${escapeHtml(label)}</button>`);
      button.addEventListener('click', () => {
        const name = this.nodes['title-name'].value.trim() || defaultName;
        this.hideTitle();
        run(name);
      });
      buttons.append(button);
    };
    if (canContinue) add('Continue', true, () => onContinue());
    add('Begin a new life', !canContinue, (name) => onBegin(name));
  }

  hideTitle() {
    this.titleShown = false;
    this.nodes.title.hidden = true;
    this.nodes.hud.hidden = false;
  }

  // --- Every frame -------------------------------------------------------------------------------

  update(dt) {
    dt = Math.max(0, Number.isFinite(dt) ? dt : 0); // the first frame's dt can come out negative
    const state = this.game.sim;
    if (this.titleShown) {
      this.titleClock += dt;
      if ((this.titleTick = (this.titleTick ?? 0) - dt) <= 0) {
        this.titleTick = 0.1;
        this.nodes['title-planet'].textContent = big(CENSUS.planetAtStart + Math.floor(this.titleClock * 150));
      }
      return;
    }
    if (!state) return;
    if (this.skip) this.#updateSkip(state);
    this.panels.render(dt);
    if (this.map.isOpen) this.map.update?.(dt);

    // The planet figure ticks between HUD refreshes.
    this.fastTimer = Math.min(this.fastTimer - dt, 0.1);
    if (this.fastTimer <= 0) {
      this.fastTimer = 0.1;
      const planet = safe(() => select.placeCensus(state)?.planet, null) ?? CENSUS.planetAtStart + state.t * CENSUS.planetGrowthPerHour;
      this.nodes['census-planet'].textContent = `Trantor ${big(planet)}`;
      const signs = this.#signage();
      if (signs !== this.signsHtml) {
        this.signsHtml = signs;
        this.nodes.signage.innerHTML = signs;
      }
      if (this.skip || this.game.mode === 'riding') this.nodes['clock-time'].textContent = clock(state.t);
      this.nodes.hud.classList.toggle('modal', this.isModal);
      this.nodes.hud.classList.toggle('ended', this.game.mode === 'ended');
      this.nodes.hud.classList.toggle('riding', this.game.mode === 'riding');
    }

    this.hudTimer = Math.min(this.hudTimer - dt, 1 / HUD_HZ);
    if (this.hudTimer > 0) return;
    this.hudTimer = 1 / HUD_HZ;
    this.#updateHud(state);
  }

  #updateHud(state) {
    const { game } = this;
    const def = game.def;

    // Needs.
    const needs = safe(() => select.needs(state), null);
    for (const [id, label] of BARS) {
      const info = needInfo(needs, id, state);
      const bar = this.bars[id];
      bar.querySelector('i').style.width = `${clamp(info.value, 0, 100)}%`;
      bar.querySelector('.need-value').textContent = Math.round(info.value);
      bar.classList.toggle('warn', info.value < NEEDS.warn && info.value >= NEEDS.critical);
      bar.classList.toggle('critical', info.value < NEEDS.critical);
      bar.querySelector('.need-label').textContent = barLabel(id, label, info, state);
      bar.dataset.reason = info.reason || '';
    }
    this.needsCache = needs;
    if (this.tipNeed) this.#renderTip();
    this.#updateStatus(state);

    // Clock, weekday and light phase.
    const time = safe(() => select.time(state), null);
    const phase = time?.phase ?? game.driver?.phaseInfo?.phase;
    this.nodes['clock-date'].textContent = dateLine(state.t);
    this.nodes['clock-time'].textContent = clock(state.t);
    this.nodes['clock-phase'].textContent = PHASE_LABEL[phase] ?? phase ?? '';
    this.nodes['clock-phase'].dataset.phase = phase ?? '';
    const schedule = time?.schedule ?? def?.lightSchedule ?? 'ostrevane';
    this.nodes['clock-local'].textContent = schedule !== 'ostrevane' && time?.localClock ? `${SCHEDULE_NAME[schedule] ?? schedule} local ${time.localClock}` : '';
    this.nodes.clock.textContent = time?.line ?? `${dateLine(state.t)} ${clock(state.t)}${phase ? ` · ${PHASE_LABEL[phase] ?? phase}` : ''}`;

    // Money and the next obligation.
    const money = safe(() => select.money(state), null);
    this.nodes.credits.textContent = asText(money?.text) || cr(state.credits ?? 0);
    this.nodes.credits.classList.toggle('low', (state.credits ?? 0) < 30);
    const debt = money?.debt ?? 0;
    this.nodes.debt.textContent = debt > 0 ? `Owed ${money.debtText ?? cr(debt)}` : '';
    const obligation = safe(() => select.nextObligation(state), null);
    this.nodes.obligation.textContent = asText(obligation);
    const urgent = obligation && typeof obligation === 'object' && obligation.inHours != null
      && ((obligation.kind === 'shift' && obligation.inHours < 1 && obligation.inHours > 0) || (obligation.kind === 'rent' && obligation.inHours < 24));
    this.nodes.obligation.classList.toggle('urgent', Boolean(urgent || obligation?.urgent));
    this.nodes.obligation.classList.toggle('overdue', Boolean((obligation?.kind === 'rent' && obligation.inHours < 0) || obligation?.overdue));

    // The log never climbs over the needs panel: it keeps the room below it (the oldest lines go first).
    const needsBottom = this.nodes.needs.getBoundingClientRect().bottom;
    const room = Math.max(34, Math.floor(innerHeight - 36 - needsBottom - 10));
    if (room !== this.logRoom) {
      this.logRoom = room;
      this.nodes.log.style.maxHeight = `${room}px`;
    }

    // The signs hang just under the clock plate, however tall it is today.
    const plate = this.nodes.topline.offsetHeight;
    if (plate && plate !== this.plateHeight) {
      this.plateHeight = plate;
      this.nodes.signage.style.top = `${plate + 8}px`;
    }

    this.#updateKeys(state);

    // Where you are, and how many others are; on the move, where you are going.
    const trip = game.mode === 'riding' ? game.travel?.trip : null;
    if (trip?.to) {
      const from = PLACES[trip.from];
      const to = PLACES[trip.to];
      const levels = from?.level != null && to?.level != null && from.level !== to.level ? ` · Lv ${level(from.level)} → ${level(to.level)}` : '';
      this.nodes['census-place'].innerHTML = `<b>${escapeHtml(RIDE_LINE[trip.mode] ?? 'Travelling')}</b> · ${escapeHtml(from?.name ?? trip.from)} → ${escapeHtml(to?.name ?? trip.to)}${escapeHtml(levels)}`;
      const busy = state.busy;
      this.nodes['census-count'].textContent = busy?.untilH > state.t ? `${dur((busy.untilH - state.t) * 60)} to go` : '';
    } else if (def) {
      const census = safe(() => select.placeCensus(state), null);
      const grade = safe(() => select.airGrade(state), null);
      const aq = census?.aq ?? grade?.aq ?? def.aq;
      const g = census?.grade ?? grade?.grade ?? '';
      const lv = census?.level ?? def.level;
      this.nodes['census-place'].innerHTML = `<b>${escapeHtml(census?.name ?? def.name)}</b> · Lv ${escapeHtml(level(lv ?? 0))} · <span class="aq aq-${escapeHtml(g)}">Air ${escapeHtml(g)} ${aq ?? ''}</span>${grade?.masked ? ' · masked' : ''}`;
      const value = census?.value ?? def.census?.value;
      const label = census?.label ?? def.census?.label ?? '';
      this.nodes['census-count'].textContent = value != null ? `${big(value)} ${label}`.trim() : '';
    }

    // Edges of sight: low air or health darkens the rim; low health drains the colour (§5.1, §5.8).
    const effects = safe(() => select.effects(state), null);
    const air = state.needs?.air ?? 100;
    const health = state.needs?.health ?? 100;
    const sleep = state.needs?.sleep ?? 100;
    const rim = Math.max(clamp((12 - air) / 12), clamp((18 - health) / 18) * 0.85, clamp((12 - sleep) / 12) * 0.5);
    this.nodes.vignette.style.opacity = String(rim);
    const grey = effects?.desaturate ?? health < NEEDS.health.desaturateBelow;
    const canvas = game.canvas;
    if (canvas) {
      const filter = grey ? `grayscale(${(0.45 + clamp((15 - health) / 15) * 0.5).toFixed(2)})` : '';
      if (canvas.style.filter !== filter) canvas.style.filter = filter;
    }
  }

  /** The key strip: the everyday keys, plus the ones that matter here and now (F in bad air, H with a route). */
  #updateKeys(state) {
    const { game } = this;
    let keys;
    if (game.mode === 'riding') {
      keys = game.ride?.active && game.ride?.skippable ? [['E', 'skip the ride']] : [];
    } else if (game.mode !== 'playing') {
      keys = [];
    } else {
      const mask = state.inventory?.mask;
      const air = safe(() => select.airGrade(state), null);
      const bad = BAD_AIR.includes(air?.grade);
      keys = [['E', 'use']];
      if (mask?.owned && (mask.on || bad)) keys.push(['F', mask.on ? 'mask off' : 'mask on', !mask.on && bad && mask.cartridgeHours > 0 ? 'hot' : '']);
      if (this.#habitHere(state)) keys.push(['H', 'by habit']);
      keys.push(['R', 'sleep'], ['Z', 'wait'], ['Q', 'observe'], ['Tab', 'pockets'], ['T', 'tally', 'aux'], ['L', 'ledger', 'aux'], ['J', 'journal', 'aux'], ['N', 'news', 'aux'], ['M', 'map'], ['Esc', 'pause']);
    }
    const html = keys.map(([key, label, tone]) => `<span class="${tone ?? ''}"><kbd>${escapeHtml(key)}</kbd>${escapeHtml(label)}</span>`).join(' ');
    if (html !== this.keysHtml) {
      this.keysHtml = html;
      this.nodes.keys.innerHTML = html;
    }
  }

  /** Is there a known route to go by habit from here? (Cached per place and per count of known routes.) */
  #habitHere(state) {
    const edges = Object.keys(state.known?.edges ?? {}).length;
    const key = `${this.game.def?.id}|${edges}|${state.seed}`;
    if (key !== this.habitKey) {
      this.habitKey = key;
      this.habitOk = edges > 0 && safe(() => this.game.interaction.optionsAt(undefined).some((o) => o.id === 'travel:habit' && o.enabled !== false), false);
    }
    return this.habitOk;
  }

  #updateStatus(state) {
    const chips = [];
    const mask = state.inventory?.mask;
    if (mask?.owned) {
      const hours = mask.cartridgeHours ?? 0;
      const tone = mask.on ? (hours > 0 ? 'on' : 'bad') : hours <= 0 ? 'bad' : hours < 2 ? 'low' : '';
      chips.push(`<span class="chip ${tone}" title="F: mask on or off">${mask.on ? 'Mask on' : 'Mask off'} · ${hours > 0 ? `${hours.toFixed(1)} h` : 'spent'}</span>`);
    }
    const w = state.water;
    if (w) {
      chips.push(`<span class="chip ${w.flaskLitres <= 0 ? 'low' : ''}" title="Flask, and today's free allotment">Flask ${fmtL(w.flaskLitres)}/${fmtL(w.flaskCap)} L · Tally ${fmtL(w.allotmentLeft)} L</span>`);
    }
    for (const c of safe(() => select.conditions(state), []) ?? []) {
      chips.push(`<span class="chip ill ${c.treated ? 'treated' : ''}">${escapeHtml(c.name)}${c.treated ? ' · treated' : ''}</span>`);
    }
    const status = state.housing?.status;
    if (status && status !== 'housed') chips.push(`<span class="chip bad">${escapeHtml({ arrears: 'Rent in arrears', notice: 'Notice of Removal', lockedOut: 'Locked out', evicted: 'Evicted' }[status] ?? status)}</span>`);
    if (this.game.player?.activity === 'hurry') chips.push('<span class="chip">Hurrying</span>');
    if (this.game.cameraRig?.firstPerson) chips.push('<span class="chip">Gaze · V</span>');
    const html = chips.join('');
    if (html !== this.statusHtml) {
      this.statusHtml = html;
      this.nodes.status.innerHTML = html;
    }
  }

  #renderTip() {
    const id = this.tipNeed;
    const state = this.game.sim;
    const bar = this.bars[id];
    if (!id || !state || !bar) return;
    const info = needInfo(this.needsCache, id, state);
    const label = bar.querySelector('.need-label').textContent;
    const effects = needEffects(id, info.value, state);
    const tip = this.nodes['need-tip'];
    tip.innerHTML = `<div class="tip-head">${escapeHtml(label)} <b>${Math.round(info.value)}</b></div>
      <div>${escapeHtml(info.reason || '')}</div>${effects.map((e) => `<div class="tip-effect">${escapeHtml(e)}</div>`).join('')}
      <div class="tip-foot">Click for the tally (T)</div>`;
    const rect = bar.getBoundingClientRect();
    tip.style.top = `${Math.max(8, rect.top - 6)}px`;
    tip.hidden = false;
  }

  /** Signage instead of a minimap: the exits ahead and to the sides, with arrows and distances. */
  #signage() {
    const { game } = this;
    const view = game.view;
    const def = game.def;
    if (!view || !def || game.mode !== 'playing' || def.id === 'cell' || def.id === 'lanternCell') return '';
    const p = game.player.position;
    const forward = game.cameraRig.forward;
    const yaw = Math.atan2(forward.x, forward.z);
    const signs = [];
    for (const exit of def.exits ?? []) {
      const a = view.anchors[exit.id];
      if (!a) continue;
      const dx = a.x - p.x;
      const dz = a.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.5) continue;
      // Relative bearing: 0 ahead, + to the right.
      let rel = yaw - Math.atan2(dx, dz);
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      const index = ((Math.round((rel / (Math.PI * 2)) * 8) % 8) + 8) % 8;
      signs.push({ label: shortLabel(exit), d, abs: Math.abs(rel), arrow: ARROWS[index], locked: Boolean(exit.locked) });
    }
    signs.sort((a, b) => a.abs - b.abs || a.d - b.d);
    return signs.slice(0, SIGNS).map((s) => {
      const metres = s.d >= 20 ? Math.round(s.d / 10) * 10 : Math.round(s.d);
      return `<span class="sign ${s.locked ? 'locked' : ''}"><b>${s.arrow}</b>${escapeHtml(s.label)} <em>${metres} m</em></span>`;
    }).join('');
  }

  #updateSkip(state) {
    const busy = state.busy;
    const t = state.t;
    this.nodes['skip-clock'].textContent = `${dateLine(t).replace('Sixday ', 'Sixday ')} · ${clock(t)}`;
    // The dial: the minute hand spins with game time.
    const minutes = (((t % 24) + 24) % 24) * 60;
    this.dial.minute?.setAttribute('transform', `rotate(${(minutes % 60) * 6} 50 50)`);
    this.dial.hour?.setAttribute('transform', `rotate(${((minutes / 60) % 12) * 30} 50 50)`);
    if (busy && busy.untilH > busy.startH) {
      const k = clamp((t - busy.startH) / (busy.untilH - busy.startH));
      this.skipBar.style.width = `${k * 100}%`;
      this.dial.sweep?.setAttribute('stroke-dasharray', `${(k * 276.5).toFixed(1)} 276.5`);
      this.nodes['skip-left'].textContent = `${dur(Math.max(0, (busy.untilH - t) * 60))} to go · ${clock(busy.untilH)}`;
      if (busy.label && busy.label !== this.skip.label) {
        this.skip.label = busy.label;
        this.nodes['skip-label'].textContent = busy.label;
      }
    } else {
      this.nodes['skip-left'].textContent = '';
    }
    // The bars move: each need with what it has gained or lost since the skip began. Labelled as on the HUD.
    const needs = this.needsCache ?? safe(() => select.needs(state), null);
    for (const [id, label] of BARS) {
      const row = this.skipNeedRows[id];
      const name = barLabel(id, label, needInfo(needs, id, state), state);
      const span = row.querySelector('span');
      if (span.textContent !== name) span.textContent = name;
      const value = state.needs?.[id] ?? 0;
      const start = this.skip.startNeeds?.[id] ?? value;
      const delta = Math.round(value - start);
      row.querySelector('i').style.width = `${clamp(value, 0, 100)}%`;
      const b = row.querySelector('b');
      const text = delta ? `${delta > 0 ? '+' : '−'}${Math.abs(delta)}` : '';
      if (b.textContent !== text) b.textContent = text;
      row.className = `sn ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''} ${value < NEEDS.critical ? 'critical' : value < NEEDS.warn ? 'warn' : ''}`;
    }
  }

  #placeBanner(def) {
    if (!def || this.titleShown) return;
    const banner = this.nodes.banner;
    banner.querySelector('.banner-kicker').textContent = [def.district, def.level != null ? `Level ${level(def.level)}` : ''].filter(Boolean).join(' · ');
    banner.querySelector('.banner-name').textContent = def.name;
    banner.classList.remove('shown');
    void banner.offsetWidth;
    banner.classList.add('shown');
  }

  #moneyDelta(delta) {
    if (!delta || this.titleShown) return;
    const float = el(`<span class="money-float ${delta > 0 ? 'gain' : 'loss'}">${delta > 0 ? '+' : '−'}${escapeHtml(cr(Math.abs(delta)))}</span>`);
    this.root.querySelector('#purse')?.append(float);
    setTimeout(() => float.remove(), 2200);
  }
}

/** One bar's { value, level, reason, label } from whatever select.needs returns, falling back to state.needs. */
export function needInfo(needs, id, state) {
  let entry = null;
  if (Array.isArray(needs)) entry = needs.find((n) => n.id === id || n.need === id);
  else if (needs && typeof needs === 'object') entry = needs[id];
  if (typeof entry === 'number') return { value: entry };
  if (entry && typeof entry === 'object') return { value: entry.value ?? state.needs?.[id] ?? 0, reason: entry.reason ?? entry.why ?? '', label: entry.label, level: entry.level };
  return { value: state.needs?.[id] ?? 0 };
}

/** A bar's label: the fixed one, except the employment bar, which the sim names (Standing or Registration). */
function barLabel(id, label, info, state) {
  return id === 'employment' ? info?.label ?? (state.job?.id ? 'Standing' : 'Registration') : label;
}

/** What a card choice plainly costs (credits, minutes) from data/cards.js — never its chances. */
function choiceCosts(cardId, index) {
  try {
    const def = CARD_DATA.cardDef?.(cardId) ?? CARD_DATA.CARDS?.[cardId];
    const effects = def?.choices?.[index]?.effects ?? {};
    const parts = [];
    if (typeof effects.credits === 'number' && effects.credits) parts.push(`${effects.credits > 0 ? '+' : '−'}${cr(Math.abs(Math.round(effects.credits * 10)))}`);
    // Negative minutes are time given back (a shorter queue): say so, never '0m'.
    if (typeof effects.minutes === 'number' && effects.minutes) parts.push(effects.minutes < 0 ? `saves ${dur(-effects.minutes)}` : dur(effects.minutes));
    return parts.join(' · ');
  } catch {
    return '';
  }
}

function fmtL(litres) {
  const v = Math.round((litres ?? 0) * 100) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '');
}

function poolOf(kicker) {
  const k = String(kicker).toLowerCase();
  if (k.includes('shift')) return 'shift';
  if (k.includes('queue')) return 'queue';
  if (k.includes('moment')) return 'moment';
  if (k.includes('know')) return 'npc';
  return 'plain';
}

/** A short label for the signage strip: the exit's label without its line prefix. */
function shortLabel(exit) {
  const label = exit.label ?? (exit.to ? PLACES[exit.to]?.name ?? exit.to : exit.id);
  return label.replace(/^Ring Line · /, '⇄ ');
}

function dialSvg() {
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 36 : 39;
    return `<line x1="${50 + Math.sin(a) * r1}" y1="${50 - Math.cos(a) * r1}" x2="${50 + Math.sin(a) * 42}" y2="${50 - Math.cos(a) * 42}" />`;
  }).join('');
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <circle class="dial-face" cx="50" cy="50" r="46" />
    <circle class="dial-sweep" cx="50" cy="50" r="44" stroke-dasharray="0 276.5" transform="rotate(-90 50 50)" />
    <g class="dial-ticks">${ticks}</g>
    <line class="dial-hour" x1="50" y1="52" x2="50" y2="28" />
    <line class="dial-minute" x1="50" y1="54" x2="50" y2="16" />
    <circle class="dial-pin" cx="50" cy="50" r="2.6" />
  </svg>`;
}
