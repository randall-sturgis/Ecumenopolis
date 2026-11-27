// Owner: P7 — HUD shell from the skeleton (bars, clock, money, census, prompt, log, toasts, menus, cards, fades,
// title, skip overlay). P7 completes it without changing the public methods.
import { select } from '../sim/index.js';
import { CENSUS, NEEDS } from '../config.js';
import { cr, clock, dateLine, dur, big, level } from '../core/format.js';
import { clamp } from '../core/math.js';
import { Panels } from './panels.js';
import { MapView } from './map.js';

// The eight bars, in HUD order, with their labels (§5).
const BARS = [
  ['air', 'Breath'], ['water', 'Water'], ['food', 'Food'], ['shelter', 'Shelter'],
  ['sleep', 'Rest'], ['clothing', 'Clothes'], ['employment', 'Work'], ['health', 'Health'],
];
const PHASE_LABEL = { rising: 'Rising', daybright: 'Daybright', amber: 'Amber', dim: 'Dim' };
const HUD_HZ = 4;
const LOG_LINES = 6;

const el = (html) => {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
};
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** select.* results may be strings or small objects; turn either into display text. */
const asText = (value) => (value == null ? '' : typeof value === 'string' || typeof value === 'number' ? String(value) : value.text ?? value.label ?? '');
/** A select.* call that never takes the HUD down. */
const safe = (fn, fallback = null) => {
  try {
    return fn() ?? fallback;
  } catch (error) {
    if (!safe.warned) console.warn('[ui] a select.* call failed', error);
    safe.warned = true;
    return fallback;
  }
};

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
    this.skip = null; // { label, activity }
    this.hudTimer = 0;
    this.promptText = null;
    this.#build();
    this.panels = new Panels(game, this.root);
    this.map = new MapView(game, this.root);
  }

  #build() {
    this.root.innerHTML = `
      <div id="hud" hidden>
        <div id="topline">
          <div id="clock"></div>
          <div id="signage"></div>
        </div>
        <div id="census"></div>
        <div id="purse"><div id="credits"></div><div id="obligation"></div></div>
        <div id="needs">${BARS.map(([id, label]) => `
          <div class="need" data-need="${id}"><span class="need-label">${label}</span><div class="bar"><i></i></div><b class="need-value"></b></div>`).join('')}
        </div>
        <div id="log"></div>
        <div id="prompt"></div>
        <div id="toasts"></div>
        <div id="keys">E use · Q observe · Tab pockets · T tally · L ledger · J journal · N news · M map · Esc pause</div>
      </div>
      <div id="vignette"></div>
      <div id="fade"><span id="fade-text"></span></div>
      <div id="observe" hidden><div class="observe-inner"><div class="kicker" id="observe-kicker"></div><p id="observe-text"></p><div id="observe-numbers"></div><p class="hint">Q or Esc to come back</p></div></div>
      <div id="skip" hidden><div class="skip-inner">
        <div class="kicker" id="skip-kicker"></div><div id="skip-label"></div><div id="skip-clock"></div>
        <div class="skip-bar"><i></i></div><button id="skip-stop" hidden>Stop <kbd>Esc</kbd></button>
      </div></div>
      <div class="panel small" id="panel-menu" hidden>
        <div class="panel-head"><h2 id="menu-title"></h2><button class="close" data-close-menu>Esc</button></div>
        <div class="panel-body"><div id="menu-lines"></div><div id="menu-options"></div></div>
      </div>
      <div class="overlay" id="card" hidden><div class="card-inner">
        <div class="kicker" id="card-kicker"></div><h1 id="card-title"></h1><div id="card-text"></div>
        <div class="footnote" id="card-footnote"></div><div id="card-buttons"></div>
      </div></div>
      <div class="overlay" id="title" hidden><div class="title-inner">
        <div class="kicker">Trantor · Ostrevane Sector · Level −62</div>
        <h1>Ecumenopolis</h1>
        <p class="subtitle">The daily life of an unremarkable person on a planet that is one city.</p>
        <label class="name-field">Your name <input id="title-name" maxlength="28" spellcheck="false" /></label>
        <div id="title-buttons"></div>
        <p class="controls-brief">W A S D walk · drag to look · E use · Q observe · Tab pockets · M map · Esc pause</p>
      </div></div>`;

    const ids = ['hud', 'clock', 'signage', 'census', 'credits', 'obligation', 'needs', 'log', 'prompt', 'toasts', 'vignette', 'fade', 'fade-text',
      'observe', 'observe-kicker', 'observe-text', 'observe-numbers', 'skip', 'skip-kicker', 'skip-label', 'skip-clock', 'skip-stop',
      'panel-menu', 'menu-title', 'menu-lines', 'menu-options', 'card', 'card-kicker', 'card-title', 'card-text', 'card-footnote', 'card-buttons',
      'title', 'title-name', 'title-buttons'];
    this.nodes = Object.fromEntries(ids.map((id) => [id, this.root.querySelector(`#${id}`)]));
    this.bars = Object.fromEntries(BARS.map(([id]) => [id, this.root.querySelector(`[data-need="${id}"]`)]));
    this.skipBar = this.root.querySelector('.skip-bar i');

    this.root.querySelector('[data-close-menu]').addEventListener('click', () => this.closeMenu());
    this.nodes['menu-options'].addEventListener('click', (event) => {
      const button = event.target.closest('[data-option]');
      if (button) this.#chooseOption(Number(button.dataset.option));
    });
    this.nodes['skip-stop'].addEventListener('click', () => this.game.driver?.abandon());
  }

  // --- State -----------------------------------------------------------------------------------

  /** True while anything is open that stops free roam (§2: the clock pauses while a panel or menu is open). */
  get isModal() {
    return Boolean(this.menu || this.card || this.titleShown || this.paused || this.panels?.isOpen || this.map?.isOpen);
  }

  /** Open a named panel ('pockets' | 'tally' | 'ledger' | 'journal' | 'news' | 'map'), or close it if open. */
  togglePanel(name) {
    if (this.card || this.titleShown) return;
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
    return false;
  }

  // --- Messages --------------------------------------------------------------------------------

  /** A line in the message log. kind: 'plain' | 'thought' | 'warn' | 'good' | 'hint'. */
  say(text, kind = 'plain') {
    if (!text) return;
    const line = el(`<p class="line ${escapeHtml(kind)}">${escapeHtml(text)}</p>`);
    this.nodes.log.append(line);
    while (this.nodes.log.children.length > LOG_LINES) this.nodes.log.firstElementChild.remove();
    const seconds = 7 + text.length * 0.06;
    setTimeout(() => line.classList.add('fading'), seconds * 1000);
    setTimeout(() => line.remove(), seconds * 1000 + 1600);
  }

  /** A short note in the middle of the screen (results, refusals). */
  toast(text, kind = 'plain') {
    if (!text) return;
    const toast = el(`<div class="toast ${escapeHtml(kind)}">${escapeHtml(text)}</div>`);
    this.nodes.toasts.append(toast);
    while (this.nodes.toasts.children.length > 4) this.nodes.toasts.firstElementChild.remove();
    setTimeout(() => toast.remove(), 3200);
  }

  /** The interaction prompt line. `text` null hides it. */
  setPrompt(text, key = 'E') {
    const value = text ? `${key}|${text}` : '';
    if (value === this.promptText) return;
    this.promptText = value;
    this.nodes.prompt.innerHTML = text ? `<kbd>${escapeHtml(key)}</kbd> ${escapeHtml(text)}` : '';
    this.nodes.prompt.classList.toggle('shown', Boolean(text));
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
    this.menu = { title, lines: lines ?? [], options };
    this.nodes['panel-menu'].hidden = false;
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
      run: () => this.game.driver.run(option.id, option.ctx ?? {}),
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
    this.game.bus.emit('ui:panel', { name: 'menu', open: false });
  }

  #renderMenu() {
    const { title, lines, options } = this.menu;
    this.nodes['menu-title'].textContent = title;
    this.nodes['menu-lines'].innerHTML = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    this.nodes['menu-options'].innerHTML = options.map((option, i) => {
      const facts = [option.costText, option.timeText, option.detail].filter(Boolean).map(escapeHtml).join(' · ');
      return `<button data-option="${i}" ${option.enabled ? '' : 'disabled'}>
        <kbd>${i + 1}</kbd><span class="option-label">${escapeHtml(option.label)}</span>
        ${facts ? `<span class="option-facts">${facts}</span>` : ''}
        ${!option.enabled && option.reason ? `<span class="option-reason">${escapeHtml(option.reason)}</span>` : ''}
      </button>`;
    }).join('');
  }

  #chooseOption(index) {
    const option = this.menu?.options[index];
    if (!option?.enabled) return;
    this.closeMenu();
    option.run?.();
  }

  /** Number keys: pick from an open menu, or a card's choice. */
  pressNumber(n) {
    if (this.card) {
      this.nodes['card-buttons'].querySelectorAll('button')[n - 1]?.click();
      return;
    }
    if (this.menu) this.#chooseOption(n - 1);
  }

  // --- Cards -----------------------------------------------------------------------------------

  /** A full-screen card. buttons: [{ label, run }]. */
  showCard({ kicker = '', title = '', paragraphs = [], footnote = '', button = 'Go on', buttons = null, onClose = null, cardId = null }) {
    this.closeMenu();
    this.panels.close();
    this.map.close();
    this.hideObserve();
    this.card = { onClose, cardId };
    this.nodes['card-kicker'].textContent = kicker;
    this.nodes['card-title'].textContent = title;
    this.nodes['card-text'].innerHTML = paragraphs.filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join('');
    this.nodes['card-footnote'].textContent = footnote;
    const choices = buttons ?? [{ label: button, run: null }];
    this.nodes['card-buttons'].innerHTML = '';
    choices.forEach((choice, i) => {
      const element = el(`<button class="${i === 0 ? 'primary' : ''}" ${choice.enabled === false ? 'disabled' : ''}>${choices.length > 1 ? `<kbd>${i + 1}</kbd>` : ''}${escapeHtml(choice.label)}</button>`);
      element.addEventListener('click', () => {
        const closing = this.card;
        this.card = null;
        this.nodes.card.hidden = true;
        choice.run?.();
        closing?.onClose?.();
      });
      this.nodes['card-buttons'].append(element);
    });
    this.nodes.card.hidden = false;
    this.nodes.card.classList.remove('arrive');
    void this.nodes.card.offsetWidth;
    this.nodes.card.classList.add('arrive');
    if (cardId) this.game.bus.emit('card:shown', { cardId });
  }

  /** Enter or Space presses a lone card button (cards with several choices want a number or a click). */
  confirmCard() {
    if (!this.card) return false;
    const buttons = this.nodes['card-buttons'].querySelectorAll('button:not([disabled])');
    if (buttons.length >= 1) buttons[0].click();
    return true;
  }

  get isCardOpen() {
    return Boolean(this.card);
  }

  // --- Observe (Q) -------------------------------------------------------------------------------

  showObserve(def, numbers = []) {
    if (!def) return;
    this.observing = true;
    this.nodes['observe-kicker'].textContent = `${def.name}${def.level != null ? ` · Level ${level(def.level)}` : ''}`;
    this.nodes['observe-text'].textContent = def.observe ?? '';
    this.nodes['observe-numbers'].innerHTML = numbers.map((n) => `<div>${escapeHtml(n)}</div>`).join('');
    this.nodes.observe.hidden = false;
  }

  hideObserve() {
    if (!this.observing) return;
    this.observing = false;
    this.nodes.observe.hidden = true;
    this.game.cameraRig?.crane(null);
  }

  // --- Skip overlay ------------------------------------------------------------------------------

  /** Shown while the clock spins through a timed action. { label, activity, abandonable } */
  showSkip({ label = '', activity = '', abandonable = false } = {}) {
    this.skip = { label, activity };
    this.nodes['skip-kicker'].textContent = activity ? activity.toUpperCase() : '';
    this.nodes['skip-label'].textContent = label;
    this.nodes['skip-stop'].hidden = !abandonable;
    this.nodes.skip.hidden = false;
  }

  hideSkip() {
    this.skip = null;
    this.nodes.skip.hidden = true;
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
    const state = this.game.sim;
    if (!state || this.titleShown) return;
    if (this.skip) this.#updateSkip(state);
    this.panels.render();
    this.hudTimer -= dt;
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
      bar.title = info.reason || `${label}: ${Math.round(info.value)}`;
      if (id === 'employment') bar.querySelector('.need-label').textContent = info.label ?? (state.job?.id ? 'Standing' : 'Registration');
    }

    // Clock, weekday and light phase.
    const phase = game.driver?.phaseInfo?.phase;
    this.nodes.clock.textContent = `${dateLine(state.t)} ${clock(state.t)}${phase ? ` · ${PHASE_LABEL[phase] ?? phase}` : ''}`;

    // Money and the next obligation.
    const money = safe(() => select.money(state), null);
    this.nodes.credits.textContent = asText(money?.text ?? money?.label) || cr(state.credits ?? 0);
    this.nodes.obligation.textContent = asText(safe(() => select.nextObligation(state), ''));

    // Where you are, and how many others are.
    if (def) {
      const census = safe(() => select.placeCensus(state), null);
      if (census?.line) this.nodes.census.textContent = census.line;
      else {
        const parts = [def.name];
        if (def.level != null) parts.push(`Lv ${level(def.level)}`);
        const grade = safe(() => select.airGrade(state), null);
        if (grade?.grade) parts.push(`Air ${grade.grade} ${grade.aq ?? ''}`.trim());
        if (def.census?.value != null) parts.push(`${big(def.census.value)} ${def.census.label ?? ''}`.trim());
        parts.push(`Trantor ${big(census?.planet ?? CENSUS.planetAtStart + state.t * CENSUS.planetGrowthPerHour)}`);
        this.nodes.census.textContent = parts.join(' · ');
      }
    }

    // Signage instead of a minimap: the exit nearest the look direction.
    this.nodes.signage.textContent = this.#signage();

    // Edges of sight: low air or health darkens the rim.
    const air = state.needs?.air ?? 100;
    const health = state.needs?.health ?? 100;
    this.nodes.vignette.style.opacity = String(Math.max(clamp((10 - air) / 10), clamp((15 - health) / 15) * 0.8));
    this.nodes.vignette.classList.toggle('grey', health < 15);
  }

  #signage() {
    const { game } = this;
    const view = game.view;
    const def = game.def;
    if (!view || !def) return '';
    const p = game.player.position;
    const forward = game.cameraRig.forward;
    let best = null;
    let bestCos = Math.cos(Math.PI / 3);
    for (const exit of def.exits ?? []) {
      if (exit.locked) continue;
      const a = view.anchors[exit.id];
      if (!a) continue;
      const dx = a.x - p.x;
      const dz = a.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 3) continue;
      const cos = (dx * forward.x + dz * forward.z) / d;
      if (cos > bestCos) {
        bestCos = cos;
        best = { label: exit.label ?? exit.to, d };
      }
    }
    return best ? `${best.label} → ${Math.round(best.d / 10) * 10 || Math.round(best.d)} m` : '';
  }

  #updateSkip(state) {
    const busy = state.busy;
    this.nodes['skip-clock'].textContent = `${dateLine(state.t)} ${clock(state.t)}`;
    if (busy && busy.untilH > busy.startH) {
      this.skipBar.style.width = `${clamp((state.t - busy.startH) / (busy.untilH - busy.startH)) * 100}%`;
      if (busy.label && busy.label !== this.skip.label) {
        this.skip.label = busy.label;
        this.nodes['skip-label'].textContent = busy.label;
      }
    }
  }
}

/** One bar's { value, level, reason, label } from whatever select.needs returns, falling back to state.needs. */
function needInfo(needs, id, state) {
  let entry = null;
  if (Array.isArray(needs)) entry = needs.find((n) => n.id === id || n.need === id);
  else if (needs && typeof needs === 'object') entry = needs[id];
  if (typeof entry === 'number') return { value: entry };
  if (entry && typeof entry === 'object') return { value: entry.value ?? state.needs?.[id] ?? 0, reason: entry.reason ?? entry.why ?? '', label: entry.label };
  return { value: state.needs?.[id] ?? 0 };
}
