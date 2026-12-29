/**
 * Handcrafted main raid map (72 x 48 cells, 32 px grid -> 2304 x 1536 px).
 *
 * Pure data + pure geometry helpers: no Phaser, DOM, or core/simulation imports.
 * Terrain legend:
 *   '.' grass (walkable)     '~' dirt road (walkable)
 *   ',' stone floor          '=' metal floor (walkable)
 *   '#' stone wall (blocks movement / bullets / LOS)
 *   '%' metal wall (blocks movement / bullets / LOS)
 * Out-of-bounds cells are always treated as stone walls.
 */

import { INTERACTION, PLAYER, RAID, TILE } from './balance';
import { ENEMY_DEFS, isEnemyKind, type EnemyKind } from './enemies';
import type { LootTableId } from './lootTables';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle in world pixels (x, y = top-left). */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type TileChar = '.' | '~' | ',' | '#' | '%' | '=';

export type ContainerKind = 'crate' | 'cabinet' | 'safe';

export type KeycardId = 'keycard_amber' | 'keycard_cobalt';

export type LockSpec =
  | { readonly kind: 'keycard'; readonly itemId: KeycardId }
  | {
      readonly kind: 'lockpick';
      readonly itemId: 'lockpick';
      readonly channelMs: number;
      readonly noiseRadius: number;
    };

export interface DoorDef {
  readonly id: string;
  /** 1x1 world cell whose centre is the door; must be a statically walkable floor cell. */
  readonly cx: number;
  readonly cy: number;
  readonly label: string;
  readonly lock: LockSpec;
}

export interface ContainerDef {
  readonly id: string;
  readonly kind: ContainerKind;
  /** World pixel center X. */
  readonly x: number;
  /** World pixel center Y. */
  readonly y: number;
  readonly lootTableId: LootTableId;
  readonly channelMs: number;
  /** Optional presentation label override (v1.1 keycache / armory boxes). */
  readonly label?: string;
  /** v1.1: a locked container must be unlocked before the search channel can start. */
  readonly lock?: LockSpec;
}

export interface EnemySpawn {
  readonly id: string;
  readonly kind: EnemyKind;
  /** World pixel center X. */
  readonly x: number;
  /** World pixel center Y. */
  readonly y: number;
  readonly patrolPoints: readonly Point[];
}

export interface ExtractDef {
  readonly id: string;
  readonly name: string;
  /** World pixel center X. */
  readonly x: number;
  /** World pixel center Y. */
  readonly y: number;
  readonly radius: number;
}

export interface ZoneInfo {
  readonly id: string;
  readonly name: string;
  /** Zone bounds in world pixels. */
  readonly rect: Rect;
  readonly threat: 'low' | 'medium' | 'high';
  readonly description: string;
}

export interface MainMapData {
  readonly width: number;
  readonly height: number;
  readonly tileSize: number;
  readonly rows: readonly string[];
  readonly playerSpawn: Point;
  readonly zones: readonly ZoneInfo[];
  readonly containers: readonly ContainerDef[];
  readonly enemySpawns: readonly EnemySpawn[];
  readonly extracts: readonly ExtractDef[];
  /** v1.1 optional metadata; absent means legacy MAIN_MAP behavior. */
  readonly mapId?: string;
  readonly name?: string;
  readonly difficulty?: number;
  readonly lootTier?: number;
  /** v1.1 dynamic 1x1 doors on otherwise walkable cells. */
  readonly doors?: readonly DoorDef[];
}

export interface TileMeta {
  readonly label: string;
  readonly textureKey: string;
  readonly walkable: boolean;
  readonly blocksBullets: boolean;
  readonly blocksSight: boolean;
}

export const TILE_META: Readonly<Record<TileChar, TileMeta>> = {
  '.': {
    label: '草地',
    textureKey: 'tile_grass',
    walkable: true,
    blocksBullets: false,
    blocksSight: false,
  },
  '~': {
    label: '土路',
    textureKey: 'tile_dirt',
    walkable: true,
    blocksBullets: false,
    blocksSight: false,
  },
  ',': {
    label: '石地板',
    textureKey: 'tile_stone',
    walkable: true,
    blocksBullets: false,
    blocksSight: false,
  },
  '=': {
    label: '金属地板',
    textureKey: 'tile_metal',
    walkable: true,
    blocksBullets: false,
    blocksSight: false,
  },
  '#': {
    label: '石墙',
    textureKey: 'wall_stone',
    walkable: false,
    blocksBullets: true,
    blocksSight: true,
  },
  '%': {
    label: '金属墙',
    textureKey: 'wall_metal',
    walkable: false,
    blocksBullets: true,
    blocksSight: true,
  },
};

