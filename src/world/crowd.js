// Owner: P6 — the crowds (§8.1, §7.4.4). Near: one InstancedMesh of low-poly people walking the place's lanes
// (flow, queue, loiter), parting around the player and keeping their distance when the player coughs or smells.
// Far: thousands of GPU-only points drifting along view.farLanes. Plus the ambient vignettes: barks in the log.
import * as THREE from 'three';
import { CROWD, RENDER } from '../config.js';
import { clamp, lerp, angleDelta } from '../core/math.js';
import { makeRng, seedFrom } from '../core/rng.js';
import { isOpen, select } from '../sim/index.js';
import { palette as paletteOf } from './kit/materials.js';
import { createCrowdMaterial, crowdInstancedGeometry, paintCrowdInstance, CROWD_POSE } from './human.js';

const BUILDER_PALETTE = {
  cell: 'ostrevane', well: 'ostrevane', corridor: 'ostrevane', hall: 'clinic', plaza: 'ostrevane', works: 'works',
  terraces: 'terraces', sump: 'sump', overlook: 'overlook', upperside: 'overlook', station: 'ostrevane',
};

const QUEUE_SPACING = 0.72; // metres between people in a line
const STRIDE = 4.3; // walk-cycle radians per metre walked
const FAR_LANES_MAX = 24;

// --- Lane geometry ----------------------------------------------------------------------------------

/** Cumulative lengths of a polyline lane, so agents can be placed by distance along it. */
export function measure(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    lengths.push(lengths[i - 1] + Math.hypot(bx - ax, bz - az));
  }
  return lengths;
}

/** The point `s` metres along a polyline: writes { x, z, heading } (heading of travel toward the far end). */
export function pointAt(points, lengths, s, out = { x: 0, z: 0, heading: 0 }) {
  if (points.length === 1) {
    out.x = points[0][0];
    out.z = points[0][1];
    out.heading = 0;
    return out;
  }
  const total = lengths[lengths.length - 1];
  const d = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < lengths.length - 1 && lengths[i] < d) i++;
  const [ax, az] = points[i - 1];
  const [bx, bz] = points[i];
  const span = lengths[i] - lengths[i - 1] || 1;
  const f = (d - lengths[i - 1]) / span;
  out.x = ax + (bx - ax) * f;
  out.z = az + (bz - az) * f;
  out.heading = Math.atan2(bx - ax, bz - az);
  return out;
}

/** The slot positions of a queue lane: slot 0 at points[0] (the counter), the rest stepping back along it. */
export function queueSlots(lane) {
  const total = lane.lengths[lane.lengths.length - 1];
  const count = Math.max(1, lane.slots ?? Math.floor(total / QUEUE_SPACING) + 1);
  const spacing = lane.spacing ?? (count > 1 ? Math.min(QUEUE_SPACING * 1.3, total / (count - 1)) : QUEUE_SPACING);
  const out = [];
  const at = { x: 0, z: 0, heading: 0 };
  for (let i = 0; i < count; i++) {
    pointAt(lane.points, lane.lengths, i * spacing, at);
    // Each person faces the one ahead (toward the counter): against the direction of travel along the lane.
    out.push({ x: at.x, z: at.z, heading: at.heading + Math.PI });
  }
  if (out.length > 1) out[0].heading = out[1].heading;
  return out;
}

/** How full a queue at `hotspot` is at time t: 0 shut … 1 the morning rush. Lines form before opening. */
export function queueFill(hotspot, t, schedule, density) {
  const base = clamp(0.15 + density * 0.85);
  if (!hotspot?.hours && !hotspot?.days) return base;
  if (isOpen({ hours: hotspot.hours, days: hotspot.days }, t, schedule)) return base;
  // An hour and a half before it opens, the line starts anyway.
  if (hotspot.hours && isOpen({ hours: hotspot.hours, days: hotspot.days }, t + 1.5, schedule)) return base * 0.6;
  return 0;
}

// --- Ambient vignettes (§8.1): short barks, text only, from loiter spots and stalls -----------------------

export const BARKS = {
  common: [
    'Two people argue softly about whose turn it was. Neither of them is angry about the turn.',
    'Someone hums the ration-hour jingle without knowing they are doing it.',
    'A man checks the same pocket three times and finds the same thing in it.',
    'A child counts the ceiling strips out loud and loses count at forty.',
    'Somebody laughs at the far end of a conversation you will never hear the start of.',
    'A woman tells a stranger the time without being asked. The stranger thanks her.',
  ],
  tallowRow: [
    'A vendor calls the price of cakes, then calls it again a tenth lower.',
    'Two neighbours compare cartridge hours like other people compare weather.',
    'Someone on the slidewalk reads a letter, smiles at it, and folds it very small.',
    'A man with a bundle of mended tunics calls out cell numbers, looking for their owners.',
    'Somebody has chalked a tally of days on the tap gallery wall. Somebody else has added a flower.',
    'Three old men on a bench agree that the air was better on −58, in their day.',
    'A courier jogs past with a sealed tube, saying "sorry, sorry, sorry" to everyone.',
    'A girl sells paper birds folded from old ration slips. Nobody buys one; several people stop to look.',
    'Someone asks if the wash-hall is still taking tokens. It has not taken tokens in eleven years.',
  ],
  hive: [
    'A door on the far side of the ring opens and a radio spills a song across the well.',
    'Someone leans on the railing, eating, watching the lift discs as if they were fish.',
    'A neighbour beats a blanket over the railing. The dust drifts down ten levels.',
    'Two children drop a paper streamer into the well and argue about where it will land.',
    'A woman knocks on a door and says, "It is only me," and the door opens at once.',
    'Somebody is singing in a cell, badly, with total commitment.',
    'An old man sweeps his own stretch of gallery, exactly to the seam and no further.',
  ],
  junction: [
    'The PA chimes and says something with the shape of a platform number.',
    'A porter with a cart of crates threads the crowd without touching anyone.',
    'Someone runs for the express, misses it, and laughs at themselves.',
    'Two clerks in collar suits compare their permit stamps, a little proudly.',
    'A family checks the board for a stop four hundred kilometres away, and goes quiet.',
    'A busker plays a tin whistle, very fast, to people who are all very fast.',
    'A kiosk boy shouts "Paste, water, cartridges" as one word.',
    'Somebody has fallen asleep standing up, against a pillar, perfectly balanced.',
  ],
  works: [
    'A tender raps a gauge with a knuckle, the way everyone here does, and the needle settles.',
    'Somebody is telling the story of the vat that went sour in the year of the long cough. Again.',
    'Two tenders share one cup of slop with two spoons.',
    'A valve sighs. Three people look up, then down again.',
    'The canteen counter woman calls everyone "love", including the foreman.',
  ],
  plaza: [
    'A man rehearses his interview answers under his breath on a bench.',
    'A messenger reads out a name from a list. Nobody answers to it.',
    'Two retired clerks feed crumbs to nothing in particular, out of habit.',
    'Someone has brought a little potted fern out to sit with them in the good air.',
    'A queue forms in front of the wrong door, politely, and stays there.',
  ],
  hall: [
    'Someone in the waiting row passes round a packet of throat sweets.',
    'A child asks how many people are ahead. Her father says "a few", which is a lie and a kindness.',
    'A man practises describing his symptoms in fewer words.',
    'The number board clicks. Fifty people look up at once, and forty-nine look down.',
    'An orderly hums while she mops. It is the only unhurried thing in the room.',
  ],
  terraces: [
    'A grower holds a leaf up to the grow light and frowns at it like a ledger.',
    'Somebody has fallen asleep on the breathing bench with a smile on.',
    'Two old women argue the price of greens as a form of affection.',
    'A child presses her face to the rack glass, counting tomatoes.',
  ],
  sump: [
    'A crewman taps the duct wall twice for luck before he climbs.',
    'Someone shouts a number down the trench and someone shouts it back.',
    'The heat makes the far end of the catwalk swim like water.',
  ],
  kessendine: [
    'A clerk straightens another clerk\'s collar without breaking stride.',
    'Somebody reads a ledger on the move and does not bump into anyone. It looks practised.',
    'Two residents discuss a plant box as if it were a mutual friend.',
    'Someone at the mirror straightens a collar that was already straight.',
    'The inspector says "Next" in exactly the same voice every time. It is almost restful.',
    'A woman counts out her permit money in tenths, twice, before she joins the line.',
  ],
  overlook: [
    'Nobody here talks above a murmur. It is not a rule. It just happens.',
    'A man holds his son up to the glass and says nothing at all.',
    'Someone is crying very quietly, and is fine.',
  ],
};

