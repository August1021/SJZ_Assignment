/**
 * SJZ block-art public API (M0-02).
 *
 * Typical scene wiring:
 *
 *   import { createBlockTextures, playerTextureKey, getBlockTextureSpec } from '../gfx/index.ts';
 *
 *   // BootScene.create()
 *   createBlockTextures(this);            // 95 keys, idempotent, NEAREST, zero assets
 *   this.scene.start('Raid');
 *
 *   // Any scene: keys are strict literals, so typos fail tsc.
 *   this.add.image(0, 0, 'tile_grass').setOrigin(0);
 *   this.add.image(16, 16, playerTextureKey('s', false)).setOrigin(0.5);
 *   this.add.image(x, y, 'crate_wood').setOrigin(0);
 *
 * For metadata-driven placement use `getBlockTextureSpec(key)`; for aiming use
 * `facingFromAngle(angle)`; for the quality dual-coding use `QUALITY_TIERS` +
 * `quality_badge_1..5`.
 */

export * from './palette.ts';
export * from './pixelBuffer.ts';
export * from './random.ts';
export * from './constants.ts';
export * from './facing.ts';
export * from './catalog.ts';
export * from './createBlockTextures.ts';
export { FACING4, type Facing4 } from './art/operative.ts';
export { PLAYER_THEME } from './art/characters.ts';
export { ENEMY_THEMES } from './art/enemies.ts';
export { QUALITY_TIERS, type QualityTier } from './art/ui.ts';
