import type { ItemId } from './items';

export interface LootEntry {
  readonly itemId: ItemId;
  /** Relative weight, positive integer. */
  readonly weight: number;
  readonly min: number;
  readonly max: number;
}

export interface LootTable {
  readonly id: string;
  /** Inclusive range of independent weighted picks. */
  readonly rolls: readonly [number, number];
  readonly entries: readonly LootEntry[];
  /** Always rolled in addition to random picks. */
  readonly guaranteed?: readonly { readonly itemId: ItemId; readonly count: number }[];
}

/**
 * Loot tables for world containers and enemy corpses.
 * All weights are relative; entries with identical quantity gather in the UI.
 */
export const LOOT_TABLES = {
  crate: {
    id: 'crate',
    rolls: [1, 3],
    entries: [
      { itemId: 'scrap', weight: 30, min: 1, max: 3 },
      { itemId: 'ration', weight: 20, min: 1, max: 2 },
      { itemId: 'ammo_pistol', weight: 22, min: 6, max: 18 },
      { itemId: 'ammo_rifle', weight: 10, min: 5, max: 12 },
      { itemId: 'med_bandage', weight: 14, min: 1, max: 1 },
      { itemId: 'wire', weight: 6, min: 1, max: 1 },
      { itemId: 'battery', weight: 3, min: 1, max: 1 },
    ],
  },
  cabinet: {
    id: 'cabinet',
    rolls: [2, 3],
    entries: [
      { itemId: 'scrap', weight: 12, min: 1, max: 2 },
      { itemId: 'wire', weight: 18, min: 1, max: 2 },
      { itemId: 'battery', weight: 16, min: 1, max: 1 },
      { itemId: 'circuit', weight: 10, min: 1, max: 1 },
      { itemId: 'toolbox', weight: 6, min: 1, max: 1 },
      { itemId: 'med_bandage', weight: 16, min: 1, max: 1 },
      { itemId: 'medkit', weight: 6, min: 1, max: 1 },
      { itemId: 'ammo_pistol', weight: 12, min: 8, max: 20 },
      { itemId: 'ammo_rifle', weight: 9, min: 5, max: 15 },
      { itemId: 'armor_light', weight: 3, min: 1, max: 1 },
      { itemId: 'weapon_smg', weight: 2, min: 1, max: 1 },
      { itemId: 'grenade', weight: 10, min: 1, max: 1 },
      { itemId: 'watch', weight: 1, min: 1, max: 1 },
    ],
  },
  safe: {
    id: 'safe',
    rolls: [1, 3],
    entries: [
      { itemId: 'circuit', weight: 20, min: 1, max: 1 },
      { itemId: 'watch', weight: 18, min: 1, max: 1 },
      { itemId: 'gold_bar', weight: 8, min: 1, max: 1 },
      { itemId: 'core_chip', weight: 2, min: 1, max: 1 },
      { itemId: 'armor_heavy', weight: 4, min: 1, max: 1 },
      { itemId: 'armor_light', weight: 8, min: 1, max: 1 },
      { itemId: 'medkit', weight: 8, min: 1, max: 1 },
      { itemId: 'ammo_rifle', weight: 10, min: 10, max: 20 },
      { itemId: 'ammo_pistol', weight: 10, min: 10, max: 20 },
      { itemId: 'weapon_smg', weight: 5, min: 1, max: 1 },
      { itemId: 'weapon_rifle', weight: 4, min: 1, max: 1 },
      { itemId: 'grenade', weight: 8, min: 1, max: 1 },
      { itemId: 'toolbox', weight: 8, min: 1, max: 1 },
    ],
    guaranteed: [{ itemId: 'circuit', count: 1 }],
  },
  corpse_raider: {
    id: 'corpse_raider',
    rolls: [1, 2],
    entries: [
      { itemId: 'ammo_pistol', weight: 30, min: 4, max: 12 },
      { itemId: 'med_bandage', weight: 15, min: 1, max: 1 },
      { itemId: 'scrap', weight: 25, min: 1, max: 2 },
      { itemId: 'weapon_pistol', weight: 25, min: 1, max: 1 },
      { itemId: 'ration', weight: 16, min: 1, max: 1 },
    ],
  },
  corpse_guard: {
    id: 'corpse_guard',
    rolls: [2, 3],
    entries: [
      { itemId: 'ammo_rifle', weight: 22, min: 8, max: 16 },
      { itemId: 'ammo_pistol', weight: 14, min: 8, max: 18 },
      { itemId: 'medkit', weight: 12, min: 1, max: 1 },
      { itemId: 'armor_light', weight: 14, min: 1, max: 1 },
      { itemId: 'weapon_smg', weight: 14, min: 1, max: 1 },
      { itemId: 'weapon_rifle', weight: 6, min: 1, max: 1 },
      { itemId: 'wire', weight: 16, min: 1, max: 2 },
      { itemId: 'grenade', weight: 6, min: 1, max: 1 },
      { itemId: 'circuit', weight: 10, min: 1, max: 1 },
    ],
  },
  corpse_elite: {
    id: 'corpse_elite',
    rolls: [3, 4],
    entries: [
      { itemId: 'weapon_rifle', weight: 24, min: 1, max: 1 },
      { itemId: 'armor_heavy', weight: 18, min: 1, max: 1 },
      { itemId: 'ammo_rifle', weight: 24, min: 15, max: 30 },
      { itemId: 'gold_bar', weight: 16, min: 1, max: 1 },
      { itemId: 'core_chip', weight: 8, min: 1, max: 1 },
      { itemId: 'watch', weight: 12, min: 1, max: 1 },
      { itemId: 'grenade', weight: 10, min: 1, max: 1 },
      { itemId: 'medkit', weight: 20, min: 1, max: 1 },
    ],
    guaranteed: [{ itemId: 'circuit', count: 1 }],
  },
} as const satisfies Readonly<Record<string, LootTable>>;

export type LootTableId = keyof typeof LOOT_TABLES;

export function isLootTableId(value: string): value is LootTableId {
  return Object.prototype.hasOwnProperty.call(LOOT_TABLES, value);
}

export function getLootTable(tableId: string): LootTable {
  const table = (LOOT_TABLES as Readonly<Record<string, LootTable>>)[tableId];
  if (table === undefined) throw new Error(`Unknown loot table: ${tableId}`);
  return table;
}