// Lines about one stall, said near it and only while it is open (a shut counter has no queue to lean into).
export const STALL_BARKS = {
  teaKiosk: ['A tea kiosk keeper polishes the same cup, slowly, waiting for the rush.'],
  laundryDrop: ['A man collects a suit in paper from the laundry and carries it flat, like a tray.'],
  steamCounter: ['Steam rolls off the dumpling baskets and the queue leans into it.'],
};

const BARK_SET = { corridor: 'tallowRow', well: 'hive', station: 'junction', works: 'works', plaza: 'plaza', hall: 'hall', terraces: 'terraces', sump: 'sump', overlook: 'overlook' };
const BARK_PLACE = { infirmary: 'hall', vatWorks: 'works', exchange: 'plaza', kessGate: 'kessendine', kessendine: 'kessendine', lanternGallery: 'hive', junction: 'junction' };

// --- Near crowd -------------------------------------------------------------------------------------------

/**
 * The crowd (§8.1). One InstancedMesh (≤ CROWD.maxNear people) moved on the CPU along the place's lanes,
 * limbs swung in the shader; plus a FarCrowd of points along view.farLanes. Main calls setView() when a place
 * is built and update() each frame.
 *
 * Lane conventions (builders):
 *   flow   { points: polyline, width, weight }                 people walk both ways, respawning at the ends
 *   queue  { id: hotspotId, points: [counter, …back], slots? }  a line that shuffles forward; the player's queue
 *                                                               skip slots them in at the back
 *   loiter { points, pose?: 'sit'|'stand'|'lean', heading? }    idle or seated figures spread along the points
 *   farLanes [{ from, to, width, count, speed?, oneWay? }]       speed in m/s (belts), oneWay = all one direction
 */
const CAMERA_CLEAR = 1.4; // metres kept clear around a low camera
const BODY_CLEAR = 0.6; // nobody ever stands nearer than this to the player's centre (bodies would overlap)
const PERSONAL = 0.52; // two people's centres are kept at least this far apart
const SIGHT_CLEAR = 0.55; // half-width kept clear between the camera and the player