export const TILE_CHARS: readonly TileChar[] = ['.', '~', ',', '=', '#', '%'];

/** Presentation metadata for world containers (matches src/gfx catalog keys). */
export const CONTAINER_META: Readonly<
  Record<ContainerKind, { label: string; textureKey: string; openTextureKey: string }>
> = {
  crate: { label: '木箱', textureKey: 'crate_wood', openTextureKey: 'crate_wood_open' },
  cabinet: { label: '工具柜', textureKey: 'cabinet_tool', openTextureKey: 'cabinet_tool_open' },
  safe: { label: '保险箱', textureKey: 'safe', openTextureKey: 'safe_open' },
};

export function isWallTile(ch: string): boolean {
  return ch === '#' || ch === '%';
}

export function isWalkableTile(ch: string): boolean {
  return ch === '.' || ch === '~' || ch === ',' || ch === '=';
}

export function pointToCell(x: number, y: number): Point {
  return { x: Math.floor(x / TILE), y: Math.floor(y / TILE) };
}

export function cellCenter(cx: number, cy: number): Point {
  return { x: cx * TILE + TILE / 2, y: cy * TILE + TILE / 2 };
}

export function cellKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

/** Tile at cell coordinates; out-of-bounds or non-integer coordinates read as stone wall. */
export function tileAt(worldCol: number, worldRow: number, map: MainMapData = MAIN_MAP): TileChar {
  if (
    !Number.isInteger(worldCol) ||
    !Number.isInteger(worldRow) ||
    worldCol < 0 ||
    worldRow < 0 ||
    worldCol >= map.width ||
    worldRow >= map.height
  ) {
    return '#';
  }
  const row = map.rows[worldRow];
  if (row === undefined) return '#';
  const ch = row.charAt(worldCol);
  return ch !== '' && ch in TILE_META ? (ch as TileChar) : '#';
}

/** True when a world pixel position lies inside a wall tile or outside the map. */
export function isBlockedAt(map: MainMapData, px: number, py: number): boolean {
  if (!Number.isFinite(px) || !Number.isFinite(py)) return true;
  const col = Math.floor(px / map.tileSize);
  const row = Math.floor(py / map.tileSize);
  if (col < 0 || row < 0 || col >= map.width || row >= map.height) return true;
  const rawRow = map.rows[row];
  const ch = rawRow === undefined ? '#' : rawRow.charAt(col);
  return !isWalkableTile(ch);
}

/** Circle-vs-tile check: true when a circle of `radius` at (px, py) touches no wall and stays in bounds. */
export function isPointWalkable(map: MainMapData, px: number, py: number, radius = 0): boolean {
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(radius)) return false;
  const r = Math.max(0, radius);
  const ts = map.tileSize;
  const worldW = map.width * ts;
  const worldH = map.height * ts;
  if (px - r < 0 || py - r < 0 || px + r > worldW || py + r > worldH) return false;
  if (r === 0) return !isBlockedAt(map, px, py);

  const x0 = Math.max(0, Math.floor((px - r) / ts));
  const x1 = Math.min(map.width - 1, Math.floor((px + r) / ts));
  const y0 = Math.max(0, Math.floor((py - r) / ts));
  const y1 = Math.min(map.height - 1, Math.floor((py + r) / ts));

  for (let cy = y0; cy <= y1; cy++) {
    const rawRow = map.rows[cy];
    for (let cx = x0; cx <= x1; cx++) {
      const ch = rawRow === undefined ? '#' : rawRow.charAt(cx);
      if (isWalkableTile(ch)) continue;
      // Closest point on the tile AABB to the circle center.
      const left = cx * ts;
      const top = cy * ts;
      const nx = Math.max(left, Math.min(px, left + ts));
      const ny = Math.max(top, Math.min(py, top + ts));
      if ((px - nx) * (px - nx) + (py - ny) * (py - ny) < r * r) return false;
    }
  }
  return true;
}

/**
 * 4-directional BFS over walkable cells. Returns a Set of `cellKey(col, row)` strings.
 * Defaults to starting from the player spawn cell.
 */
