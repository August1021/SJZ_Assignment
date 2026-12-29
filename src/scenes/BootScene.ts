import Phaser from 'phaser';

import { createBlockTextures, hasAllBlockTextures } from '../gfx';

/**
 * BootScene（M1）— 运行时烘焙全部方块美术，然后进入 Base。
 *
 * - `createBlockTextures(this)` 把 `src/gfx` 的 115 个 key（110 个实体纹理 + 5 个
 *   别名）一次性注册进 TextureManager；幂等，无 loader、无外部资源。
 * - 全部注册完成后才把 `data-sjz-ready` 置为 true（E2E/首屏 loading 依赖该标记）。
 * - 随后 `scene.start('Base')`；Raid 场景由 App 通过 `scene.start('Raid', { simulation })`
 *   按需启动（见 src/app 的控制器与 docs/notes/m1-scene-notes.md）。
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    createBlockTextures(this);
    if (!hasAllBlockTextures(this)) {
      throw new Error('SJZ 方块纹理未完整注册：请检查 src/gfx 的 createBlockTextures。');
    }

    document.documentElement.dataset['sjzReady'] = 'true';
    this.scene.start('Base');
  }
}

/**
 * M0 旧场景的纹理 key 清单。M1 起这些 `m0_*` 纹理不再烘焙（BootScene 改为
 * 调用 createBlockTextures），仅保留导出以免未启用的 M0BlockScene 类型断开。
 * @deprecated M0 legacy; not used by the M1 boot flow.
 */
export const M0_TEXTURE_KEYS = [
  'm0_grass_a',
  'm0_grass_b',
  'm0_grass_c',
  'm0_dirt',
  'm0_floor_a',
  'm0_floor_b',
  'm0_wall_a',
  'm0_wall_b',
  'm0_crate',
  'm0_bush',
  'm0_beacon',
  'm0_player',
  'm0_shadow',
  'm0_glow',
] as const;

export type M0TextureKey = (typeof M0_TEXTURE_KEYS)[number];
