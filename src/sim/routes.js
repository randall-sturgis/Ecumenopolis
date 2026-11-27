// Owner: P1. The place graph as routes: shortest paths for habit travel (H) over the edges the player has
// used by hand, with each leg re-checked against its requirements at the time you would reach it, and the
// minutes and fares summed (the Overlook ticket counts as part of the Spire Spur's fare).
import { PLACES } from '../data/places.js';
import { ECON } from '../config.js';
import { checkRequirements } from './actions/registry.js';

export const defaults = {};

const requiresList = (exit) => (exit?.requires ? (Array.isArray(exit.requires) ? exit.requires : [exit.requires]) : []);

/** Adjacency: { placeId: [{ exitId, to, entry, minutes, fare, mode, requires }] } (locked exits left out). */
export function graphFrom(places = PLACES) {
  const graph = {};
  for (const place of Object.values(places)) {
    graph[place.id] = place.exits
      .filter((e) => e.to && !e.locked)
      .map((e) => ({ exitId: e.id, to: e.to, entry: e.entry, minutes: e.minutes ?? 0, fare: e.fare ?? 0, mode: e.mode ?? 'walk', requires: e.requires ?? null }));
  }
  return graph;
}

const GRAPH = graphFrom(PLACES);

export function exitOf(placeId, exitId) {
  return PLACES[placeId]?.exits.find((e) => e.id === exitId) ?? null;
}

const nameDay = (state) => Boolean(state?.world?.active?.some((e) => e.id === 'nameDay'));

/** An exit's fare in cr, with the Overlook ticket added where the exit needs one (free on the Name-Day). */
export function legFare(state, exit) {
  let fare = exit?.fare ?? 0;
  if (exit && requiresList(exit).includes('ticket:overlook') && !nameDay(state)) fare += ECON.overlookTicket;
  return fare;
}

/**
 * Can this leg be taken at time `atH` (default now)? Returns true or a reason. Requirements are judged as if
 * the clock already read `atH` (an Overlook spur reached at 17:10 is shut, even if you set off at 16:30).
 * Fares are not checked here: route() sums them and the action checks the total.
 */
export function legCheck(state, placeId, exitId, atH = state.t) {
  const exit = exitOf(placeId, exitId);
  if (!exit || !exit.to) return 'No way through here.';
  if (exit.locked) return exit.locked;
  const reqs = requiresList(exit).filter((r) => !String(r).startsWith('ticket:') && !String(r).startsWith('credits:'));
  if (!reqs.length) return true;
  const view = atH === state.t ? state : { ...state, t: atH };
  const r = checkRequirements(view, reqs, { placeId, schedule: exit.schedule ?? PLACES[placeId]?.lightSchedule });
  return r === true ? true : exit.reason ?? r;
}

/**
 * Fastest route (by minutes) from `fromId` to `toId`. With a state, only edges the player has used by hand
 * (state.known.edges) count, and each leg must pass its requirements at the time it would be reached; pass
 * state = null for the whole graph, unchecked.
 * Returns { exits: [{ placeId, exitId, to, minutes, fare, mode }], minutes, fare } or null.
 */
export function route(state, fromId, toId) {
  if (!PLACES[fromId] || !PLACES[toId]) return null;
  if (fromId === toId) return { exits: [], minutes: 0, fare: 0 };
  const known = state?.known?.edges;
  const t0 = state?.t ?? 0;
  const best = { [fromId]: { minutes: 0, fare: 0, path: [] } };
  const done = new Set();
  const open = [fromId];
  while (open.length) {
    open.sort((a, b) => best[a].minutes - best[b].minutes || best[a].fare - best[b].fare);
    const here = open.shift();
    if (done.has(here)) continue;
    done.add(here);
    if (here === toId) break;
    for (const edge of GRAPH[here] ?? []) {
      if (done.has(edge.to)) continue;
      if (state) {
        if (known && !known[`${here}>${edge.exitId}`]) continue;
        if (legCheck(state, here, edge.exitId, t0 + best[here].minutes / 60) !== true) continue;
      }
      const minutes = best[here].minutes + edge.minutes;
      const fare = best[here].fare + (state ? legFare(state, exitOf(here, edge.exitId)) : edge.fare);
      const prior = best[edge.to];
      if (prior && (prior.minutes < minutes || (prior.minutes === minutes && prior.fare <= fare))) continue;
      const leg = { placeId: here, exitId: edge.exitId, to: edge.to, minutes: edge.minutes, fare: fare - best[here].fare, mode: edge.mode };
      best[edge.to] = { minutes, fare, path: [...best[here].path, leg] };
      open.push(edge.to);
    }
  }
  const end = best[toId];
  if (!end) return null;
  return { exits: end.path, minutes: end.minutes, fare: Math.round(end.fare * 10) / 10 };
}

/**
 * Why there is no habit route: 'unknown' (never walked there by hand) or the reason the first blocked leg
 * gives. Returns null when route() would succeed.
 */
export function routeProblem(state, fromId, toId) {
  if (route(state, fromId, toId)) return null;
  // Over known edges ignoring requirements: is there a path at all?
  const loose = looseRoute(state?.known?.edges ?? {}, fromId, toId);
  if (!loose) return 'You have not been that way by hand.';
  let atH = state.t;
  for (const leg of loose) {
    const r = legCheck(state, leg.placeId, leg.exitId, atH);
    if (r !== true) return r;
    atH += (exitOf(leg.placeId, leg.exitId)?.minutes ?? 0) / 60;
  }
  return 'No way through.';
}

function looseRoute(known, fromId, toId) {
  const prev = { [fromId]: null };
  const queue = [fromId];
  while (queue.length) {
    const here = queue.shift();
    if (here === toId) break;
    for (const edge of GRAPH[here] ?? []) {
      if (!known[`${here}>${edge.exitId}`] || edge.to in prev) continue;
      prev[edge.to] = { placeId: here, exitId: edge.exitId };
      queue.push(edge.to);
    }
  }
  if (!(toId in prev)) return null;
  const path = [];
  for (let at = toId; prev[at]; at = prev[at].placeId) path.unshift(prev[at]);
  return path;
}

/** Places reachable by habit from here: every known place with a known route (blocked ones included). */
export function habitDestinations(state, fromId = state.location.placeId) {
  const known = state.known?.edges ?? {};
  return Object.keys(state.known?.places ?? {})
    .filter((id) => id !== fromId && PLACES[id] && looseRoute(known, fromId, id));
}
