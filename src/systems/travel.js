// Owner: P6 — moving between places (§4 pace, §7.1, §11.1): exit fades for walking, the expressway and lift ride
// scenes, the habit-travel montage, and arrival (building the next place and standing the player in it).
import { TIME } from '../config.js';
import { canUseExit, route } from '../sim/index.js';
import { PLACES } from '../data/places.js';

const FADE_OUT = 0.35; // seconds to black before the exit's minutes start to pass
const FADE_IN = 0.45;
const RIDE_FADE_IN = 0.5;

/**
 * Moving between places. useExit() checks the exit with the sim and runs the sim's `travel` action while the exit's
 * minutes pass: behind a fade for walking exits, or as a ride scene for the expressway, lifts and the freight lift.
 * The sim's `arrive` event (routed by the driver) calls arrive(), which builds the new place, stands the player at
 * the entry, and fades back in.
 */
export class Travel {
  constructor(game) {
    this.game = game;
    this.moving = false; // between leaving and arriving
    this.trip = null; // { from, to, mode, exitId } while moving
    game.bus?.on('game:ended', () => this.#endRide());
  }

  /** Use an exit of the current place (E at a door, a ramp, a platform gate). */
  async useExit(exitId) {
    const { game } = this;
    const state = game.sim;
    const def = game.def;
    if (this.moving || game.mode !== 'playing' || !state || !def) return false;
    const exit = (def.exits ?? []).find((e) => e.id === exitId);
    let check;
    try {
      check = canUseExit(state, def.id, exitId);
    } catch (error) {
      console.error('[travel] canUseExit failed', error);
      check = { ok: false, reason: 'Not yet built.' };
    }
    if (!check?.ok) {
      game.ui.toast(check?.reason ?? exit?.locked ?? 'The way is shut.', 'warn');
      game.audio?.cue('door');
      return false;
    }

    const mode = check.mode ?? exit?.mode ?? 'walk';
    // Ridden by hand before (either way between these two places): skippable.
    const edges = state.known?.edges ?? {};
    const known = Boolean(edges[`${def.id}>${exitId}`]) || (PLACES[exit?.to]?.exits ?? []).some((e) => e.to === def.id && edges[`${exit.to}>${e.id}`]);
    const toName = PLACES[exit?.to]?.name ?? '';
    this.moving = true;
    this.trip = { from: def.id, to: exit?.to, mode, exitId };
    game.ui.closePanels();
    game.ui.hideObserve?.();
    game.bus.emit('ride:start', { from: def.id, to: exit?.to, mode });
    if (mode === 'walk') game.audio?.cue('door');

    await game.ui.fadeOut(FADE_OUT, mode === 'walk' ? toName : '');
    if (!this.moving) return true; // something else (a collapse, a load) took over during the fade
    const seconds = mode === 'walk' ? TIME.fadeSeconds : TIME.rideSeconds?.[mode] ?? TIME.rideSeconds?.lift ?? 10;
    const r = game.driver.run('travel', { placeId: def.id, exitId }, { mode: 'riding', seconds });
    if (!r?.ok) {
      if (this.moving) await this.#abort();
      return false;
    }
    if (!this.moving) return true; // arrived already (the sim finished the trip at once)
    if (state.busy && mode !== 'walk') {
      game.ride.play({ from: def.id, to: exit?.to, exit, seconds, hollow: Boolean(exit?.hollow), mode, skippable: known });
      game.ui.fadeIn(RIDE_FADE_IN);
    }
    // DESIGN: if the sim finished the trip without an `arrive` event, follow the exit ourselves.
    if (this.moving && !state.busy && exit?.to) this.arrive({ placeId: exit.to, entryId: exit.entry });
    return true;
  }

  /** The legs of a known route from here, for the montage: [{ placeId, to, mode, minutes, label }]. */
  legsTo(toPlaceId) {
    const { game } = this;
    let r = null;
    try {
      r = route(game.sim, game.def?.id, toPlaceId);
    } catch {
      r = null;
    }
    return montageLegs(r?.exits ?? []);
  }

  /** Habit travel (H): the whole known route to `toPlaceId` as one skip, shown as a short montage. */
  async habit(toPlaceId) {
    const { game } = this;
    const def = game.def;
    if (this.moving || game.mode !== 'playing' || !def || !toPlaceId) return false;
    const legs = this.legsTo(toPlaceId);
    this.moving = true;
    this.trip = { from: def.id, to: toPlaceId, mode: 'habit' };
    game.ui.closePanels();
    game.ui.hideObserve?.();
    game.bus.emit('ride:start', { from: def.id, to: toPlaceId, mode: 'habit' });
    await game.ui.fadeOut(FADE_OUT, 'On your way');
    if (!this.moving) return true;
    const seconds = TIME.habitSeconds;
    const r = game.driver.run('travel:habit', { placeId: def.id, to: toPlaceId, toPlaceId }, { mode: 'riding', seconds });
    if (!r?.ok) {
      if (this.moving) await this.#abort();
      return false;
    }
    if (!this.moving) return true;
    if (game.sim?.busy) {
      game.ride.play({ from: def.id, to: toPlaceId, mode: 'montage', legs, seconds });
      game.ui.fadeIn(0.25);
    }
    return true;
  }

  /**
   * Pick up a trip that a save was taken in the middle of (sim.busy is `travel` or `travel:habit`): play the rest
   * of it the way it was being played — the ride scene or the habit montage, or the fade for a walking exit — at
   * the trip's own pace, rather than leaving the player standing in the departure place under the skip overlay.
   * The sim's `arrive` event ends it as usual. Returns true if it took over (Save.load then skips enterSkip).
   */
  resume(busy = this.game.sim?.busy) {
    const { game } = this;
    const state = game.sim;
    if (!state || !busy || (busy.actionId !== 'travel' && busy.actionId !== 'travel:habit')) return false;
    const ctx = busy.ctx ?? {};
    const from = ctx.placeId ?? state.location?.placeId ?? game.def?.id;
    const span = Math.max(busy.untilH - busy.startH, 1e-6);
    const left = Math.max(busy.untilH - state.t, 0);
    const habit = busy.actionId === 'travel:habit';
    const exit = habit ? null : (PLACES[from]?.exits ?? []).find((e) => e.id === ctx.exitId);
    const to = habit ? ctx.to ?? ctx.toPlaceId : exit?.to;
    if (!to) return false;
    const mode = habit ? 'montage' : exit.mode ?? 'walk';
    const full = habit ? TIME.habitSeconds : mode === 'walk' ? TIME.fadeSeconds : TIME.rideSeconds?.[mode] ?? TIME.rideSeconds?.lift ?? 10;
    const seconds = Math.max(0.5, (full * left) / span);
    this.moving = true;
    this.trip = { from, to, mode: habit ? 'habit' : mode, exitId: exit?.id };
    game.ui.closePanels();
    game.ui.hideObserve?.();
    game.bus.emit('ride:start', { from, to, mode: habit ? 'habit' : mode });
    game.driver.enterSkip({ activity: busy.activity, label: busy.label, mode: 'riding', rate: left / seconds });
    if (mode === 'walk') {
      game.ui.fadeOut(0.01, PLACES[to]?.name ?? '');
    } else {
      const edges = state.known?.edges ?? {};
      const known = habit || Boolean(edges[`${from}>${exit.id}`]) || (PLACES[to]?.exits ?? []).some((e) => e.to === from && edges[`${to}>${e.id}`]);
      const legs = habit ? montageLegs(ctx.legs ?? []) : null;
      game.ride.play({ from, to, exit, seconds: full, hollow: Boolean(exit?.hollow), mode, skippable: known, legs });
      game.ui.fadeIn(RIDE_FADE_IN);
    }
    return true;
  }

  /**
   * Build a place and stand the player at the entry. Used for every arrival: exits, habit travel, collapse,
   * loading a save, ecu.goto. Returns the PlaceView.
   */
  arrive({ placeId, entryId }, { autosave = true } = {}) {
    const { game } = this;
    this.#endRide();
    const view = game.places.load(placeId, entryId);
    const def = game.def;
    const anchor = view.anchors[entryId] ?? view.anchors.start ?? view.anchors[def?.entries?.[0]] ?? { x: 0, y: 0, z: 0, heading: 0 };
    game.player.setPose(null);
    game.player.teleport(anchor);
    game.cameraRig.crane(null);
    game.ui.hideObserve();
    game.driver.entered(def?.id ?? placeId, entryId, { autosave });
    if (this.moving) {
      this.moving = false;
      this.trip = null;
      game.ui.fadeIn(FADE_IN);
      game.bus.emit('ride:end', {});
    }
    return view;
  }

  #endRide() {
    if (this.game.ride?.active || this.game.ride?.resolve) this.game.ride.finish();
  }

  async #abort() {
    const { game } = this;
    this.moving = false;
    this.trip = null;
    this.#endRide();
    game.driver.endSkip();
    if (game.mode === 'riding') game.mode = 'playing';
    await game.ui.fadeIn(FADE_IN);
    game.bus.emit('ride:end', {});
  }
}

/** Habit-montage legs from route legs ({ placeId, exitId }): [{ placeId, to, mode, minutes, label }]. */
function montageLegs(exits) {
  return exits.map(({ placeId, exitId }) => {
    const exit = PLACES[placeId]?.exits?.find((e) => e.id === exitId) ?? {};
    const mode = exit.mode ?? 'walk';
    const verb = mode === 'express' ? 'Ring Line to' : mode === 'lift' ? 'Lift to' : mode === 'freight' ? 'Freight lift to' : 'Walk to';
    return { placeId, to: exit.to, mode, minutes: exit.minutes ?? 0, label: `${verb} ${PLACES[exit.to]?.name ?? exit.to}` };
  });
}
