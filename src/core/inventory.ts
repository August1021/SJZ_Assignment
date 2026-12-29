/**
 * Grid inventory rules (backpack 6x4, secure box 2x1, stash 12x8, loot 4x4).
 * Pure TypeScript, no Phaser/DOM/time dependencies.
 *
 * Mutation contract (documented per function):
 * - `createGrid` and `cloneGrid` allocate fresh grids and copy every stack.
 * - `placeItem`, `moveItem`, `rotateItemAt`, `removeItem`, `addItemToGrid`,
 *   `splitStack`, `mergeStacks` and `transferItem` mutate the target grid(s) in
 *   place ON SUCCESS and leave them untouched on failure. All mutating helpers
 *   validate first (or operate on a clone and commit), so failures are atomic.
 * - `canPlace`, `getItemAt`, `getItemByUid`, `findPlacement`, `gridValue`,
 *   `gridItemsCount`, `gridStackCount` are read-only.
 */

import { getItemDef, isItemId, itemFootprint, stackValue } from '../data/items';
import type { GridState, ItemStack } from './types';

export { itemFootprint } from '../data/items';

/** Minimal shape accepted by `canPlace` (an `ItemStack` or a plain itemId probe). */
export interface PlaceableItem {
  readonly itemId: string;
  readonly uid?: string;
  readonly x?: number;
  readonly y?: number;
  readonly rotated?: boolean;
  readonly count?: number;
}

export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly rotated: boolean;
}

export type UidMaker = (index: number) => string;

interface Footprint {
  readonly width: number;
  readonly height: number;
}

function safeFootprint(itemId: string, rotated: boolean): Footprint | null {
  if (!isItemId(itemId)) return null;
  return itemFootprint(itemId, rotated);
}

function overlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function hasUid(grid: GridState, uid: string): boolean {
  return grid.items.some((stack) => stack.uid === uid);
}

function resolveUniqueUid(grid: GridState, candidate: string, extraUsed?: Set<string>): string {
  let uid = candidate;
  let suffix = 1;
  while (hasUid(grid, uid) || (extraUsed !== undefined && extraUsed.has(uid))) {
    uid = `${candidate}_${suffix}`;
    suffix += 1;
  }
  extraUsed?.add(uid);
  return uid;
}

/** Allocate a deterministic local UID factory when the caller omits one. */
function buildUidFactory(grid: GridState, uidMaker?: UidMaker): () => string {
  let counter = 0;
  const batchUsed = new Set<string>();
  return () => {
    const index = counter;
    counter += 1;
    let candidate: string;
    if (uidMaker !== undefined) {
      candidate = uidMaker(index);
      if (candidate.length === 0) candidate = `item_${counter}`;
      return resolveUniqueUid(grid, candidate, batchUsed);
    }
    candidate = `item_${counter}`;
    while (hasUid(grid, candidate) || batchUsed.has(candidate)) {
      candidate = `item_${counter + 1}`;
      counter += 1;
    }
    batchUsed.add(candidate);
    return candidate;
  };
}

/** Create a grid of `width` x `height` cells. Optional initial stacks must fit without overlap. */
export function createGrid(width: number, height: number, items?: readonly ItemStack[]): GridState {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError(`createGrid expects positive integer dimensions, got ${width}x${height}`);
  }
  const grid: GridState = { width, height, items: [] };
  if (items !== undefined) {
    for (const item of items) {
      if (!placeItem(grid, item)) {
        throw new Error(
          `createGrid: cannot place initial stack uid=${item.uid} item=${item.itemId} at (${item.x},${item.y})`,
        );
      }
    }
  }
  return grid;
}

/** Deep copy of a grid (new items array and new ItemStack objects). */
export function cloneGrid(grid: GridState): GridState {
  return {
    width: grid.width,
    height: grid.height,
    items: grid.items.map((stack) => ({ ...stack })),
  };
}

