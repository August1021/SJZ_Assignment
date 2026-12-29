import { describe, expect, it } from 'vitest';
import { BACKPACK, SECURE } from '../../src/data/balance';
import { getItemDef, itemFootprint } from '../../src/data/items';
import {
  addItemToGrid,
  canPlace,
  cloneGrid,
  createGrid,
  findPlacement,
  getItemAt,
  getItemByUid,
  gridItemsCount,
  gridStackCount,
  gridValue,
  mergeStacks,
  moveItem,
  placeItem,
  removeItem,
  rotateItemAt,
  splitStack,
  transferItem,
} from '../../src/core/inventory';
import type { ItemStack } from '../../src/core/types';

function stack(
  uid: string,
  itemId: string,
  x: number,
  y: number,
  count = 1,
  rotated = false,
): ItemStack {
  return { uid, itemId, x, y, rotated, count };
}

describe('core/inventory: grid creation and cloning', () => {
  it('creates the standard backpack (6x4) and secure box (2x1) sizes', () => {
    const backpack = createGrid(BACKPACK.width, BACKPACK.height);
    expect(backpack.width).toBe(6);
    expect(backpack.height).toBe(4);
    expect(backpack.items).toEqual([]);
    const secure = createGrid(SECURE.width, SECURE.height);
    expect(secure.width).toBe(2);
    expect(secure.height).toBe(1);
  });

  it('rejects invalid dimensions', () => {
    expect(() => createGrid(0, 4)).toThrow(RangeError);
    expect(() => createGrid(6, -1)).toThrow(RangeError);
    expect(() => createGrid(2.5, 2)).toThrow(RangeError);
    expect(() => createGrid(Number.NaN, 2)).toThrow(RangeError);
  });

  it('places valid initial items and rejects overlapping initial items', () => {
    const grid = createGrid(6, 4, [
      stack('r1', 'weapon_rifle', 0, 0),
      stack('a1', 'ammo_pistol', 4, 0, 30),
    ]);
    expect(grid.items).toHaveLength(2);
    expect(getItemAt(grid, 3, 1)?.uid).toBe('r1');
    expect(getItemAt(grid, 4, 0)?.uid).toBe('a1');

    expect(() =>
      createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0), stack('a1', 'ammo_pistol', 3, 1)]),
    ).toThrow(/cannot place initial stack/);
    expect(() => createGrid(6, 4, [stack('r1', 'weapon_rifle', 3, 0)])).toThrow(/cannot place/);
  });

  it('cloneGrid is a deep copy independent from the original', () => {
    const original = createGrid(6, 4, [stack('a1', 'ammo_pistol', 0, 0, 30)]);
    const copy = cloneGrid(original);
    expect(copy).toEqual(original);
    expect(copy).not.toBe(original);
    expect(copy.items).not.toBe(original.items);
    expect(copy.items[0]).not.toBe(original.items[0]);

    copy.items[0]!.count = 5;
    copy.items[0]!.x = 2;
    expect(original.items[0]!.count).toBe(30);
    expect(original.items[0]!.x).toBe(0);
  });
});

describe('core/inventory: getItemAt', () => {
  it('returns the covering stack across all its footprint cells', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 1, 1)]);
    for (let y = 1; y <= 2; y += 1) {
      for (let x = 1; x <= 4; x += 1) {
        expect(getItemAt(grid, x, y)?.uid).toBe('r1');
      }
    }
    expect(getItemAt(grid, 0, 1)).toBeNull();
    expect(getItemAt(grid, 5, 1)).toBeNull();
    expect(getItemAt(grid, 1, 0)).toBeNull();
    expect(getItemAt(grid, 1, 3)).toBeNull();
  });

  it('respects rotation and returns null outside the grid or for non-integer coords', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0, 1, true)]);
    expect(getItemAt(grid, 0, 0)?.uid).toBe('r1');
    expect(getItemAt(grid, 1, 3)?.uid).toBe('r1');
    expect(getItemAt(grid, 2, 0)).toBeNull();
    expect(getItemAt(grid, 0, 4)).toBeNull();
    expect(getItemAt(grid, -1, 0)).toBeNull();
    expect(getItemAt(grid, 0.5, 0)).toBeNull();
    expect(getItemAt(grid, 6, 0)).toBeNull();
    expect(getItemByUid(grid, 'r1')?.itemId).toBe('weapon_rifle');
    expect(getItemByUid(grid, 'nope')).toBeNull();
  });
});