export class Crowd {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'crowd';
    this.max = CROWD.maxNear;
    this.material = createCrowdMaterial();
    this.mesh = new THREE.InstancedMesh(crowdInstancedGeometry(this.max), this.material, this.max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'nearCrowd';
    this.mesh.setColorAt(0, new THREE.Color('#888888')); // allocates instanceColor
    this.group.add(this.mesh);
    this.far = new FarCrowd();
    this.group.add(this.far.points);

    this.agents = [];
    this.lanes = [];
    this.flowLanes = [];
    this.queues = [];
    this.loiters = [];
    this.view = null;
    this.def = null;
    this.palette = paletteOf('ostrevane');
    this.dummy = new THREE.Object3D();
    this.queueSlots = {}; // laneId → slot the player occupies (occupyQueue)
    this.playerQueue = null; // { queue, startH, untilH, slot0, slot, pos }
    this.speedMul = 1; // what the crowd does to the player's walking pace here (×0.7 in a dense lane)
    this.nearCount = 0; // agents within 2 m of the player
    this.avoiding = false; // the player is coughing or filthy: people keep their distance
    this.rng = makeRng(1);
    this.serial = 0;
    this.time = 0;
    this.lastT = null;
    this.vignettes = [];
    this.barkCooldown = 0;
    this.effectsAt = 0;
    this.toldDistance = -1;

    game.bus?.on('skip:start', (e) => this.#onSkipStart(e));
    game.bus?.on('skip:end', () => this.#releasePlayer());
    game.bus?.on('place:leaving', () => this.#releasePlayer());
  }

  /** Called by placeManager after a place is built (and with an empty view when one is disposed). */
  setView(view, def) {
    this.view = view;
    this.def = def;
    this.playerQueue = null;
    this.queueSlots = {};
    this.agents = [];
    this.mesh.count = 0;
    this.rng = makeRng(seedFrom(`crowd:${def?.id ?? 'none'}`));
    this.palette = paletteOf(def?.sector === 'kessendine' ? 'kessendine' : def?.params?.variant === 'lantern' ? 'lantern' : def?.params?.palette ?? BUILDER_PALETTE[def?.builder] ?? 'ostrevane');
    const lanes = (view?.lanes ?? []).filter((lane) => lane?.points?.length >= 1).map((lane) => ({ ...lane, lengths: measure(lane.points) }));
    for (const lane of lanes) lane.total = lane.lengths[lane.lengths.length - 1];
    this.flowLanes = lanes.filter((l) => l.kind === 'flow' && l.points.length >= 2 && l.total > 1);
    this.queues = lanes.filter((l) => l.kind === 'queue' && l.points.length >= 2).map((lane) => ({
      lane, slots: queueSlots(lane), line: [], minutes: 0, hotspot: def?.hotspots?.find((h) => h.id === lane.id) ?? null,
    }));
    this.loiters = lanes.filter((l) => l.kind === 'loiter').map((lane) => ({ lane, spots: loiterSpots(lane, this.rng, view?.walk) }));
    this.lanes = lanes;
    this.lastT = null;
    this.far.setLanes(view?.farLanes ?? [], def, this.palette);
    this.#setupVignettes();
    if (this.group.parent !== this.game.scene) this.game.scene.add(this.group);
    this.prewarm = true;
  }

  // --- Targets -----------------------------------------------------------------------------------

  get cap() {
    return Math.min(this.max, CROWD.maxNear * (this.quality === 'low' ? RENDER.lowQualityMul : 1));
  }

  get quality() {
    return this.game.quality ?? RENDER.quality;
  }

  /** Event multipliers on how many people are about and how fast they go. */
  eventMods(t) {
    const active = this.game.sim?.world?.active ?? [];
    let count = 1;
    let speed = 1;
    for (const e of active) {
      if (e.id === 'nameDay') count *= 1.25;
      if (e.id === 'powerDip') speed *= 0.65;
      if (e.id === 'census') {
        const h = ((t % 24) + 24) % 24;
        if (h >= 19.5 && h < 22) count *= 0.45; // everyone is home to be counted
      }
      if (e.id === 'shiftCancelled' && this.def?.id === 'vatWorks') count *= 0.25;
    }
    return { count, speed };
  }

  /** How many walkers this place wants right now. */
  target(density, t = 0) {
    if (!this.lanes.length) return 0;
    const crowd = this.def?.crowd ?? {};
    const peak = crowd.peak ?? 0;
    if (peak <= 0) return 0;
    const mods = this.eventMods(t);
    const want = Math.max(crowd.night ?? 0, peak * density * mods.count);
    return Math.round(Math.min(want, this.cap));
  }

  // --- Agents ------------------------------------------------------------------------------------

  #newAgent(kind, lane) {
    const seed = this.rng();
    const agent = {
      id: this.serial++, kind, lane, seed, s: 0, dir: 1, side: 0, dodge: 0, speed: 1.05 + this.rng() * 0.55,
      x: 0, z: 0, heading: 0, phase: this.rng() * 6.28, amp: 0, pose: CROWD_POSE.walk, slot: -1, spot: null,
      tx: 0, tz: 0, theading: 0, leaving: false, push: [0, 0],
    };
    const index = this.agents.length;
    this.agents.push(agent);
    paintCrowdInstance(this.mesh, index, `${this.def?.id}:${agent.id}`, this.palette);
    this.#colorsDirty = true;
    return agent;
  }

  #colorsDirty = false;

  #removeAt(index) {
    const last = this.agents.length - 1;
    if (index !== last) {
      const moved = this.agents[last];
      this.agents[index] = moved;
      paintCrowdInstance(this.mesh, index, `${this.def?.id}:${moved.id}`, this.palette);
      this.#colorsDirty = true;
    }
    this.agents.pop();
  }

  #spawnFlow(atEnds) {
    const lane = pickWeighted(this.flowLanes, (l) => (l.weight ?? 1) * Math.max(4, l.total), this.rng);
    if (!lane) return null;
    const agent = this.#newAgent('flow', lane);
    agent.dir = this.rng() < 0.5 ? 1 : -1;
    if (lane.oneWay) agent.dir = 1;
    const width = lane.width ?? 3;
    agent.side = (this.rng() - 0.5) * width * 0.85;
    // Keep to the right, loosely: people going one way drift to one side.
    agent.side = agent.side * 0.7 + agent.dir * width * 0.12;
    agent.s = atEnds ? (agent.dir > 0 ? 0 : lane.total) : this.rng() * lane.total;
    return agent;
  }

