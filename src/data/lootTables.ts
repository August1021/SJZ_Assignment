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

const entry = (itemId: ItemId, weight: number, min = 1, max = min): LootEntry => ({
  itemId,
  weight,
  min,
  max,
});

/**
 * v1.0 tables (D1 difficulty and MAIN_MAP). Contents must not change.
 * @internal exported for unit tests that compare D1 stability.
 */
export const BASE_LOOT_TABLES = {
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

type ContainerKindKey = 'crate' | 'cabinet' | 'safe';
type DifficultyTier = 2 | 3 | 4 | 5;

/**
 * Per-tier additions derived from the "获得" (source) column of content-economy.md.
 * An item with `Dn+ C/B` appears in every crate_tN and cabinet_tN for N >= n, etc.
 */
const TIER_ADDITIONS: Readonly<
  Record<ContainerKindKey, Readonly<Record<DifficultyTier, readonly LootEntry[]>>>
> = {
  crate: {
    2: [
      entry('ammo_556', 12, 6, 16),
      entry('ammo_shell', 8, 3, 8),
      entry('med_spray', 8),
      entry('att_red_dot', 4),
      entry('att_ext_mag', 4),
      entry('att_foregrip', 4),
      entry('cable_reel', 12, 1, 2),
      entry('gas_filter', 10, 1, 2),
      entry('solder_kit', 10),
      entry('col_rail_ticket', 4),
      entry('lockpick', 4),
    ],
    3: [entry('med_stim', 5), entry('servo', 8)],
    4: [entry('blueprint_tube', 5), entry('col_film_reel', 2)],
    5: [entry('amber_core', 3), entry('col_city_seal', 2)],
  },
  cabinet: {
    2: [
      entry('ammo_556', 12, 6, 16),
      entry('ammo_shell', 8, 3, 8),
      entry('armor_scout', 2),
      entry('weapon_revolver', 3),
      entry('weapon_carbine', 2),
      entry('weapon_shotgun', 2),
      entry('med_spray', 8),
      entry('att_red_dot', 4),
      entry('att_ext_mag', 4),
      entry('att_foregrip', 4),
      entry('att_light_stock', 4),
      entry('solder_kit', 10),
      entry('lens', 10),
      entry('col_rail_ticket', 4),
      entry('col_glass_plate', 3),
    ],
    3: [
      entry('weapon_auto_pistol', 2),
      entry('weapon_smg2', 2),
      entry('armor_medium', 2),
      entry('med_painkiller', 5),
      entry('med_stim', 5),
      entry('att_compensator', 3),
      entry('att_choke', 2),
      entry('att_quick_mag', 3),
      entry('att_light_grip', 3),
      entry('servo', 8),
      entry('sample_case', 8),
      entry('silver_ingot', 6),
      entry('col_field_notes', 3),
    ],
    4: [
      entry('ammo_heavy', 5, 2, 5),
      entry('att_suppressor', 2),
      entry('att_heavy_stock', 2),
      entry('blueprint_tube', 5),
    ],
    5: [entry('armor_exo', 1), entry('weapon_lmg', 1)],
  },
  safe: {
    2: [entry('col_glass_plate', 3)],
    3: [
      entry('att_scope', 3),
      entry('att_light_grip', 3),
      entry('armor_medium', 2),
      entry('weapon_smg2', 2),
      entry('silver_ingot', 6),
      entry('col_field_notes', 3),
      entry('col_brass_compass', 2),
    ],
    4: [
      entry('weapon_dmr', 2),
      entry('weapon_assault', 2),
      entry('weapon_shotgun_auto', 1),
      entry('armor_fortress', 2),
      entry('att_suppressor', 2),
      entry('att_heavy_stock', 2),
      entry('signal_core', 6),
      entry('blueprint_tube', 5),
      entry('col_film_reel', 2),
    ],
    5: [
      entry('weapon_lmg', 1),
      entry('weapon_sniper', 1),
      entry('armor_exo', 1),
      entry('amber_core', 3),
      entry('col_city_seal', 2),
    ],
  },
};

function makeTierTable(id: string, kind: ContainerKindKey, tier: DifficultyTier): LootTable {
  const base = BASE_LOOT_TABLES[kind];
  const entries: LootEntry[] = [...base.entries];
  for (const t of [2, 3, 4, 5] as const) {
    if (t <= tier) entries.push(...TIER_ADDITIONS[kind][t]);
  }
  const table: {
    id: string;
    rolls: readonly [number, number];
    entries: LootEntry[];
    guaranteed?: { itemId: ItemId; count: number }[];
  } = {
    id,
    rolls: base.rolls,
    entries,
  };
  if ('guaranteed' in base && base.guaranteed !== undefined) {
    table.guaranteed = base.guaranteed.map((g) => ({ itemId: g.itemId, count: g.count }));
  }
  return table;
}

/**
 * Loot tables for world containers and enemy corpses.
 * All weights are relative; entries with identical quantity gather in the UI.
 */
export const LOOT_TABLES = {
  ...BASE_LOOT_TABLES,
  crate_t2: makeTierTable('crate_t2', 'crate', 2),
  crate_t3: makeTierTable('crate_t3', 'crate', 3),
  crate_t4: makeTierTable('crate_t4', 'crate', 4),
  crate_t5: makeTierTable('crate_t5', 'crate', 5),
  cabinet_t2: makeTierTable('cabinet_t2', 'cabinet', 2),
  cabinet_t3: makeTierTable('cabinet_t3', 'cabinet', 3),
  cabinet_t4: makeTierTable('cabinet_t4', 'cabinet', 4),
  cabinet_t5: makeTierTable('cabinet_t5', 'cabinet', 5),
  safe_t2: makeTierTable('safe_t2', 'safe', 2),
  safe_t3: makeTierTable('safe_t3', 'safe', 3),
  safe_t4: makeTierTable('safe_t4', 'safe', 4),
  safe_t5: makeTierTable('safe_t5', 'safe', 5),
  keycache_amber: {
    id: 'keycache_amber',
    rolls: [1, 2],
    entries: [
      entry('scrap', 30, 1, 2),
      entry('cable_reel', 25, 1, 1),
      entry('gas_filter', 25, 1, 1),
      entry('ammo_pistol', 20, 4, 8),
      entry('med_bandage', 15, 1, 1),
    ],
    guaranteed: [{ itemId: 'keycard_amber', count: 1 }],
  },
  keycache_cobalt: {
    id: 'keycache_cobalt',
    rolls: [1, 2],
    entries: [
      entry('wire', 30, 1, 2),
      entry('battery', 25, 1, 1),
      entry('solder_kit', 20, 1, 1),
      entry('ammo_rifle', 20, 8, 12),
      entry('medkit', 10, 1, 1),
      entry('lens', 10, 1, 1),
    ],
    guaranteed: [{ itemId: 'keycard_cobalt', count: 1 }],
  },
  corpse_scavenger: {
    id: 'corpse_scavenger',
    rolls: [1, 2],
    entries: [
      entry('ammo_pistol', 30, 4, 10),
      entry('scrap', 30, 1, 2),
      entry('ration', 20, 1, 1),
      entry('cable_reel', 15, 1, 1),
      entry('gas_filter', 12, 1, 1),
      entry('med_bandage', 10, 1, 1),
    ],
  },
  corpse_sentinel: {
    id: 'corpse_sentinel',
    rolls: [2, 3],
    entries: [
      entry('ammo_556', 22, 10, 20),
      entry('ammo_rifle', 14, 10, 18),
      entry('medkit', 12),
      entry('circuit', 10),
      entry('armor_medium', 8),
      entry('wire', 8, 1, 2),
      entry('weapon_smg2', 6),
      entry('weapon_carbine', 6),
      entry('silver_ingot', 5),
      entry('att_scope', 4),
      entry('att_compensator', 4),
      entry('att_light_grip', 4),
      entry('col_glass_plate', 3),
      entry('weapon_dmr', 2),
      entry('col_brass_compass', 1),
    ],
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
