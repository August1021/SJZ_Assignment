/**
 * Item icon bridge: pulls the procedurally generated 32px textures created by
 * `createBlockTextures(scene)` out of Phaser's texture manager as data URLs.
 * Keeps a cache so a 12×8 stash does not re-encode icons on every redraw.
 */

export interface TextureSourceLike {
  exists(key: string): boolean;
  getBase64(key: string): string;
}

export interface GameTexturesLike {
  textures: TextureSourceLike;
}

export class IconStore {
  private game: GameTexturesLike | null = null;
  private readonly cache = new Map<string, string | null>();

  attach(game: GameTexturesLike): void {
    this.game = game;
    this.cache.clear();
  }

  /** Returns a `data:image/png;base64,...` URL, or null when unavailable (caller draws fallback). */
  get(iconKey: string): string | null {
    if (this.cache.has(iconKey)) return this.cache.get(iconKey) ?? null;
    let url: string | null = null;
    try {
      const textures = this.game?.textures;
      if (textures !== undefined && textures.exists(iconKey)) {
        const data = textures.getBase64(iconKey);
        if (typeof data === 'string' && data.startsWith('data:image/')) url = data;
      }
    } catch {
      url = null;
    }
    this.cache.set(iconKey, url);
    return url;
  }

  clear(): void {
    this.cache.clear();
  }
}
