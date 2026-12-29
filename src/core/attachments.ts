/**
 * Gun attachment rules and effective weapon stat resolution. Pure TypeScript,
 * immutable `SaveData` in and out: failures return `{ ok: false, error }` and
 * never mutate the input save. Equipped attachments stay in `stash`; only
 * `save.weaponMods[weaponUid][slot]` pointers change.
 *
 * Note on ids: `weaponMods` values are attachment ItemStack `uid`s in `stash`
 * (design §0/§4). Because `resolveWeaponSpec` also has a compact 3-argument
 * form without a `stash`, its value resolution tries:
 *   1. `stash` stack lookup by uid (when `stash` is passed), then
 *   2. interpreting the value directly as an attachment itemId.
 * Callers holding a `SaveData` should prefer `resolveWeaponSpecForSave` (or pass
 * `save.stash` as the 4th argument) so stack uids always resolve correctly.
 */

import { ITEM_DEFS, isItemId } from '../data/items';
import { isWeaponId, WEAPON_SPECS } from '../data/weapons';
import { cloneGrid } from './inventory';
import type {
  AttachmentMods,
  AttachmentSlot,
  AttachmentSpec,
  GridState,
  ItemDef,
  ItemStack,
  SaveData,
  WeaponClass,
  WeaponModsState,
  WeaponSpec,
} from './types';

export const ATTACHMENT_SLOTS: readonly AttachmentSlot[] = [
  'sight',
  'muzzle',
  'magazine',
  'grip',
  'stock',
];

const ATTACHMENT_SLOT_SET: ReadonlySet<string> = new Set<string>(ATTACHMENT_SLOTS);

export function isAttachmentSlot(value: unknown): value is AttachmentSlot {
  return typeof value === 'string' && ATTACHMENT_SLOT_SET.has(value);
}

export type AttachModError =
  | 'missing'
  | 'not_weapon'
  | 'not_attachment'
  | 'incompatible'
  | 'slot_occupied'
  | 'already_attached';

export type AttachModResult =
  | { readonly ok: true; readonly save: SaveData }
  | { readonly ok: false; readonly error: AttachModError };

export type DetachModError = 'missing' | 'not_weapon' | 'not_attached';

export type DetachModResult =
  | { readonly ok: true; readonly save: SaveData }
  | { readonly ok: false; readonly error: DetachModError };

export type ResolvedWeaponSpec = WeaponSpec & { readonly noiseMul: number };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneModsRecord(mods: WeaponModsState | undefined | null): WeaponModsState {
  const out: WeaponModsState = {};
  if (mods === undefined || mods === null || !isPlainObject(mods)) return out;
  for (const [weaponUid, entry] of Object.entries(mods)) {
    if (!isPlainObject(entry)) continue;
    const copy: Partial<Record<AttachmentSlot, string>> = {};
    for (const slot of ATTACHMENT_SLOTS) {
      const uid = entry[slot];
      if (typeof uid === 'string') copy[slot] = uid;
    }
    if (Object.keys(copy).length > 0) out[weaponUid] = copy;
  }
  return out;
}

