import { ECONOMY, STASH } from '../data/balance';
import { getItemDef, isItemId, itemFootprint } from '../data/items';
import { validateWeaponMods } from './attachments';
import type {
  GridState,
  ItemStack,
  LifetimeStats,
  LoadoutState,
  SaveData,
  SettingsState,
} from './types';

/** Minimal storage contract compatible with window.localStorage. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SAVE_KEY = 'sjz_save_v1';
export const DEFAULT_SAVE_KEY = SAVE_KEY;
export const CORRUPT_BACKUP_SUFFIX = '.corrupt';

export const STARTER_PISTOL_UID = 'starter-pistol-1';

/**
 * Default save layout (GDD §5, ECONOMY.starterKit):
 * - version: 1, money: ECONOMY.starterMoney (0).
 * - stash: 12x8 GridState holding the single source of truth for item stacks.
 *   The starter pistol stack lives in `stash.items` at (0,0).
 * - loadout:
 *     primaryItemUid: null
 *     sidearmItemUid: 'starter-pistol-1' -> uid of the pistol stack in stash.items
 *     armorItemUid: null
 *     ammo: { ammo_pistol: 24 }        (carried loose rounds, NOT duplicated in stash)
 *     medical: { med_bandage: 2 }      (carried consumables, NOT duplicated in stash)
 *     throwable: {}
 * - stats: all zero; settings: { muted: false, tutorialSeen: false }.
 *
 * Because the pistol uid is referenced by `sidearmItemUid` (not copied), the save
 * can enter a raid immediately without duplicating items, and having a weapon
 * prevents starter-kit farming.
 */
export function createDefaultLoadout(sidearmUid: string | null = STARTER_PISTOL_UID): LoadoutState {
  return {
    primaryItemUid: null,
    sidearmItemUid: sidearmUid,
    armorItemUid: null,
    ammo: { ammo_pistol: ECONOMY.starterKit.pistolAmmo },
    medical: { med_bandage: ECONOMY.starterKit.bandages },
    throwable: {},
    tools: {},
  };
}

export function createDefaultSave(): SaveData {
  const pistolItemId = ECONOMY.starterKit.sidearmItemId;
  const pistolStack: ItemStack = {
    uid: STARTER_PISTOL_UID,
    itemId: pistolItemId,
    x: 0,
    y: 0,
    rotated: false,
    count: 1,
  };
  const loadout = createDefaultLoadout(STARTER_PISTOL_UID);
  return {
    version: 1,
    money: ECONOMY.starterMoney,
    stash: {
      width: STASH.width,
      height: STASH.height,
      items: [pistolStack],
    },
    loadout: {
      ...loadout,
      sidearmItemUid: loadout.sidearmItemUid ?? STARTER_PISTOL_UID,
    },
    stats: {
      raids: 0,
      extracts: 0,
      deaths: 0,
      timeouts: 0,
      kills: 0,
      lootValue: 0,
    },
    settings: { muted: false, tutorialSeen: false },
    weaponMods: {},
    collection: {},
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

function nonNegMoney(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

function intInRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const n = Math.floor(value);
  if (n < min || n > max) return fallback;
  return n;
}

function cleanCountRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isPlainObject(raw)) return out;
  for (const key of Object.keys(raw).sort()) {
    const value = raw[key];
    if (!isItemId(key)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    out[key] = Math.min(Math.floor(value), 999_999);
  }
  return out;
}

function sanitizeLoadout(raw: unknown): LoadoutState {
  const obj = isPlainObject(raw) ? raw : {};
  const uidOrNull = (v: unknown): string | null =>
    typeof v === 'string' && v.trim().length > 0 ? v : null;
  return {
    primaryItemUid: uidOrNull(obj.primaryItemUid),
    sidearmItemUid: uidOrNull(obj.sidearmItemUid),
    armorItemUid: uidOrNull(obj.armorItemUid),
    ammo: cleanCountRecord(obj.ammo),
    medical: cleanCountRecord(obj.medical),
    throwable: cleanCountRecord(obj.throwable),
    tools: cleanCountRecord(obj.tools),
  };
}

function sanitizeStats(raw: unknown): LifetimeStats {
  const obj = isPlainObject(raw) ? raw : {};
  return {
    raids: nonNegInt(obj.raids),
    extracts: nonNegInt(obj.extracts),
    deaths: nonNegInt(obj.deaths),
    timeouts: nonNegInt(obj.timeouts),
    kills: nonNegInt(obj.kills),
    lootValue: nonNegInt(obj.lootValue),
  };
}

function sanitizeSettings(raw: unknown): SettingsState {
  const obj = isPlainObject(raw) ? raw : {};
  const settings: SettingsState = {
    muted: typeof obj.muted === 'boolean' ? obj.muted : false,
    tutorialSeen: typeof obj.tutorialSeen === 'boolean' ? obj.tutorialSeen : false,
  };
  if (
    typeof obj.selectedMapId === 'string' &&
    obj.selectedMapId.trim().length > 0 &&
    obj.selectedMapId.length <= 128
  ) {
    settings.selectedMapId = obj.selectedMapId;
  }
  return settings;
}

/** Only `true` entries for known `collectible` items survive. */
function sanitizeCollection(raw: unknown): Record<string, true> {
  const out: Record<string, true> = {};
  if (!isPlainObject(raw)) return out;
  for (const key of Object.keys(raw).sort()) {
    if (raw[key] !== true || !isItemId(key)) continue;
    if (getItemDef(key).category !== 'collectible') continue;
    out[key] = true;
  }
  return out;
}

function footprintFits(
  width: number,
  height: number,
  occupied: Uint8Array,
  itemId: string,
  x: number,
  y: number,
  rotated: boolean,
): boolean {
  const fp = itemFootprint(itemId, rotated);
  if (x < 0 || y < 0 || x + fp.width > width || y + fp.height > height) return false;
  for (let cy = y; cy < y + fp.height; cy += 1) {
    for (let cx = x; cx < x + fp.width; cx += 1) {
      if (occupied[cy * width + cx] === 1) return false;
    }
  }
  return true;
}

function occupyCells(
  width: number,
  occupied: Uint8Array,
  itemId: string,
  x: number,
  y: number,
  rotated: boolean,
  value: 0 | 1,
): void {
  const fp = itemFootprint(itemId, rotated);
  for (let cy = y; cy < y + fp.height; cy += 1) {
    for (let cx = x; cx < x + fp.width; cx += 1) {
      occupied[cy * width + cx] = value;
    }
  }
}

function findFreeSpot(
  width: number,
  height: number,
  occupied: Uint8Array,
  itemId: string,
  preferRotated: boolean,
): { x: number; y: number; rotated: boolean } | null {
  const def = getItemDef(itemId);
  const rotations = def.rotatable ? [preferRotated, !preferRotated] : [preferRotated];
  for (const rotated of rotations) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (footprintFits(width, height, occupied, itemId, x, y, rotated)) {
          return { x, y, rotated };
        }
      }
    }
  }
  return null;
}

