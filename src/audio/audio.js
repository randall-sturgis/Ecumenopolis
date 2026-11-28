// Owner: P8 — all sound, synthesised with WebAudio (§10). There are no audio files: every sound below is
// filtered noise, a few oscillators and envelopes.
//
// The graph:
//   loops (machine bed, vents, crowd, rush, wind, rain, ride) ─┐
//   cues (dry) ────────────────────────────────────────────────┼─► out ─► muffle (lowpass) ─► master ─► limiter ─► speakers
//   cues + crowd + vents (send) ─► reverb A/B (generated IRs) ─┘
// `muffle` closes while a panel is open, while asleep and after a collapse; `master` is the mute.
import { AUDIO, TIME, NEEDS } from '../config.js';
import { select } from '../sim/index.js';

const DEFAULT_AMBIENCE = { drone: 0.5, vent: 0.3, crowd: 0.3, reverb: 2, depth: 62 };
const MASTER_LEVEL = 0.8;
const PARAM_HZ = 12; // loop parameters are refreshed at this rate, not every frame
const OPEN = 18000; // the muffle filter when nothing is muffling
const METAL_FLOORS = new Set(['sump', 'works', 'station']);

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rand = (a, b) => a + Math.random() * (b - a);

/**
 * All sound. API (§10): start(), setAmbience(ambience), setCrowd(density), cue(id), update(dt), toggleMute(),
 * setMuted(bool), muted. Subscribes to game.bus for `sim:*`, `place:entered`, `phase`, rides, skips and panels.
 */
export class Audio {
  constructor(game) {
    this.game = game;
    this.muted = false;
    this.started = false;
    this.ctx = null;
    this.ambience = null;
    this.def = null;
    this.crowd = 0;
    this.crowdSetAt = -Infinity;
    this.clock = 0; // real seconds since start, for the great breath and timers
    this.paramClock = 0;
    this.timers = { chime: rand(40, 90), voice: rand(4, 10), rattle: rand(5, 12), cough: rand(8, 16), heart: 0, rush: rand(8, 20), pump: rand(2, 5), steam: rand(6, 14), neighbour: rand(6, 14), drip: 0.2 };
    this.lastCue = {};
    this.lastAnyCue = -Infinity;
    this.ride = null; // { mode, nodes, stopAt }
    this.muffle = { modal: false, sleep: false, until: 0 };
    this.lastStep = null;
    this.stepDistance = 0;
    this.quietPlace = false;
    this.coughing = false;
    this.lastPhase = null;
    this.#listen();
  }

  // --- Public API ---------------------------------------------------------------------------------

  /** Call from a user gesture (the title buttons) so the browser lets audio play. Safe to call repeatedly. */
  start() {
    this.started = true;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    // A page opened straight into a place (no click yet) may not make sound: wait for the first gesture
    // rather than build a context the browser will hold suspended (and complain about).
    const activation = typeof navigator !== 'undefined' ? navigator.userActivation : null;
    if (activation && !activation.hasBeenActive) {
      if (this.waiting) return;
      this.waiting = () => {
        removeEventListener('pointerdown', this.waiting, true);
        removeEventListener('keydown', this.waiting, true);
        this.waiting = null;
        this.#create();
      };
      addEventListener('pointerdown', this.waiting, true);
      addEventListener('keydown', this.waiting, true);
      return;
    }
    this.#create();
  }

