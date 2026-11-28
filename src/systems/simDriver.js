// Owner: P8 — the bridge between the pure sim and the stage (§11.6). Routes events for everyone: every
// SimEvent goes out on game.bus as `sim:<type>`; the few that move the stage (arrive, collapse, ending, cards)
// are handled here, and so are the autosave points (dawn, each wake, each arrival, after rent).
import { TIME } from '../config.js';
import { advance, perform, chooseCard, lightPhaseAt, localHour, crowdDensity } from '../sim/index.js';
import { cardDef } from '../data/cards.js';
import { ENDINGS } from '../data/text.js';

const ABANDONABLE = new Set(['queue', 'wait', 'sit']); // busy:abandon cancels these (§11.3)
const POOL_KICKER = { shift: 'On shift', queue: 'In the queue', moment: 'A moment', npc: 'Someone you know' };
const TRAVEL_ACTIVITIES = new Set(['ride', 'travel', 'walk']);
const RENT_REASON = /rent|arrears|hold|levy|deposit/i;
const ROAM_SAVE_HOURS = 0.5; // in free roam, a quiet autosave every half game hour (30 real seconds)

/**
 * Turns real seconds into game hours, calls the sim, and routes what comes back.
 *
 * Public: tickFree(dt), tickSkip(dt), refreshPhase(), run(actionId, ctx, opts), abandon(), enterSkip(opts),
 * endSkip(), route(events), showPendingCard(), chooseCard(i), showEnding(id), entered(placeId, entryId, opts),
 * autosave(reason), and the fields phaseInfo, density, rateOverride, pose.
 */
export class SimDriver {
  constructor(game) {
    this.game = game;
    this.phaseInfo = { phase: 'daybright', k: 0 }; // the current place's light phase
    this.density = 0.5; // crowd density at the current hour (local to the place's schedule)
    this.rateOverride = null; // game hours per real second set by a ride or fade, else skipRate()
    this.pendingAfterSkip = null;
    this.pose = null; // { name, anchorId } of the timed action in progress (restored by a load)
    this.saveDue = null; // the reason for an autosave waiting for a calm moment
    this.dawnDue = false; // the waiting autosave is also the day's dawn save ("Wake at the last dawn")
    this.lastSaveT = null;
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
    // Walking (or riding a slidewalk) runs the clock at the slower walking rate, so crossing a place costs about
    // what its exits' minutes say rather than an hour of the morning (§4 Pace).
    const player = this.game.player;
    const moving = (player.activity && player.activity !== 'idle') || player.onBelt;
    const perHour = moving ? TIME.walkRealSecondsPerGameHour ?? TIME.realSecondsPerGameHour : TIME.realSecondsPerGameHour;
    const hours = (dt * this.game.timeScale) / perHour;
    this.#advance(hours, player.activity ?? 'idle');
    // Something in the sim started a timed action on its own (a collapse into sleep, an escort): skip it.
    if (this.state?.busy && this.game.mode === 'playing') this.#enterSimBusy();
    // An evening of errands inside one place is still kept: a quiet save every so often.
    else if (this.state && !this.state.busy && (this.lastSaveT == null || this.state.t - this.lastSaveT >= ROAM_SAVE_HOURS)) this.autosave('roam');
    this.#flushSave();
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
    this.#flushSave();
  }

