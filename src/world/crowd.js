// Owner: P6 — minimal working version from the skeleton (a handful of instanced figures walking flow lanes).
import * as THREE from 'three';
import { CROWD, RENDER } from '../config.js';
import { crowdGeometry } from './human.js';
import { palette as paletteOf } from './kit/materials.js';

const SKELETON_CAP = 60; // DESIGN: the skeleton keeps the near crowd small; P6 lifts this to CROWD.maxNear

/** Length table for a polyline lane, so agents can be placed by distance along it. */
function measure(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    lengths.push(lengths[i - 1] + Math.hypot(bx - ax, bz - az));
  }
  return lengths;
}

function pointAt(points, lengths, s, out) {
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

/**
 * The near crowd (§8.1). One InstancedMesh; agents advance along the place's lanes on the CPU.
 * Far crowds, queues and parting around the player are P6's.
 */
export class Crowd {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'crowd';
    this.material = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    this.mesh = new THREE.InstancedMesh(crowdGeometry(), this.material, SKELETON_CAP);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.agents = []; // { lane, s, dir, side, speed, x, z, heading }
    this.lanes = [];
    this.view = null;
    this.def = null;
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this.queueSlots = {}; // laneId → slot the player occupies
  }

  /** Called by placeManager after a place is built. */
  setView(view, def) {
    this.view = view;
    this.def = def;
    this.lanes = (view?.lanes ?? [])
      .filter((lane) => lane.kind === 'flow' && lane.points?.length >= 2)
      .map((lane) => ({ ...lane, lengths: measure(lane.points) }));
    this.agents = [];
    this.queueSlots = {};
    const colours = paletteOf(def?.params?.palette).people;
    for (let i = 0; i < SKELETON_CAP; i++) this.mesh.setColorAt(i, this.color.set(colours[i % colours.length]));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.group.parent !== this.game.scene) this.game.scene.add(this.group);
  }

  /** How many agents this place wants right now. */
  target(density) {
    if (!this.lanes.length) return 0;
    const peak = this.def?.crowd?.peak ?? 0;
    const cap = RENDER.quality === 'low' ? SKELETON_CAP * RENDER.lowQualityMul : SKELETON_CAP;
    return Math.min(Math.round(peak * density), Math.min(cap, CROWD.maxNear));
  }

  spawn(atEnd) {
    const lane = this.lanes[this.agents.length % this.lanes.length];
    const total = lane.lengths[lane.lengths.length - 1];
    const dir = Math.random() < 0.5 ? 1 : -1;
    const s = atEnd ? (dir > 0 ? 0 : total) : Math.random() * total;
    this.agents.push({ lane, s, dir, side: (Math.random() - 0.5) * (lane.width ?? 3), speed: 1.1 + Math.random() * 0.5, x: 0, z: 0, heading: 0 });
  }

  update(dt, t, density = 0.5) {
    if (!this.view) return;
    const want = this.target(density);
    while (this.agents.length < want) this.spawn(false);
    if (this.agents.length > want) this.agents.length = want;

    const at = { x: 0, z: 0, heading: 0 };
    this.agents.forEach((agent, i) => {
      const { lane } = agent;
      const total = lane.lengths[lane.lengths.length - 1];
      agent.s += agent.dir * agent.speed * dt;
      if (agent.s > total || agent.s < 0) agent.s = agent.dir > 0 ? 0 : total; // come from and leave into the recession
      pointAt(lane.points, lane.lengths, agent.s, at);
      const heading = agent.dir > 0 ? at.heading : at.heading + Math.PI;
      agent.x = at.x + Math.cos(at.heading) * agent.side;
      agent.z = at.z - Math.sin(at.heading) * agent.side;
      agent.heading = heading;
      this.dummy.position.set(agent.x, (this.view.walk?.floorY ?? 0) + Math.abs(Math.sin((t * 3600 + i) * 0.4)) * 0.03, agent.z);
      this.dummy.rotation.set(0, heading, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.count = this.agents.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Put the player into a queue lane's slot (the queue skip shows them in line). */
  occupyQueue(laneId, slot) {
    this.queueSlots[laneId] = slot;
  }
}
