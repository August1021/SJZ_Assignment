import type { PixelBuffer } from './pixelBuffer.ts';

export type TextureGroup =
  'terrain' | 'wall' | 'container' | 'character' | 'enemy' | 'item' | 'fx' | 'ui' | 'prop';

/** Recommended Phaser origin (setOrigin) for a texture. */
export type TextureOrigin = readonly [x: number, y: number];

export interface TextureDefinition {
  /** Final Phaser texture key — never a `placeholder_*` name. */
  readonly key: string;
  readonly width: number;
  readonly height: number;
  readonly group: TextureGroup;
  readonly description: string;
  /** Recommended `setOrigin(x, y)` so scenes place the sprite on the grid. */
  readonly origin: TextureOrigin;
  /** Occupied footprint in 32px tiles (world props / containers). */
  readonly footprint?: readonly [w: number, h: number];
  readonly tags?: readonly string[];
  /** Pure generator: same key -> same pixels, no DOM, no Phaser, no randomness. */
  readonly draw: () => PixelBuffer;
}

/** Flattened, serialisable metadata for one registered key (including aliases). */
export interface BlockTextureSpec {
  readonly key: string;
  readonly width: number;
  readonly height: number;
  readonly group: TextureGroup;
  readonly description: string;
  readonly origin: TextureOrigin;
  readonly footprint?: readonly [w: number, h: number];
  readonly tags?: readonly string[];
  /** Set when this key is a shortcut for another texture's pixels. */
  readonly aliasOf?: string;
}
