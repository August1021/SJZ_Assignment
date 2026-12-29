import type { ItemDef, ItemQuality } from '../core/types';

/** Human-readable labels for the five quality tiers. */
export const QUALITY_LABELS: Readonly<Record<ItemQuality, string>> = {
  white: '普通',
  green: '优良',
  blue: '稀有',
  purple: '史诗',
  gold: '传说',
};

/** Ordered rarity list (common → legendary). */
export const QUALITY_ORDER: readonly ItemQuality[] = ['white', 'green', 'blue', 'purple', 'gold'];

/**
 * Every item the player can carry, buy, loot or sell.
 *
 * `iconKey` always names a texture in `src/gfx/catalog.ts`; no external assets.
 * Footprints are in 32px inventory cells. `value` is per single unit.
 */
export const ITEM_DEFS = {
  weapon_rifle: {
    id: 'weapon_rifle',
    name: '山岩步枪',
    description: '沉重的自动步枪，中距离稳定，使用 7.62 步枪弹。',
    category: 'weapon',
    quality: 'blue',
    width: 4,
    height: 2,
    stackMax: 1,
    value: 720,
    rotatable: true,
    iconKey: 'pickup_rifle',
    weaponId: 'weapon_rifle',
  },
  weapon_smg: {
    id: 'weapon_smg',
    name: '蜂鸟冲锋枪',
    description: '射速极快、单发偏轻，使用 9mm 手枪弹。',
    category: 'weapon',
    quality: 'blue',
    width: 3,
    height: 2,
    stackMax: 1,
    value: 520,
    rotatable: true,
    iconKey: 'pickup_rifle',
    weaponId: 'weapon_smg',
  },
  weapon_pistol: {
    id: 'weapon_pistol',
    name: '铆钉手枪',
    description: '可靠的随身手枪，使用 9mm 手枪弹。',
    category: 'weapon',
    quality: 'green',
    width: 2,
    height: 1,
    stackMax: 1,
    value: 180,
    rotatable: true,
    iconKey: 'pickup_pistol',
    weaponId: 'weapon_pistol',
  },
  ammo_rifle: {
    id: 'ammo_rifle',
    name: '7.62 步枪弹',
    description: '山岩步枪使用的全威力步枪弹。',
    category: 'ammo',
    quality: 'white',
    width: 1,
    height: 1,
    stackMax: 60,
    value: 5,
    rotatable: false,
    iconKey: 'pickup_ammo',
  },
  ammo_pistol: {
    id: 'ammo_pistol',
    name: '9mm 手枪弹',
    description: '手枪与冲锋枪使用的轻量弹。',
    category: 'ammo',
    quality: 'white',
    width: 1,
    height: 1,
    stackMax: 90,
    value: 3,
    rotatable: false,
    iconKey: 'pickup_ammo',
  },
  armor_light: {
    id: 'armor_light',
    name: '轻型护甲',
    description: '减伤 25%，耐久 80。轻便，适合快速搜刮。',
    category: 'armor',
    quality: 'green',
    width: 2,
    height: 2,
    stackMax: 1,
    value: 300,
    rotatable: false,
    iconKey: 'pickup_armor',
    armor: { reduction: 0.25, durability: 80 },
  },
  armor_heavy: {
    id: 'armor_heavy',
    name: '重型护甲',
    description: '减伤 45%，耐久 140。占地方，但在核心区能保命。',
    category: 'armor',
    quality: 'purple',
    width: 2,
    height: 2,
    stackMax: 1,
    value: 760,
    rotatable: false,
    iconKey: 'pickup_armor',
    armor: { reduction: 0.45, durability: 140 },
  },
  med_bandage: {
    id: 'med_bandage',
    name: '绷带',
    description: '1.2 秒包扎，回复 25 点生命。',
    category: 'medical',
    quality: 'green',
    width: 1,
    height: 1,
    stackMax: 3,
    value: 40,
    rotatable: false,
    iconKey: 'pickup_bandage',
    medical: { heal: 25, channelMs: 1200 },
  },
  medkit: {
    id: 'medkit',
    name: '急救包',
    description: '3.0 秒使用，回复 70 点生命；使用时不能开枪。',
    category: 'medical',
    quality: 'blue',
    width: 2,
    height: 1,
    stackMax: 1,
    value: 160,
    rotatable: true,
    iconKey: 'pickup_medkit',
    medical: { heal: 70, channelMs: 3000 },
  },
  grenade: {
    id: 'grenade',
    name: '破片罐',
    description: '短引信范围伤害，可对敌人造成 55 点峰值伤害。',
    category: 'throwable',
    quality: 'blue',
    width: 1,
    height: 1,
    stackMax: 2,
    value: 110,
    rotatable: false,
    iconKey: 'pickup_grenade',
    throwable: { fuseMs: 1100, radius: 120, maxDamage: 55 },
  },
  scrap: {
    id: 'scrap',
    name: '废料',
    description: '拆解后的金属边角料，商人肯收。',
    category: 'valuable',
    quality: 'white',
    width: 1,
    height: 1,
    stackMax: 5,
    value: 22,
    rotatable: false,
    iconKey: 'pickup_valuable',
  },
  wire: {
    id: 'wire',
    name: '铜线圈',
    description: '从旧设备里拆出来的成卷铜线。',
    category: 'valuable',
    quality: 'green',
    width: 1,
    height: 1,
    stackMax: 3,
    value: 55,
    rotatable: false,
    iconKey: 'pickup_valuable',
  },
  battery: {
    id: 'battery',
    name: '电池组',
    description: '还可以充放电的模块化电池。',
    category: 'valuable',
    quality: 'green',
    width: 1,
    height: 1,
    stackMax: 2,
    value: 80,
    rotatable: false,
    iconKey: 'pickup_valuable',
  },
  circuit: {
    id: 'circuit',
    name: '电路板',
    description: '密密麻麻的焊点，值不少钱。',
    category: 'valuable',
    quality: 'blue',
    width: 1,
    height: 2,
    stackMax: 1,
    value: 140,
    rotatable: true,
    iconKey: 'pickup_valuable',
  },
  toolbox: {
    id: 'toolbox',
    name: '工具箱',
    description: '沉甸甸的旧工具箱，有时比里面的东西值钱。',
    category: 'valuable',
    quality: 'blue',
    width: 2,
    height: 1,
    stackMax: 1,
    value: 210,
    rotatable: true,
    iconKey: 'pickup_valuable',
  },
  watch: {
    id: 'watch',
    name: '旧手表',
    description: '停摆了，但机芯仍有收藏价值。',
    category: 'valuable',
    quality: 'purple',
    width: 1,
    height: 1,
    stackMax: 1,
    value: 260,
    rotatable: false,
    iconKey: 'pickup_valuable',
  },
  gold_bar: {
    id: 'gold_bar',
    name: '金条',
    description: '沉甸甸的高价值硬通货。',
    category: 'valuable',
    quality: 'gold',
    width: 2,
    height: 1,
    stackMax: 1,
    value: 650,
    rotatable: true,
    iconKey: 'pickup_valuable',
  },
  core_chip: {
    id: 'core_chip',
    name: '核心芯片',
    description: '核心区最值钱的战利品，只有极少数保险箱内藏有。',
    category: 'valuable',
    quality: 'gold',
    width: 1,
    height: 1,
    stackMax: 1,
    value: 900,
    rotatable: false,
    iconKey: 'pickup_valuable',
  },
  ration: {
    id: 'ration',
    name: '压缩口粮',
    description: '味道一般，但总有人需要。',
    category: 'valuable',
    quality: 'white',
    width: 1,
    height: 1,
    stackMax: 2,
    value: 35,
    rotatable: false,
    iconKey: 'pickup_ration',
  },
} as const satisfies Readonly<Record<string, ItemDef>>;

export type ItemId = keyof typeof ITEM_DEFS;

const ITEM_ID_SET: ReadonlySet<string> = new Set(Object.keys(ITEM_DEFS));

export function isItemId(value: string): value is ItemId {
  return ITEM_ID_SET.has(value);
}

/** Look up an item definition, throwing a useful message on bad data. */
export function getItemDef(itemId: string): ItemDef {
  const def = (ITEM_DEFS as Readonly<Record<string, ItemDef>>)[itemId];
  if (def === undefined) {
    throw new Error(`Unknown item id: ${itemId}`);
  }
  return def;
}

/** Width/height of an item instance after rotation. */
export function itemFootprint(itemId: string, rotated: boolean): { width: number; height: number } {
  const def = getItemDef(itemId);
  if (def.rotatable && rotated) {
    return { width: def.height, height: def.width };
  }
  return { width: def.width, height: def.height };
}

/** Display value of one stack (`value` is per unit). */
export function stackValue(item: { itemId: string; count: number }): number {
  return getItemDef(item.itemId).value * item.count;
}