describe('core/inventory: canPlace', () => {
  it('checks exact bounds including the bottom-right edge', () => {
    const grid = createGrid(6, 4);
    // rifle 4x2 at (2,2) ends exactly at (6,4)
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 2, 2)).toBe(true);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 3, 2)).toBe(false);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 2, 3)).toBe(false);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 0, 0)).toBe(true);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, -1, 0)).toBe(false);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 1.5, 0)).toBe(false);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, Number.NaN, 0)).toBe(false);
  });

  it('uses the rotated footprint only for rotatable items', () => {
    const grid = createGrid(2, 4);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 0, 0, false)).toBe(false);
    expect(canPlace(grid, { itemId: 'weapon_rifle' }, 0, 0, true)).toBe(true);
    // 2x2 armor is not rotatable and fits either way
    expect(canPlace(grid, { itemId: 'armor_light' }, 0, 0, true)).toBe(true);
    expect(itemFootprint('weapon_rifle', true)).toEqual({ width: 2, height: 4 });
    expect(itemFootprint('armor_light', true)).toEqual({ width: 2, height: 2 });
  });

  it('rejects overlaps and accepts touching rectangles', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0)]);
    expect(canPlace(grid, { itemId: 'ammo_pistol' }, 3, 1)).toBe(false);
    expect(canPlace(grid, { itemId: 'ammo_pistol' }, 1, 1)).toBe(false);
    expect(canPlace(grid, { itemId: 'ammo_pistol' }, 4, 1)).toBe(true);
    expect(canPlace(grid, { itemId: 'ammo_pistol' }, 3, 2)).toBe(true);
    expect(canPlace(grid, { itemId: 'medkit' }, 4, 0)).toBe(true);
    expect(canPlace(grid, { itemId: 'medkit' }, 5, 0)).toBe(false);
  });

  it('ignores only the stack matching ignoreUid', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0)]);
    const own = getItemByUid(grid, 'r1');
    expect(own).not.toBeNull();
    expect(canPlace(grid, own!, 0, 0, false)).toBe(false);
    expect(canPlace(grid, own!, 0, 0, false, 'r1')).toBe(true);
    expect(canPlace(grid, own!, 2, 0, false, 'r1')).toBe(true);
    expect(canPlace(grid, own!, 3, 0, false, 'r1')).toBe(false);
    expect(canPlace(grid, own!, 2, 0, false, 'someone-else')).toBe(false);
  });

  it('falls back to item.x/item.y and to "any placement exists" when coords are omitted', () => {
    const grid = createGrid(6, 4);
    expect(canPlace(grid, { itemId: 'ammo_pistol', x: 5, y: 3 })).toBe(true);
    expect(canPlace(grid, { itemId: 'ammo_pistol', x: 6, y: 3 })).toBe(false);
    expect(canPlace(grid, { itemId: 'weapon_rifle' })).toBe(true);

    const tiny = createGrid(1, 1, [stack('a1', 'ammo_rifle', 0, 0, 60)]);
    expect(canPlace(tiny, { itemId: 'ammo_pistol' })).toBe(false);
    expect(canPlace(tiny, { itemId: 'weapon_rifle' }, 0, 0)).toBe(false);
  });

  it('validates item ids, stack counts and non-placeable probes', () => {
    const grid = createGrid(6, 4);
    expect(canPlace(grid, { itemId: 'does_not_exist' }, 0, 0)).toBe(false);
    expect(canPlace(grid, { itemId: 'ammo_pistol', count: 90 }, 0, 0)).toBe(true);
    expect(canPlace(grid, { itemId: 'ammo_pistol', count: 91 }, 0, 0)).toBe(false);
    expect(canPlace(grid, { itemId: 'ammo_pistol', count: 0 }, 0, 0)).toBe(false);
    expect(canPlace(grid, { itemId: 'ammo_pistol', count: -1 }, 0, 0)).toBe(false);
    expect(canPlace(grid, { itemId: 'medkit' }, 0, 0)).toBe(true);
  });
});