export function computeReachableCellSet(
  map: MainMapData,
  start: Point = pointToCell(map.playerSpawn.x, map.playerSpawn.y),
): Set<string> {
  const result = new Set<string>();
  const w = map.width;
  const h = map.height;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) return result;
  if (
    isBlockedAt(
      map,
      start.x * map.tileSize + map.tileSize / 2,
      start.y * map.tileSize + map.tileSize / 2,
    )
  ) {
    return result;
  }

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const startIndex = start.y * w + start.x;
  visited[startIndex] = 1;
  queue[tail++] = startIndex;
  result.add(cellKey(start.x, start.y));

  while (head < tail) {
    const current = queue[head++];
    if (current === undefined) break;
    const cx = current % w;
    const cy = Math.floor(current / w);
    const neighbors = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ] as const;
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (visited[ni] === 1) continue;
      const rowStr = map.rows[ny];
      const ch = rowStr === undefined ? '#' : rowStr.charAt(nx);
      if (!isWalkableTile(ch)) continue;
      visited[ni] = 1;
      queue[tail++] = ni;
      result.add(cellKey(nx, ny));
    }
  }
  return result;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Minimum distance from player spawn for an extract to count as a "far" extract (~40% map width). */
export function farExtractThreshold(map: MainMapData): number {
  return map.width * map.tileSize * 0.4;
}

function shuffleInPlace<T>(items: T[], next: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const a = items[i] as T;
    const b = items[j] as T;
    items[i] = b;
    items[j] = a;
  }
  return items;
}

/**
 * Pick 2-3 distinct active extract ids.
 * `rngOrRandom` may be a `() => number` callback returning [0, 1) values or a finite sequence of
 * such values (cycled if shorter than needed). Defaults to Math.random.
 * Always includes at least one extract far from the player spawn when one exists.
 */
export function pickActiveExtractIds(
  map: MainMapData,
  rngOrRandom?: (() => number) | readonly number[],
): string[] {
  let rawNext: () => number;
  if (typeof rngOrRandom === 'function') {
    rawNext = rngOrRandom;
  } else if (Array.isArray(rngOrRandom) && rngOrRandom.length > 0) {
    let cursor = 0;
    const seq = rngOrRandom as readonly number[];
    rawNext = () => {
      const value = seq[cursor % seq.length];
      cursor += 1;
      return value ?? 0;
    };
  } else {
    rawNext = Math.random;
  }
  const nextUnit = (): number => {
    const v = rawNext();
    if (!Number.isFinite(v)) return 0;
    return v - Math.floor(v);
  };

  if (map.extracts.length === 0) return [];
  const wanted = nextUnit() < 0.5 ? 2 : 3;
  const targetCount = Math.min(wanted, map.extracts.length);
  const threshold = farExtractThreshold(map);
  const far = map.extracts.filter((e) => distance(e, map.playerSpawn) >= threshold);
  const pool = shuffleInPlace([...map.extracts], nextUnit);
  const selected: ExtractDef[] = [];
  const usedIds = new Set<string>();

  const firstFar = shuffleInPlace([...far], nextUnit)[0];
  if (firstFar !== undefined) {
    selected.push(firstFar);
    usedIds.add(firstFar.id);
  }
  for (const candidate of pool) {
    if (selected.length >= targetCount) break;
    if (usedIds.has(candidate.id)) continue;
    usedIds.add(candidate.id);
    selected.push(candidate);
  }
  return selected.map((e) => e.id);
}