  #create() {
    if (this.ctx) return;
    const Ctx = typeof window !== 'undefined' ? window.AudioContext ?? window.webkitAudioContext : null;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx({ latencyHint: 'playback' });
    } catch {
      this.ctx = null;
      return;
    }
    this.#buildGraph();
    this.reverbSeconds = null;
    this.setAmbience(this.ambience ?? this.game.def?.ambience ?? null);
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  /** The place's ambience { drone, vent, crowd, reverb (s), depth (levels below the roof) }. */
  setAmbience(ambience) {
    this.ambience = ambience ?? null;
    if (!this.ctx) return;
    const reverb = clamp(this.ambience?.reverb ?? DEFAULT_AMBIENCE.reverb, 0.1, 8);
    if (Math.abs(reverb - (this.reverbSeconds ?? -1)) > 0.01) this.#setReverb(reverb);
  }

  /** Local crowd density 0..1 (the crowd may report what is around the player; otherwise the hour's curve). */
  setCrowd(density) {
    this.crowd = clamp(Number(density) || 0, 0, 1.5);
    this.crowdSetAt = this.clock;
  }

  /** One-shot cue: chime, clack, coin, meter, cough, buy, door, lift, express, alarm, cardIn, collapse, heartbeat (+ click, punch, step). */
  cue(id) {
    if (!this.ctx || this.muted) return;
    const now = this.clock;
    if (now - (this.lastCue[id] ?? -Infinity) < 0.12) return; // the same sound twice in one beat is one sound
    this.lastCue[id] = now;
    this.lastAnyCue = now;
    const play = this.#cues[id];
    if (!play) return;
    try {
      play();
    } catch (error) {
      console.warn(`[audio] cue "${id}" failed`, error);
    }
  }

  /** The opposing express car going by, timed by the ride scene to the car on screen. */
  pass(opts = {}) {
    if (!this.ctx || this.muted) return;
    try {
      this.#pass({ gain: 0.2, seconds: 1.6, pitch: 320, ...opts });
    } catch (error) {
      console.warn('[audio] pass failed', error);
    }
  }

  update(dt) {
    if (!this.ctx) return;
    this.clock += dt;
    this.#timers(dt);
    this.#footsteps(dt);
    this.paramClock += dt;
    if (this.paramClock < 1 / PARAM_HZ) return;
    this.paramClock = 0;
    this.#mix();
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_LEVEL, this.ctx.currentTime, 0.05);
  }

  // --- The graph --------------------------------------------------------------------------------

  #buildGraph() {
    const ctx = this.ctx;
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.knee.value = 8;
    this.limiter.ratio.value = 6;
    this.limiter.attack.value = 0.004;
    this.limiter.release.value = 0.25;
    this.limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
    this.master.connect(this.limiter);
    this.muffleFilter = ctx.createBiquadFilter();
    this.muffleFilter.type = 'lowpass';
    this.muffleFilter.frequency.value = OPEN;
    this.muffleFilter.Q.value = 0.5;
    this.muffleFilter.connect(this.master);
    this.out = ctx.createGain();
    this.out.connect(this.muffleFilter);

    // Two reverbs, so a new room's tail can fade in while the old one fades out.
    this.reverbs = [0, 1].map(() => {
      const convolver = ctx.createConvolver();
      const wet = ctx.createGain();
      wet.gain.value = 0;
      convolver.connect(wet).connect(this.out);
      return { convolver, wet };
    });
    this.reverbIndex = 0;
    this.send = ctx.createGain();
    this.send.gain.value = 1;
    for (const r of this.reverbs) this.send.connect(r.convolver);

    this.white = this.#noiseBuffer('white', 3);
    this.brown = this.#noiseBuffer('brown', 5);

    // The machine bed: brown noise through a lowpass, plus the 41/55 Hz hum.
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(this.out);
    this.bedFilter = this.#filter('lowpass', 400, 0.7);
    this.bedNoise = ctx.createGain();
    this.bedFilter.connect(this.bedNoise).connect(this.bed);
    for (const pan of [-0.7, 0.7]) this.#loop(this.brown, this.bedFilter, { pan });
    this.hum = ctx.createGain();
    this.hum.connect(this.bed);
    this.humOscs = AUDIO.humHz.map((hz, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.9 : 0.45;
      osc.connect(g).connect(this.hum);
      osc.start();
      return osc;
    });

    // Vents: band-passed noise that flutters; louder in bad air.
    this.vent = ctx.createGain();
    this.vent.gain.value = 0;
    this.ventFilter = this.#filter('bandpass', 700, 0.9);
    const ventShelf = this.#filter('lowpass', 2600, 0.5);
    this.ventFilter.connect(ventShelf).connect(this.vent);
    this.vent.connect(this.out);
    const ventSend = ctx.createGain();
    ventSend.gain.value = 0.15;
    this.vent.connect(ventSend).connect(this.send);
    this.#loop(this.white, this.ventFilter, { pan: 0.3 });

    // The crowd murmur: three moving formants over noise, plus a low body; gain = density × ambience.crowd.
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    this.crowdAm = ctx.createGain();
    this.crowdAm.connect(this.crowdGain).connect(this.out);
    const crowdSend = ctx.createGain();
    crowdSend.gain.value = 0.35;
    this.crowdGain.connect(crowdSend).connect(this.send);
    this.formants = [[520, 5, 1], [1450, 6, 0.55], [2600, 7, 0.25]].map(([hz, q, level], i) => {
      const f = this.#filter('bandpass', hz, q);
      const g = ctx.createGain();
      g.gain.value = level;
      f.connect(g).connect(this.crowdAm);
      this.#loop(this.white, f, { pan: (i - 1) * 0.5 });
      return { filter: f, base: hz };
    });
    const body = this.#filter('bandpass', 260, 1.2);
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.9;
    body.connect(bodyGain).connect(this.crowdGain);
    this.#loop(this.brown, body, {});

    // Expressway rush (the junction's belts), wind (Overlook, Upperside), rain on glass, the gravitic columns.
    this.rush = ctx.createGain();
    this.rush.gain.value = 0;
    this.rushFilter = this.#filter('bandpass', 380, 0.6);
    this.rushFilter.connect(this.rush).connect(this.out);
    this.#loop(this.brown, this.rushFilter, { pan: -0.4 });
    this.#loop(this.white, this.#chain(this.#filter('lowpass', 900, 0.5), this.rushFilter), { pan: 0.4, level: 0.25 });

    this.wind = ctx.createGain();
    this.wind.gain.value = 0;
    this.windFilter = this.#filter('lowpass', 500, 0.8);
    this.windFilter.connect(this.wind).connect(this.out);
    this.#loop(this.brown, this.windFilter, { pan: -0.5 });
    this.#loop(this.white, this.#chain(this.#filter('bandpass', 900, 1.5), this.windFilter), { pan: 0.5, level: 0.15 });

    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    this.rain.connect(this.out);
    this.#loop(this.white, this.#chain(this.#filter('highpass', 2800, 0.5), this.rain), { level: 0.5 });

    this.grav = ctx.createGain();
    this.grav.gain.value = 0;
    this.grav.connect(this.out);
    for (const [hz, pan] of [[110, -0.6], [111.3, 0.6], [220.8, 0]]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = hz;
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      const g = ctx.createGain();
      g.gain.value = hz > 200 ? 0.3 : 1;
      osc.connect(g).connect(p).connect(this.grav);
      osc.start();
    }
  }

  #filter(type, frequency, q = 1) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  }

  /** Connect a → b and return a (for building a small chain into an existing node). */
  #chain(a, b) {
    a.connect(b);
    return a;
  }

  /** A looping noise source into `target`, started at a random point so two loops never line up. */
  #loop(buffer, target, { pan = 0, level = 1 } = {}) {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    let node = source;
    if (level !== 1) {
      const g = ctx.createGain();
      g.gain.value = level;
      node = node.connect(g);
    }
    if (pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(target);
    source.start(0, Math.random() * buffer.duration);
    return source;
  }

  #noiseBuffer(kind, seconds) {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (kind === 'brown') {
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        data[i] = last * 3.5;
      }
    } else {
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // Fade the seam so the loop does not click.
    const fade = Math.min(512, data.length / 4);
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      data[i] *= k;
      data[data.length - 1 - i] *= k;
    }
    return buffer;
  }

  /** A generated impulse response `seconds` long: a few early reflections, then a decaying noise tail. */
  #setReverb(seconds) {
    const ctx = this.ctx;
    this.reverbSeconds = seconds;
    const length = Math.max(0.12, seconds);
    const rate = ctx.sampleRate;
    const frames = Math.floor(rate * length);
    const ir = ctx.createBuffer(2, frames, rate);
    const room = clamp(seconds / 6); // big rooms: later reflections, darker tails
    for (let c = 0; c < 2; c++) {
      const data = ir.getChannelData(c);
      let lp = 0;
      const damp = lerp(0.55, 0.88, room); // a one-pole lowpass that darkens the tail
      for (let i = 0; i < frames; i++) {
        const t = i / rate;
        const env = Math.exp((-6.9 * t) / length);
        lp = lp * damp + (Math.random() * 2 - 1) * (1 - damp);
        data[i] = lp * env * (1.8 + room);
      }
      for (let r = 0; r < 6; r++) {
        const at = Math.floor(rate * (0.004 + Math.random() * lerp(0.02, 0.09, room)));
        if (at < frames) data[at] += (Math.random() < 0.5 ? -1 : 1) * lerp(0.5, 0.25, r / 6);
      }
    }
    const now = ctx.currentTime;
    const old = this.reverbs[this.reverbIndex];
    this.reverbIndex = 1 - this.reverbIndex;
    const next = this.reverbs[this.reverbIndex];
    next.convolver.buffer = ir;
    const wet = clamp(0.12 + 0.07 * seconds, 0.1, 0.5);
    old.wet.gain.setTargetAtTime(0, now, 0.4);
    next.wet.gain.cancelScheduledValues(now);
    next.wet.gain.setValueAtTime(0, now);
    next.wet.gain.setTargetAtTime(wet, now + 0.05, 0.4);
  }

  // --- The mix (12 Hz) ---------------------------------------------------------------------------

  #mix() {
    const { game, ctx } = this;
    const now = ctx.currentTime;
    const amb = { ...DEFAULT_AMBIENCE, ...(this.ambience ?? {}) };
    const def = this.def ?? game.def;
    const sky = def?.lightSchedule === 'sky';
    const builder = def?.builder;
    const riding = this.ride && (this.ride.mode === 'express' || this.ride.mode === 'lift' || this.ride.mode === 'freight');
    const duck = riding ? 0.35 : 1;
    const ease = sky ? 0.25 : 1.2; // the Overlook's quiet arrives at once; everything else crossfades

    // The great breath: a slow 40 s swell in the machine.
    const breath = 0.5 - 0.5 * Math.cos((2 * Math.PI * this.clock) / AUDIO.breathSeconds);
    const depthK = clamp((amb.depth ?? 62) / 104);
    const drone = clamp(amb.drone, 0, 1.2);
    const hush = sky ? 0.3 : 1; // under the real sky the machine is something you used to hear
    const bedLevel = (0.015 + 0.33 * drone * (0.55 + 0.45 * depthK)) * (0.78 + 0.32 * breath) * duck * hush;
    const cutoff = clamp(lerp(950, 170, depthK) * (1.25 - 0.45 * drone) * (0.85 + 0.3 * breath), 80, 1600);
    this.bed.gain.setTargetAtTime(bedLevel, now, ease);
    this.bedNoise.gain.setTargetAtTime(1, now, 0.5);
    this.bedFilter.frequency.setTargetAtTime(cutoff, now, 1.5);
    this.hum.gain.setTargetAtTime((0.02 + 0.26 * drone * (0.5 + 0.5 * depthK)) * (0.9 + 0.2 * breath) * hush, now, ease);
    this.humOscs.forEach((osc, i) => osc.frequency.setTargetAtTime(AUDIO.humHz[i] * (1 - 0.04 * depthK), now, 2));

    // Vents: louder and rougher where the air is poor.
    let aq = def?.aq ?? 55;
    if (game.sim) {
      try {
        aq = select.airGrade(game.sim).aq;
      } catch {
        // the place's own figure will do
      }
    }
    const bad = clamp((70 - aq) / 50);
    if (game.sim) {
      try {
        this.coughing = select.effects ? Boolean(select.effects(game.sim).coughing) : game.sim.needs.air < NEEDS.air.coughBelow;
      } catch {
        this.coughing = game.sim.needs.air < NEEDS.air.coughBelow;
      }
    }
    const flutter = 0.85 + 0.15 * Math.sin(this.clock * 5.3) * Math.sin(this.clock * 1.7);
    this.vent.gain.setTargetAtTime(clamp(amb.vent, 0, 1.2) * (0.025 + 0.075 * (0.35 + 0.65 * bad)) * flutter * duck, now, ease);
    this.ventFilter.frequency.setTargetAtTime(lerp(900, 520, bad) * (0.9 + 0.2 * Math.sin(this.clock * 0.7)), now, 0.3);

    // The crowd: density (the crowd's own report if fresh, else the hour's curve) × the place's crowd weight.
    const density = this.clock - this.crowdSetAt < 2 ? this.crowd : game.sim ? game.driver?.density ?? 0.5 : 0.4;
    const crowdLevel = clamp(density, 0, 1.3) * clamp(amb.crowd, 0, 1.2) * 0.2 * duck;
    this.crowdGain.gain.setTargetAtTime(crowdLevel, now, ease);
    // Formant-like movement: the vowels of a hundred conversations, none of them yours.
    for (const f of this.formants) f.filter.frequency.setTargetAtTime(f.base * rand(0.7, 1.35), now, 0.06);
    this.crowdAm.gain.setTargetAtTime(rand(0.55, 1), now, 0.05);

    // Places with their own machinery.
    const rushLevel = builder === 'station' || def?.id === 'junction' ? 0.07 : 0;
    this.rush.gain.setTargetAtTime(rushLevel * (0.8 + 0.4 * density) * duck, now, ease);
    this.rushFilter.frequency.setTargetAtTime(380 * (0.85 + 0.3 * Math.sin(this.clock * 0.21)), now, 0.8);
    this.grav.gain.setTargetAtTime(builder === 'well' ? 0.006 * (0.7 + 0.6 * breath) * duck : 0, now, ease);

    // Overlook and Upperside: the bed falls to near-silence; wind, and sometimes rain on the glass.
    const upperside = def?.id === 'upperside';
    const gust = 0.55 + 0.25 * Math.sin(this.clock * 0.31) + 0.2 * Math.sin(this.clock * 0.83 + 1.3);
    const windLevel = sky ? (upperside ? 0.16 : 0.035) * gust : 0;
    this.wind.gain.setTargetAtTime(windLevel, now, sky ? 0.8 : 0.4);
    this.windFilter.frequency.setTargetAtTime((upperside ? 900 : 330) * (0.8 + 0.4 * gust), now, 0.5);
    const raining = sky && this.#raining();
    this.rain.gain.setTargetAtTime(raining ? (upperside ? 0.05 : 0.018) * (0.7 + 0.3 * Math.random()) : 0, now, 0.3);

    // The muffle: panels and menus pause the world; sleep and a collapse close it further.
    const ui = game.ui;
    const modal = Boolean(ui?.isModal) && game.mode !== 'title';
    const asleep = game.mode === 'skipping' && game.sim?.busy?.activity === 'sleep';
    let target = OPEN;
    if (modal) target = 2400;
    if (asleep) target = 700;
    if (this.clock < this.muffle.until) target = Math.min(target, 320);
    this.muffleFilter.frequency.setTargetAtTime(target, now, target < OPEN ? 0.25 : 0.6);
    this.out.gain.setTargetAtTime(modal ? 0.75 : asleep ? 0.6 : 1, now, 0.3);
  }

  #raining() {
    const weather = this.game.view?.weather;
    if (typeof weather === 'string') return /rain|storm|sleet/.test(weather);
    if (weather && typeof weather === 'object') return Boolean(weather.rain ?? /rain/.test(weather.kind ?? ''));
    const day = Math.floor((this.game.sim?.t ?? 0) / 24);
    return (day * 7 + 3) % 5 === 0;
  }

  // --- Timed one-offs ----------------------------------------------------------------------------

  #timers(dt) {
    const { game } = this;
    if (this.muted) return;
    const def = this.def ?? game.def;
    if (!def) return;
    const amb = { ...DEFAULT_AMBIENCE, ...(this.ambience ?? {}) };
    const t = this.timers;
    const playing = game.mode === 'playing' || game.mode === 'skipping';
    const density = game.driver?.density ?? 0.5;
    const sky = def.lightSchedule === 'sky';
    const tick = (name, low, high, fn) => {
      t[name] -= dt;
      if (t[name] <= 0) {
        t[name] = rand(low, high);
        fn();
      }
    };

    // The PA chime in public places, now and then.
    if (!sky && amb.crowd >= 0.4 && def.builder !== 'cell') tick('chime', 70, 180, () => this.cue('chime'));
    // A voice calling out somewhere in the crowd.
    if (amb.crowd * density > 0.2 && !sky) tick('voice', 3, 11 / Math.max(0.3, amb.crowd * density), () => this.#voice(rand(0.3, 1) * amb.crowd * density));
    // The cell: the vent grille rattles and the neighbours live through the walls.
    if (def.builder === 'cell') {
      tick('rattle', 6, 16, () => this.#rattle());
      tick('neighbour', 7, 18, () => this.#neighbour());
    }
    if (def.builder === 'station' || def.id === 'junction') tick('rush', 20, 40, () => this.#pass({ gain: 0.09, seconds: 3.2, pitch: rand(90, 140) }));
    if (def.builder === 'works' || def.id === 'vatWorks') tick('pump', 2.5, 6, () => this.#pump());
    if (def.builder === 'sump' || def.id === 'sump' || def.id === 'vatWorks') tick('steam', 5, 14, () => this.#steam());
    if (sky && this.#raining()) tick('drip', 0.05, 0.4, () => this.#drop());

    // The body: a cough when the lungs are bad, a heartbeat when health is very low.
    const sim = game.sim;
    if (sim && playing && !sim.ended) {
      const asleep = sim.busy?.activity === 'sleep';
      if (this.coughing && !asleep) tick('cough', 9, 24, () => this.cue('cough'));
      if (sim.needs.health < AUDIO.heartbeatBelowHealth) tick('heart', 0.85, 0.95, () => this.cue('heartbeat'));
    }
  }

  #footsteps() {
    const { game } = this;
    const p = game.player?.position;
    if (!p || game.mode !== 'playing') {
      this.lastStep = null;
      return;
    }
    if (!this.lastStep) {
      this.lastStep = { x: p.x, z: p.z };
      return;
    }
    const d = Math.hypot(p.x - this.lastStep.x, p.z - this.lastStep.z);
    this.lastStep.x = p.x;
    this.lastStep.z = p.z;
    if (d > 2) return; // a teleport, not a step
    this.stepDistance += d;
    const stride = game.player.activity === 'hurry' ? 0.95 : 0.72;
    if (this.stepDistance >= stride) {
      this.stepDistance = 0;
      this.cue('step');
    }
  }

  // --- Bus ---------------------------------------------------------------------------------------

  #listen() {
    const bus = this.game.bus;
    bus.on('place:entered', ({ def }) => {
      const wasQuiet = this.quietPlace;
      this.def = def ?? null;
      this.quietPlace = def?.lightSchedule === 'sky';
      this.setAmbience(def?.ambience ?? null);
      this.lastStep = null;
      // Coming down from the sky, the machine comes back up around you.
      if (wasQuiet && !this.quietPlace && this.ctx) this.bed.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
    });
    bus.on('phase', (info) => {
      // Only a real change from night: re-entering a place mid-morning re-announces the phase, not the dawn.
      if (info?.phase === 'rising' && this.lastPhase === 'dim' && this.def?.lightSchedule !== 'sky') this.#relayWave();
      this.lastPhase = info?.phase ?? null;
    });
    bus.on('ride:start', (e) => this.#startRide(e ?? {}));
    bus.on('ride:end', () => this.#stopRide());
    bus.on('game:ended', () => this.#stopRide(true)); // an ending mid-ride takes the ride's sound with it
    bus.on('ui:panel', () => this.cue('click'));
    bus.on('card:chosen', () => this.cue('click'));
    bus.on('sim:money', (e) => {
      if (!(e?.delta < 0)) return;
      // A purchase clinks unless the action already made its own sound (the coin down the well, say).
      const at = this.clock;
      setTimeout(() => {
        if (this.lastAnyCue < at) this.cue('buy');
      }, 0);
    });
    bus.on('sim:condition', (e) => {
      if (e?.phase === 'onset' && e.id === 'greyCough') this.cue('cough');
    });
    bus.on('sim:collapse', () => this.cue('collapse'));
    bus.on('sim:ending', () => this.cue('collapse'));
    bus.on('sim:shift', (e) => {
      if (e?.phase === 'start' || e?.phase === 'late') this.cue('punch');
      else if (e?.phase === 'end') this.cue('chime');
    });
    bus.on('sim:busy', (e) => {
      const id = e?.actionId ?? '';
      if (e?.phase === 'start' && /^(drink:tap|fill:flask|drink:meter)/.test(id)) this.cue('meter');
      if (e?.phase === 'done' && /^sleep/.test(id)) {
        const hour = ((this.game.sim?.t ?? 0) % 24 + 24) % 24;
        if (hour > 4 && hour < 7.5) this.cue('alarm');
      }
    });
    bus.on('sim:event', (e) => {
      if (e?.phase === 'announce' || e?.phase === 'start') this.cue('chime');
    });
    bus.on('sim:housing', (e) => {
      if (e?.status === 'notice' || e?.status === 'lockedOut') this.cue('door');
    });
    bus.on('sim:job', (e) => {
      if (e?.kind === 'hired' || e?.kind === 'promoted' || e?.kind === 'certificate') this.cue('chime');
    });
    // Every button in the HUD, menus and cards ticks softly.
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'click',
        (event) => {
          if (event.target?.closest?.('button, [role="button"], [data-choice], .menu li, .option')) this.cue('click');
        },
        true,
      );
    }
  }

  // --- Rides -------------------------------------------------------------------------------------

  #startRide({ mode, from, to }) {
    this.#stopRide(true);
    this.ride = { mode, from, to };
    if (!this.ctx || this.muted) return;
    if (mode === 'walk') return; // travel.js cues the door itself
    if (mode === 'habit') {
      this.#whoosh({ gain: 0.06, from: 300, to: 1400, seconds: 2.2 });
      return;
    }
    const seconds = TIME.rideSeconds?.[mode] ?? 12;
    if (mode === 'express') this.ride.nodes = this.#expressLoop(seconds);
    else if (mode === 'lift' || mode === 'freight') this.ride.nodes = this.#liftLoop(seconds, mode === 'freight');
  }

  #stopRide(immediate = false) {
    const ride = this.ride;
    this.ride = null;
    if (!ride?.nodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const { gain, sources = [], timers = [] } = ride.nodes;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, immediate ? 0.05 : 0.6);
    for (const s of sources) {
      try {
        s.stop(now + (immediate ? 0.3 : 3));
      } catch {
        // already stopped
      }
    }
    for (const id of timers) clearTimeout(id);
  }

  /** The express car: a rising whine, rumble, cross-corridors flashing past and one opposing car. */
  #expressLoop(seconds) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 1.5);
    gain.connect(this.out);
    const rumbleFilter = this.#filter('lowpass', 140, 0.8);
    const rumble = ctx.createGain();
    rumble.gain.value = 0.22;
    rumbleFilter.connect(rumble).connect(gain);
    const sources = [this.#loop(this.brown, rumbleFilter, {})];
    const hissFilter = this.#filter('bandpass', 1800, 0.7);
    const hiss = ctx.createGain();
    hiss.gain.setValueAtTime(0.005, now);
    hiss.gain.linearRampToValueAtTime(0.03, now + 4);
    hissFilter.connect(hiss).connect(gain);
    sources.push(this.#loop(this.white, hissFilter, {}));
    // The whine rises as the car comes up to 60 m/s, then holds with a slight wobble.
    const whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(140, now);
    whine.frequency.exponentialRampToValueAtTime(620, now + 4.5);
    const vib = ctx.createOscillator();
    vib.frequency.value = 0.7;
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 6;
    vib.connect(vibDepth).connect(whine.frequency);
    const whineFilter = this.#filter('lowpass', 1400, 2);
    const whineGain = ctx.createGain();
    whineGain.gain.setValueAtTime(0, now);
    whineGain.gain.linearRampToValueAtTime(0.022, now + 3);
    whine.connect(whineFilter).connect(whineGain).connect(gain);
    whine.start(now);
    vib.start(now);
    sources.push(whine, vib);
    // Arrival: the whine falls in the last few seconds.
    const end = now + Math.max(seconds - 3, 4);
    whine.frequency.setValueAtTime(620, end);
    whine.frequency.exponentialRampToValueAtTime(180, end + 3);
    // Cross-corridors every 3–5 s, and one opposing car with a proper Doppler whoosh.
    const timers = [];
    let at = rand(2.5, 4);
    while (at < seconds - 2) {
      const delay = at;
      timers.push(setTimeout(() => this.ride?.mode === 'express' && this.#whoosh({ gain: 0.07, from: 2400, to: 500, seconds: 0.7, pan: Math.random() < 0.5 ? -0.8 : 0.8 }), delay * 1000));
      at += rand(3, 5);
    }
    // The opposing car's pass is cued by the ride scene (audio.pass()) as the car on screen goes by.
    return { gain, sources, timers };
  }

  /** A gravitic lift: a hum that bends up with speed, holds, and bends down to the stop. */
  #liftLoop(seconds, freight) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.8);
    gain.connect(this.out);
    const lo = freight ? 48 : 70;
    const hi = freight ? 95 : 165;
    const accel = Math.min(2.5, seconds / 3);
    const cruiseEnd = now + Math.max(seconds - accel, accel + 0.5);
    const sources = [];
    const voices = freight ? [[1, 'sawtooth', 0.025], [2, 'sine', 0.03]] : [[1, 'sine', 0.06], [2, 'triangle', 0.018], [3.01, 'sine', 0.008]];
    const filter = this.#filter('lowpass', freight ? 500 : 900, 1);
    filter.connect(gain);
    for (const [mul, type, level] of voices) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(lo * mul, now);
      osc.frequency.linearRampToValueAtTime(hi * mul, now + accel);
      osc.frequency.setValueAtTime(hi * mul, cruiseEnd);
      osc.frequency.linearRampToValueAtTime(lo * mul, cruiseEnd + accel);
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(filter);
      osc.start(now);
      sources.push(osc);
    }
    // Air moving past the open disc, with the speed.
    const airFilter = this.#filter('bandpass', 600, 0.6);
    const air = ctx.createGain();
    air.gain.setValueAtTime(0.002, now);
    air.gain.linearRampToValueAtTime(freight ? 0.02 : 0.04, now + accel);
    air.gain.setValueAtTime(freight ? 0.02 : 0.04, cruiseEnd);
    air.gain.linearRampToValueAtTime(0.002, cruiseEnd + accel);
    airFilter.connect(air).connect(gain);
    sources.push(this.#loop(this.white, airFilter, {}));
    if (freight) {
      const timers = [1.2, 3.1, 5.6, 7.4].filter((s) => s < seconds).map((s) => setTimeout(() => this.ride && this.#clank(0.12), s * 1000));
      return { gain, sources, timers };
    }
    return { gain, sources, timers: [] };
  }

  // --- Building blocks ---------------------------------------------------------------------------

  /** A burst of filtered noise. */
  #burst({ type = 'bandpass', from = 1000, to = from, q = 1, gain = 0.2, attack = 0.004, length = 0.15, delay = 0, pan = 0, send = 0, buffer = null }) {
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = buffer ?? this.white;
    const filter = this.#filter(type, from, q);
    filter.frequency.setValueAtTime(from, at);
    if (to !== from) filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(length, attack + 0.01));
    let node = source.connect(filter).connect(env);
    if (pan) node = node.connect(this.#panner(pan));
    node.connect(this.out);
    if (send) this.#sendFrom(node, send);
    source.start(at, Math.random() * Math.max(0, source.buffer.duration - length - 0.1));
    source.stop(at + length + 0.05);
  }

  /** A pitched tone that can glide. */
  #tone({ wave = 'sine', from = 440, to = from, gain = 0.2, attack = 0.005, length = 0.3, delay = 0, pan = 0, send = 0, curve = 'exp' }) {
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) {
      if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + length);
      else osc.frequency.linearRampToValueAtTime(to, at + length);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(length, attack + 0.01));
    let node = osc.connect(env);
    if (pan) node = node.connect(this.#panner(pan));
    node.connect(this.out);
    if (send) this.#sendFrom(node, send);
    osc.start(at);
    osc.stop(at + length + 0.05);
    return osc;
  }

  #panner(pan) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    return p;
  }

  #sendFrom(node, level) {
    const g = this.ctx.createGain();
    g.gain.value = level;
    node.connect(g).connect(this.send);
  }

  /** A vowel: a buzzy source through two formant filters (the PA's syllables, a distant call). */
  #vowel({ pitch = 140, f1 = 600, f2 = 1300, gain = 0.05, length = 0.18, delay = 0, pan = 0, send = 0.4, glide = 0.9, band = null }) {
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch, at);
    osc.frequency.linearRampToValueAtTime(pitch * glide, at + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.03);
    env.gain.setValueAtTime(gain, at + length * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    const sum = ctx.createGain();
    for (const [hz, q, level] of [[f1, 6, 1], [f2, 8, 0.6]]) {
      const f = this.#filter('bandpass', hz, q);
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(f).connect(g).connect(sum);
    }
    let node = sum.connect(env);
    if (band) node = node.connect(this.#filter('bandpass', band, 0.8)); // a tinny PA horn
    if (pan) node = node.connect(this.#panner(pan));
    node.connect(this.out);
    if (send) this.#sendFrom(node, send);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  #whoosh({ gain = 0.1, from = 400, to = 1600, seconds = 1.2, pan = 0, delay = 0 }) {
    const ctx = this.ctx;
    const at = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.white;
    const filter = this.#filter('bandpass', from, 1.4);
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.5);
    filter.frequency.exponentialRampToValueAtTime(from, at + seconds);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain, at + seconds * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    const p = this.ctx.createStereoPanner();
    p.pan.setValueAtTime(-pan, at);
    p.pan.linearRampToValueAtTime(pan, at + seconds);
    source.connect(filter).connect(env).connect(p).connect(this.out);
    source.start(at, Math.random() * 1.5);
    source.stop(at + seconds + 0.05);
  }

  /** Something big going by: noise swelling and a tone that drops in pitch as it passes (Doppler). */
  #pass({ gain = 0.12, seconds = 2.5, pitch = 200 }) {
    const ctx = this.ctx;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.#whoosh({ gain, from: 300, to: 1800, seconds, pan: side * 0.9 });
    this.#burst({ type: 'lowpass', from: 120, to: 160, gain: gain * 1.2, attack: seconds * 0.45, length: seconds, buffer: this.brown });
    const at = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * 1.12, at);
    osc.frequency.setValueAtTime(pitch * 1.12, at + seconds * 0.42);
    osc.frequency.linearRampToValueAtTime(pitch * 0.82, at + seconds * 0.6);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(gain * 0.12, at + seconds * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(-side * 0.9, at);
    p.pan.linearRampToValueAtTime(side * 0.9, at + seconds);
    osc.connect(this.#filter('lowpass', 900, 0.7)).connect(env).connect(p).connect(this.out);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  #clank(gain = 0.1, delay = 0) {
    this.#tone({ wave: 'triangle', from: 180, to: 120, gain, length: 0.25, delay, send: 0.6 });
    this.#tone({ from: 1130, to: 1100, gain: gain * 0.3, length: 0.6, delay, send: 0.8 });
    this.#burst({ from: 2500, gain: gain * 0.6, length: 0.04, delay });
  }

  /** The relay clack at `rising`: strips switching on in a wave that runs away from you at 120 m/s. */
  #relayWave() {
    if (!this.ctx || this.muted) return;
    const spacing = 16; // metres between relays, as heard
    const step = spacing / 120;
    const count = 26;
    const side = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < count; i++) {
      const k = i / count;
      const delay = i * step + rand(0, 0.01);
      const gain = 0.11 * Math.pow(0.88, i);
      this.#burst({ type: 'highpass', from: lerp(3200, 900, k), gain, length: 0.018, delay, pan: side * lerp(0.2, 0.9, k), send: lerp(0.2, 1, k) });
      this.#tone({ from: 95, to: 60, gain: gain * 0.8, length: 0.05, delay, send: lerp(0.1, 0.8, k) });
    }
  }

  #voice(level = 0.5) {
    const pitch = rand(110, 230);
    const syllables = Math.floor(rand(2, 5));
    const pan = rand(-0.9, 0.9);
    for (let i = 0; i < syllables; i++) {
      this.#vowel({ pitch: pitch * rand(0.95, 1.1), f1: rand(400, 800), f2: rand(1000, 2200), gain: 0.018 * level, length: rand(0.12, 0.28), delay: i * rand(0.18, 0.3), pan, send: 0.9, glide: rand(0.85, 1.05) });
    }
  }

  #rattle() {
    const n = Math.floor(rand(3, 9));
    for (let i = 0; i < n; i++) this.#burst({ from: rand(1800, 3200), q: 6, gain: rand(0.015, 0.035), length: 0.025, delay: i * rand(0.04, 0.07), pan: 0.5 });
  }

  /** Through the wall: a muffled voice, a thump, someone's own vent. */
  #neighbour() {
    const pan = Math.random() < 0.5 ? -0.8 : 0.8;
    if (Math.random() < 0.5) {
      const pitch = rand(100, 190);
      for (let i = 0; i < Math.floor(rand(3, 7)); i++) {
        this.#vowel({ pitch, f1: rand(300, 500), f2: rand(700, 1000), gain: 0.03, length: rand(0.15, 0.3), delay: i * rand(0.2, 0.35), pan, send: 0, band: 380 });
      }
    } else {
      this.#tone({ from: 70, to: 45, gain: 0.08, length: 0.15, pan });
      if (Math.random() < 0.5) this.#tone({ from: 66, to: 44, gain: 0.05, length: 0.15, delay: 0.3, pan });
    }
  }

  #pump() {
    this.#tone({ from: 58, to: 40, gain: 0.07, length: 0.35, send: 0.5 });
    this.#burst({ type: 'lowpass', from: 500, to: 200, gain: 0.03, attack: 0.05, length: 0.5, delay: 0.1, send: 0.5 });
  }

  #steam() {
    this.#burst({ type: 'highpass', from: 2500, to: 4200, gain: rand(0.015, 0.04), attack: 0.08, length: rand(0.8, 2), pan: rand(-0.8, 0.8), send: 0.6 });
  }

  #drop() {
    this.#tone({ from: rand(2500, 5200), to: rand(1500, 2500), gain: rand(0.004, 0.012), length: 0.03, pan: rand(-1, 1) });
  }

  // --- The cues ----------------------------------------------------------------------------------

  #cues = {
    click: () => this.#burst({ from: 2600, q: 3, gain: 0.03, length: 0.02 }),

    step: () => {
      const metal = METAL_FLOORS.has(this.def?.builder);
      const g = this.game.player?.activity === 'hurry' ? 0.05 : 0.032;
      if (metal) {
        this.#burst({ from: rand(1400, 1900), q: 4, gain: g * 0.8, length: 0.05 });
        this.#tone({ wave: 'triangle', from: rand(380, 460), gain: g * 0.18, length: 0.08 });
      } else {
        this.#burst({ type: 'lowpass', from: rand(500, 700), to: 180, gain: g * 1.4, length: 0.07 });
      }
    },

    // The PA: a two-tone chime, then a sentence nobody can make out.
    chime: () => {
      const pan = rand(-0.5, 0.5);
      for (const [hz, delay] of [[659.3, 0], [523.3, 0.42]]) {
        this.#tone({ from: hz, gain: 0.05, length: 1.6, delay, pan, send: 1 });
        this.#tone({ from: hz * 2.01, gain: 0.012, length: 0.9, delay, pan, send: 1 });
      }
      const pitch = rand(120, 170);
      const n = Math.floor(rand(6, 12));
      let at = 1.3;
      for (let i = 0; i < n; i++) {
        const length = rand(0.1, 0.24);
        this.#vowel({ pitch: pitch * rand(0.92, 1.12), f1: rand(350, 850), f2: rand(900, 2300), gain: 0.03, length, delay: at, pan, send: 1.2, band: 1500 });
        at += length + (Math.random() < 0.2 ? rand(0.15, 0.3) : rand(0.01, 0.05));
      }
    },

    clack: () => {
      this.#burst({ type: 'highpass', from: 3000, gain: 0.12, length: 0.02, send: 0.3 });
      this.#tone({ from: 95, to: 60, gain: 0.1, length: 0.05, send: 0.3 });
    },

    punch: () => {
      this.#burst({ type: 'highpass', from: 2600, gain: 0.12, length: 0.03 });
      this.#tone({ from: 110, to: 70, gain: 0.12, length: 0.08 });
      this.#tone({ from: 1568, gain: 0.03, length: 0.7, delay: 0.06, send: 0.6 });
    },

    // The coin off the railing: it rings against the galleries all the way down and never lands.
    coin: () => {
      let at = 0;
      let gap = 0.32;
      let i = 0;
      while (at < AUDIO.coinSeconds) {
        const k = at / AUDIO.coinSeconds;
        const gain = 0.07 * Math.pow(1 - k, 1.6) + 0.002;
        const pan = Math.sin(i * 1.7) * lerp(0.2, 0.7, k);
        for (const [hz, level] of [[2350, 1], [3870, 0.6], [5410, 0.35]]) {
          this.#tone({ from: hz * rand(0.99, 1.01), gain: gain * level, length: lerp(0.35, 0.8, k), delay: at, pan, send: lerp(0.3, 1.4, k) });
        }
        at += gap * rand(0.7, 1.4);
        gap = lerp(0.32, 0.55, k);
        i++;
      }
    },

    // The tap meter clicking off decilitres, and the water.
    meter: () => {
      for (let i = 0; i < 9; i++) this.#burst({ from: 3200, q: 8, gain: 0.03, length: 0.015, delay: i * 0.125 });
      this.#burst({ type: 'bandpass', from: 450, to: 900, q: 2, gain: 0.04, attack: 0.15, length: 1.3, delay: 0.1, send: 0.3 });
    },

    cough: () => {
      const n = Math.random() < 0.5 ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const delay = i * rand(0.24, 0.34);
        this.#burst({ type: 'bandpass', from: rand(500, 800), to: 300, q: 1.2, gain: 0.09, attack: 0.008, length: 0.2, delay, send: 0.3 });
        this.#vowel({ pitch: rand(110, 140), f1: 480, f2: 1100, gain: 0.03, length: 0.12, delay, send: 0.2, glide: 0.8 });
      }
    },

    buy: () => {
      this.#burst({ from: 2800, q: 5, gain: 0.04, length: 0.02 });
      this.#burst({ from: 3300, q: 5, gain: 0.03, length: 0.02, delay: 0.07 });
      this.#tone({ from: 1760, gain: 0.02, length: 0.25, delay: 0.1, send: 0.3 });
      this.#tone({ from: 2637, gain: 0.014, length: 0.35, delay: 0.17, send: 0.3 });
    },

    door: () => {
      this.#burst({ type: 'highpass', from: 1800, to: 900, gain: 0.05, attack: 0.02, length: 0.45, send: 0.3 });
      this.#tone({ from: 75, to: 50, gain: 0.14, length: 0.18, delay: 0.38, send: 0.4 });
      this.#burst({ from: 2200, q: 4, gain: 0.04, length: 0.03, delay: 0.42 });
    },

    lift: () => {
      this.#tone({ from: 70, to: 170, gain: 0.05, attack: 0.5, length: 2.2, curve: 'lin' });
      this.#tone({ from: 140, to: 340, gain: 0.015, attack: 0.5, length: 2.2, curve: 'lin' });
    },

    express: () => {
      this.#tone({ wave: 'sawtooth', from: 160, to: 640, gain: 0.02, attack: 0.6, length: 2.6 });
      this.#pass({ gain: 0.15, seconds: 1.8, pitch: 300 });
    },

    alarm: () => {
      for (let g = 0; g < 3; g++) {
        for (let b = 0; b < 2; b++) this.#tone({ wave: 'square', from: 880, gain: 0.025, length: 0.11, delay: g * 0.7 + b * 0.18 });
      }
    },

    cardIn: () => {
      this.#burst({ type: 'bandpass', from: 1200, to: 2400, q: 0.8, gain: 0.02, attack: 0.03, length: 0.2 });
      this.#tone({ from: 392, gain: 0.025, attack: 0.02, length: 0.6, delay: 0.05, send: 0.4 });
      this.#tone({ from: 587.3, gain: 0.018, attack: 0.02, length: 0.8, delay: 0.14, send: 0.4 });
    },

    heartbeat: () => {
      this.#tone({ from: 62, to: 38, gain: 0.16, length: 0.13 });
      this.#tone({ from: 55, to: 36, gain: 0.1, length: 0.12, delay: 0.2 });
    },

    // Collapse: the world closes to a heartbeat, slowing, and a long fall.
    collapse: () => {
      this.muffle.until = this.clock + 4.5;
      this.#tone({ wave: 'sawtooth', from: 220, to: 40, gain: 0.03, attack: 0.1, length: 3.5 });
      this.#burst({ type: 'lowpass', from: 400, to: 60, gain: 0.12, attack: 0.3, length: 3, buffer: this.brown });
      [0, 0.9, 2.0, 3.4].forEach((delay, i) => {
        this.#tone({ from: 60, to: 38, gain: 0.18 * (1 - i * 0.15), length: 0.14, delay });
        this.#tone({ from: 54, to: 36, gain: 0.1 * (1 - i * 0.15), length: 0.12, delay: delay + 0.22 });
      });
    },
  };
}
