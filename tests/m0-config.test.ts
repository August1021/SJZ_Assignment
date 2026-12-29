import { describe, expect, it } from 'vitest';

import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  GAME_HEIGHT,
  GAME_WIDTH,
  M0_MAP,
  M0_PLAYER_START,
  TILE_META,
  PERFORMANCE_BUDGET,
  TILE_SIZE,
  cssColor,
  isWalkable,
  tileAt,
  tryMovePlayer,
  validateM0Map,
  worldToGrid,
  gridToWorld,
  formatSteps,
  formatGridPoint,
} from '../src/config';

describe('M0 board shape and map validation', () => {
  it('uses a 30×20 grid of 32px tiles at 960×640', () => {
    expect(TILE_SIZE).toBe(32);
    expect(M0_MAP).toHaveLength(20);
    for (const row of M0_MAP) expect(row).toHaveLength(30);
    expect(BOARD_WIDTH).toBe(GAME_WIDTH);
    expect(BOARD_HEIGHT).toBe(GAME_HEIGHT);
    expect(GAME_WIDTH).toBe(960);
    expect(GAME_HEIGHT).toBe(640);
  });

  it('accepts the shipped M0 map and rejects invalid maps', () => {
    expect(validateM0Map()).toEqual([]);
    const broken = ['P#', '...'];
    const errors = validateM0Map(broken);
    expect(errors.length).toBeGreaterThanOrEqual(2);
    expect(errors.some((message) => message.includes('行数'))).toBe(true);
  });

  it('has exactly one walkable spawn and recognises blocking tiles', () => {
    expect(M0_PLAYER_START).toEqual({ col: 14, row: 10 });
    expect(isWalkable(14, 10)).toBe(true);
    expect(isWalkable(0, 0)).toBe(false);
    expect(isWalkable(14, 0)).toBe(false);
    expect(tileAt(0, 0)).toBe('#');
    expect(TILE_META['#'].blocking).toBe('wall');
    expect(TILE_META['.'].blocking).toBeNull();
    expect(tileAt(-1, 0)).toBeNull();
  });

  it('moves one grid cell to a walkable target without mutating input', () => {
    const from = { col: 14, row: 10 };
    const result = tryMovePlayer(from, 'right');
    expect(result).toEqual({
      moved: true,
      from: { col: 14, row: 10 },
      to: { col: 15, row: 10 },
      direction: 'right',
      blockedBy: null,
    });
    expect(from).toEqual({ col: 14, row: 10 });
  });

  it('refuses walls and out-of-bounds moves', () => {
    expect(tryMovePlayer({ col: 1, row: 1 }, 'up').blockedBy).toBe('wall');
    expect(tryMovePlayer({ col: 0, row: 1 }, 'left').blockedBy).toBe('out-of-bounds');
    expect(tryMovePlayer({ col: 1, row: 1 }, 'up').to).toEqual({ col: 1, row: 1 });
  });
});

describe('M0 pure helpers and performance budgets', () => {
  it('converts between grid and pixel coordinates', () => {
    expect(gridToWorld({ col: 15, row: 10 })).toEqual({ x: 496, y: 336 });
    expect(worldToGrid(496, 336)).toEqual({ col: 15, row: 10 });
    expect(formatGridPoint({ col: 15, row: 10 })).toBe('15,10');
    expect(formatSteps(7)).toBe('007');
    expect(formatSteps(-2)).toBe('000');
  });

  it('formats palette colours as CSS hex', () => {
    expect(cssColor(0x2fc4ff)).toBe('#2fc4ff');
    expect(cssColor(0x000000)).toBe('#000000');
  });

  it('keeps the documented performance budgets numeric and in range', () => {
    expect(PERFORMANCE_BUDGET.targetFps).toBe(60);
    expect(PERFORMANCE_BUDGET.frameP95Ms).toBeLessThanOrEqual(16.7);
    expect(PERFORMANCE_BUDGET.verticalSliceFrameP95Ms).toBeLessThanOrEqual(20);
    expect(PERFORMANCE_BUDGET.maxBullets).toBe(200);
    expect(PERFORMANCE_BUDGET.maxEnemies).toBe(20);
    expect(PERFORMANCE_BUDGET.maxParticles).toBe(500);
    expect(PERFORMANCE_BUDGET.firstLoadGzipKb).toBe(1536);
  });
});