function hashSeed(seed: string | number): number {
  const text = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Seeded, core/rng-independent convenience wrapper around `pickActiveExtractIds`. */
export function chooseActiveExtracts(
  seed: string | number,
  map: MainMapData = MAIN_MAP,
): ExtractDef[] {
  let state = hashSeed(seed) || 0x9e3779b9;
  const rng = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ids = new Set(pickActiveExtractIds(map, rng));
  return map.extracts.filter((e) => ids.has(e.id));
}

const MAP_WIDTH = 72;
const MAP_HEIGHT = 48;

// Hand-authored 72x48 terrain grid (west grass ruins -> central stone city -> east metal compound).
const MAIN_MAP_ROWS: readonly string[] = [
  '########################################################################',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~,,,,,,,,,,,~~,,,,,,,,,,,,,~~~~~~~~~~~~~~~~~~~~~#',
  '#....~~.................,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,%%%%%%%%==%%%%%%%%%~~#',
  '#....~~...#######......#,,########,~~,##########,,%=================%~~#',
  '#....~~...#,,,,,#...##.#,,#,,,,,,#,~~,#,,,,,,,,#,,%=%%%%%====%%%%%%%%~~#',
  '#..##~~...,,,,,,#......#,,#,,,,,,#,~~,#,##,,,,,#,,%=%===%====%=====%%~~#',
  '#..#.~~...#,,,,,#......#,,##,,#,,,,~~,#,##,,,,,#,,%=%%%=%====%==%%=%%~~#',
  '#....~~...#,,,,,#.......,,#,,,,,,#,~~,,,,,,,,,,,,,%=%===%====%=====%%~~#',
  '#....~~...###,###.......,,#,,,,,,#,~~,#,,,,,##,#,,%=%==============%%~~#',
  '#....~~................#,,#,,,,,,#,~~,#,,,,,##,#,,==%===%====%=====%=~~#',
  '#....~~.........######.#,,###,####,~~,#,,,,,,,,#,,==%===%====%=====%=~~#',
  '#....~~.#.......#,,,,#.#,,,,,,,,,,,~~,###,,#####,,%=%===%====%=====%%~~#',
  '#....~~.#.......,,,,,#.#,,,,,,,,,,,~~,,,,,,,,,,,,,%=%%=%%====%%%=%%%%~~#',
  '#....~~.........#,,,,#.#,,,,,,,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#....~~.........#,,,,#.#,#####,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#....~~.........###,##.#,#,,,#,,,,#~~#,,,,,,,,,,,,%=================%~~#',
  '#.##.~~....##..........#,##,##,,,,#~~#,,,,,,,,,,,,%=================%~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~===================~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~===================~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#....~~................#,,,,,,,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#....~~..............###,,,,,,,,,,#~~#,,,,,,,,,,,,%=========%%%==%%%%~~#',
  '#....~~......###,###...#,,###,#####~~#####,,####,,%=%%=%%===%======%%~~#',
  '#....~~......#,,,,,#...#,,#,,,,,,#,~~,#,,,,,,,,#,,%=%===%===%======%%~~#',
  '#....~~......#,,,,,,...#,,#,,,,,,#,~~,#,,,,,,,,#,,%=%===%===%=%=%%=%%~~#',
  '#....~~......#,,,,,#...#,,#,,,,,,#,~~,#,,,,,,,,#,,%=%===%===%=%==%=%%~~#',
  '#....~~......#######...#,,##,,##,,,~~,#,,##,,,,#,,%=%===%=====%==%=%%~~#',
  '#....~~.#...............,,#,,,,,,#,~~,,,,##,,,,,,,==%%%=====%=%%%%=%=~~#',
  '#....~~.................,,#,,,,,,#,~~,#,,,,,##,#,,==%%%=%===%======%=~~#',
  '#....~~....###,####....#,,#,,,,,,#,~~,#,,,,,,,,#,,%=%===%===%======%%~~#',
  '#....~~....#,,,,,,#....#,,#,,,,,,#,~~,#,,,,,,,,#,,%=%===%===%======%%~~#',
  '#..##~~....#,,,,,,#....#,,###,####,~~,#,,,,,,,,#,,%=%%%%%===%%%=%%%%%~~#',
  '#....~~..###,,,,,,,..###,,,,,,,,,,,~~,#####,####,,%=================%~~#',
  '#....~~....#,,,,,,#....#,,,,,,,,,,,~~,,,,,,,,,,,,,%=================%~~#',
  '#....~~....#,,,,,,#....#,,##,###,,,~~,,,###,###,,,%=================%~~#',
  '#....~~....########....#,,#,,,,#,,,~~,,,#,,,,,#,,,%%%%%%%%==%%%%%%%%%~~#',
  '#....~~................#,,######,,,~~,,,#######,,,...................~~#',
  '#~~~~~~~~~~~~~~~~~~~~~~~,,,,,,,,,,,~~,,,,,,,,,,,,,~~~~~~~~~~~~~~~~~~~~~#',
  '#....~~.................,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '#....~~.................,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '#....~~.................,,,,,,,,,,,~~,,,,,,,,,,,,,...................~~#',
  '########################################################################',
];

function container(id: string, kind: ContainerKind, cx: number, cy: number): ContainerDef {
  const p = cellCenter(cx, cy);
  return {
    id,
    kind,
    x: p.x,
    y: p.y,
    lootTableId: kind,
    channelMs: INTERACTION.containerHold[kind],
  };
}

function enemy(
  id: string,
  kind: EnemyKind,
  cx: number,
  cy: number,
  patrolCells: readonly (readonly [number, number])[],
): EnemySpawn {
  const p = cellCenter(cx, cy);
  return {
    id,
    kind,
    x: p.x,
    y: p.y,
    patrolPoints: patrolCells.map(([px, py]) => cellCenter(px, py)),
  };
}

function extract(id: string, name: string, cx: number, cy: number): ExtractDef {
  const p = cellCenter(cx, cy);
  return { id, name, x: p.x, y: p.y, radius: RAID.extractRadius };
}

const WEST_WIDTH_PX = 24 * TILE;
const CENTRAL_END_PX = 50 * TILE;

export const MAIN_MAP: MainMapData = {
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
  tileSize: TILE,
  rows: MAIN_MAP_ROWS,
  playerSpawn: cellCenter(6, 24),
  zones: [
    {
      id: 'zone_west_wilds',
      name: '西侧外围野区',
      rect: { x: 0, y: 0, width: WEST_WIDTH_PX, height: MAP_HEIGHT * TILE },
      threat: 'low',
      description: '草地、土路与石砌废墟，游荡者出没，以木箱为主。',
    },
    {
      id: 'zone_central_blocks',
      name: '中部建筑群',
      rect: {
        x: WEST_WIDTH_PX,
        y: 0,
        width: CENTRAL_END_PX - WEST_WIDTH_PX,
        height: MAP_HEIGHT * TILE,
      },
      threat: 'medium',
      description: '石地板街区、兵营、仓库与商场走廊，守卫驻守，工具柜与少量保险箱。',
    },
    {
      id: 'zone_east_core',
      name: '东侧核心区',
      rect: {
        x: CENTRAL_END_PX,
        y: 0,
        width: MAP_WIDTH * TILE - CENTRAL_END_PX,
        height: MAP_HEIGHT * TILE,
      },
      threat: 'high',
      description: '金属围墙与高门、核心金库与反应厅，精英巡逻，保险箱密集。',
    },
  ],
  containers: [
    // 西侧外围：6 个木箱，分散在废墟屋内与土路节点
    container('c_w_1', 'crate', 12, 9),
    container('c_w_2', 'crate', 15, 38),
    container('c_w_3', 'crate', 18, 16),
    container('c_w_4', 'crate', 15, 30),
    container('c_w_5', 'crate', 9, 6),
    container('c_w_6', 'crate', 16, 43),
    // 中部建筑群：5 个工具柜 + 1 个保险箱
    container('c_c_1', 'cabinet', 28, 9),
    container('c_c_2', 'cabinet', 43, 11),
    container('c_c_3', 'cabinet', 28, 30),
    container('c_c_4', 'cabinet', 45, 30),
    container('c_c_5', 'cabinet', 27, 19),
    container('c_c_safe', 'safe', 46, 9),
    // 东侧核心区：4 个保险箱（含金库内库）+ 2 个工具柜
    container('c_e_safe1', 'safe', 53, 12),
    container('c_e_safe2', 'safe', 66, 12),
    container('c_e_safe3', 'safe', 63, 32),
    container('c_e_safe4', 'safe', 55, 31),
    container('c_e_cab1', 'cabinet', 55, 14),
    container('c_e_cab2', 'cabinet', 65, 35),
  ],
  enemySpawns: [
    enemy('e_r_1', 'raider', 19, 12, [
      [19, 12],
      [18, 9],
      [14, 14],
    ]),
    enemy('e_r_2', 'raider', 15, 37, [
      [15, 37],
      [12, 39],
      [17, 37],
    ]),
    enemy('e_r_3', 'raider', 21, 21, [
      [21, 21],
      [19, 22],
      [22, 25],
    ]),
    enemy('e_r_4', 'raider', 30, 21, [
      [30, 21],
      [35, 22],
      [31, 26],
    ]),
    enemy('e_r_5', 'raider', 32, 43, [
      [32, 43],
      [26, 44],
      [36, 44],
    ]),
    enemy('e_g_1', 'guard', 31, 11, [
      [31, 11],
      [27, 12],
      [31, 13],
    ]),
    enemy('e_g_2', 'guard', 43, 19, [
      [43, 19],
      [38, 22],
      [46, 22],
    ]),
    enemy('e_g_3', 'guard', 41, 34, [
      [41, 34],
      [45, 35],
      [39, 30],
    ]),
    enemy('e_g_4', 'guard', 55, 20, [
      [55, 20],
      [53, 23],
      [57, 24],
    ]),
    enemy('e_g_5', 'guard', 64, 20, [
      [64, 20],
      [61, 23],
      [66, 23],
    ]),
    enemy('e_e_1', 'elite', 63, 12, [
      [63, 12],
      [66, 14],
      [62, 14],
    ]),
    enemy('e_e_2', 'elite', 64, 29, [
      [64, 29],
      [66, 34],
      [61, 30],
    ]),
  ],
  extracts: [
    extract('extract_nw', '西北林缘撤离点', 4, 4),
    extract('extract_ne', '东北高墙撤离点', 67, 4),
    extract('extract_sw', '西南河道撤离点', 4, 43),
    extract('extract_se', '东南货运撤离点', 67, 43),
  ],
};

/** Fresh copy for callers that want to mutate map rows in tests/tools without touching MAIN_MAP. */
export function createMainMap(): MainMapData {
  return {
    ...MAIN_MAP,
    rows: [...MAIN_MAP.rows],
    playerSpawn: { ...MAIN_MAP.playerSpawn },
    zones: MAIN_MAP.zones.map((z) => ({ ...z, rect: { ...z.rect } })),
    containers: MAIN_MAP.containers.map((c) => ({ ...c })),
    enemySpawns: MAIN_MAP.enemySpawns.map((e) => ({
      ...e,
      patrolPoints: e.patrolPoints.map((p) => ({ ...p })),
    })),
    extracts: MAIN_MAP.extracts.map((e) => ({ ...e })),
    ...(MAIN_MAP.doors === undefined ? {} : { doors: MAIN_MAP.doors.map((d) => ({ ...d })) }),
  };
}

function checkUniqueIds(ids: readonly string[], label: string, errors: string[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || id.trim() === '') {
      errors.push(`${label}: empty or non-string id`);
    } else if (seen.has(id)) {
      errors.push(`${label}: duplicate id "${id}"`);
    } else {
      seen.add(id);
    }
  }
}

