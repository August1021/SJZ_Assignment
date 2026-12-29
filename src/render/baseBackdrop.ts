/**
 * Static "forward base" backdrop (baked once by BaseScene into a single
 * CanvasTexture). Pure canvas 2D drawing on top of the gfx catalog:
 *  - 30×20 tile night outpost: grass perimeter, dirt trail, metal-walled yard,
 *    stone plaza + central beacon pad;
 *  - hand placed crates / barrels / cabinets / safe / barriers / bushes.
 *
 * It is intentionally low-key: the DOM base UI is expected to sit on top of it,
 * but if the overlay is translucent (or the canvas is seen briefly during
 * transitions) there is still a believable SJZ camp behind it.
 */

import { tileTextureKey } from './worldTexture';
import type { TextureSourceLookup } from './worldTexture';

export const BASE_COLS = 30;
export const BASE_ROWS = 20;
export const BASE_TILE = 32;
export const BASE_WIDTH = BASE_COLS * BASE_TILE;
export const BASE_HEIGHT = BASE_ROWS * BASE_TILE;

/** Centre of the plaza beacon in world pixels (also used for the pulse glow). */
export const BASE_BEACON = { x: 496, y: 336 } as const;

/** Small label painted under the scene (Phaser Text, not baked). */
export const BASE_CAPTION = 'SJZ // FORWARD BASE 07';

type BaseGroundChar = '.' | '~' | ',' | '=' | '%';

/**
 * Build the 30×20 static ground layout. Exposed for tests/inspection so the
 * dimensions and the compound footprint can be asserted without Phaser.
 */
export function buildBaseGround(): string[] {
  const grid: BaseGroundChar[][] = Array.from({ length: BASE_ROWS }, () =>
    Array.from({ length: BASE_COLS }, (): BaseGroundChar => '.'),
  );

  const set = (col: number, row: number, ch: BaseGroundChar): void => {
    if (col < 0 || row < 0 || col >= BASE_COLS || row >= BASE_ROWS) return;
    const line = grid[row];
    if (line === undefined) return;
    line[col] = ch;
  };

  // Dirt trail from the south gate down to the edge of the canvas.
  for (let row = 17; row < BASE_ROWS; row += 1) {
    for (let col = 12; col <= 17; col += 1) set(col, row, '~');
  }
  // Small dirt apron left/right of the trail at the bottom.
  for (let col = 10; col <= 19; col += 1) {
    set(col, 18, '~');
    set(col, 19, '~');
  }

  // Fortified compound: metal wall ring (cols 4..25, rows 2..17).
  for (let row = 2; row <= 17; row += 1) {
    for (let col = 4; col <= 25; col += 1) {
      const border = row === 2 || row === 17 || col === 4 || col === 25;
      if (!border) {
        set(col, row, '=');
        continue;
      }
      const southGate = row === 17 && col >= 13 && col <= 16;
      set(col, row, southGate ? ',' : '%');
    }
  }

  // Central stone plaza.
  for (let row = 6; row <= 13; row += 1) {
    for (let col = 9; col <= 20; col += 1) set(col, row, ',');
  }
  // North/south stone lane from the gate into the plaza.
  for (let row = 3; row <= 5; row += 1) {
    for (let col = 14; col <= 15; col += 1) set(col, row, ',');
  }
  for (let row = 14; row <= 16; row += 1) {
    for (let col = 14; col <= 15; col += 1) set(col, row, ',');
  }
  // East/west stone lanes across the yard.
  for (let col = 5; col <= 8; col += 1) {
    set(col, 9, ',');
    set(col, 10, ',');
  }
  for (let col = 21; col <= 24; col += 1) {
    set(col, 9, ',');
    set(col, 10, ',');
  }

  return grid.map((line) => line.join(''));
}

interface BaseProp {
  readonly key: string;
  /** Top-left tile of the prop (1×1 unless the texture is 32×64). */
  readonly col: number;
  readonly row: number;
  /** Optional alpha override for decor (0..1). */
  readonly alpha?: number;
}

