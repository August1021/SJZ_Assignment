/**
 * Loot rolling based on `LOOT_TABLES`. Pure TypeScript; all randomness flows
 * through the caller-provided seeded `Rng` so a container seed is reproducible.
 */

import { isEnemyKind, getEnemyDef } from '../data/enemies';
import type { ItemId } from '../data/items';
import { getLootTable, isLootTableId, LOOT_TABLES } from '../data/lootTables';
import type { LootEntry, LootTable } from '../data/lootTables';
import type { Rng } from './rng';

export interface LootDrop {
  readonly itemId: ItemId;
  readonly count: number;
}

export type { LootTableId } from '../data/lootTables';

/** Number of independent rolls to make for a table's `[minRolls, maxRolls]` range. */
function rollCount(rolls: readonly [number, number], rng: Rng): number {
  const rawMin = rolls[0];
  const rawMax = rolls[1];
  if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) {
    throw new RangeError(`rollLootTable: invalid rolls range [${rawMin}, ${rawMax}]`);
  }
  const lo = Math.max(0, Math.floor(Math.min(rawMin, rawMax)));
  const hi = Math.max(0, Math.floor(Math.max(rawMin, rawMax)));
  return lo === hi ? lo : rng.int(lo, hi);
}

/**
 * Weighted pick supporting both forms:
 *   pickWeighted(lootEntries, rng)                    // uses entry.weight
 *   pickWeighted(anyItems, item => item.weight, rng)  // custom weight selector
 *
 * Zero-weight entries are never selected. Throws a descriptive Error/RangeError
 * on an empty list, negative/non-finite weights, or total weight <= 0.
 */
export function pickWeighted(entries: readonly LootEntry[], rng: Rng): LootEntry;
export function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number, rng: Rng): T;
export function pickWeighted<T>(
  items: readonly T[],
  weightOrRng: Rng | ((item: T) => number),
  maybeRng?: Rng,
): T {
  const rng = typeof weightOrRng === 'function' ? maybeRng : weightOrRng;
  const weightOf: (item: T) => number =
    typeof weightOrRng === 'function'
      ? weightOrRng
      : (item: T) => (item as unknown as LootEntry).weight;

  if (rng === undefined) {
    throw new Error('pickWeighted: an Rng argument is required');
  }
  if (items.length === 0) {
    throw new Error('pickWeighted: cannot pick from an empty candidate list');
  }

  const weights: number[] = [];
  let total = 0;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i] as T;
    const weight = weightOf(item);
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(
        `pickWeighted: invalid weight ${weight} at index ${i} (must be finite and >= 0)`,
      );
    }
    weights.push(weight);
    total += weight;
  }
  if (!(total > 0)) {
    throw new Error('pickWeighted: total weight must be > 0 (all weights are zero)');
  }

  let roll = rng.next() * total;
  let lastPositiveIndex = -1;
  for (let i = 0; i < items.length; i += 1) {
    const weight = weights[i] ?? 0;
    if (weight <= 0) continue;
    lastPositiveIndex = i;
    if (roll < weight) return items[i] as T;
    roll -= weight;
  }
  // Floating-point boundary guard: return the last entry with positive weight.
  const fallback = items[lastPositiveIndex];
  if (fallback === undefined) {
    throw new Error('pickWeighted: internal selection failure');
  }
  return fallback;
}

/**
 * Roll a `LootTable` object directly (useful for custom tables and tests).
 * - Random picks use weighted selection and `rng.int(min, max)` quantity.
 * - Guaranteed entries are added on top of random picks.
 * - Duplicate itemIds are merged into one `{ itemId, count }` (first-seen order).
 * - Empty `entries` safely yields just the guaranteed items (or `[]`).
 */
export function rollLootTable(table: LootTable, rng: Rng): LootDrop[] {
  const merged = new Map<ItemId, number>();
  const add = (itemId: ItemId, count: number): void => {
    if (!Number.isFinite(count)) return;
    const qty = Math.floor(count);
    if (qty <= 0) return;
    merged.set(itemId, (merged.get(itemId) ?? 0) + qty);
  };

  if (table.entries.length > 0) {
    const count = rollCount(table.rolls, rng);
    for (let i = 0; i < count; i += 1) {
      const entry = pickWeighted(table.entries, rng);
      const lo = Math.floor(Math.min(entry.min, entry.max));
      const hi = Math.floor(Math.max(entry.min, entry.max));
      if (hi <= 0) continue;
      const qty = rng.int(Math.max(0, lo), Math.max(0, hi));
      add(entry.itemId, qty);
    }
  }

  if (table.guaranteed !== undefined) {
    for (const g of table.guaranteed) {
      add(g.itemId, g.count);
    }
  }

  const result: LootDrop[] = [];
  for (const [itemId, count] of merged) {
    if (count > 0) result.push({ itemId, count });
  }
  return result;
}

/** Roll a named table from `LOOT_TABLES` (throws `Unknown loot table` for bad ids). */
export function rollLoot(tableId: string, rng: Rng): LootDrop[] {
  return rollLootTable(getLootTable(tableId), rng);
}

/**
 * Roll an enemy corpse drop. Accepts an `EnemyKind` (`'raider' | 'guard' | 'elite'`),
 * a corpse table id (`'corpse_raider'`, ...), or any valid `LOOT_TABLES` id.
 */
export function rollCorpse(kindOrTable: string, rng: Rng): LootDrop[] {
  if (isEnemyKind(kindOrTable)) {
    return rollLoot(getEnemyDef(kindOrTable).corpseTableId, rng);
  }
  if (isLootTableId(kindOrTable)) {
    return rollLoot(kindOrTable, rng);
  }
  const prefixed = `corpse_${kindOrTable}`;
  if (isLootTableId(prefixed)) {
    return rollLoot(prefixed, rng);
  }
  throw new Error(`rollCorpse: unknown enemy kind or loot table "${kindOrTable}"`);
}

/** List all registered table ids (stable declaration order). */
export function listLootTableIds(): string[] {
  return Object.keys(LOOT_TABLES);
}