/** Sanitize stash grid, dropping unknown items and relocating overlaps safely. */
function sanitizeGrid(raw: unknown): GridState {
  const obj = isPlainObject(raw) ? raw : {};
  const width = intInRange(obj.width, 1, 64, STASH.width);
  const height = intInRange(obj.height, 1, 64, STASH.height);
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const occupied = new Uint8Array(width * height);
  const usedUids = new Set<string>();
  const items: ItemStack[] = [];

  for (const entry of rawItems) {
    if (!isPlainObject(entry)) continue;
    const itemId = entry.itemId;
    if (typeof itemId !== 'string' || !isItemId(itemId)) continue;
    const def = getItemDef(itemId);

    const rawCount = entry.count;
    const count =
      typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 1
        ? Math.min(def.stackMax, Math.floor(rawCount))
        : 1;

    let uid =
      typeof entry.uid === 'string' && entry.uid.length > 0
        ? entry.uid
        : `item-${items.length + 1}`;
    let suffix = 2;
    const baseUid = uid;
    while (usedUids.has(uid)) {
      uid = `${baseUid}-${suffix}`;
      suffix += 1;
    }

    const reqRotated = entry.rotated === true && def.rotatable;
    const rawX = typeof entry.x === 'number' && Number.isFinite(entry.x) ? Math.floor(entry.x) : -1;
    const rawY = typeof entry.y === 'number' && Number.isFinite(entry.y) ? Math.floor(entry.y) : -1;

    let placement: { x: number; y: number; rotated: boolean } | null = null;
    if (footprintFits(width, height, occupied, itemId, rawX, rawY, reqRotated)) {
      placement = { x: rawX, y: rawY, rotated: reqRotated };
    } else {
      placement = findFreeSpot(width, height, occupied, itemId, reqRotated);
    }
    if (placement === null) continue;

    usedUids.add(uid);
    occupyCells(width, occupied, itemId, placement.x, placement.y, placement.rotated, 1);
    items.push({
      uid,
      itemId,
      x: placement.x,
      y: placement.y,
      rotated: placement.rotated,
      count,
    });
  }

  return { width, height, items };
}

/**
 * Validate unknown data and fill defaults. Never throws. Ensures version === 1,
 * finite non-negative money/stats, valid stash items (no overlaps / unknown ids),
 * and well-typed loadout references and count maps.
 */