describe('core/inventory: placeItem and removeItem', () => {
  it('places a valid stack and normalizes rotation for non-rotatable items', () => {
    const grid = createGrid(6, 4);
    expect(placeItem(grid, stack('a1', 'ammo_pistol', 4, 3, 30))).toBe(true);
    expect(grid.items).toHaveLength(1);
    expect(getItemAt(grid, 4, 3)?.uid).toBe('a1');

    const armor = stack('ar1', 'armor_light', 0, 0, 1, true);
    expect(placeItem(grid, armor)).toBe(true);
    const stored = getItemByUid(grid, 'ar1');
    expect(stored?.rotated).toBe(false);
    // placeItem stores a shallow copy, not the caller's object reference
    expect(stored).not.toBe(armor);
  });

  it('rejects out-of-bounds, overlapping and duplicate-uid placements without mutation', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0)]);
    const before = cloneGrid(grid);
    expect(placeItem(grid, stack('a1', 'ammo_pistol', 3, 1))).toBe(false);
    expect(placeItem(grid, stack('a2', 'weapon_rifle', 3, 0))).toBe(false);
    expect(placeItem(grid, stack('r1', 'ammo_pistol', 5, 3))).toBe(false);
    expect(placeItem(grid, stack('a3', 'ammo_pistol', -1, 0))).toBe(false);
    expect(placeItem(grid, stack('a4', 'weapon_rifle', 0, 0))).toBe(false);
    expect(grid).toEqual(before);
  });

  it('removes by uid and returns the removed stack', () => {
    const grid = createGrid(6, 4, [
      stack('a1', 'ammo_pistol', 0, 0, 30),
      stack('a2', 'ammo_pistol', 1, 0, 10),
    ]);
    const removed = removeItem(grid, 'a1');
    expect(removed?.uid).toBe('a1');
    expect(removed?.count).toBe(30);
    expect(grid.items.map((s) => s.uid)).toEqual(['a2']);
    expect(removeItem(grid, 'a1')).toBeNull();
    expect(removeItem(grid, 'ghost')).toBeNull();
  });
});

describe('core/inventory: moveItem and rotateItemAt', () => {
  it('moves to free cells and can partially overlap its own old footprint', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0)]);
    expect(moveItem(grid, 'r1', 2, 0)).toBe(true);
    expect(getItemByUid(grid, 'r1')).toMatchObject({ x: 2, y: 0, rotated: false });
    expect(getItemAt(grid, 0, 0)).toBeNull();
    expect(getItemAt(grid, 5, 1)?.uid).toBe('r1');
  });

  it('rejects invalid moves without changing position or rotation', () => {
    const grid = createGrid(6, 4, [
      stack('r1', 'weapon_rifle', 0, 0),
      stack('a1', 'ammo_pistol', 5, 3, 10),
    ]);
    expect(moveItem(grid, 'r1', 3, 0)).toBe(false);
    expect(moveItem(grid, 'r1', 0, 3)).toBe(false);
    expect(moveItem(grid, 'r1', 5, 3)).toBe(false);
    expect(moveItem(grid, 'ghost', 0, 0)).toBe(false);
    expect(getItemByUid(grid, 'r1')).toMatchObject({ x: 0, y: 0, rotated: false });
  });

  it('moves with a new rotation and ignores rotation for non-rotatable items', () => {
    const grid = createGrid(6, 4, [
      stack('r1', 'weapon_rifle', 0, 0),
      stack('ar1', 'armor_light', 4, 0),
    ]);
    expect(moveItem(grid, 'r1', 0, 0, true)).toBe(true);
    expect(getItemByUid(grid, 'r1')?.rotated).toBe(true);
    expect(moveItem(grid, 'ar1', 2, 2, true)).toBe(true);
    expect(getItemByUid(grid, 'ar1')).toMatchObject({ x: 2, y: 2, rotated: false });
  });

  it('rotates in place when the rotated footprint fits', () => {
    const grid = createGrid(6, 4, [
      stack('r1', 'weapon_rifle', 2, 0),
      stack('c1', 'circuit', 0, 0),
    ]);
    expect(rotateItemAt(grid, 'r1')).toBe(true);
    expect(getItemByUid(grid, 'r1')).toMatchObject({ x: 2, y: 0, rotated: true });
    expect(getItemAt(grid, 3, 3)?.uid).toBe('r1');
    expect(rotateItemAt(grid, 'r1')).toBe(true);
    expect(getItemByUid(grid, 'r1')?.rotated).toBe(false);

    expect(rotateItemAt(grid, 'c1')).toBe(true);
    expect(getItemByUid(grid, 'c1')?.rotated).toBe(true);
  });

  it('reverts rotation when the rotated footprint would overflow or overlap', () => {
    // rifle at y=2 only fits unrotated (4x2) in a 6x4 grid
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 2)]);
    expect(rotateItemAt(grid, 'r1')).toBe(false);
    expect(getItemByUid(grid, 'r1')).toMatchObject({ x: 0, y: 2, rotated: false });

    // rotating in place would overlap the ammo at (3,2) even though it is in bounds
    const grid2 = createGrid(6, 4, [
      stack('r1', 'weapon_rifle', 2, 0),
      stack('a1', 'ammo_pistol', 3, 2),
    ]);
    expect(rotateItemAt(grid2, 'r1')).toBe(false);
    expect(getItemByUid(grid2, 'r1')).toMatchObject({ x: 2, y: 0, rotated: false });
  });

  it('refuses non-rotatable items and unknown uids', () => {
    const grid = createGrid(6, 4, [
      stack('ar1', 'armor_light', 0, 0),
      stack('b1', 'med_bandage', 2, 0),
    ]);
    expect(rotateItemAt(grid, 'ar1')).toBe(false);
    expect(rotateItemAt(grid, 'ar1', true)).toBe(false);
    expect(getItemByUid(grid, 'ar1')?.rotated).toBe(false);
    expect(rotateItemAt(grid, 'b1')).toBe(false);
    expect(rotateItemAt(grid, 'ghost')).toBe(false);
  });

  it('rotateItemAt supports explicitly setting the rotation state', () => {
    const grid = createGrid(6, 4, [stack('r1', 'weapon_rifle', 2, 0)]);
    expect(rotateItemAt(grid, 'r1', true)).toBe(true);
    expect(getItemByUid(grid, 'r1')?.rotated).toBe(true);
    expect(rotateItemAt(grid, 'r1', true)).toBe(true);
    expect(getItemByUid(grid, 'r1')?.rotated).toBe(true);
    expect(rotateItemAt(grid, 'r1', false)).toBe(true);
    expect(getItemByUid(grid, 'r1')?.rotated).toBe(false);
  });
});

