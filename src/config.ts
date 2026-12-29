/**
 * SJZ — M0 平台底座共享常量与纯函数。
 *
 * 本文件刻意不 import Phaser / DOM / Node API，可以直接在 Node + Vitest 中测试。
 * 规则：所有坐标以「格」为单位；像素坐标 = 格坐标 * TILE_SIZE + 半格。
 */

/** 一个方块格的边长（px）。M0 场景与后续美术共用 32px 网格。 */
export const TILE_SIZE = 32;
/** M0 棋盘列数。 */
export const GRID_COLS = 30;
/** M0 棋盘行数。 */
export const GRID_ROWS = 20;
/** 棋盘像素宽（960，与 GAME_WIDTH 一致）。 */
export const BOARD_WIDTH = GRID_COLS * TILE_SIZE;
/** 棋盘像素高（640，与 GAME_HEIGHT 一致）。 */
export const BOARD_HEIGHT = GRID_ROWS * TILE_SIZE;
/** Phaser 逻辑分辨率宽。 */
export const GAME_WIDTH = BOARD_WIDTH;
/** Phaser 逻辑分辨率高。 */
export const GAME_HEIGHT = BOARD_HEIGHT;

/** M0 窗口标题（开发期只使用项目代号 SJZ）。 */
export const GAME_TITLE = 'SJZ · M0 方块启动场景';
/** package.json 同步的版本号，仅用于页面页脚展示。 */
export const GAME_VERSION = '1.1.0';

/** 美术/UI 共用基准色板（数值形式，供 Phaser Graphics 使用）。 */
export const PALETTE = {
  abyss: 0x0b0e13,
  ground: 0x1c222c,
  wall: 0x2e3846,
  mid: 0x4a5568,
  highlight: 0x8a96a8,
  text: 0xe8edf4,
  danger: 0xe2453c,
  player: 0x2fc4ff,
  loot: 0xf2b233,
  heal: 0x3fbf7f,
  rare: 0xa46bf5,
} as const;

/** 把 0xRRGGBB 数值转成 `#rrggbb` 字符串（用于 Phaser Text / CSS）。 */
export function cssColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** 网格坐标（列、行，均从 0 开始）。 */
export interface GridPoint {
  readonly col: number;
  readonly row: number;
}

/** 四方向名称。 */
export const DIRECTIONS = ['up', 'left', 'down', 'right'] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** 每个方向对应的网格增量。 */
export const DIRECTION_VECTORS: Readonly<Record<Direction, GridPoint>> = {
  up: { col: 0, row: -1 },
  left: { col: -1, row: 0 },
  down: { col: 0, row: 1 },
  right: { col: 1, row: 0 },
};

/** 不可通行格的类型：墙、场景道具（木箱/灌木）或越界。 */
export type BlockingKind = 'wall' | 'prop';
export type MoveBlockedBy = BlockingKind | 'out-of-bounds' | null;

interface TileMetaShape {
  readonly label: string;
  readonly walkable: boolean;
  readonly blocking: BlockingKind | null;
  readonly texture: string;
}

/**
 * M0 地图图例。
 * `#` 墙、`,` 石板地、`.` 草地、`~` 土路、`c` 木箱、`b` 灌木、`*` 补给信标（可通行）、`P` 玩家出生点。
 */
export const TILE_META = {
  '#': { label: '墙体', walkable: false, blocking: 'wall', texture: 'wall' },
  ',': { label: '石板地', walkable: true, blocking: null, texture: 'floor' },
  '.': { label: '草地', walkable: true, blocking: null, texture: 'grass' },
  '~': { label: '土路', walkable: true, blocking: null, texture: 'dirt' },
  c: { label: '木箱', walkable: false, blocking: 'prop', texture: 'crate' },
  b: { label: '灌木', walkable: false, blocking: 'prop', texture: 'bush' },
  '*': { label: '补给信标', walkable: true, blocking: null, texture: 'beacon' },
  P: { label: '玩家出生点', walkable: true, blocking: null, texture: 'floor' },
} as const satisfies Record<string, TileMetaShape>;

