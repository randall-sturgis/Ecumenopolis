// Owner: P6 — minimal working version from the skeleton (every exit is a fade; rides and the habit montage are P6's).
import { TIME } from '../config.js';
import { canUseExit } from '../sim/index.js';

const FADE_OUT = 0.35; // seconds to black before the exit's minutes start to pass
const FADE_IN = 0.45;

/**
 * Moving between places. useExit() checks the exit with the sim, fades out, and runs the sim's `travel`
 * action while the exit's minutes pass; the sim's `arrive` event (routed by the driver) calls arrive(), which
 * builds the new place, stands the player at the entry, and fades back in.
 */
export class Travel {
  constructor(game) {
    this.game = game;
    this.moving = false; // between leaving and arriving
  }

  /** Use an exit of the current place (E at a door, a ramp, a platform). */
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

    this.moving = true;
    game.ui.closePanels();
    game.bus.emit('ride:start', { from: def.id, to: exit?.to, mode: check.mode ?? exit?.mode ?? 'walk' });
    await game.ui.fadeOut(FADE_OUT);
    const r = game.driver.run('travel', { placeId: def.id, exitId }, { mode: 'riding', seconds: TIME.fadeSeconds });
    // Arrival normally comes later, through the driver's routing of the sim's `arrive` event.
    if (!r?.ok && this.moving) {
      this.moving = false;
      game.driver.endSkip();
      game.mode = 'playing';
      await game.ui.fadeIn(FADE_IN);
      game.bus.emit('ride:end', {});
      return false;
    }
    // DESIGN: if the sim finished the trip instantly without an `arrive` event, follow the exit ourselves.
    if (this.moving && !state.busy && exit?.to) this.arrive({ placeId: exit.to, entryId: exit.entry });
    return true;
  }

  /** Habit travel (H): the whole known route to `toPlaceId` as one skip. */
  async habit(toPlaceId) {
    const { game } = this;
    const def = game.def;
    if (this.moving || game.mode !== 'playing' || !def) return false;
    this.moving = true;
    game.ui.closePanels();
    game.bus.emit('ride:start', { from: def.id, to: toPlaceId, mode: 'habit' });
    await game.ui.fadeOut(FADE_OUT, 'On your way');
    const r = game.driver.run('travel:habit', { placeId: def.id, to: toPlaceId, toPlaceId }, { mode: 'riding', seconds: TIME.habitSeconds });
    if (!r?.ok && this.moving) {
      this.moving = false;
      game.driver.endSkip();
      game.mode = 'playing';
      await game.ui.fadeIn(FADE_IN);
      game.bus.emit('ride:end', {});
      return false;
    }
    return true;
  }

  /**
   * Build a place and stand the player at the entry. Used for every arrival: exits, habit travel, collapse,
   * loading a save, ecu.goto. Returns the PlaceView.
   */
  arrive({ placeId, entryId }, { autosave = true } = {}) {
    const { game } = this;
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
      game.ui.fadeIn(FADE_IN);
      game.bus.emit('ride:end', {});
    }
    return view;
  }
}
