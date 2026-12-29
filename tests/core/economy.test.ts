import { describe, expect, it } from 'vitest';
import { ECONOMY, STASH } from '../../src/data/balance';
import { getItemDef, isItemId, ITEM_DEFS } from '../../src/data/items';
import {
  createGrid,
  getItemByUid,
  gridItemsCount,
  gridValue,
  removeItem,
  addItemToGrid,
} from '../../src/core/inventory';
import {
  buyItem,
  buyPrice,
  canBuy,
  canClaimStarterKit,
  cloneSaveData,
  grantStarterKit,
  sellItem,
  sellValue,
  SHOP_STOCK,
  STARTER_KIT_MAX_MONEY,
} from '../../src/core/economy';
import { createDefaultSave } from '../../src/core/save';
import type { SaveData } from '../../src/core/types';

function emptySave(money = 0): SaveData {
  return {
    version: 1,
    money,
    stash: createGrid(STASH.width, STASH.height),
    loadout: {
      primaryItemUid: null,
      sidearmItemUid: null,
      armorItemUid: null,
      ammo: {},
      medical: {},
      throwable: {},
      tools: {},
    },
    stats: { raids: 0, extracts: 0, deaths: 0, timeouts: 0, kills: 0, lootValue: 0 },
    settings: { muted: false, tutorialSeen: false },
    weaponMods: {},
    collection: {},
  };
}

function snapshot(save: SaveData): string {
  return JSON.stringify(save);
}

describe('core/economy: sellValue and buyPrice', () => {
  it('sellValue equals floor(value * count * sellRate) for every item and several counts', () => {
    for (const def of Object.values(ITEM_DEFS)) {
      for (const count of [1, 2, 3, 7, 24]) {
        expect(sellValue(def.id, count)).toBe(Math.floor(def.value * count * ECONOMY.sellRate));
      }
    }
  });

  it('matches concrete expected sell values', () => {
    // 180 * 0.7 === 125.99999999999999 in IEEE-754, so floor is 125.
    expect(sellValue('weapon_pistol', 1)).toBe(125);
    expect(sellValue('ammo_pistol', 24)).toBe(50);
    expect(sellValue('med_bandage', 2)).toBe(56);
    expect(sellValue('gold_bar', 1)).toBe(454);
    expect(sellValue('core_chip', 1)).toBe(630);
    expect(sellValue('ammo_rifle', 60)).toBe(210);
  });

  it('sellValue returns 0 for non-positive or non-finite counts and throws on unknown items', () => {
    expect(sellValue('ammo_pistol', 0)).toBe(0);
    expect(sellValue('ammo_pistol', -5)).toBe(0);
    expect(sellValue('ammo_pistol', Number.NaN)).toBe(0);
    expect(sellValue('ammo_pistol', Number.POSITIVE_INFINITY)).toBe(0);
    expect(() => sellValue('not_an_item', 1)).toThrow(/Unknown item id/);
  });

  it('buyPrice defaults to base value per unit, scales with count and is an integer', () => {
    for (const def of Object.values(ITEM_DEFS)) {
      expect(buyPrice(def.id)).toBe(def.value);
      expect(buyPrice(def.id, 1)).toBe(def.value);
      expect(buyPrice(def.id, 5)).toBe(def.value * 5);
      expect(Number.isInteger(buyPrice(def.id, 7))).toBe(true);
    }
    expect(buyPrice('weapon_pistol')).toBe(180);
    expect(buyPrice('ammo_pistol', 24)).toBe(72);
    expect(buyPrice('ammo_pistol', 0)).toBe(0);
    expect(buyPrice('ammo_pistol', -1)).toBe(0);
    expect(() => buyPrice('nope')).toThrow(/Unknown item id/);
  });

  it('guarantees sell < buy and a spread of at least 15% for every item, unit and batch', () => {
    for (const def of Object.values(ITEM_DEFS)) {
      for (const count of [1, 3, 10]) {
        const sell = sellValue(def.id, count);
        const buy = buyPrice(def.id, count);
        expect(sell).toBeLessThan(buy);
        const spread = (buy - sell) / buy;
        expect(spread).toBeGreaterThanOrEqual(ECONOMY.minTradeSpread);
      }
    }
    expect(ECONOMY.minTradeSpread).toBeGreaterThanOrEqual(0.15);
    expect(ECONOMY.sellRate).toBeLessThan(1);
  });
});