describe('core/inventory: findPlacement', () => {
  it('scans top-to-bottom then left-to-right for the first fit', () => {
    const grid = createGrid(6, 4, [stack('a1', 'ammo_pistol', 0, 0, 10)]);
    expect(findPlacement(grid, 'weapon_rifle')).toEqual({ x: 1, y: 0, rotated: false });
    expect(findPlacement(grid, 'ammo_pistol')).toEqual({ x: 1, y: 0, rotated: false });

    const grid2 = createGrid(6, 4, [
      stack('a1', 'ammo_pistol', 0, 0, 10),
      stack('a2', 'ammo_pistol', 1, 0, 10),
    ]);
    expect(findPlacement(grid2, 'ammo_pistol')).toEqual({ x: 2, y: 0, rotated: false });
    expect(findPlacement(grid2, 'medkit')).toEqual({ x: 2, y: 0, rotated: false });
  });

  it('returns rotated placements when asked and normalizes non-rotatable items', () => {
    const narrow = createGrid(2, 4);
    expect(findPlacement(narrow, 'weapon_rifle', false)).toBeNull();
    expect(findPlacement(narrow, 'weapon_rifle', true)).toEqual({ x: 0, y: 0, rotated: true });
    expect(findPlacement(narrow, 'armor_light', true)).toEqual({ x: 0, y: 0, rotated: false });
  });

  it('returns null when full, for unknown items, or when no footprint fits', () => {
    const full = createGrid(1, 1, [stack('a1', 'ammo_rifle', 0, 0, 60)]);
    expect(findPlacement(full, 'ammo_pistol')).toBeNull();
    expect(findPlacement(createGrid(6, 4), 'bogus_item')).toBeNull();
    expect(findPlacement(createGrid(1, 1), 'weapon_pistol')).toBeNull();
  });

  it('can tile a 6x4 backpack with three rotated rifles (24 cells used)', () => {
    const grid = createGrid(6, 4);
    for (const x of [0, 2, 4]) {
      const pos = findPlacement(grid, 'weapon_rifle', true);
      expect(pos).toEqual({ x, y: 0, rotated: true });
      expect(
        placeItem(grid, stack(`r-${x}`, 'weapon_rifle', pos!.x, pos!.y, 1, pos!.rotated)),
      ).toBe(true);
    }
    expect(grid.items).toHaveLength(3);
    expect(findPlacement(grid, 'ammo_pistol')).toBeNull();
    const before = cloneGrid(grid);
    expect(addItemToGrid(grid, 'ammo_pistol', 5, (i) => `ammo-${i}`)).toBe(5);
    expect(grid).toEqual(before);
    expect(gridItemsCount(grid)).toBe(3);
  });
});

