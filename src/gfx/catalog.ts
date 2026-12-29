/**
 * SJZ block-art catalog — the single registry every scene and test talks to.
 *
 *  • BLOCK_TEXTURE_DEFINITIONS: every real texture, grouped by category.
 *  • TEXTURE_ALIASES: convenience keys (player_body, enemy_raider, …).
 *  • renderBlockTexture(key): pure pixel generation (no Phaser, no DOM).
 *  • getBlockTextureSpec(key): dimensions, origin, footprint, group, description.
 *
 * Keys are strict string-literal unions, so typo'd keys fail `tsc` before runtime.
 */

import { CONTAINER_TEXTURES } from './art/containers.ts';
import {
  PLAYER_TEXTURES,
  playerTextureKey,
  type PlayerFacing,
  type PlayerTextureKey,
} from './art/characters.ts';
import { COMBAT_FX_TEXTURES } from './art/combatFx.ts';
import {
  ENEMY_TEXTURES,
  ENEMY_TEXTURE_ALIASES,
  enemyAliasKey,
  enemyTextureKey,
  type EnemyKind,
  type EnemyTextureKey,
} from './art/enemies.ts';
import { GROUND_TEXTURES } from './art/ground.ts';
import { ITEM_TEXTURES } from './art/items.ts';
import { PROP_TEXTURES } from './art/props.ts';
import { UI_TEXTURES } from './art/ui.ts';
import { WALL_TEXTURES } from './art/walls.ts';
import type { PixelBuffer } from './pixelBuffer.ts';
import type { BlockTextureSpec, TextureDefinition, TextureGroup } from './types.ts';

export type { BlockTextureSpec, TextureDefinition, TextureGroup, TextureOrigin } from './types.ts';

/** Every concrete texture in deterministic, grouped order. */
export const BLOCK_TEXTURE_DEFINITIONS = [
  ...GROUND_TEXTURES,
  ...WALL_TEXTURES,
  ...CONTAINER_TEXTURES,
  ...PLAYER_TEXTURES,
  ...ENEMY_TEXTURES,
  ...ITEM_TEXTURES,
  ...COMBAT_FX_TEXTURES,
  ...UI_TEXTURES,
  ...PROP_TEXTURES,
] as const satisfies readonly TextureDefinition[];

/** Literal union of all concrete texture keys (typo-proof). */
export type CoreBlockTextureKey = (typeof BLOCK_TEXTURE_DEFINITIONS)[number]['key'];

/**
 * Convenience aliases. Each alias resolves to another texture's pixels so scenes
 * can say `player_body` / `enemy_raider` without caring about facing direction.
 */
export const TEXTURE_ALIASES = {
  player_body: 'player_s',
  player_body_walk: 'player_s_walk',
  ...ENEMY_TEXTURE_ALIASES,
} as const satisfies Readonly<Record<string, CoreBlockTextureKey>>;

export type BlockTextureAlias = keyof typeof TEXTURE_ALIASES;

/** Every valid key, concrete or alias. */
export type BlockTextureKey = CoreBlockTextureKey | BlockTextureAlias;

export type { EnemyKind, EnemyTextureKey, PlayerFacing, PlayerTextureKey };

export { enemyAliasKey, enemyTextureKey, playerTextureKey };

const GROUP_ORDER: readonly TextureGroup[] = [
  'terrain',
  'wall',
  'container',
  'character',
  'enemy',
  'item',
  'fx',
  'ui',
  'prop',
];

function toSpec(def: TextureDefinition): BlockTextureSpec {
  if (def.footprint === undefined) {
    return {
      key: def.key,
      width: def.width,
      height: def.height,
      group: def.group,
      description: def.description,
      origin: def.origin,
      tags: def.tags ?? [],
    };
  }
  return {
    key: def.key,
    width: def.width,
    height: def.height,
    group: def.group,
    description: def.description,
    origin: def.origin,
    footprint: def.footprint,
    tags: def.tags ?? [],
  };
}