describe('core/economy: canBuy', () => {
  it('accepts a plain money amount and checks exact affordability', () => {
    const save = emptySave(100);
    expect(canBuy(save, 100)).toBe(true);
    expect(canBuy(save, 99)).toBe(true);
    expect(canBuy(save, 101)).toBe(false);
    expect(canBuy(emptySave(0), 0)).toBe(true);
    expect(canBuy(save, -1)).toBe(false);
    expect(canBuy(save, Number.NaN)).toBe(false);
  });

  it('accepts an itemId with optional count', () => {
    expect(canBuy(emptySave(180), 'weapon_pistol')).toBe(true);
    expect(canBuy(emptySave(179), 'weapon_pistol')).toBe(false);
    expect(canBuy(emptySave(72), 'ammo_pistol', 24)).toBe(true);
    expect(canBuy(emptySave(71), 'ammo_pistol', 24)).toBe(false);
    expect(canBuy(emptySave(1000), 'ammo_pistol', 0)).toBe(false);
    expect(canBuy(emptySave(1000), 'ammo_pistol', -3)).toBe(false);
    expect(canBuy(emptySave(1000), 'ammo_pistol', 1.5)).toBe(false);
    expect(canBuy(emptySave(1000), 'bogus_item')).toBe(false);
  });

  it('treats negative or non-finite money as unaffordable', () => {
    expect(canBuy(emptySave(-10), 0)).toBe(false);
    expect(canBuy(emptySave(-10), 'ammo_pistol')).toBe(false);
    expect(canBuy(emptySave(Number.NaN), 'ammo_pistol')).toBe(false);
    expect(canBuy(emptySave(Infinity), 'ammo_pistol')).toBe(false);
  });
});

describe('core/economy: buyItem', () => {
  it('returns a NEW save with money deducted and the item placed in stash', () => {
    const save = emptySave(1000);
    const before = snapshot(save);
    const next = buyItem(save, 'weapon_pistol');
    expect(next).not.toBeNull();
    expect(next).not.toBe(save);
    expect(next!.stash).not.toBe(save.stash);
    expect(next!.money).toBe(1000 - 180);
    expect(next!.stash.items).toHaveLength(1);
    expect(next!.stash.items[0]).toMatchObject({ itemId: 'weapon_pistol', count: 1, x: 0, y: 0 });
    expect(snapshot(save)).toBe(before);
    expect(save.money).toBe(1000);
    expect(save.stash.items).toHaveLength(0);
  });

  it('buys multiple units, splitting stacks and merging into partial stacks on later buys', () => {
    const first = buyItem(emptySave(1000), 'ammo_pistol', 100);
    expect(first).not.toBeNull();
    expect(first!.money).toBe(1000 - 300);
    expect(first!.stash.items.map((s) => s.count)).toEqual([90, 10]);

    const second = buyItem(first!, 'ammo_pistol', 5);
    expect(second).not.toBeNull();
    expect(second!.money).toBe(first!.money - 15);
    expect(gridItemsCount(second!.stash)).toBe(105);
    expect(second!.stash.items.map((s) => s.count)).toEqual([90, 15]);
    // previous save snapshot untouched
    expect(gridItemsCount(first!.stash)).toBe(100);
  });

  it('fails with null when funds are insufficient or count is invalid, leaving input untouched', () => {
    const poor = emptySave(100);
    const before = snapshot(poor);
    expect(buyItem(poor, 'weapon_pistol')).toBeNull();
    expect(buyItem(emptySave(1000), 'ammo_pistol', 0)).toBeNull();
    expect(buyItem(emptySave(1000), 'ammo_pistol', -2)).toBeNull();
    expect(buyItem(emptySave(1000), 'ammo_pistol', 1.5)).toBeNull();
    expect(buyItem(emptySave(1000), 'unknown_item')).toBeNull();
    expect(buyItem(emptySave(-100), 'ammo_pistol')).toBeNull();
    expect(snapshot(poor)).toBe(before);
  });

  it('is all-or-nothing when the stash cannot hold the whole order', () => {
    const full = emptySave(1000);
    full.stash = createGrid(1, 1);
    addItemToGrid(full.stash, 'ammo_rifle', 60);
    const before = snapshot(full);

    const tooMuch = buyItem(full, 'ammo_pistol', 5);
    expect(tooMuch).toBeNull();
    expect(snapshot(full)).toBe(before);
    expect(full.money).toBe(1000);

    // 2x1 stash holds at most 2 * 90 = 180 rounds; 181 must fail all-or-nothing.
    const tight = emptySave(1000);
    tight.stash = createGrid(2, 1);
    const fits = buyItem(tight, 'ammo_pistol', 180);
    expect(fits).not.toBeNull();
    expect(fits!.money).toBe(1000 - 180 * 3);
    expect(fits!.stash.items.map((s) => s.count)).toEqual([90, 90]);

    const tight2 = emptySave(1000);
    tight2.stash = createGrid(2, 1);
    expect(buyItem(tight2, 'ammo_pistol', 181)).toBeNull();
    expect(tight2.money).toBe(1000);
    expect(tight2.stash.items).toHaveLength(0);
  });

  it('uses provided uidMaker and otherwise deterministic uids', () => {
    const a = buyItem(emptySave(1000), 'ammo_pistol', 100, (i) => `bought-${i}`);
    expect(a!.stash.items.map((s) => s.uid)).toEqual(['bought-0', 'bought-1']);

    const b = buyItem(emptySave(1000), 'ammo_pistol', 100);
    const c = buyItem(emptySave(1000), 'ammo_pistol', 100);
    expect(b!.stash.items.map((s) => s.uid)).toEqual(c!.stash.items.map((s) => s.uid));
  });
});

