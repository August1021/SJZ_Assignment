/**
 * Phaser 4 adapter: bake the whole SJZ block-art catalog into TextureManager
 * CanvasTextures.
 *
 * Designed as a thin, structurally-typed bridge so it can be unit tested in Node
 * with a fake texture manager:
 *
 *   // BootScene.create()
 *   createBlockTextures(this);
 *   this.scene.start('Raid');
 *
 * Behaviour:
 *  • idempotent — keys that already exist are skipped, never re-created;
 *  • every created texture gets `FilterMode.NEAREST` (pixel-crisp scaling);
 *  • alias keys (player_body, enemy_raider, …) are real textures too;
 *  • uses Phaser 4.2.1 `TextureManager.createCanvas` → `CanvasTexture.putData`
 *    → `refresh()` → `setFilter(...)` (verified against node_modules types/src).
 *
 * This module never imports Phaser at runtime; only DOM types are referenced.
 * `Phaser.Scene` is assignable to `BlockTextureSceneLike` (checked by tsc).
 */

import {
  BLOCK_TEXTURE_SPECS,
  renderBlockTexture,
  type BlockTextureKey,
  type BlockTextureSpec,
} from './catalog.ts';

/**
 * Phaser.Textures.FilterMode.NEAREST — value verified in phaser 4.2.1
 * (node_modules/phaser/src/textures/const.js: LINEAR=0, NEAREST=1).
 */
export const BLOCK_TEXTURE_NEAREST_FILTER = 1;

/** Minimal structural slice of Phaser 4's `CanvasTexture` used by this module. */
export interface CanvasTextureLike {
  readonly context: CanvasRenderingContext2D;
  putData(
    imageData: ImageData,
    x: number,
    y: number,
    dirtyX?: number,
    dirtyY?: number,
    dirtyWidth?: number,
    dirtyHeight?: number,
  ): unknown;
  refresh(): unknown;
  setFilter(filterMode: number): unknown;
}

/** Minimal structural slice of Phaser 4's `TextureManager` used by this module. */
export interface TextureManagerLike {
  exists(key: string): boolean;
  createCanvas(key: string, width: number, height: number): CanvasTextureLike | null;
}

/** `Phaser.Scene` satisfies this structurally — pass `this` from a Scene. */
export interface BlockTextureSceneLike {
  readonly textures: TextureManagerLike;
}

export interface CreateBlockTexturesOptions {
  /**
   * Filter mode applied to every created texture. Defaults to
   * `Phaser.Textures.FilterMode.NEAREST` (1). Pass `0` for linear if a scene
   * deliberately wants smooth scaling.
   */
  readonly filterMode?: number;
}

export interface CreateBlockTexturesResult {
  /** Keys newly created during this call (in catalog order). */
  readonly created: readonly BlockTextureKey[];
  /** Keys that were already registered and therefore left untouched. */
  readonly skipped: readonly BlockTextureKey[];
  /** Total catalog entries considered (90 concrete + 5 aliases = 95). */
  readonly total: number;
  /** Filter mode applied to newly-created textures. */
  readonly filterMode: number;
}

function toBlockKey(spec: BlockTextureSpec): BlockTextureKey {
  return spec.key as BlockTextureKey;
}

/**
 * Register every SJZ block texture on the given scene's TextureManager.
 *
 * Safe to call from BootScene and again from a lazily started scene: the second
 * call skips everything. No loader, no network, no external assets.
 */
export function createBlockTextures(
  scene: BlockTextureSceneLike,
  options: CreateBlockTexturesOptions = {},
): CreateBlockTexturesResult {
  const filterMode = options.filterMode ?? BLOCK_TEXTURE_NEAREST_FILTER;
  const created: BlockTextureKey[] = [];
  const skipped: BlockTextureKey[] = [];
  const textures = scene.textures;

  for (const spec of BLOCK_TEXTURE_SPECS) {
    const key = toBlockKey(spec);
    if (textures.exists(key)) {
      skipped.push(key);
      continue;
    }
    const canvasTexture = textures.createCanvas(key, spec.width, spec.height);
    if (canvasTexture === null) {
      // A concurrent creator (or Phaser's checkKey guard) may have beaten us.
      if (textures.exists(key)) {
        skipped.push(key);
        continue;
      }
      throw new Error(
        `createBlockTextures: TextureManager.createCanvas("${key}", ${spec.width}, ${spec.height}) returned null`,
      );
    }
    const pixels = renderBlockTexture(key);
    if (pixels.width !== spec.width || pixels.height !== spec.height) {
      throw new Error(
        `createBlockTextures: "${key}" rendered ${pixels.width}×${pixels.height}, catalog says ${spec.width}×${spec.height}`,
      );
    }
    const imageData = canvasTexture.context.createImageData(spec.width, spec.height);
    imageData.data.set(pixels.data);
    canvasTexture.putData(imageData, 0, 0);
    canvasTexture.refresh();
    // Structural interface accepts Phaser's numeric FilterMode enum.
    canvasTexture.setFilter(filterMode);
    created.push(key);
  }

  return {
    created,
    skipped,
    total: BLOCK_TEXTURE_SPECS.length,
    filterMode,
  };
}

/** True only when all 95 catalog keys (including aliases) are registered. */
export function hasAllBlockTextures(scene: BlockTextureSceneLike): boolean {
  return BLOCK_TEXTURE_SPECS.every((spec) => scene.textures.exists(spec.key));
}

/** Keys that still need creating (empty when fully registered). */
export function missingBlockTextures(scene: BlockTextureSceneLike): readonly BlockTextureKey[] {
  return BLOCK_TEXTURE_SPECS.filter((spec) => !scene.textures.exists(spec.key)).map(toBlockKey);
}
