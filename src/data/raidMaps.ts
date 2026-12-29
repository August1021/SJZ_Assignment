/**
 * v1.1 raid map catalog + deterministic seeded map builder.
 *
 * Every map has a distinct static architecture (theme, size, rooms, routes),
 * then `buildRaidMap(mapId, seed)` rolls a fresh, deterministic layout from
 * seeded candidate pools: player spawn, enemy mix + patrol anchors, containers
 * and loot tier, locked rooms/boxes, keycard caches and extraction candidates.
 *
 * Safety invariants guaranteed by `validateRaidMap`:
 *  - player spawn, keycard caches and all extraction candidates are reachable
 *    without crossing a closed door (the "R0" region);
 *  - enemies and their patrol anchors are also in R0, at least 480px from spawn;
 *  - every container is reachable once doors are ignored (Rall);
 *  - each map contains a near-spawn unlocked crate and at least one lock.
 */

import { ENEMY_DEFS, isEnemyKind, type EnemyKind } from './enemies';
import { isLootTableId, type LootTableId } from './lootTables';
import {
  MAIN_MAP,
  cellCenter,
  cellKey,
  isPointWalkable,
  isWalkableTile,
  type ContainerDef,
  type ContainerKind,
  type DoorDef,
  type EnemySpawn,
  type ExtractDef,
  type LockSpec,
  type MainMapData,
  type Point,
  type TileChar,
  type ZoneInfo,
} from './map';
import { INTERACTION, RAID, TILE } from './balance';

export type MapId = 'camp_mist' | 'relay_road' | 'old_town' | 'pump_station' | 'sky_hub';
export type RiskLevel = 'low' | 'medium' | 'high';

export interface MapCatalogEntry {
  readonly id: MapId;
  readonly name: string;
  readonly difficulty: 1 | 2 | 3 | 4 | 5;
  readonly width: number;
  readonly height: number;
  readonly enemyKinds: readonly EnemyKind[];
  readonly risk: RiskLevel;
  readonly lootHint: string;
  readonly recommendText: string;
  readonly lootTier: number;
}

export const DEFAULT_MAP_ID: MapId = 'camp_mist';

/** Single source of truth for base-screen map cards and `buildRaidMap`. */
export const MAP_CATALOG: readonly MapCatalogEntry[] = [
  {
    id: 'camp_mist',
    name: '雾林营地',
    difficulty: 1,
    width: 40,
    height: 30,
    enemyKinds: ['scavenger', 'raider'],
    risk: 'low',
    lootHint: '木箱 · 轻武器 · 绷带',
    recommendText: '手枪+绷带即可；路线短，新手首选',
    lootTier: 1,
  },
  {
    id: 'relay_road',
    name: '断桥补给站',
    difficulty: 2,
    width: 48,
    height: 34,
    enemyKinds: ['scavenger', 'raider', 'guard'],
    risk: 'low',
    lootHint: '补给箱 · 5.56 · 改装件',
    recommendText: '带齐弹药与医疗，沿公路两侧搜刮',
    lootTier: 2,
  },
  {
    id: 'old_town',
    name: '旧城封锁区',
    difficulty: 3,
    width: 72,
    height: 48,
    enemyKinds: ['raider', 'guard', 'sentinel', 'elite', 'scavenger'],
    risk: 'medium',
    lootHint: '工具柜 · 保险箱 · 收藏品',
    recommendText: '建议主武器+护甲，熟悉街区后冲保险箱',
    lootTier: 3,
  },
  {
    id: 'pump_station',
    name: '地下泵站',
    difficulty: 4,
    width: 56,
    height: 42,
    enemyKinds: ['guard', 'sentinel', 'raider', 'elite', 'scavenger'],
    risk: 'high',
    lootHint: '两层门禁 · 军械箱 · 高级改装',
    recommendText: '带门卡/撬锁片与强武器，回廊遭遇战多',
    lootTier: 4,
  },
  {
    id: 'sky_hub',
    name: '天穹枢纽',
    difficulty: 5,
    width: 72,
    height: 48,
    enemyKinds: ['guard', 'sentinel', 'elite', 'raider', 'scavenger'],
    risk: 'high',
    lootHint: '顶级枪械 · 稀有收藏 · 双精英',
    recommendText: '满配武器+重甲再进；优先开锁再分头搜刮',
    lootTier: 5,
  },
] as const;

type LockKind = 'amber' | 'cobalt' | 'lockpick';
type Cell = readonly [number, number];

interface RaidBlueprint {
  readonly id: MapId;
  readonly rows: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly zones: readonly ZoneInfo[];
  readonly enemyMix: Readonly<Partial<Record<EnemyKind, number>>>;
  readonly containerCount: number;
  readonly unlockedMix: Readonly<Record<ContainerKind, number>>;
  readonly keycards: readonly ('amber' | 'cobalt')[];
  readonly containerLocks: readonly LockKind[];
  readonly doorLocks: readonly LockKind[];
  readonly doorPrefix: string;
  readonly extractCount: number;
  readonly extractNames: readonly string[];
}

interface PlannedContainer {
  readonly cell: Cell;
  readonly kind: ContainerKind;
  readonly lootTableId: LootTableId;
  readonly lock?: LockSpec;
  readonly label?: string;
}

interface SpawnPlan {
  readonly spawn: Cell;
  readonly doors: readonly DoorDef[];
  readonly blocked: ReadonlySet<string>;
  readonly r0: ReadonlySet<string>;
  readonly rAll: ReadonlySet<string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Small deterministic RNG (kept local: data layer must not depend on sim)
// ─────────────────────────────────────────────────────────────────────────────

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(text: string): () => number {
  let a = hashString(text);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a !== undefined && b !== undefined) {
      out[i] = b;
      out[j] = a;
    }
  }
  return out;
}

