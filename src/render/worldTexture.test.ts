import { describe, expect, it } from 'vitest';

import { TILE_CHARS, TILE_META } from '../data/map';
import type { MainMapData } from '../data/map';
import { BLOCK_TEXTURE_KEYS, isBlockTextureKey } from '../gfx';
import { cellVariant, tileTextureKey } from './worldTexture';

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

describe('tileTextureKey', () => {
  it('maps every map tile char to an existing gfx catalog key', () => {
    for (const ch of TILE_CHARS) {
      for (let i = 0; i < 24; i += 1) {
        const key = tileTextureKey(ch, i * 3 + 1, i * 5 + 2);
        expect(isBlockTextureKey(key)).toBe(true);
        expect(BLOCK_TEXTURE_KEYS).toContain(key);
        const base = TILE_META[ch].textureKey;
        expect([base, `${base}_b`]).toContain(key);
      }
    }
  });

  it('is deterministic and actually uses the _b variants', () => {
    const keys = new Set<string>();
    for (let col = 0; col < 30; col += 1) {
      for (let row = 0; row < 20; row += 1) {
        const a = tileTextureKey('#', col, row);
        const b = tileTextureKey('#', col, row);
        expect(a).toBe(b);
        keys.add(a);
        expect(cellVariant(col, row)).toBe(cellVariant(col, row));
      }
    }
    expect(keys.has('wall_stone')).toBe(true);
    expect(keys.has('wall_stone_b')).toBe(true);
  });

  it('keeps the wall/ground distinction from TILE_META', () => {
    expect(tileTextureKey('#', 1, 1).startsWith('wall_stone')).toBe(true);
    expect(tileTextureKey('%', 1, 1).startsWith('wall_metal')).toBe(true);
    expect(tileTextureKey('.', 1, 1).startsWith('tile_grass')).toBe(true);
    expect(tileTextureKey('~', 1, 1).startsWith('tile_dirt')).toBe(true);
    expect(tileTextureKey(',', 1, 1).startsWith('tile_stone')).toBe(true);
    expect(tileTextureKey('=', 1, 1).startsWith('tile_metal')).toBe(true);
  });

  it('guards against an unreadable map fixture', () => {
    expect(makeMap(['##', '#.']).width).toBe(2);
  });
});
