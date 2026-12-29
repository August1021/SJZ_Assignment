import { describe, expect, it } from 'vitest';

import { SHOP_STOCK, sellValue, buyPrice } from '../src/core/economy';
import { createRng } from '../src/core/rng';
import { createDefaultSave } from '../src/core/save';
import { ITEM_DEFS, isItemId } from '../src/data/items';
import { LOOT_TABLES, type LootTable } from '../src/data/lootTables';
import { rollLoot } from '../src/core/loot';

/** Concrete sources a player can reach in the shipped game, not just debug helpers. */
function reachableItemIds(): Set<string> {
  const ids = new Set<string>();
  for (const id of SHOP_STOCK) ids.add(id);
  for (const stack of createDefaultSave().stash.items) ids.add(stack.itemId);
  const allTables: readonly LootTable[] = Object.values(LOOT_TABLES);
  for (const table of allTables) {
    for (const entry of table.entries) ids.add(entry.itemId);
    for (const entry of table.guaranteed ?? []) ids.add(entry.itemId);
  }
  // `createDefaultSave` is the only starter kit representation; its loadout references
  // the pistol in stash and writes the ammo/bandage counts as loadout ids.
  const defaults = createDefaultSave();
  for (const id of Object.keys(defaults.loadout.ammo)) ids.add(id);
  for (const id of Object.keys(defaults.loadout.medical)) ids.add(id);
  for (const id of Object.keys(defaults.loadout.throwable)) ids.add(id);
  return ids;
}

describe('item acquisition completeness', () => {
  it('every item definition is reachable from a real source in the shipped data', () => {
    const reachable = reachableItemIds();
    const missing = Object.keys(ITEM_DEFS).filter((id) => !reachable.has(id));
    expect(missing).toEqual([]);
  });

  it('every loot table reference resolves to a known item id and has positive weight', () => {
    const allTables: readonly LootTable[] = Object.values(LOOT_TABLES);
    for (const table of allTables) {
      for (const entry of [...table.entries, ...(table.guaranteed ?? [])]) {
        expect(isItemId(entry.itemId), `${table.id} → ${entry.itemId}`).toBe(true);
        if ('weight' in entry) {
          expect(entry.weight).toBeGreaterThan(0);
          expect(entry.min).toBeGreaterThanOrEqual(1);
          expect(entry.max).toBeGreaterThanOrEqual(entry.min);
        }
      }
    }
  });

  it('grenade drops from multiple container/enemy tables over deterministic seeds', () => {
    const found = new Set<string>();
    const rng = createRng('grenade-acquisition-probe');
    for (let i = 0; i < 1000; i += 1) {
      for (const table of ['cabinet', 'safe', 'corpse_guard', 'corpse_elite']) {
        const drops = rollLoot(table, rng);
        if (drops.some((drop) => drop.itemId === 'grenade')) found.add(table);
      }
    }
    expect([...found].sort()).toEqual(['cabinet', 'corpse_elite', 'corpse_guard', 'safe']);
  });

  it('has no arbitrage on any shop listing', () => {
    for (const id of SHOP_STOCK) {
      expect(sellValue(id, 1)).toBeLessThan(buyPrice(id, 1));
    }
  });
});