const CELL_DIRS: readonly Cell[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function cellDistancePx(a: Cell, b: Cell): number {
  return Math.hypot((a[0] - b[0]) * TILE, (a[1] - b[1]) * TILE);
}

function cellKeyOf(cell: Cell): string {
  return cellKey(cell[0], cell[1]);
}

function makeLinkedZones(
  width: number,
  height: number,
  names: readonly [string, string, string],
  threats: readonly [RiskLevel, RiskLevel, RiskLevel],
  descriptions: readonly [string, string, string],
): ZoneInfo[] {
  const split1 = Math.floor(width / 3);
  const split2 = Math.floor((width * 2) / 3);
  return [
    {
      id: 'zone_a',
      name: names[0],
      rect: { x: 0, y: 0, width: split1 * TILE, height: height * TILE },
      threat: threats[0],
      description: descriptions[0],
    },
    {
      id: 'zone_b',
      name: names[1],
      rect: { x: split1 * TILE, y: 0, width: (split2 - split1) * TILE, height: height * TILE },
      threat: threats[1],
      description: descriptions[1],
    },
    {
      id: 'zone_c',
      name: names[2],
      rect: { x: split2 * TILE, y: 0, width: (width - split2) * TILE, height: height * TILE },
      threat: threats[2],
      description: descriptions[2],
    },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Static architecture builders (seed-independent)
// ─────────────────────────────────────────────────────────────────────────────

function emptyGrid(width: number, height: number, fill: TileChar): TileChar[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => fill));
}

function setCell(grid: TileChar[][], x: number, y: number, ch: TileChar): void {
  const row = grid[y];
  if (row !== undefined && x >= 0 && x < row.length) row[x] = ch;
}

function fillRect(
  grid: TileChar[][],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  ch: TileChar,
): void {
  for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y += 1) {
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x += 1) setCell(grid, x, y, ch);
  }
}

function borderGrid(grid: TileChar[][], ch: TileChar): void {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  for (let x = 0; x < w; x += 1) {
    setCell(grid, x, 0, ch);
    setCell(grid, x, h - 1, ch);
  }
  for (let y = 0; y < h; y += 1) {
    setCell(grid, 0, y, ch);
    setCell(grid, w - 1, y, ch);
  }
}

function gridRows(grid: TileChar[][]): string[] {
  return grid.map((row) => row.join(''));
}

/**
 * Draw a rectangular room whose wall ring uses `wall`. Interior floor is
 * `floor`; `gaps` are doorway cells punched back to floor (a single gap makes
 * a chokepoint for door placement, multiple gaps create room circulation).
 */
function drawRoom(
  grid: TileChar[][],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  floor: TileChar,
  wall: TileChar,
  gaps: readonly Cell[],
): void {
  fillRect(grid, x1, y1, x2, y2, wall);
  if (x2 - x1 > 1 && y2 - y1 > 1) fillRect(grid, x1 + 1, y1 + 1, x2 - 1, y2 - 1, floor);
  for (const [gx, gy] of gaps) setCell(grid, gx, gy, floor);
}

function buildCampMistRows(): string[] {
  const width = 40;
  const height = 30;
  const g = emptyGrid(width, height, '.');
  borderGrid(g, '#');
  // Dirt trails and the central clearing.
  fillRect(g, 13, 9, 26, 20, '~');
  fillRect(g, 1, 15, width - 2, 15, '~');
  fillRect(g, 20, 1, 20, height - 2, '~');
  // Metal fence around the camp, with eight gates (each is a chokepoint).
  for (let y = 9; y <= 20; y += 1) {
    if (y === 12 || y === 17) continue;
    setCell(g, 11, y, '%');
    setCell(g, 28, y, '%');
  }
  for (let x = 12; x <= 27; x += 1) {
    if (x === 17 || x === 22) continue;
    setCell(g, x, 8, '%');
    setCell(g, x, 21, '%');
  }
  for (const [x, y] of [
    [11, 12],
    [11, 17],
    [28, 12],
    [28, 17],
    [17, 8],
    [22, 8],
    [17, 21],
    [22, 21],
  ] as const) {
    setCell(g, x, y, '~');
  }
  // Rock / tree silhouettes around the clearing (all outside walkable paths).
  for (const [x, y] of [
    [4, 4],
    [35, 4],
    [5, 23],
    [34, 23],
    [15, 3],
    [25, 3],
    [4, 17],
    [35, 17],
    [15, 25],
    [25, 25],
  ] as const) {
    fillRect(g, x, y, x + 1, y + 1, '#');
  }
  // One ruined stone hut inside the camp for cover.
  drawRoom(g, 15, 11, 18, 14, '~', '#', [
    [16, 14],
    [18, 12],
  ]);
  return gridRows(g);
}

function buildRelayRoadRows(): string[] {
  const width = 48;
  const height = 34;
  const g = emptyGrid(width, height, '.');
  borderGrid(g, '#');
  // Road: metal deck strip with dirt shoulders.
  fillRect(g, 1, 15, 46, 18, '=');
  fillRect(g, 1, 14, 46, 14, '~');
  fillRect(g, 1, 19, 46, 19, '~');
  // Four service buildings with single gated doorways (chokepoints).
  drawRoom(g, 4, 3, 17, 11, ',', '%', [[10, 11]]);
  drawRoom(g, 29, 3, 43, 11, ',', '%', [[36, 11]]);
  drawRoom(g, 5, 22, 18, 30, ',', '%', [[11, 22]]);
  drawRoom(g, 30, 22, 42, 30, ',', '%', [[36, 22]]);
  // Broken bridge checkpoint: wall across the road with a single gap.
  for (let y = 13; y <= 21; y += 1) {
    if (y === 16) continue;
    setCell(g, 23, y, '#');
  }
  setCell(g, 23, 16, '=');
  // Barricades / rocks.
  fillRect(g, 2, 4, 3, 5, '#');
  fillRect(g, 44, 29, 45, 30, '#');
  fillRect(g, 20, 25, 21, 26, '#');
  fillRect(g, 27, 6, 28, 7, '#');
  return gridRows(g);
}

function buildPumpStationRows(): string[] {
  const width = 56;
  const height = 42;
  const g = emptyGrid(width, height, '#');
  borderGrid(g, '#');
  const rooms: readonly [number, number, number, number][] = [
    [2, 2, 15, 11],
    [22, 2, 35, 11],
    [40, 2, 53, 11],
    [2, 18, 15, 29],
    [22, 18, 35, 29],
    [40, 18, 53, 29],
    [2, 34, 15, 39],
    [22, 34, 35, 39],
    [40, 34, 53, 39],
  ];
  for (const [x1, y1, x2, y2] of rooms) drawRoom(g, x1, y1, x2, y2, ',', '%', []);
  // One-cell metal corridors between rooms (each is a door-capable chokepoint).
  const corridors: readonly [number, number, number, number][] = [
    [15, 7, 22, 7],
    [35, 7, 40, 7],
    [15, 24, 22, 24],
    [35, 24, 40, 24],
    [15, 37, 22, 37],
    [35, 37, 40, 37],
    [8, 11, 8, 18],
    [29, 11, 29, 18],
    [46, 11, 46, 18],
    [8, 29, 8, 34],
    [29, 29, 29, 34],
    [46, 29, 46, 34],
  ];
  for (const [x1, y1, x2, y2] of corridors) fillRect(g, x1, y1, x2, y2, '=');
  // Support pillars inside the bigger rooms (cover, not blocking paths).
  for (const [x, y] of [
    [5, 5],
    [25, 5],
    [43, 5],
    [5, 21],
    [25, 21],
    [43, 21],
  ] as const) {
    setCell(g, x, y, '%');
    setCell(g, x + 1, y, '%');
  }
  return gridRows(g);
}

