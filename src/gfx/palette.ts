/**
 * SJZ block-art palette — the single source of truth for every generated pixel.
 *
 * 16 locked colours:
 *  - 11 signal colours inherited from docs/research/polish.md §2.4 (cold dark base +
 *    saturated information accents). Do not change these values.
 *  - 5 earth/material tones added by M0-02 so that grass, dirt and timber can be
 *    drawn without inventing ad-hoc colours in art code.
 *
 * Every fully opaque pixel of every generated texture uses exactly one of these RGB
 * values. Alpha is reserved for soft contact shadows / glows on transparent pixels.
 */

export const PALETTE = {
  // ── 11 signal colours (polish.md) ──────────────────────────────────────────
  abyss: '#0B0E13', // deepest background, outlines, inner shadow
  ground: '#1C222C', // floor base, recessed surfaces, shadow-side faces
  wall: '#2E3846', // wall body, stone, steel shadow planes
  mid: '#4A5568', // steel midtone, UI borders, secondary armour
  highlight: '#8A96A8', // cool highlights, secondary text, rivets
  white: '#E8EDF4', // primary text, hottest highlight, crosshair core
  danger: '#E2453C', // enemies, damage, blood, danger stripes
  cyan: '#2FC4FF', // player identity, friendly / interactable highlight
  gold: '#F2B233', // loot, extraction, brass, high-value accents
  green: '#3FBF7F', // medical, healing, success, uncommon quality
  purple: '#A46BF5', // epic quality, elite enemies, arcane tech accents

  // ── 5 earth / material tones (M0-02) ──────────────────────────────────────
  bark: '#3D2B23', // dark dirt, timber shadow, wood outline fill
  timber: '#805535', // wood midtone, dirt clumps
  ochre: '#BC8A55', // wood / dirt highlight, warm trim
  moss: '#2E4637', // grass base, camouflage darks
  leaf: '#5B8652', // grass blades, foliage highlight
} as const satisfies Record<string, `#${string}`>;

export type PaletteName = keyof typeof PALETTE;

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export interface Rgba extends Rgb {
  readonly a: number;
}

/** Ordered names, kept stable for docs, previews and tests. */
export const PALETTE_NAMES: readonly PaletteName[] = [
  'abyss',
  'ground',
  'wall',
  'mid',
  'highlight',
  'white',
  'danger',
  'cyan',
  'gold',
  'green',
  'purple',
  'bark',
  'timber',
  'ochre',
  'moss',
  'leaf',
];

export const SIGNAL_PALETTE_NAMES: readonly PaletteName[] = [
  'abyss',
  'ground',
  'wall',
  'mid',
  'highlight',
  'white',
  'danger',
  'cyan',
  'gold',
  'green',
  'purple',
];

export const TERRAIN_PALETTE_NAMES: readonly PaletteName[] = [
  'bark',
  'timber',
  'ochre',
  'moss',
  'leaf',
];

/** Parse `#RRGGBB` into 0-255 channels. Throws on malformed input. */
export function hexToRgb(hex: string): Rgb {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (match === null || match[1] === undefined) {
    throw new Error(`Invalid #RRGGBB colour: ${hex}`);
  }
  const value = Number.parseInt(match[1], 16);
  return {
    r: (value >> 16) & 0xff,
    g: (value >> 8) & 0xff,
    b: value & 0xff,
  };
}

const RGB_BY_NAME: Readonly<Record<PaletteName, Rgb>> = Object.fromEntries(
  PALETTE_NAMES.map((name) => [name, hexToRgb(PALETTE[name])] as const),
) as Record<PaletteName, Rgb>;

/** RGB triplet for a palette name (frozen object, do not mutate). */
export function rgbOf(name: PaletteName): Rgb {
  return RGB_BY_NAME[name];
}

/** RGBA channels for a palette name plus an alpha multiplier (0..1). */
export function rgbaOf(name: PaletteName, alpha = 1): Rgba {
  const rgb = RGB_BY_NAME[name];
  return { ...rgb, a: Math.max(0, Math.min(1, alpha)) };
}

/** True when the channel triple matches one of the 16 locked palette colours. */
export function isPaletteRgb(r: number, g: number, b: number): boolean {
  return PALETTE_NAMES.some((name) => {
    const rgb = RGB_BY_NAME[name];
    return rgb.r === r && rgb.g === g && rgb.b === b;
  });
}

/**
 * Relative luminance (WCAG 2.x) for a palette colour. Used by the accessibility
 * section of docs/art-direction.md and by tests that assert contrast pairings.
 */
export function relativeLuminance(name: PaletteName): number {
  const { r, g, b } = RGB_BY_NAME[name];
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio between two palette colours (1..21). */
export function contrastRatio(a: PaletteName, b: PaletteName): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}
