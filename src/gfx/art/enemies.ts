/**
 * Enemy operatives + the M1 training dummy.
 *
 * Humanoid enemies reuse the same 32×32 block-operative skeleton as the player
 * so silhouettes, light direction and animation rhythm stay coherent. They are
 * distinguished by BOTH colour and silhouette/detail (accessibility dual-coding):
 *   raider — timber/leather, red bandana, lightning chest mark (no crest)
 *   guard  — steel plates, gold helmet stripe, gold diamond badge
 *   elite  — wider purple pauldrons + gold horns + crown badge, bulky frame
 *   scavenger — moss camo, leather helmet, ochre trim, chevron badge
 *   sentinel  — long-barrel steel suit, white trim, crosshair cross badge
 *
 * Keys: enemy_<kind>_<facing>[_walk] for kind in raider|guard|elite|scavenger|sentinel and
 *       facing in s|n|e|w; plus the convenience aliases enemy_raider,
 *       enemy_guard and enemy_elite (== *_s idle).
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import type { TextureDefinition } from '../types.ts';
import { drawBlock, drawShadow } from './shared.ts';
import { drawOperative, type Facing4, type OperativeTheme } from './operative.ts';

export type EnemyKind = 'raider' | 'guard' | 'elite' | 'scavenger' | 'sentinel';

export const ENEMY_THEMES: Readonly<Record<EnemyKind, OperativeTheme>> = {
  raider: {
    armor: 'timber',
    armorHi: 'ochre',
    armorLo: 'bark',
    shoulder: 'timber',
    shoulderHi: 'ochre',
    shoulderLo: 'bark',
    helmet: 'timber',
    helmetHi: 'ochre',
    helmetLo: 'bark',
    visor: 'abyss',
    visorGlow: 'danger',
    trim: 'danger',
    trimHi: 'gold',
    pack: 'bark',
    packHi: 'timber',
    packLo: 'abyss',
    packStripe: 'danger',
    boots: 'bark',
    bootsHi: 'timber',
    glove: 'bark',
    gloveHi: 'ochre',
    gun: 'wall',
    gunHi: 'highlight',
    emblem: 'bolt',
    crest: null,
    band: 'danger',
  },
  guard: {
    armor: 'mid',
    armorHi: 'highlight',
    armorLo: 'wall',
    shoulder: 'wall',
    shoulderHi: 'highlight',
    shoulderLo: 'abyss',
    helmet: 'mid',
    helmetHi: 'highlight',
    helmetLo: 'wall',
    visor: 'abyss',
    visorGlow: 'danger',
    trim: 'gold',
    trimHi: 'white',
    pack: 'wall',
    packHi: 'mid',
    packLo: 'abyss',
    packStripe: 'gold',
    boots: 'wall',
    bootsHi: 'highlight',
    glove: 'wall',
    gloveHi: 'highlight',
    gun: 'mid',
    gunHi: 'highlight',
    emblem: 'diamond',
    crest: 'stripe',
    band: null,
  },
  elite: {
    armor: 'wall',
    armorHi: 'mid',
    armorLo: 'abyss',
    shoulder: 'purple',
    shoulderHi: 'white',
    shoulderLo: 'abyss',
    helmet: 'mid',
    helmetHi: 'highlight',
    helmetLo: 'wall',
    visor: 'abyss',
    visorGlow: 'danger',
    trim: 'gold',
    trimHi: 'white',
    pack: 'wall',
    packHi: 'purple',
    packLo: 'abyss',
    packStripe: 'gold',
    boots: 'wall',
    bootsHi: 'mid',
    glove: 'wall',
    gloveHi: 'highlight',
    gun: 'mid',
    gunHi: 'highlight',
    emblem: 'crown',
    bulk: true,
    crest: 'horns',
    band: null,
  },
  scavenger: {
    armor: 'moss',
    armorHi: 'leaf',
    armorLo: 'ground',
    shoulder: 'moss',
    shoulderHi: 'leaf',
    shoulderLo: 'abyss',
    helmet: 'bark',
    helmetHi: 'timber',
    helmetLo: 'abyss',
    visor: 'abyss',
    visorGlow: 'gold',
    trim: 'ochre',
    trimHi: 'gold',
    pack: 'timber',
    packHi: 'ochre',
    packLo: 'bark',
    packStripe: 'moss',
    boots: 'bark',
    bootsHi: 'timber',
    glove: 'bark',
    gloveHi: 'ochre',
    gun: 'wall',
    gunHi: 'mid',
    emblem: 'chevron',
    crest: null,
    band: 'moss',
  },
  sentinel: {
    armor: 'wall',
    armorHi: 'highlight',
    armorLo: 'ground',
    shoulder: 'mid',
    shoulderHi: 'white',
    shoulderLo: 'abyss',
    helmet: 'mid',
    helmetHi: 'highlight',
    helmetLo: 'wall',
    visor: 'abyss',
    visorGlow: 'danger',
    trim: 'white',
    trimHi: 'danger',
    pack: 'wall',
    packHi: 'mid',
    packLo: 'abyss',
    packStripe: 'white',
    boots: 'ground',
    bootsHi: 'wall',
    glove: 'wall',
    gloveHi: 'highlight',
    gun: 'highlight',
    gunHi: 'white',
    emblem: 'cross',
    crest: 'stripe',
    band: null,
  },
};

export type EnemyTextureKey =
  | EnemyKind
  | `enemy_${EnemyKind}`
  | `enemy_${EnemyKind}_${Facing4}`
  | `enemy_${EnemyKind}_${Facing4}_walk`;

/** Texture key for an enemy type + facing + movement state. */
export function enemyTextureKey(
  kind: EnemyKind,
  facing: Facing4 = 's',
  walking = false,
): EnemyTextureKey {
  return walking ? `enemy_${kind}_${facing}_walk` : `enemy_${kind}_${facing}`;
}