function buildSkyHubRows(): string[] {
  const width = 72;
  const height = 48;
  const g = emptyGrid(width, height, '=');
  borderGrid(g, '%');
  // Four docking wings and a sealed central core (one gate each).
  drawRoom(g, 4, 4, 20, 14, ',', '#', [[12, 14]]);
  drawRoom(g, 51, 4, 67, 14, ',', '#', [[59, 14]]);
  drawRoom(g, 4, 33, 20, 43, ',', '#', [[12, 33]]);
  drawRoom(g, 51, 33, 67, 43, ',', '#', [[59, 33]]);
  drawRoom(g, 26, 18, 45, 29, ',', '%', [[26, 23]]);
  // Structural pillars scattered around the concourse.
  for (const [x, y] of [
    [24, 7],
    [46, 7],
    [24, 39],
    [46, 39],
    [33, 8],
    [37, 38],
  ] as const) {
    fillRect(g, x, y, x + 1, y + 1, '#');
  }
  return gridRows(g);
}

function makeBlueprint(id: MapId): RaidBlueprint {
  switch (id) {
    case 'camp_mist':
      return {
        id,
        rows: buildCampMistRows(),
        width: 40,
        height: 30,
        zones: makeLinkedZones(
          40,
          30,
          ['雾林西缘', '营地中心', '雾林东径'],
          ['low', 'low', 'medium'],
          [
            '树影与残垣间的入口，适合熟悉搜刮与撤离节奏。',
            '营地围栏内的木箱与工具柜，拾荒者稀少。',
            '东侧林径通向进阶物资，偶尔有游荡者巡路。',
          ],
        ),
        enemyMix: { scavenger: 3, raider: 3 },
        containerCount: 14,
        unlockedMix: { crate: 8, cabinet: 3, safe: 1 },
        keycards: [],
        containerLocks: ['lockpick'],
        doorLocks: ['lockpick'],
        doorPrefix: '营地栅门',
        extractCount: 4,
        extractNames: ['林缘西口', '北侧猎道', '东麓小径', '南侧河滩', '雾林深处'],
      };
    case 'relay_road':
      return {
        id,
        rows: buildRelayRoadRows(),
        width: 48,
        height: 34,
        zones: makeLinkedZones(
          48,
          34,
          ['西段公路', '断桥补给站', '东段封锁线'],
          ['low', 'medium', 'medium'],
          [
            '开阔公路与路肩，适合补充弹药。',
            '补给站与断桥哨卡，驻有守卫。',
            '东段库房与封锁线，物资更集中。',
          ],
        ),
        enemyMix: { scavenger: 2, raider: 4, guard: 3 },
        containerCount: 16,
        unlockedMix: { crate: 7, cabinet: 3, safe: 2 },
        keycards: ['amber'],
        containerLocks: ['lockpick', 'amber'],
        doorLocks: ['amber', 'lockpick'],
        doorPrefix: '补给站通道',
        extractCount: 4,
        extractNames: ['西端路障', '北侧站台', '东侧断桥', '南侧货场', '旧收费站'],
      };
    case 'old_town':
      return {
        id,
        rows: MAIN_MAP.rows,
        width: MAIN_MAP.width,
        height: MAIN_MAP.height,
        zones: MAIN_MAP.zones,
        enemyMix: { raider: 4, guard: 4, scavenger: 2, sentinel: 1, elite: 1 },
        containerCount: 18,
        unlockedMix: { crate: 6, cabinet: 4, safe: 3 },
        keycards: ['amber'],
        containerLocks: ['lockpick', 'lockpick', 'amber'],
        doorLocks: ['amber', 'amber', 'lockpick'],
        doorPrefix: '旧城隔离门',
        extractCount: 5,
        extractNames: ['西北林缘', '东北高墙', '西南河道', '东南货运', '旧城北巷'],
      };
    case 'pump_station':
      return {
        id,
        rows: buildPumpStationRows(),
        width: 56,
        height: 42,
        zones: makeLinkedZones(
          56,
          42,
          ['泵站入口层', '泵房回廊', '深井核心区'],
          ['medium', 'high', 'high'],
          [
            '入口区房间与回廊，哨兵把守。',
            '狭窄金属回廊，遭遇战频繁。',
            '深井泵房，精英与高价值保险箱。',
          ],
        ),
        enemyMix: { guard: 4, sentinel: 3, raider: 3, scavenger: 1, elite: 1 },
        containerCount: 18,
        unlockedMix: { crate: 5, cabinet: 4, safe: 3 },
        keycards: ['amber', 'cobalt'],
        containerLocks: ['lockpick', 'lockpick', 'cobalt'],
        doorLocks: ['amber', 'cobalt', 'lockpick', 'lockpick'],
        doorPrefix: '泵站闸门',
        extractCount: 5,
        extractNames: ['检修井', '西侧排水口', '东侧送风口', '南侧电缆沟', '泵房后门'],
      };
    case 'sky_hub':
      return {
        id,
        rows: buildSkyHubRows(),
        width: 72,
        height: 48,
        zones: makeLinkedZones(
          72,
          48,
          ['外环停机坪', '天穹中枢', '信号塔上层'],
          ['high', 'high', 'high'],
          [
            '停机坪与燃料库，重甲守卫巡逻。',
            '中枢大厅，双精英与高级保险箱。',
            '信号塔核心区，最稀有物资。',
          ],
        ),
        enemyMix: { guard: 4, sentinel: 4, raider: 2, elite: 2, scavenger: 2 },
        containerCount: 20,
        unlockedMix: { crate: 5, cabinet: 4, safe: 4 },
        keycards: ['amber', 'cobalt'],
        containerLocks: ['lockpick', 'lockpick', 'amber', 'cobalt'],
        doorLocks: ['amber', 'amber', 'cobalt', 'lockpick', 'lockpick'],
        doorPrefix: '天枢舱门',
        extractCount: 5,
        extractNames: ['西北接驳口', '东北信号栈', '西南燃料库', '东南安全梯', '中央观光梯'],
      };
  }
}