export type TileCode = keyof typeof TILE_META;

/**
 * M0 启动场景地图（30 列 × 20 行，每个字符一格）。
 * 手工设计：草地外场 + 中央石砌院落（四处门洞）+ 土路 + 木箱/灌木掩体 + 一个可通行信标。
 */
export const M0_MAP: readonly string[] = [
  '##############################',
  '#............................#',
  '#....b......b.....b......b...#',
  '#..b...################......#',
  '#......#,,,,,,,,,,,,,,#.b....#',
  '#...b..#,cc,,,,,,,,cc,#......#',
  '#......#,c,,#,,,,,,c,,,...b..#',
  '#......#,,,,#,,,,,**,,,......#',
  '#~~~~~~,,,,,#,,,,,**,,#......#',
  '#~~~~~~,,,,,,,,,,,,####......#',
  '#......#,,,,,,P~,,,#,,#......#',
  '#......#,c,,,,~~,,,,c,#......#',
  '#.b....#,,,,,,~~,,,,,,#..b...#',
  '#......#######,,#######......#',
  '#...b.........~~.............#',
  '#.............~~...........b.#',
  '#.......b.....~~.....b.......#',
  '#~~~~~~~~~~~~~~~~~~~~~~~~~~~~#',
  '#.............~~.............#',
  '##############################',
];

/** 地图校验错误列表；空数组表示通过。 */
export function validateM0Map(grid: readonly string[] = M0_MAP): string[] {
  const errors: string[] = [];
  if (grid.length !== GRID_ROWS) {
    errors.push(`地图行数应为 ${GRID_ROWS}，实际 ${grid.length}`);
  }
  let starts = 0;
  let walls = 0;
  let floors = 0;
  for (let row = 0; row < grid.length; row += 1) {
    const line = grid[row] ?? '';
    if (line.length !== GRID_COLS) {
      errors.push(`第 ${row} 行长度应为 ${GRID_COLS}，实际 ${line.length}`);
    }
    for (let col = 0; col < line.length; col += 1) {
      const char = line.charAt(col);
      if (!isTileCode(char)) {
        errors.push(`(${col},${row}) 是未知字符 "${char}"`);
        continue;
      }
      if (char === 'P') starts += 1;
      if (char === '#') walls += 1;
      if (char === ',' || char === 'P') floors += 1;
    }
  }
  if (starts !== 1) errors.push(`应有且仅有 1 个出生点 P，实际 ${starts} 个`);
  if (walls === 0) errors.push('地图至少需要一格墙体 #');
  if (floors === 0) errors.push('地图至少需要一格石板地');
  return errors;
}

/** 校验失败时抛错；供场景启动前快速失败。 */
export function assertValidM0Map(grid: readonly string[] = M0_MAP): void {
  const errors = validateM0Map(grid);
  if (errors.length > 0) {
    throw new Error(`M0 地图配置无效：\n- ${errors.join('\n- ')}`);
  }
}

/** 判断字符串是否是合法的地图图例字符。 */
export function isTileCode(value: string): value is TileCode {
  return Object.prototype.hasOwnProperty.call(TILE_META, value);
}

/** 查询某一格的图例字符；越界返回 null。 */
export function tileAt(
  col: number,
  row: number,
  grid: readonly string[] = M0_MAP,
): TileCode | null {
  if (col < 0 || row < 0 || col >= GRID_COLS || row >= GRID_ROWS) return null;
  const line = grid[row];
  if (line === undefined) return null;
  const char = line.charAt(col);
  return isTileCode(char) ? char : null;
}

/** 某一格是否可通行（越界、墙、道具均不可）。 */
export function isWalkable(col: number, row: number, grid: readonly string[] = M0_MAP): boolean {
  const tile = tileAt(col, row, grid);
  return tile !== null && TILE_META[tile].walkable;
}