describe('core/inventory: addItemToGrid', () => {
  it('merges into existing partial stacks before opening new cells', () => {
    const grid = createGrid(6, 4, [stack('g1', 'grenade', 0, 0, 1)]);
    expect(addItemToGrid(grid, 'grenade', 3, (i) => `g-new-${i}`)).toBe(0);
    expect(getItemByUid(grid, 'g1')?.count).toBe(2);
    expect(grid.items.map((s) => [s.uid, s.count])).toEqual([
      ['g1', 2],
      ['g-new-0', 2],
    ]);
    expect(gridItemsCount(grid)).toBe(4);
  });

  it('adds new stacks in first-fit order and reports leftover units when the grid fills', () => {
    const secure = createGrid(2, 1);
    const leftover = addItemToGrid(secure, 'med_bandage', 10, (i) => `band-${i}`);
    expect(leftover).toBe(4);
    expect(secure.items.map((s) => [s.uid, s.x, s.y, s.count])).toEqual([
      ['band-0', 0, 0, 3],
      ['band-1', 1, 0, 3],
    ]);
    expect(gridItemsCount(secure)).toBe(6);
  });

  it('merges into a partial stack first, then fills free cells, leaving the rest', () => {
    const secure = createGrid(2, 1, [stack('b1', 'med_bandage', 0, 0, 2)]);
    const leftover = addItemToGrid(secure, 'med_bandage', 10);
    expect(leftover).toBe(6);
    expect(getItemByUid(secure, 'b1')?.count).toBe(3);
    expect(secure.items).toHaveLength(2);
    expect(secure.items[1]?.count).toBe(3);
    expect(gridItemsCount(secure)).toBe(6);
  });

  it('splits large arrivals into multiple stacks of stackMax', () => {
    const grid = createGrid(6, 4);
    expect(addItemToGrid(grid, 'ammo_pistol', 100, (i) => `p-${i}`)).toBe(0);
    expect(grid.items.map((s) => [s.uid, s.count])).toEqual([
      ['p-0', 90],
      ['p-1', 10],
    ]);
    expect(gridValue(grid)).toBe(100 * 3);
  });

  it('falls back to rotated placement when the unrotated footprint does not fit', () => {
    const grid = createGrid(2, 4);
    expect(addItemToGrid(grid, 'weapon_rifle', 1, () => 'rifle-rot')).toBe(0);
    expect(getItemByUid(grid, 'rifle-rot')).toMatchObject({
      itemId: 'weapon_rifle',
      x: 0,
      y: 0,
      rotated: true,
      count: 1,
    });
  });

  it('creates deterministic default uids and de-duplicates caller uid collisions', () => {
    const g1 = createGrid(6, 4);
    const g2 = createGrid(6, 4);
    addItemToGrid(g1, 'ammo_pistol', 150);
    addItemToGrid(g2, 'ammo_pistol', 150);
    expect(g1.items.map((s) => s.uid)).toEqual(g2.items.map((s) => s.uid));
    expect(new Set(g1.items.map((s) => s.uid)).size).toBe(g1.items.length);

    const g3 = createGrid(6, 4);
    expect(addItemToGrid(g3, 'ammo_pistol', 150, () => 'same')).toBe(0);
    expect(g3.items.map((s) => s.uid)).toEqual(['same', 'same_1']);
  });

  it('returns the whole count when nothing fits and never mutates on impossible calls', () => {
    const tiny = createGrid(1, 1, [stack('r1', 'ammo_rifle', 0, 0, 60)]);
    const before = cloneGrid(tiny);
    expect(addItemToGrid(tiny, 'ammo_pistol', 5, () => 'x')).toBe(5);
    expect(tiny).toEqual(before);

    const grid = createGrid(6, 4);
    expect(addItemToGrid(grid, 'ammo_pistol', 0)).toBe(0);
    expect(grid.items).toHaveLength(0);
    expect(() => addItemToGrid(grid, 'ammo_pistol', -1)).toThrow(RangeError);
    expect(() => addItemToGrid(grid, 'ammo_pistol', 2.5)).toThrow(RangeError);
    expect(() => addItemToGrid(grid, 'not_an_item', 1)).toThrow(/Unknown item id/);
  });

  it('does not merge into a stack that is already at stackMax', () => {
    const grid = createGrid(6, 4, [stack('a1', 'ammo_pistol', 0, 0, 90)]);
    expect(addItemToGrid(grid, 'ammo_pistol', 5, () => 'a2')).toBe(0);
    expect(getItemByUid(grid, 'a1')?.count).toBe(90);
    expect(getItemByUid(grid, 'a2')?.count).toBe(5);
  });
});

