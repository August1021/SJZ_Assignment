import { describe, expect, it } from 'vitest';

import {
  BLOCK_TEXTURE_DEFINITIONS,
  BLOCK_TEXTURE_GROUPS,
  BLOCK_TEXTURE_KEYS,
  BLOCK_TEXTURE_SPECS,
  BLOCK_TEXTURE_SUMMARY,
  TEXTURE_ALIASES,
  blockTextureKeysInGroup,
  getBlockTextureSpec,
  isBlockTextureKey,
  listBlockTexturesByGroup,
  renderAllBlockTextures,
  renderBlockTexture,
  resolveBlockTextureKey,
  type BlockTextureKey,
  type CoreBlockTextureKey,
  type TextureGroup,
} from '../../src/gfx/catalog.ts';
import { ART_TILE_SIZE } from '../../src/gfx/constants.ts';
import { QUALITY_TIERS } from '../../src/gfx/art/ui.ts';
import { hexToRgb, isPaletteRgb, PALETTE } from '../../src/gfx/palette.ts';

const CONCRETE_KEY_SET = new Set<string>(BLOCK_TEXTURE_DEFINITIONS.map((def) => def.key));

describe('block texture catalog — keys & metadata', () => {
  it('has no duplicate concrete keys, alias keys or cross-set collisions', () => {
    const defKeys = BLOCK_TEXTURE_DEFINITIONS.map((def) => def.key);
    const aliasKeys = Object.keys(TEXTURE_ALIASES);
    const allSpecKeys = BLOCK_TEXTURE_SPECS.map((spec) => spec.key);

    expect(new Set(defKeys).size).toBe(defKeys.length);
    expect(new Set(aliasKeys).size).toBe(aliasKeys.length);
    expect(new Set(allSpecKeys).size).toBe(allSpecKeys.length);
    expect(new Set(defKeys).size).toBe(110);
    expect(aliasKeys).toHaveLength(5);
    expect(BLOCK_TEXTURE_SPECS).toHaveLength(115);
    expect(BLOCK_TEXTURE_KEYS).toHaveLength(115);

    // Aliases must never shadow a concrete texture key.
    for (const alias of aliasKeys) {
      expect(CONCRETE_KEY_SET.has(alias)).toBe(false);
    }
  });

  it('uses snake_case final names (no placeholder_ prefixes or whitespace)', () => {
    const keyPattern = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
    for (const spec of BLOCK_TEXTURE_SPECS) {
      expect(spec.key, spec.key).toMatch(keyPattern);
      expect(spec.key.startsWith('placeholder_')).toBe(false);
      expect(spec.description.length).toBeGreaterThan(4);
      expect(Number.isInteger(spec.width)).toBe(true);
      expect(Number.isInteger(spec.height)).toBe(true);
      expect(spec.width).toBeGreaterThan(0);
      expect(spec.height).toBeGreaterThan(0);
      expect(spec.origin).toHaveLength(2);
      for (const component of spec.origin) {
        expect(component).toBeGreaterThanOrEqual(0);
        expect(component).toBeLessThanOrEqual(1);
      }
      if (spec.footprint !== undefined) {
        expect(spec.footprint[0]).toBeGreaterThanOrEqual(1);
        expect(spec.footprint[1]).toBeGreaterThanOrEqual(1);
        expect(spec.width).toBeGreaterThanOrEqual(spec.footprint[0] * ART_TILE_SIZE);
      }
    }
  });

  it('keeps catalog summary, groups and spec lookups consistent', () => {
    const sum = Object.values(BLOCK_TEXTURE_SUMMARY).reduce((acc, n) => acc + n, 0);
    expect(sum).toBe(BLOCK_TEXTURE_DEFINITIONS.length);

    for (const group of BLOCK_TEXTURE_GROUPS) {
      const keysInGroup = blockTextureKeysInGroup(group);
      const specsInGroup = listBlockTexturesByGroup(group);
      expect(BLOCK_TEXTURE_SUMMARY[group]).toBe(keysInGroup.length);
      // Group filter includes aliases pointing into the group (character/enemy).
      expect(specsInGroup.length).toBeGreaterThanOrEqual(keysInGroup.length);
      for (const key of keysInGroup) {
        expect(getBlockTextureSpec(key).group).toBe(group);
      }
    }
    expect(BLOCK_TEXTURE_GROUPS).toEqual([
      'terrain',
      'wall',
      'container',
      'character',
      'enemy',
      'item',
      'fx',
      'ui',
      'prop',
    ] satisfies readonly TextureGroup[]);

    for (const spec of BLOCK_TEXTURE_SPECS) {
      expect(getBlockTextureSpec(spec.key)).toBe(spec);
      expect(isBlockTextureKey(spec.key)).toBe(true);
    }
    expect(isBlockTextureKey('not_a_real_key')).toBe(false);
    expect(isBlockTextureKey('')).toBe(false);
    expect(() => getBlockTextureSpec('bogus' as BlockTextureKey)).toThrow(
      /Unknown block texture key/,
    );
  });

  it('covers the core M1/M2 gameplay keys required by the brief', () => {
    const required = [
      'tile_grass',
      'tile_dirt',
      'tile_stone',
      'tile_metal',
      'wall_stone',
      'wall_metal',
      'crate_wood',
      'crate_wood_open',
      'cabinet_tool',
      'safe',
      'player_s',
      'player_body',
      'enemy_raider',
      'enemy_guard',
      'enemy_elite',
      'pickup_medkit',
      'pickup_ammo',
      'pickup_armor',
      'crosshair',
      'muzzle_flash_1',
      'bullet_hole_1',
      'bullet_player',
      'bullet_enemy',
    ] as const;
    for (const key of required) {
      expect(isBlockTextureKey(key), key).toBe(true);
    }
  });
});