/** Metadata for every concrete key, then for aliases. */
export const BLOCK_TEXTURE_SPECS: readonly BlockTextureSpec[] = [
  ...BLOCK_TEXTURE_DEFINITIONS.map((def) => toSpec(def)),
  ...Object.entries(TEXTURE_ALIASES).map(([alias, target]) => {
    const base = BLOCK_TEXTURE_DEFINITIONS.find((def) => def.key === target);
    if (base === undefined) throw new Error(`Alias ${alias} points at missing texture ${target}`);
    return {
      ...toSpec(base),
      key: alias,
      description: `${toSpec(base).description}（别名 → ${target}）`,
      aliasOf: target,
    };
  }),
];

const SPEC_BY_KEY: ReadonlyMap<string, BlockTextureSpec> = new Map(
  BLOCK_TEXTURE_SPECS.map((spec) => [spec.key, spec] as const),
);

const DEF_BY_KEY: ReadonlyMap<string, TextureDefinition> = new Map(
  BLOCK_TEXTURE_DEFINITIONS.map((def) => [def.key, def] as const),
);

const ALIAS_BY_KEY: ReadonlyMap<string, CoreBlockTextureKey> = new Map(
  Object.entries(TEXTURE_ALIASES).map(([alias, target]) => [alias, target] as const),
);

/** All valid texture keys (concrete first, then aliases), in stable order. */
export const BLOCK_TEXTURE_KEYS: readonly BlockTextureKey[] = BLOCK_TEXTURE_SPECS.map(
  (spec) => spec.key as BlockTextureKey,
);

export const BLOCK_TEXTURE_GROUPS = GROUP_ORDER;

/** True when a key exists in the catalog (concrete or alias). */
export function isBlockTextureKey(value: string): value is BlockTextureKey {
  return SPEC_BY_KEY.has(value);
}

/** Resolve an alias to its concrete target; concrete keys resolve to themselves. */
export function resolveBlockTextureKey(key: BlockTextureKey): CoreBlockTextureKey {
  return ALIAS_BY_KEY.get(key) ?? (key as CoreBlockTextureKey);
}

/** Look up metadata; throws a descriptive error on an unknown key. */
export function getBlockTextureSpec(key: BlockTextureKey): BlockTextureSpec {
  const spec = SPEC_BY_KEY.get(key);
  if (spec === undefined) {
    throw new Error(`Unknown block texture key: ${String(key)}`);
  }
  return spec;
}

/** Specs belonging to a group (aliases included when they point into the group). */
export function listBlockTexturesByGroup(group: TextureGroup): readonly BlockTextureSpec[] {
  return BLOCK_TEXTURE_SPECS.filter((spec) => spec.group === group);
}

/**
 * Pure pixel generation: deterministic, Phaser-free, safe in Node.
 * Always returns a fresh buffer so callers can never mutate shared art.
 */
export function renderBlockTexture(key: BlockTextureKey): PixelBuffer {
  const resolved = resolveBlockTextureKey(key);
  const def = DEF_BY_KEY.get(resolved);
  if (def === undefined) {
    throw new Error(`Unknown block texture key: ${String(key)}`);
  }
  return def.draw();
}

/** Render every concrete texture once (used by previews and validation tests). */
export function renderAllBlockTextures(): ReadonlyMap<CoreBlockTextureKey, PixelBuffer> {
  const map = new Map<CoreBlockTextureKey, PixelBuffer>();
  for (const def of BLOCK_TEXTURE_DEFINITIONS) {
    map.set(def.key, def.draw());
  }
  return map;
}

/** Names of all concrete keys in a group. */
export function blockTextureKeysInGroup(group: TextureGroup): readonly CoreBlockTextureKey[] {
  return BLOCK_TEXTURE_DEFINITIONS.filter((def) => def.group === group).map((def) => def.key);
}

/** Stable count summary used by docs and tests. */
export const BLOCK_TEXTURE_SUMMARY: Readonly<Record<TextureGroup, number>> = Object.fromEntries(
  GROUP_ORDER.map((group) => [
    group,
    BLOCK_TEXTURE_DEFINITIONS.filter((def) => def.group === group).length,
  ]),
) as Record<TextureGroup, number>;
