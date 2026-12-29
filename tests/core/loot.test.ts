import { describe, expect, it } from 'vitest';
import { getItemDef, isItemId } from '../../src/data/items';
import { BASE_LOOT_TABLES, getLootTable, LOOT_TABLES } from '../../src/data/lootTables';
import type { LootEntry, LootTable } from '../../src/data/lootTables';
import { createRng } from '../../src/core/rng';
import { pickWeighted, rollCorpse, rollLoot, rollLootTable } from '../../src/core/loot';
import type { LootDrop } from '../../src/core/loot';

function makeTable(
  entries: readonly LootEntry[],
  rolls: readonly [number, number] = [1, 1],
  guaranteed?: readonly { readonly itemId: LootEntry['itemId']; readonly count: number }[],
): LootTable {
  return guaranteed === undefined
    ? { id: 'test-table', rolls, entries }
    : { id: 'test-table', rolls, entries, guaranteed };
}

function totalUnits(drops: readonly LootDrop[]): number {
  return drops.reduce((sum, drop) => sum + drop.count, 0);
}

describe('core/loot: rollLoot on the real LOOT_TABLES', () => {
  it('returns valid, positive, integer, known-item drops for every table and many seeds', () => {
    const tableIds = Object.keys(LOOT_TABLES);
    expect(tableIds).toContain('crate');
    expect(tableIds).toContain('safe');
    expect(tableIds).toContain('corpse_elite');

    for (const id of tableIds) {
      const table: LootTable = LOOT_TABLES[id as keyof typeof LOOT_TABLES];
      const allowed = new Set<string>([
        ...table.entries.map((entry) => entry.itemId),
        ...(table.guaranteed ?? []).map((entry) => entry.itemId),
      ]);
      for (let seed = 0; seed < 100; seed += 1) {
        const drops = rollLoot(id, createRng(seed));
        expect(Array.isArray(drops)).toBe(true);
        for (const drop of drops) {
          expect(isItemId(drop.itemId)).toBe(true);
          expect(allowed.has(drop.itemId)).toBe(true);
          expect(Number.isInteger(drop.count)).toBe(true);
          expect(drop.count).toBeGreaterThan(0);
        }
        const ids = drops.map((drop) => drop.itemId);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });

  it('is fully reproducible for a fixed seed and varies across seeds', () => {
    const tableIds = Object.keys(LOOT_TABLES);
    const run = (seed: number): LootDrop[][] => tableIds.map((id) => rollLoot(id, createRng(seed)));
    expect(run(2026)).toEqual(run(2026));
    expect(run(2026)).not.toEqual(run(2027));
  });

  it('throws a clear error for an unknown table id', () => {
    expect(() => rollLoot('not_a_table', createRng(1))).toThrow(/Unknown loot table: not_a_table/);
  });

  it('always includes the guaranteed circuit in safe and corpse_elite tables', () => {
    for (const tableId of ['safe', 'corpse_elite']) {
      for (let seed = 0; seed < 400; seed += 1) {
        const drops = rollLoot(tableId, createRng(seed));
        const circuit = drops.find((drop) => drop.itemId === 'circuit');
        expect(circuit).toBeDefined();
        expect(circuit!.count).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('never drops items that are not on the crate table', () => {
    for (let seed = 0; seed < 300; seed += 1) {
      const ids = rollLoot('crate', createRng(seed)).map((drop) => drop.itemId);
      expect(ids).not.toContain('core_chip');
      expect(ids).not.toContain('gold_bar');
      expect(ids).not.toContain('weapon_rifle');
    }
  });
});

describe('core/loot: rolls range and quantity handling', () => {
  it('makes exactly the rolled number of picks (quantity 1 each) for a fixed [n,n] range', () => {
    const table = makeTable(
      [
        { itemId: 'scrap', weight: 1, min: 1, max: 1 },
        { itemId: 'wire', weight: 1, min: 1, max: 1 },
      ],
      [2, 2],
    );
    for (let seed = 0; seed < 100; seed += 1) {
      expect(totalUnits(rollLootTable(table, createRng(seed)))).toBe(2);
    }
  });

  it('always stays within the inclusive [min, max] roll count and covers both ends', () => {
    const table = makeTable(
      [
        { itemId: 'scrap', weight: 1, min: 1, max: 1 },
        { itemId: 'wire', weight: 1, min: 1, max: 1 },
      ],
      [1, 3],
    );
    const totals = new Set<number>();
    for (let seed = 0; seed < 300; seed += 1) {
      const total = totalUnits(rollLootTable(table, createRng(seed)));
      expect(total).toBeGreaterThanOrEqual(1);
      expect(total).toBeLessThanOrEqual(3);
      totals.add(total);
    }
    expect([...totals].sort()).toEqual([1, 2, 3]);
  });

  it('uses rng.int(min, max) for each entry quantity', () => {
    const table = makeTable([{ itemId: 'ammo_pistol', weight: 1, min: 5, max: 8 }], [1, 1]);
    const seen = new Set<number>();
    for (let seed = 0; seed < 200; seed += 1) {
      const drops = rollLootTable(table, createRng(seed));
      expect(drops).toHaveLength(1);
      const count = drops[0]!.count;
      expect(count).toBeGreaterThanOrEqual(5);
      expect(count).toBeLessThanOrEqual(8);
      seen.add(count);
    }
    expect([...seen].sort()).toEqual([5, 6, 7, 8]);
  });

  it('merges repeated picks of the same item into one entry', () => {
    const table = makeTable([{ itemId: 'scrap', weight: 5, min: 10, max: 10 }], [3, 3]);
    const drops = rollLootTable(table, createRng('merge-test'));
    expect(drops).toEqual([{ itemId: 'scrap', count: 30 }]);
  });

  it('merges guaranteed items with picked items and preserves first-seen order', () => {
    const table = makeTable(
      [{ itemId: 'scrap', weight: 1, min: 1, max: 1 }],
      [1, 1],
      [
        { itemId: 'scrap', count: 2 },
        { itemId: 'gold_bar', count: 1 },
      ],
    );
    const drops = rollLootTable(table, createRng(7));
    expect(drops).toEqual([
      { itemId: 'scrap', count: 3 },
      { itemId: 'gold_bar', count: 1 },
    ]);
  });

  it('handles reversed min/max quantity, zero quantities and negative roll ranges defensively', () => {
    const reversed = makeTable([{ itemId: 'scrap', weight: 1, min: 4, max: 2 }], [1, 1]);
    for (let seed = 0; seed < 50; seed += 1) {
      const drops = rollLootTable(reversed, createRng(seed));
      expect(drops[0]?.count).toBeGreaterThanOrEqual(2);
      expect(drops[0]?.count).toBeLessThanOrEqual(4);
    }

    const zeroQty = makeTable([{ itemId: 'scrap', weight: 1, min: 0, max: 0 }], [2, 2]);
    expect(rollLootTable(zeroQty, createRng(1))).toEqual([]);

    const negativeRolls = makeTable([{ itemId: 'scrap', weight: 1, min: 1, max: 1 }], [-5, -2]);
    expect(rollLootTable(negativeRolls, createRng(1))).toEqual([]);

    const reversedRolls = makeTable([{ itemId: 'scrap', weight: 1, min: 1, max: 1 }], [3, 1]);
    const total = totalUnits(rollLootTable(reversedRolls, createRng(1)));
    expect(total).toBeGreaterThanOrEqual(1);
    expect(total).toBeLessThanOrEqual(3);
  });

  it('rejects non-finite roll bounds with RangeError', () => {
    const bad = makeTable([{ itemId: 'scrap', weight: 1, min: 1, max: 1 }], [Number.NaN, 2]);
    expect(() => rollLootTable(bad, createRng(1))).toThrow(RangeError);
  });
});

describe('core/loot: empty and invalid weight handling', () => {
  it('returns [] for an empty table and only guaranteed items when entries are empty', () => {
    expect(rollLootTable(makeTable([]), createRng(1))).toEqual([]);
    const guaranteed = makeTable([], [1, 3], [{ itemId: 'core_chip', count: 1 }]);
    expect(rollLootTable(guaranteed, createRng(1))).toEqual([{ itemId: 'core_chip', count: 1 }]);
  });

  it('throws a descriptive Error when all weights are zero', () => {
    const table = makeTable([
      { itemId: 'scrap', weight: 0, min: 1, max: 1 },
      { itemId: 'wire', weight: 0, min: 1, max: 1 },
    ]);
    expect(() => rollLootTable(table, createRng(1))).toThrow(/total weight must be > 0/);
  });

  it('throws RangeError on negative or non-finite weights', () => {
    const negative = makeTable([{ itemId: 'scrap', weight: -1, min: 1, max: 1 }]);
    expect(() => rollLootTable(negative, createRng(1))).toThrow(RangeError);
    const nan = makeTable([{ itemId: 'scrap', weight: Number.NaN, min: 1, max: 1 }]);
    expect(() => rollLootTable(nan, createRng(1))).toThrow(RangeError);
    const inf = makeTable([{ itemId: 'scrap', weight: Number.POSITIVE_INFINITY, min: 1, max: 1 }]);
    expect(() => rollLootTable(inf, createRng(1))).toThrow(RangeError);
  });

  it('never selects zero-weight entries when other entries have positive weight', () => {
    const table = makeTable(
      [
        { itemId: 'core_chip', weight: 0, min: 1, max: 1 },
        { itemId: 'scrap', weight: 3, min: 1, max: 1 },
        { itemId: 'wire', weight: 1, min: 1, max: 1 },
      ],
      [1, 1],
    );
    const seen = new Map<string, number>();
    const n = 5000;
    for (let seed = 0; seed < n; seed += 1) {
      for (const drop of rollLootTable(table, createRng(seed))) {
        seen.set(drop.itemId, (seen.get(drop.itemId) ?? 0) + 1);
      }
    }
    expect(seen.has('core_chip')).toBe(false);
    expect((seen.get('scrap') ?? 0) / n).toBeGreaterThan(0.7);
    expect((seen.get('scrap') ?? 0) / n).toBeLessThan(0.8);
    expect((seen.get('wire') ?? 0) / n).toBeGreaterThan(0.2);
    expect((seen.get('wire') ?? 0) / n).toBeLessThan(0.3);
  });
});

describe('core/loot: pickWeighted', () => {
  it('supports the LootEntry two-argument form and honours relative weights', () => {
    const entries: readonly LootEntry[] = [
      { itemId: 'scrap', weight: 75, min: 1, max: 1 },
      { itemId: 'wire', weight: 25, min: 1, max: 1 },
    ];
    const rng = createRng('pick-weighted-entries');
    let scraps = 0;
    const n = 20_000;
    for (let i = 0; i < n; i += 1) {
      const picked = pickWeighted(entries, rng);
      expect(entries).toContain(picked);
      if (picked.itemId === 'scrap') scraps += 1;
    }
    expect(scraps / n).toBeGreaterThan(0.73);
    expect(scraps / n).toBeLessThan(0.77);
  });

  it('supports the generic three-argument form with a weight selector', () => {
    const items = [
      { name: 'common', w: 70 },
      { name: 'uncommon', w: 20 },
      { name: 'rare', w: 7 },
      { name: 'epic', w: 3 },
    ] as const;
    const rng = createRng('pick-weighted-generic');
    const counts = new Map<string, number>();
    const n = 100_000;
    for (let i = 0; i < n; i += 1) {
      const picked = pickWeighted(items, (item) => item.w, rng);
      counts.set(picked.name, (counts.get(picked.name) ?? 0) + 1);
    }
    expect((counts.get('common') ?? 0) / n).toBeGreaterThan(0.69);
    expect((counts.get('common') ?? 0) / n).toBeLessThan(0.71);
    expect((counts.get('uncommon') ?? 0) / n).toBeGreaterThan(0.19);
    expect((counts.get('uncommon') ?? 0) / n).toBeLessThan(0.21);
    expect((counts.get('rare') ?? 0) / n).toBeGreaterThan(0.06);
    expect((counts.get('rare') ?? 0) / n).toBeLessThan(0.08);
    expect((counts.get('epic') ?? 0) / n).toBeGreaterThan(0.02);
    expect((counts.get('epic') ?? 0) / n).toBeLessThan(0.04);
  });

  it('returns the only candidate and actual object references', () => {
    const only = { itemId: 'scrap' as const, weight: 1, min: 1, max: 1 };
    const rng = createRng('pick-single');
    expect(pickWeighted([only], rng)).toBe(only);
    const objects = [{ w: 1 }, { w: 0 }];
    const seen = new Set<object>();
    for (let i = 0; i < 20; i += 1) seen.add(pickWeighted(objects, (o) => o.w, rng));
    expect(seen.size).toBe(1);
    expect(seen.has(objects[0]!)).toBe(true);
  });

  it('throws on empty candidate lists', () => {
    const rng = createRng('pick-errors');
    expect(() => pickWeighted([], rng)).toThrow(/empty/i);
    expect(() => pickWeighted([] as number[], () => 1, rng)).toThrow(/empty/i);
  });

  it('throws on invalid or all-zero weights', () => {
    const rng = createRng('pick-bad-weights');
    expect(() => pickWeighted([{ w: 0 }, { w: 0 }], (o) => o.w, rng)).toThrow(
      /total weight must be > 0/,
    );
    expect(() => pickWeighted([{ w: -3 }], (o) => o.w, rng)).toThrow(RangeError);
    expect(() => pickWeighted([{ w: Number.NaN }], (o) => o.w, rng)).toThrow(RangeError);
    expect(() => pickWeighted([{ w: Number.POSITIVE_INFINITY }], (o) => o.w, rng)).toThrow(
      RangeError,
    );
  });
});

describe('core/loot: sampling frequencies (fixed seeds, tolerance checks)', () => {
  it('matches relative weights over 100k synthetic draws', () => {
    const table = makeTable(
      [
        { itemId: 'scrap', weight: 70, min: 1, max: 1 },
        { itemId: 'wire', weight: 20, min: 1, max: 1 },
        { itemId: 'battery', weight: 7, min: 1, max: 1 },
        { itemId: 'gold_bar', weight: 3, min: 1, max: 1 },
      ],
      [1, 1],
    );
    const rng = createRng('frequency-synthetic-2026');
    const counts = new Map<string, number>();
    const n = 100_000;
    for (let i = 0; i < n; i += 1) {
      for (const drop of rollLootTable(table, rng)) {
        counts.set(drop.itemId, (counts.get(drop.itemId) ?? 0) + 1);
      }
    }
    const freq = (id: string): number => (counts.get(id) ?? 0) / n;
    expect(freq('scrap')).toBeGreaterThan(0.69);
    expect(freq('scrap')).toBeLessThan(0.71);
    expect(freq('wire')).toBeGreaterThan(0.19);
    expect(freq('wire')).toBeLessThan(0.21);
    expect(freq('battery')).toBeGreaterThan(0.06);
    expect(freq('battery')).toBeLessThan(0.08);
    expect(freq('gold_bar')).toBeGreaterThan(0.025);
    expect(freq('gold_bar')).toBeLessThan(0.035);
  });

  it('matches the crate table weight profile when quantities are normalized to one', () => {
    const crate = LOOT_TABLES.crate;
    const totalWeight = crate.entries.reduce((sum, entry) => sum + entry.weight, 0);
    const expected = new Map<string, number>();
    for (const entry of crate.entries) {
      expected.set(entry.itemId, entry.weight / totalWeight);
    }
    // Same weights and roll range as the real crate table, but 1 unit per pick so
    // pick frequencies can be measured directly from the merged drop counts.
    const unitTable = makeTable(
      crate.entries.map((entry) => ({ ...entry, min: 1, max: 1 })),
      crate.rolls,
    );
    const counts = new Map<string, number>();
    const rng = createRng('frequency-crate-2026');
    const n = 30_000;
    let picksTotal = 0;
    for (let i = 0; i < n; i += 1) {
      for (const drop of rollLootTable(unitTable, rng)) {
        picksTotal += drop.count;
        counts.set(drop.itemId, (counts.get(drop.itemId) ?? 0) + drop.count);
      }
    }
    const avgPicks = picksTotal / n;
    expect(avgPicks).toBeGreaterThan(1.9);
    expect(avgPicks).toBeLessThan(2.1);

    for (const entry of crate.entries) {
      const expectedP = expected.get(entry.itemId) ?? 0;
      const observedP = (counts.get(entry.itemId) ?? 0) / picksTotal;
      // Absolute tolerance: at least four standard deviations for the rarest (~2.9%) entry.
      const tolerance = Math.max(0.015, 4 * Math.sqrt((expectedP * (1 - expectedP)) / picksTotal));
      expect(Math.abs(observedP - expectedP)).toBeLessThan(tolerance);
    }
  });

  it('respects per-entry quantity bounds and roll limits on the real crate table', () => {
    const crate = LOOT_TABLES.crate;
    const byId = new Map<string, LootEntry>(
      crate.entries.map((entry): [string, LootEntry] => [entry.itemId, entry]),
    );
    const [, maxRolls] = crate.rolls;
    const rng = createRng('crate-quantity-bounds');
    for (let i = 0; i < 3000; i += 1) {
      const drops = rollLoot('crate', rng);
      for (const drop of drops) {
        const entry = byId.get(drop.itemId);
        expect(entry).toBeDefined();
        expect(drop.count).toBeGreaterThanOrEqual(entry!.min);
        expect(drop.count).toBeLessThanOrEqual(entry!.max * maxRolls);
      }
      const units = totalUnits(drops);
      expect(units).toBeGreaterThanOrEqual(crate.rolls[0] * 1);
      expect(units).toBeLessThanOrEqual(maxRolls * 18);
    }
  });

  it('produces every item in the safe table over many rolls with plausible frequencies', () => {
    const counts = new Map<string, number>();
    const rng = createRng('frequency-safe-2026');
    const n = 4000;
    for (let i = 0; i < n; i += 1) {
      for (const drop of rollLoot('safe', rng)) {
        counts.set(drop.itemId, (counts.get(drop.itemId) ?? 0) + drop.count);
      }
    }
    for (const entry of LOOT_TABLES.safe.entries) {
      expect(counts.get(entry.itemId) ?? 0).toBeGreaterThan(0);
    }
    // core_chip weight 2/105: expected ~190 units over 4000 rolls; allow a broad band.
    expect(counts.get('core_chip') ?? 0).toBeGreaterThan(80);
    expect(counts.get('core_chip') ?? 0).toBeLessThan(400);
  });
});

describe('core/loot: rollCorpse', () => {
  it('accepts enemy kinds and matches the corresponding corpse table with the same seed', () => {
    for (const kind of ['raider', 'guard', 'elite'] as const) {
      const tableId = `corpse_${kind}`;
      expect(rollCorpse(kind, createRng(99))).toEqual(rollLoot(tableId, createRng(99)));
      expect(rollCorpse(tableId, createRng(99))).toEqual(rollLoot(tableId, createRng(99)));
    }
  });

  it('returns only valid items with positive counts for all enemy kinds', () => {
    for (const kind of ['raider', 'guard', 'elite'] as const) {
      for (let seed = 0; seed < 100; seed += 1) {
        const drops = rollCorpse(kind, createRng(seed));
        expect(drops.length).toBeGreaterThan(0);
        for (const drop of drops) {
          expect(isItemId(drop.itemId)).toBe(true);
          expect(drop.count).toBeGreaterThan(0);
          expect(Number.isInteger(drop.count)).toBe(true);
        }
      }
    }
  });

  it('throws for unknown kinds/tables', () => {
    expect(() => rollCorpse('dragon', createRng(1))).toThrow(/unknown enemy kind or loot table/i);
  });
});

function expectedGrossValue(table: LootTable): number {
  const totalWeight = table.entries.reduce((s, e) => s + e.weight, 0);
  const perPick =
    totalWeight <= 0
      ? 0
      : table.entries.reduce(
          (s, e) => s + e.weight * (getItemDef(e.itemId).value * ((e.min + e.max) / 2)),
          0,
        ) / totalWeight;
  const avgRolls = (table.rolls[0] + table.rolls[1]) / 2;
  const guaranteedValue = (table.guaranteed ?? []).reduce(
    (s, g) => s + getItemDef(g.itemId).value * g.count,
    0,
  );
  return perPick * avgRolls + guaranteedValue;
}

function meanGrossValue(tableId: string, samples: number, seedPrefix: string): number {
  const rng = createRng(seedPrefix);
  let total = 0;
  for (let i = 0; i < samples; i += 1) {
    for (const drop of rollLoot(tableId, rng)) {
      total += getItemDef(drop.itemId).value * drop.count;
    }
  }
  return total / samples;
}

describe('v1.1 loot tiers, keycaches and new corpses', () => {
  const containerTargets: Record<string, [number, number, number]> = {
    1: [90, 241, 679],
    2: [132, 303, 687],
    3: [146, 395, 751],
    4: [192, 423, 878],
    5: [265, 445, 986],
  };

  it('keeps the six v1.0 tables identical in weights/rolls/guaranteed', () => {
    const baseIds = ['crate', 'cabinet', 'safe', 'corpse_raider', 'corpse_guard', 'corpse_elite'];
    expect(BASE_LOOT_TABLES.crate.entries).toEqual(LOOT_TABLES.crate.entries);
    expect(BASE_LOOT_TABLES.cabinet.rolls).toEqual(LOOT_TABLES.cabinet.rolls);
    expect(BASE_LOOT_TABLES.safe.guaranteed).toEqual(LOOT_TABLES.safe.guaranteed);
    expect(Object.keys(LOOT_TABLES).slice(0, 6).sort()).toEqual([...baseIds].sort());
  });

  it('exposes 12 tier tables whose id matches their key and whose rolls match the base table', () => {
    for (const kind of ['crate', 'cabinet', 'safe'] as const) {
      for (const tier of [2, 3, 4, 5]) {
        const id = `${kind}_t${tier}`;
        const table: LootTable = LOOT_TABLES[id as keyof typeof LOOT_TABLES];
        expect(table.id).toBe(id);
        expect(table.rolls).toEqual(LOOT_TABLES[kind].rolls);
        // Every base entry is preserved (in prefix order).
        expect(table.entries.slice(0, LOOT_TABLES[kind].entries.length)).toEqual(
          LOOT_TABLES[kind].entries,
        );
        expect(table.guaranteed ?? []).toEqual(
          'guaranteed' in LOOT_TABLES[kind] ? LOOT_TABLES[kind].guaranteed : [],
        );
      }
    }
  });

  it('lands container gross values inside ±15% of the design D1–D5 targets and never regresses', () => {
    const kinds = ['crate', 'cabinet', 'safe'] as const;
    for (const [tier, targets] of Object.entries(containerTargets)) {
      kinds.forEach((kind, index) => {
        const id = Number(tier) === 1 ? kind : `${kind}_t${tier}`;
        const expected = expectedGrossValue(getLootTable(id));
        const target = targets[index]!;
        expect(expected).toBeGreaterThanOrEqual(target * 0.85);
        expect(expected).toBeLessThanOrEqual(target * 1.15);
        const sampled = meanGrossValue(id, 4000, `tier-mean-${id}`);
        expect(sampled).toBeGreaterThanOrEqual(target * 0.85);
        expect(sampled).toBeLessThanOrEqual(target * 1.15);
      });
      const c = expectedGrossValue(getLootTable(Number(tier) === 1 ? 'crate' : `crate_t${tier}`));
      const b = expectedGrossValue(
        getLootTable(Number(tier) === 1 ? 'cabinet' : `cabinet_t${tier}`),
      );
      const s = expectedGrossValue(getLootTable(Number(tier) === 1 ? 'safe' : `safe_t${tier}`));
      expect(b).toBeGreaterThan(c);
      expect(s).toBeGreaterThanOrEqual(c);
      expect(s).toBeGreaterThan(b);
    }
    // Higher tiers never have a lower expected container value than lower tiers.
    const idFor = (kind: string, t: number): string => (t === 1 ? kind : `${kind}_t${t}`);
    for (const kind of kinds) {
      for (let tier = 2; tier <= 5; tier += 1) {
        const prev = getLootTable(idFor(kind, tier - 1));
        const curr = getLootTable(idFor(kind, tier));
        expect(expectedGrossValue(curr)).toBeGreaterThanOrEqual(expectedGrossValue(prev));
      }
    }
  });

  it('guarantees keycards in keycache tables and varies other drops across seeds', () => {
    for (const [tableId, cardId] of [
      ['keycache_amber', 'keycard_amber'],
      ['keycache_cobalt', 'keycard_cobalt'],
    ] as const) {
      const outcomes = new Set<string>();
      for (let seed = 0; seed < 100; seed += 1) {
        const drops = rollLoot(tableId, createRng(seed));
        const cards = drops.filter((d) => d.itemId === cardId);
        expect(cards).toHaveLength(1);
        expect(cards[0]!.count).toBe(1);
        outcomes.add(
          JSON.stringify(
            drops.filter((d) => d.itemId !== cardId).map((d) => `${d.itemId}:${d.count}`),
          ),
        );
      }
      expect(outcomes.size).toBeGreaterThanOrEqual(2);
    }
  });

  it('prices corpse_scavenger below raider and sentinel between guard and elite', () => {
    const scav = meanGrossValue('corpse_scavenger', 20_000, 'scavenger-mean');
    const raider = meanGrossValue('corpse_raider', 20_000, 'raider-mean');
    const guard = meanGrossValue('corpse_guard', 20_000, 'guard-mean');
    const sentinel = meanGrossValue('corpse_sentinel', 20_000, 'sentinel-mean');
    const elite = meanGrossValue('corpse_elite', 20_000, 'elite-mean');

    expect(scav).toBeLessThan(raider);
    expect(sentinel).toBeGreaterThan(guard);
    expect(sentinel).toBeLessThan(elite);
    expect(scav).toBeGreaterThan(40);
    expect(scav).toBeLessThan(70);
    expect(sentinel).toBeGreaterThan(633 * 0.85);
    expect(sentinel).toBeLessThan(633 * 1.15);
  });
});
