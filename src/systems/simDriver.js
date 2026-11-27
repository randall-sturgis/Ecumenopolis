// Owner: P8 — working version from the skeleton (§11.6): the bridge between the pure sim and the stage.
import { TIME } from '../config.js';
import { advance, perform, chooseCard, lightPhase, localHour, crowdDensity } from '../sim/index.js';
import { cardDef } from '../data/cards.js';
import { ENDINGS } from '../data/text.js';

const ABANDONABLE = new Set(['queue', 'wait', 'sit']); // busy:abandon cancels these (§11.3)
const POOL_KICKER = { shift: 'On shift', queue: 'In the queue', moment: 'A moment', npc: 'Someone you know' };

/**
 * Turns real seconds into game hours, calls the sim, and routes what comes back: every SimEvent goes out on
 * game.bus as `sim:<type>`, and the few that move the stage (arrive, collapse, ending, cards) are handled here.
 */
export class SimDriver {
  constructor(game) {
    this.game = game;
    this.phaseInfo = { phase: 'daybright', k: 0 }; // the current place's light phase
    this.density = 0.5; // crowd density at the current hour
    this.rateOverride = null; // game hours per real second set by a ride or fade, else skipRate()
    this.pendingAfterSkip = null;
  }

  get state() {
    return this.game.sim;
  }

  /** Game hours per real second for a busy activity while skipping. */
  skipRate(activity) {
    return TIME.skipRates[activity] ?? TIME.skipRates.default;
  }

  // --- Ticks -------------------------------------------------------------------------------------

  /** Free roam: 1 game minute per real second (× timeScale). */
  tickFree(dt) {
    const state = this.state;
    if (!state || state.ended) return;
    if (state.pendingCard) return this.showPendingCard();
    const hours = (dt * this.game.timeScale) / TIME.realSecondsPerGameHour;
    this.#advance(hours, this.game.player.activity ?? 'idle');
    // Something in the sim started a timed action on its own (a collapse into sleep, an escort): skip it.
    if (state.busy && this.game.mode === 'playing') this.enterSkip({ activity: state.busy.activity, label: state.busy.label });
  }

  /** Skipping or riding: the clock spins at the busy activity's rate until busy clears. */
  tickSkip(dt) {
    const state = this.state;
    if (!state) return;
    if (state.ended) return;
    if (state.pendingCard) return this.showPendingCard(); // paused until the card is chosen
    const busy = state.busy;
    if (!busy) return this.endSkip();
    const rate = this.rateOverride ?? this.skipRate(busy.activity);
    let hours = dt * rate * this.game.timeScale;
    // Rides and fades are timed to land exactly; never step past the end of the busy action by more than needed.
    if (this.rateOverride != null && busy.untilH != null) hours = Math.min(hours, Math.max(busy.untilH - state.t, 0) + 1e-6);
    this.#advance(hours, busy.activity ?? 'idle');
    if (!this.state.busy && !this.state.pendingCard) this.endSkip();
  }

