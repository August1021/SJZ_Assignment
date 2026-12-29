/**
 * Shop / trader / starter-kit economy rules. Pure TypeScript, immutable `SaveData`
 * in and out: none of these functions mutate the passed `SaveData`.
 */

import { ECONOMY } from '../data/balance';
import { getItemDef, isItemId, ITEM_DEFS } from '../data/items';
import type { ItemId } from '../data/items';
import { isWeaponId, WEAPON_SPECS } from '../data/weapons';
import { isSellBlockedByMods } from './attachments';
import { addItemToGrid, cloneGrid, gridValue } from './inventory';
import type { AttachmentSlot, SaveData } from './types';
import type { UidMaker } from './inventory';

/**
 * Default merchant stock. First 5 are the v1.0 listings (unchanged); the next
 * 14 are v1.1 additions (content-economy.md §7).
 */
export const SHOP_STOCK: readonly ItemId[] = [
  'weapon_pistol',
  'armor_light',
  'ammo_pistol',
  'ammo_rifle',
  'med_bandage',
  'ammo_556',
  'ammo_shell',
  'ammo_heavy',
  'weapon_revolver',
  'weapon_shotgun',
  'weapon_carbine',
  'armor_scout',
  'armor_medium',
  'med_spray',
  'att_red_dot',
  'att_ext_mag',
  'att_foregrip',
  'att_light_stock',
  'lockpick',
];

/** Ammunition item id consumed by the starter-kit sidearm (resolved from data). */
export const STARTER_AMMO_ITEM_ID: string = (() => {
  const weaponId = getItemDef(ECONOMY.starterKit.sidearmItemId).weaponId ?? '';
  return isWeaponId(weaponId) ? WEAPON_SPECS[weaponId].ammoId : 'ammo_pistol';
})();

/** Medical item id granted by the starter kit (matches DATA items + save.ts defaults). */
export const STARTER_BANDAGE_ITEM_ID = 'med_bandage';

/** Deep copy of a SaveData payload (plain JSON fields). */
export function cloneSaveData(save: SaveData): SaveData {
  const weaponMods: Record<string, Partial<Record<AttachmentSlot, string>>> = {};
  for (const [weaponUid, slots] of Object.entries(save.weaponMods)) {
    weaponMods[weaponUid] = { ...slots };
  }
  return {
    version: 1,
    money: save.money,
    stash: cloneGrid(save.stash),
    loadout: {
      primaryItemUid: save.loadout.primaryItemUid,
      sidearmItemUid: save.loadout.sidearmItemUid,
      armorItemUid: save.loadout.armorItemUid,
      ammo: { ...save.loadout.ammo },
      medical: { ...save.loadout.medical },
      throwable: { ...save.loadout.throwable },
      tools: { ...save.loadout.tools },
    },
    stats: { ...save.stats },
    settings: { ...save.settings },
    weaponMods,
    collection: { ...save.collection },
  };
}

/** Merchant buy-back total for `count` units: `floor(value * count * sellRate)`. */
export function sellValue(itemId: string, count = 1): number {
  const def = getItemDef(itemId);
  if (!Number.isFinite(count)) return 0;
  const units = Math.floor(count);
  if (units <= 0) return 0;
  return Math.floor(def.value * units * ECONOMY.sellRate);
}

/**
 * Merchant sale price for `count` units (default 1 unit). Normally `value * count`;
 * if `ECONOMY.sellRate` were tuned very high, adjusts upward so the buy/sell spread
 * always stays >= `ECONOMY.minTradeSpread` and sale price < purchase price.
 */
export function buyPrice(itemId: string, count = 1): number {
  const def = getItemDef(itemId);
  if (!Number.isFinite(count)) return 0;
  const units = Math.floor(count);
  if (units <= 0) return 0;
  const base = def.value * units;
  const spreadFloor = sellValue(itemId, units) / (1 - ECONOMY.minTradeSpread);
  return Math.ceil(Math.max(base, spreadFloor));
}

function cheapestWeaponBuyPrice(): number {
  let cheapest = Infinity;
  for (const item of Object.values(ITEM_DEFS)) {
    if (item.category === 'weapon') {
      cheapest = Math.min(cheapest, buyPrice(item.id, 1));
    }
  }
  return Number.isFinite(cheapest) ? cheapest : 0;
}

/**
 * Maximum money at which the player still counts as "资金不足" for a starter kit:
 * below the cheapest buyable weapon (currently the pistol, 180).
 */
export const STARTER_KIT_MAX_MONEY: number = cheapestWeaponBuyPrice();

/**
 * Affordability check. Supports either form:
 * - `canBuy(save, moneyAmount)` — is `save.money >= moneyAmount`?
 * - `canBuy(save, itemId, count = 1)` — can the player afford that purchase?
 */