/** Convenience alias key (south-facing idle) for an enemy kind. */
export function enemyAliasKey(kind: EnemyKind): `enemy_${EnemyKind}` {
  return `enemy_${kind}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Training dummy (M1 target that does not move)
// ─────────────────────────────────────────────────────────────────────────────

export function drawTrainingDummy(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 28, 12, 3.5, 0.5);

  // Post and stand
  drawBlock(buf, 13, 20, 6, 11, 'timber', { hi: 'ochre', lo: 'bark' });
  drawBlock(buf, 9, 28, 14, 3, 'bark', { hi: 'timber', lo: 'abyss' });
  // rope wraps on the post
  for (const y of [23, 26]) {
    buf.hline(14, y, 4, 'ochre');
    buf.set(14, y + 1, 'bark');
  }
  // Shoulders / crossbar
  drawBlock(buf, 3, 12, 6, 5, 'timber', { hi: 'ochre', lo: 'bark' });
  drawBlock(buf, 23, 12, 6, 5, 'timber', { hi: 'ochre', lo: 'bark' });
  buf.hline(4, 14, 4, 'bark');
  buf.hline(24, 14, 4, 'bark');

  // Target slab (thick wooden board)
  drawBlock(buf, 7, 4, 18, 17, 'timber', { hi: 'ochre', lo: 'bark' });
  buf.hline(9, 6, 8, 'ochre');
  buf.set(9, 7, 'ochre');
  // nested target rings (square so it stays blocky)
  buf.fillRect(10, 7, 12, 11, 'ochre');
  buf.strokeRect(10, 7, 12, 11, 'timber');
  buf.fillRect(12, 9, 8, 7, 'timber');
  buf.fillRect(13, 10, 6, 5, 'bark');
  buf.fillRect(14, 11, 4, 3, 'danger');
  buf.fillRect(15, 12, 2, 1, 'white');
  buf.set(15, 12, 'white');
  // ragged burlap corner + splinter
  buf.set(7, 4, 'abyss');
  buf.set(24, 4, 'abyss');
  buf.set(8, 5, 'ochre');
  buf.set(6, 8, 'ochre');
  buf.set(6, 9, 'timber');
  // nail heads
  for (const [nx, ny] of [
    [8, 5],
    [23, 5],
    [8, 19],
    [23, 19],
  ] as const) {
    buf.set(nx, ny, 'highlight');
  }
  // chipped interior edge
  buf.set(19, 15, 'ochre');
  buf.set(20, 15, 'timber');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Registry
// ─────────────────────────────────────────────────────────────────────────────

const KIND_CN: Readonly<Record<EnemyKind, string>> = {
  raider: '游荡者',
  guard: '守卫',
  elite: '精英',
  scavenger: '拾荒者',
  sentinel: '哨兵',
};

/**
 * Literal-key enemy definition helper. Keeping the generic key K makes the
 * catalog key unions exact (`enemy_raider_s_walk`, …) instead of widening to string.
 */
function enemyDef<K extends EnemyTextureKey>(
  key: K,
  kind: EnemyKind,
  facing: Facing4,
  walking: boolean,
): TextureDefinition & { readonly key: K } {
  return {
    key,
    width: 32,
    height: 32,
    group: 'enemy',
    description: `${KIND_CN[kind]}（朝向 ${facing}，${walking ? '迈步帧' : '待机'}）：方块人形敌人，色板与轮廓双重区分。`,
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['enemy', kind, `facing_${facing}`, walking ? 'walk' : 'idle'],
    draw: () => drawOperative(ENEMY_THEMES[kind], facing, walking),
  };
}

export const ENEMY_TEXTURES = [
  enemyDef('enemy_raider_s', 'raider', 's', false),
  enemyDef('enemy_raider_s_walk', 'raider', 's', true),
  enemyDef('enemy_raider_n', 'raider', 'n', false),
  enemyDef('enemy_raider_n_walk', 'raider', 'n', true),
  enemyDef('enemy_raider_e', 'raider', 'e', false),
  enemyDef('enemy_raider_e_walk', 'raider', 'e', true),
  enemyDef('enemy_raider_w', 'raider', 'w', false),
  enemyDef('enemy_raider_w_walk', 'raider', 'w', true),
  enemyDef('enemy_guard_s', 'guard', 's', false),
  enemyDef('enemy_guard_s_walk', 'guard', 's', true),
  enemyDef('enemy_guard_n', 'guard', 'n', false),
  enemyDef('enemy_guard_n_walk', 'guard', 'n', true),
  enemyDef('enemy_guard_e', 'guard', 'e', false),
  enemyDef('enemy_guard_e_walk', 'guard', 'e', true),
  enemyDef('enemy_guard_w', 'guard', 'w', false),
  enemyDef('enemy_guard_w_walk', 'guard', 'w', true),
  enemyDef('enemy_elite_s', 'elite', 's', false),
  enemyDef('enemy_elite_s_walk', 'elite', 's', true),
  enemyDef('enemy_elite_n', 'elite', 'n', false),
  enemyDef('enemy_elite_n_walk', 'elite', 'n', true),
  enemyDef('enemy_elite_e', 'elite', 'e', false),
  enemyDef('enemy_elite_e_walk', 'elite', 'e', true),
  enemyDef('enemy_elite_w', 'elite', 'w', false),
  enemyDef('enemy_elite_w_walk', 'elite', 'w', true),
  enemyDef('enemy_scavenger_s', 'scavenger', 's', false),
  enemyDef('enemy_scavenger_s_walk', 'scavenger', 's', true),
  enemyDef('enemy_scavenger_n', 'scavenger', 'n', false),
  enemyDef('enemy_scavenger_n_walk', 'scavenger', 'n', true),
  enemyDef('enemy_scavenger_e', 'scavenger', 'e', false),
  enemyDef('enemy_scavenger_e_walk', 'scavenger', 'e', true),
  enemyDef('enemy_scavenger_w', 'scavenger', 'w', false),
  enemyDef('enemy_scavenger_w_walk', 'scavenger', 'w', true),
  enemyDef('enemy_sentinel_s', 'sentinel', 's', false),
  enemyDef('enemy_sentinel_s_walk', 'sentinel', 's', true),
  enemyDef('enemy_sentinel_n', 'sentinel', 'n', false),
  enemyDef('enemy_sentinel_n_walk', 'sentinel', 'n', true),
  enemyDef('enemy_sentinel_e', 'sentinel', 'e', false),
  enemyDef('enemy_sentinel_e_walk', 'sentinel', 'e', true),
  enemyDef('enemy_sentinel_w', 'sentinel', 'w', false),
  enemyDef('enemy_sentinel_w_walk', 'sentinel', 'w', true),
  {
    key: 'enemy_dummy',
    width: 32,
    height: 32,
    group: 'enemy',
    description: '训练木桩（M1 靶子）：方形木靶 + 红心 + 木柱底座，不移动的受击目标。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['enemy', 'dummy', 'training', 'm1'],
    draw: () => drawTrainingDummy(),
  },
] as const satisfies readonly TextureDefinition[];

/** Aliases: `enemy_raider` etc. are the canonical south-facing idle textures. */
export const ENEMY_TEXTURE_ALIASES = {
  enemy_raider: 'enemy_raider_s',
  enemy_guard: 'enemy_guard_s',
  enemy_elite: 'enemy_elite_s',
} as const;
