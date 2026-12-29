import { describe, expect, it } from 'vitest';

import { ENEMY_DEFS } from '../src/data/enemies';
import {
  DEFAULT_MAP_ID,
  MAP_CATALOG,
  assertRaidMapValid,
  buildRaidMap,
  buildValidatedRaidMap,
  validateRaidMap,
  type MapId,
} from '../src/data/raidMaps';
import { TILE } from '../src/data/balance';
import type { MainMapData } from '../src/data/map';

const SEEDS = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliet',
];

function lockKinds(map: MainMapData): string[] {
  return (map.doors ?? []).map((d) => `${d.lock.kind}:${d.lock.itemId}`);
}

describe('v1.1 raid map catalog and builder', () => {
  it('ships five distinct maps with a real difficulty gradient', () => {
    expect(MAP_CATALOG).toHaveLength(5);
    expect(MAP_CATALOG.map((m) => m.id)).toEqual([
      'camp_mist',
      'relay_road',
      'old_town',
      'pump_station',
      'sky_hub',
    ]);
    expect(MAP_CATALOG.map((m) => m.difficulty)).toEqual([1, 2, 3, 4, 5]);
    expect(DEFAULT_MAP_ID).toBe('camp_mist');
    expect(new Set(MAP_CATALOG.map((m) => m.name)).size).toBe(5);
    expect(new Set(MAP_CATALOG.map((m) => `${m.width}x${m.height}:${m.lootTier}`)).size).toBe(5);
    expect(MAP_CATALOG[0]?.enemyKinds).toContain('scavenger');
    expect(MAP_CATALOG[1]?.enemyKinds).toContain('guard');
    expect(MAP_CATALOG[2]?.enemyKinds).toContain('elite');
    expect(MAP_CATALOG[3]?.enemyKinds).toContain('elite');
    expect(MAP_CATALOG[4]?.enemyKinds).toContain('elite');

    const maps = MAP_CATALOG.map((m) => buildRaidMap(m.id, 'catalog-seed'));
    expect(new Set(maps.map((m) => m.rows.join('\n'))).size).toBe(5);
    expect(maps.map((m) => m.name)).toEqual(MAP_CATALOG.map((m) => m.name));
    expect(maps.map((m) => m.difficulty)).toEqual([1, 2, 3, 4, 5]);
    expect(maps.map((m) => m.enemySpawns.length)).toEqual([6, 9, 12, 12, 14]);
    expect(maps.map((m) => m.enemySpawns.filter((e) => e.kind === 'elite').length)).toEqual([
      0, 0, 1, 1, 2,
    ]);
    expect(maps.map((m) => m.containers.length)).toEqual([14, 16, 18, 18, 20]);
    for (const map of maps) expect(validateRaidMap(map)).toEqual([]);
  });

  it('builds deterministic maps for all 5 ids and rejects invalid map data', () => {
    for (const entry of MAP_CATALOG) {
      for (const seed of ['fixed-1', 42]) {
        const a = buildRaidMap(entry.id, seed);
        const b = buildRaidMap(entry.id, seed);
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
        expect(validateRaidMap(a)).toEqual([]);
        expect(a.mapId).toBe(entry.id);
        expect(a.width).toBe(entry.width);
        expect(a.height).toBe(entry.height);
        expect(a.tileSize).toBe(TILE);
      }
    }
    const good = buildValidatedRaidMap('relay_road', 'valid');
    expect(validateRaidMap({ ...good, playerSpawn: { x: 0, y: 0 } }).length).toBeGreaterThan(0);
    expect(validateRaidMap({ ...good, mapId: 'not_a_map' }).length).toBeGreaterThan(0);
    expect(
      validateRaidMap({ ...good, extracts: good.extracts.slice(0, 2) }).length,
    ).toBeGreaterThan(0);
    expect(() => assertRaidMapValid(good)).not.toThrow();
    expect(() => assertRaidMapValid({ ...good, rows: [] })).toThrow(/Invalid raid map/);
  });

  it('randomizes spawn, enemy positions/patrols, containers and door locks across seeds', () => {
    for (const entry of MAP_CATALOG) {
      const spawns = new Set<string>();
      const enemySigs = new Set<string>();
      const containerSigs = new Set<string>();
      const doorSigs = new Set<string>();
      const extractSigs = new Set<string>();
      for (const seed of SEEDS) {
        const map = buildRaidMap(entry.id, seed);
        spawns.add(`${map.playerSpawn.x},${map.playerSpawn.y}`);
        enemySigs.add(
          map.enemySpawns
            .map((e) => `${e.kind}@${e.x},${e.y}`)
            .sort()
            .join('|'),
        );
        containerSigs.add(
          map.containers
            .map((c) => `${c.lootTableId}@${c.x},${c.y}${c.lock ? '#' : ''}`)
            .sort()
            .join('|'),
        );
        doorSigs.add(
          (map.doors ?? [])
            .map((d) => `${d.cx},${d.cy}:${d.lock.itemId}`)
            .sort()
            .join('|'),
        );
        extractSigs.add(
          map.extracts
            .map((e) => `${e.x},${e.y}`)
            .sort()
            .join('|'),
        );
      }
      expect(spawns.size, `${entry.id} spawn variants`).toBeGreaterThanOrEqual(3);
      expect(enemySigs.size, `${entry.id} enemy variants`).toBeGreaterThanOrEqual(5);
      expect(containerSigs.size, `${entry.id} container variants`).toBeGreaterThanOrEqual(5);
      expect(doorSigs.size, `${entry.id} door position variants`).toBeGreaterThanOrEqual(2);
      expect(extractSigs.size, `${entry.id} extract candidate variants`).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps D1 friendly and gives every map an accessible starter crate plus lock rewards', () => {
    for (const seed of SEEDS) {
      const camp = buildRaidMap('camp_mist', seed);
      expect(camp.enemySpawns.length).toBeLessThanOrEqual(7);
      expect(camp.enemySpawns.every((e) => e.kind === 'scavenger' || e.kind === 'raider')).toBe(
        true,
      );
      expect(camp.doors?.some((d) => d.lock.kind === 'keycard')).toBe(false);

      for (const entry of MAP_CATALOG) {
        const map = buildRaidMap(entry.id, seed);
        const near = map.containers.filter(
          (c) =>
            c.lock === undefined &&
            c.kind === 'crate' &&
            Math.hypot(c.x - map.playerSpawn.x, c.y - map.playerSpawn.y) <= 280,
        );
        expect(near.length, `${entry.id} starter crate`).toBeGreaterThan(0);
        expect(map.containers.some((c) => c.lock !== undefined)).toBe(true);
        expect(map.doors?.length ?? 0).toBeGreaterThan(0);
        for (const door of map.doors ?? []) {
          if (door.lock.kind === 'lockpick') {
            expect(door.lock.channelMs).toBe(2400);
            expect(door.lock.noiseRadius).toBe(220);
            expect(door.lock.itemId).toBe('lockpick');
          }
        }
        // Enemies never spawn on top of the player and respect each enemy body radius.
        for (const enemy of map.enemySpawns) {
          const d = Math.hypot(enemy.x - map.playerSpawn.x, enemy.y - map.playerSpawn.y);
          expect(d, `${entry.id} ${enemy.id} spawn distance`).toBeGreaterThan(450);
          expect(enemy.patrolPoints.length).toBeGreaterThanOrEqual(1);
          expect(ENEMY_DEFS[enemy.kind].radius).toBeGreaterThan(0);
        }
      }
    }
  });

  it('offers keycard/keycache loops and the intended lock mix for each map', () => {
    const expected: Record<MapId, number[]> = {
      camp_mist: [0, 0, 1],
      relay_road: [1, 0, 1],
      old_town: [2, 0, 1],
      pump_station: [1, 1, 2],
      sky_hub: [2, 1, 2],
    };
    for (const entry of MAP_CATALOG) {
      const count = (
        kinds: readonly string[],
        kind: 'keycard_amber' | 'keycard_cobalt' | 'lockpick',
      ): number => kinds.filter((k) => k.endsWith(`:${kind}`)).length;
      for (const seed of SEEDS) {
        const map = buildRaidMap(entry.id, seed);
        const kinds = lockKinds(map);
        const want = expected[entry.id];
        expect(want, entry.id).toBeDefined();
        expect(count(kinds, 'keycard_amber')).toBe(want?.[0]);
        expect(count(kinds, 'keycard_cobalt')).toBe(want?.[1]);
        expect(count(kinds, 'lockpick')).toBe(want?.[2]);
        const keyTables = map.containers
          .filter((c) => c.lootTableId === 'keycache_amber' || c.lootTableId === 'keycache_cobalt')
          .map((c) => c.lootTableId);
        const required = new Set<string>();
        for (const door of map.doors ?? []) {
          if (door.lock.kind === 'keycard') required.add(door.lock.itemId);
        }
        for (const c of map.containers) {
          if (c.lock?.kind === 'keycard') required.add(c.lock.itemId);
        }
        for (const card of required) {
          expect(keyTables).toContain(
            card === 'keycard_amber' ? 'keycache_amber' : 'keycache_cobalt',
          );
        }
        expect(validateRaidMap(map)).toEqual([]);
      }
    }

    const sky = buildRaidMap('sky_hub', 'keycard-check');
    const texts = sky.containers.map((c) => c.label ?? '').join('|');
    expect(texts).toContain('琥珀门禁缓存柜');
    expect(texts).toContain('钴蓝门禁缓存柜');
    expect(sky.containers.some((c) => c.lock?.kind === 'keycard')).toBe(true);
    expect(sky.containers.some((c) => c.lock?.kind === 'lockpick')).toBe(true);
    expect(
      buildRaidMap('relay_road', 'keycard-check').doors?.some((d) => d.lock.kind === 'keycard'),
    ).toBe(true);
  });

  it('supports every seed in a wider sample without validation failures', () => {
    for (const entry of MAP_CATALOG) {
      for (let i = 0; i < 24; i += 1) {
        const map = buildRaidMap(entry.id, `sample-${i}`);
        const errors = validateRaidMap(map);
        expect(errors, `${entry.id} sample-${i}: ${errors.join('; ')}`).toEqual([]);
      }
    }
  });
});