describe('core/economy: sellItem', () => {
  function stockedSave(money = 100): SaveData {
    const save = emptySave(money);
    addItemToGrid(save.stash, 'weapon_pistol', 1, () => 'pistol-1');
    addItemToGrid(save.stash, 'ammo_pistol', 60, () => 'ammo-1');
    addItemToGrid(save.stash, 'med_bandage', 3, () => 'band-1');
    return save;
  }

  it('sells a whole stack by uid, removes it and adds sellValue to money', () => {
    const save = stockedSave();
    const before = snapshot(save);
    const next = sellItem(save, 'pistol-1');
    expect(next).not.toBeNull();
    expect(next).not.toBe(save);
    expect(next!.money).toBe(100 + 125);
    expect(getItemByUid(next!.stash, 'pistol-1')).toBeNull();
    expect(next!.stash.items).toHaveLength(2);
    expect(snapshot(save)).toBe(before);
    expect(save.money).toBe(100);
  });

  it('sells a partial count and leaves the remaining stack in place', () => {
    const save = stockedSave();
    const next = sellItem(save, 'ammo-1', 25);
    expect(next).not.toBeNull();
    expect(next!.money).toBe(100 + Math.floor(25 * 3 * ECONOMY.sellRate));
    expect(getItemByUid(next!.stash, 'ammo-1')?.count).toBe(35);
    expect(getItemByUid(save.stash, 'ammo-1')?.count).toBe(60);
  });

  it('accepts an itemId as fallback selector and sells the first matching stack', () => {
    const save = stockedSave();
    const next = sellItem(save, 'med_bandage');
    expect(next).not.toBeNull();
    expect(next!.money).toBe(100 + 84);
    expect(getItemByUid(next!.stash, 'band-1')).toBeNull();

    const partial = sellItem(save, 'ammo_pistol', 10);
    expect(partial).not.toBeNull();
    expect(partial!.money).toBe(100 + 21);
    expect(getItemByUid(partial!.stash, 'ammo-1')?.count).toBe(50);
  });

  it('rejects over-selling, invalid counts and unknown items without changing money or stacks', () => {
    const save = stockedSave();
    const before = snapshot(save);
    expect(sellItem(save, 'ammo-1', 61)).toBeNull();
    expect(sellItem(save, 'ammo-1', 0)).toBeNull();
    expect(sellItem(save, 'ammo-1', -5)).toBeNull();
    expect(sellItem(save, 'ammo-1', 1.5)).toBeNull();
    expect(sellItem(save, 'ammo-1', Number.NaN)).toBeNull();
    expect(sellItem(save, 'ghost-uid')).toBeNull();
    expect(sellItem(save, 'unknown_item')).toBeNull();
    expect(sellItem(emptySave(50), 'weapon_pistol')).toBeNull();
    expect(snapshot(save)).toBe(before);
  });

  it('never reduces money and cannot create negative stacks or money', () => {
    const save = stockedSave(0);
    const sold = sellItem(save, 'band-1');
    expect(sold).not.toBeNull();
    expect(sold!.money).toBeGreaterThanOrEqual(0);
    expect(sold!.money).toBe(84);
    for (const stack of sold!.stash.items) {
      expect(stack.count).toBeGreaterThan(0);
    }
    // A corrupted negative-money save cannot be used to buy free items.
    const debt = emptySave(-500);
    expect(buyItem(debt, 'ammo_pistol', 1)).toBeNull();
    expect(sellItem(debt, 'ghost')).toBeNull();
  });

  it('never lets buy-then-sell produce a profit for any shop item', () => {
    for (const itemId of SHOP_STOCK) {
      const start = 10_000;
      const bought = buyItem(emptySave(start), itemId, 1);
      expect(bought).not.toBeNull();
      const sold = sellItem(bought!, itemId);
      expect(sold).not.toBeNull();
      expect(sold!.money).toBeLessThan(start);
    }
    for (const def of Object.values(ITEM_DEFS)) {
      expect(sellValue(def.id, 1)).toBeLessThan(buyPrice(def.id, 1));
    }
  });
});

