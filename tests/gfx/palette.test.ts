import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { facingFromAngle, facingFromVector } from '../../src/gfx/facing.ts';
import {
  PALETTE,
  PALETTE_NAMES,
  SIGNAL_PALETTE_NAMES,
  TERRAIN_PALETTE_NAMES,
  contrastRatio,
  hexToRgb,
  isPaletteRgb,
  relativeLuminance,
  rgbOf,
  rgbaOf,
} from '../../src/gfx/palette.ts';
import { PixelBuffer } from '../../src/gfx/pixelBuffer.ts';
import { createRng, hashString } from '../../src/gfx/random.ts';

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

describe('locked 16-colour palette', () => {
  it('has 11 signal colours + 5 terrain colours with unique valid HEX values', () => {
    expect(PALETTE_NAMES).toHaveLength(16);
    expect(new Set(PALETTE_NAMES).size).toBe(16);
    expect(SIGNAL_PALETTE_NAMES).toHaveLength(11);
    expect(TERRAIN_PALETTE_NAMES).toHaveLength(5);

    const signal = new Set<string>(SIGNAL_PALETTE_NAMES);
    for (const name of TERRAIN_PALETTE_NAMES) {
      expect(signal.has(name)).toBe(false);
    }
    expect([...SIGNAL_PALETTE_NAMES, ...TERRAIN_PALETTE_NAMES]).toEqual(PALETTE_NAMES);

    const hexes = new Set<string>();
    for (const name of PALETTE_NAMES) {
      const hex = PALETTE[name];
      expect(hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(hexes.has(hex)).toBe(false);
      hexes.add(hex);
    }
    expect(Object.keys(PALETTE)).toHaveLength(16);
  });

  it('preserves all 11 signal HEX values from polish.md §2.4 verbatim', () => {
    expect(PALETTE.abyss).toBe('#0B0E13');
    expect(PALETTE.ground).toBe('#1C222C');
    expect(PALETTE.wall).toBe('#2E3846');
    expect(PALETTE.mid).toBe('#4A5568');
    expect(PALETTE.highlight).toBe('#8A96A8');
    expect(PALETTE.white).toBe('#E8EDF4');
    expect(PALETTE.danger).toBe('#E2453C');
    expect(PALETTE.cyan).toBe('#2FC4FF');
    expect(PALETTE.gold).toBe('#F2B233');
    expect(PALETTE.green).toBe('#3FBF7F');
    expect(PALETTE.purple).toBe('#A46BF5');
  });

  it('parses HEX/RGB/RGBA helpers and rejects malformed HEX strings', () => {
    expect(hexToRgb('#2FC4FF')).toEqual({ r: 0x2f, g: 0xc4, b: 0xff });
    expect(rgbOf('white')).toEqual(hexToRgb(PALETTE.white));
    expect(rgbaOf('danger', 0.5)).toEqual({ r: 0xe2, g: 0x45, b: 0x3c, a: 0.5 });
    expect(rgbaOf('danger', 2).a).toBe(1);
    expect(rgbaOf('danger', -1).a).toBe(0);

    for (const bad of ['', '0B0E13', '#fff', '#0B0E1Z', '#0B0E13FF', 'red']) {
      expect(() => hexToRgb(bad)).toThrow(/Invalid #RRGGBB/);
    }
  });

  it('checks palette membership and WCAG contrast values cited in docs', () => {
    expect(isPaletteRgb(0x0b, 0x0e, 0x13)).toBe(true);
    expect(isPaletteRgb(0x0c, 0x0e, 0x13)).toBe(false);

    expect(relativeLuminance('white')).toBeGreaterThan(relativeLuminance('highlight'));
    expect(relativeLuminance('green')).toBeGreaterThan(relativeLuminance('danger') + 0.15);
    expect(contrastRatio('white', 'abyss')).toBeCloseTo(16.43, 2);
    expect(contrastRatio('white', 'abyss')).toBe(contrastRatio('abyss', 'white'));
    expect(contrastRatio('danger', 'wall')).toBeCloseTo(2.91, 2);
    expect(contrastRatio('white', 'abyss')).toBeGreaterThanOrEqual(7);
  });
});

describe('PixelBuffer & helpers', () => {
  it('keeps RGB palette-exact under alpha blending and bounds-safe writes', () => {
    const buf = new PixelBuffer(8, 8);
    expect(buf.width).toBe(8);
    expect(() => new PixelBuffer(0, 8)).toThrow(RangeError);

    buf.fill('ground');
    buf.blend(2, 2, 'cyan', 0.5);
    const blended = buf.get(2, 2);
    expect(blended.a).toBe(255);
    expect(isPaletteRgb(blended.r, blended.g, blended.b)).toBe(false);
    // blend() mixes RGB toward the target palette colour; generated catalog art
    // only blends the SAME colour over itself or uses alpha over transparent.
    // Verify single-colour alpha-over-alpha stays palette-exact:
    const shadow = new PixelBuffer(4, 4);
    shadow.blend(1, 1, 'abyss', 0.42);
    shadow.blend(1, 1, 'abyss', 0.42);
    const p = shadow.get(1, 1);
    expect(isPaletteRgb(p.r, p.g, p.b)).toBe(true);

    // Out-of-bounds writes are silently ignored; reads are transparent.
    buf.set(-1, 0, 'white').fillRect(-5, -5, 3, 3, 'white').clearPixel(99, 99);
    expect(buf.get(-1, 0).a).toBe(0);

    const doubled = shadow.scaled(3);
    expect(doubled.width).toBe(12);
    expect(doubled.height).toBe(12);
    expect(() => shadow.scaled(0)).toThrow(RangeError);
    expect(shadow.countVisiblePixels()).toBeGreaterThan(0);
    expect(shadow.countColor('abyss')).toBe(shadow.countVisiblePixels());
  });

  it('provides deterministic RNG and angle/vector facing snapping', () => {
    const r1 = createRng('sjz');
    const r2 = createRng(hashString('sjz'));
    for (let i = 0; i < 32; i += 1) {
      expect(r1.next()).toBe(r2.next());
    }
    expect(() => createRng(1).pick([])).toThrow();

    expect(facingFromAngle(0)).toBe('e');
    expect(facingFromAngle(Math.PI / 2)).toBe('s');
    expect(facingFromAngle(Math.PI)).toBe('w');
    expect(facingFromAngle(-Math.PI / 2)).toBe('n');
    expect(facingFromAngle(Math.PI * 2 + 0.1)).toBe('e');
    expect(facingFromVector(0, 0)).toBe('s');
    expect(facingFromVector(-3, 0)).toBe('w');
  });
});

describe('asset hygiene & bundle safety guards', () => {
  it('contains no third-party brand names in first-party art code or strings', () => {
    const files = [...listTsFiles('src/gfx'), ...listTsFiles('src/art')];
    expect(files.length).toBeGreaterThan(15);
    const forbidden = new RegExp(['mine', 'craft'].join(''), 'i');
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(forbidden.test(text), `${file} must not reference third-party brand names`).toBe(
        false,
      );
    }
  });

  it('keeps src/gfx runtime code free of Phaser imports and node: builtins', () => {
    for (const file of listTsFiles('src/gfx')) {
      const text = readFileSync(file, 'utf8');
      // Only type-only Phaser imports would be allowed; runtime Phaser must never load in Node tests.
      const nonTypeImports = text.match(/^import\s+(?!type\b)[^;]+$/gm) ?? [];
      for (const imp of nonTypeImports) {
        expect(imp.includes("from 'phaser'"), `${file}: ${imp}`).toBe(false);
        expect(imp.includes("from 'node:"), `${file}: ${imp}`).toBe(false);
      }
    }
  });
});
