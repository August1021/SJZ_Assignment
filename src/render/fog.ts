/**
 * Blocky fog-of-war mask computation (pure — no Phaser, no DOM).
 *
 * The sim owns the actual visibility rules (`RaidSimulation.isPositionVisible`:
 * 90px close radius + 95° view cone + wall line of sight). This module only
 * samples that predicate on a sub-tile grid so the scene can paint a crisp
 * square-edged mask:
 *
 *   1. Sample the centre of every non-wall sub-cell within sight range.
 *   2. Any wall tile that touches a visible tile (8-neighbour) is revealed as a
 *      whole tile — `isPositionVisible` rightly rejects wall cells as targets,
 *      but a wall you are standing next to must still be readable.
 *
 * At the default 16px sub-cell a 72×48 map is 144×96 mask entries; rebuilding
 * that at ~10Hz is cheap and keeps the fog edge less jagged than 32px blocks.
 */

import { isWallTile } from '../data/map';
import type { MainMapData } from '../data/map';
import { FOG_VIEW } from '../sim/constants';

/** Structural slice of the simulation needed for visibility sampling. */
export interface FogVisibilityQuery {
  isPositionVisible(x: number, y: number): boolean;
}

export interface FogMask {
  /** World pixels per mask entry. */
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  /** 1 = visible, 0 = hidden. Row-major, length = cols * rows. */
  readonly visible: Uint8Array;
}

export interface FogMaskOptions {
  /** Sub-cell size in world pixels (must divide `map.tileSize`). Default 16. */
  readonly subcell?: number;
  /** Quick reject radius; defaults to the sim's sight range. */
  readonly range?: number;
}

export const DEFAULT_FOG_SUBCELL = 16;

/**
 * Build a full-map fog mask for the player's current position and facing.
 * Deterministic for a given sim state (no randomness / time).
 */
export function computeFogMask(
  query: FogVisibilityQuery,
  map: MainMapData,
  playerX: number,
  playerY: number,
  options: FogMaskOptions = {},
): FogMask {
  const subcell = options.subcell ?? DEFAULT_FOG_SUBCELL;
  const range = options.range ?? FOG_VIEW.range;
  if (!Number.isInteger(subcell) || subcell <= 0 || map.tileSize % subcell !== 0) {
    throw new Error(
      `computeFogMask: subcell ${String(subcell)} must be a positive divisor of tileSize ${map.tileSize}`,
    );
  }

  const perTile = map.tileSize / subcell;
  const cols = map.width * perTile;
  const rows = map.height * perTile;
  const visible = new Uint8Array(cols * rows);
  if (!Number.isFinite(playerX) || !Number.isFinite(playerY)) {
    return { cellSize: subcell, cols, rows, visible };
  }

  const maxDistSq = range * range;

  // Pass 1 — sample the visibility predicate on non-wall sub-cell centres.
  for (let sy = 0; sy < rows; sy += 1) {
    const wy = (sy + 0.5) * subcell;
    const tileRow = Math.floor(wy / map.tileSize);
    const line = map.rows[tileRow] ?? '';
    for (let sx = 0; sx < cols; sx += 1) {
      const wx = (sx + 0.5) * subcell;
      const tileCol = Math.floor(wx / map.tileSize);
      if (isWallTile(line.charAt(tileCol))) continue;
      const dx = wx - playerX;
      const dy = wy - playerY;
      if (dx * dx + dy * dy > maxDistSq) continue;
      if (query.isPositionVisible(wx, wy)) visible[sy * cols + sx] = 1;
    }
  }

  // Pass 2 — reveal entire wall tiles that border any visible tile.
  const tileVisible = new Uint8Array(map.width * map.height);
  for (let sy = 0; sy < rows; sy += 1) {
    for (let sx = 0; sx < cols; sx += 1) {
      if (visible[sy * cols + sx] !== 1) continue;
      tileVisible[Math.floor(sy / perTile) * map.width + Math.floor(sx / perTile)] = 1;
    }
  }

  for (let ty = 0; ty < map.height; ty += 1) {
    const line = map.rows[ty] ?? '';
    for (let tx = 0; tx < map.width; tx += 1) {
      if (!isWallTile(line.charAt(tx))) continue;
      let touches = false;
      for (let oy = -1; oy <= 1 && !touches; oy += 1) {
        const ny = ty + oy;
        if (ny < 0 || ny >= map.height) continue;
        for (let ox = -1; ox <= 1; ox += 1) {
          const nx = tx + ox;
          if (nx < 0 || nx >= map.width) continue;
          if (tileVisible[ny * map.width + nx] === 1) {
            touches = true;
            break;
          }
        }
      }
      if (!touches) continue;
      for (let sy = ty * perTile; sy < (ty + 1) * perTile; sy += 1) {
        for (let sx = tx * perTile; sx < (tx + 1) * perTile; sx += 1) {
          visible[sy * cols + sx] = 1;
        }
      }
    }
  }

  return { cellSize: subcell, cols, rows, visible };
}

/** Hidden pixel: very dark, slightly translucent so the world never goes pure black. */
export const FOG_HIDDEN_PIXEL = [4, 6, 10, 246] as const;
/** Rim pixel: visible cell touching the dark; adds a soft blocky falloff. */
export const FOG_RIM_PIXEL = [6, 9, 14, 104] as const;

/**
 * Write RGBA mask pixels into `pixels` (length = cols * rows * 4).
 * Hidden cells get the dark mask; visible border cells get a subtle rim; the
 * interior of the lit area is fully transparent.
 */
export function applyFogToImageData(mask: FogMask, pixels: Uint8ClampedArray): void {
  const { cols, rows, visible } = mask;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const i = y * cols + x;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (visible[i] !== 1) {
        r = FOG_HIDDEN_PIXEL[0];
        g = FOG_HIDDEN_PIXEL[1];
        b = FOG_HIDDEN_PIXEL[2];
        a = FOG_HIDDEN_PIXEL[3];
      } else {
        const left = x > 0 ? (visible[i - 1] ?? 0) : 0;
        const right = x < cols - 1 ? (visible[i + 1] ?? 0) : 0;
        const up = y > 0 ? (visible[i - cols] ?? 0) : 0;
        const down = y < rows - 1 ? (visible[i + cols] ?? 0) : 0;
        if (left !== 1 || right !== 1 || up !== 1 || down !== 1) {
          r = FOG_RIM_PIXEL[0];
          g = FOG_RIM_PIXEL[1];
          b = FOG_RIM_PIXEL[2];
          a = FOG_RIM_PIXEL[3];
        }
      }
      const p = i * 4;
      pixels[p] = r;
      pixels[p + 1] = g;
      pixels[p + 2] = b;
      pixels[p + 3] = a;
    }
  }
}
