// Owner: P8 — the save (§11.10): the localStorage slot `ecumenopolis.save.v1` (Continue), plus a dawn copy,
// `ecumenopolis.dawn.v1`, refreshed when the panels come up (and at the start of a life), which the ending's
// "Wake at the last dawn" loads.
import { SAVE, RENDER } from '../config.js';
import { migrate } from '../sim/index.js';

export const DAWN_KEY = SAVE.key.replace('.save.', '.dawn.');

/**
 * localStorage['ecumenopolis.save.v1'] =
 *   { version, savedAt, sim, view: { placeId, entryId, x, z, heading, pose? }, settings: { muted, quality } }.
 * All three.js state is rebuilt from `sim` and `view` on load: the place, where you stood, the pose of the
 * timed action you were in (asleep, in a queue), the skip itself, and any card waiting for an answer.
 */
export class Save {
  constructor(game) {
    this.game = game;
    this.lastWrittenAt = null;
    this.lastError = null;
  }

  /** True if there is a save worth offering ("Continue"). */
  get exists() {
    const data = this.read();
    return Boolean(data?.sim);
  }

  /** True if there is a dawn save ("Wake at the last dawn"), of the life `sim` when given. */
  dawnExists(sim = null) {
    const dawn = this.read(DAWN_KEY)?.sim;
    return Boolean(dawn) && (!sim || dawn.seed === sim.seed);
  }

  /** The JSON written to storage (exported for the round-trip test and ecu.save()). */
  snapshot() {
    const { game } = this;
    if (!game.sim) return null;
    const location = game.sim.location ?? {};
    const player = game.player;
    const placeId = game.def?.id ?? location.placeId;
    const view = {
      placeId,
      entryId: location.entryId,
      x: round3(player?.position?.x),
      z: round3(player?.position?.z),
      heading: round3(player?.heading),
    };
    if (game.sim.busy && game.driver?.pose) view.pose = { ...game.driver.pose };
    return {
      version: SAVE.schemaVersion,
      savedAt: Date.now(),
      sim: game.sim,
      view,
      settings: { muted: Boolean(game.audio?.muted), quality: game.quality ?? RENDER.quality ?? 'high' },
    };
  }

  /**
   * Write the save. With { dawn: true } (the panels coming up) the dawn slot is refreshed too; it is also written
   * whenever it holds no dawn of this life yet (a new life's first save is its first dawn).
   */
  write({ dawn = false } = {}) {
    const { game } = this;
    const data = this.snapshot();
    if (!data) return false;
    let text;
    try {
      text = JSON.stringify(data);
      localStorage.setItem(SAVE.key, text);
      if (dawn || this.read(DAWN_KEY)?.sim?.seed !== data.sim.seed) localStorage.setItem(DAWN_KEY, text);
    } catch (error) {
      this.lastError = String(error?.message ?? error);
      console.warn('[save] could not write', error);
      return false;
    }
    this.lastWrittenAt = data.savedAt;
    this.lastError = null;
    game.bus.emit('save:written', { bytes: text.length, t: game.sim.t });
    return true;
  }

  /** Read the saved data (the Continue slot, or the slot `key`), or null. */
  read(key = SAVE.key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    }
  }

  /** Apply the saved settings (sound, quality) without loading the life. */
  applySettings(settings = this.read()?.settings) {
    const { game } = this;
    if (!settings) return;
    if (settings.muted != null) game.audio?.setMuted(Boolean(settings.muted));
    if (settings.quality === 'low' || settings.quality === 'high') {
      // Through the place manager when there is one: the pixel ratio and the crowd cap follow (a place already
      // built is rebuilt only if the level changed). Otherwise just the config, for the load that follows.
      if (game.places?.setQuality) game.places.setQuality(settings.quality);
      else {
        RENDER.quality = settings.quality;
        game.quality = settings.quality;
      }
    }
  }

  /**
   * Restore the saved life. Returns false if there is none or it cannot be migrated ("begin again").
   * { dawn: true } loads the dawn slot instead (falling back to the Continue slot if there is none).
   */
  load({ dawn = false } = {}) {
    const { game } = this;
    const latest = this.read();
    const early = dawn ? this.read(DAWN_KEY) : null;
    // The dawn of this same life only (a dawn left by another life is never woken into).
    const data = early?.sim && (!latest?.sim || early.sim.seed === latest.sim.seed) ? early : latest;
    if (!data?.sim) return false;
    let sim = null;
    try {
      sim = migrate(data.sim);
    } catch (error) {
      console.warn('[save] migrate failed', error);
      sim = null;
    }
    if (!sim) return false;
    game.sim = sim;
    this.applySettings(data.settings);

    const placeId = sim.location?.placeId ?? data.view?.placeId ?? 'cell';
    const entryId = sim.location?.entryId ?? data.view?.entryId ?? 'start';
    game.driver.saveDue = null;
    game.mode = sim.ended ? 'ended' : 'playing';
    game.travel.arrive({ placeId, entryId }, { autosave: false });

    // Stand where you stood, if that is still a place you can stand.
    const v = data.view;
    if (v && v.placeId === placeId && Number.isFinite(v.x) && Number.isFinite(v.z) && game.player.isWalkable(v.x, v.z)) {
      game.player.teleport({ x: v.x, z: v.z, heading: Number.isFinite(v.heading) ? v.heading : game.player.heading });
    }

    if (sim.ended) {
      game.driver.showEnding(sim.ended.id);
      return true;
    }
    // A busy action in the save (asleep, in a queue, on shift) resumes as a skip, posed as it was; a trip taken
    // mid-way resumes as the rest of its ride (or fade, or montage) instead.
    if (sim.busy && game.travel.resume?.(sim.busy)) {
      // the trip goes on; its arrival ends it
    } else if (sim.busy) {
      const pose = v?.pose;
      if (pose?.name) {
        game.driver.pose = { ...pose };
        game.player.setPose(pose.name, game.view?.anchors?.[pose.anchorId] ?? null);
      }
      game.driver.enterSkip({ activity: sim.busy.activity, label: sim.busy.label });
    }
    if (sim.pendingCard) game.driver.showPendingCard();
    return true;
  }

  clear() {
    try {
      localStorage.removeItem(SAVE.key);
      localStorage.removeItem(DAWN_KEY);
    } catch {
      // nothing to clear
    }
  }
}

function round3(n) {
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}