const BLUEPRINTS: Readonly<Record<MapId, RaidBlueprint>> = (() => {
  const out = {} as Record<MapId, RaidBlueprint>;
  for (const entry of MAP_CATALOG) out[entry.id] = makeBlueprint(entry.id);
  return out;
})();

// ─────────────────────────────────────────────────────────────────────────────
// Seeded placement helpers
// ─────────────────────────────────────────────────────────────────────────────

function probeFor(bp: RaidBlueprint): MainMapData {
  const entry = MAP_CATALOG.find((m) => m.id === bp.id);
  if (entry === undefined) throw new Error(`Missing catalog entry for ${bp.id}`);
  return {
    width: bp.width,
    height: bp.height,
    tileSize: TILE,
    rows: bp.rows,
    playerSpawn: cellCenter(1, 1),
    zones: bp.zones,
    containers: [],
    enemySpawns: [],
    extracts: [],
    mapId: bp.id,
    name: entry.name,
    difficulty: entry.difficulty,
    lootTier: entry.lootTier,
  };
}

function reachableFrom(
  rows: readonly string[],
  width: number,
  height: number,
  start: Cell,
  blocked?: ReadonlySet<string>,
): Set<string> {
  const out = new Set<string>();
  if (start[0] < 0 || start[1] < 0 || start[0] >= width || start[1] >= height) return out;
  const first = rows[start[1]]?.charAt(start[0]) ?? '#';
  if (!isWalkableTile(first) || blocked?.has(cellKeyOf(start)) === true) return out;
  const queue: Cell[] = [start];
  out.add(cellKeyOf(start));
  for (let i = 0; i < queue.length; i += 1) {
    const cur = queue[i];
    if (cur === undefined) continue;
    for (const [dx, dy] of CELL_DIRS) {
      const nx = cur[0] + dx;
      const ny = cur[1] + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const key = cellKey(nx, ny);
      if (out.has(key) || blocked?.has(key) === true) continue;
      const ch = rows[ny]?.charAt(nx) ?? '#';
      if (!isWalkableTile(ch)) continue;
      out.add(key);
      queue.push([nx, ny]);
    }
  }
  return out;
}

function isWallChar(ch: string): boolean {
  return ch === '#' || ch === '%';
}

function tileOfRows(rows: readonly string[], x: number, y: number): string {
  if (y < 0 || y >= rows.length) return '#';
  return rows[y]?.charAt(x) ?? '#';
}

/** Cells between two walls with one walkable lane (door-capable chokepoints). */
function findChokepointCells(probe: MainMapData): Cell[] {
  const out: Cell[] = [];
  for (let y = 1; y < probe.height - 1; y += 1) {
    for (let x = 1; x < probe.width - 1; x += 1) {
      if (!isWalkableTile(tileOfRows(probe.rows, x, y))) continue;
      const left = isWallChar(tileOfRows(probe.rows, x - 1, y));
      const right = isWallChar(tileOfRows(probe.rows, x + 1, y));
      const up = isWallChar(tileOfRows(probe.rows, x, y - 1));
      const down = isWallChar(tileOfRows(probe.rows, x, y + 1));
      const hallway = (left && right && !up && !down) || (up && down && !left && !right);
      if (!hallway) continue;
      const p = cellCenter(x, y);
      if (!isPointWalkable(probe, p.x, p.y, 12)) continue;
      out.push([x, y]);
    }
  }
  return out;
}

function scanClear(probe: MainMapData, cells: ReadonlySet<string>, clearance: number): Cell[] {
  const out: Cell[] = [];
  for (let y = 1; y < probe.height - 1; y += 1) {
    for (let x = 1; x < probe.width - 1; x += 1) {
      if (!cells.has(cellKey(x, y))) continue;
      const p = cellCenter(x, y);
      if (isPointWalkable(probe, p.x, p.y, clearance)) out.push([x, y]);
    }
  }
  return out;
}

function findSpawnCandidates(probe: MainMapData): Cell[] {
  const w = probe.width;
  const h = probe.height;
  const targets: readonly Cell[] = [
    [3, 3],
    [w - 4, 3],
    [3, h - 4],
    [w - 4, h - 4],
    [Math.floor(w / 2), 3],
    [Math.floor(w / 2), h - 4],
    [3, Math.floor(h / 2)],
    [w - 4, Math.floor(h / 2)],
  ];
  const out: Cell[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    let best: Cell | null = null;
    let bestD = Infinity;
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const p = cellCenter(x, y);
        if (!isPointWalkable(probe, p.x, p.y, 15)) continue;
        const key = cellKey(x, y);
        if (seen.has(key)) continue;
        const d = Math.hypot(x - target[0], y - target[1]);
        if (d < bestD) {
          bestD = d;
          best = [x, y];
        }
      }
    }
    if (best !== null) {
      seen.add(cellKeyOf(best));
      out.push(best);
    }
  }
  return out;
}

function lockpickLock(): LockSpec {
  return { kind: 'lockpick', itemId: 'lockpick', channelMs: 2400, noiseRadius: 220 };
}

function lockFor(kind: LockKind): LockSpec {
  if (kind === 'amber') return { kind: 'keycard', itemId: 'keycard_amber' };
  if (kind === 'cobalt') return { kind: 'keycard', itemId: 'keycard_cobalt' };
  return lockpickLock();
}

function doorLabel(bp: RaidBlueprint, kind: LockKind, index: number): string {
  const kindName = kind === 'amber' ? '琥珀门禁' : kind === 'cobalt' ? '钴蓝门禁' : '撬锁铁门';
  return `${bp.doorPrefix}·${kindName} ${String.fromCharCode(65 + index)}`;
}