describe('aliases & pure rendering', () => {
  it('resolves every alias to a concrete key and renders identical pixels', () => {
    for (const [alias, target] of Object.entries(TEXTURE_ALIASES)) {
      const aliasKey = alias as BlockTextureKey;
      expect(CONCRETE_KEY_SET.has(target)).toBe(true);
      expect(resolveBlockTextureKey(aliasKey)).toBe(target);
      // Resolving a concrete key is a no-op.
      expect(resolveBlockTextureKey(target)).toBe(target);

      const aliasSpec = getBlockTextureSpec(aliasKey);
      expect(aliasSpec.aliasOf).toBe(target);
      expect(aliasSpec.width).toBe(getBlockTextureSpec(target).width);
      expect(aliasSpec.height).toBe(getBlockTextureSpec(target).height);

      const rendered = renderBlockTexture(aliasKey);
      const targetRendered = renderBlockTexture(target);
      expect(Array.from(rendered.data)).toEqual(Array.from(targetRendered.data));
    }
  });

  it('draws every texture at its declared size with visible, palette-locked pixels', () => {
    for (const def of BLOCK_TEXTURE_DEFINITIONS) {
      const buf = def.draw();
      expect(buf.width, def.key).toBe(def.width);
      expect(buf.height, def.key).toBe(def.height);

      let visible = 0;
      let opaque = 0;
      for (let i = 0; i < buf.data.length; i += 4) {
        const alpha = buf.data[i + 3] ?? 0;
        const r = buf.data[i] ?? 0;
        const g = buf.data[i + 1] ?? 0;
        const b = buf.data[i + 2] ?? 0;
        if (alpha > 0) {
          visible += 1;
          // Every non-transparent pixel uses an exact palette RGB.
          expect(isPaletteRgb(r, g, b), `${def.key} pixel ${i / 4} rgb(${r},${g},${b})`).toBe(true);
        }
        if (alpha === 255) opaque += 1;
      }
      expect(visible, `${def.key} must not be empty`).toBeGreaterThan(0);
      // Non-shadow sprites carry solid interior pixels, not just faint alpha.
      if (def.key !== 'fx_shadow') {
        expect(opaque, `${def.key} needs opaque pixels`).toBeGreaterThan(0);
      } else {
        // fx_shadow is deliberately a pure alpha contact shadow with zero opaque pixels.
        expect(opaque).toBe(0);
        expect(visible).toBeLessThan(buf.width * buf.height);
      }
    }
  });

  it('gives terrain/wall tiles full opacity and characters crisp transparent margins', () => {
    for (const def of BLOCK_TEXTURE_DEFINITIONS) {
      const buf = def.draw();
      if (def.group === 'terrain') {
        for (let i = 3; i < buf.data.length; i += 4) {
          expect(buf.data[i]).toBe(255);
        }
      }
      if (def.group === 'ui') {
        // Quality badges: opaque 16×10 chip plate (y=3..12) inside a transparent 16×16 canvas.
        for (let y = 0; y < buf.height; y += 1) {
          for (let x = 0; x < buf.width; x += 1) {
            expect(buf.get(x, y).a).toBe(y >= 3 && y <= 12 ? 255 : 0);
          }
        }
      }
      if (def.group === 'wall') {
        // 2.5D walls clip the 4 outer corner pixels; every other pixel is solid.
        const corners = new Set([0, 31, buf.width * (buf.height - 1), buf.width * buf.height - 1]);
        for (let px = 0; px < buf.width * buf.height; px += 1) {
          const alpha = buf.data[px * 4 + 3];
          expect(alpha).toBe(corners.has(px) ? 0 : 255);
        }
      }
      if (def.group === 'character') {
        expect(buf.get(0, 0).a).toBe(0);
        expect(buf.get(buf.width - 1, buf.height - 1).a).toBe(0);
      }
    }
  });

  it('is deterministic and returns independent buffers on every render', () => {
    const a = renderBlockTexture('tile_grass');
    const b = renderBlockTexture('tile_grass');
    expect(a.data).not.toBe(b.data);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));

    a.fill('danger');
    const fresh = renderBlockTexture('tile_grass');
    expect(Array.from(fresh.data)).toEqual(Array.from(b.data));

    const all = renderAllBlockTextures();
    expect(all.size).toBe(110);
    for (const key of Array.from(CONCRETE_KEY_SET) as CoreBlockTextureKey[]) {
      expect(all.get(key)?.width).toBe(getBlockTextureSpec(key).width);
    }

    expect(() => renderBlockTexture('missing_key' as BlockTextureKey)).toThrow(
      /Unknown block texture key/,
    );
  });
});

