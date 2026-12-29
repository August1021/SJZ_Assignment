import { AI } from '../data/balance';

/** Integer grid-cell coordinate (top-left cell origin). */
export interface Point {
  x: number;
  y: number;
}

export interface GridNav {
  width: number;
  height: number;
  /** Row-major length width*height; true = wall/impassable. */
  blocked: boolean[];
}

export function createNavGrid(
  width: number,
  height: number,
  blocked?: readonly boolean[] | ((x: number, y: number) => boolean),
): GridNav {
  const w = Number.isFinite(width) ? Math.max(0, Math.floor(width)) : 0;
  const h = Number.isFinite(height) ? Math.max(0, Math.floor(height)) : 0;
  const cells = Array.from({ length: w * h }, () => false);
  if (typeof blocked === 'function') {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        cells[y * w + x] = Boolean(blocked(x, y));
      }
    }
  } else if (blocked !== undefined) {
    for (let i = 0; i < cells.length && i < blocked.length; i += 1) {
      cells[i] = Boolean(blocked[i]);
    }
  }
  return { width: w, height: h, blocked: cells };
}

export function inBounds(nav: GridNav, x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < nav.width &&
    y < nav.height
  );
}

/** Out-of-bounds cells count as blocked. */
export function isBlockedCell(nav: GridNav, x: number, y: number): boolean {
  if (!inBounds(nav, x, y)) return true;
  return nav.blocked[y * nav.width + x] ?? false;
}

const SQRT2 = Math.SQRT2;

const DIRS: readonly { dx: number; dy: number; cost: number }[] = [
  { dx: 1, dy: 0, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: SQRT2 },
  { dx: 1, dy: -1, cost: SQRT2 },
  { dx: -1, dy: 1, cost: SQRT2 },
  { dx: -1, dy: -1, cost: SQRT2 },
];

interface HeapEntry {
  idx: number;
  f: number;
  seq: number;
}

/** Minimal deterministic binary min-heap for A*. */
class OpenHeap {
  private items: HeapEntry[] = [];
  private nextSeq = 0;

  get size(): number {
    return this.items.length;
  }

  push(idx: number, f: number): void {
    const entry: HeapEntry = { idx, f, seq: this.nextSeq };
    this.nextSeq += 1;
    const items = this.items;
    items.push(entry);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const p = items[parent];
      if (p === undefined || !this.less(entry, p)) break;
      items[i] = p;
      i = parent;
    }
    items[i] = entry;
  }

  pop(): HeapEntry | undefined {
    const items = this.items;
    const top = items[0];
    if (top === undefined) return undefined;
    const last = items.pop();
    if (items.length > 0 && last !== undefined) {
      const n = items.length;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        if (l >= n) break;
        const r = l + 1;
        let child = l;
        const left = items[l];
        const right = items[r];
        if (left !== undefined && right !== undefined && this.less(right, left)) child = r;
        const childItem = items[child];
        if (childItem === undefined || !this.less(childItem, last)) break;
        items[i] = childItem;
        i = child;
      }
      items[i] = last;
    }
    return top;
  }

  private less(a: HeapEntry, b: HeapEntry): boolean {
    if (a.f !== b.f) return a.f < b.f;
    return a.seq < b.seq;
  }
}

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
}

/**
 * 8-directional A* path between integer grid cells, including start and goal.
 * - Never cuts diagonally through wall corners (both orthogonal neighbours of a
 *   diagonal step must be open).
 * - Returns `null` when start/goal is out of bounds, blocked, unreachable, or the
 *   node expansion budget `maxNodes` (default AI.maxPathNodes) is exhausted.
 *   Callers that want to path to an adjacent walkable cell of a blocked goal
 *   should pick that neighbour before calling findPath.
 * - Returns `[start]` when start equals goal.
 */
export function findPath(
  nav: GridNav,
  start: Point,
  goal: Point,
  maxNodes: number = AI.maxPathNodes,
): Point[] | null {
  if (!inBounds(nav, start.x, start.y) || !inBounds(nav, goal.x, goal.y)) return null;
  if (isBlockedCell(nav, start.x, start.y) || isBlockedCell(nav, goal.x, goal.y)) return null;

  const budget = Number.isFinite(maxNodes) && maxNodes > 0 ? Math.floor(maxNodes) : AI.maxPathNodes;
  const width = nav.width;
  const total = width * nav.height;
  const startIdx = start.y * width + start.x;
  const goalIdx = goal.y * width + goal.x;

  if (startIdx === goalIdx) return [{ x: start.x, y: start.y }];

  const gScore = new Float64Array(total).fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);

  gScore[startIdx] = 0;
  const heap = new OpenHeap();
  heap.push(startIdx, octileHeuristic(start.x, start.y, goal.x, goal.y));

  let expanded = 0;

  while (heap.size > 0) {
    const current = heap.pop();
    if (current === undefined) break;
    const curIdx = current.idx;
    if (closed[curIdx] === 1) continue;
    if (curIdx === goalIdx) {
      const path: Point[] = [];
      let trace = goalIdx;
      while (trace !== -1) {
        const tx = trace % width;
        const ty = Math.floor(trace / width);
        path.push({ x: tx, y: ty });
        trace = cameFrom[trace] ?? -1;
      }
      path.reverse();
      return path;
    }

    if (expanded >= budget) return null;
    expanded += 1;
    closed[curIdx] = 1;

    const cx = curIdx % width;
    const cy = Math.floor(curIdx / width);
    const curG = gScore[curIdx] ?? Number.POSITIVE_INFINITY;

    for (const dir of DIRS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (isBlockedCell(nav, nx, ny)) continue;
      if (dir.dx !== 0 && dir.dy !== 0) {
        if (isBlockedCell(nav, cx + dir.dx, cy) || isBlockedCell(nav, cx, cy + dir.dy)) {
          continue;
        }
      }
      const nIdx = ny * width + nx;
      if (closed[nIdx] === 1) continue;
      const tentativeG = curG + dir.cost;
      if (tentativeG < (gScore[nIdx] ?? Number.POSITIVE_INFINITY)) {
        cameFrom[nIdx] = curIdx;
        gScore[nIdx] = tentativeG;
        heap.push(nIdx, tentativeG + octileHeuristic(nx, ny, goal.x, goal.y));
      }
    }
  }

  return null;
}

/**
 * Bresenham line of grid cells from `from` to `to` inclusive (rounded to ints).
 */
export function lineCells(from: Point, to: Point): Point[] {
  const x0 = Math.round(from.x);
  const y0 = Math.round(from.y);
  const x1 = Math.round(to.x);
  const y1 = Math.round(to.y);

  const cells: Point[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;

  for (;;) {
    cells.push({ x, y });
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return cells;
}

/**
 * Line-of-sight check along cell centres. Any blocked or out-of-bounds cell on
 * the integer stepped line blocks sight. Diagonal steps additionally check the
 * side-adjacent cells so vision cannot slip through diagonal wall seams.
 */
export function hasLineOfSight(nav: GridNav, from: Point, to: Point): boolean {
  const cells = lineCells(from, to);
  for (let i = 0; i < cells.length; i += 1) {
    const c = cells[i];
    if (c === undefined) continue;
    if (isBlockedCell(nav, c.x, c.y)) return false;
    if (i > 0) {
      const prev = cells[i - 1];
      if (prev !== undefined && prev.x !== c.x && prev.y !== c.y) {
        if (isBlockedCell(nav, prev.x, c.y) && isBlockedCell(nav, c.x, prev.y)) {
          return false;
        }
      }
    }
  }
  return true;
}