function chooseSpawnAndDoors(bp: RaidBlueprint, probe: MainMapData, rand: () => number): SpawnPlan {
  const spawnCandidates = shuffle(findSpawnCandidates(probe), rand);
  const chokepoints = shuffle(findChokepointCells(probe), rand);
  let bestPlan: SpawnPlan | null = null;
  for (const spawn of spawnCandidates) {
    const rAll = reachableFrom(bp.rows, bp.width, bp.height, spawn);
    if (rAll.size < 80) continue;
    const doors: DoorDef[] = [];
    const blocked = new Set<string>();
    let r0 = rAll;
    for (const kind of bp.doorLocks) {
      const wantCount = bp.doorLocks.length;
      const needThis = doors.length < wantCount;
      if (!needThis) break;
      let chosen: Cell | null = null;
      let chosenR0: Set<string> | null = null;
      for (const c of chokepoints) {
        const key = cellKeyOf(c);
        if (blocked.has(key)) continue;
        if (cellDistancePx(c, spawn) < 96) continue;
        if (doors.some((d) => Math.hypot(d.cx - c[0], d.cy - c[1]) < 3)) continue;
        if (!r0.has(key)) continue;
        const trialBlocked = new Set(blocked);
        trialBlocked.add(key);
        const trialR0 = reachableFrom(bp.rows, bp.width, bp.height, spawn, trialBlocked);
        if (trialR0.size < Math.max(70, Math.floor(rAll.size * 0.22))) continue;
        let farClear = 0;
        for (const k of trialR0) {
          const parts = k.split(',');
          const cx = Number(parts[0]);
          const cy = Number(parts[1]);
          const cc: Cell = [cx, cy];
          if (cellDistancePx(cc, spawn) <= 200) continue;
          const p = cellCenter(cx, cy);
          if (isPointWalkable(probe, p.x, p.y, 14)) {
            farClear += 1;
            if (farClear >= 14) break;
          }
        }
        if (farClear < 14) continue;
        chosen = c;
        chosenR0 = trialR0;
        break;
      }
      if (chosen === null || chosenR0 === null) break;
      const key = cellKeyOf(chosen);
      blocked.add(key);
      r0 = chosenR0;
      doors.push({
        id: `door_${bp.id}_${doors.length + 1}`,
        cx: chosen[0],
        cy: chosen[1],
        label: doorLabel(bp, kind, doors.length),
        lock: lockFor(kind),
      });
    }
    const plan: SpawnPlan = { spawn, doors, blocked, r0, rAll };
    if (doors.length >= bp.doorLocks.length) return plan;
    if (bestPlan === null || doors.length > bestPlan.doors.length) bestPlan = plan;
  }
  if (bestPlan !== null) return bestPlan;
  const fallback: Cell = [3, 3];
  const rAll = reachableFrom(bp.rows, bp.width, bp.height, fallback);
  return { spawn: fallback, doors: [], blocked: new Set(), r0: rAll, rAll };
}

function takeCell(
  pool: readonly Cell[],
  used: Cell[],
  spawn: Cell,
  minSpawn: number,
  spacing: number,
): Cell | null {
  for (const c of pool) {
    if (used.some((u) => u[0] === c[0] && u[1] === c[1])) continue;
    if (cellDistancePx(c, spawn) < minSpawn) continue;
    if (used.some((u) => cellDistancePx(u, c) < spacing)) continue;
    used.push(c);
    return c;
  }
  return null;
}

function tierTable(kind: ContainerKind, tier: number): LootTableId {
  if (tier <= 1) return kind;
  const candidate = `${kind}_t${tier}`;
  return (isLootTableId(candidate) ? candidate : kind) as LootTableId;
}

function selectContainers(
  bp: RaidBlueprint,
  probe: MainMapData,
  plan: SpawnPlan,
  rand: () => number,
): { containers: ContainerDef[]; usedCells: Cell[] } {
  const r0Cells = shuffle(scanClear(probe, plan.r0, 14), rand);
  const rAllCells = shuffle(
    scanClear(probe, plan.rAll, 14).filter((c) => !plan.blocked.has(cellKeyOf(c))),
    rand,
  );
  const used: Cell[] = [];
  const plans: PlannedContainer[] = [];
  const tier = MAP_CATALOG.find((m) => m.id === bp.id)?.lootTier ?? 1;

  // 1. Guaranteed unlocked starter crate near the spawn point.
  const near = r0Cells.filter((c) => {
    const d = cellDistancePx(c, plan.spawn);
    return d >= 64 && d <= 260;
  });
  const firstCell = takeCell(near.length > 0 ? near : r0Cells, used, plan.spawn, 64, 64);
  if (firstCell === null) throw new Error(`${bp.id}: cannot place starter crate`);
  plans.push({ cell: firstCell, kind: 'crate', lootTableId: tierTable('crate', tier) });

  // 2. Keycard caches (must be reachable before any door is opened).
  for (const card of bp.keycards) {
    const cell = takeCell(r0Cells, used, plan.spawn, 96, 64);
    if (cell === null) throw new Error(`${bp.id}: cannot place ${card} keycache`);
    plans.push({
      cell,
      kind: 'cabinet',
      lootTableId: card === 'amber' ? 'keycache_amber' : 'keycache_cobalt',
      label: card === 'amber' ? '琥珀门禁缓存柜' : '钴蓝门禁缓存柜',
    });
  }

  // 3. Locked reward boxes: keycard -> safe, lockpick -> cabinet.
  for (const lockKind of bp.containerLocks) {
    const cell = takeCell(r0Cells, used, plan.spawn, 128, 64);
    if (cell === null) throw new Error(`${bp.id}: cannot place locked container`);
    if (lockKind === 'lockpick') {
      plans.push({
        cell,
        kind: 'cabinet',
        lootTableId: tierTable('cabinet', tier),
        lock: lockpickLock(),
        label: '撬锁军械箱',
      });
    } else {
      plans.push({
        cell,
        kind: 'safe',
        lootTableId: tierTable('safe', tier),
        lock: lockFor(lockKind),
        label: lockKind === 'amber' ? '琥珀门禁军械箱' : '钴蓝门禁军械箱',
      });
    }
  }

  // 4. Fill remaining slots with unlocked containers (all reachable with doors open).
  const fillers: ContainerKind[] = [];
  for (const kind of ['crate', 'cabinet', 'safe'] as const) {
    const count = bp.unlockedMix[kind];
    for (let i = 0; i < count; i += 1) fillers.push(kind);
  }
  const shuffledFillers = shuffle(fillers, rand);
  for (const kind of shuffledFillers) {
    // Prefer the all-reachable pool (risk/reward behind doors); fall back to R0.
    const cell =
      takeCell(rAllCells, used, plan.spawn, 96, 64) ?? takeCell(r0Cells, used, plan.spawn, 96, 64);
    if (cell === null) throw new Error(`${bp.id}: cannot place unlocked ${kind}`);
    plans.push({ cell, kind, lootTableId: tierTable(kind, tier) });
  }
  if (plans.length !== bp.containerCount) {
    throw new Error(`${bp.id}: container plan ${plans.length} != ${bp.containerCount}`);
  }

  const containers: ContainerDef[] = plans.map((p, i) => ({
    id: `c_${bp.id}_${String(i + 1).padStart(2, '0')}`,
    kind: p.kind,
    x: cellCenter(p.cell[0], p.cell[1]).x,
    y: cellCenter(p.cell[0], p.cell[1]).y,
    lootTableId: p.lootTableId,
    channelMs: INTERACTION.containerHold[p.kind],
    ...(p.lock === undefined ? {} : { lock: p.lock }),
    ...(p.label === undefined ? {} : { label: p.label }),
  }));
  return { containers, usedCells: used };
}