  #fillQueue(q, want) {
    // Remove from the back first (people giving up) and join at the back.
    while (q.line.filter((a) => a !== 'player').length > want) {
      const index = q.line.findLastIndex((a) => a !== 'player');
      const agent = q.line[index];
      q.line.splice(index, 1);
      this.#removeAt(this.agents.indexOf(agent));
    }
    while (q.line.filter((a) => a !== 'player').length < want && q.line.length < q.slots.length) {
      const agent = this.#newAgent('queue', q.lane);
      agent.pose = CROWD_POSE.hold;
      const slot = q.slots[q.line.length];
      agent.x = slot.x - Math.sin(slot.heading) * 1.5;
      agent.z = slot.z - Math.cos(slot.heading) * 1.5;
      if (this.prewarm) {
        agent.x = slot.x;
        agent.z = slot.z;
      }
      agent.heading = slot.heading;
      q.line.push(agent);
    }
  }

  #serveHead(q) {
    const head = q.line[0];
    if (!head || head === 'player') return false;
    q.line.shift();
    // The served person walks off sideways and fades into the flow.
    head.kind = 'leaving';
    head.leaving = true;
    const out = q.slots[0];
    const turn = out.heading + (this.rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
    head.tx = out.x + Math.sin(turn) * 6;
    head.tz = out.z + Math.cos(turn) * 6;
    head.life = 5;
    return true;
  }

  #setupVignettes() {
    this.vignettes = [];
    const def = this.def;
    if (!def || !this.view?.anchors || (def.crowd?.peak ?? 0) <= 0) return;
    const general = [...new Set([...(BARKS[def.id] ?? BARKS[BARK_PLACE[def.id]] ?? BARKS[BARK_SET[def.builder]] ?? []), ...BARKS.common])];
    const pool = general.map((text) => ({ text, hotspot: null }));
    const spots = [];
    for (const { spots: list } of this.loiters) for (const s of list) spots.push({ x: s.x, z: s.z });
    for (const h of def.hotspots ?? []) {
      const a = this.view.anchors[h.id];
      if (!a) continue;
      spots.push({ x: a.x, z: a.z });
      for (const text of STALL_BARKS[h.id] ?? []) pool.push({ text, hotspot: h, x: a.x, z: a.z });
    }
    const [lo, hi] = CROWD.vignettes;
    const n = Math.min(spots.length, pool.length, lo + Math.floor(this.rng() * (hi - lo + 1)));
    const lines = shuffle(pool, this.rng).slice(0, n);
    const places = shuffle(spots, this.rng);
    // A stall's own line is said at that stall; the rest at a loiter spot or a counter.
    this.vignettes = lines.map((line) => ({
      ...(line.hotspot ? { x: line.x, z: line.z } : places.pop()), text: line.text, hotspot: line.hotspot, said: false,
    }));
  }

  // --- The player in a queue -----------------------------------------------------------------------

  #onSkipStart() {
    const busy = this.game.sim?.busy;
    if (!busy || busy.activity !== 'queue') return;
    const laneId = busy.ctx?.hotspotId ?? busy.ctx?.arg;
    const q = this.queues.find((item) => item.lane.id === laneId);
    if (!q) return;
    this.#enterQueue(q, null, busy.startH, busy.untilH);
  }

  #enterQueue(q, slot, startH, untilH) {
    this.#releasePlayer();
    const t = this.game.sim?.t ?? 0;
    // Make sure there is a line ahead to stand behind.
    const ahead = slot ?? clamp(q.line.length, Math.min(3, q.slots.length - 1), q.slots.length - 1);
    this.#fillQueue(q, ahead);
    for (const extra of q.line.slice(ahead)) {
      if (extra === 'player') continue;
      // Those behind you wander off for now; others will join behind.
      extra.kind = 'leaving';
      extra.tx = extra.x - Math.sin(extra.heading) * 5;
      extra.tz = extra.z - Math.cos(extra.heading) * 5;
      extra.life = 4;
      extra.pose = CROWD_POSE.walk;
    }
    q.line = q.line.slice(0, ahead);
    q.line.push('player');
    this.playerQueue = { queue: q, startH: startH ?? t, untilH: untilH ?? t + 0.5, slot0: q.line.length - 1, fixed: slot != null };
    const at = q.slots[q.line.length - 1];
    this.playerQueue.pos = { x: at.x, z: at.z, heading: at.heading };
    this.#posePlayer();
  }

  #releasePlayer() {
    const pq = this.playerQueue;
    if (!pq) return;
    pq.queue.line = pq.queue.line.filter((a) => a !== 'player');
    this.playerQueue = null;
  }

  #posePlayer() {
    const pq = this.playerQueue;
    if (!pq) return;
    const player = this.game.player;
    const { pos } = pq;
    player?.setPose?.('queue', { x: pos.x, y: this.view?.walk?.floorY ?? 0, z: pos.z, heading: pos.heading });
  }

  /** Put the player into a queue lane's slot (null releases). The queue skip does this on its own. */
  occupyQueue(laneId, slot) {
    this.queueSlots[laneId] = slot;
    if (slot == null) {
      if (this.playerQueue?.queue.lane.id === laneId) this.#releasePlayer();
      return;
    }
    const q = this.queues.find((item) => item.lane.id === laneId);
    if (q) this.#enterQueue(q, Math.min(slot, q.slots.length - 1), null, null);
  }

  /** Walking-pace multiplier the crowd puts on someone at (x, z): ×0.7 in a dense lane (§8.1). */
  slowAt(x, z) {
    let n = 0;
    for (const a of this.agents) if (a.kind === 'flow' && Math.abs(a.x - x) < 2 && Math.abs(a.z - z) < 2 && Math.hypot(a.x - x, a.z - z) < 2) n++;
    return n >= 3 ? CROWD.denseSlowMul : 1;
  }

  /** How hard the crowd drags at (x, z), 0 … 1, for the player's smoothing (1 = the full ×0.7 of a dense lane). */
  dragAt(x, z) {
    if (!this.view) return 0;
    return this.slowAt(x, z) < 1 ? 1 : 0;
  }

  // --- Per frame -----------------------------------------------------------------------------------

  update(dt, t, density = 0.5) {
    if (!this.view) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    this.material.userData.uniforms.uTime.value = this.time;
    const gameDt = this.lastT == null ? 0 : Math.max(0, t - this.lastT);
    this.lastT = t;
    const mods = this.eventMods(t);
    this.#readPlayer(dt);

    // How many of each kind.
    const total = this.target(density, t);
    const schedule = this.def?.lightSchedule ?? 'ostrevane';
    let queued = 0;
    for (const q of this.queues) {
      const playerIn = this.playerQueue?.queue === q;
      const fill = queueFill(q.hotspot, t, schedule, density);
      const want = playerIn ? q.line.filter((a) => a !== 'player').length : Math.round(q.slots.length * fill * Math.min(1, (this.def?.crowd?.peak ?? 0) / 40 + 0.4));
      if (!playerIn && (this.prewarm || Math.abs(q.line.length - want) > 0)) this.#adjustQueue(q, want);
      queued += q.line.length;
      this.#stepQueue(q, dt, gameDt);
    }
    const loiterWant = this.loiters.length ? Math.round(Math.min(total * 0.35, this.loiters.reduce((n, l) => n + l.spots.length, 0) * (0.35 + 0.65 * density))) : 0;
    this.#adjustLoiter(loiterWant);
    const flowWant = this.flowLanes.length ? Math.max(0, Math.min(total - loiterWant - queued, this.cap - queued - loiterWant)) : 0;
    this.#adjustFlow(flowWant);
    this.prewarm = false;

    // Move everyone, then drop the ones who have left, then write the instances.
    const at = { x: 0, z: 0, heading: 0 };
    const floorY = this.view.walk?.floorY ?? 0;
    const anim = this.mesh.geometry.attributes.aAnim;
    const p = this.game.player?.position;
    const radius = this.avoiding ? CROWD.avoidRadius : CROWD.pushRadius;
    const camera = this.game.camera?.position;
    const cam = camera && this.game.mode !== 'riding' && camera.y - floorY < 3.2 ? camera : null;
    let near = 0;
    for (const a of this.agents) {
      if (a.kind === 'flow') {
        if (!this.#stepFlow(a, dt, mods.speed, at, p, radius)) a.dead = true;
      } else if (a.kind === 'leaving') {
        a.life -= dt;
        const moved = walkToward(a, a.tx, a.tz, a.speed * mods.speed, dt);
        if (!moved || a.life <= 0) a.dead = true;
      } else {
        // queue and loiter: walk to the slot or spot, then stand (or sit).
        const moving = walkToward(a, a.tx, a.tz, 0.9 * mods.speed, dt);
        if (!moving) {
          a.amp = Math.max(0, a.amp - dt * 4);
          a.heading += angleDelta(a.heading, a.theading) * clamp(dt * 3);
        }
      }
      // Never walk through the player: a gentle sideways push, more room if they are coughing.
      if (p && !a.dead) {
        const dx = a.x - p.x;
        const dz = a.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 2) near++;
        const pushable = a.pose !== CROWD_POSE.sit && !(this.playerQueue && a.kind === 'queue');
        if (pushable && d < radius) {
          // Standers ease aside, walkers step aside at once; nobody is ever left inside Teo's body (a queue
          // member easing back to their slot by the counter used to settle half inside him).
          const k = a.kind === 'flow' ? 1 : clamp(dt * 3);
          const ux = d > 1e-3 ? dx / d : Math.sin(a.seed * 6.283);
          const uz = d > 1e-3 ? dz / d : Math.cos(a.seed * 6.283);
          const to = Math.max(d + (radius - d) * k, BODY_CLEAR);
          a.x = p.x + ux * to;
          a.z = p.z + uz * to;
          if (this.avoiding && a.kind !== 'flow') a.heading += angleDelta(a.heading, Math.atan2(dx, dz)) * clamp(dt * 2);
        }
      }
      // Nor through the camera, when it hangs low behind the player, nor across the line from it to the player
      // (a stranger's head filling the screen is the seam this keeps out of frame).
      if (cam && !a.dead && a.pose !== CROWD_POSE.sit) {
        const cx = a.x - cam.x;
        const cz = a.z - cam.z;
        const cd = Math.hypot(cx, cz);
        if (cd < CAMERA_CLEAR && cd > 1e-3) {
          a.x += (cx / cd) * (CAMERA_CLEAR - cd);
          a.z += (cz / cd) * (CAMERA_CLEAR - cd);
        } else if (p) {
          const sx = p.x - cam.x;
          const sz = p.z - cam.z;
          const len2 = sx * sx + sz * sz;
          if (len2 > 0.04) {
            const u = clamp((cx * sx + cz * sz) / len2);
            if (u > 0 && u < 0.85) {
              const ox = a.x - (cam.x + sx * u);
              const oz = a.z - (cam.z + sz * u);
              const od = Math.hypot(ox, oz);
              if (od < SIGHT_CLEAR) {
                // Step to whichever side they are already on.
                const nx = od > 1e-3 ? ox / od : -sz / Math.sqrt(len2);
                const nz = od > 1e-3 ? oz / od : sx / Math.sqrt(len2);
                a.x += nx * (SIGHT_CLEAR - od);
                a.z += nz * (SIGHT_CLEAR - od);
              }
            }
          }
        }
      }
      a.phase += dt * a.amp * a.speed * mods.speed * STRIDE;
    }
    for (let i = this.agents.length - 1; i >= 0; i--) if (this.agents[i].dead) this.#removeAt(i);
    this.#separate(p);
    this.agents.forEach((a, i) => {
      this.dummy.position.set(a.x, floorY, a.z);
      this.dummy.rotation.set(0, a.heading, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      anim.setXYZW(i, a.phase, a.amp, a.pose, a.seed);
    });
    this.nearCount = near;
    this.localAt = (this.localAt ?? 0) - dt;
    if (this.localAt <= 0 && p) {
      this.localAt = 0.5;
      let around = 0;
      for (const a of this.agents) if (Math.abs(a.x - p.x) < 10 && Math.abs(a.z - p.z) < 10) around++;
      this.localDensity = clamp(around / 30, 0, 1.5);
      this.game.audio?.setCrowd?.(this.localDensity);
    }
    this.speedMul = near >= 4 && this.agents.length > 40 ? CROWD.denseSlowMul : 1;
    this.mesh.count = this.agents.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    anim.needsUpdate = true;
    if (this.#colorsDirty) {
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
      this.mesh.geometry.attributes.aLegs.needsUpdate = true;
      this.mesh.geometry.attributes.aSkin.needsUpdate = true;
      this.#colorsDirty = false;
    }

    // The player in line: shuffle forward as the skip runs.
    if (this.playerQueue) this.#stepPlayerQueue(dt, t);
    this.far.update(dt, density, this.game, this.quality);
    this.#vignettes(dt);
  }

  #adjustQueue(q, want) {
    want = Math.min(want, q.slots.length);
    const have = q.line.length;
    if (this.prewarm) return this.#fillQueue(q, want);
    if (have < want) {
      q.joinIn = (q.joinIn ?? 0) - 1;
      if (q.joinIn <= 0) {
        this.#fillQueue(q, have + 1);
        q.joinIn = 30 + Math.floor(this.rng() * 90); // frames between newcomers
      }
    } else if (have > want + 1) {
      // Lines shorten by being served, not by vanishing: serve a little faster.
      q.hurry = true;
    }
  }

  #stepQueue(q, dt, gameDt) {
    // The head is served every few game minutes, and never more than about once a second of real time.
    q.serviceMinutes ??= 2 + this.rng() * 4;
    q.minutes += gameDt * 60;
    q.cooldown = (q.cooldown ?? 0) - dt;
    const playerIn = this.playerQueue?.queue === q;
    if (!playerIn && q.line.length && q.cooldown <= 0 && (q.minutes >= q.serviceMinutes || q.hurry)) {
      if (this.#serveHead(q)) {
        q.minutes = 0;
        q.serviceMinutes = 2 + this.rng() * 4;
        q.cooldown = 1 + this.rng() * 1.5;
        q.hurry = false;
      }
    }
    q.line.forEach((a, i) => {
      if (a === 'player') return;
      const slot = q.slots[Math.min(i, q.slots.length - 1)];
      a.tx = slot.x;
      a.tz = slot.z;
      a.theading = slot.heading;
      a.slot = i;
    });
  }

  #stepPlayerQueue(dt, t) {
    const pq = this.playerQueue;
    const q = pq.queue;
    const busy = this.game.sim?.busy;
    if (!pq.fixed && (!busy || busy.activity !== 'queue')) return this.#releasePlayer();
    const span = Math.max(1e-6, pq.untilH - pq.startH);
    const progress = pq.fixed ? 0 : clamp((t - pq.startH) / span);
    const want = Math.round(pq.slot0 * (1 - progress));
    let index = q.line.indexOf('player');
    let guard = 0;
    while (index > want && guard++ < 20) {
      if (!this.#serveHead(q)) break;
      index = q.line.indexOf('player');
    }
    // People join behind you as you wait.
    if (q.line.length < q.slots.length && this.rng() < dt * 0.3) this.#fillQueue(q, q.line.filter((a) => a !== 'player').length + 1);
    const slot = q.slots[Math.max(0, index)];
    pq.pos.x = lerp(pq.pos.x, slot.x, clamp(dt * 2));
    pq.pos.z = lerp(pq.pos.z, slot.z, clamp(dt * 2));
    pq.pos.heading = slot.heading;
    this.#posePlayer();
  }

  #adjustLoiter(want) {
    const loiterers = this.agents.filter((a) => a.kind === 'loiter');
    if (loiterers.length > want) {
      // The most recent ones wander off.
      const excess = loiterers.slice(want);
      for (const a of excess) {
        a.kind = 'leaving';
        a.tx = a.x + Math.sin(a.heading + Math.PI) * 5;
        a.tz = a.z + Math.cos(a.heading + Math.PI) * 5;
        a.life = 4;
        if (a.spot) a.spot.taken = false;
        a.pose = CROWD_POSE.walk;
      }
      return;
    }
    let tries = want - loiterers.length;
    while (tries-- > 0) {
      const free = [];
      for (const l of this.loiters) for (const s of l.spots) if (!s.taken) free.push(s);
      if (!free.length) return;
      const spot = free[Math.floor(this.rng() * free.length)];
      spot.taken = true;
      const agent = this.#newAgent('loiter', null);
      agent.spot = spot;
      agent.pose = spot.pose;
      agent.tx = spot.x;
      agent.tz = spot.z;
      agent.theading = spot.heading;
      agent.heading = spot.heading;
      agent.x = spot.x;
      agent.z = spot.z;
      if (!this.prewarm) {
        // Arrive on foot unless seated (seated figures just "were there").
        if (spot.pose !== CROWD_POSE.sit) {
          agent.x = spot.x - Math.sin(spot.heading) * 4;
          agent.z = spot.z - Math.cos(spot.heading) * 4;
          agent.pose = CROWD_POSE.walk;
          agent.settle = spot.pose;
        }
      }
    }
  }

  #adjustFlow(want) {
    const flow = this.agents.filter((a) => a.kind === 'flow');
    let have = flow.length;
    if (have > want) {
      // Retire the excess: they leave at the ends of their lanes rather than vanishing.
      let excess = have - want;
      for (const a of flow) {
        if (excess <= 0) break;
        if (!a.retiring) {
          a.retiring = true;
          excess--;
        }
      }
      return;
    }
    for (const a of flow) a.retiring = false;
    const deficit = want - have;
    // A big shortfall (a fresh place, or after a skip) fills in at once; a small one walks in from the ends.
    const atOnce = this.prewarm || deficit > Math.max(12, want * 0.3);
    const n = atOnce ? deficit : Math.min(deficit, 2);
    for (let i = 0; i < n; i++) this.#spawnFlow(!atOnce);
  }

  /**
   * Keep people out of one another (they used to fuse into clumps where lanes start and where the player's push
   * herds walkers onto the same ring). A hash on a PERSONAL-sized grid; each close pair is pushed apart, the
   * walker more than one stepping to a slot, the settled and the seated not at all, and never back inside the player. Walkers keep the
   * sideways part of the push as dodge, so the parting lasts while they pass.
   */
  #separate(p) {
    const agents = this.agents;
    if (agents.length < 2) return;
    const cell = PERSONAL;
    const grid = (this.sepGrid ??= new Map());
    grid.clear();
    const keyOf = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const key = keyOf(Math.floor(a.x / cell), Math.floor(a.z / cell));
      const bucket = grid.get(key);
      if (bucket) bucket.push(i);
      else grid.set(key, [i]);
    }
    // Who gives way: walkers fully, someone stepping to a slot a little; people settled at their spot (a queue slot,
    // a loiter spot, a seat) hold it, so the builder's own spacing stands.
    const give = (a) => (a.pose === CROWD_POSE.sit ? 0 : a.kind === 'flow' || a.kind === 'leaving' ? 1 : a.amp > 0.2 ? 0.6 : 0);
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const ix = Math.floor(a.x / cell);
      const iz = Math.floor(a.z / cell);
      for (let gx = ix - 1; gx <= ix + 1; gx++) {
        for (let gz = iz - 1; gz <= iz + 1; gz++) {
          const bucket = grid.get(keyOf(gx, gz));
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            const b = agents[j];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const d = Math.hypot(dx, dz);
            if (d >= PERSONAL) continue;
            const wa = give(a);
            const wb = give(b);
            if (wa + wb <= 0) continue;
            // Unit vector from a to b (any direction, but a stable one, when they stand on the very same spot).
            const ang = (a.seed - b.seed) * 40;
            const ux = d > 1e-4 ? dx / d : Math.sin(ang);
            const uz = d > 1e-4 ? dz / d : Math.cos(ang);
            const overlap = PERSONAL - d;
            const sa = (overlap * wa) / (wa + wb);
            const sb = (overlap * wb) / (wa + wb);
            this.#nudge(a, -ux * sa, -uz * sa, p);
            this.#nudge(b, ux * sb, uz * sb, p);
          }
        }
      }
    }
  }

  #nudge(a, mx, mz, p) {
    const x = a.x + mx;
    const z = a.z + mz;
    if (p && Math.hypot(x - p.x, z - p.z) < BODY_CLEAR) return; // never shoved into the player
    a.x = x;
    a.z = z;
    // A walker keeps the sideways part as dodge (its lane position is rebuilt from side + dodge each frame).
    if (a.kind === 'flow' && a.latX != null) a.dodge += mx * a.latX + mz * a.latZ;
  }

  #stepFlow(a, dt, speedMul, at, p, radius) {
    const lane = a.lane;
    a.s += a.dir * a.speed * speedMul * dt;
    if (a.s > lane.total || a.s < 0) {
      if (a.retiring) return false;
      // Come from and leave into the recession: back in at an end, maybe the other way.
      a.dir = lane.oneWay ? 1 : this.rng() < 0.5 ? 1 : -1;
      a.s = a.dir > 0 ? 0 : lane.total;
      a.dodge = 0;
    }
    pointAt(lane.points, lane.lengths, a.s, at);
    const fx = Math.sin(at.heading) * a.dir;
    const fz = Math.cos(at.heading) * a.dir;
    // Lateral axis (to the walker's right of the lane direction).
    const nx = Math.cos(at.heading);
    const nz = -Math.sin(at.heading);
    a.latX = nx; // the lane's lateral axis here, for #separate
    a.latZ = nz;
    // Part around the player: step aside a little before reaching them; wider when they are coughing.
    let wantDodge = 0;
    if (p) {
      const cx = at.x + nx * a.side;
      const cz = at.z + nz * a.side;
      const dx = p.x - cx;
      const dz = p.z - cz;
      const ahead = dx * fx + dz * fz;
      const lateral = dx * nx + dz * nz;
      const look = this.avoiding ? 5 : 3;
      const room = radius + (this.avoiding ? 0.4 : 0.15);
      if (ahead > -0.5 && ahead < look && Math.abs(lateral) < room) {
        wantDodge = -Math.sign(lateral || a.side || 1) * (room - Math.abs(lateral));
      }
    }
    a.dodge = lerp(a.dodge, wantDodge, clamp(dt * (wantDodge ? 3.5 : 1)));
    const side = a.side + a.dodge;
    a.x = at.x + nx * side;
    a.z = at.z + nz * side;
    const turn = Math.atan2(fx, fz) - Math.atan2(a.dodge - (a.lastDodge ?? a.dodge), Math.max(0.05, a.speed * dt)) * 0.15;
    a.lastDodge = a.dodge;
    a.heading += angleDelta(a.heading, turn) * clamp(dt * 10);
    a.amp = lerp(a.amp, clamp(a.speed * speedMul / 1.4), clamp(dt * 4));
    a.pose = CROWD_POSE.walk;
    return true;
  }

  #readPlayer(dt) {
    const state = this.game.sim;
    if (!state) return;
    this.effectsAt -= dt;
    if (this.effectsAt <= 0) {
      this.effectsAt = 0.5;
      let coughing = false;
      let filthy = false;
      try {
        coughing = Boolean(select.effects?.(state)?.coughing);
        filthy = (select.presentableHere?.(state) ?? 100) < CROWD.avoidPresentableBelow;
      } catch {
        // the plain reading
        coughing = state.needs?.air < 40;
      }
      this.coughing = coughing;
      this.avoiding = coughing || filthy;
      // The player's body: the mask and the cough (P6 built the model; P7 moves it).
      const model = this.game.player?.model;
      model?.setMask?.(Boolean(state.inventory?.mask?.on && state.inventory?.mask?.owned !== false));
      if (this.avoiding && this.game.mode === 'playing' && this.nearCount >= 3 && this.toldDistance !== Math.floor(state.t / 24)) {
        this.toldDistance = Math.floor(state.t / 24);
        this.game.ui?.say(coughing ? 'People leave a little more room around you than usual. Nobody says why.' : 'People find somewhere else to stand when you come near.', 'thought');
      }
    }
    // The player's cough: the sound is the audio system's (it coughs on its own timer); the body follows it.
    const audio = this.game.audio;
    if (audio && !audio.__p6Cough && typeof audio.cue === 'function') {
      const cue = audio.cue.bind(audio);
      audio.cue = (id, ...rest) => {
        if (id === 'cough') this.game.player?.model?.cough?.();
        return cue(id, ...rest);
      };
      audio.__p6Cough = true;
    }
  }

  #vignettes(dt) {
    this.barkCooldown -= dt;
    if (this.barkCooldown > 0 || this.game.mode !== 'playing' || !this.vignettes.length) return;
    const p = this.game.player?.position;
    if (!p) return;
    const t = this.game.sim?.t ?? 0;
    const schedule = this.def?.lightSchedule ?? 'ostrevane';
    for (const v of this.vignettes) {
      if (v.said) continue;
      if (v.hotspot && !isOpen({ hours: v.hotspot.hours, days: v.hotspot.days }, t, schedule)) continue; // shut: wait
      if (Math.hypot(v.x - p.x, v.z - p.z) < 4.5) {
        v.said = true;
        this.barkCooldown = 30;
        this.game.ui?.say(v.text, 'ambient');
        return;
      }
    }
  }
}

