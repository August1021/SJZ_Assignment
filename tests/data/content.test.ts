import { describe, expect, it } from 'vitest';
import { ITEM_DEFS, getItemDef, itemFootprint } from '../../src/data/items';
import type { ItemId } from '../../src/data/items';
import { WEAPON_SPECS, isWeaponId } from '../../src/data/weapons';
import { SHOP_STOCK } from '../../src/core/economy';
import { LOOT_TABLES } from '../../src/data/lootTables';
import { createDefaultSave } from '../../src/core/save';
import type { ItemCategory, ItemDef, WeaponClass, WeaponSpec } from '../../src/core/types';

const WEAPON_CLASSES: readonly WeaponClass[] = [
  'pistol',
  'smg',
  'shotgun',
  'carbine',
  'rifle',
  'assault',
  'dmr',
  'sniper',
  'lmg',
];

const KNOWN_ICONS = new Set([
  'pickup_ammo',
  'pickup_medkit',
  'pickup_bandage',
  'pickup_armor',
  'pickup_grenade',
  'pickup_valuable',
  'pickup_keycard',
  'pickup_pistol',
  'pickup_rifle',
  'pickup_ration',
]);

function byCategory(category: ItemCategory): ItemDef[] {
  const all: readonly ItemDef[] = Object.values(ITEM_DEFS);
  return all.filter((def) => def.category === category);
}

function fitsIn(width: number, height: number, itemId: string): boolean {
  for (const rotated of [false, true]) {
    const fp = itemFootprint(itemId, rotated);
    if (fp.width <= width && fp.height <= height) return true;
  }
  return false;
}