function enemyKindList(mix: Readonly<Partial<Record<EnemyKind, number>>>): EnemyKind[] {
  const out: EnemyKind[] = [];
  for (const kind of ['scavenger', 'raider', 'guard', 'sentinel', 'elite'] as const) {
    const count = mix[kind] ?? 0;
    for (let i = 0; i < count; i += 1) out.push(kind);
  }
  return out;
}

function selectEnemies(
  bp: RaidBlueprint,
  probe: MainMapData,
  plan: SpawnPlan,
  avoid: readonly Cell[],
  rand: () => number,
): EnemySpawn[] {
  const r0Clear = shuffle(scanClear(probe, plan.r0, 13), rand);
  const kinds = shuffle(enemyKindList(bp.enemyMix), rand);
  const placed: Cell[] = [];
  const out: EnemySpawn[] = [];
  for (let i = 0; i < kinds.length; i += 1) {
    const kind = kinds[i];
    if (kind === undefined) continue;
    const def = ENEMY_DEFS[kind];
    let chosen: Cell | null = null;
    for (const c of r0Clear) {
      if (cellDistancePx(c, plan.spawn) < 480) continue;
      if (placed.some((p) => cellDistancePx(p, c) < 88)) continue;
      if (avoid.some((a) => cellDistancePx(a, c) < 44)) continue;
      const p = cellCenter(c[0], c[1]);
      if (!isPointWalkable(probe, p.x, p.y, Math.max(14, def.radius + 2))) continue;
      chosen = c;
      break;
    }
    if (chosen === null) throw new Error(`${bp.id}: cannot place enemy ${kind}`);
    placed.push(chosen);
    const anchor = cellCenter(chosen[0], chosen[1]);
    const patrol: Point[] = [anchor];
    for (const c of r0Clear) {
      if (patrol.length >= 3) break;
      if (chosen[0] === c[0] && chosen[1] === c[1]) continue;
      const d = cellDistancePx(chosen, c);
      if (d < 64 || d > 280) continue;
      if (placed.some((p) => cellDistancePx(p, c) < 40)) continue;
      const p = cellCenter(c[0], c[1]);
      if (!isPointWalkable(probe, p.x, p.y, Math.max(14, def.radius + 2))) continue;
      if (patrol.some((pt) => Math.hypot(pt.x - p.x, pt.y - p.y) < 48)) continue;
      patrol.push(p);
    }
    out.push({
      id: `e_${bp.id}_${String(i + 1).padStart(2, '0')}`,
      kind,
      x: anchor.x,
      y: anchor.y,
      patrolPoints: patrol,
    });
  }
  return out;
}