function cloneSaveForMods(save: SaveData, weaponMods: WeaponModsState): SaveData {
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

function findStackByUid(stash: GridState, uid: string): ItemStack | undefined {
  return stash.items.find((stack) => stack.uid === uid);
}

function getItemDefSafe(itemId: string): ItemDef | null {
  if (!isItemId(itemId)) return null;
  return (ITEM_DEFS as Readonly<Record<string, ItemDef>>)[itemId] ?? null;
}

function getAttachmentSpec(itemId: string): AttachmentSpec | null {
  const def = getItemDefSafe(itemId);
  if (def === null || def.category !== 'attachment' || def.attachment === undefined) {
    return null;
  }
  return def.attachment;
}

/** WeaponSpec for a stack (by its weaponId), or null when not a known weapon. */
function weaponSpecForStack(stack: ItemStack): WeaponSpec | null {
  const def = getItemDefSafe(stack.itemId);
  if (def === null || def.category !== 'weapon') return null;
  const weaponId = def.weaponId ?? '';
  if (!isWeaponId(weaponId)) return null;
  return WEAPON_SPECS[weaponId];
}

function lookupWeaponSpec(itemIdOrWeaponId: string): WeaponSpec {
  if (isWeaponId(itemIdOrWeaponId)) {
    return WEAPON_SPECS[itemIdOrWeaponId];
  }
  const def = getItemDefSafe(itemIdOrWeaponId);
  const weaponId = def?.weaponId ?? '';
  if (def?.category === 'weapon' && isWeaponId(weaponId)) {
    return WEAPON_SPECS[weaponId];
  }
  throw new Error(`Unknown weapon item/spec id: ${itemIdOrWeaponId}`);
}

function isCompatible(spec: AttachmentSpec, weaponClass: WeaponClass): boolean {
  return spec.fits === 'all' || spec.fits.includes(weaponClass);
}

function setOfInstalledAttachmentUids(mods: WeaponModsState): Set<string> {
  const out = new Set<string>();
  for (const entry of Object.values(mods)) {
    if (!isPlainObject(entry)) continue;
    for (const slot of ATTACHMENT_SLOTS) {
      const uid = entry[slot];
      if (typeof uid === 'string' && uid.length > 0) out.add(uid);
    }
  }
  return out;
}

/**
 * Install an attachment into a weapon slot. Pointer-only: both stacks remain
 * in `stash` in their original positions. Validation order:
 * missing -> not_weapon -> not_attachment -> incompatible -> slot_occupied / already_attached.
 * A slot occupied by a different attachment returns `slot_occupied`; re-mounting
 * an attachment that is already installed (anywhere) returns `already_attached`.
 */
export function attachMod(
  save: SaveData,
  weaponUid: string,
  attachmentUid: string,
): AttachModResult {
  if (typeof weaponUid !== 'string' || typeof attachmentUid !== 'string') {
    return { ok: false, error: 'missing' };
  }
  const weaponStack = findStackByUid(save.stash, weaponUid);
  if (weaponStack === undefined) return { ok: false, error: 'missing' };
  const weaponSpec = weaponSpecForStack(weaponStack);
  if (weaponSpec === null) return { ok: false, error: 'not_weapon' };

  const attachmentStack = findStackByUid(save.stash, attachmentUid);
  if (attachmentStack === undefined) return { ok: false, error: 'missing' };
  const attachmentSpec = getAttachmentSpec(attachmentStack.itemId);
  if (attachmentSpec === null) return { ok: false, error: 'not_attachment' };

  if (!isCompatible(attachmentSpec, weaponSpec.class)) {
    return { ok: false, error: 'incompatible' };
  }

  const mods = save.weaponMods ?? {};
  const weaponEntry = mods[weaponUid];
  const current = weaponEntry?.[attachmentSpec.slot];
  if (typeof current === 'string') {
    return { ok: false, error: current === attachmentUid ? 'already_attached' : 'slot_occupied' };
  }
  if (setOfInstalledAttachmentUids(mods).has(attachmentUid)) {
    return { ok: false, error: 'already_attached' };
  }

  const nextMods: WeaponModsState = cloneModsRecord(mods);
  nextMods[weaponUid] = { ...nextMods[weaponUid], [attachmentSpec.slot]: attachmentUid };
  return { ok: true, save: cloneSaveForMods(save, nextMods) };
}

/**
 * Remove one attachment pointer from a weapon slot. The attachment ItemStack is
 * not touched and stays in `stash`. `detachMod` never auto-equips another item.
 */
export function detachMod(
  save: SaveData,
  weaponUid: string,
  slot: AttachmentSlot | string,
): DetachModResult {
  if (typeof weaponUid !== 'string') return { ok: false, error: 'missing' };
  const weaponStack = findStackByUid(save.stash, weaponUid);
  if (weaponStack === undefined) return { ok: false, error: 'missing' };
  if (weaponSpecForStack(weaponStack) === null) return { ok: false, error: 'not_weapon' };
  if (!isAttachmentSlot(slot)) return { ok: false, error: 'not_attached' };

  const mods = save.weaponMods ?? {};
  const entry = mods[weaponUid];
  if (entry === undefined || typeof entry[slot] !== 'string') {
    return { ok: false, error: 'not_attached' };
  }

  const nextMods: WeaponModsState = {};
  for (const [key, value] of Object.entries(mods)) {
    if (key !== weaponUid) {
      nextMods[key] = { ...value };
      continue;
    }
    const rest: Partial<Record<AttachmentSlot, string>> = { ...value };
    delete rest[slot];
    if (Object.keys(rest).length > 0) nextMods[key] = rest;
  }
  return { ok: true, save: cloneSaveForMods(save, nextMods) };
}

function stashItemsOf(
  stash: GridState | readonly ItemStack[] | null | undefined,
): readonly ItemStack[] {
  if (stash === null || stash === undefined) return [];
  if (Array.isArray(stash)) return stash;
  const grid = stash as GridState;
  return Array.isArray(grid.items) ? grid.items : [];
}

/**
 * Clean, defensive `weaponMods`: only keeps entries whose key is a weapon uid in
 * `stash`, whose slot matches the attachment's own slot, whose attachment uid
 * is a valid attachment stack in `stash`, and which is compatible with the
 * weapon class. Each attachment stack may be mounted at most once; duplicates
 * after the first (deterministic weapon-key order) are dropped. Empty weapons
 * and non-object inputs yield `{}`.
 */
export function validateWeaponMods(
  raw: unknown,
  stash: GridState | readonly ItemStack[] | null | undefined,
): WeaponModsState {
  if (!isPlainObject(raw)) return {};
  const byUid = new Map<string, ItemStack>();
  for (const stack of stashItemsOf(stash)) {
    if (!isPlainObject(stack)) continue;
    if (typeof stack.uid === 'string' && stack.uid.length > 0 && !byUid.has(stack.uid)) {
      byUid.set(stack.uid, stack as ItemStack);
    }
  }

  const out: WeaponModsState = {};
  const usedAttachmentUids = new Set<string>();

  for (const weaponUid of Object.keys(raw).sort()) {
    const weaponStack = byUid.get(weaponUid);
    if (weaponStack === undefined) continue;
    const weaponSpec = weaponSpecForStack(weaponStack);
    if (weaponSpec === null) continue;

    const candidate = raw[weaponUid];
    if (!isPlainObject(candidate)) continue;

    const kept: Partial<Record<AttachmentSlot, string>> = {};
    for (const slot of ATTACHMENT_SLOTS) {
      const attachmentUid = candidate[slot];
      if (typeof attachmentUid !== 'string') continue;
      if (usedAttachmentUids.has(attachmentUid)) continue;
      const attStack = byUid.get(attachmentUid);
      if (attStack === undefined) continue;
      const spec = getAttachmentSpec(attStack.itemId);
      if (spec === null) continue;
      if (spec.slot !== slot) continue;
      if (!isCompatible(spec, weaponSpec.class)) continue;
      kept[slot] = attachmentUid;
      usedAttachmentUids.add(attachmentUid);
    }
    if (Object.keys(kept).length > 0) out[weaponUid] = kept;
  }

  return out;
}

function hasAnyInstalledMod(entry: unknown): boolean {
  if (!isPlainObject(entry)) return false;
  for (const slot of ATTACHMENT_SLOTS) {
    const v = entry[slot];
    if (typeof v === 'string' && v.length > 0) return true;
  }
  return false;
}

/**
 * True when `uidOrItemId` resolves to a weapon that has at least one installed
 * attachment, or to an attachment currently mounted on any weapon.
 */
export function isSellBlockedByMods(save: SaveData, uidOrItemId: string): boolean {
  if (typeof uidOrItemId !== 'string') return false;
  const stack =
    findStackByUid(save.stash, uidOrItemId) ??
    save.stash.items.find((s) => s.itemId === uidOrItemId);
  if (stack === undefined) return false;

  const def = getItemDefSafe(stack.itemId);
  if (def === null) return false;

  const mods = save.weaponMods ?? {};
  if (def.category === 'weapon') {
    return hasAnyInstalledMod(mods[stack.uid]);
  }
  if (def.category === 'attachment') {
    return setOfInstalledAttachmentUids(mods).has(stack.uid);
  }
  return false;
}

/** Shallow copy of the mounted attachment uids for a weapon uid ({} when none). */
export function getWeaponModsFor(
  save: SaveData,
  weaponUid: string | null | undefined,
): Partial<Record<AttachmentSlot, string>> {
  if (typeof weaponUid !== 'string') return {};
  const entry = save.weaponMods?.[weaponUid];
  if (!isPlainObject(entry)) return {};
  const out: Partial<Record<AttachmentSlot, string>> = {};
  for (const slot of ATTACHMENT_SLOTS) {
    const uid = entry[slot];
    if (typeof uid === 'string' && uid.length > 0) out[slot] = uid;
  }
  return out;
}

/** Number of installed attachments on a weapon uid. */
export function countInstalledMods(save: SaveData, weaponUid: string): number {
  return Object.keys(getWeaponModsFor(save, weaponUid)).length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Remove binary floating-point residue (e.g. 2.4000000000000004 -> 2.4). */
function cleanFloat(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

interface ModTotals {
  damagePct: number;
  spreadAdd: number;
  fireIntervalPct: number;
  magazineAdd: number;
  reloadPct: number;
  rangePct: number;
  noisePct: number;
}

/**
 * Effective weapon stats for an itemId (or WeaponSpec id). All attachment mods
 * are summed first, then applied once with the design formula. With no mounted
 * mods the returned spec is field-for-field identical to `WEAPON_SPECS` (plus
 * `noiseMul: 1`).
 *
 * @param stash Optional stash (`GridState` or stack array) used to resolve
 *   attachment stack uids in `weaponMods` to their itemIds.
 */
export function resolveWeaponSpec(
  itemId: string,
  weaponUid?: string | null,
  weaponMods?: WeaponModsState | null,
  stash?: GridState | readonly ItemStack[] | null,
): ResolvedWeaponSpec {
  const base = lookupWeaponSpec(itemId);
  const totals: ModTotals = {
    damagePct: 0,
    spreadAdd: 0,
    fireIntervalPct: 0,
    magazineAdd: 0,
    reloadPct: 0,
    rangePct: 0,
    noisePct: 0,
  };

  if (
    weaponUid !== null &&
    weaponUid !== undefined &&
    weaponUid !== '' &&
    weaponMods !== undefined &&
    weaponMods !== null
  ) {
    const mounted = weaponMods[weaponUid];
    if (isPlainObject(mounted)) {
      const byUid = new Map<string, ItemStack>();
      for (const stack of stashItemsOf(stash)) {
        if (!byUid.has(stack.uid)) byUid.set(stack.uid, stack);
      }
      for (const slot of ATTACHMENT_SLOTS) {
        const value = mounted[slot];
        if (typeof value !== 'string' || value.length === 0) continue;
        const stack = byUid.get(value);
        const spec = getAttachmentSpec(stack !== undefined ? stack.itemId : value);
        if (spec === null || spec.slot !== slot || !isCompatible(spec, base.class)) continue;
        const m: AttachmentMods = spec.mods;
        totals.damagePct += m.damagePct ?? 0;
        totals.spreadAdd += m.spreadAdd ?? 0;
        totals.fireIntervalPct += m.fireIntervalPct ?? 0;
        totals.magazineAdd += m.magazineAdd ?? 0;
        totals.reloadPct += m.reloadPct ?? 0;
        totals.rangePct += m.rangePct ?? 0;
        totals.noisePct += m.noisePct ?? 0;
      }
    }
  }

  return {
    ...base,
    damage: Math.max(1, Math.round(base.damage * (1 + totals.damagePct))),
    spreadDeg: clamp(cleanFloat(base.spreadDeg + totals.spreadAdd), 0.25, 30),
    fireIntervalMs: Math.max(50, Math.round(base.fireIntervalMs * (1 + totals.fireIntervalPct))),
    magazineSize: Math.max(1, base.magazineSize + totals.magazineAdd),
    reloadMs: Math.max(300, Math.round(base.reloadMs * (1 + totals.reloadPct))),
    maxRange: Math.max(100, Math.round(base.maxRange * (1 + totals.rangePct))),
    noiseMul: clamp(cleanFloat(1 + totals.noisePct), 0.35, 1.5),
  };
}

/**
 * Save-aware convenience wrapper around `resolveWeaponSpec` that resolves
 * attachment stack uids through `save.stash` automatically.
 */
export function resolveWeaponSpecForSave(
  save: Pick<SaveData, 'weaponMods' | 'stash'>,
  itemId: string,
  weaponUid?: string | null,
): ResolvedWeaponSpec {
  return resolveWeaponSpec(itemId, weaponUid, save.weaponMods, save.stash);
}
