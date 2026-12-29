import { describe, expect, it } from 'vitest';
import {
  createNavGrid,
  findPath,
  hasLineOfSight,
  inBounds,
  isBlockedCell,
  lineCells,
} from '../../src/core/navigation';
import { AI } from '../../src/data/balance';

function gridFromStrings(rows: string[]): ReturnType<typeof createNavGrid> {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const blocked: boolean[] = [];
  for (const row of rows) {
    for (const ch of row) blocked.push(ch === '#');
  }
  return createNavGrid(width, height, blocked);
}

describe('navigation', () => {
  it('creates grid and bounds/blocked checks treat outside as blocked', () => {
    const nav = createNavGrid(3, 2, [false, true, false, false, false, true]);
    expect(nav.width).toBe(3);
    expect(nav.height).toBe(2);
    expect(nav.blocked).toEqual([false, true, false, false, false, true]);
    expect(inBounds(nav, 0, 0)).toBe(true);
    expect(inBounds(nav, 3, 0)).toBe(false);
    expect(isBlockedCell(nav, -1, 0)).toBe(true);
    expect(isBlockedCell(nav, 1, 0)).toBe(true);
    expect(isBlockedCell(nav, 0, 0)).toBe(false);
  });

  it('finds straight path including start and goal and handles start===goal', () => {
    const nav = createNavGrid(5, 3);
    const path = findPath(nav, { x: 0, y: 1 }, { x: 4, y: 1 });
    expect(path).not.toBeNull();
    expect(path?.[0]).toEqual({ x: 0, y: 1 });
    expect(path?.[path.length - 1]).toEqual({ x: 4, y: 1 });
    expect(path?.length).toBe(5);

    expect(findPath(nav, { x: 2, y: 1 }, { x: 2, y: 1 })).toEqual([{ x: 2, y: 1 }]);
  });

  it('routes around walls and never cuts diagonally through wall corners', () => {
    const nav = gridFromStrings(['.......', '#####..', '.......', '..#####', '.......']);
    const start = { x: 0, y: 0 };
    const goal = { x: 6, y: 4 };
    const path = findPath(nav, start, goal);
    expect(path).not.toBeNull();
    for (const step of path ?? []) {
      expect(isBlockedCell(nav, step.x, step.y)).toBe(false);
    }
    // Verify adjacency & no corner cutting
    for (let i = 1; i < (path?.length ?? 0); i += 1) {
      const prev = path?.[i - 1];
      const cur = path?.[i];
      if (!prev || !cur) continue;
      const dx = Math.abs(cur.x - prev.x);
      const dy = Math.abs(cur.y - prev.y);
      expect(dx).toBeLessThanOrEqual(1);
      expect(dy).toBeLessThanOrEqual(1);
      expect(dx + dy).toBeGreaterThanOrEqual(1);
      if (dx === 1 && dy === 1) {
        expect(isBlockedCell(nav, prev.x, cur.y)).toBe(false);
        expect(isBlockedCell(nav, cur.x, prev.y)).toBe(false);
      }
    }

    // Tight diagonal crack between two diagonally touching walls cannot be crossed
    const crack = gridFromStrings(['.#', '#.']);
    expect(findPath(crack, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
  });

  it('returns null for unreachable, blocked endpoints, or node budget exhaustion', () => {
    const sealed = gridFromStrings(['..#..', '..#..', '..#..']);
    expect(findPath(sealed, { x: 0, y: 0 }, { x: 4, y: 0 })).toBeNull();
    expect(findPath(sealed, { x: 2, y: 0 }, { x: 0, y: 0 })).toBeNull();
    expect(findPath(sealed, { x: -1, y: 0 }, { x: 0, y: 0 })).toBeNull();

    // Large open room: tiny budget stops before reaching far goal
    const big = createNavGrid(40, 40);
    expect(findPath(big, { x: 0, y: 0 }, { x: 39, y: 39 }, 10)).toBeNull();
    expect(AI.maxPathNodes).toBeGreaterThan(0);
  });

  it('checks line of sight along integer cells including blocked endpoints', () => {
    const nav = gridFromStrings(['.....', '..#..', '.....']);
    expect(hasLineOfSight(nav, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true);
    expect(hasLineOfSight(nav, { x: 0, y: 1 }, { x: 4, y: 1 })).toBe(false);
    expect(hasLineOfSight(nav, { x: 2, y: 1 }, { x: 0, y: 1 })).toBe(false);
    expect(hasLineOfSight(nav, { x: 0, y: 0 }, { x: -1, y: 0 })).toBe(false);

    expect(lineCells({ x: 0, y: 0 }, { x: 3, y: 0 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);
  });
});
