// Owner: P1 — stub from skeleton (working shortest-route search). Habit travel uses known edges only.
import { PLACES } from '../data/places.js';

export const defaults = {};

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

/**
 * Fastest route over edges the player has used by hand (state.known.edges; pass state = null to use
 * every edge). Returns { exits: [{ placeId, exitId }], minutes, fare } or null.
 */
export function route(state, fromId, toId) {
  if (fromId === toId) return { exits: [], minutes: 0, fare: 0 };
  const known = state?.known?.edges;
  const best = { [fromId]: { minutes: 0, fare: 0, path: [] } };
  const open = [fromId];
  while (open.length) {
    open.sort((a, b) => best[a].minutes - best[b].minutes);
    const here = open.shift();
    if (here === toId) break;
    for (const edge of GRAPH[here] ?? []) {
      if (known && !known[`${here}>${edge.exitId}`]) continue;
      const minutes = best[here].minutes + edge.minutes;
      if (best[edge.to] && best[edge.to].minutes <= minutes) continue;
      best[edge.to] = { minutes, fare: best[here].fare + edge.fare, path: [...best[here].path, { placeId: here, exitId: edge.exitId }] };
      if (!open.includes(edge.to)) open.push(edge.to);
    }
  }
  const end = best[toId];
  return end ? { exits: end.path, minutes: end.minutes, fare: end.fare } : null;
}
