// Owner: P8 — working version from the skeleton (§11.10): one localStorage slot.
import { SAVE } from '../config.js';
import { migrate } from '../sim/index.js';

/**
 * localStorage['ecumenopolis.save.v1'] = { version, sim, view: { placeId, entryId, x, z, heading }, settings }.
 * All three.js state is rebuilt from `sim` and `view` on load.
 */
export class Save {
  constructor(game) {
    this.game = game;
  }

  get exists() {
    try {
      return Boolean(localStorage.getItem(SAVE.key));
    } catch {
      return false;
    }
  }

  write() {
    const { game } = this;
    if (!game.sim) return false;
    const location = game.sim.location ?? {};
    const data = {
      version: SAVE.schemaVersion,
      sim: game.sim,
      view: {
        placeId: game.def?.id ?? location.placeId,
        entryId: location.entryId,
        x: game.player.position.x,
        z: game.player.position.z,
        heading: game.player.heading,
      },
      settings: { muted: Boolean(game.audio?.muted), quality: game.quality ?? 'high' },
    };
    try {
      localStorage.setItem(SAVE.key, JSON.stringify(data));
    } catch (error) {
      console.warn('[save] could not write', error);
      return false;
    }
    game.bus.emit('save:written', {});
    return true;
  }

  /** Read the saved data, or null. */
  read() {
    try {
      const raw = localStorage.getItem(SAVE.key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  /** Restore the saved life. Returns false if there is none or it cannot be migrated ("begin again"). */
  load() {
    const { game } = this;
    const data = this.read();
    if (!data?.sim) return false;
    const sim = migrate(data.sim);
    if (!sim) return false;
    game.sim = sim;
    if (data.settings?.muted != null) game.audio?.setMuted(data.settings.muted);
    const placeId = sim.location?.placeId ?? data.view?.placeId ?? 'cell';
    const entryId = sim.location?.entryId ?? data.view?.entryId ?? 'start';
    game.travel.arrive({ placeId, entryId }, { autosave: false });
    const v = data.view;
    if (v && v.placeId === placeId && Number.isFinite(v.x) && Number.isFinite(v.z) && game.player.isWalkable(v.x, v.z)) {
      game.player.teleport({ x: v.x, z: v.z, heading: v.heading ?? game.player.heading });
    }
    // A busy action in the save (asleep, in a queue) resumes as a skip.
    if (sim.busy) game.driver.enterSkip({ activity: sim.busy.activity, label: sim.busy.label });
    return true;
  }

  clear() {
    try {
      localStorage.removeItem(SAVE.key);
    } catch {
      // nothing to clear
    }
  }
}