function isPointInWorld(map: MainMapData, p: Point): boolean {
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    p.x >= 0 &&
    p.y >= 0 &&
    p.x < map.width * map.tileSize &&
    p.y < map.height * map.tileSize
  );
}

/**
 * Structural + geometric + BFS reachability validator. Returns [] when valid.
 * Never throws on malformed input; collects human-readable error strings.
 */
export function validateMainMap(map: MainMapData): string[] {
  const errors: string[] = [];
  const w = map.width;
  const h = map.height;

  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 8 || h < 8) {
    errors.push(`Invalid map dimensions: ${String(w)}x${String(h)}`);
    return errors;
  }
  if (map.tileSize !== TILE || !Number.isInteger(map.tileSize) || map.tileSize <= 0) {
    errors.push(`Invalid tileSize: ${String(map.tileSize)} (expected ${TILE})`);
  }

  // 1. Grid shape and known characters.
  if (!Array.isArray(map.rows) || map.rows.length !== h) {
    errors.push(`rows length ${map.rows?.length} !== height ${h}`);
  }
  let wallCount = 0;
  let walkableCount = 0;
  let totalCells = 0;
  let hasStoneWall = false;
  let hasMetalWall = false;
  const rowCount = Array.isArray(map.rows) ? Math.min(map.rows.length, h) : 0;
  for (let y = 0; y < rowCount; y++) {
    const row = map.rows[y];
    if (typeof row !== 'string') {
      errors.push(`row ${y} is not a string`);
      continue;
    }
    if (row.length !== w) {
      errors.push(`row ${y} width ${row.length} !== ${w}`);
    }
    const checkLen = Math.min(row.length, w);
    for (let x = 0; x < checkLen; x++) {
      const ch = row.charAt(x);
      totalCells += 1;
      if (!(ch in TILE_META)) {
        errors.push(`unknown tile char "${ch}" at (${x}, ${y})`);
      } else if (isWallTile(ch)) {
        wallCount += 1;
        if (ch === '#') hasStoneWall = true;
        if (ch === '%') hasMetalWall = true;
      } else if (isWalkableTile(ch)) {
        walkableCount += 1;
      }
    }
  }
  if (totalCells > 0) {
    const wallRatio = wallCount / totalCells;
    const walkableRatio = walkableCount / totalCells;
    if (wallRatio < 0.08 || wallRatio > 0.42 || walkableRatio < 0.45) {
      errors.push(
        `poor wall distribution: wallRatio=${wallRatio.toFixed(3)}, walkableRatio=${walkableRatio.toFixed(3)}`,
      );
    }
  }
  if (!hasStoneWall || !hasMetalWall) {
    errors.push('missing stone (#) or metal (%) wall structures');
  }

  // 2. Zones.
  const zones: readonly ZoneInfo[] = Array.isArray(map.zones) ? map.zones : [];
  if (!Array.isArray(map.zones) || zones.length < 3) {
    errors.push(`zones must have at least 3 entries (got ${zones.length})`);
  } else {
    checkUniqueIds(
      zones.map((z) => z.id),
      'zones',
      errors,
    );
    const worldW = w * map.tileSize;
    const worldH = h * map.tileSize;
    for (const z of zones) {
      if (typeof z.name !== 'string' || z.name.trim() === '') {
        errors.push(`zone ${z.id}: empty name`);
      }
      const r = z.rect;
      if (
        !r ||
        !Number.isFinite(r.x) ||
        !Number.isFinite(r.y) ||
        !Number.isFinite(r.width) ||
        !Number.isFinite(r.height) ||
        r.width <= 0 ||
        r.height <= 0 ||
        r.x < 0 ||
        r.y < 0 ||
        r.x + r.width > worldW + 0.001 ||
        r.y + r.height > worldH + 0.001
      ) {
        errors.push(`zone ${z.id}: invalid rect`);
      }
    }
  }

  // 3. Player spawn.
  if (!map.playerSpawn || !isPointInWorld(map, map.playerSpawn)) {
    errors.push('playerSpawn is outside world bounds or non-finite');
  } else if (!isPointWalkable(map, map.playerSpawn.x, map.playerSpawn.y, PLAYER.radius)) {
    errors.push('playerSpawn is blocked by a wall or lacks body clearance');
  }

  // 4. BFS reachable set from spawn.
  const reachable =
    map.playerSpawn && isPointInWorld(map, map.playerSpawn)
      ? computeReachableCellSet(map)
      : new Set<string>();
  if (reachable.size === 0) {
    errors.push('playerSpawn has no reachable walkable cells');
  }

  // 5. Containers.
  const containers: readonly ContainerDef[] = Array.isArray(map.containers) ? map.containers : [];
  if (!Array.isArray(map.containers) || containers.length < 16 || containers.length > 20) {
    errors.push(`containers count must be 16..20 (got ${containers.length})`);
  }
  {
    checkUniqueIds(
      containers.map((c) => c.id),
      'containers',
      errors,
    );
    for (const c of containers) {
      if (c.kind !== 'crate' && c.kind !== 'cabinet' && c.kind !== 'safe') {
        errors.push(`container ${c.id}: invalid kind ${String(c.kind)}`);
        continue;
      }
      if (c.lootTableId !== c.kind) {
        errors.push(`container ${c.id}: lootTableId ${c.lootTableId} != kind ${c.kind}`);
      }
      if (c.channelMs !== INTERACTION.containerHold[c.kind]) {
        errors.push(
          `container ${c.id}: channelMs ${c.channelMs} != ${INTERACTION.containerHold[c.kind]}`,
        );
      }
      const p: Point = { x: c.x, y: c.y };
      if (!isPointInWorld(map, p)) {
        errors.push(`container ${c.id}: coordinates out of bounds (${c.x}, ${c.y})`);
        continue;
      }
      const cell = pointToCell(c.x, c.y);
      if (!isPointWalkable(map, c.x, c.y, 10)) {
        errors.push(`container ${c.id}: on wall or tight cell (${cell.x}, ${cell.y})`);
      } else if (!reachable.has(cellKey(cell.x, cell.y))) {
        errors.push(`container ${c.id}: unreachable from playerSpawn by BFS`);
      }
      if (map.playerSpawn && distance(p, map.playerSpawn) < map.tileSize * 1.5) {
        errors.push(`container ${c.id}: placed right on playerSpawn`);
      }
    }
  }

  // 6. Enemy spawns and patrol points.
  const enemies: readonly EnemySpawn[] = Array.isArray(map.enemySpawns) ? map.enemySpawns : [];
  if (!Array.isArray(map.enemySpawns) || enemies.length < 10 || enemies.length > 14) {
    errors.push(`enemySpawns count must be 10..14 (got ${enemies.length})`);
  }
  {
    checkUniqueIds(
      enemies.map((e) => e.id),
      'enemySpawns',
      errors,
    );
    let eliteCount = 0;
    for (const e of enemies) {
      if (!isEnemyKind(e.kind)) {
        errors.push(`enemy ${e.id}: invalid kind ${String(e.kind)}`);
        continue;
      }
      if (e.kind === 'elite') eliteCount += 1;
      const bodyRadius = ENEMY_DEFS[e.kind].radius;
      const p: Point = { x: e.x, y: e.y };
      if (!isPointInWorld(map, p)) {
        errors.push(`enemy ${e.id}: spawn out of bounds`);
        continue;
      }
      const cell = pointToCell(e.x, e.y);
      if (!isPointWalkable(map, e.x, e.y, bodyRadius)) {
        errors.push(
          `enemy ${e.id}: spawn on wall or without body clearance (${cell.x}, ${cell.y})`,
        );
      }
      if (map.playerSpawn && distance(p, map.playerSpawn) <= 450) {
        errors.push(`enemy ${e.id}: spawn within 450px of playerSpawn (unsafe start)`);
      }
      if (!Array.isArray(e.patrolPoints) || e.patrolPoints.length < 1) {
        errors.push(`enemy ${e.id}: needs at least 1 patrol point`);
      } else {
        const fromEnemy = isPointWalkable(map, e.x, e.y, 0)
          ? computeReachableCellSet(map, pointToCell(e.x, e.y))
          : new Set<string>();
        for (let i = 0; i < e.patrolPoints.length; i++) {
          const pp = e.patrolPoints[i];
          if (!pp || !isPointInWorld(map, pp)) {
            errors.push(`enemy ${e.id}: patrol point #${i} out of bounds`);
            continue;
          }
          const pCell = pointToCell(pp.x, pp.y);
          if (!isPointWalkable(map, pp.x, pp.y, bodyRadius)) {
            errors.push(
              `enemy ${e.id}: patrol point #${i} on wall or tight (${pCell.x}, ${pCell.y})`,
            );
          } else if (!fromEnemy.has(cellKey(pCell.x, pCell.y))) {
            errors.push(`enemy ${e.id}: patrol point #${i} unreachable from enemy spawn`);
          }
        }
      }
    }
    if (eliteCount > 2) {
      errors.push(`too many elite enemies (${eliteCount} > 2)`);
    }
  }

  // 7. Extracts.
  const extracts: readonly ExtractDef[] = Array.isArray(map.extracts) ? map.extracts : [];
  if (!Array.isArray(map.extracts) || extracts.length < 4) {
    errors.push(`extracts must have at least 4 candidates (got ${extracts.length})`);
  }
  {
    checkUniqueIds(
      extracts.map((e) => e.id),
      'extracts',
      errors,
    );
    const seenCells = new Set<string>();
    for (const ex of extracts) {
      if (typeof ex.name !== 'string' || ex.name.trim() === '') {
        errors.push(`extract ${ex.id}: empty name`);
      }
      if (!Number.isFinite(ex.radius) || ex.radius < 32) {
        errors.push(`extract ${ex.id}: invalid radius ${String(ex.radius)}`);
      }
      const p: Point = { x: ex.x, y: ex.y };
      if (!isPointInWorld(map, p)) {
        errors.push(`extract ${ex.id}: out of bounds`);
        continue;
      }
      const cell = pointToCell(ex.x, ex.y);
      const key = cellKey(cell.x, cell.y);
      if (seenCells.has(key))
        errors.push(`extract ${ex.id}: shares cell ${key} with another extract`);
      seenCells.add(key);
      if (!isPointWalkable(map, ex.x, ex.y, 12)) {
        errors.push(`extract ${ex.id}: on wall or too close to wall (${cell.x}, ${cell.y})`);
      } else if (!reachable.has(key)) {
        errors.push(`extract ${ex.id}: unreachable from playerSpawn by BFS`);
      }
      if (map.playerSpawn && distance(p, map.playerSpawn) <= 180) {
        errors.push(`extract ${ex.id}: center within 180px of playerSpawn`);
      }
    }
  }

  return errors;
}

export function assertMainMapValid(map: MainMapData = MAIN_MAP): void {
  const errors = validateMainMap(map);
  if (errors.length > 0) {
    throw new Error(`Invalid main map (${errors.length} error(s)):\n- ${errors.join('\n- ')}`);
  }
}

assertMainMapValid(MAIN_MAP);
