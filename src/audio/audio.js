// Owner: P8 — stub from skeleton (silent; the synthesised machine bed, murmur, reverb and cues of §10 are P8's).

/**
 * All sound, synthesised with WebAudio. API (§10): start(), setAmbience(ambience), setCrowd(density), cue(id),
 * update(dt), toggleMute(), setMuted(bool), muted. Subscribes to game.bus for `sim:*` and `place:entered`.
 */
export class Audio {
  constructor(game) {
    this.game = game;
    this.muted = false;
    this.started = false;
    this.ambience = null;
    this.crowd = 0;
    game.bus.on('place:entered', ({ def }) => this.setAmbience(def?.ambience ?? null));
  }

  /** Call from a user gesture (the title buttons) so the browser lets audio play. */
  start() {
    this.started = true;
  }

  setAmbience(ambience) {
    this.ambience = ambience;
  }

  setCrowd(density) {
    this.crowd = density;
  }

  /** One-shot cue: chime, clack, coin, meter, cough, buy, door, lift, express, alarm, cardIn, collapse, heartbeat. */
  cue(id) {}

  update(dt) {}

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }
}
