/**
 * Maps a simulation `ContainerEntity` to a real gfx catalog texture key.
 * Kept Phaser-free so it can be unit tested in Node.
 */

import type { CoreBlockTextureKey } from '../gfx';
import type { ContainerEntity } from '../sim/types';

type WorldContainerKind = 'crate' | 'cabinet' | 'safe';

const CONTAINER_TEXTURES: Readonly<
  Record<WorldContainerKind, { closed: CoreBlockTextureKey; open: CoreBlockTextureKey }>
> = {
  crate: { closed: 'crate_wood', open: 'crate_wood_open' },
  cabinet: { closed: 'cabinet_tool', open: 'cabinet_tool_open' },
  safe: { closed: 'safe', open: 'safe_open' },
};

const CORPSE_KEYS: ReadonlySet<string> = new Set([
  'corpse_raider',
  'corpse_guard',
  'corpse_elite',
  'corpse_scavenger',
  'corpse_sentinel',
]);

export type ContainerTextureSource = Pick<ContainerEntity, 'kind' | 'opened' | 'lootTableId'>;

/**
 * Choose the sprite for a container:
 *  - crate/cabinet/safe → closed or `_open` variant from its texture pair;
 *  - corpse → `corpse_raider` / `corpse_guard` / `corpse_elite` via lootTableId
 *    (the sim sets `lootTableId = def.corpseTableId`); unknown table → raider.
 */
export function containerTextureKey(container: ContainerTextureSource): CoreBlockTextureKey {
  if (container.kind === 'corpse') {
    const key = container.lootTableId;
    return CORPSE_KEYS.has(key) ? (key as CoreBlockTextureKey) : 'corpse_raider';
  }
  const pair = CONTAINER_TEXTURES[container.kind];
  return container.opened ? pair.open : pair.closed;
}

/** True when this container should use an `_open` texture. */
export function isOpenedContainerTexture(key: string): boolean {
  return key.endsWith('_open');
}
