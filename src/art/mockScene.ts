/**
 * M0-02 mock scene — an original 24×15-tile gameplay vignette composed ONLY from
 * the procedural block-art catalog (plus the 3×5 preview font for two labels).
 *
 * It demonstrates how the kit is meant to be used by M1/M2 scenes:
 *   terrain layers → 2.5D walls → containers/props → pickups → characters →
 *   combat FX → small HUD pieces.
 *
 * Output: src/art/preview/mock-scene.png (1536×960, 2× nearest upscale).
 */

import { renderBlockTexture } from '../gfx/catalog.ts';
import type { BlockTextureKey } from '../gfx/catalog.ts';
import { PixelBuffer } from '../gfx/pixelBuffer.ts';
import { drawText, textWidth } from './pixelFont.ts';

const COLS = 24;
const ROWS = 15;
const TILE = 32;
const WIDTH = COLS * TILE;
const HEIGHT = ROWS * TILE;

type TilePoint = readonly [col: number, row: number];
type PixelPoint = readonly [x: number, y: number];

const cache = new Map<BlockTextureKey, PixelBuffer>();
function tex(key: BlockTextureKey): PixelBuffer {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const buf = renderBlockTexture(key);
  cache.set(key, buf);
  return buf;
}

function stampTile(map: PixelBuffer, key: BlockTextureKey, col: number, row: number): void {
  map.blit(tex(key), col * TILE, row * TILE);
}

function stampCenter(map: PixelBuffer, key: BlockTextureKey, x: number, y: number): void {
  const sprite = tex(key);
  map.blit(sprite, Math.round(x - sprite.width / 2), Math.round(y - sprite.height / 2));
}

/** Deterministic variant picker. */
function variant(seed: number, count: number): number {
  return ((seed * 1103515245 + 12345) >>> 16) % count;
}

function paintTerrain(map: PixelBuffer): void {
  // Base grass with deterministic a/b variant noise.
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const v = variant(c * 31 + r * 57 + 7, 5) === 0 ? 'tile_grass_b' : 'tile_grass';
      stampTile(map, v, c, r);
    }
  }

  // Dirt: west approach + north/south spurs + south service entrance.
  const dirt = (c: number, r: number): void => {
    stampTile(map, variant(c * 13 + r * 41 + 3, 4) === 0 ? 'tile_dirt_b' : 'tile_dirt', c, r);
  };
  for (let c = 0; c <= 11; c += 1) {
    dirt(c, 6);
    dirt(c, 7);
  }
  for (let r = 0; r <= 5; r += 1) {
    dirt(4, r);
    dirt(5, r);
  }
  for (let r = 8; r <= 14; r += 1) {
    for (let c = 16; c <= 19; c += 1) dirt(c, r);
  }

  // Stone interior of the west hall + corridor below the core.
  for (let r = 3; r <= 9; r += 1) {
    for (let c = 13; c <= 16; c += 1) {
      stampTile(map, variant(c * 19 + r * 29, 4) === 0 ? 'tile_stone_b' : 'tile_stone', c, r);
    }
  }
  for (let c = 17; c <= 21; c += 1) {
    stampTile(map, variant(c * 17 + 5, 4) === 0 ? 'tile_stone_b' : 'tile_stone', c, 9);
  }

  // Metal floor inside the core.
  for (let r = 4; r <= 7; r += 1) {
    for (let c = 18; c <= 20; c += 1) {
      stampTile(map, variant(c * 11 + r * 23 + 9, 4) === 0 ? 'tile_metal_b' : 'tile_metal', c, r);
    }
  }

  // Doors (walkable gaps in the perimeter): left 2-tile door and bottom 2-tile door.
  stampTile(map, 'tile_stone', 12, 6);
  stampTile(map, 'tile_stone', 12, 7);
  stampTile(map, 'tile_stone', 17, 10);
  stampTile(map, 'tile_stone', 18, 10);
  // Core doorway, two tiles in the metal west wall.
  stampTile(map, 'tile_metal', 17, 5);
  stampTile(map, 'tile_metal', 17, 6);

  // Stone perimeter walls — 1 tile thick.
  const stoneWall = (c: number, r: number): void => {
    stampTile(map, variant(c * 7 + r * 13 + 1, 5) === 0 ? 'wall_stone_b' : 'wall_stone', c, r);
  };
  for (let c = 12; c <= 22; c += 1) stoneWall(c, 2);
  for (let c = 12; c <= 16; c += 1) stoneWall(c, 10);
  for (let c = 19; c <= 22; c += 1) stoneWall(c, 10);
  for (let r = 2; r <= 5; r += 1) stoneWall(12, r);
  for (let r = 8; r <= 10; r += 1) stoneWall(12, r);
  for (let r = 2; r <= 10; r += 1) stoneWall(22, r);

  // Metal core walls.
  const metalWall = (c: number, r: number): void => {
    stampTile(map, variant(c * 5 + r * 17 + 2, 4) === 0 ? 'wall_metal_b' : 'wall_metal', c, r);
  };
  for (let c = 17; c <= 21; c += 1) metalWall(c, 3);
  for (let c = 17; c <= 21; c += 1) metalWall(c, 8);
  for (const r of [3, 4, 7, 8]) metalWall(17, r);
  for (let r = 3; r <= 8; r += 1) metalWall(21, r);
}

