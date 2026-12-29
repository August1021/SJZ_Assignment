import { describe, expect, it } from 'vitest';

import type { MainMapData } from '../data/map';
import { FOG_HIDDEN_PIXEL, FOG_RIM_PIXEL, applyFogToImageData, computeFogMask } from './fog';

function makeMap(rows: string[]): MainMapData {
  return {
    width: rows[0]?.length ?? 0,
    height: rows.length,
    tileSize: 32,
    rows,
    playerSpawn: { x: 16, y: 16 },
    zones: [],
    containers: [],
    enemySpawns: [],
    extracts: [],
  };
}

const ROOM: MainMapData = makeMap(['#####', '#...#', '#.#.#', '#...#', '#####']);

function index(mask: { cols: number }, sx: number, sy: number): number {
  return sy * mask.cols + sx;
}

describe('computeFogMask', () => {
  it('uses 16px sub-cells for the 80x64 fixture', () => {
    const mask = computeFogMask({ isPositionVisible: () => false }, ROOM, 40, 40);
    expect(mask.cellSize).toBe(16);
    expect(mask.cols).toBe(10);
    expect(mask.rows).toBe(10);
    expect(mask.visible.length).toBe(100);
    expect(Array.from(mask.visible).every((v) => v === 0)).toBe(true);
  });

  it('reveals visible sub-cells and whole wall tiles that border them', () => {
    // Only the interior tile at (1,1) is "visible" (its 4 sub-cells).
    const mask = computeFogMask(
      {
        isPositionVisible: (x, y) => x >= 32 && x < 64 && y >= 32 && y < 64,
      },
      ROOM,
      40,
      40,
    );
    for (let sy = 2; sy < 4; sy += 1) {
      for (let sx = 2; sx < 4; sx += 1) {
        expect(mask.visible[index(mask, sx, sy)]).toBe(1);
      }
    }
    // (1,1) touches border tiles (0,0)-(2,2) via 8-neighbour wall reveal; they
    // become fully visible. Far wall tiles stay hidden.
    expect(mask.visible[index(mask, 0, 0)]).toBe(1); // wall tile (0,0)
    expect(mask.visible[index(mask, 1, 0)]).toBe(1); // wall tile (0,1) -> subcell (1,0)
    expect(mask.visible[index(mask, 6, 0)]).toBe(0); // far top border
    expect(mask.visible[index(mask, 8, 6)]).toBe(0); // far bottom-right border
    // Interior wall at (2,2) is adjacent diagonally to visible tile (1,1).
    expect(mask.visible[index(mask, 5, 5)]).toBe(1);
    // Interior floor at tile (3,3) is not visible and not a wall.
    expect(mask.visible[index(mask, 6, 6)]).toBe(0);
  });

  it('does not reveal walls that are not adjacent to any visible cell', () => {
    // Distance-based visibility around the centre of a plain 7x7 room.
    const room = makeMap([
      '#######',
      '#.....#',
      '#.....#',
      '#.....#',
      '#.....#',
      '#.....#',
      '#######',
    ]);
    const cx = 112;
    const cy = 112;
    const radius = 30;
    const mask = computeFogMask(
      { isPositionVisible: (x, y) => Math.hypot(x - cx, y - cy) <= radius },
      room,
      cx,
      cy,
      { subcell: 16 },
    );
    // Every visible non-wall sub-cell centre must be inside the radius.
    for (let sy = 0; sy < mask.rows; sy += 1) {
      for (let sx = 0; sx < mask.cols; sx += 1) {
        if (mask.visible[sy * mask.cols + sx] !== 1) continue;
        const wx = (sx + 0.5) * 16;
        const wy = (sy + 0.5) * 16;
        const isWallCell = wx < 32 || wx >= 224 || wy < 32 || wy >= 224;
        if (!isWallCell) {
          expect(Math.hypot(wx - cx, wy - cy)).toBeLessThanOrEqual(radius);
        }
      }
    }
    // Centre is visible; the far room corners are not; border wall far from the
    // lit core stays hidden (not adjacent to any visible tile).
    expect(mask.visible[index(mask, 7, 7)]).toBe(1);
    expect(mask.visible[index(mask, 1, 1)]).toBe(0); // tile (0,0) top-left corner wall
    expect(mask.visible[index(mask, 12, 12)]).toBe(0); // tile (6,6) bottom-right wall
  });

  it('keeps the player position out of the mask state (pure)', () => {
    const visibility = { isPositionVisible: () => true };
    const a = computeFogMask(visibility, ROOM, 40, 40);
    const b = computeFogMask(visibility, ROOM, 40, 40);
    expect(Array.from(a.visible)).toEqual(Array.from(b.visible));
    expect(Array.from(a.visible).some((v) => v === 1)).toBe(true);
  });

  it('rejects a sub-cell size that does not divide the tile size', () => {
    expect(() =>
      computeFogMask({ isPositionVisible: () => true }, ROOM, 40, 40, { subcell: 10 }),
    ).toThrow();
  });
});

describe('applyFogToImageData', () => {
  it('writes dark hidden pixels, transparent interior and a dim rim', () => {
    // A 9x9 room: a small distance-limited circle around (80,80) is visible.
    const room = makeMap([
      '#########',
      '#.......#',
      '#.......#',
      '#.......#',
      '#.......#',
      '#.......#',
      '#.......#',
      '#.......#',
      '#########',
    ]);
    const mask = computeFogMask(
      { isPositionVisible: (x, y) => Math.hypot(x - 80, y - 80) <= 30 },
      room,
      80,
      80,
      { subcell: 16 },
    );
    const pixels = new Uint8ClampedArray(mask.cols * mask.rows * 4);
    applyFogToImageData(mask, pixels);

    // Subcell (4,4) is inside the lit block and has visible 4-neighbours.
    const interior = index(mask, 4, 4) * 4;
    expect(mask.visible[index(mask, 4, 4)]).toBe(1);
    expect(pixels[interior + 3]).toBe(0);
    // Subcell (3,4) is visible but touches hidden sub-cells -> dim rim.
    const rim = index(mask, 3, 4) * 4;
    expect(mask.visible[index(mask, 3, 4)]).toBe(1);
    expect(pixels[rim + 3]).toBe(FOG_RIM_PIXEL[3]);
    // A far border wall sub-cell stays hidden and gets the dark mask.
    const hidden = index(mask, 1, 16) * 4;
    expect(mask.visible[index(mask, 1, 16)]).toBe(0);
    expect(pixels[hidden + 3]).toBe(FOG_HIDDEN_PIXEL[3]);
    expect(pixels[hidden]).toBe(FOG_HIDDEN_PIXEL[0]);
  });
});