describe('core/inventory: splitStack and mergeStacks', () => {
  it('splits a stack into a new stack placed in free space, conserving total count', () => {
    const grid = createGrid(6, 4, [stack('a1', 'ammo_pistol', 0, 0, 90)]);
    const created = splitStack(grid, 'a1', 30, () => 'a2');
    expect(created).toMatchObject({ uid: 'a2', itemId: 'ammo_pistol', x: 1, y: 0, count: 30 });
    expect(getItemByUid(grid, 'a1')?.count).toBe(60);
    expect(gridItemsCount(grid)).toBe(90);
  });

  it('rejects invalid split amounts and leaves the original untouched', () => {
    const grid = createGrid(6, 4, [stack('a1', 'ammo_pistol', 0, 0, 30)]);
    const before = cloneGrid(grid);
    expect(splitStack(grid, 'a1', 0)).toBeNull();
    expect(splitStack(grid, 'a1', -5)).toBeNull();
    expect(splitStack(grid, 'a1', 30)).toBeNull();
    expect(splitStack(grid, 'a1', 31)).toBeNull();
    expect(splitStack(grid, 'a1', 1.5)).toBeNull();
    expect(splitStack(grid, 'ghost', 5)).toBeNull();
    expect(grid).toEqual(before);
  });

  it('returns null atomically when no free cell can hold the split stack', () => {
    const grid = createGrid(1, 1, [stack('a1', 'ammo_rifle', 0, 0, 60)]);
    expect(splitStack(grid, 'a1', 10, () => 'x')).toBeNull();
    expect(getItemByUid(grid, 'a1')?.count).toBe(60);
    expect(grid.items).toHaveLength(1);
  });

  it('merges source into target up to stackMax and removes an emptied source', () => {
    const grid = createGrid(6, 4, [
      stack('a1', 'ammo_pistol', 0, 0, 70),
      stack('a2', 'ammo_pistol', 1, 0, 10),
      stack('a3', 'ammo_pistol', 2, 0, 30),
    ]);
    expect(mergeStacks(grid, 'a2', 'a1')).toBe(10);
    expect(getItemByUid(grid, 'a1')?.count).toBe(80);
    expect(getItemByUid(grid, 'a2')).toBeNull();

    // only 10 units fit into a1 (max 90); a3 keeps the rest
    expect(mergeStacks(grid, 'a3', 'a1')).toBe(10);
    expect(getItemByUid(grid, 'a1')?.count).toBe(90);
    expect(getItemByUid(grid, 'a3')?.count).toBe(20);
    expect(gridItemsCount(grid)).toBe(110);
  });

  it('returns 0 for incompatible merges without changes', () => {
    const grid = createGrid(6, 4, [
      stack('a1', 'ammo_pistol', 0, 0, 10),
      stack('r1', 'ammo_rifle', 1, 0, 10),
      stack('a2', 'ammo_pistol', 2, 0, 90),
    ]);
    const before = cloneGrid(grid);
    expect(mergeStacks(grid, 'a1', 'a1')).toBe(0);
    expect(mergeStacks(grid, 'a1', 'r1')).toBe(0);
    expect(mergeStacks(grid, 'r1', 'a1')).toBe(0);
    expect(mergeStacks(grid, 'a1', 'a2')).toBe(0);
    expect(mergeStacks(grid, 'ghost', 'a1')).toBe(0);
    expect(mergeStacks(grid, 'a1', 'ghost')).toBe(0);
    expect(grid).toEqual(before);
  });
});