/** Stack whose footprint covers cell (x, y), or null when out of bounds / empty. */
export function getItemAt(grid: GridState, x: number, y: number): ItemStack | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return null;
  for (let i = grid.items.length - 1; i >= 0; i -= 1) {
    const stack = grid.items[i];
    if (stack === undefined) continue;
    const fp = safeFootprint(stack.itemId, stack.rotated) ?? { width: 1, height: 1 };
    if (x >= stack.x && x < stack.x + fp.width && y >= stack.y && y < stack.y + fp.height) {
      return stack;
    }
  }
  return null;
}

/** Read-only lookup by unique stack uid. */
export function getItemByUid(grid: GridState, uid: string): ItemStack | null {
  return grid.items.find((stack) => stack.uid === uid) ?? null;
}

/**
 * Check whether `item` can occupy (x, y) with rotation `rotated`.
 * - x/y fall back to `item.x` / `item.y`. If neither pair is complete, checks that
 *   at least one free position exists for `item.itemId`.
 * - Only stacks with `uid !== ignoreUid` block placement. Pass `ignoreUid` when
 *   checking a move/rotation of a stack already in the grid.
 * - Stacks with `count` outside `1..stackMax` are rejected when `count` is given.
 */
export function canPlace(
  grid: GridState,
  item: PlaceableItem,
  x?: number,
  y?: number,
  rotated?: boolean,
  ignoreUid?: string,
): boolean {
  if (!isItemId(item.itemId)) return false;
  const def = getItemDef(item.itemId);
  if (item.count !== undefined) {
    if (!Number.isInteger(item.count) || item.count <= 0 || item.count > def.stackMax) {
      return false;
    }
  }

  const px = x ?? item.x;
  const py = y ?? item.y;
  const rot = def.rotatable && (rotated ?? item.rotated ?? false);

  if (px === undefined || py === undefined) {
    return findPlacement(grid, item.itemId, rot) !== null;
  }
  if (!Number.isInteger(px) || !Number.isInteger(py)) return false;

  const fp = itemFootprint(item.itemId, rot);
  if (px < 0 || py < 0 || px + fp.width > grid.width || py + fp.height > grid.height) {
    return false;
  }

  for (const other of grid.items) {
    if (ignoreUid !== undefined && other.uid === ignoreUid) continue;
    const otherFp = safeFootprint(other.itemId, other.rotated) ?? { width: 1, height: 1 };
    if (overlaps(px, py, fp.width, fp.height, other.x, other.y, otherFp.width, otherFp.height)) {
      return false;
    }
  }
  return true;
}

/**
 * Validate and append a stack at its own (x, y, rotated).
 * Mutates `grid.items` on success and returns true; returns false (no change)
 * when overlapping, out of bounds, or when another stack already uses `item.uid`.
 */
export function placeItem(grid: GridState, item: ItemStack): boolean {
  if (hasUid(grid, item.uid)) return false;
  if (!canPlace(grid, item, item.x, item.y, item.rotated)) return false;
  const def = getItemDef(item.itemId);
  grid.items.push({
    ...item,
    rotated: def.rotatable && item.rotated,
  });
  return true;
}

/** Remove a stack by uid; returns the removed stack or null if absent. Mutates on success. */
export function removeItem(grid: GridState, uid: string): ItemStack | null {
  const index = grid.items.findIndex((stack) => stack.uid === uid);
  if (index < 0) return null;
  const [removed] = grid.items.splice(index, 1);
  return removed ?? null;
}

/**
 * Move an existing stack to (x, y) and optional rotation (defaults to current).
 * Ignores the stack itself for collision. Mutates on success; returns false and
 * leaves position/rotation untouched when invalid.
 */
export function moveItem(
  grid: GridState,
  uid: string,
  x: number,
  y: number,
  rotated?: boolean,
): boolean {
  const stack = getItemByUid(grid, uid);
  if (stack === null) return false;
  const def = getItemDef(stack.itemId);
  const nextRot = def.rotatable && (rotated ?? stack.rotated);
  if (!canPlace(grid, stack, x, y, nextRot, uid)) return false;
  stack.x = x;
  stack.y = y;
  stack.rotated = nextRot;
  return true;
}