describe('quality dual-coding & sprite contracts', () => {
  it('encodes each quality tier as both its colour and a countable number of pips', () => {
    expect(QUALITY_TIERS.map((t) => t.level)).toEqual([1, 2, 3, 4, 5]);
    const seenHex = new Set<string>();
    for (const tier of QUALITY_TIERS) {
      expect(PALETTE[tier.color]).toBe(tier.colorHex);
      expect(seenHex.has(tier.colorHex)).toBe(false);
      seenHex.add(tier.colorHex);

      const badge = renderBlockTexture(`quality_badge_${tier.level}`);
      expect(badge.width).toBe(16);
      expect(badge.height).toBe(16);

      // Row y=6 runs straight through the solid bodies of all pips (no highlight pixel).
      let runs = 0;
      let inPip = false;
      for (let x = 0; x < badge.width; x += 1) {
        const p = badge.get(x, 6);
        const isPlate = p.a === 255 && p.r === 11 && p.g === 14 && p.b === 19; // abyss #0B0E13
        if (!isPlate && !inPip) runs += 1;
        inPip = !isPlate;
        if (!isPlate) {
          expect(isPaletteRgb(p.r, p.g, p.b)).toBe(true);
          const expected = hexToRgb(tier.colorHex);
          expect([p.r, p.g, p.b]).toEqual([expected.r, expected.g, expected.b]);
        }
      }
      expect(runs).toBe(tier.level);
    }

    // Badges for different tiers are visually distinct beyond raw key identity.
    const b1 = renderBlockTexture('quality_badge_1');
    const b5 = renderBlockTexture('quality_badge_5');
    expect(Array.from(b1.data)).not.toEqual(Array.from(b5.data));
  });

  it('distinguishes open/closed containers, extraction states and factions structurally', () => {
    const pairs: readonly (readonly [BlockTextureKey, BlockTextureKey])[] = [
      ['crate_wood', 'crate_wood_open'],
      ['safe', 'safe_open'],
      ['extract_beacon', 'extract_beacon_locked'],
      ['crosshair', 'crosshair_hit'],
      ['bullet_player', 'bullet_enemy'],
    ];
    for (const [aKey, bKey] of pairs) {
      const a = renderBlockTexture(aKey);
      const b = renderBlockTexture(bKey);
      expect(a.width).toBe(b.width);
      expect(a.height).toBe(b.height);
      expect(Array.from(a.data), `${aKey} vs ${bKey}`).not.toEqual(Array.from(b.data));
    }

    // Tool cabinet footprint contract: 1×2 tiles = 32×64 px.
    const cabinet = getBlockTextureSpec('cabinet_tool');
    expect(cabinet.footprint).toEqual([1, 2]);
    expect(cabinet.width).toBe(32);
    expect(cabinet.height).toBe(64);
  });
});