/** 从地图中查找唯一的玩家出生点；缺失时抛错。 */
export function findPlayerStart(grid: readonly string[] = M0_MAP): GridPoint {
  for (let row = 0; row < grid.length; row += 1) {
    const line = grid[row] ?? '';
    for (let col = 0; col < line.length; col += 1) {
      if (line.charAt(col) === 'P') return { col, row };
    }
  }
  throw new Error('M0_MAP 缺少玩家出生点标记 P');
}

/** 缓存的出生点（已验证地图后的只读结果）。 */
export const M0_PLAYER_START: GridPoint = Object.freeze(findPlayerStart());

/** 一次尝试移动的结果；被阻挡时 `to` 仍等于 `from`。 */
export interface MoveResult {
  readonly moved: boolean;
  readonly from: GridPoint;
  readonly to: GridPoint;
  readonly direction: Direction;
  readonly blockedBy: MoveBlockedBy;
}

/** 纯函数：尝试从 `from` 向 `direction` 走一格，返回新状态而不修改入参。 */
export function tryMovePlayer(
  from: GridPoint,
  direction: Direction,
  grid: readonly string[] = M0_MAP,
): MoveResult {
  const vector = DIRECTION_VECTORS[direction];
  const target: GridPoint = { col: from.col + vector.col, row: from.row + vector.row };
  const tile = tileAt(target.col, target.row, grid);
  if (tile === null) {
    return { moved: false, from, to: from, direction, blockedBy: 'out-of-bounds' };
  }
  const blocking = TILE_META[tile].blocking;
  if (blocking !== null) {
    return { moved: false, from, to: from, direction, blockedBy: blocking };
  }
  return { moved: true, from, to: target, direction, blockedBy: null };
}

/** 格坐标 → 该格中心像素坐标。 */
export function gridToWorld(point: GridPoint): { x: number; y: number } {
  return {
    x: point.col * TILE_SIZE + TILE_SIZE / 2,
    y: point.row * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** 像素坐标 → 所在格坐标。 */
export function worldToGrid(x: number, y: number): GridPoint {
  return { col: Math.floor(x / TILE_SIZE), row: Math.floor(y / TILE_SIZE) };
}

/** 坐标的短文本形式，如 `14,10`；用于 HUD 与测试。 */
export function formatGridPoint(point: GridPoint): string {
  return `${point.col},${point.row}`;
}

/** 步数补零显示，如 `007`。 */
export function formatSteps(steps: number): string {
  return Math.max(0, Math.floor(steps)).toString().padStart(3, '0');
}

/** 单个方块移动的补间时长（ms）；配合 update 循环形成连续移动手感。 */
export const M0_STEP_DURATION_MS = 105;

/** 性能与对象池预算（后续里程碑引用，M0 即锁定常量避免漂移）。 */
export const PERFORMANCE_BUDGET = {
  targetFps: 60,
  frameP95Ms: 16.7,
  verticalSliceFrameP95Ms: 20,
  firstLoadGzipKb: 1536,
  maxBullets: 200,
  maxEnemies: 20,
  maxParticles: 500,
  maxTileTextures: 16,
} as const;

/** M0 场景对外的只读探针快照（供 QA / 离线 smoke 断言，不影响游戏逻辑）。 */
export interface M0Snapshot {
  readonly ready: boolean;
  readonly scene: string;
  readonly tileSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly start: GridPoint;
  readonly player: {
    readonly col: number;
    readonly row: number;
    readonly x: number;
    readonly y: number;
    readonly steps: number;
    readonly lastDirection: Direction | null;
    /** 是否正在播放 105ms 的逐格移动补间（QA 可据此等待位移完成再断言像素坐标）。 */
    readonly moving: boolean;
  };
}

/** 挂在 `window.__SJZ_M0__` 上的只读探针接口。 */
export interface M0Probe {
  readonly version: number;
  snapshot(): M0Snapshot;
}

/** `window` 上暴露 M0 探针的键名。 */
export const M0_PROBE_GLOBAL = '__SJZ_M0__' as const;