  #advance(hours, activity) {
    if (hours <= 0) return;
    let events = [];
    try {
      events = advance(this.state, hours, { activity, crowdDensity: this.density }) ?? [];
    } catch (error) {
      console.error('[driver] advance failed', error);
    }
    this.route(events);
  }

  /** Recompute the current place's light phase and crowd density; emits `phase` on a change. Returns phaseInfo. */
  refreshPhase() {
    const state = this.state;
    if (!state) return this.phaseInfo;
    const schedule = this.game.def?.lightSchedule ?? 'ostrevane';
    const info = lightPhase(localHour(state.t, schedule));
    const changed = info.phase !== this.phaseInfo.phase;
    this.phaseInfo = info;
    this.density = crowdDensity(localHour(state.t, schedule));
    if (changed) this.game.bus.emit('phase', info);
    return info;
  }

  // --- Actions -----------------------------------------------------------------------------------

  /**
   * Perform a sim action and show its result. opts (stage-only, optional):
   *   { mode: 'skipping' | 'riding', seconds } — enter that mode if the action goes busy; with `seconds`, the
   *   busy time is spread over exactly that many real seconds (fades, rides, habit montage).
   */
  run(actionId, ctx = {}, opts = {}) {
    const { game } = this;
    const state = this.state;
    if (!state || state.ended) return null;
    const fullCtx = { placeId: game.def?.id ?? state.location?.placeId, ...ctx };
    let r;
    try {
      r = perform(state, actionId, fullCtx);
    } catch (error) {
      console.error(`[driver] perform("${actionId}") failed`, error);
      r = { ok: false, text: 'Not yet built.', minutes: 0, events: [] };
    }
    r ??= { ok: false, text: '', events: [] };
    if (r.text) {
      if (r.ok) game.ui.say(r.text, 'plain');
      else game.ui.toast(r.text, 'warn');
    }
    this.route(r.events ?? []);
    if (r.sound) game.audio?.cue(r.sound);
    if (r.pose) game.player.setPose(r.pose.name, game.view?.anchors?.[r.pose.anchorId] ?? null);
    if (r.busy && state.busy) {
      const busy = state.busy;
      const rate = opts.seconds ? Math.max(busy.untilH - state.t, 0) / opts.seconds : null;
      this.enterSkip({ activity: r.activity ?? busy.activity, label: busy.label, mode: opts.mode, rate });
    }
    this.#after(r.after);
    if (state.pendingCard) this.showPendingCard();
    return r;
  }

  #after(after) {
    if (!after) return;
    const { game } = this;
    if (after.goto) game.travel.arrive(after.goto);
    if (after.card) this.showPendingCard();
    if (after.panel) game.ui.openPanel(after.panel);
  }

  /** Cancel a queue or wait (time already spent stays spent). */
  abandon() {
    const busy = this.state?.busy;
    if (!busy) return this.endSkip();
    this.run('busy:abandon', { actionId: busy.actionId });
    if (!this.state.busy) this.endSkip();
  }

  // --- Skip mode ---------------------------------------------------------------------------------

  enterSkip({ activity = 'wait', label = '', mode = 'skipping', rate = null } = {}) {
    const { game } = this;
    const busy = this.state?.busy;
    game.mode = mode ?? 'skipping';
    this.rateOverride = rate;
    game.ui.closeMenu();
    if (game.mode === 'skipping') {
      game.ui.showSkip({ label: label || busy?.label || '', activity, abandonable: ABANDONABLE.has(activity) });
      game.cameraRig.orbit(true);
      game.bus.emit('skip:start', { activity, label, hours: busy ? busy.untilH - busy.startH : 0 });
    }
  }

  endSkip() {
    const { game } = this;
    const was = game.mode;
    this.rateOverride = null;
    if (was !== 'skipping' && was !== 'riding') return;
    game.mode = this.state?.ended ? 'ended' : 'playing';
    game.ui.hideSkip();
    game.cameraRig.orbit(false);
    game.player.setPose(null);
    if (was === 'skipping') game.bus.emit('skip:end', {});
  }

  // --- Routing -----------------------------------------------------------------------------------

  /** Send every SimEvent out on the bus, and act on the ones that move the stage. */
  route(events) {
    if (!events?.length) return;
    const { game } = this;
    let collapsed = false;
    let ending = null;
    for (const e of events) {
      game.bus.emit(`sim:${e.type}`, e);
      switch (e.type) {
        case 'log':
          game.ui.say(e.text, e.kind ?? 'plain');
          break;
        case 'arrive':
          game.travel.arrive(e);
          break;
        case 'card':
        case 'moment':
          this.showPendingCard();
          break;
        case 'busy':
          if (e.text && e.phase !== 'start') game.ui.say(e.text, e.phase === 'abandoned' ? 'warn' : 'plain');
          if (e.phase === 'done' && /^sleep/.test(e.actionId ?? '')) this.autosave(); // each wake from sleep
          break;
        case 'money':
          if (/rent/i.test(e.reason ?? '') && e.delta < 0) this.autosave(); // after paying rent
          break;
        case 'collapse':
          collapsed = true;
          break;
        case 'ending':
          ending = e.id;
          break;
        default:
          break;
      }
    }
    if (collapsed && !ending) this.#collapse();
    if (ending) this.#ending(ending);
  }

  /** Collapse: the sim has moved you to the Sector Hospital; follow it there (§9.3). */
  #collapse() {
    const { game } = this;
    const location = this.state.location ?? {};
    const goto = location.placeId === 'exchange' ? location : { placeId: 'exchange', entryId: 'fromHospital' };
    this.endSkip();
    game.ui.closePanels();
    game.travel.arrive(goto);
    game.audio?.cue('collapse');
  }

  #ending(id) {
    const { game } = this;
    this.endSkip();
    game.mode = 'ended';
    game.ui.closePanels();
    game.bus.emit('game:ended', { id });
    const text = ENDINGS[id] ?? { title: 'The end', text: '' };
    const corvel = this.state.npcs?.corvel?.regard ?? 0;
    const buttons = [];
    if (game.save.exists) buttons.push({ label: ENDINGS.buttons?.wake ?? 'Wake at the last dawn', run: () => game.continueLife() });
    buttons.push({ label: ENDINGS.buttons?.anew ?? 'Begin a new life', run: () => game.newLife() });
    game.ui.showCard({
      kicker: 'Ostrevane Sector',
      title: text.title,
      paragraphs: [text.text, id === 'register' && corvel >= 50 ? text.corvel : null],
      buttons,
    });
  }

  // --- Cards -------------------------------------------------------------------------------------

  /** Show state.pendingCard if it is not already on screen. */
  showPendingCard() {
    const { game } = this;
    const pending = this.state?.pendingCard;
    if (!pending || game.ui.card?.cardId === pending.cardId) return;
    const def = cardDef(pending.cardId);
    const choices = def?.choices?.length ? def.choices : [{ label: 'Go on' }];
    game.ui.showCard({
      cardId: pending.cardId,
      kicker: POOL_KICKER[pending.pool] ?? '',
      title: def?.title ?? pending.cardId,
      paragraphs: [def?.text ?? ''],
      buttons: choices.map((choice, index) => ({ label: choice.label, run: () => this.chooseCard(index) })),
    });
    game.audio?.cue('cardIn');
  }

  chooseCard(index) {
    const { game } = this;
    const state = this.state;
    const cardId = state.pendingCard?.cardId;
    let r;
    try {
      r = chooseCard(state, index);
    } catch (error) {
      console.error('[driver] chooseCard failed', error);
      state.pendingCard = null; // never leave the game stuck behind a card
      r = { ok: false, text: '', events: [] };
    }
    game.bus.emit('card:chosen', { cardId, index });
    if (r?.text) game.ui.say(r.text, r.ok ? 'plain' : 'warn');
    this.route(r?.events ?? []);
    if (state.pendingCard) this.showPendingCard();
  }

  // --- Places ------------------------------------------------------------------------------------

  /** Called by travel once a place is loaded and the player stands in it. */
  entered(placeId, entryId, { autosave = true } = {}) {
    const { game } = this;
    this.refreshPhase();
    game.bus.emit('place:entered', { placeId, entryId, def: game.def });
    game.bus.emit('phase', this.phaseInfo);
    if (autosave) this.autosave(); // on each place change
  }

  autosave() {
    const { game } = this;
    if (game.mode === 'title' || this.state?.ended) return;
    try {
      game.save?.write();
    } catch (error) {
      console.warn('[driver] autosave failed', error);
    }
  }
}
