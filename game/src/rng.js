// rng.js — a tiny seeded random generator, so every maze has a
// shareable seed and a run can be replayed exactly.

/** Hash a string seed into a 32-bit integer. */
export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Mulberry32: fast, good-enough randomness from one integer state. */
export function makeRandom(seedNumber) {
  let state = seedNumber >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one item from a list using the given random source. */
export function pickOne(random, items) {
  return items[Math.floor(random() * items.length)];
}

/** Shuffle a copy of a list in place order, leaving the input alone. */
export function shuffled(random, items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