// --- Far crowd (§7.4.4): thousands of points moved entirely in the shader --------------------------------

const FAR_VERTEX = /* glsl */ `
#define LANES ${FAR_LANES_MAX}
uniform vec3 uFrom[LANES];
uniform vec3 uTo[LANES];
uniform float uWidth[LANES];
uniform float uTime;
uniform float uScale;
attribute float aLane;
attribute float aU;
attribute float aSide;
attribute float aSpeed;
attribute vec3 aColor;
varying vec3 vColor;
varying float vPix;
#include <common>
#include <fog_pars_vertex>
void main() {
  int li = int(aLane + 0.5);
  vec3 a = uFrom[li];
  vec3 b = uTo[li];
  vec3 d = b - a;
  float len = max(length(d), 1.0);
  float u = fract(aU + uTime * aSpeed / len);
  vec3 side = normalize(vec3(-d.z, 0.0, d.x) + vec3(1e-5, 0.0, 0.0));
  vec3 p = a + d * u + side * aSide * uWidth[li] * 0.5;
  float stepBob = abs(sin(uTime * 5.5 * sign(aSpeed) + aU * 300.0)) * 0.05;
  p.y += 0.87 + stepBob;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float px = uScale * 1.75 / max(0.1, -mvPosition.z);
  vPix = px;
  gl_PointSize = clamp(px, 1.5, 48.0);
  vColor = aColor;
  #include <fog_vertex>
}
`;