const BUSHES: readonly TilePoint[] = [
  [1, 1],
  [2, 1],
  [6, 1],
  [10, 1],
  [14, 1],
  [19, 1],
  [22, 1],
  [0, 4],
  [1, 12],
  [3, 12],
  [6, 13],
  [10, 13],
  [12, 13],
  [14, 14],
  [20, 13],
  [22, 13],
  [23, 4],
  [23, 8],
  [0, 10],
  [7, 13],
];

const BARRIERS: readonly TilePoint[] = [
  [7, 5],
  [8, 5],
];

export function buildMockScene(): PixelBuffer {
  cache.clear();
  const map = new PixelBuffer(WIDTH, HEIGHT);
  paintTerrain(map);

  // ── boundary foliage / cover ────────────────────────────────────────────────
  for (const [c, r] of BUSHES) stampTile(map, 'prop_bush', c, r);
  for (const [c, r] of BARRIERS) stampTile(map, 'prop_barrier', c, r);
  stampTile(map, 'prop_barrel', 10, 8);
  stampTile(map, 'prop_barrel', 11, 9);

  // ── west outdoor camp: crates, pickups, training dummy ─────────────────────
  stampTile(map, 'crate_wood', 2, 3);
  stampTile(map, 'crate_wood_open', 3, 3);
  stampCenter(map, 'enemy_dummy', 8 * TILE + 16, 2 * TILE + 16);
  stampCenter(map, 'enemy_raider_w', 10 * TILE + 16, 6 * TILE + 16);

  // ── building interior (west hall) ──────────────────────────────────────────
  stampTile(map, 'cabinet_tool', 13, 3);
  stampTile(map, 'crate_wood', 15, 3);
  stampTile(map, 'crate_wood_open', 15, 7);
  stampTile(map, 'cabinet_tool_open', 13, 8);
  stampCenter(map, 'corpse_guard', 16 * TILE + 16, 8 * TILE + 16);

  // ── metal core: loot + elite ───────────────────────────────────────────────
  stampTile(map, 'safe_open', 18, 4);
  stampTile(map, 'safe', 18, 7);
  stampCenter(map, 'corpse_elite', 20 * TILE + 16, 7 * TILE + 16);
  stampCenter(map, 'enemy_elite_w', 20 * TILE + 16, 5 * TILE + 16);

  // ── scattered pickups (icons read at 32px) ─────────────────────────────────
  stampCenter(map, 'pickup_pistol', 2 * TILE + 16, 5 * TILE + 16);
  stampCenter(map, 'pickup_rifle', 3 * TILE + 16, 4 * TILE + 16);
  stampCenter(map, 'pickup_armor', 6 * TILE + 16, 9 * TILE + 16);
  stampCenter(map, 'pickup_grenade', 5 * TILE + 16, 8 * TILE + 16);
  stampCenter(map, 'pickup_ration', 2 * TILE + 16, 8 * TILE + 16);
  stampCenter(map, 'pickup_medkit', 7 * TILE + 16, 10 * TILE + 16);
  stampCenter(map, 'pickup_ammo', 9 * TILE + 16, 10 * TILE + 16);
  stampCenter(map, 'pickup_valuable', 10 * TILE + 16, 10 * TILE + 16);
  stampCenter(map, 'pickup_bandage', 11 * TILE + 16, 9 * TILE + 16);
  stampCenter(map, 'pickup_keycard', 14 * TILE + 16, 9 * TILE + 16 + 3);
  stampCenter(map, 'corpse_raider', 8 * TILE + 16, 9 * TILE + 16);

  // ── extraction beacons: active outside camp, locked by the east corner ─────
  stampCenter(map, 'extract_beacon', 3 * TILE + 16, 10 * TILE + 16);
  stampCenter(map, 'extract_beacon_locked', 10 * TILE + 16, 2 * TILE + 16);

  // ── characters: player at the west door, guard returning fire ──────────────
  stampCenter(map, 'player_e', 13 * TILE + 16, 6 * TILE + 16);
  stampCenter(map, 'enemy_guard_w', 15 * TILE + 16, 5 * TILE + 16);

  // ── combat FX ───────────────────────────────────────────────────────────────
  // player -> guard tracer + muzzle flash + ejected casings
  stampCenter(map, 'muzzle_flash_2', 13 * TILE + 16 + 21, 6 * TILE + 16 - 1);
  stampCenter(map, 'bullet_player', 13 * TILE + 16 + 38, 6 * TILE + 16 - 11);
  stampCenter(map, 'bullet_player', 13 * TILE + 16 + 52, 6 * TILE + 16 - 19);
  stampCenter(map, 'hit_spark_2', 15 * TILE + 16 - 5, 5 * TILE + 16 + 4);
  stampCenter(map, 'bullet_enemy', 14 * TILE + 16 + 6, 5 * TILE + 16 + 18);
  stampCenter(map, 'shell_casing', 13 * TILE + 16 + 14, 6 * TILE + 16 + 16);
  stampCenter(map, 'shell_casing', 13 * TILE + 16 + 7, 6 * TILE + 16 + 22);
  // two fresh impacts on the north wall
  stampCenter(map, 'bullet_hole_1', 14 * TILE + 14, 2 * TILE + 14);
  stampCenter(map, 'bullet_hole_2', 15 * TILE + 22, 2 * TILE + 16);
  stampCenter(map, 'bullet_hole_3', 16 * TILE + 8, 2 * TILE + 20);
  stampCenter(map, 'crosshair', 15 * TILE + 20, 5 * TILE + 12);

  // ── small HUD overlays (prove the UI pieces compose with the scene) ────────
  // title strip (top-left)
  const title = 'M1/M2 MOCK SCENE - BLOCK ART KIT';
  const titleW = textWidth(title, 2) + 16;
  map.fillRect(0, 0, titleW, 20, 'abyss');
  map.fillRect(0, 19, titleW, 1, 'cyan');
  drawText(map, 8, 5, title, 'white', 2);

  // quality badge strip (top-right)
  const stripW = 5 * 20 + 8;
  const stripX = WIDTH - stripW - 6;
  map.fillRect(stripX, 6, stripW, 26, 'abyss');
  map.fillRect(stripX, 6, stripW, 1, 'gold');
  for (let i = 0; i < 5; i += 1) {
    stampCenter(map, `quality_badge_${i + 1}` as BlockTextureKey, stripX + 12 + i * 20, 19);
  }

  return map;
}

/** 2× nearest-neighbour upscaled mock scene for docs / evidence. */
export function buildMockScenePreview(): PixelBuffer {
  return buildMockScene().scaled(2);
}

// re-exported for callers that want the exact source dimensions
export const MOCK_SCENE_SIZE = { width: WIDTH * 2, height: HEIGHT * 2 } as const;
export type MockScenePoint = PixelPoint;
