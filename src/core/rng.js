// Seeded randomness. The sim's only source of chance: state.rng is a uint32 that each draw advances
// (mulberry32), so a save carries its own future and a seed replays exactly.

/** One mulberry32 step on a uint32; returns [nextState, value in [0,1)]. */
function step(seed) {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let x = next;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return [next, ((x ^ (x >>> 14)) >>> 0) / 4294967296];
}

/** A float in [0,1), advancing state.rng. `state` is anything with a numeric `rng` field. */
export function rand(state) {
  const [next, value] = step(state.rng >>> 0);
  state.rng = next;
  return value;
}

/** An integer from a to b inclusive. */
export function randInt(state, a, b) {
  return a + Math.floor(rand(state) * (b - a + 1));
}

/** A float from a to b. */
export function randRange(state, a, b) {
  return a + rand(state) * (b - a);
}

/** True with probability p. Always draws, so the sequence does not depend on p. */
export function chance(state, p) {
  return rand(state) < p;
}

export function pick(state, arr) {
  return arr[Math.floor(rand(state) * arr.length)];
}

/** Pick from [{ weight, … }] by weight (missing weight counts as 1). */
export function weighted(state, arr) {
  const total = arr.reduce((sum, item) => sum + (item.weight ?? 1), 0);
  let roll = rand(state) * total;
  for (const item of arr) {
    roll -= item.weight ?? 1;
    if (roll < 0) return item;
  }
  return arr[arr.length - 1];
}

/** A uint32 seed from any string (FNV-1a), e.g. seedFrom('tallowRow') for a place builder. */
export function seedFrom(string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < string.length; i++) {
    h ^= string.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A standalone generator for code that has no state object (e.g. builders): makeRng(seed)() → [0,1). */
export function makeRng(seed) {
  const holder = { rng: seed >>> 0 };
  return () => rand(holder);
}
