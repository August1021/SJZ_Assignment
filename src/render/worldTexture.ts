/**
 * Static raid-map baking helpers (pure: no Phaser, no DOM at import time).
 *
 * The 72×48 map is drawn exactly once per raid into a single CanvasTexture by
 * the scene (`paintMapToCanvas`), then shown as one Image. Nothing here runs
 * per frame, and nothing here mutates the map data.
 */

import { TILE_META } from '../data/map';
import type { MainMapData, TileChar } from '../data/map';

/** Base tile keys that have a `_b` checker variant in the gfx catalog. */
const VARIANT_BASES: ReadonlySet<string> = new Set([
  'tile_grass',
  'tile_dirt',
  'tile_stone',
  'tile_metal',
  'wall_stone',
  'wall_metal',
]);

/**
 * Deterministic cell hash (stable across runs): about 1 in 5 cells uses the
 * alternative `_b` tile so grass/walls do not look mechanically tiled.
 */
export function cellVariant(col: number, row: number): 0 | 1 {
  const h = (Math.imul(col + 1, 73856093) ^ Math.imul(row + 7, 19349663)) >>> 0;
  return h % 5 === 0 ? 1 : 0;
}

/**
 * Resolve the real gfx-catalog texture key for a terrain tile at (col, row).
 * Walls use `wall_stone` / `wall_metal` from `TILE_META`, never the ground key.
 */
export function tileTextureKey(ch: TileChar, col: number, row: number): string {
  const base = TILE_META[ch].textureKey;
  if (cellVariant(col, row) === 1 && VARIANT_BASES.has(base)) return `${base}_b`;
  return base;
}

/** Resolve a texture key to a canvas-drawable source (scene supplies this). */
export type TextureSourceLookup = (key: string) => CanvasImageSource | null;

export interface MapPaintResult {
  readonly drawn: number;
  readonly missing: number;
}

/**
 * Draw every map cell (ground and walls) onto a 2D canvas context.
 * Returns counters so the caller can fail loudly if the gfx catalog is missing.
 */
export function paintMapToCanvas(
  ctx: CanvasRenderingContext2D,
  map: MainMapData,
  lookup: TextureSourceLookup,
): MapPaintResult {
  let drawn = 0;
  let missing = 0;
  const ts = map.tileSize;

  for (let row = 0; row < map.height; row += 1) {
    const line = map.rows[row] ?? '';
    const len = Math.min(map.width, line.length);
    for (let col = 0; col < len; col += 1) {
      const ch = line.charAt(col) as TileChar;
      if (!(ch in TILE_META)) continue;
      const source = lookup(tileTextureKey(ch, col, row));
      if (source === null) {
        missing += 1;
        continue;
      }
      ctx.drawImage(source, col * ts, row * ts, ts, ts);
      drawn += 1;
    }
  }

  return { drawn, missing };
}