describe('core/economy: starter kit eligibility and grant', () => {
  it('exposes a shop stock and a money threshold tied to the cheapest weapon', () => {
    expect([...SHOP_STOCK].sort()).toEqual(
      [
        'ammo_556',
        'ammo_heavy',
        'ammo_pistol',
        'ammo_rifle',
        'ammo_shell',
        'armor_light',
        'armor_medium',
        'armor_scout',
        'att_ext_mag',
        'att_foregrip',
        'att_light_stock',
        'att_red_dot',
        'lockpick',
        'med_bandage',
        'med_spray',
        'weapon_carbine',
        'weapon_pistol',
        'weapon_revolver',
        'weapon_shotgun',
      ].sort(),
    );
    expect(SHOP_STOCK).toHaveLength(19);
    expect(new Set(SHOP_STOCK).size).toBe(19);
    // Old 5 listings stay first and in their original order.
    expect(SHOP_STOCK.slice(0, 5)).toEqual([
      'weapon_pistol',
      'armor_light',
      'ammo_pistol',
      'ammo_rifle',
      'med_bandage',
    ]);
    for (const itemId of SHOP_STOCK) expect(isItemId(itemId)).toBe(true);
    expect(STARTER_KIT_MAX_MONEY).toBe(buyPrice('weapon_pistol'));
    expect(STARTER_KIT_MAX_MONEY).toBe(180);
  });

  it('never lets batch buy-then-sell at counts 1/5/24 turn a profit for any shop item', () => {
    for (const id of SHOP_STOCK) {
      for (const count of [1, 5, 24]) {
        expect(sellValue(id, count)).toBeLessThan(buyPrice(id, count));
      }
    }
  });

  it('allows claim only when total wealth is below the cheapest weapon price', () => {
    expect(canClaimStarterKit(emptySave(0))).toBe(true);
    expect(canClaimStarterKit(emptySave(179))).toBe(true);
    expect(canClaimStarterKit(emptySave(180))).toBe(false);
    expect(canClaimStarterKit(emptySave(5000))).toBe(false);
    expect(canClaimStarterKit(emptySave(Number.NaN))).toBe(false);
    expect(canClaimStarterKit(emptySave(Number.POSITIVE_INFINITY))).toBe(false);
  });

  it('counts stash value as liquidatable wealth: a gold bar means you are not broke', () => {
    const withGold = emptySave(0);
    addItemToGrid(withGold.stash, 'gold_bar', 1); // value 650
    expect(canClaimStarterKit(withGold)).toBe(false);

    const withScrap = emptySave(0);
    addItemToGrid(withScrap.stash, 'scrap', 5); // value 110 < 180
    expect(canClaimStarterKit(withScrap)).toBe(true);

    const withAmmoAndCash = emptySave(100);
    addItemToGrid(withAmmoAndCash.stash, 'ammo_pistol', 24); // +72 => 172 < 180
    expect(canClaimStarterKit(withAmmoAndCash)).toBe(true);

    const justOver = emptySave(120);
    addItemToGrid(justOver.stash, 'ammo_pistol', 24); // 120 + 72 = 192 >= 180
    expect(canClaimStarterKit(justOver)).toBe(false);
  });

  it('never allows a claim while a weapon or armor exists in stash or loadout', () => {
    const withPistol = emptySave(0);
    addItemToGrid(withPistol.stash, 'weapon_pistol', 1);
    expect(canClaimStarterKit(withPistol)).toBe(false);

    const withSmg = emptySave(0);
    addItemToGrid(withSmg.stash, 'weapon_smg', 1);
    expect(canClaimStarterKit(withSmg)).toBe(false);

    const withArmor = emptySave(0);
    addItemToGrid(withArmor.stash, 'armor_light', 1);
    expect(canClaimStarterKit(withArmor)).toBe(false);

    // Even with negative money (so total wealth is under 180), gear blocks a claim.
    const gearedBroke = emptySave(-300);
    addItemToGrid(gearedBroke.stash, 'weapon_pistol', 1);
    expect(canClaimStarterKit(gearedBroke)).toBe(false);

    const armoredBroke = emptySave(-250);
    addItemToGrid(armoredBroke.stash, 'armor_light', 1);
    expect(canClaimStarterKit(armoredBroke)).toBe(false);

    // Loadout references point at stash stacks; equipped gear is still detected.
    const equippedPistol = emptySave(-300);
    addItemToGrid(equippedPistol.stash, 'weapon_pistol', 1, () => 'equipped-pistol');
    equippedPistol.loadout.sidearmItemUid = 'equipped-pistol';
    expect(canClaimStarterKit(equippedPistol)).toBe(false);

    const equippedArmor = emptySave(-250);
    addItemToGrid(equippedArmor.stash, 'armor_heavy', 1, () => 'equipped-armor');
    equippedArmor.loadout.armorItemUid = 'equipped-armor';
    expect(canClaimStarterKit(equippedArmor)).toBe(false);
  });

  it('grants the ECONOMY.starterKit into a new SaveData without granting money', () => {
    const save = emptySave(0);
    const before = snapshot(save);
    const granted = grantStarterKit(save);
    expect(granted).not.toBe(save);
    expect(granted.stash).not.toBe(save.stash);
    expect(granted.money).toBe(0);
    expect(snapshot(save)).toBe(before);

    const counts = new Map<string, number>();
    for (const stack of granted.stash.items) {
      counts.set(stack.itemId, (counts.get(stack.itemId) ?? 0) + stack.count);
    }
    expect(counts.get(ECONOMY.starterKit.sidearmItemId)).toBe(1);
    expect(counts.get('ammo_pistol')).toBe(ECONOMY.starterKit.pistolAmmo);
    expect(counts.get('med_bandage')).toBe(ECONOMY.starterKit.bandages);
    expect(granted.stash.items.every((s) => s.count > 0)).toBe(true);
    expect(new Set(granted.stash.items.map((s) => s.uid)).size).toBe(granted.stash.items.length);
    expect(gridValue(granted.stash)).toBe(
      getItemDef('weapon_pistol').value +
        ECONOMY.starterKit.pistolAmmo * getItemDef('ammo_pistol').value +
        ECONOMY.starterKit.bandages * getItemDef('med_bandage').value,
    );
  });

  it('immediately becomes ineligible after a grant and repeat grants add nothing', () => {
    const granted = grantStarterKit(emptySave(0));
    expect(canClaimStarterKit(granted)).toBe(false);

    const again = grantStarterKit(granted);
    expect(again).not.toBe(granted);
    expect(again).toEqual(granted);
    expect(gridItemsCount(again.stash)).toBe(gridItemsCount(granted.stash));
  });

  it('does not allow profitable liquidation or asset conversion into another claim', () => {
    const granted = grantStarterKit(emptySave(0));
    expect(gridValue(granted.stash)).toBeGreaterThan(STARTER_KIT_MAX_MONEY);

    // Sell just the pistol: cash 125 plus supplies worth 152 => wealth 277 >= 180.
    const afterPistol = sellItem(granted, 'weapon_pistol');
    expect(afterPistol).not.toBeNull();
    expect(afterPistol!.money).toBe(125);
    expect(afterPistol!.money + gridValue(afterPistol!.stash)).toBe(125 + 72 + 80);
    expect(canClaimStarterKit(afterPistol!)).toBe(false);

    // Sell everything: cash rises to 231 >= 180.
    const afterAmmo = sellItem(afterPistol!, 'ammo_pistol');
    expect(afterAmmo).not.toBeNull();
    const liquidated = sellItem(afterAmmo!, 'med_bandage');
    expect(liquidated).not.toBeNull();
    expect(liquidated!.money).toBe(125 + 50 + 56);
    expect(liquidated!.stash.items).toHaveLength(0);
    expect(canClaimStarterKit(liquidated!)).toBe(false);

    // Converting cash into other goods (e.g. rifle ammo) never lowers total wealth.
    const converted = buyItem(liquidated!, 'ammo_rifle', 46);
    expect(converted).not.toBeNull();
    expect(converted!.money).toBeLessThan(STARTER_KIT_MAX_MONEY);
    expect(converted!.money + gridValue(converted!.stash)).toBe(231);
    expect(canClaimStarterKit(converted!)).toBe(false);
  });

  it('allows a fresh claim only after the previous kit is truly lost (bounded, not farmable)', () => {
    const granted = grantStarterKit(emptySave(0));
    // Sell the pistol, then simulate losing all remaining supplies in a raid.
    const afterPistol = sellItem(granted, 'weapon_pistol');
    expect(afterPistol).not.toBeNull();
    const wiped = cloneSaveData(afterPistol!);
    while (wiped.stash.items.length > 0) {
      const first = wiped.stash.items[0];
      if (first === undefined) break;
      removeItem(wiped.stash, first.uid);
    }
    expect(wiped.stash.items).toHaveLength(0);
    expect(wiped.money).toBe(125);
    expect(wiped.money + gridValue(wiped.stash)).toBeLessThan(STARTER_KIT_MAX_MONEY);
    expect(canClaimStarterKit(wiped)).toBe(true);

    // Second claim restores the kit (125 + 332 = 457 wealth); liquidation cannot re-enable a third.
    const secondKit = grantStarterKit(wiped);
    expect(gridValue(secondKit.stash)).toBe(gridValue(granted.stash));
    const soldPistol = sellItem(secondKit, 'weapon_pistol')!;
    const soldAmmo = sellItem(soldPistol, 'ammo_pistol')!;
    const soldAll = sellItem(soldAmmo, 'med_bandage')!;
    expect(soldAll.money).toBe(125 + 125 + 50 + 56);
    expect(soldAll.money).toBeGreaterThanOrEqual(STARTER_KIT_MAX_MONEY);
    expect(canClaimStarterKit(soldAll)).toBe(false);
  });

  it('interoperates with the save.ts default save (pistol in stash, loose rounds carried)', () => {
    const defaultSave = createDefaultSave();
    expect(canClaimStarterKit(defaultSave)).toBe(false);

    // Selling the only weapon leaves cash 125 and an empty stash: below the 180
    // pistol price, so the safety net is legitimately available (no soft-lock).
    const afterSale = sellItem(defaultSave, 'weapon_pistol');
    expect(afterSale).not.toBeNull();
    expect(afterSale!.money).toBe(125);
    expect(afterSale!.stash.items).toHaveLength(0);
    expect(canClaimStarterKit(afterSale!)).toBe(true);

    // Claiming restores a pistol and push total wealth to 125 + 332 = 457 -> blocked.
    const regranted = grantStarterKit(afterSale!);
    expect(regranted.money).toBe(125);
    expect(regranted.stash.items.find((s) => s.itemId === 'weapon_pistol')?.count).toBe(1);
    expect(gridValue(regranted.stash)).toBe(332);
    expect(canClaimStarterKit(regranted)).toBe(false);
  });

  it('supports a custom uidMaker and keeps uids unique across the three kit stacks', () => {
    const granted = grantStarterKit(emptySave(0), (i) => `kit-${i}`);
    const uids = granted.stash.items.map((s) => s.uid);
    expect(new Set(uids).size).toBe(uids.length);
    expect(uids).toHaveLength(3);
    expect(granted.stash.items.map((s) => s.itemId)).toEqual([
      'weapon_pistol',
      'ammo_pistol',
      'med_bandage',
    ]);
  });
});

