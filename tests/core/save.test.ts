import { describe, expect, it } from 'vitest';
import {
  CORRUPT_BACKUP_SUFFIX,
  SAVE_KEY,
  createDefaultSave,
  exportSave,
  findStashItemByUid,
  importSave,
  loadSave,
  resetSave,
  validateSave,
  writeSave,
  type StorageLike,
} from '../../src/core/save';
import { ECONOMY, STASH } from '../../src/data/balance';
import { isItemId } from '../../src/data/items';

function createFakeStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>;
} {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem(key: string): string | null {
      return Object.prototype.hasOwnProperty.call(data, key) ? (data[key] ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data[key] = String(value);
    },
    removeItem(key: string): void {
      delete data[key];
    },
  };
}

describe('save', () => {
  it('creates a playable default save with pistol stack + loadout uid + ammo/bandages', () => {
    const save = createDefaultSave();
    expect(save.version).toBe(1);
    expect(save.money).toBe(ECONOMY.starterMoney);
    expect(save.money).toBeGreaterThanOrEqual(0);
    expect(save.stash.width).toBe(STASH.width);
    expect(save.stash.height).toBe(STASH.height);

    const equipped = findStashItemByUid(save, save.loadout.sidearmItemUid);
    expect(equipped).not.toBeNull();
    expect(equipped?.itemId).toBe(ECONOMY.starterKit.sidearmItemId);
    expect(equipped?.count).toBe(1);
    expect(save.loadout.ammo.ammo_pistol).toBe(ECONOMY.starterKit.pistolAmmo);
    expect(save.loadout.medical.med_bandage).toBe(ECONOMY.starterKit.bandages);
    expect(save.stats.raids).toBe(0);
  });

  it('round-trips write/load and export/import without losing fields', () => {
    const store = createFakeStorage();
    const save = createDefaultSave();
    save.money = 420;
    expect(writeSave(save, store)).toBe(true);

    const loaded = loadSave(store);
    expect(loaded).toEqual(save);
    expect(loaded).not.toBe(save);

    const json = exportSave(loaded);
    const imported = importSave(json);
    expect(imported).toEqual(loaded);
  });

  it('returns default on empty storage without throwing', () => {
    const store = createFakeStorage();
    expect(loadSave(store)).toEqual(createDefaultSave());
    expect(loadSave(undefined, SAVE_KEY)).toBeDefined();
  });

  it('recovers corrupted JSON with a backup and resets stored value', () => {
    const store = createFakeStorage({ [SAVE_KEY]: '{broken json!!!' });
    const loaded = loadSave(store);
    expect(loaded).toEqual(createDefaultSave());
    expect(store.data[`${SAVE_KEY}${CORRUPT_BACKUP_SUFFIX}`]).toBe('{broken json!!!');
    // Stored key is now valid JSON of default save
    expect(JSON.parse(store.data[SAVE_KEY] ?? 'null')).toEqual(createDefaultSave());
    // Second load is clean default too
    expect(loadSave(store)).toEqual(createDefaultSave());
  });

  it('handles storage throwing on getItem/setItem/removeItem without crashing', () => {
    const throwing: StorageLike = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceeded');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    expect(loadSave(throwing)).toEqual(createDefaultSave());
    expect(writeSave(createDefaultSave(), throwing)).toBe(false);
    expect(resetSave(throwing)).toEqual(createDefaultSave());
  });

  it('fills defaults and sanitizes invalid fields in validateSave', () => {
    const raw = {
      version: 99,
      money: -50,
      stash: {
        width: 12,
        height: 8,
        items: [
          { uid: 'a', itemId: 'weapon_pistol', x: 0, y: 0, rotated: false, count: 1 },
          // Overlaps item a -> relocated to free cell
          { uid: 'a', itemId: 'weapon_pistol', x: 0, y: 0, rotated: false, count: 1 },
          // Unknown item dropped
          { uid: 'bad', itemId: 'not_an_item', x: 0, y: 0, rotated: false, count: 1 },
          // Out of bounds relocated into grid
          { uid: 'c', itemId: 'ammo_pistol', x: 999, y: 999, rotated: false, count: 500 },
        ],
      },
      loadout: { sidearmItemUid: 123, ammo: { ammo_pistol: 15, fake_ammo: 3, medkit: -2 } },
      stats: { kills: 4.8, deaths: -1 },
      settings: { muted: true },
    };
    const validated = validateSave(raw);
    expect(validated.version).toBe(1);
    expect(validated.money).toBe(0);
    expect(validated.stash.items).toHaveLength(3);
    expect(new Set(validated.stash.items.map((i) => i.uid)).size).toBe(3);
    for (const item of validated.stash.items) {
      expect(isItemId(item.itemId)).toBe(true);
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.y).toBeGreaterThanOrEqual(0);
    }
    expect(validated.loadout.sidearmItemUid).toBeNull();
    expect(validated.loadout.ammo).toEqual({ ammo_pistol: 15 });
    expect(validated.stats.kills).toBe(4);
    expect(validated.stats.deaths).toBe(0);
    expect(validated.settings.muted).toBe(true);
    expect(validated.settings.tutorialSeen).toBe(false);

    // Missing fields fall back to defaults
    expect(validateSave(null)).toEqual(createDefaultSave());
    expect(validateSave({})).toEqual(createDefaultSave());
  });

  it('resetSave clears and rewrites default; importSave handles garbage safely', () => {
    const store = createFakeStorage({ [SAVE_KEY]: '{"money":999}' });
    const fresh = resetSave(store);
    expect(fresh.money).toBe(createDefaultSave().money);
    expect(loadSave(store)).toEqual(fresh);

    expect(importSave('not json')).toEqual(createDefaultSave());
    expect(importSave('null')).toEqual(createDefaultSave());
  });

  it('defaults weaponMods and collection to {} and upgrades old v1.0 JSON without them', () => {
    const fresh = createDefaultSave();
    expect(fresh.weaponMods).toEqual({});
    expect(fresh.collection).toEqual({});

    const v10Json = JSON.stringify({
      version: 1,
      money: 777,
      stash: {
        width: 12,
        height: 8,
        items: [
          { uid: 'old-pistol', itemId: 'weapon_pistol', x: 0, y: 0, rotated: false, count: 1 },
          { uid: 'old-ammo', itemId: 'ammo_pistol', x: 2, y: 0, rotated: false, count: 40 },
        ],
      },
      loadout: {
        primaryItemUid: null,
        sidearmItemUid: 'old-pistol',
        armorItemUid: null,
        ammo: { ammo_pistol: 24 },
        medical: { med_bandage: 2 },
        throwable: {},
      },
      stats: { raids: 3, extracts: 2, deaths: 1, timeouts: 0, kills: 7, lootValue: 1200 },
      settings: { muted: true, tutorialSeen: true },
    });

    const store = createFakeStorage({ [SAVE_KEY]: v10Json });
    const loaded = loadSave(store);
    expect(loaded.weaponMods).toEqual({});
    expect(loaded.collection).toEqual({});
    expect(loaded.money).toBe(777);
    expect(loaded.stash.items).toHaveLength(2);
    expect(loaded.loadout.sidearmItemUid).toBe('old-pistol');
    expect(loaded.stats.kills).toBe(7);
    expect(loaded.settings.muted).toBe(true);
    expect(loaded.settings.tutorialSeen).toBe(true);
    expect(loaded.version).toBe(1);

    const imported = importSave(v10Json);
    expect(imported.weaponMods).toEqual({});
    expect(imported.collection).toEqual({});
    expect(imported.money).toBe(777);
  });

  it('filters broken weaponMods / collection and round-trips valid ones', () => {
    const raw = {
      version: 1,
      money: 500,
      stash: {
        width: 12,
        height: 8,
        items: [
          { uid: 'w-assault', itemId: 'weapon_assault', x: 0, y: 0, rotated: false, count: 1 },
          { uid: 'w-pistol', itemId: 'weapon_pistol', x: 4, y: 0, rotated: false, count: 1 },
          { uid: 'att-scope', itemId: 'att_scope', x: 0, y: 4, rotated: false, count: 1 },
          { uid: 'att-dot', itemId: 'att_red_dot', x: 1, y: 4, rotated: false, count: 1 },
          { uid: 'ammo-stack', itemId: 'ammo_pistol', x: 2, y: 4, rotated: false, count: 10 },
        ],
      },
      weaponMods: {
        'w-assault': {
          sight: 'att-scope', // valid
          muzzle: 'att-dot', // wrong: att-dot is a sight, not a muzzle
        },
        'w-pistol': {
          sight: 'att-dot', // invalid: red dot does not fit pistol
        },
        'ghost-weapon': { sight: 'att-scope' },
      },
      collection: {
        col_rail_ticket: true,
        col_city_seal: false, // not true
        weapon_pistol: true, // not a collectible
        not_an_item: true,
      },
      settings: { muted: false, tutorialSeen: false, selectedMapId: 'old_town' },
    };

    const validated = validateSave(raw);
    expect(validated.weaponMods).toEqual({ 'w-assault': { sight: 'att-scope' } });
    expect(validated.collection).toEqual({ col_rail_ticket: true });
    expect(validated.settings.selectedMapId).toBe('old_town');
    // loadout omitted -> filled with defaults.
    expect(validated.loadout).toEqual(createDefaultSave().loadout);

    const roundTrip = importSave(exportSave(validated));
    expect(roundTrip).toEqual(validated);
    expect(roundTrip.weaponMods['w-assault']?.sight).toBe('att-scope');
    expect(roundTrip.collection.col_rail_ticket).toBe(true);
  });

  it('drops duplicate attachment uids mounted on more than one weapon and wrong-type values', () => {
    const raw = {
      ...createDefaultSave(),
      stash: {
        width: 12,
        height: 8,
        items: [
          { uid: 'w1', itemId: 'weapon_carbine', x: 0, y: 0, rotated: false, count: 1 },
          { uid: 'w2', itemId: 'weapon_carbine', x: 4, y: 0, rotated: false, count: 1 },
          { uid: 'a1', itemId: 'att_red_dot', x: 0, y: 3, rotated: false, count: 1 },
        ],
      },
      weaponMods: {
        w1: { sight: 'a1' },
        w2: { sight: 'a1' },
        notAWeapon: 'nope',
        alsoBad: { sight: 42 },
      } as unknown as Record<string, Record<string, string>>,
      collection: [],
    };
    const validated = validateSave(raw);
    expect(validated.weaponMods).toEqual({ w1: { sight: 'a1' } });
    expect(validated.collection).toEqual({});
  });

  it('sanitizes and round-trips optional loadout.tools (lockpicks) without touching defaults', () => {
    expect(createDefaultSave().loadout.tools).toEqual({});
    const raw = {
      ...createDefaultSave(),
      loadout: {
        ...createDefaultSave().loadout,
        tools: { lockpick: 3, unknown_item: 5, ammo_pistol: -1 },
      },
    };
    const validated = validateSave(raw);
    expect(validated.loadout.tools).toEqual({ lockpick: 3 });
    const roundTrip = importSave(exportSave(validated));
    expect(roundTrip.loadout.tools).toEqual({ lockpick: 3 });
  });
});
