// Owner: P3 — stub from skeleton. Arcs ("things on my mind"), hints and endings (§9).
import { HINTS } from '../data/text.js';
import { GOALS } from '../config.js';

export const defaults = {};

// Arc: { id, title, steps?, hidden? }. Progress lives in state.goals[id] = { progress, done, doneAt }.
export const ARCS = [
  { id: 'keepTheDoor', title: 'Keep the Door', steps: 4 },
  { id: 'clearTheBooks', title: 'Clear the Books', steps: 1 },
  { id: 'breatheEasier', title: 'Breathe Easier', steps: 3 },
  { id: 'theCollar', title: 'The Collar', steps: 6 },
  { id: 'upNineLevels', title: 'Up Nine Levels', steps: 1 },
  { id: 'seeTheSky', title: 'See the Sky', steps: 1 },
  { id: 'knownOnTheRow', title: 'Known on the Row', steps: 3 },
  { id: 'weatherAFever', title: 'Weather a Fever', steps: 1 },
  { id: 'somethingPutBy', title: 'Something Put By', steps: 1 },
  { id: 'upperside', title: 'Upperside', steps: 2, hidden: true },
];

/** Opening hints shown on days 1–6. */
export function hints(state) {
  return state.t < GOALS.hintDays * 24 ? HINTS : [];
}

/** Update arc progress. Returns SimEvent[] ({ type: 'goal', id, done }). */
export function evaluate(state) {
  return [];
}

/** 'register' | 'outshipped' | null. */
export function checkEnding(state) {
  return null;
}
