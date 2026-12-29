import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';

import {
  BLOCK_TEXTURE_SPECS,
  getBlockTextureSpec,
  renderBlockTexture,
  type BlockTextureKey,
} from '../../src/gfx/catalog.ts';
import {
  BLOCK_TEXTURE_NEAREST_FILTER,
  createBlockTextures,
  hasAllBlockTextures,
  missingBlockTextures,
  type BlockTextureSceneLike,
  type CanvasTextureLike,
  type CreateBlockTexturesResult,
  type TextureManagerLike,
} from '../../src/gfx/createBlockTextures.ts';

interface FakeCanvasRecord {
  readonly key: string;
  readonly width: number;
  readonly height: number;
  texture: CanvasTextureLike;
  pixels: Uint8ClampedArray;
  putDataCalls: number;
  refreshCalls: number;
  filters: number[];
}

class FakeTextureManager implements TextureManagerLike {
  readonly canvases = new Map<string, FakeCanvasRecord>();
  createCanvasCalls: string[] = [];
  /** Simulate Phaser's checkKey race: key appears in `exists` when createCanvas returns null. */
  simulateConcurrentInsertOnNull = new Set<string>();

  exists(key: string): boolean {
    return this.canvases.has(key);
  }

  createCanvas(key: string, width = 32, height = 32): CanvasTextureLike | null {
    this.createCanvasCalls.push(key);
    if (this.simulateConcurrentInsertOnNull.has(key)) {
      this.registerSentinel(key, width, height);
      return null;
    }
    if (this.canvases.has(key)) return null;

    let pixels = new Uint8ClampedArray(width * height * 4);
    const context = {
      createImageData: (w: number, h: number): ImageData =>
        ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) as unknown as ImageData,
    } as unknown as CanvasRenderingContext2D;

    const record: FakeCanvasRecord = {
      key,
      width,
      height,
      pixels,
      putDataCalls: 0,
      refreshCalls: 0,
      filters: [],
      texture: {} as CanvasTextureLike,
    };
    const texture: CanvasTextureLike = {
      context,
      putData: (imageData: ImageData): void => {
        record.putDataCalls += 1;
        pixels = new Uint8ClampedArray(imageData.data);
        record.pixels = pixels;
      },
      refresh: (): void => {
        record.refreshCalls += 1;
      },
      setFilter: (filterMode: number): void => {
        record.filters.push(filterMode);
      },
    };
    record.texture = texture;
    this.canvases.set(key, record);
    return texture;
  }

  registerSentinel(key: string, width: number, height: number): FakeCanvasRecord {
    const context = {
      createImageData: (w: number, h: number): ImageData =>
        ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) as unknown as ImageData,
    } as unknown as CanvasRenderingContext2D;
    const texture: CanvasTextureLike = {
      context,
      putData: () => undefined,
      refresh: () => undefined,
      setFilter: () => undefined,
    };
    const record: FakeCanvasRecord = {
      key,
      width,
      height,
      pixels: new Uint8ClampedArray(width * height * 4),
      putDataCalls: 0,
      refreshCalls: 0,
      filters: [],
      texture,
    };
    this.canvases.set(key, record);
    return record;
  }
}

function makeScene(manager: FakeTextureManager): BlockTextureSceneLike {
  return { textures: manager };
}

