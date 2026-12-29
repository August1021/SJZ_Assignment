import { describe, expect, it } from 'vitest';

import { INTERACTION, PLAYER, RAID, TILE } from '../src/data/balance';
import { ENEMY_DEFS, type EnemyKind } from '../src/data/enemies';
import { LOOT_TABLES } from '../src/data/lootTables';
import {
  CONTAINER_META,
  MAIN_MAP,
  TILE_CHARS,
  TILE_META,
  assertMainMapValid,
  cellCenter,
  cellKey,
  chooseActiveExtracts,
  computeReachableCellSet,
  createMainMap,
  farExtractThreshold,
  isBlockedAt,
  isPointWalkable,
  isWalkableTile,
  isWallTile,
  pickActiveExtractIds,
  pointToCell,
  tileAt,
  validateMainMap,
  type ContainerKind,
  type MainMapData,
  type Point,
} from '../src/data/map';

/** Independent 4-neighbor BFS written directly in the test (not reusing map helper logic). */
function independentBfs(map: MainMapData, startX: number, startY: number): Set<string> {
  const passable = (cx: number, cy: number): boolean => {
    if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) return false;
    const ch = map.rows[cy]?.charAt(cx) ?? '#';
    return ch !== '#' && ch !== '%';
  };
  const sx = Math.floor(startX / map.tileSize);
  const sy = Math.floor(startY / map.tileSize);
  const seen = new Set<string>();
  if (!passable(sx, sy)) return seen;
  const queue: Array<[number, number]> = [[sx, sy]];
  seen.add(`${sx},${sy}`);
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    if (!item) continue;
    const [cx, cy] = item;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      const key = `${nx},${ny}`;
      if (!seen.has(key) && passable(nx, ny)) {
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return seen;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe('tile metadata and basic helpers', () => {
  it('exports expected tile chars and catalog texture keys', () => {
    expect(TILE_CHARS).toEqual(expect.arrayContaining(['.', '~', ',', '#', '%']));
    expect(TILE_META['.'].textureKey).toBe('tile_grass');
    expect(TILE_META['~'].textureKey).toBe('tile_dirt');
    expect(TILE_META[','].textureKey).toBe('tile_stone');
    expect(TILE_META['='].textureKey).toBe('tile_metal');
    expect(TILE_META['#'].textureKey).toBe('wall_stone');
    expect(TILE_META['%'].textureKey).toBe('wall_metal');
    expect(CONTAINER_META.crate.textureKey).toBe('crate_wood');
    expect(CONTAINER_META.cabinet.textureKey).toBe('cabinet_tool');
    expect(CONTAINER_META.safe.textureKey).toBe('safe');
  });

  it('classifies walls and walkable tiles cleanly (walls block bullets and LOS)', () => {
    for (const ch of TILE_CHARS) {
      expect(isWallTile(ch)).not.toBe(isWalkableTile(ch));
      const meta = TILE_META[ch];
      expect(meta.walkable).toBe(isWalkableTile(ch));
      if (isWallTile(ch)) {
        expect(meta.blocksBullets).toBe(true);
        expect(meta.blocksSight).toBe(true);
      }
    }
    expect(isWallTile('?')).toBe(false);
    expect(isWalkableTile('?')).toBe(false);
    expect(isWalkableTile('')).toBe(false);
  });

  it('converts points <-> cells and reads tiles with out-of-bounds as wall', () => {
    expect(pointToCell(0, 0)).toEqual({ x: 0, y: 0 });
    expect(pointToCell(31.99, 63.5)).toEqual({ x: 0, y: 1 });
    expect(pointToCell(-1, -33)).toEqual({ x: -1, y: -2 });
    expect(cellCenter(0, 0)).toEqual({ x: 16, y: 16 });
    expect(cellCenter(12, 9)).toEqual({ x: 400, y: 304 });

    for (let cx = 0; cx < MAIN_MAP.width; cx += 7) {
      for (let cy = 0; cy < MAIN_MAP.height; cy += 5) {
        const p = cellCenter(cx, cy);
        expect(pointToCell(p.x, p.y)).toEqual({ x: cx, y: cy });
      }
    }

    expect(tileAt(0, 0)).toBe('#');
    expect(tileAt(-1, 0)).toBe('#');
    expect(tileAt(0, -1)).toBe('#');
    expect(tileAt(MAIN_MAP.width, 0)).toBe('#');
    expect(tileAt(0, MAIN_MAP.height)).toBe('#');
    expect(tileAt(Number.NaN, 2)).toBe('#');
    expect(tileAt(6, 24)).toBe(MAIN_MAP.rows[24]?.charAt(6));
  });

  it('detects wall and boundary collisions at pixel level', () => {
    expect(isBlockedAt(MAIN_MAP, 16, 16)).toBe(true); // border wall (0,0)
    expect(isBlockedAt(MAIN_MAP, -1, 500)).toBe(true);
    expect(isBlockedAt(MAIN_MAP, 0, MAIN_MAP.height * TILE)).toBe(true);
    expect(isBlockedAt(MAIN_MAP, Number.NaN, 100)).toBe(true);
    expect(isBlockedAt(MAIN_MAP, MAIN_MAP.playerSpawn.x, MAIN_MAP.playerSpawn.y)).toBe(false);

    // Find a wall cell with an open neighbor and verify radius-aware collision.
    let found = false;
    for (let cy = 2; cy < MAIN_MAP.height - 2 && !found; cy++) {
      for (let cx = 2; cx < MAIN_MAP.width - 2 && !found; cx++) {
        if (tileAt(cx, cy) !== '#' || tileAt(cx - 1, cy) !== '.') continue;
        const wallCenter = cellCenter(cx, cy);
        const openPoint = { x: wallCenter.x - TILE, y: wallCenter.y };
        expect(isPointWalkable(MAIN_MAP, openPoint.x, openPoint.y, 0)).toBe(true);
        expect(isPointWalkable(MAIN_MAP, openPoint.x, openPoint.y, 12)).toBe(true);
        // Shift right toward wall so center is only 8px away from wall face: radius 12 overlaps.
        const tooClose = { x: openPoint.x + 8, y: openPoint.y };
        expect(isPointWalkable(MAIN_MAP, tooClose.x, tooClose.y, 12)).toBe(false);
        expect(isPointWalkable(MAIN_MAP, tooClose.x, tooClose.y, 0)).toBe(true);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});

describe('MAIN_MAP validation and world structure', () => {
  it('passes its own strict validator and assert helper', () => {
    expect(validateMainMap(MAIN_MAP)).toEqual([]);
    expect(() => assertMainMapValid()).not.toThrow();
    expect(() => assertMainMapValid(MAIN_MAP)).not.toThrow();
  });

  it('createMainMap returns an isolated copy of the shared constant', () => {
    const clone = createMainMap();
    expect(clone).toEqual(MAIN_MAP);
    expect(clone).not.toBe(MAIN_MAP);
    expect(clone.rows).not.toBe(MAIN_MAP.rows);
    expect(clone.containers).not.toBe(MAIN_MAP.containers);
    expect(clone.containers[0]).not.toBe(MAIN_MAP.containers[0]);
    expect(clone.extracts[0]).not.toBe(MAIN_MAP.extracts[0]);
    expect(clone.enemySpawns[0]?.patrolPoints).not.toBe(MAIN_MAP.enemySpawns[0]?.patrolPoints);

    const first = clone.containers[0];
    if (first) {
      const c = pointToCell(first.x, first.y);
      const rows = [...clone.rows];
      const row = rows[c.y] ?? '';
      rows[c.y] = row.slice(0, c.x) + '@' + row.slice(c.x + 1);
      const corrupted: MainMapData = { ...clone, rows };
      expect(validateMainMap(corrupted).some((e) => e.includes('unknown tile char'))).toBe(true);
    }
    // Shared constant was never affected by building on the clone.
    expect(validateMainMap(MAIN_MAP)).toEqual([]);
  });

  it('has consistent grid dimensions, 32px tiles and rich 3-zone terrain', () => {
    expect(MAIN_MAP.width).toBe(72);
    expect(MAIN_MAP.height).toBe(48);
    expect(MAIN_MAP.tileSize).toBe(TILE);
    expect(MAIN_MAP.tileSize).toBe(32);
    expect(MAIN_MAP.rows).toHaveLength(MAIN_MAP.height);
    for (const row of MAIN_MAP.rows) expect(row).toHaveLength(MAIN_MAP.width);

    const counts: Record<string, number> = {};
    for (const row of MAIN_MAP.rows) {
      for (const ch of row) counts[ch] = (counts[ch] ?? 0) + 1;
    }
    for (const ch of TILE_CHARS) expect(counts[ch] ?? 0).toBeGreaterThan(0);
    const walls = (counts['#'] ?? 0) + (counts['%'] ?? 0);
    const wallRatio = walls / (MAIN_MAP.width * MAIN_MAP.height);
    expect(wallRatio).toBeGreaterThan(0.15);
    expect(wallRatio).toBeLessThan(0.35);
    expect(counts['%'] ?? 0).toBeGreaterThan(100); // substantial metal compound

    // Spatial zone partition: west < central < east, with player in west zone.
    expect(MAIN_MAP.zones.length).toBeGreaterThanOrEqual(3);
    expect(new Set(MAIN_MAP.zones.map((z) => z.id)).size).toBe(MAIN_MAP.zones.length);
    expect(new Set(MAIN_MAP.zones.map((z) => z.name)).size).toBe(MAIN_MAP.zones.length);
    const worldW = MAIN_MAP.width * MAIN_MAP.tileSize;
    const worldH = MAIN_MAP.height * MAIN_MAP.tileSize;
    for (const z of MAIN_MAP.zones) {
      expect(z.rect.width).toBeGreaterThan(0);
      expect(z.rect.height).toBeGreaterThan(0);
      expect(z.rect.x).toBeGreaterThanOrEqual(0);
      expect(z.rect.y).toBeGreaterThanOrEqual(0);
      expect(z.rect.x + z.rect.width).toBeLessThanOrEqual(worldW);
      expect(z.rect.y + z.rect.height).toBeLessThanOrEqual(worldH);
    }
    const west = MAIN_MAP.zones[0];
    const central = MAIN_MAP.zones[1];
    const east = MAIN_MAP.zones[2];
    expect(west && central && east).toBeTruthy();
    if (west && central && east) {
      expect(west.rect.x).toBeLessThan(central.rect.x);
      expect(central.rect.x).toBeLessThan(east.rect.x);
      const spawn = MAIN_MAP.playerSpawn;
      expect(spawn.x).toBeGreaterThanOrEqual(west.rect.x);
      expect(spawn.x).toBeLessThan(west.rect.x + west.rect.width);
    }
  });

  it('keeps player spawn safe and outside every extract channel circle', () => {
    const spawn = MAIN_MAP.playerSpawn;
    expect(isPointWalkable(MAIN_MAP, spawn.x, spawn.y, PLAYER.radius)).toBe(true);

    let minEnemyDist = Infinity;
    for (const e of MAIN_MAP.enemySpawns) {
      minEnemyDist = Math.min(minEnemyDist, distance(spawn, e));
      expect(distance(spawn, e)).toBeGreaterThan(450);
    }
    expect(minEnemyDist).toBeGreaterThan(450);

    for (const ex of MAIN_MAP.extracts) {
      expect(distance(spawn, ex)).toBeGreaterThan(180);
      expect(distance(spawn, ex)).toBeGreaterThan(ex.radius);
    }
  });

  it('places 16-20 containers with matching loot tables, hold times, and west->east progression', () => {
    const cs = MAIN_MAP.containers;
    expect(cs.length).toBeGreaterThanOrEqual(16);
    expect(cs.length).toBeLessThanOrEqual(20);
    expect(new Set(cs.map((c) => c.id)).size).toBe(cs.length);

    const byKind: Record<ContainerKind, number> = { crate: 0, cabinet: 0, safe: 0 };
    const westCounts: Record<ContainerKind, number> = { crate: 0, cabinet: 0, safe: 0 };
    const centralCounts: Record<ContainerKind, number> = { crate: 0, cabinet: 0, safe: 0 };
    const eastCounts: Record<ContainerKind, number> = { crate: 0, cabinet: 0, safe: 0 };
    const worldW = MAIN_MAP.width * TILE;
    const westX = MAIN_MAP.zones[0]?.rect.width ?? 24 * TILE;
    const eastX = MAIN_MAP.zones[2]?.rect.x ?? 50 * TILE;

    for (const c of cs) {
      byKind[c.kind] += 1;
      expect(c.lootTableId).toBe(c.kind);
      expect(LOOT_TABLES[c.lootTableId].id).toBe(c.kind);
      expect(c.channelMs).toBe(INTERACTION.containerHold[c.kind]);
      expect(isPointWalkable(MAIN_MAP, c.x, c.y, 10)).toBe(true);
      expect(distance(c, MAIN_MAP.playerSpawn)).toBeGreaterThan(48);
      expect(pointToCell(c.x, c.y)).not.toEqual(
        pointToCell(MAIN_MAP.playerSpawn.x, MAIN_MAP.playerSpawn.y),
      );

      if (c.x < westX) westCounts[c.kind] += 1;
      else if (c.x >= eastX && c.x < worldW) eastCounts[c.kind] += 1;
      else centralCounts[c.kind] += 1;

      // Containers are spread out, never stacked on neighbors.
      for (const other of cs) {
        if (other.id !== c.id) expect(distance(c, other)).toBeGreaterThanOrEqual(64);
      }
    }

    expect(byKind.crate).toBeGreaterThan(0);
    expect(byKind.cabinet).toBeGreaterThan(0);
    expect(byKind.safe).toBeGreaterThan(0);
    // West mostly crates; central several cabinets; east rich in safes/cabinets.
    expect(westCounts.crate).toBeGreaterThan(westCounts.cabinet + westCounts.safe);
    expect(centralCounts.cabinet).toBeGreaterThanOrEqual(4);
    expect(eastCounts.safe).toBeGreaterThanOrEqual(3);
    expect(eastCounts.safe).toBeGreaterThan(westCounts.safe);
    expect(eastCounts.safe).toBeGreaterThan(centralCounts.safe);
  });

  it('places 10-14 themed enemies with clearable patrol points in the right zones', () => {
    const es = MAIN_MAP.enemySpawns;
    expect(es.length).toBeGreaterThanOrEqual(10);
    expect(es.length).toBeLessThanOrEqual(14);
    expect(new Set(es.map((e) => e.id)).size).toBe(es.length);

    const kindCounts: Record<EnemyKind, number> = {
      raider: 0,
      guard: 0,
      elite: 0,
      scavenger: 0,
      sentinel: 0,
    };
    const westX = MAIN_MAP.zones[0]?.rect.width ?? 24 * TILE;
    const eastX = MAIN_MAP.zones[2]?.rect.x ?? 50 * TILE;

    for (const e of es) {
      kindCounts[e.kind] += 1;
      const radius = ENEMY_DEFS[e.kind].radius;
      expect(isPointWalkable(MAIN_MAP, e.x, e.y, radius)).toBe(true);
      expect(distance(e, MAIN_MAP.playerSpawn)).toBeGreaterThan(450);
      expect(e.patrolPoints.length).toBeGreaterThanOrEqual(1);

      for (const pp of e.patrolPoints) {
        expect(isPointWalkable(MAIN_MAP, pp.x, pp.y, radius)).toBe(true);
        const localReach = independentBfs(MAIN_MAP, e.x, e.y);
        expect(localReach.has(`${pointToCell(pp.x, pp.y).x},${pointToCell(pp.x, pp.y).y}`)).toBe(
          true,
        );
      }

      if (e.kind === 'raider') expect(e.x).toBeLessThan(eastX);
      if (e.kind === 'guard') expect(e.x).toBeGreaterThanOrEqual(westX);
      if (e.kind === 'elite') expect(e.x).toBeGreaterThanOrEqual(eastX);
    }

    expect(kindCounts.raider).toBeGreaterThanOrEqual(3);
    expect(kindCounts.guard).toBeGreaterThanOrEqual(3);
    expect(kindCounts.elite).toBeGreaterThanOrEqual(1);
    expect(kindCounts.elite).toBeLessThanOrEqual(2);
  });

  it('places 4 candidate extracts near the four outer corners with default radius', () => {
    const exs = MAIN_MAP.extracts;
    expect(exs).toHaveLength(4);
    expect(new Set(exs.map((e) => e.id)).size).toBe(4);
    expect(new Set(exs.map((e) => e.name)).size).toBe(4);
    const worldW = MAIN_MAP.width * TILE;
    const worldH = MAIN_MAP.height * TILE;

    for (const ex of exs) {
      expect(ex.radius).toBe(RAID.extractRadius);
      expect(ex.radius).toBe(72);
      expect(isPointWalkable(MAIN_MAP, ex.x, ex.y, 16)).toBe(true);
      // Outer ring band: within 5 tiles of a horizontal edge and 8 tiles of a vertical edge.
      expect(Math.min(ex.y, worldH - ex.y)).toBeLessThanOrEqual(5 * TILE);
      expect(Math.min(ex.x, worldW - ex.x)).toBeLessThanOrEqual(8 * TILE);
    }
    const sortedByX = [...exs].sort((a, b) => a.x - b.x);
    const leftTwo = sortedByX.slice(0, 2).sort((a, b) => a.y - b.y);
    const rightTwo = sortedByX.slice(2).sort((a, b) => a.y - b.y);
    expect((leftTwo[0]?.y ?? 0) < (leftTwo[1]?.y ?? 0)).toBe(true);
    expect((rightTwo[0]?.y ?? 0) < (rightTwo[1]?.y ?? 0)).toBe(true);
  });

  it('makes every container, extract, and enemy spawn reachable from player spawn (independent BFS)', () => {
    const spawn = MAIN_MAP.playerSpawn;
    const reach = independentBfs(MAIN_MAP, spawn.x, spawn.y);
    const helperReach = computeReachableCellSet(MAIN_MAP);
    expect(reach.size).toBe(helperReach.size);
    expect(reach.size).toBeGreaterThan(1500); // map is not mostly sealed corridors

    for (const c of MAIN_MAP.containers) {
      const cell = pointToCell(c.x, c.y);
      expect(reach.has(`${cell.x},${cell.y}`)).toBe(true);
    }
    for (const ex of MAIN_MAP.extracts) {
      const cell = pointToCell(ex.x, ex.y);
      expect(reach.has(`${cell.x},${cell.y}`)).toBe(true);
    }
    for (const e of MAIN_MAP.enemySpawns) {
      const cell = pointToCell(e.x, e.y);
      expect(reach.has(`${cell.x},${cell.y}`)).toBe(true);
    }
  });
});

describe('pickActiveExtractIds and chooseActiveExtracts', () => {
  const extractIds = new Set(MAIN_MAP.extracts.map((e) => e.id));

  function expectValidSelection(ids: string[]): void {
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(ids.length).toBeLessThanOrEqual(3);
    expect(new Set(ids).size).toBe(ids.length);
    const farIds = new Set(
      MAIN_MAP.extracts
        .filter((e) => distance(e, MAIN_MAP.playerSpawn) >= farExtractThreshold(MAIN_MAP))
        .map((e) => e.id),
    );
    expect(farIds.size).toBeGreaterThan(0);
    for (const id of ids) {
      expect(extractIds.has(id)).toBe(true);
    }
    expect(ids.some((id) => farIds.has(id))).toBe(true);
  }

  it('returns 2-3 unique ids including a far extract using default Math.random', () => {
    for (let i = 0; i < 200; i++) {
      expectValidSelection(pickActiveExtractIds(MAIN_MAP));
    }
  });

  it('is deterministic and boundary-safe for sequence input', () => {
    const allLow = [0, 0, 0, 0, 0, 0, 0, 0];
    const allHigh = [0.999999, 0.999999, 0.999999, 0.999999, 0.999999, 0.999999];
    const a = pickActiveExtractIds(MAIN_MAP, allLow);
    const b = pickActiveExtractIds(MAIN_MAP, allLow);
    expect(a).toEqual(b);
    expect(a).toHaveLength(2); // rng 0 -> count 2
    expectValidSelection(a);

    const highIds = pickActiveExtractIds(MAIN_MAP, allHigh);
    expect(highIds).toHaveLength(3); // rng ~1 -> count 3
    expectValidSelection(highIds);

    // An empty sequence safely falls back to Math.random.
    expectValidSelection(pickActiveExtractIds(MAIN_MAP, []));
  });

  it('supports callback RNG and chooseActiveExtracts(seed) reproducibly across the candidate pool', () => {
    const seq = [0.7, 0.1, 0.9, 0.3, 0.5];
    let idx = 0;
    const fromCallback = pickActiveExtractIds(MAIN_MAP, () => seq[idx++ % seq.length] ?? 0);
    idx = 0;
    const fromArray = pickActiveExtractIds(MAIN_MAP, seq);
    expect(fromCallback).toEqual(fromArray);
    expectValidSelection(fromCallback);

    const seenIds = new Set<string>();
    const seenCounts = new Set<number>();
    for (let s = 0; s < 100; s++) {
      const chosen = chooseActiveExtracts(`raid-seed-${s}`);
      const again = chooseActiveExtracts(`raid-seed-${s}`);
      expect(chosen).toEqual(again);
      const ids = chosen.map((e) => e.id);
      expectValidSelection(ids);
      seenCounts.add(ids.length);
      for (const id of ids) seenIds.add(id);
    }
    expect(seenCounts).toEqual(new Set([2, 3]));
    expect(seenIds.size).toBe(MAIN_MAP.extracts.length);
  });
});

describe('validateMainMap rejects broken maps (no weakened validation)', () => {
  it('rejects bad row width and unknown tile characters', () => {
    const badWidth: MainMapData = {
      ...MAIN_MAP,
      rows: MAIN_MAP.rows.map((row, i) => (i === 10 ? row.slice(0, -1) : row)),
    };
    expect(validateMainMap(badWidth).some((e) => e.includes('row 10 width'))).toBe(true);

    const badChar: MainMapData = {
      ...MAIN_MAP,
      rows: MAIN_MAP.rows.map((row, i) => (i === 10 ? '@' + row.slice(1) : row)),
    };
    expect(validateMainMap(badChar).some((e) => e.includes('unknown tile char'))).toBe(true);

    const tall: MainMapData = { ...MAIN_MAP, rows: MAIN_MAP.rows.slice(0, 40) };
    expect(validateMainMap(tall).some((e) => e.includes('rows length'))).toBe(true);
  });

  it('rejects walls under points and bad loot/channel metadata', () => {
    const target = MAIN_MAP.containers[0];
    if (!target) throw new Error('missing container');
    const cell = pointToCell(target.x, target.y);
    const wallContainer: MainMapData = {
      ...MAIN_MAP,
      rows: MAIN_MAP.rows.map((row, y) =>
        y === cell.y ? row.slice(0, cell.x) + '#' + row.slice(cell.x + 1) : row,
      ),
    };
    const wallErrors = validateMainMap(wallContainer);
    expect(wallErrors.some((e) => e.includes(target.id) && e.includes('wall'))).toBe(true);

    const badLoot: MainMapData = {
      ...MAIN_MAP,
      containers: MAIN_MAP.containers.map((c, i) =>
        i === 0 ? { ...c, lootTableId: 'safe' as const } : c,
      ),
    };
    expect(validateMainMap(badLoot).some((e) => e.includes('lootTableId'))).toBe(true);

    const badChannel: MainMapData = {
      ...MAIN_MAP,
      containers: MAIN_MAP.containers.map((c, i) => (i === 0 ? { ...c, channelMs: 10 } : c)),
    };
    expect(validateMainMap(badChannel).some((e) => e.includes('channelMs'))).toBe(true);
  });

  it('rejects duplicate ids, bad counts, and unsafe spawn distances', () => {
    const first = MAIN_MAP.containers[0];
    if (!first) throw new Error('missing container');
    const dup: MainMapData = {
      ...MAIN_MAP,
      containers: MAIN_MAP.containers.map((c, i) => (i === 1 ? { ...c, id: first.id } : c)),
    };
    expect(validateMainMap(dup).some((e) => e.includes('duplicate id'))).toBe(true);

    const fewContainers: MainMapData = {
      ...MAIN_MAP,
      containers: MAIN_MAP.containers.slice(0, 12),
    };
    expect(validateMainMap(fewContainers).some((e) => e.includes('containers count'))).toBe(true);

    const fewExtracts: MainMapData = { ...MAIN_MAP, extracts: MAIN_MAP.extracts.slice(0, 3) };
    expect(validateMainMap(fewExtracts).some((e) => e.includes('extracts'))).toBe(true);

    const fewEnemies: MainMapData = {
      ...MAIN_MAP,
      enemySpawns: MAIN_MAP.enemySpawns.slice(0, 6),
    };
    expect(validateMainMap(fewEnemies).some((e) => e.includes('enemySpawns count'))).toBe(true);

    // Spawn + 6 tiles east is on the main dirt road and only 192px from the player spawn.
    const closeEnemy: MainMapData = {
      ...MAIN_MAP,
      enemySpawns: MAIN_MAP.enemySpawns.map((e, i) =>
        i === 0 ? { ...e, ...cellCenter(12, 24) } : e,
      ),
    };
    expect(validateMainMap(closeEnemy).some((e) => e.includes('450px'))).toBe(true);

    // Two tiles east of the spawn on the same open dirt road is only 64px away.
    const closeExtract: MainMapData = {
      ...MAIN_MAP,
      extracts: MAIN_MAP.extracts.map((ex, i) => (i === 0 ? { ...ex, ...cellCenter(8, 24) } : ex)),
    };
    expect(validateMainMap(closeExtract).some((e) => e.includes('180px'))).toBe(true);
  });

  it('rejects patrol points on walls and sealed containers (BFS unreachable)', () => {
    const wallPatrol: MainMapData = {
      ...MAIN_MAP,
      enemySpawns: MAIN_MAP.enemySpawns.map((e, i) =>
        i === 0 ? { ...e, patrolPoints: [cellCenter(0, 0)] } : e,
      ),
    };
    expect(validateMainMap(wallPatrol).some((e) => e.includes('patrol point #0 on wall'))).toBe(
      true,
    );

    const c = MAIN_MAP.containers[0];
    if (!c) throw new Error('missing container');
    const cell = pointToCell(c.x, c.y);
    const ring: Array<[number, number]> = [
      [cell.x + 1, cell.y],
      [cell.x - 1, cell.y],
      [cell.x, cell.y + 1],
      [cell.x, cell.y - 1],
    ];
    const rows = MAIN_MAP.rows.map((row, y) => {
      if (y < cell.y - 1 || y > cell.y + 1) return row;
      const chars = row.split('');
      for (const [rx, ry] of ring) {
        if (ry === y) chars[rx] = '#';
      }
      return chars.join('');
    });
    const sealed: MainMapData = { ...MAIN_MAP, rows };
    const errors = validateMainMap(sealed);
    expect(errors.some((e) => e.includes('unreachable from playerSpawn'))).toBe(true);
    expect(() => assertMainMapValid(sealed)).toThrow(/Invalid main map/);
    expect(cellKey(cell.x, cell.y)).toBe(`${cell.x},${cell.y}`);
  });
});