/**
 * Rotate a stack at its current top-left position (or set `rotated` explicitly).
 * Non-rotatable definitions return false. If the rotated footprint would go out
 * of bounds or overlap another item, the stack is left unchanged and false is returned.
 */
export function rotateItemAt(grid: GridState, uid: string, rotated?: boolean): boolean {
  const stack = getItemByUid(grid, uid);
  if (stack === null) return false;
  const def = getItemDef(stack.itemId);
  if (!def.rotatable) return false;
  const nextRot = rotated ?? !stack.rotated;
  if (nextRot === stack.rotated) return true;
  if (!canPlace(grid, stack, stack.x, stack.y, nextRot, uid)) return false;
  stack.rotated = nextRot;
  return true;
}

/**
 * First free position scanning top-to-bottom, left-to-right for the requested rotation.
 * Returns normalized `rotated` (false for non-rotatable items) or null when nothing fits.
 */
export function findPlacement(grid: GridState, itemId: string, rotated = false): Placement | null {
  if (!isItemId(itemId)) return null;
  const def = getItemDef(itemId);
  const normRot = def.rotatable && rotated;
  const fp = itemFootprint(itemId, normRot);
  const maxX = grid.width - fp.width;
  const maxY = grid.height - fp.height;

  for (let y = 0; y <= maxY; y += 1) {
    for (let x = 0; x <= maxX; x += 1) {
      if (canPlace(grid, { itemId, x, y, rotated: normRot, count: 1 }, x, y, normRot)) {
        return { x, y, rotated: normRot };
      }
    }
  }
  return null;
}

/**
 * Merge into existing stacks of `itemId` (up to `stackMax`) and then place new
 * stacks in free cells (trying unrotated first, then rotated when rotatable).
 *
 * Mutates `grid` by the amount actually added. Returns the LEFTOVER unit count
 * that could not fit (0 means everything was added). `uidMaker` is called for
 * each new stack created; omitted uids use a deterministic per-call sequence.
 */
export function addItemToGrid(
  grid: GridState,
  itemId: string,
  count: number,
  uidMaker?: UidMaker,
): number {
  const def = getItemDef(itemId); // throws on unknown itemId
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`addItemToGrid expects a non-negative integer count, got ${count}`);
  }
  let remaining = count;
  if (remaining === 0) return 0;

  for (const stack of grid.items) {
    if (remaining === 0) break;
    if (stack.itemId !== itemId) continue;
    const space = def.stackMax - stack.count;
    if (space <= 0) continue;
    const moved = Math.min(space, remaining);
    stack.count += moved;
    remaining -= moved;
  }

  const nextUid = buildUidFactory(grid, uidMaker);
  while (remaining > 0) {
    const pos = findPlacement(grid, itemId, false) ?? findPlacement(grid, itemId, true);
    if (pos === null) break;
    const stackCount = Math.min(def.stackMax, remaining);
    grid.items.push({
      uid: nextUid(),
      itemId,
      x: pos.x,
      y: pos.y,
      rotated: pos.rotated,
      count: stackCount,
    });
    remaining -= stackCount;
  }
  return remaining;
}

/**
 * Split `count` units off an existing stack into a new stack placed in free space.
 * Atomic: returns null (and leaves the original count unchanged) when `count` is
 * not in `1..stack.count - 1` or no free cell can hold the split stack.
 */