describe('v1.1 content data scale and contracts', () => {
  it('has the designed catalogue sizes', () => {
    expect(Object.keys(WEAPON_SPECS)).toHaveLength(13);
    expect(byCategory('weapon')).toHaveLength(13);
    expect(byCategory('ammo')).toHaveLength(5);
    expect(byCategory('armor')).toHaveLength(6);
    expect(byCategory('medical')).toHaveLength(5);
    expect(byCategory('attachment')).toHaveLength(11);
    expect(byCategory('collectible')).toHaveLength(6);
    expect(byCategory('tool')).toHaveLength(3);
    expect(byCategory('valuable')).toHaveLength(19); // 9 legacy + 10 new
    expect(byCategory('throwable')).toHaveLength(1);
  });

  it('ItemId is derived from ITEM_DEFS and all iconKeys are existing project textures', () => {
    const checkId = (id: ItemId): string => id;
    expect(checkId('weapon_sniper')).toBe('weapon_sniper');
    expect(checkId('col_city_seal')).toBe('col_city_seal');
    for (const def of Object.values(ITEM_DEFS)) {
      expect(KNOWN_ICONS.has(def.iconKey), `${def.id} icon ${def.iconKey}`).toBe(true);
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
      expect(def.value).toBeGreaterThan(0);
      expect(def.stackMax).toBeGreaterThanOrEqual(1);
      // Everything must fit inside the 6x4 backpack.
      expect(fitsIn(6, 4, def.id), `${def.id} must fit 6x4`).toBe(true);
      expect(/[一-龥]/.test(def.name)).toBe(true);
    }
  });

  it('keeps the 3 legacy weapons unchanged except adding class', () => {
    const legacy = {
      weapon_pistol: {
        damage: 18,
        fireIntervalMs: 240,
        magazineSize: 12,
        reloadMs: 1100,
        bulletSpeed: 800,
        spreadDeg: 5,
        maxRange: 600,
        ammoId: 'ammo_pistol',
        slot: 'sidearm',
        class: 'pistol',
      },
      weapon_smg: {
        damage: 11,
        fireIntervalMs: 70,
        magazineSize: 32,
        reloadMs: 1500,
        bulletSpeed: 850,
        spreadDeg: 8,
        maxRange: 600,
        ammoId: 'ammo_pistol',
        slot: 'primary',
        class: 'smg',
      },
      weapon_rifle: {
        damage: 24,
        fireIntervalMs: 120,
        magazineSize: 30,
        reloadMs: 1900,
        bulletSpeed: 1000,
        spreadDeg: 4,
        maxRange: 900,
        ammoId: 'ammo_rifle',
        slot: 'primary',
        class: 'rifle',
      },
    } as const;
    for (const [id, expected] of Object.entries(legacy)) {
      expect(WEAPON_SPECS[id as keyof typeof WEAPON_SPECS]).toMatchObject(expected);
      const item = getItemDef(id);
      expect(item.value).toBe(id === 'weapon_pistol' ? 180 : id === 'weapon_smg' ? 520 : 720);
    }
    const pistol: WeaponSpec = WEAPON_SPECS.weapon_pistol;
    expect(pistol.pellets).toBeUndefined();
  });

  it('every weapon has valid class/slot/ammo and matching ItemDef', () => {
    const ammoIds = new Set(byCategory('ammo').map((a) => a.id));
    for (const spec of Object.values(WEAPON_SPECS)) {
      expect(WEAPON_CLASSES).toContain(spec.class);
      expect(['primary', 'sidearm']).toContain(spec.slot);
      expect(ammoIds.has(spec.ammoId), `${spec.id} ammo ${spec.ammoId}`).toBe(true);
      const item = getItemDef(spec.id);
      expect(item.category).toBe('weapon');
      expect(item.weaponId).toBe(spec.id);
      expect(item.rotatable).toBe(true);
      expect(item.stackMax).toBe(1);
      expect(item.name).toBe(spec.name);
    }
  });

  it('defines the exact 10 new weapons per design table', () => {
    const expected: Record<
      string,
      {
        slot: string;
        cls: WeaponClass;
        dmg: number;
        pellets?: number;
        intMs: number;
        mag: number;
        reload: number;
        speed: number;
        spread: number;
        range: number;
        ammo: string;
        q: string;
        value: number;
        w: number;
        h: number;
      }
    > = {
      weapon_revolver: {
        slot: 'sidearm',
        cls: 'pistol',
        dmg: 34,
        intMs: 360,
        mag: 6,
        reload: 1500,
        speed: 900,
        spread: 3.5,
        range: 650,
        ammo: 'ammo_pistol',
        q: 'green',
        value: 300,
        w: 2,
        h: 1,
      },
      weapon_auto_pistol: {
        slot: 'sidearm',
        cls: 'pistol',
        dmg: 12,
        intMs: 90,
        mag: 18,
        reload: 1500,
        speed: 850,
        spread: 7.5,
        range: 500,
        ammo: 'ammo_pistol',
        q: 'blue',
        value: 460,
        w: 2,
        h: 1,
      },
      weapon_carbine: {
        slot: 'primary',
        cls: 'carbine',
        dmg: 20,
        intMs: 150,
        mag: 20,
        reload: 1600,
        speed: 950,
        spread: 3,
        range: 800,
        ammo: 'ammo_556',
        q: 'green',
        value: 500,
        w: 3,
        h: 2,
      },
      weapon_shotgun: {
        slot: 'primary',
        cls: 'shotgun',
        dmg: 8,
        pellets: 8,
        intMs: 800,
        mag: 5,
        reload: 2500,
        speed: 780,
        spread: 15,
        range: 360,
        ammo: 'ammo_shell',
        q: 'blue',
        value: 620,
        w: 4,
        h: 2,
      },
      weapon_smg2: {
        slot: 'primary',
        cls: 'smg',
        dmg: 15,
        intMs: 65,
        mag: 40,
        reload: 1800,
        speed: 900,
        spread: 6.5,
        range: 620,
        ammo: 'ammo_pistol',
        q: 'blue',
        value: 760,
        w: 3,
        h: 2,
      },
      weapon_dmr: {
        slot: 'primary',
        cls: 'dmr',
        dmg: 48,
        intMs: 420,
        mag: 10,
        reload: 2200,
        speed: 1250,
        spread: 1.2,
        range: 1100,
        ammo: 'ammo_rifle',
        q: 'purple',
        value: 900,
        w: 4,
        h: 2,
      },
      weapon_assault: {
        slot: 'primary',
        cls: 'assault',
        dmg: 27,
        intMs: 100,
        mag: 30,
        reload: 2100,
        speed: 1050,
        spread: 4.2,
        range: 900,
        ammo: 'ammo_556',
        q: 'purple',
        value: 980,
        w: 4,
        h: 2,
      },
      weapon_shotgun_auto: {
        slot: 'primary',
        cls: 'shotgun',
        dmg: 8,
        pellets: 6,
        intMs: 420,
        mag: 8,
        reload: 3000,
        speed: 800,
        spread: 13,
        range: 400,
        ammo: 'ammo_shell',
        q: 'purple',
        value: 1050,
        w: 4,
        h: 2,
      },
      weapon_lmg: {
        slot: 'primary',
        cls: 'lmg',
        dmg: 23,
        intMs: 85,
        mag: 60,
        reload: 3800,
        speed: 950,
        spread: 6,
        range: 850,
        ammo: 'ammo_556',
        q: 'purple',
        value: 1150,
        w: 4,
        h: 2,
      },
      weapon_sniper: {
        slot: 'primary',
        cls: 'sniper',
        dmg: 92,
        intMs: 1250,
        mag: 4,
        reload: 3000,
        speed: 1400,
        spread: 0.5,
        range: 1300,
        ammo: 'ammo_heavy',
        q: 'gold',
        value: 1350,
        w: 4,
        h: 2,
      },
    };
    for (const [id, e] of Object.entries(expected)) {
      const spec: WeaponSpec = WEAPON_SPECS[id as keyof typeof WEAPON_SPECS];
      expect(spec).toBeDefined();
      expect(spec).toMatchObject({
        slot: e.slot,
        class: e.cls,
        damage: e.dmg,
        fireIntervalMs: e.intMs,
        magazineSize: e.mag,
        reloadMs: e.reload,
        bulletSpeed: e.speed,
        spreadDeg: e.spread,
        maxRange: e.range,
        ammoId: e.ammo,
      });
      expect(spec.pellets).toBe(e.pellets);
      const item = getItemDef(id);
      expect(item.quality).toBe(e.q);
      expect(item.value).toBe(e.value);
      expect(item.width).toBe(e.w);
      expect(item.height).toBe(e.h);
      expect(fitsIn(6, 4, id)).toBe(true);
      if (e.w === 4) expect(fitsIn(4, 2, id)).toBe(true); // 2x4 rotated fits secure? no, backpack
    }
    expect(isWeaponId('weapon_sniper')).toBe(true);
    expect(isWeaponId('weapon_nope')).toBe(false);
  });

  it('defines ammo values and stack limits per design', () => {
    const ammoSpec: Record<string, [string, number, number]> = {
      ammo_pistol: ['white', 90, 3],
      ammo_rifle: ['white', 60, 5],
      ammo_556: ['white', 60, 5],
      ammo_shell: ['green', 24, 12],
      ammo_heavy: ['purple', 12, 28],
    };
    for (const [id, [q, stackMax, value]] of Object.entries(ammoSpec)) {
      const def = getItemDef(id);
      expect(def.category).toBe('ammo');
      expect(def.quality).toBe(q);
      expect(def.stackMax).toBe(stackMax);
      expect(def.value).toBe(value);
      expect(def.rotatable).toBe(false);
      expect(itemFootprint(id, false)).toEqual({ width: 1, height: 1 });
    }
  });

  it('defines 6 armors with movement modifiers per design and old two unchanged', () => {
    expect(getItemDef('armor_light').armor).toEqual({ reduction: 0.25, durability: 80 });
    expect(getItemDef('armor_heavy').armor).toEqual({ reduction: 0.45, durability: 140 });
    expect(getItemDef('armor_scout').armor).toEqual({
      reduction: 0.2,
      durability: 65,
      moveSpeedPct: 0.06,
    });
    expect(getItemDef('armor_medium').armor).toEqual({ reduction: 0.34, durability: 110 });
    expect(getItemDef('armor_fortress').armor).toEqual({
      reduction: 0.52,
      durability: 180,
      moveSpeedPct: -0.07,
    });
    expect(getItemDef('armor_exo').armor).toEqual({
      reduction: 0.36,
      durability: 120,
      moveSpeedPct: 0.08,
      sprintDrainPct: -0.2,
    });
    const prices: Record<string, [string, number]> = {
      armor_light: ['green', 300],
      armor_scout: ['green', 340],
      armor_medium: ['blue', 520],
      armor_heavy: ['purple', 760],
      armor_fortress: ['purple', 1080],
      armor_exo: ['gold', 1450],
    };
    for (const [id, [q, value]] of Object.entries(prices)) {
      const def = getItemDef(id);
      expect(def.quality).toBe(q);
      expect(def.value).toBe(value);
      expect(itemFootprint(id, false)).toEqual({ width: 2, height: 2 });
    }
  });

  it('defines 5 medical items with new cap/gate/stim fields', () => {
    expect(getItemDef('med_bandage').medical).toEqual({ heal: 25, channelMs: 1200 });
    expect(getItemDef('medkit').medical).toEqual({ heal: 70, channelMs: 3000 });
    expect(getItemDef('med_spray').medical).toEqual({ heal: 15, channelMs: 500, healCap: 60 });
    expect(getItemDef('med_painkiller').medical).toEqual({
      heal: 50,
      channelMs: 1800,
      requiresHpBelow: 40,
    });
    expect(getItemDef('med_stim').medical).toEqual({
      heal: 8,
      channelMs: 600,
      staminaRestore: 55,
      usableAtFullHp: true,
    });
    for (const id of ['med_spray', 'med_painkiller', 'med_stim']) {
      expect(getItemDef(id).stackMax).toBe(2);
      expect(itemFootprint(id, false)).toEqual({ width: 1, height: 1 });
      expect(fitsIn(2, 1, id)).toBe(true);
    }
    expect(getItemDef('med_spray').value).toBe(70);
    expect(getItemDef('med_painkiller').value).toBe(150);
    expect(getItemDef('med_stim').value).toBe(120);
  });

  it('defines 11 attachments with legal slots/fits/mods and the exact fits lists', () => {
    const legalModKeys = new Set([
      'damagePct',
      'spreadAdd',
      'fireIntervalPct',
      'magazineAdd',
      'reloadPct',
      'rangePct',
      'noisePct',
    ]);
    const expectedFits: Record<string, [string, string, number, number, readonly string[]]> = {
      att_red_dot: [
        'sight',
        'green',
        160,
        0,
        ['smg', 'shotgun', 'carbine', 'rifle', 'assault', 'lmg'],
      ],
      att_scope: ['sight', 'blue', 340, 0, ['carbine', 'rifle', 'assault', 'dmr', 'sniper']],
      att_suppressor: [
        'muzzle',
        'purple',
        480,
        0,
        ['pistol', 'smg', 'carbine', 'rifle', 'assault', 'dmr', 'sniper'],
      ],
      att_compensator: [
        'muzzle',
        'blue',
        240,
        0,
        ['smg', 'shotgun', 'carbine', 'rifle', 'assault', 'dmr', 'lmg'],
      ],
      att_choke: ['muzzle', 'blue', 220, 0, ['shotgun']],
      att_ext_mag: ['magazine', 'green', 180, 0, ['smg', 'carbine', 'rifle', 'assault', 'dmr']],
      att_quick_mag: [
        'magazine',
        'blue',
        260,
        0,
        ['pistol', 'smg', 'carbine', 'rifle', 'assault', 'dmr', 'lmg'],
      ],
      att_foregrip: [
        'grip',
        'green',
        150,
        0,
        ['smg', 'shotgun', 'carbine', 'rifle', 'assault', 'lmg'],
      ],
      att_light_grip: [
        'grip',
        'blue',
        280,
        0,
        ['pistol', 'smg', 'carbine', 'rifle', 'assault', 'lmg'],
      ],
      att_light_stock: [
        'stock',
        'green',
        160,
        0,
        ['smg', 'shotgun', 'carbine', 'rifle', 'assault', 'dmr', 'lmg'],
      ],
      att_heavy_stock: [
        'stock',
        'blue',
        300,
        0,
        ['shotgun', 'carbine', 'rifle', 'assault', 'dmr', 'sniper', 'lmg'],
      ],
    };
    for (const [id, [slot, q, value, , fits]] of Object.entries(expectedFits)) {
      const def = getItemDef(id);
      expect(def.category).toBe('attachment');
      expect(def.quality).toBe(q);
      expect(def.value).toBe(value);
      expect(def.stackMax).toBe(1);
      expect(def.rotatable).toBe(false);
      expect(def.width).toBe(1);
      expect(def.height).toBe(1);
      expect(def.attachment?.slot).toBe(slot);
      expect(def.attachment?.fits).toEqual(fits);
      for (const f of def.attachment!.fits as readonly string[]) {
        expect(WEAPON_CLASSES).toContain(f);
      }
      for (const k of Object.keys(def.attachment!.mods)) expect(legalModKeys.has(k)).toBe(true);
    }
    expect(new Set(byCategory('attachment').map((a) => a.attachment!.slot))).toEqual(
      new Set(['sight', 'muzzle', 'magazine', 'grip', 'stock']),
    );
  });

  it('defines 10 new valuables with design values and sizes', () => {
    const vals: Record<string, [string, number, number, number, number]> = {
      cable_reel: ['white', 45, 1, 1, 2],
      gas_filter: ['white', 60, 1, 1, 2],
      solder_kit: ['green', 95, 1, 1, 1],
      lens: ['green', 130, 1, 1, 1],
      servo: ['blue', 210, 1, 2, 1],
      sample_case: ['blue', 260, 2, 1, 1],
      silver_ingot: ['purple', 380, 1, 1, 1],
      blueprint_tube: ['purple', 560, 2, 1, 1],
      signal_core: ['purple', 640, 1, 2, 1],
      amber_core: ['gold', 1100, 1, 2, 1],
    };
    for (const [id, [q, value, w, h, stack]] of Object.entries(vals)) {
      const def = getItemDef(id);
      expect(def.category).toBe('valuable');
      expect(def.quality).toBe(q);
      expect(def.value).toBe(value);
      expect(def.width).toBe(w);
      expect(def.height).toBe(h);
      expect(def.stackMax).toBe(stack);
      expect(SHOP_STOCK as readonly string[]).not.toContain(id); // pure loot value items
    }
  });

  it('defines 6 old_city collectibles (order 1–6) all fitting the 2x1 secure box', () => {
    const cols: Record<string, [string, number, number, number, number]> = {
      col_rail_ticket: ['white', 190, 1, 1, 1],
      col_glass_plate: ['blue', 420, 1, 1, 2],
      col_field_notes: ['blue', 560, 2, 1, 3],
      col_brass_compass: ['purple', 880, 1, 1, 4],
      col_film_reel: ['purple', 1200, 2, 1, 5],
      col_city_seal: ['gold', 2400, 2, 1, 6],
    };
    const orders = new Set<number>();
    for (const [id, [q, value, w, h, order]] of Object.entries(cols)) {
      const def = getItemDef(id);
      expect(def.category).toBe('collectible');
      expect(def.quality).toBe(q);
      expect(def.value).toBe(value);
      expect(def.width).toBe(w);
      expect(def.height).toBe(h);
      expect(def.stackMax).toBe(1);
      expect(def.rotatable).toBe(true);
      expect(def.collectible).toEqual({ setId: 'old_city', order });
      orders.add(order);
      expect(fitsIn(2, 1, id), `${id} fits secure 2x1`).toBe(true);
      expect(SHOP_STOCK as readonly string[]).not.toContain(id);
    }
    expect(orders.size).toBe(6);
  });

  it('defines keycards and lockpick as tools with keyItem specs', () => {
    expect(getItemDef('keycard_amber')).toMatchObject({
      category: 'tool',
      quality: 'green',
      value: 50,
      stackMax: 1,
      iconKey: 'pickup_keycard',
      keyItem: { kind: 'keycard', level: 1 },
    });
    expect(getItemDef('keycard_cobalt')).toMatchObject({
      category: 'tool',
      quality: 'blue',
      value: 60,
      stackMax: 1,
      iconKey: 'pickup_keycard',
      keyItem: { kind: 'keycard', level: 2 },
    });
    expect(getItemDef('lockpick')).toMatchObject({
      category: 'tool',
      quality: 'green',
      value: 60,
      stackMax: 5,
      keyItem: { kind: 'lockpick' },
    });
    // Cards only come from keycache tables, never the shop; lockpick is sold.
    expect(SHOP_STOCK as readonly string[]).not.toContain('keycard_amber');
    expect(SHOP_STOCK as readonly string[]).not.toContain('keycard_cobalt');
    expect(SHOP_STOCK as readonly string[]).toContain('lockpick');
    expect(LOOT_TABLES.keycache_amber.guaranteed).toEqual([{ itemId: 'keycard_amber', count: 1 }]);
    expect(LOOT_TABLES.keycache_cobalt.guaranteed).toEqual([
      { itemId: 'keycard_cobalt', count: 1 },
    ]);
  });

  it('default save starter remains unchanged', () => {
    const save = createDefaultSave();
    expect(save.money).toBe(0);
    expect(save.version).toBe(1);
    expect(save.stash.items).toHaveLength(1);
    expect(save.stash.items[0]).toMatchObject({ itemId: 'weapon_pistol', count: 1 });
    expect(save.loadout.ammo).toEqual({ ammo_pistol: 24 });
    expect(save.loadout.medical).toEqual({ med_bandage: 2 });
  });
});
