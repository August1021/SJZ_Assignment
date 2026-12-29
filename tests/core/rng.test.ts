import { describe, expect, it, vi } from 'vitest';
import { createRng, hashString, mulberry32 } from '../../src/core/rng';
import type { Rng } from '../../src/core/rng';

function sampleStream(rng: Rng, n: number): Array<number | string | boolean> {
  const out: Array<number | string | boolean> = [];
  for (let i = 0; i < n; i += 1) {
    out.push(rng.next());
    out.push(rng.int(1, 6));
    out.push(rng.chance(0.4));
    out.push(rng.pick(['a', 'b', 'c', 'd']));
  }
  return out;
}

describe('core/rng: determinism', () => {
  it('produces the exact same sequence for the same numeric seed', () => {
    const a = sampleStream(createRng(123456), 40);
    const b = sampleStream(createRng(123456), 40);
    expect(b).toEqual(a);
  });

  it('produces the exact same sequence for the same string seed', () => {
    const a = sampleStream(createRng('raid-seed-alpha'), 40);
    const b = sampleStream(createRng('raid-seed-alpha'), 40);
    expect(b).toEqual(a);
  });

  it('different seeds diverge (and string/number seeds are distinct)', () => {
    const a = sampleStream(createRng(1), 20);
    const b = sampleStream(createRng(2), 20);
    const c = sampleStream(createRng('1'), 20);
    expect(b).not.toEqual(a);
    expect(c).not.toEqual(a);
  });

  it('handles zero, negative and huge numeric seeds deterministically', () => {
    for (const seed of [0, -1, -987654321, 2 ** 32 - 1, 2 ** 40 + 7]) {
      expect(sampleStream(createRng(seed), 12)).toEqual(sampleStream(createRng(seed), 12));
    }
  });

  it('does not depend on Math.random or Date.now', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(42);
    try {
      const a = createRng(7);
      const first = sampleStream(a, 10);
      randomSpy.mockReturnValue(0.123);
      dateSpy.mockReturnValue(999);
      const second = sampleStream(createRng(7), 10);
      expect(second).toEqual(first);
    } finally {
      randomSpy.mockRestore();
      dateSpy.mockRestore();
    }
  });

  it('hashString is a stable unsigned 32-bit FNV-1a hash', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(hashString('a'));
    expect(hashString('a')).not.toBe(hashString('b'));
    const h = hashString('SJZ_raid_seed_2026');
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThanOrEqual(0xffffffff);
    expect(mulberry32(9)()).toBe(createRng(9).next());
  });
});

describe('core/rng: next()', () => {
  it('is uniform float in [0, 1), never 1', () => {
    const rng = createRng('float-range');
    let min = 1;
    let max = 0;
    for (let i = 0; i < 20_000; i += 1) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeLessThan(0.01);
    expect(max).toBeGreaterThan(0.99);
  });

  it('has a mean close to 0.5 over 50k draws', () => {
    const rng = createRng('float-mean');
    let sum = 0;
    for (let i = 0; i < 50_000; i += 1) sum += rng.next();
    expect(sum / 50_000).toBeGreaterThan(0.49);
    expect(sum / 50_000).toBeLessThan(0.51);
  });
});

describe('core/rng: int()', () => {
  it('returns inclusive integers within [min, max]', () => {
    const rng = createRng('int-bounds');
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i += 1) {
      const v = rng.int(3, 7);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(7);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6, 7]);
  });

  it('supports min === max and reversed bounds', () => {
    const rng = createRng('int-degenerate');
    expect(rng.int(5, 5)).toBe(5);
    expect(rng.int(0, 0)).toBe(0);
    expect(rng.int(10, 2)).toBeGreaterThanOrEqual(2);
    expect(rng.int(10, 2)).toBeLessThanOrEqual(10);
  });

  it('rejects empty or non-finite ranges with RangeError', () => {
    const rng = createRng('int-error');
    expect(() => rng.int(Number.NaN, 5)).toThrow(RangeError);
    expect(() => rng.int(0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => rng.int(0.2, 0.8)).toThrow(RangeError);
  });
});

describe('core/rng: chance()', () => {
  it('chance(0) is always false and chance(1) is always true', () => {
    const rng = createRng('chance-edges');
    for (let i = 0; i < 200; i += 1) {
      expect(rng.chance(0)).toBe(false);
      expect(rng.chance(1)).toBe(true);
    }
  });

  it('clamps out-of-range probabilities', () => {
    const rng = createRng('chance-clamp');
    for (let i = 0; i < 100; i += 1) {
      expect(rng.chance(-2)).toBe(false);
      expect(rng.chance(3)).toBe(true);
      expect(rng.chance(Number.NaN)).toBe(false);
    }
  });

  it('matches the requested probability within tolerance', () => {
    const rng = createRng('chance-dist');
    let hits = 0;
    const n = 20_000;
    for (let i = 0; i < n; i += 1) {
      if (rng.chance(0.25)) hits += 1;
    }
    expect(hits / n).toBeGreaterThan(0.23);
    expect(hits / n).toBeLessThan(0.27);
  });

  it('always advances the underlying stream (edges included)', () => {
    const a = createRng(55);
    const b = createRng(55);
    a.chance(0);
    a.chance(1);
    const after = a.next();
    b.next();
    b.next();
    expect(after).toBe(b.next());
  });
});

describe('core/rng: pick()', () => {
  it('picks only elements from a non-empty list and reaches all of them', () => {
    const rng = createRng('pick-list');
    const items = ['x', 'y', 'z'] as const;
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      const picked = rng.pick(items);
      expect(items).toContain(picked);
      seen.add(picked);
    }
    expect(seen.size).toBe(3);
  });

  it('throws a clear error on an empty list', () => {
    const rng = createRng('pick-empty');
    expect(() => rng.pick([])).toThrow(/empty/i);
  });

  it('is close to uniform across four options', () => {
    const rng = createRng('pick-uniform');
    const counts = [0, 0, 0, 0];
    const n = 20_000;
    for (let i = 0; i < n; i += 1) {
      const index = rng.int(0, 3);
      counts[index] = (counts[index] ?? 0) + 1;
    }
    for (const c of counts) {
      expect(c / n).toBeGreaterThan(0.23);
      expect(c / n).toBeLessThan(0.27);
    }
  });

  it('can pick from a frozen readonly array', () => {
    const rng = createRng('pick-frozen');
    const items = Object.freeze(['only']) as readonly string[];
    expect(rng.pick(items)).toBe('only');
  });
});