export function validateSave(raw: unknown): SaveData {
  if (!isPlainObject(raw)) return createDefaultSave();
  const defaults = createDefaultSave();
  const stash = raw.stash === undefined ? defaults.stash : sanitizeGrid(raw.stash);
  return {
    version: 1,
    money: nonNegMoney(raw.money, defaults.money),
    stash,
    loadout: raw.loadout === undefined ? defaults.loadout : sanitizeLoadout(raw.loadout),
    stats: raw.stats === undefined ? defaults.stats : sanitizeStats(raw.stats),
    settings: raw.settings === undefined ? defaults.settings : sanitizeSettings(raw.settings),
    weaponMods: validateWeaponMods(raw.weaponMods, stash),
    collection: sanitizeCollection(raw.collection),
  };
}

/**
 * Migration hook for pre-v1 / unversioned payloads. Maps a few plausible legacy
 * field names (`gold`/`cash` -> `money`, `inventory` -> `stash`) and delegates to
 * `validateSave`. Unknown future versions are normalized to version 1 safely.
 */
export function migrateSave(raw: unknown): SaveData {
  if (!isPlainObject(raw)) return createDefaultSave();
  if (raw.version === 1) return validateSave(raw);

  const migrated: Record<string, unknown> = { ...raw, version: 1 };
  if (migrated.money === undefined) {
    if (typeof raw.gold === 'number') migrated.money = raw.gold;
    else if (typeof raw.cash === 'number') migrated.money = raw.cash;
  }
  if (migrated.stash === undefined && isPlainObject(raw.inventory)) {
    migrated.stash = raw.inventory;
  }
  return validateSave(migrated);
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    const g = globalThis as { localStorage?: StorageLike | null | undefined };
    return g.localStorage ?? null;
  } catch {
    return null;
  }
}

function backupAndResetCorrupted(
  store: StorageLike,
  key: string,
  raw: string,
  fallback: SaveData,
): void {
  try {
    store.setItem(`${key}${CORRUPT_BACKUP_SUFFIX}`, raw);
  } catch {
    // Backup best-effort only (quota / privacy mode).
  }
  writeSave(fallback, store, key);
}

/**
 * Load save from storage. Never throws, never depends on window directly.
 * - Missing key or unavailable storage -> default save.
 * - Corrupted JSON or non-object payload -> backed up to `${key}.corrupt`,
 *   key reset to a fresh default save, and default returned.
 * - Valid but partial object -> defaults filled per field.
 */
export function loadSave(storage?: StorageLike, key: string = SAVE_KEY): SaveData {
  const store = resolveStorage(storage);
  if (store === null) return createDefaultSave();

  let raw: string | null = null;
  try {
    raw = store.getItem(key);
  } catch {
    return createDefaultSave();
  }

  if (raw === null || raw === undefined) return createDefaultSave();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const fallback = createDefaultSave();
    backupAndResetCorrupted(store, key, raw, fallback);
    return fallback;
  }

  if (!isPlainObject(parsed)) {
    const fallback = createDefaultSave();
    backupAndResetCorrupted(store, key, raw, fallback);
    return fallback;
  }

  return migrateSave(parsed);
}

/** Persist validated save JSON. Returns false instead of throwing on failure. */
export function writeSave(save: SaveData, storage?: StorageLike, key: string = SAVE_KEY): boolean {
  const store = resolveStorage(storage);
  if (store === null) return false;
  try {
    store.setItem(key, JSON.stringify(validateSave(save)));
    return true;
  } catch {
    return false;
  }
}

/** Clear stored key and write a fresh default save. Returns the new default. */
export function resetSave(storage?: StorageLike, key: string = SAVE_KEY): SaveData {
  const store = resolveStorage(storage);
  const fresh = createDefaultSave();
  if (store !== null) {
    try {
      store.removeItem(key);
    } catch {
      // Ignore removal errors; still attempt overwrite below.
    }
    writeSave(fresh, store, key);
  }
  return fresh;
}

/** Export human-readable formatted JSON of the validated save. */
export function exportSave(save: SaveData): string {
  return JSON.stringify(validateSave(save), null, 2);
}

/**
 * Import JSON text produced by exportSave (or compatible object). Malformed
 * JSON returns a fresh default save instead of throwing or crashing UI.
 */
export function importSave(json: string): SaveData {
  if (typeof json !== 'string') return createDefaultSave();
  try {
    return migrateSave(JSON.parse(json));
  } catch {
    return createDefaultSave();
  }
}

/** Resolve a loadout uid reference against stash items (convenience for Meta UI). */
export function findStashItemByUid(save: SaveData, uid: string | null): ItemStack | null {
  if (uid === null) return null;
  return save.stash.items.find((item) => item.uid === uid) ?? null;
}