  /**
   * A timed action the sim began by itself (the hospital after a collapse, lying where you stand). The body is
   * posed to match the overlay, and the pose goes into the save: asleep on the ward cot (at the hospital door of
   * the plaza) or on the floor where you dropped.
   */
  #enterSimBusy() {
    const { game } = this;
    const busy = this.state.busy;
    if (!this.pose && busy.activity === 'sleep') {
      const anchors = game.view?.anchors ?? {};
      const anchorId = /^hospital/.test(busy.actionId ?? '') && anchors.hospital ? 'hospital' : null;
      this.pose = { name: 'sleep', anchorId };
      game.player.setPose('sleep', anchorId ? anchors[anchorId] : null);
    }
    this.enterSkip({ activity: busy.activity, label: busy.label });
  }

  #advance(hours, activity) {
    if (!(hours > 0)) return;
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
    const hour = localHour(state.t, schedule);
    const info = lightPhaseAt(state, state.t, schedule);
    const changed = info.phase !== this.phaseInfo.phase;
    this.phaseInfo = info;
    this.density = crowdDensity(hour);
    if (changed) this.#emit('phase', info);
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
    if (r.pose) {
      this.pose = { name: r.pose.name, anchorId: r.pose.anchorId ?? null };
      game.player.setPose(r.pose.name, game.view?.anchors?.[r.pose.anchorId] ?? null);
    }
    if (r.busy && state.busy) {
      const busy = state.busy;
      const rate = opts.seconds ? Math.max(busy.untilH - state.t, 0) / opts.seconds : null;
      this.enterSkip({ activity: r.activity ?? busy.activity, label: busy.label, mode: opts.mode, rate });
    }
    this.#after(r.after);
    if (state.pendingCard) this.showPendingCard();
    if (r.ok) this.autosave('action'); // a purchase, a drink, a word: kept at once (travel waits for the arrival)
    this.#flushSave();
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
      this.#emit('skip:start', { activity, label: label || busy?.label || '', hours: busy ? busy.untilH - busy.startH : 0 });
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
    this.pose = null;
    if (was === 'skipping') this.#emit('skip:end', {});
  }

  // --- Routing -----------------------------------------------------------------------------------

  /** Emit on the bus; a listener that throws is logged and never stops the rest of the routing. */
  #emit(name, payload) {
    try {
      this.game.bus.emit(name, payload);
    } catch (error) {
      console.error(`[driver] a listener for "${name}" threw`, error);
    }
  }

  /** Send every SimEvent out on the bus, and act on the ones that move the stage. */
  route(events) {
    if (!events?.length) return;
    const { game } = this;
    let collapsed = false;
    let ending = null;
    for (const e of events) {
      if (!e || typeof e.type !== 'string') continue;
      this.#emit(`sim:${e.type}`, e);
      switch (e.type) {
        case 'log':
          if (e.text) game.ui.say(e.text, e.kind ?? 'plain');
          break;
        case 'arrive':
          try {
            game.travel.arrive(e);
          } catch (error) {
            console.error('[driver] arrival failed', error);
          }
          break;
        case 'card':
        case 'moment':
          this.showPendingCard();
          break;
        case 'busy':
          if (e.text && e.phase !== 'start') game.ui.say(e.text, e.phase === 'abandoned' ? 'warn' : 'plain');
          if (e.phase === 'done' && /^(sleep|hospital:recover)/.test(e.actionId ?? '')) this.autosave('wake'); // each wake from sleep
          break;
        case 'money':
          if (e.delta < 0 && RENT_REASON.test(e.reason ?? '')) this.autosave('rent'); // after paying rent
          break;
        case 'housing':
          if (e.status === 'housed') this.autosave('rent');
          break;
        case 'phase':
          if (e.phase === 'rising') this.autosave('dawn'); // the panels come up: a new day's save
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
    if (ending) this.showEnding(ending);
  }

  /** Collapse: the sim has moved you to the Sector Hospital; follow it there (§9.3). Audio hears sim:collapse. */
  #collapse() {
    const { game } = this;
    const location = this.state.location ?? {};
    const goto = location.placeId === 'exchange' ? location : { placeId: 'exchange', entryId: 'fromHospital' };
    this.endSkip();
    game.ui.closePanels();
    game.travel.arrive(goto);
  }

  /** The ending card (§9.3): "Wake at the last dawn" loads the autosave; "Begin a new life". */
  showEnding(id) {
    const { game } = this;
    this.saveDue = null; // never overwrite the last save (or the last dawn) with the ending
    this.dawnDue = false;
    this.endSkip();
    game.mode = 'ended';
    game.ui.closePanels();
    // An ending can land mid-journey (behind a walking exit's fade, in a ride's last moments): stop the journey,
    // lift the fade so the card can be seen and clicked, and let the ride's sound end with it.
    const travel = game.travel;
    const journey = Boolean(travel?.moving || travel?.trip);
    if (travel) {
      travel.moving = false;
      travel.trip = null;
    }
    game.ui.fadeIn(0);
    this.#emit('game:ended', { id }); // travel stops the ride scene
    if (journey) this.#emit('ride:end', {});
    const text = ENDINGS[id] ?? { title: 'The end', text: '' };
    const corvel = this.state?.npcs?.corvel?.regard ?? 0;
    const buttons = [];
    if (game.save.dawnExists(this.state) || game.save.exists) buttons.push({ label: ENDINGS.buttons?.wake ?? 'Wake at the last dawn', run: () => game.continueLife({ dawn: true }) });
    buttons.push({ label: ENDINGS.buttons?.anew ?? 'Begin a new life', run: () => game.newLife() });
    game.ui.showCard({
      kicker: 'Ostrevane Sector',
      title: text.title,
      paragraphs: [text.text, id === 'register' && corvel >= 50 ? text.corvel : null].filter(Boolean),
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
      // A choice you cannot pay for is shown greyed (every card has a free one), so Enter never strands you.
      buttons: choices.map((choice, index) => {
        const cost = Math.max(0, -(choice.effects?.credits ?? 0));
        const enabled = !(cost > 0 && (this.state.credits ?? 0) < Math.round(cost * 10));
        return { label: choice.label, run: () => this.chooseCard(index), ...(enabled ? {} : { enabled: false }) };
      }),
    });
    game.audio?.cue('cardIn'); // (ui.showCard emits card:shown)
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
    this.#emit('card:chosen', { cardId, index });
    if (r?.text) game.ui.say(r.text, r.ok ? 'plain' : 'warn');
    this.route(r?.events ?? []);
    if (state.pendingCard) this.showPendingCard();
    this.#flushSave();
  }

  // --- Places ------------------------------------------------------------------------------------

  /** Called by travel once a place is loaded and the player stands in it. */
  entered(placeId, entryId, { autosave = true } = {}) {
    this.refreshPhase();
    this.#emit('place:entered', { placeId, entryId, def: this.game.def });
    this.#emit('phase', this.phaseInfo);
    if (autosave) this.autosave('arrive'); // on each place change
    this.#flushSave();
  }

  // --- Autosave ----------------------------------------------------------------------------------

  /**
   * Ask for an autosave. It is written at the next calm moment (not mid-ride, not mid-journey). A 'dawn' request
   * (the panels coming up) also refreshes the dawn slot, which "Wake at the last dawn" loads.
   */
  autosave(reason = 'auto') {
    const { game } = this;
    if (game.mode === 'title' || !this.state || this.state.ended) return;
    this.saveDue = reason;
    if (reason === 'dawn') this.dawnDue = true;
  }

  /** Write now if the moment is calm (the page is being hidden or closed). Returns true if written. */
  saveNow(reason = 'leave') {
    const before = this.lastSaveWrite;
    this.autosave(reason);
    this.#flushSave();
    return this.lastSaveWrite !== before;
  }

  #flushSave() {
    const { game } = this;
    const reason = this.saveDue;
    if (!reason) return;
    const state = this.state;
    if (!state || state.ended || game.mode === 'title' || game.mode === 'ended') {
      this.saveDue = null;
      this.dawnDue = false;
      return;
    }
    // Mid-journey the place on screen and the sim disagree; wait for the arrival (which saves anyway).
    if (game.mode === 'riding' || game.travel?.moving) return;
    if (state.busy && TRAVEL_ACTIVITIES.has(state.busy.activity) && /^travel/.test(state.busy.actionId ?? '')) return;
    const dawn = this.dawnDue;
    this.saveDue = null;
    this.dawnDue = false;
    this.lastSaveT = state.t; // also throttles the roam save when writing fails
    try {
      if (game.save?.write({ dawn })) this.lastSaveWrite = (this.lastSaveWrite ?? 0) + 1;
    } catch (error) {
      console.warn('[driver] autosave failed', error);
    }
  }
}
