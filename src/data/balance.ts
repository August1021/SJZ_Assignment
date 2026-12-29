/** Central gameplay tuning. Pure numbers only — no Phaser or DOM imports. */

export const TILE = 32;

export const RAID = {
  durationMs: 600_000,
  extractChannelMs: 8_000,
  extractRadius: 72,
  extractMaxStepMs: 80,
  enemyLimit: 20,
  bulletPoolSize: 200,
  particleLimit: 500,
} as const;

export const PLAYER = {
  maxHp: 100,
  radius: 11,
  moveSpeed: 170,
  sprintSpeed: 240,
  staminaMax: 100,
  sprintDrainPerSec: 22,
  staminaRegenPerSec: 16,
  staminaRegenDelayMs: 800,
  sprintMinStamina: 8,
  interactRange: 46,
  startAmmoReserveScale: 1,
} as const;

export const BACKPACK = { width: 6, height: 4 } as const;
export const SECURE = { width: 2, height: 1 } as const;
export const STASH = { width: 12, height: 8 } as const;
export const LOOT_GRID = { width: 4, height: 4 } as const;

export const COMBAT = {
  playerBulletRadius: 3,
  enemyBulletRadius: 3,
  bulletLifePaddingMs: 100,
  hitInvulnerabilityMs: 0,
  friendlyFire: false,
  startingWeaponMagFill: true,
} as const;

export const ECONOMY = {
  sellRate: 0.7,
  /** Guaranteed spread: sale unit price is strictly below purchase price. */
  minTradeSpread: 0.15,
  starterMoney: 0,
  starterKit: {
    sidearmItemId: 'weapon_pistol',
    pistolAmmo: 24,
    bandages: 2,
  },
} as const;

export const INTERACTION = {
  containerHold: {
    crate: 1_000,
    cabinet: 1_800,
    safe: 2_600,
    corpse: 1_000,
  },
  medkitRefundOnChannelCancel: true,
} as const;

export const AI = {
  searchDurationMs: 2_400,
  alertDurationMs: 3_000,
  loseSightGraceMs: 1_500,
  pathRecomputeMs: 450,
  maxPathNodes: 700,
  visionCloseRadius: 90,
  shotDamageToPlayer: 1,
  minAdvanceDistance: 40,
  /** v1.1: first minute is a gentle onboarding window (perception only, no damage change). */
  graceMs: 60_000,
  graceVisionScale: 0.8,
  graceHearingScale: 0.55,
} as const;

/** Convenience scalar limits exposed in one place for tests/docs. */
export const LIMITS = {
  maxEnemies: RAID.enemyLimit,
  maxBullets: RAID.bulletPoolSize,
  maxParticles: RAID.particleLimit,
  coreCoverageTarget: 0.8,
  verticalSliceCoreCoverageTarget: 0.6,
} as const;
