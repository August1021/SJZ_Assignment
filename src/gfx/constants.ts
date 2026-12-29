/** Shared, Phaser-free constants for the SJZ block-art kit. */

/** World grid pitch: every world tile and humanoid frame is built for 32px cells. */
export const ART_TILE_SIZE = 32;

/** Size of a square world tile texture. */
export const ART_TILE_WIDTH = ART_TILE_SIZE;
export const ART_TILE_HEIGHT = ART_TILE_SIZE;

/** Size of player / enemy / dummy / pickup / container icons. */
export const ART_SPRITE_SIZE = 32;

/** Tall two-cell container size (tool cabinet). */
export const ART_TALL_CONTAINER_WIDTH = 32;
export const ART_TALL_CONTAINER_HEIGHT = 64;

/** FX exceptions to the 32px world grid (kept here so scenes never hard-code them). */
export const ART_FX_SIZES = {
  crosshair: 24,
  muzzleFlash: 16,
  hitSpark: 16,
  bullet: 8,
  bulletHole: 8,
  shellCasing: 4,
  shadowWidth: 32,
  shadowHeight: 16,
  qualityBadge: 16,
} as const;

/** Number of hand-authored frames in the muzzle flash / impact spark strips. */
export const ART_MUZZLE_FLASH_FRAME_COUNT = 4;
export const ART_HIT_SPARK_FRAME_COUNT = 3;
export const ART_BULLET_HOLE_VARIANT_COUNT = 3;