/** Hand placed props. All keys are real gfx catalog entries. */
const BASE_PROPS: readonly BaseProp[] = [
  // North-west storage corner.
  { key: 'crate_wood', col: 6, row: 4 },
  { key: 'crate_wood', col: 7, row: 4 },
  { key: 'crate_wood', col: 6, row: 5 },
  { key: 'prop_barrel', col: 8, row: 4 },
  { key: 'safe', col: 8, row: 3 },
  // North-east command / vault corner.
  { key: 'cabinet_tool', col: 20, row: 3 },
  { key: 'safe', col: 22, row: 4 },
  { key: 'crate_wood', col: 23, row: 5 },
  { key: 'prop_barrel', col: 23, row: 3 },
  // South-west return station.
  { key: 'crate_wood', col: 6, row: 14 },
  { key: 'crate_wood', col: 7, row: 14 },
  { key: 'crate_wood', col: 6, row: 15 },
  { key: 'prop_barrel', col: 8, row: 15 },
  // South-east checkpoint.
  { key: 'prop_barrier', col: 21, row: 15 },
  { key: 'prop_barrier', col: 22, row: 15 },
  { key: 'prop_barrel', col: 23, row: 14 },
  { key: 'prop_barrel', col: 24, row: 14 },
  // Lane ends / quiet details.
  { key: 'crate_wood', col: 5, row: 10 },
  { key: 'crate_wood', col: 24, row: 10 },
  { key: 'cabinet_tool', col: 5, row: 12 },
  // Outside the walls: foliage and a few scattered drums.
  { key: 'prop_bush', col: 1, row: 1, alpha: 0.9 },
  { key: 'prop_bush', col: 7, row: 1, alpha: 0.9 },
  { key: 'prop_bush', col: 12, row: 1, alpha: 0.9 },
  { key: 'prop_bush', col: 18, row: 1, alpha: 0.9 },
  { key: 'prop_bush', col: 24, row: 1, alpha: 0.9 },
  { key: 'prop_bush', col: 28, row: 2, alpha: 0.9 },
  { key: 'prop_bush', col: 1, row: 7, alpha: 0.9 },
  { key: 'prop_bush', col: 28, row: 8, alpha: 0.9 },
  { key: 'prop_bush', col: 1, row: 14, alpha: 0.9 },
  { key: 'prop_bush', col: 28, row: 15, alpha: 0.9 },
  { key: 'prop_bush', col: 2, row: 18, alpha: 0.9 },
  { key: 'prop_bush', col: 6, row: 18, alpha: 0.9 },
  { key: 'prop_bush', col: 22, row: 18, alpha: 0.9 },
  { key: 'prop_bush', col: 27, row: 18, alpha: 0.9 },
  { key: 'prop_barrel', col: 3, row: 16 },
  { key: 'prop_barrel', col: 27, row: 16 },
];

/** Return the baked ground rows (used by tests / notes). */
export const BASE_GROUND_ROWS: readonly string[] = buildBaseGround();

/**
 * Paint the whole static base backdrop into a 960×640 context.
 * Returns counters so callers can detect a broken gfx catalog.
 */
export function paintBaseBackdrop(
  ctx: CanvasRenderingContext2D,
  lookup: TextureSourceLookup,
): { drawn: number; missing: number } {
  let drawn = 0;
  let missing = 0;

  const draw = (key: string, x: number, y: number, w: number, h: number): boolean => {
    const source = lookup(key);
    if (source === null) {
      missing += 1;
      return false;
    }
    ctx.drawImage(source, x, y, w, h);
    drawn += 1;
    return true;
  };

  for (let row = 0; row < BASE_ROWS; row += 1) {
    const line = BASE_GROUND_ROWS[row] ?? '';
    for (let col = 0; col < BASE_COLS; col += 1) {
      const ch = line.charAt(col) as BaseGroundChar;
      if (ch !== '.' && ch !== '~' && ch !== ',' && ch !== '=' && ch !== '%') continue;
      draw(tileTextureKey(ch, col, row), col * BASE_TILE, row * BASE_TILE, BASE_TILE, BASE_TILE);
    }
  }

  for (const prop of BASE_PROPS) {
    const source = lookup(prop.key);
    if (source === null) {
      missing += 1;
      continue;
    }
    const h = prop.key === 'cabinet_tool' ? 64 : 32;
    ctx.globalAlpha = prop.alpha ?? 1;
    ctx.drawImage(source, prop.col * BASE_TILE, prop.row * BASE_TILE, BASE_TILE, h);
    ctx.globalAlpha = 1;
    drawn += 1;
  }

  // Low-key night grade + radial vignette so the compound center reads best.
  ctx.fillStyle = 'rgba(11, 14, 19, 0.18)';
  ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
  const vignette = ctx.createRadialGradient(
    BASE_WIDTH / 2,
    BASE_HEIGHT / 2,
    180,
    BASE_WIDTH / 2,
    BASE_HEIGHT / 2,
    640,
  );
  vignette.addColorStop(0, 'rgba(11, 14, 19, 0)');
  vignette.addColorStop(0.62, 'rgba(11, 14, 19, 0.28)');
  vignette.addColorStop(1, 'rgba(4, 6, 10, 0.82)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

  // Painted beacon pad ring (the glowing beacon sprite itself is live, not baked).
  ctx.strokeStyle = 'rgba(242, 178, 51, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(BASE_BEACON.x - 46, BASE_BEACON.y - 46, 92, 92);
  ctx.strokeStyle = 'rgba(242, 178, 51, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(BASE_BEACON.x - 56, BASE_BEACON.y - 56, 112, 112);

  return { drawn, missing };
}