function pickExtractCells(
  bp: RaidBlueprint,
  probe: MainMapData,
  plan: SpawnPlan,
  rand: () => number,
): Cell[] {
  const w = bp.width;
  const h = bp.height;
  const targets: readonly Cell[] = [
    [3, 3],
    [w - 4, 3],
    [3, h - 4],
    [w - 4, h - 4],
    [Math.floor(w / 2), 3],
    [Math.floor(w / 2), h - 4],
    [3, Math.floor(h / 2)],
    [w - 4, Math.floor(h / 2)],
  ];
  const ordered = shuffle(targets, rand);
  const out: Cell[] = [];
  const used = new Set<string>();
  const clearR0 = scanClear(probe, plan.r0, 14);
  for (const target of ordered) {
    if (out.length >= bp.extractCount) break;
    let best: Cell | null = null;
    let bestD = Infinity;
    for (const c of clearR0) {
      const key = cellKeyOf(c);
      if (used.has(key)) continue;
      if (cellDistancePx(c, plan.spawn) <= 200) continue;
      if (out.some((e) => cellDistancePx(e, c) < 80)) continue;
      const d = Math.hypot(c[0] - target[0], c[1] - target[1]);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best !== null) {
      used.add(cellKeyOf(best));
      out.push(best);
    }
  }
  // Fill any shortfall with reachable, far-from-spawn cells.
  if (out.length < bp.extractCount) {
    const rest = clearR0
      .filter((c) => !used.has(cellKeyOf(c)) && cellDistancePx(c, plan.spawn) > 240)
      .sort((a, b) => cellDistancePx(b, plan.spawn) - cellDistancePx(a, plan.spawn));
    for (const c of rest) {
      if (out.length >= bp.extractCount) break;
      if (out.some((e) => cellDistancePx(e, c) < 64)) continue;
      used.add(cellKeyOf(c));
      out.push(c);
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public builder
// ─────────────────────────────────────────────────────────────────────────────

export function buildRaidMap(mapId: string, seed: string | number): MainMapData {
  const entry = MAP_CATALOG.find((m) => m.id === mapId) ?? MAP_CATALOG[0];
  if (entry === undefined) throw new Error('No raid maps configured');
  const bp = BLUEPRINTS[entry.id];
  const probe = probeFor(bp);
  const rand = makeRng(`${String(seed)}:${entry.id}`);
  const plan = chooseSpawnAndDoors(bp, probe, rand);
  const { containers, usedCells } = selectContainers(bp, probe, plan, rand);
  const enemySpawns = selectEnemies(bp, probe, plan, usedCells, rand);
  const extractCells = pickExtractCells(bp, probe, plan, rand);
  if (extractCells.length < 4)
    throw new Error(`${bp.id}: only ${extractCells.length} extract candidates`);
  const extracts: ExtractDef[] = extractCells.map((c, i) => {
    const p = cellCenter(c[0], c[1]);
    return {
      id: `ex_${bp.id}_${i + 1}`,
      name: bp.extractNames[i] ?? `撤离点 ${i + 1}`,
      x: p.x,
      y: p.y,
      radius: RAID.extractRadius,
    };
  });
  const sp = cellCenter(plan.spawn[0], plan.spawn[1]);
  return {
    width: bp.width,
    height: bp.height,
    tileSize: TILE,
    rows: bp.rows,
    playerSpawn: sp,
    zones: bp.zones,
    containers,
    enemySpawns,
    extracts,
    mapId: bp.id,
    name: entry.name,
    difficulty: entry.difficulty,
    lootTier: entry.lootTier,
    doors: plan.doors,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Validator (v1.1 maps can be smaller / more dynamic than MAIN_MAP)
// ─────────────────────────────────────────────────────────────────────────────

export function validateRaidMap(map: MainMapData): string[] {
  const errors: string[] = [];
  const entry = MAP_CATALOG.find((m) => m.id === map.mapId);
  if (entry === undefined) {
    errors.push(`unknown mapId ${String(map.mapId)}`);
  } else if (entry.width !== map.width || entry.height !== map.height) {
    errors.push(
      `catalog size mismatch: ${entry.width}x${entry.height} vs ${map.width}x${map.height}`,
    );
  }
  if (map.tileSize !== TILE) errors.push(`tileSize must be ${TILE}`);
  if (!Array.isArray(map.rows) || map.rows.length !== map.height) {
    errors.push(`rows length ${map.rows?.length ?? 0} != height ${map.height}`);
  }
  let wall = 0;
  let walk = 0;
  let stone = 0;
  let metal = 0;
  let total = 0;
  for (let y = 0; y < map.height; y += 1) {
    const row = map.rows[y] ?? '';
    if (row.length !== map.width) errors.push(`row ${y} length ${row.length} != ${map.width}`);
    for (let x = 0; x < map.width; x += 1) {
      const ch = row.charAt(x);
      total += 1;
      if (ch === '#') {
        wall += 1;
        stone += 1;
      } else if (ch === '%') {
        wall += 1;
        metal += 1;
      } else if (isWalkableTile(ch)) walk += 1;
      else errors.push(`unknown tile char ${JSON.stringify(ch)} at ${x},${y}`);
    }
  }
  if (total > 0) {
    const wallRatio = wall / total;
    if (wallRatio < 0.05 || wallRatio > 0.65)
      errors.push(`poor wall ratio ${wallRatio.toFixed(3)}`);
    if (walk / total < 0.35) errors.push(`too little walkable area ${(walk / total).toFixed(3)}`);
  }
  if (stone === 0 || metal === 0) errors.push('map needs both stone # and metal % walls');
  if (!Array.isArray(map.zones) || map.zones.length < 3) errors.push('need at least 3 zones');
  const zIds = new Set<string>();
  for (const z of map.zones) {
    if (zIds.has(z.id)) errors.push(`duplicate zone id ${z.id}`);
    zIds.add(z.id);
    if (z.rect.width <= 0 || z.rect.height <= 0) errors.push(`zone ${z.id}: bad rect`);
  }

  const spawnCell: Cell = [
    Math.floor(map.playerSpawn.x / TILE),
    Math.floor(map.playerSpawn.y / TILE),
  ];
  if (!Number.isFinite(map.playerSpawn.x) || !Number.isFinite(map.playerSpawn.y)) {
    errors.push('playerSpawn is not finite');
  } else if (!isPointWalkable(map, map.playerSpawn.x, map.playerSpawn.y, 11)) {
    errors.push('playerSpawn is blocked');
  }
  const rAll = reachableFrom(map.rows, map.width, map.height, spawnCell);
  const doors = map.doors ?? [];
  const blocked = new Set<string>();
  const doorIds = new Set<string>();
  const doorCellMap = new Map<string, DoorDef>();
  for (const d of doors) {
    if (doorIds.has(d.id)) errors.push(`duplicate door id ${d.id}`);
    doorIds.add(d.id);
    const key = cellKey(d.cx, d.cy);
    if (!isWalkableTile(tileOfRows(map.rows, d.cx, d.cy)))
      errors.push(`door ${d.id} on non-walkable cell`);
    if (!rAll.has(key)) errors.push(`door ${d.id} not reachable`);
    const p = cellCenter(d.cx, d.cy);
    if (!isPointWalkable(map, p.x, p.y, 11)) errors.push(`door ${d.id} lacks clearance`);
    if (blocked.has(key)) errors.push(`door ${d.id} shares cell with another door`);
    blocked.add(key);
    doorCellMap.set(key, d);
    if (d.lock.kind === 'lockpick') {
      if (d.lock.channelMs <= 0) errors.push(`door ${d.id}: lockpick channelMs must be > 0`);
      if (d.lock.noiseRadius <= 0) errors.push(`door ${d.id}: lockpick noise must be > 0`);
    } else if (d.lock.kind === 'keycard') {
      if (d.lock.itemId !== 'keycard_amber' && d.lock.itemId !== 'keycard_cobalt') {
        errors.push(
          `door ${d.id}: invalid keycard ${String((d.lock as { itemId?: unknown }).itemId)}`,
        );
      }
    }
  }
  const r0 = reachableFrom(map.rows, map.width, map.height, spawnCell, blocked);
  if (r0.size < 30) errors.push(`R0 region too small (${r0.size} cells)`);
  if (doors.length === 0) errors.push('map has no lockable doors');

  if (!Array.isArray(map.containers) || map.containers.length < 12) {
    errors.push(`need at least 12 containers (got ${map.containers?.length ?? 0})`);
  }
  const cIds = new Set<string>();
  const cCells = new Set<string>();
  const keycacheAvailable = new Set<string>();
  const requiredCards = new Set<string>();
  let unlockedNearSpawn = false;
  let lockpickBox = false;
  for (const c of map.containers) {
    if (cIds.has(c.id)) errors.push(`duplicate container id ${c.id}`);
    cIds.add(c.id);
    if (!isLootTableId(c.lootTableId))
      errors.push(`container ${c.id}: unknown loot table ${String(c.lootTableId)}`);
    if (c.kind !== 'crate' && c.kind !== 'cabinet' && c.kind !== 'safe') {
      errors.push(`container ${c.id}: bad kind ${String(c.kind)}`);
      continue;
    }
    if (c.channelMs !== INTERACTION.containerHold[c.kind])
      errors.push(`container ${c.id}: wrong channelMs`);
    const p = { x: c.x, y: c.y };
    const cell: Cell = [Math.floor(c.x / TILE), Math.floor(c.y / TILE)];
    const key = cellKeyOf(cell);
    if (cCells.has(key)) errors.push(`container ${c.id}: overlaps another container`);
    cCells.add(key);
    if (blocked.has(key)) errors.push(`container ${c.id}: overlaps a door`);
    if (!isPointWalkable(map, p.x, p.y, 10)) errors.push(`container ${c.id}: not walkable`);
    if (!rAll.has(key)) errors.push(`container ${c.id}: unreachable from spawn`);
    if (c.lock !== undefined) {
      if (c.lock.kind === 'keycard') {
        requiredCards.add(c.lock.itemId);
        if (c.lock.itemId !== 'keycard_amber' && c.lock.itemId !== 'keycard_cobalt') {
          errors.push(`container ${c.id}: bad keycard id`);
        }
      } else {
        if (c.lock.channelMs <= 0 || c.lock.noiseRadius <= 0) {
          errors.push(`container ${c.id}: invalid lockpick lock fields`);
        }
        lockpickBox = true;
      }
    } else if (c.lootTableId === 'keycache_amber' || c.lootTableId === 'keycache_cobalt') {
      if (r0.has(key)) keycacheAvailable.add(c.lootTableId);
    } else if (c.lootTableId === 'crate' || c.lootTableId.startsWith('crate_t')) {
      const d = Math.hypot(c.x - map.playerSpawn.x, c.y - map.playerSpawn.y);
      if (d >= 60 && d <= 280) unlockedNearSpawn = true;
    }
  }
  for (const d of doors) {
    if (d.lock.kind === 'keycard') requiredCards.add(d.lock.itemId);
  }
  for (const card of requiredCards) {
    const tableId = card === 'keycard_amber' ? 'keycache_amber' : 'keycache_cobalt';
    if (!keycacheAvailable.has(tableId)) {
      errors.push(`map requires ${card} but no accessible ${tableId} exists`);
    }
  }
  if (!unlockedNearSpawn) errors.push('no unlocked crate near spawn');
  if (map.difficulty !== undefined && map.difficulty >= 2 && !lockpickBox) {
    errors.push('difficulty >=2 maps need a lockpick-locked reward box');
  }

  if (!Array.isArray(map.enemySpawns) || map.enemySpawns.length === 0) {
    errors.push('no enemy spawns');
  } else if (map.enemySpawns.length > 14) {
    errors.push(`too many enemies (${map.enemySpawns.length} > 14)`);
  }
  const eIds = new Set<string>();
  let elites = 0;
  for (const e of map.enemySpawns) {
    if (eIds.has(e.id)) errors.push(`duplicate enemy id ${e.id}`);
    eIds.add(e.id);
    if (!isEnemyKind(e.kind)) {
      errors.push(`enemy ${e.id}: bad kind ${String(e.kind)}`);
      continue;
    }
    if (e.kind === 'elite') elites += 1;
    const def = ENEMY_DEFS[e.kind];
    const cell: Cell = [Math.floor(e.x / TILE), Math.floor(e.y / TILE)];
    const key = cellKeyOf(cell);
    if (blocked.has(key)) errors.push(`enemy ${e.id}: on door`);
    if (!isPointWalkable(map, e.x, e.y, def.radius)) errors.push(`enemy ${e.id}: not walkable`);
    if (!r0.has(key)) errors.push(`enemy ${e.id}: not reachable in R0`);
    if (Math.hypot(e.x - map.playerSpawn.x, e.y - map.playerSpawn.y) <= 450) {
      errors.push(`enemy ${e.id}: too close to spawn`);
    }
    if (e.patrolPoints.length < 1) errors.push(`enemy ${e.id}: no patrol points`);
    for (const pp of e.patrolPoints) {
      const pc: Cell = [Math.floor(pp.x / TILE), Math.floor(pp.y / TILE)];
      if (!isPointWalkable(map, pp.x, pp.y, def.radius))
        errors.push(`enemy ${e.id}: patrol not walkable`);
      if (!r0.has(cellKeyOf(pc))) errors.push(`enemy ${e.id}: patrol outside R0`);
    }
  }
  if (elites > 2) errors.push(`too many elites (${elites})`);
  if (map.mapId === 'camp_mist' && elites > 0) errors.push('camp_mist must not have elites');
  if (map.mapId === 'sky_hub' && elites < 2) errors.push('sky_hub needs 2 elites');
  if (map.mapId && ['old_town', 'pump_station'].includes(map.mapId) && elites < 1) {
    errors.push(`${map.mapId} needs at least 1 elite`);
  }

  if (!Array.isArray(map.extracts) || map.extracts.length < 4) {
    errors.push(`need at least 4 extract candidates (got ${map.extracts?.length ?? 0})`);
  }
  const exIds = new Set<string>();
  const exNames = new Set<string>();
  for (const ex of map.extracts) {
    if (exIds.has(ex.id)) errors.push(`duplicate extract id ${ex.id}`);
    exIds.add(ex.id);
    if (exNames.has(ex.name)) errors.push(`duplicate extract name ${ex.name}`);
    exNames.add(ex.name);
    const cell: Cell = [Math.floor(ex.x / TILE), Math.floor(ex.y / TILE)];
    const key = cellKeyOf(cell);
    if (blocked.has(key)) errors.push(`extract ${ex.id}: on door`);
    if (!isPointWalkable(map, ex.x, ex.y, 13)) errors.push(`extract ${ex.id}: not walkable`);
    if (!r0.has(key)) errors.push(`extract ${ex.id}: not reachable in R0`);
    if (Math.hypot(ex.x - map.playerSpawn.x, ex.y - map.playerSpawn.y) <= 180) {
      errors.push(`extract ${ex.id}: too close to spawn`);
    }
    if (ex.radius < 32) errors.push(`extract ${ex.id}: radius too small`);
  }
  return errors;
}

export function assertRaidMapValid(map: MainMapData): void {
  const errors = validateRaidMap(map);
  if (errors.length > 0) {
    throw new Error(`Invalid raid map ${String(map.mapId)}:\n- ${errors.join('\n- ')}`);
  }
}

/** Build + validate helper used by tests and tooling. */
export function buildValidatedRaidMap(mapId: string, seed: string | number): MainMapData {
  const map = buildRaidMap(mapId, seed);
  assertRaidMapValid(map);
  return map;
}