describe('core/economy: cloneSaveData', () => {
  it('deep-copies every mutable nested structure', () => {
    const save = emptySave(250);
    save.loadout.ammo = { ammo_pistol: 24 };
    save.stats.kills = 3;
    const copy = cloneSaveData(save);
    expect(copy).toEqual(save);
    expect(copy).not.toBe(save);
    expect(copy.stash).not.toBe(save.stash);
    expect(copy.loadout).not.toBe(save.loadout);
    expect(copy.loadout.ammo).not.toBe(save.loadout.ammo);
    expect(copy.stats).not.toBe(save.stats);
    expect(copy.settings).not.toBe(save.settings);

    save.weaponMods = { 'pistol-stack': { sight: 'att-uid' } };
    save.collection = { col_rail_ticket: true };
    const withMods = cloneSaveData(save);
    expect(withMods).toEqual(save);
    expect(withMods.weaponMods).not.toBe(save.weaponMods);
    expect(withMods.weaponMods['pistol-stack']).not.toBe(save.weaponMods['pistol-stack']);
    expect(withMods.collection).not.toBe(save.collection);
    withMods.weaponMods['pistol-stack']!.sight = 'other';
    withMods.collection.col_city_seal = true;
    expect(save.weaponMods['pistol-stack']!.sight).toBe('att-uid');
    expect(save.collection).toEqual({ col_rail_ticket: true });

    copy.money = 1;
    copy.stats.kills = 99;
    (copy.loadout.ammo as Record<string, number>).ammo_pistol = 0;
    expect(save.money).toBe(250);
    expect(save.stats.kills).toBe(3);
    expect(save.loadout.ammo.ammo_pistol).toBe(24);
  });
});