describe('core/inventory: transferItem between containers', () => {
  it('moves a whole stack to an exact target cell and removes it from the source', () => {
    const loot = createGrid(4, 4, [stack('r1', 'weapon_rifle', 0, 0)]);
    const backpack = createGrid(6, 4);
    expect(transferItem(loot, backpack, 'r1', 1, 1)).toBe(true);
    expect(loot.items).toHaveLength(0);
    expect(getItemByUid(backpack, 'r1')).toMatchObject({
      itemId: 'weapon_rifle',
      x: 1,
      y: 1,
      rotated: false,
      count: 1,
    });
  });

  it('merges into existing stacks when the target cell is unavailable and splits the remainder', () => {
    const backpack = createGrid(6, 4, [stack('a2', 'ammo_pistol', 0, 0, 30)]);
    const loot = createGrid(4, 4, [stack('a1', 'ammo_pistol', 0, 0, 70)]);
    expect(transferItem(loot, backpack, 'a1', 0, 0)).toBe(true);
    expect(loot.items).toHaveLength(0);
    expect(getItemByUid(backpack, 'a2')?.count).toBe(90);
    expect(getItemByUid(backpack, 'a1')?.count).toBe(10);
    expect(gridItemsCount(backpack)).toBe(100);
  });

  it('is atomic: returns false and touches neither grid if the whole stack cannot fit', () => {
    const backpack = createGrid(1, 1, [stack('x1', 'ammo_rifle', 0, 0, 60)]);
    const loot = createGrid(4, 4, [stack('a1', 'ammo_pistol', 0, 0, 10)]);
    const beforeBackpack = cloneGrid(backpack);
    const beforeLoot = cloneGrid(loot);
    expect(transferItem(loot, backpack, 'a1', 0, 0)).toBe(false);
    expect(transferItem(loot, backpack, 'a1')).toBe(false);
    expect(backpack).toEqual(beforeBackpack);
    expect(loot).toEqual(beforeLoot);
  });

  it('handles missing uids, same-grid transfer and rotated transfers', () => {
    const a = createGrid(6, 4, [stack('r1', 'weapon_rifle', 0, 0, 1, true)]);
    expect(transferItem(a, a, 'r1')).toBe(true);
    expect(a.items).toHaveLength(1);
    expect(transferItem(a, createGrid(6, 4), 'ghost')).toBe(false);

    const narrow = createGrid(2, 4);
    expect(transferItem(a, narrow, 'r1')).toBe(true);
    expect(getItemByUid(narrow, 'r1')).toMatchObject({ x: 0, y: 0, rotated: true });
    expect(a.items).toHaveLength(0);
  });

  it('transfers from backpack to a 2x1 secure box only when it fits', () => {
    const backpack = createGrid(6, 4, [
      stack('gold', 'gold_bar', 0, 0, 1),
      stack('med', 'medkit', 2, 0, 1),
    ]);
    const secure = createGrid(2, 1);
    expect(transferItem(backpack, secure, 'gold')).toBe(true);
    expect(getItemByUid(secure, 'gold')).toMatchObject({ x: 0, y: 0 });
    expect(transferItem(backpack, secure, 'med')).toBe(false);
    expect(getItemByUid(backpack, 'med')).not.toBeNull();
  });
});

describe('core/inventory: value and count helpers', () => {
  it('sums per-unit value * count via stackValue', () => {
    const grid = createGrid(6, 4, [
      stack('p1', 'weapon_pistol', 0, 0, 1),
      stack('a1', 'ammo_pistol', 2, 0, 30),
      stack('b1', 'med_bandage', 3, 0, 2),
    ]);
    expect(getItemDef('weapon_pistol').value).toBe(180);
    expect(gridValue(grid)).toBe(180 + 30 * 3 + 2 * 40);
    expect(gridValue(createGrid(6, 4))).toBe(0);
  });

  it('counts total units separately from the number of stacks', () => {
    const grid = createGrid(6, 4, [
      stack('a1', 'ammo_pistol', 0, 0, 30),
      stack('a2', 'ammo_pistol', 1, 0, 20),
      stack('b1', 'med_bandage', 2, 0, 2),
    ]);
    expect(gridItemsCount(grid)).toBe(52);
    expect(gridStackCount(grid)).toBe(3);
    expect(gridItemsCount(createGrid(6, 4))).toBe(0);
    expect(gridStackCount(createGrid(6, 4))).toBe(0);
  });
});