export function splitStack(
  grid: GridState,
  uid: string,
  count: number,
  uidMaker?: UidMaker,
): ItemStack | null {
  const stack = getItemByUid(grid, uid);
  if (stack === null) return null;
  if (!Number.isInteger(count) || count <= 0 || count >= stack.count) return null;

  const pos =
    findPlacement(grid, stack.itemId, stack.rotated) ??
    findPlacement(grid, stack.itemId, !stack.rotated);
  if (pos === null) return null;

  const nextUid = buildUidFactory(grid, uidMaker);
  const newStack: ItemStack = {
    uid: nextUid(),
    itemId: stack.itemId,
    x: pos.x,
    y: pos.y,
    rotated: pos.rotated,
    count,
  };
  stack.count -= count;
  grid.items.push(newStack);
  return newStack;
}

/**
 * Merge units from `sourceUid` into an existing stack `targetUid` of the same
 * itemId up to `stackMax`. Empties and removes `sourceUid` if fully merged.
 * Returns the number of units merged (0 when incompatible or full).
 */
export function mergeStacks(grid: GridState, sourceUid: string, targetUid: string): number {
  if (sourceUid === targetUid) return 0;
  const source = getItemByUid(grid, sourceUid);
  const target = getItemByUid(grid, targetUid);
  if (source === null || target === null || source.itemId !== target.itemId) return 0;
  const def = getItemDef(target.itemId);
  const space = def.stackMax - target.count;
  if (space <= 0) return 0;
  const merged = Math.min(space, source.count);
  target.count += merged;
  source.count -= merged;
  if (source.count === 0) removeItem(grid, sourceUid);
  return merged;
}

/**
 * Atomically transfer a WHOLE stack from `from` to `to`.
 * When both x and y are given, tries exact placement at (x, y) first. If that is
 * unavailable (or x/y are omitted), merges into existing stacks of the same itemId
 * and places the remainder in free cells (preserving `uid` on the first new stack).
 * Returns false and touches neither grid if the entire stack cannot fit.
 * Use `addItemToGrid` / `mergeStacks` for partial-quantity moves.
 */
export function transferItem(
  from: GridState,
  to: GridState,
  uid: string,
  x?: number,
  y?: number,
  rotated?: boolean,
): boolean {
  if (from === to) return true;
  const stack = getItemByUid(from, uid);
  if (stack === null) return false;
  const def = getItemDef(stack.itemId);
  const targetRot = def.rotatable && (rotated ?? stack.rotated);

  const work = cloneGrid(to);
  let placedWhole = false;
  if (x !== undefined && y !== undefined) {
    placedWhole = placeItem(work, {
      ...stack,
      x,
      y,
      rotated: targetRot,
    });
  }

  if (!placedWhole) {
    // Merge into existing stacks first, then place remaining units in one or more cells.
    let remaining = stack.count;
    for (const other of work.items) {
      if (remaining === 0) break;
      if (other.itemId !== stack.itemId) continue;
      const space = def.stackMax - other.count;
      if (space <= 0) continue;
      const moved = Math.min(space, remaining);
      other.count += moved;
      remaining -= moved;
    }
    const nextUid = buildUidFactory(work);
    let firstNewStack = true;
    while (remaining > 0) {
      const pos =
        findPlacement(work, stack.itemId, targetRot) ?? findPlacement(work, stack.itemId, false);
      if (pos === null) return false;
      const take = Math.min(def.stackMax, remaining);
      work.items.push({
        uid: firstNewStack ? stack.uid : nextUid(),
        itemId: stack.itemId,
        x: pos.x,
        y: pos.y,
        rotated: pos.rotated,
        count: take,
      });
      firstNewStack = false;
      remaining -= take;
    }
  }

  removeItem(from, uid);
  to.items = work.items;
  return true;
}

/** Sum of base per-unit value * count across all stacks. */
export function gridValue(grid: GridState): number {
  return grid.items.reduce((sum, stack) => sum + stackValue(stack), 0);
}

/** Total item units across all stacks (sum of `count`). */
export function gridItemsCount(grid: GridState): number {
  return grid.items.reduce((sum, stack) => sum + stack.count, 0);
}

/** Number of distinct stacks (occupied slots) in the grid. */
export function gridStackCount(grid: GridState): number {
  return grid.items.length;
}
