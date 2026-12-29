/**
 * Seeded PRNG for gameplay rules (loot, raid layout, combat spread).
 * Pure TypeScript: never touches Math.random, Date, Phaser or the DOM.
 *
 * Note: `src/gfx/random.ts` is a separate art-only PRNG; do not mix streams
 * where gameplay reproducibility from a save/raid seed matters.
 */

export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max] (both inclusive). Swaps min/max if reversed. */
  int(min: number, max: number): number;
  /** True with probability p (clamped to [0, 1]; always advances the stream by one draw). */
  chance(p: number): boolean;
  /** Uniformly pick one element; throws Error on an empty list. */
  pick<T>(items: readonly T[]): T;
}

/** FNV-1a 32-bit hash, returned as an unsigned integer. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32 PRNG core returning a raw float source in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Create a deterministic RNG from a numeric or string seed. */
export function createRng(seed: number | string): Rng {
  const numericSeed =
    typeof seed === 'string'
      ? hashString(seed)
      : Number.isFinite(seed)
        ? Math.floor(seed) >>> 0
        : 0;
  const next = mulberry32(numericSeed);

  return {
    next,
    int(min: number, max: number): number {
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        throw new RangeError(`Rng.int expects finite bounds, got (${min}, ${max})`);
      }
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      if (lo > hi) {
        throw new RangeError(`Rng.int empty integer range (${min}, ${max})`);
      }
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    chance(p: number): boolean {
      const prob = Number.isNaN(p) ? 0 : Math.min(1, Math.max(0, p));
      return next() < prob;
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) {
        throw new Error('Rng.pick() cannot pick from an empty list');
      }
      const index = Math.floor(next() * items.length);
      const item = items[index];
      if (item === undefined) {
        throw new Error('Rng.pick() failed to resolve an element');
      }
      return item;
    },
  };
}