describe('createBlockTextures — Phaser adapter tested with fake manager (no Phaser runtime)', () => {
  it('Phaser.Scene structurally satisfies BlockTextureSceneLike at compile time', () => {
    // Fails `tsc` if Phaser's TextureManager API drifts from our structural slice.
    type PhaserSceneMatches = Phaser.Scene extends BlockTextureSceneLike ? true : false;
    const matches: PhaserSceneMatches = true;
    expect(matches).toBe(true);
  });

  it('creates every catalog texture once with NEAREST filter and exact pixel data', () => {
    const total = BLOCK_TEXTURE_SPECS.length;
    const manager = new FakeTextureManager();
    const scene = makeScene(manager);

    expect(hasAllBlockTextures(scene)).toBe(false);
    expect(missingBlockTextures(scene)).toHaveLength(total);

    const first = createBlockTextures(scene);
    expect(first.total).toBe(total);
    expect(first.created).toHaveLength(total);
    expect(first.skipped).toHaveLength(0);
    expect(first.filterMode).toBe(BLOCK_TEXTURE_NEAREST_FILTER);
    expect(BLOCK_TEXTURE_NEAREST_FILTER).toBe(1); // Phaser.Textures.FilterMode.NEAREST

    expect(manager.createCanvasCalls).toHaveLength(total);
    expect(hasAllBlockTextures(scene)).toBe(true);
    expect(missingBlockTextures(scene)).toEqual([]);

    for (const key of first.created) {
      const record = manager.canvases.get(key);
      expect(record).toBeDefined();
      if (record === undefined) continue;
      const spec = getBlockTextureSpec(key);
      expect([record.width, record.height]).toEqual([spec.width, spec.height]);
      expect(record.putDataCalls).toBe(1);
      expect(record.refreshCalls).toBe(1);
      expect(record.filters).toEqual([1]);
      const expected = renderBlockTexture(key);
      expect(Array.from(record.pixels)).toEqual(Array.from(expected.data));
    }

    // Aliases are real registered textures with the same pixels as their target.
    const bodyPixels = manager.canvases.get('player_body')?.pixels;
    const southPixels = manager.canvases.get('player_s')?.pixels;
    expect(bodyPixels).toEqual(southPixels);
  });

  it('is idempotent: a second call skips everything and never recreates canvases', () => {
    const total = BLOCK_TEXTURE_SPECS.length;
    const manager = new FakeTextureManager();
    const scene = makeScene(manager);

    const first = createBlockTextures(scene);
    expect(first.created).toHaveLength(total);
    manager.createCanvasCalls = [];
    const sentinel = manager.canvases.get('crate_wood');

    const second = createBlockTextures(scene);
    expect(second.created).toEqual([]);
    expect(second.skipped).toHaveLength(total);
    expect(second.total).toBe(total);
    expect(manager.createCanvasCalls).toHaveLength(0);
    expect(manager.canvases.get('crate_wood')).toBe(sentinel);
  });

  it('only fills missing keys when a texture is pre-registered (e.g. hand-drawn override)', () => {
    const manager = new FakeTextureManager();
    const preexisting = manager.registerSentinel('crate_wood', 32, 32);
    const scene = makeScene(manager);

    const result = createBlockTextures(scene);
    const total = BLOCK_TEXTURE_SPECS.length;
    expect(result.created).toHaveLength(total - 1);
    expect(result.skipped).toEqual(['crate_wood']);
    expect(manager.canvases.get('crate_wood')).toBe(preexisting);
    expect(preexisting.putDataCalls).toBe(0); // untouched — preloaded art wins
  });

  it('supports custom filterMode and handles null createCanvas races safely', () => {
    const customManager = new FakeTextureManager();
    const total = BLOCK_TEXTURE_SPECS.length;
    const custom = createBlockTextures(makeScene(customManager), { filterMode: 0 });
    expect(custom.filterMode).toBe(0);
    expect(customManager.canvases.get('tile_stone')?.filters).toEqual([0]);

    // Race 1: createCanvas returns null, but key now exists (concurrent creator) -> skip.
    const raceManager = new FakeTextureManager();
    raceManager.simulateConcurrentInsertOnNull.add('wall_stone');
    const raceResult = createBlockTextures(makeScene(raceManager));
    expect(raceResult.skipped).toEqual(['wall_stone']);
    expect(raceResult.created).toHaveLength(total - 1);
    expect(hasAllBlockTextures(makeScene(raceManager))).toBe(true);

    // Race 2: createCanvas returns null and key still missing -> descriptive error.
    class BrokenManager extends FakeTextureManager {
      override createCanvas(key: string): CanvasTextureLike | null {
        if (key === 'safe') return null;
        return super.createCanvas(key);
      }
    }
    const brokenScene = makeScene(new BrokenManager());
    expect(() => createBlockTextures(brokenScene)).toThrow(
      /createCanvas\("safe", 32, 32\) returned null/,
    );
  });

  it('exposes typed helper results (CreateBlockTexturesResult keys are catalog keys)', () => {
    const manager = new FakeTextureManager();
    const result: CreateBlockTexturesResult = createBlockTextures(makeScene(manager));
    const sample: BlockTextureKey = result.created[0] ?? 'tile_grass';
    expect(BLOCK_TEXTURE_SPECS.some((spec) => spec.key === sample)).toBe(true);
  });
});