describe('core/economy: attachments cannot be sold while mounted', () => {
  it('blocks selling a weapon with attachments or an installed attachment, and unblocks after detach', async () => {
    const { attachMod, detachMod, isSellBlockedByMods } =
      await import('../../src/core/attachments');
    const { addItemToGrid: add } = await import('../../src/core/inventory');
    const base = emptySave(0);
    add(base.stash, 'weapon_assault', 1, () => 'w-assault');
    add(base.stash, 'att_red_dot', 1, () => 'att-1');

    expect(isSellBlockedByMods(base, 'w-assault')).toBe(false);
    const attached = attachMod(base, 'w-assault', 'att-1');
    expect(attached.ok).toBe(true);
    if (!attached.ok) return;
    const save = attached.save;

    const before = JSON.stringify(save);
    expect(isSellBlockedByMods(save, 'w-assault')).toBe(true);
    expect(isSellBlockedByMods(save, 'att-1')).toBe(true);
    expect(sellItem(save, 'w-assault')).toBeNull();
    expect(sellItem(save, 'weapon_assault')).toBeNull();
    expect(sellItem(save, 'att-1')).toBeNull();
    expect(JSON.stringify(save)).toBe(before);

    const detached = detachMod(save, 'w-assault', 'sight');
    expect(detached.ok).toBe(true);
    if (!detached.ok) return;
    expect(isSellBlockedByMods(detached.save, 'w-assault')).toBe(false);
    const soldWeapon = sellItem(detached.save, 'w-assault');
    const soldAtt = sellItem(soldWeapon ?? detached.save, 'att-1');
    expect(soldWeapon).not.toBeNull();
    expect(soldAtt).not.toBeNull();
    expect(soldAtt!.money).toBe(sellValue('weapon_assault', 1) + sellValue('att_red_dot', 1));
  });
});