export function canBuy(save: SaveData, itemOrMoney: string | number, count = 1): boolean {
  if (!Number.isFinite(save.money) || save.money < 0) return false;
  if (typeof itemOrMoney === 'number') {
    return Number.isFinite(itemOrMoney) && itemOrMoney >= 0 && save.money >= itemOrMoney;
  }
  if (!isItemId(itemOrMoney) || !Number.isInteger(count) || count <= 0) return false;
  return save.money >= buyPrice(itemOrMoney, count);
}

/**
 * Pure purchase: returns a NEW `SaveData` with money deducted and items added to
 * `stash`, or `null` on failure (insufficient funds, invalid count/item, or not
 * enough stash space for the whole order — all-or-nothing, never partial charges).
 */
export function buyItem(
  save: SaveData,
  itemId: string,
  count = 1,
  uidMaker?: UidMaker,
): SaveData | null {
  if (!canBuy(save, itemId, count)) return null;
  const cost = buyPrice(itemId, count);
  if (save.money - cost < 0) return null;

  const next = cloneSaveData(save);
  const leftover = addItemToGrid(next.stash, itemId, count, uidMaker);
  if (leftover > 0) return null;

  next.money = save.money - cost;
  return next;
}

/**
 * Pure sale of units from a stash stack. `uidOrItemId` prefers matching a stack
 * `uid` first, then falls back to the first stack with that `itemId`. `count`
 * defaults to the whole stack. Must satisfy `1 <= count <= stack.count`; returns
 * `null` (no change) on invalid input, preventing negative money or negative stacks.
 */
export function sellItem(save: SaveData, uidOrItemId: string, count?: number): SaveData | null {
  const index = findSellableIndex(save, uidOrItemId);
  if (index < 0) return null;
  const target = save.stash.items[index];
  if (target === undefined) return null;

  // Never sell a weapon with mounted attachments or an attachment in use.
  if (isSellBlockedByMods(save, target.uid)) return null;

  const units = count ?? target.count;
  if (!Number.isInteger(units) || units <= 0 || units > target.count) return null;

  const revenue = sellValue(target.itemId, units);
  const next = cloneSaveData(save);
  const nextStack = next.stash.items[index];
  if (nextStack === undefined) return null;
  nextStack.count -= units;
  if (nextStack.count === 0) {
    next.stash.items.splice(index, 1);
  }
  next.money = save.money + revenue;
  return next;
}

function findSellableIndex(save: SaveData, uidOrItemId: string): number {
  const byUid = save.stash.items.findIndex((stack) => stack.uid === uidOrItemId);
  if (byUid >= 0) return byUid;
  return save.stash.items.findIndex((stack) => stack.itemId === uidOrItemId);
}

function hasUsableWeaponOrArmor(save: SaveData): boolean {
  // Loadout slots reference ItemStack uids, and equipped stacks live in `stash`.
  for (const stack of save.stash.items) {
    if (stack.count <= 0 || !isItemId(stack.itemId)) continue;
    const category = getItemDef(stack.itemId).category;
    if (category === 'weapon' || category === 'armor') return true;
  }
  return false;
}

/**
 * Starter kit eligibility: only when the player has no usable weapon/armor and
 * cannot afford one even after selling everything in the stash.
 *
 * Total wealth = `money + gridValue(stash)` (base value; selling only recovers
 * ~70%, buying costs 100%, so trading can never increase it). Eligibility needs
 * total wealth below `STARTER_KIT_MAX_MONEY` (the cheapest weapon's buy price).
 *
 * Anti-abuse without extra SaveData fields:
 * - after a grant the stash gains 332 base value (> 180), so the player is
 *   immediately ineligible; liquidating the whole kit yields 231 money, still
 *   above 180 — even converting money into other goods keeps wealth >= 180.
 * - re-claiming is only possible after genuinely losing gear/value (e.g. a raid
 *   death), never by selling or shuffling the kit between money and items.
 */
export function canClaimStarterKit(save: SaveData): boolean {
  if (!Number.isFinite(save.money)) return false;
  if (hasUsableWeaponOrArmor(save)) return false;
  const wealth = save.money + gridValue(save.stash);
  return Number.isFinite(wealth) && wealth < STARTER_KIT_MAX_MONEY;
}

/**
 * Returns a new `SaveData` containing the starter kit in `stash` when eligible.
 * When ineligible, returns an unchanged deep copy (safe for repeated UI clicks).
 * Uses `ECONOMY.starterKit` (pistol + pistolAmmo + bandages) and grants no money.
 */
export function grantStarterKit(save: SaveData, uidMaker?: UidMaker): SaveData {
  const next = cloneSaveData(save);
  if (!canClaimStarterKit(save)) return next;

  const kit = ECONOMY.starterKit;
  addItemToGrid(next.stash, kit.sidearmItemId, 1, uidMaker);
  addItemToGrid(next.stash, STARTER_AMMO_ITEM_ID, kit.pistolAmmo, uidMaker);
  addItemToGrid(next.stash, STARTER_BANDAGE_ITEM_ID, kit.bandages, uidMaker);

  return next;
}
