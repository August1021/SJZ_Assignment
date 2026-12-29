/**
 * Structural bridge from Phaser's TextureManager to a canvas-drawable source.
 * Only DOM types are used at runtime (no Phaser import), so scenes can pass
 * `this.textures` directly.
 */

export interface TextureSourceProvider {
  exists(key: string): boolean;
  get(key: string): { getSourceImage(): unknown };
}

/**
 * Return the canvas/image behind a texture key, or null when missing or when
 * the source is not canvas-drawable (e.g. a RenderTexture).
 */
export function resolveTextureSource(
  textures: TextureSourceProvider,
  key: string,
): CanvasImageSource | null {
  if (!textures.exists(key)) return null;
  const source = textures.get(key).getSourceImage();
  if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    return source;
  }
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return source;
  }
  return null;
}
