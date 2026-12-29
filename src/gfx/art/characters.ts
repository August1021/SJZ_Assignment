/**
 * Player operative — cyan-headed, steel-armoured block hero.
 *
 * Keys:
 *   player_s / player_n / player_e / player_w            (idle, 4 facings)
 *   player_s_walk / player_n_walk / player_e_walk / player_w_walk
 *   player_body        -> alias of player_s   (generic single-sprite default)
 *   player_body_walk   -> alias of player_s_walk
 *
 * The sprite is designed for setOrigin(0.5, 0.5) and a 32×32 physics body /
 * footprint that is slightly smaller than the drawn silhouette.
 */

import type { TextureDefinition } from '../types.ts';
import { drawOperative, FACING4, type Facing4, type OperativeTheme } from './operative.ts';

export const PLAYER_THEME: OperativeTheme = {
  armor: 'mid',
  armorHi: 'highlight',
  armorLo: 'wall',
  shoulder: 'cyan',
  shoulderHi: 'white',
  shoulderLo: 'wall',
  helmet: 'cyan',
  helmetHi: 'white',
  helmetLo: 'wall',
  visor: 'abyss',
  visorGlow: 'white',
  trim: 'white',
  trimHi: 'white',
  pack: 'wall',
  packHi: 'mid',
  packLo: 'abyss',
  packStripe: 'cyan',
  boots: 'wall',
  bootsHi: 'mid',
  glove: 'wall',
  gloveHi: 'highlight',
  gun: 'mid',
  gunHi: 'highlight',
  emblem: 'chevron',
  crest: null,
  band: null,
};

export type PlayerFacing = Facing4;
export type PlayerTextureKey = `player_${PlayerFacing}` | `player_${PlayerFacing}_walk`;

/** Texture key for a player facing + movement state. */
export function playerTextureKey(facing: PlayerFacing, walking = false): PlayerTextureKey {
  return walking ? `player_${facing}_walk` : `player_${facing}`;
}

const ORDER: Record<Facing4, number> = { s: 0, n: 1, e: 2, w: 3 };
const ORDERED_FACINGS: readonly Facing4[] = [...FACING4].sort((a, b) => ORDER[a] - ORDER[b]);

export const PLAYER_TEXTURES = ORDERED_FACINGS.flatMap((facing) => [
  {
    key: `player_${facing}` as const,
    width: 32,
    height: 32,
    group: 'character' as const,
    description: `玩家方块角色（朝向 ${facing}，待机）：青色头盔 + 钢甲 + 白刃高光。`,
    origin: [0.5, 0.5] as const,
    footprint: [1, 1] as const,
    tags: ['player', 'character', `facing_${facing}`, 'idle'] as const,
    draw: () => drawOperative(PLAYER_THEME, facing, false),
  },
  {
    key: `player_${facing}_walk` as const,
    width: 32,
    height: 32,
    group: 'character' as const,
    description: `玩家方块角色（朝向 ${facing}，迈步帧）：身体上浮 1px + 靴子交替。`,
    origin: [0.5, 0.5] as const,
    footprint: [1, 1] as const,
    tags: ['player', 'character', `facing_${facing}`, 'walk'] as const,
    draw: () => drawOperative(PLAYER_THEME, facing, true),
  },
]) satisfies readonly TextureDefinition[];