const FAR_FRAGMENT = /* glsl */ `
uniform float uBright;
varying vec3 vColor;
varying float vPix;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord;
  // A standing figure in the point's square: head, shoulders, body, legs. Tiny points are just a slit.
  float x = abs(c.x - 0.5);
  float y = c.y;
  float alpha = 0.0;
  if (vPix < 6.0) {
    alpha = step(x, 0.16) * step(0.06, y);
  } else {
    float head = step(length(vec2(x, (y - 0.1) * 1.0)), 0.065);
    float body = step(x, mix(0.13, 0.1, clamp((y - 0.2) / 0.35, 0.0, 1.0))) * step(0.18, y) * step(y, 0.56);
    float legs = step(abs(x - 0.05), 0.04) * step(0.55, y) * step(y, 1.0);
    alpha = max(head, max(body, legs));
  }
  if (alpha < 0.5) discard;
  vec3 col = vColor * uBright;
  if (y < 0.17) col = mix(col, vec3(0.55, 0.42, 0.33) * uBright, 0.7);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/**
 * Up to CROWD.maxFar people as THREE.Points moving along view.farLanes entirely on the GPU: no per-frame CPU
 * work beyond two uniforms. Density sets the draw range.
 */
export class FarCrowd {
  constructor() {
    this.geometry = new THREE.BufferGeometry();
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uFrom: { value: Array.from({ length: FAR_LANES_MAX }, () => new THREE.Vector3()) },
        uTo: { value: Array.from({ length: FAR_LANES_MAX }, () => new THREE.Vector3()) },
        uWidth: { value: new Array(FAR_LANES_MAX).fill(0) },
        uTime: { value: 0 },
        uScale: { value: 600 },
        uBright: { value: 1 },
      },
    ]);
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: FAR_VERTEX, fragmentShader: FAR_FRAGMENT, fog: true });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.name = 'farCrowd';
    this.points.visible = false;
    this.total = 0;
    this.time = 0;
    this.quality = null;
    this.lanes = [];
  }

  setLanes(lanes, def, palette, quality = RENDER.quality) {
    this.lanes = (lanes ?? []).filter((l) => l?.from && l?.to).slice(0, FAR_LANES_MAX);
    this.def = def;
    this.palette = palette;
    this.quality = quality;
    this.#rebuild();
  }

  #rebuild() {
    const lanes = this.lanes;
    const def = this.def;
    const qualityMul = this.quality === 'low' ? RENDER.lowQualityMul : 1;
    const budget = Math.round(Math.min(CROWD.maxFar, def?.crowd?.far ?? CROWD.maxFar) * qualityMul);
    const asked = lanes.reduce((n, l) => n + (l.count ?? 200), 0);
    const scale = asked > budget ? budget / asked : 1;
    const counts = lanes.map((l) => Math.floor((l.count ?? 200) * scale));
    const total = counts.reduce((a, b) => a + b, 0);
    this.total = total;
    this.points.visible = total > 0;
    if (!total) {
      this.geometry.setDrawRange(0, 0);
      return;
    }
    lanes.forEach((lane, i) => {
      this.uniforms.uFrom.value[i].set(...lane.from);
      this.uniforms.uTo.value[i].set(...lane.to);
      this.uniforms.uWidth.value[i] = lane.width ?? 4;
    });
    // Interleave lanes so that cutting the draw range thins every lane evenly.
    const order = [];
    const left = [...counts];
    while (order.length < total) {
      for (let i = 0; i < lanes.length; i++) if (left[i] > 0) {
        order.push(i);
        left[i]--;
      }
    }
    const rng = makeRng(seedFrom(`far:${def?.id ?? ''}`));
    const position = new Float32Array(total * 3);
    const aLane = new Float32Array(total);
    const aU = new Float32Array(total);
    const aSide = new Float32Array(total);
    const aSpeed = new Float32Array(total);
    const aColor = new Float32Array(total * 3);
    const color = new THREE.Color();
    const people = this.palette?.people ?? ['#6a6458'];
    order.forEach((li, i) => {
      const lane = lanes[li];
      aLane[i] = li;
      aU[i] = rng();
      aSide[i] = rng() * 2 - 1;
      const base = lane.speed ?? 1.1 + rng() * 0.5;
      const dir = lane.oneWay || lane.speed ? 1 : rng() < 0.5 ? -1 : 1;
      aSpeed[i] = base * dir * (lane.speed ? 1 : 1);
      color.set(people[Math.floor(rng() * people.length)]).multiplyScalar(0.75 + rng() * 0.4);
      aColor.set([color.r, color.g, color.b], i * 3);
      position.set([lane.from[0], lane.from[1], lane.from[2]], i * 3);
    });
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    this.geometry.setAttribute('aLane', new THREE.BufferAttribute(aLane, 1));
    this.geometry.setAttribute('aU', new THREE.BufferAttribute(aU, 1));
    this.geometry.setAttribute('aSide', new THREE.BufferAttribute(aSide, 1));
    this.geometry.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
    this.points.geometry = this.geometry;
  }

  update(dt, density, game, quality) {
    if (quality !== this.quality) {
      this.quality = quality;
      this.#rebuild();
    }
    if (!this.total) return;
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    const height = game.renderer?.domElement?.height ?? 720;
    const fov = ((game.camera?.fov ?? 62) * Math.PI) / 180;
    this.uniforms.uScale.value = height / (2 * Math.tan(fov / 2));
    this.uniforms.uBright.value = 0.35 + 0.65 * (game.lighting?.panels ?? 1);
    this.geometry.setDrawRange(0, Math.round(this.total * clamp(0.12 + density * 0.88)));
  }
}

// --- Helpers ------------------------------------------------------------------------------------------------

function pickWeighted(items, weightOf, rng) {
  if (!items.length) return null;
  const total = items.reduce((n, item) => n + weightOf(item), 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weightOf(item);
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Walk an agent toward (tx, tz). Returns true while still on the way. */
function walkToward(a, tx, tz, speed, dt) {
  const dx = tx - a.x;
  const dz = tz - a.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.05) {
    a.x = tx;
    a.z = tz;
    if (a.settle != null) {
      a.pose = a.settle;
      a.settle = null;
    }
    return false;
  }
  const step = Math.min(d, speed * dt);
  a.x += (dx / d) * step;
  a.z += (dz / d) * step;
  a.heading += angleDelta(a.heading, Math.atan2(dx, dz)) * clamp(dt * 8);
  a.amp = lerp(a.amp, d > 0.3 ? 0.8 : 0.3, clamp(dt * 5));
  if (a.pose === CROWD_POSE.sit || a.pose === CROWD_POSE.hold) a.pose = d > 0.3 ? CROWD_POSE.walk : a.pose;
  return true;
}

/** Which way a seated figure at (x, z) should face, from the furniture around it (view.walk.blocks). */
function seatFacing(x, z, walk) {
  const blocks = walk?.blocks ?? [];
  const inside = blocks.find(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) - 0.05 && x <= Math.max(x0, x1) + 0.05 && z >= Math.min(z0, z1) - 0.05 && z <= Math.max(z0, z1) + 0.05);
  const free = (px, pz) => {
    const inRect = (walk?.rects ?? []).some(([x0, z0, x1, z1]) => px >= Math.min(x0, x1) && px <= Math.max(x0, x1) && pz >= Math.min(z0, z1) && pz <= Math.max(z0, z1));
    return inRect && !blocks.some(([x0, z0, x1, z1]) => px > Math.min(x0, x1) && px < Math.max(x0, x1) && pz > Math.min(z0, z1) && pz < Math.max(z0, z1));
  };
  if (inside) {
    // On a bench: face across its short side, toward the more open side (away from the middle if both are open).
    const [x0, z0, x1, z1] = inside;
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const options = alongX ? [0, Math.PI] : [Math.PI / 2, -Math.PI / 2];
    const score = (h) => (free(x + Math.sin(h) * 1.4, z + Math.cos(h) * 1.4) ? 2 : 0) + (free(x + Math.sin(h) * 2.6, z + Math.cos(h) * 2.6) ? 1 : 0) + 0.1 * Math.sign(Math.sin(h) * x + Math.cos(h) * z);
    return score(options[0]) >= score(options[1]) ? options[0] : options[1];
  }
  // Beside a table: face it.
  let best = null;
  let bestD = 1.6;
  for (const [x0, z0, x1, z1] of blocks) {
    const cx = Math.max(Math.min(x0, x1), Math.min(x, Math.max(x0, x1)));
    const cz = Math.max(Math.min(z0, z1), Math.min(z, Math.max(z0, z1)));
    const d = Math.hypot(cx - x, cz - z);
    if (d < bestD && d > 0.01) {
      bestD = d;
      best = Math.atan2(cx - x, cz - z);
    }
  }
  return best;
}

/**
 * Spots for a loiter lane. Two points with `slots`: spread along the segment. One point: a little knot of people.
 * Otherwise every point is a spot. Facing: lane.heading, a point's third value, the furniture, or a glance about.
 */
function loiterSpots(lane, rng, walk) {
  const pose = lane.pose === 'sit' || lane.seated ? CROWD_POSE.sit : lane.pose === 'lean' ? CROWD_POSE.lean : null;
  const spots = [];
  const total = lane.total ?? 0;
  const at = { x: 0, z: 0, heading: 0 };
  const facing = (x, z, fallback, given) => {
    if (lane.heading != null) return lane.heading;
    if (given != null) return given;
    if (pose === CROWD_POSE.sit) return seatFacing(x, z, walk) ?? fallback;
    return fallback;
  };
  const standPose = () => pose ?? (rng() < 0.25 ? CROWD_POSE.lean : CROWD_POSE.walk);
  if (lane.points.length === 1 || (lane.points.length === 2 && total < 1.2 && !lane.slots)) {
    const [x, z] = lane.points[0];
    const n = Math.max(1, lane.slots ?? 3);
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2 + rng();
      const r = n > 1 ? 0.55 + rng() * 0.3 : 0;
      const sx = x + Math.sin(angle) * r;
      const sz = z + Math.cos(angle) * r;
      // A little knot of people facing each other.
      spots.push({ x: sx, z: sz, heading: facing(sx, sz, angle + Math.PI, lane.points[0][2]), pose: standPose() });
    }
    return spots;
  }
  if (lane.points.length === 2 && lane.slots) {
    const n = Math.max(1, lane.slots);
    for (let i = 0; i < n; i++) {
      pointAt(lane.points, lane.lengths, n > 1 ? (i / (n - 1)) * total : total / 2, at);
      const jitter = pose === CROWD_POSE.sit ? 0 : (rng() - 0.5) * 0.3;
      const sx = at.x + jitter;
      const sz = at.z + jitter;
      const h = facing(sx, sz, at.heading + Math.PI / 2 + (rng() - 0.5) * 1.2);
      spots.push({ x: sx, z: sz, heading: h + (pose === CROWD_POSE.sit || lane.heading == null ? 0 : (rng() - 0.5) * 0.8), pose: standPose() });
    }
    return spots;
  }
  for (const point of lane.points) {
    const [x, z, given] = point;
    spots.push({ x, z, heading: facing(x, z, rng() * Math.PI * 2, given), pose: standPose() });
  }
  return spots;
}
