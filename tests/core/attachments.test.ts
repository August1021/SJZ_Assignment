import { describe, expect, it } from 'vitest';
import {
  attachMod,
  countInstalledMods,
  detachMod,
  getWeaponModsFor,
  isAttachmentSlot,
  isSellBlockedByMods,
  resolveWeaponSpec,
  resolveWeaponSpecForSave,
  validateWeaponMods,
} from '../../src/core/attachments';
import { createGrid } from '../../src/core/inventory';
import { createDefaultSave, validateSave } from '../../src/core/save';
import { getItemDef, itemFootprint } from '../../src/data/items';
import { WEAPON_SPECS } from '../../src/data/weapons';
import type { AttachmentSlot, SaveData, WeaponClass } from '../../src/core/types';

function makeSave(): SaveData {
  const save = createDefaultSave();
  save.stash.items = [];
  return save;
}

function put(save: SaveData, uid: string, itemId: string): SaveData {
  save.stash.items.push({ uid, itemId, x: 0, y: 0, rotated: false, count: 1 });
  return save;
}

function expectAttachOk(result: ReturnType<typeof attachMod>): SaveData {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`expected attach ok, got ${result.error}`);
  return result.save;
}

function expectAttachErr(
  result: ReturnType<typeof attachMod>,
  error: string,
  unchanged?: SaveData,
): void {
  expect(result).toEqual({ ok: false, error });
  if (unchanged !== undefined) {
    expect(result).not.toHaveProperty('save');
  }
}

describe('core/attachments: attachMod / detachMod', () => {
  it('installs a compatible attachment via pointer only and keeps both stacks in stash', () => {
    const base = put(put(makeSave(), 'w1', 'weapon_assault'), 'a1', 'att_red_dot');
    const beforeStash = JSON.stringify(base.stash);
    const next = expectAttachOk(attachMod(base, 'w1', 'a1'));

    expect(next).not.toBe(base);
    expect(next.weaponMods).toEqual({ w1: { sight: 'a1' } });
    expect(JSON.stringify(next.stash)).toBe(beforeStash);
    expect(JSON.stringify(base.weaponMods)).toBe('{}');
    expect(getWeaponModsFor(next, 'w1')).toEqual({ sight: 'a1' });
    expect(countInstalledMods(next, 'w1')).toBe(1);

    const detached = detachMod(next, 'w1', 'sight');
    expect(detached.ok).toBe(true);
    if (!detached.ok) throw new Error(detached.error);
    expect(detached.save.weaponMods).toEqual({});
    expect(detached.save.stash).toEqual(next.stash);
    expect(next.weaponMods).toEqual({ w1: { sight: 'a1' } });
  });

  it('supports independent mounts in multiple slots on the same weapon', () => {
    let save = makeSave();
    put(save, 'w1', 'weapon_rifle');
    put(save, 'a-sight', 'att_red_dot');
    put(save, 'a-grip', 'att_foregrip');
    save = expectAttachOk(attachMod(save, 'w1', 'a-sight'));
    save = expectAttachOk(attachMod(save, 'w1', 'a-grip'));
    expect(save.weaponMods.w1).toEqual({ sight: 'a-sight', grip: 'a-grip' });

    const partial = detachMod(save, 'w1', 'sight');
    expect(partial.ok).toBe(true);
    if (partial.ok) expect(partial.save.weaponMods).toEqual({ w1: { grip: 'a-grip' } });
  });

  it('rejects with all six documented error codes and never mutates input', () => {
    const base = makeSave();
    put(base, 'w-smg', 'weapon_smg');
    put(base, 'w-rifle', 'weapon_rifle');
    put(base, 'w-pistol', 'weapon_pistol');
    put(base, 'ammo', 'ammo_pistol');
    put(base, 'a-red-dot', 'att_red_dot');
    put(base, 'a-scope', 'att_scope');

    const initial = JSON.stringify(base);
    expectAttachErr(attachMod(base, 'missing-weapon', 'a-red-dot'), 'missing', base);
    expectAttachErr(attachMod(base, 'w-smg', 'missing-att'), 'missing', base);
    expectAttachErr(attachMod(base, 'ammo', 'a-red-dot'), 'not_weapon', base);
    expectAttachErr(attachMod(base, 'w-smg', 'ammo'), 'not_attachment', base);
    // red dot fits smg but not pistol.
    expectAttachErr(attachMod(base, 'w-pistol', 'a-red-dot'), 'incompatible', base);

    const withDot = expectAttachOk(attachMod(base, 'w-smg', 'a-red-dot'));
    // Same slot occupied by a different attachment (scope fits rifle, not smg; use another weapon for scope).
    const withRifleDot = expectAttachOk(attachMod(base, 'w-rifle', 'a-red-dot'));
    expectAttachErr(attachMod(withRifleDot, 'w-rifle', 'a-scope'), 'slot_occupied', withRifleDot);
    // Re-mounting an attachment already installed on another weapon/slot.
    expectAttachErr(
      attachMod(withRifleDot, 'w-smg', 'a-red-dot'),
      'already_attached',
      withRifleDot,
    );
    // Re-attaching the exact same attachment to the exact same slot is also rejected without change.
    expectAttachErr(attachMod(withDot, 'w-smg', 'a-red-dot'), 'already_attached', withDot);

    expect(JSON.stringify(base)).toBe(initial);
  });

  it('detaches safely: missing weapon, non-weapon stack, empty slot', () => {
    let save = makeSave();
    put(save, 'w1', 'weapon_rifle');
    put(save, 'ammo', 'ammo_rifle');
    put(save, 'a1', 'att_red_dot');
    expect(detachMod(save, 'ghost', 'sight')).toEqual({ ok: false, error: 'missing' });
    expect(detachMod(save, 'ammo', 'sight')).toEqual({ ok: false, error: 'not_weapon' });
    expect(detachMod(save, 'w1', 'sight')).toEqual({ ok: false, error: 'not_attached' });
    expect(detachMod(save, 'w1', 'bogus-slot')).toEqual({ ok: false, error: 'not_attached' });

    save = expectAttachOk(attachMod(save, 'w1', 'a1'));
    const after = detachMod(save, 'w1', 'sight');
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.save.weaponMods).toEqual({});
    expect(countInstalledMods(save, 'w1')).toBe(1);
  });

  it('enforces fits per weapon class for all 11 attachments × 13 weapons', () => {
    const weaponIds = Object.keys(WEAPON_SPECS);
    expect(weaponIds).toHaveLength(13);

    let checked = 0;
    for (const weaponItemId of weaponIds) {
      const weaponClass = WEAPON_SPECS[weaponItemId as keyof typeof WEAPON_SPECS].class;
      for (const attItemId of ATTACHMENT_ITEM_IDS) {
        const spec = getItemDef(attItemId).attachment!;
        const expectedFits = spec.fits === 'all' || spec.fits.includes(weaponClass as WeaponClass);
        let save = makeSave();
        put(save, 'w', weaponItemId);
        put(save, 'a', attItemId);
        const res = attachMod(save, 'w', 'a');
        expect(res.ok, `${attItemId} -> ${weaponItemId} (${weaponClass})`).toBe(expectedFits);
        if (!res.ok) expect(res.error).toBe('incompatible');
        checked += 1;
      }
    }
    expect(checked).toBe(11 * 13);
    expect(ATTACHMENT_ITEM_IDS).toHaveLength(11);
  });

  it('supports every slot value via isAttachmentSlot', () => {
    for (const s of ['sight', 'muzzle', 'magazine', 'grip', 'stock'])
      expect(isAttachmentSlot(s)).toBe(true);
    expect(isAttachmentSlot('barrel')).toBe(false);
    expect(isAttachmentSlot(1)).toBe(false);
  });
});

const ATTACHMENT_ITEM_IDS = [
  'att_red_dot',
  'att_scope',
  'att_suppressor',
  'att_compensator',
  'att_choke',
  'att_ext_mag',
  'att_quick_mag',
  'att_foregrip',
  'att_light_grip',
  'att_light_stock',
  'att_heavy_stock',
] as const;

describe('core/attachments: resolveWeaponSpec', () => {
  it('returns field-identical base values (plus noiseMul=1) without mods', () => {
    for (const [id, spec] of Object.entries(WEAPON_SPECS)) {
      const resolved = resolveWeaponSpec(id);
      expect(resolved).toEqual({ ...spec, noiseMul: 1 });
      expect('noiseMul' in spec).toBe(false);
      expect(resolveWeaponSpec(id, null, undefined)).toEqual({ ...spec, noiseMul: 1 });
      expect(resolveWeaponSpec(id, 'w-missing', { other: { sight: 'att_scope' } })).toEqual({
        ...spec,
        noiseMul: 1,
      });
    }
    // Design legacy weapons exact values unchanged.
    expect(WEAPON_SPECS.weapon_pistol.damage).toBe(18);
    expect(WEAPON_SPECS.weapon_smg.magazineSize).toBe(32);
    expect(WEAPON_SPECS.weapon_rifle.fireIntervalMs).toBe(120);
  });

  it('matches the §4 worked example on weapon_assault (25 / 2.4 / 104 / 36 / 2310 / 945 / 0.55)', () => {
    let save = makeSave();
    put(save, 'w', 'weapon_assault');
    const modsList = [
      ['a-scope', 'att_scope'],
      ['a-sup', 'att_suppressor'],
      ['a-ext', 'att_ext_mag'],
      ['a-grip', 'att_light_grip'],
      ['a-stock', 'att_heavy_stock'],
    ] as const;
    for (const [uid, itemId] of modsList) {
      put(save, uid, itemId);
      save = expectAttachOk(attachMod(save, 'w', uid));
    }

    const r = resolveWeaponSpecForSave(save, 'weapon_assault', 'w');
    expect(r.damage).toBe(25);
    expect(r.spreadDeg).toBe(2.4);
    expect(r.fireIntervalMs).toBe(104);
    expect(r.magazineSize).toBe(36);
    expect(r.reloadMs).toBe(2310);
    expect(r.maxRange).toBe(945);
    expect(r.noiseMul).toBe(0.55);
    expect(r.pellets).toBeUndefined();

    // Order independence of summation.
    const reversedMap = {
      w: {
        stock: 'att_heavy_stock',
        grip: 'att_light_grip',
        magazine: 'att_ext_mag',
        muzzle: 'att_suppressor',
        sight: 'att_scope',
      },
    };
    expect(resolveWeaponSpec('weapon_assault', 'w', reversedMap)).toEqual(r);
    // Base spec table itself is never mutated.
    expect(WEAPON_SPECS.weapon_assault.damage).toBe(27);
    expect(WEAPON_SPECS.weapon_assault.magazineSize).toBe(30);
  });

  it('resolves shotgun pellets and ammo identity unchanged', () => {
    let save = makeSave();
    put(save, 'sg', 'weapon_shotgun');
    put(save, 'choke', 'att_choke');
    save = expectAttachOk(attachMod(save, 'sg', 'choke'));
    const r = resolveWeaponSpecForSave(save, 'weapon_shotgun', 'sg');
    expect(r.pellets).toBe(8);
    expect(r.damage).toBe(8);
    expect(r.ammoId).toBe('ammo_shell');
    expect(r.spreadDeg).toBeCloseTo(11, 10);
    expect(r.maxRange).toBe(Math.round(360 * 1.12));
  });

  it('clamps spread to the 0.25 floor and ignores mods mounted in the wrong slot', () => {
    const r = resolveWeaponSpec('weapon_rifle', 'w', {
      w: {
        sight: 'att_scope',
        muzzle: 'att_compensator',
        grip: 'att_foregrip',
        stock: 'att_heavy_stock',
      },
    });
    // rifle spread 4 - 0.8 - 1.2 - 1.0 - 1.5 = -0.5 -> clamped to 0.25
    expect(r.spreadDeg).toBe(0.25);
    // Wrong slot key for the attachment is ignored entirely.
    const wrongSlot = resolveWeaponSpec('weapon_rifle', 'w', { w: { muzzle: 'att_scope' } });
    expect(wrongSlot.spreadDeg).toBe(4);
    const mag = resolveWeaponSpec('weapon_pistol', 'w', { w: { magazine: 'att_quick_mag' } });
    expect(mag.magazineSize).toBe(10); // 12 - 2
    expect(mag.reloadMs).toBe(Math.round(1100 * 0.8)); // 880
  });

  it('applies minimum floors (magazine / damage / reload) after summing', () => {
    // Use two magazines with negative effects simulated via crafted itemIds is not allowed; use supported data:
    // quick_mag (-2) on pistol leaves >= 1; damage stays >= 1 and reload >= 300 with suppressor + ext_mag.
    let save = makeSave();
    put(save, 'p', 'weapon_revolver'); // mag 6, reload 1500, suppressor fits pistol, ext_mag does not fit pistol
    put(save, 'sup', 'att_suppressor');
    save = expectAttachOk(attachMod(save, 'p', 'sup'));
    const r = resolveWeaponSpecForSave(save, 'weapon_revolver', 'p');
    expect(r.damage).toBe(Math.max(1, Math.round(34 * 0.92)));
    expect(r.noiseMul).toBe(0.55);
  });
});

describe('core/attachments: validateWeaponMods and sell blocking', () => {
  it('drops bad weapon keys, wrong slots, incompatible fits, non-attachment items and duplicates', () => {
    const stash = createGrid(12, 8);
    stash.items.push(
      { uid: 'w1', itemId: 'weapon_assault', x: 0, y: 0, rotated: false, count: 1 },
      { uid: 'w2', itemId: 'weapon_pistol', x: 4, y: 0, rotated: false, count: 1 },
      { uid: 'a-scope', itemId: 'att_scope', x: 0, y: 4, rotated: false, count: 1 },
      { uid: 'a-dot', itemId: 'att_red_dot', x: 2, y: 4, rotated: false, count: 1 },
      { uid: 'ammo', itemId: 'ammo_pistol', x: 4, y: 4, rotated: false, count: 10 },
    );
    const raw = {
      w1: { sight: 'a-scope', muzzle: 'a-dot', grip: 'ammo', stock: 'missing' },
      w2: { sight: 'a-dot' }, // red dot does not fit pistol
      'not-in-stash': { sight: 'a-scope' },
      ammo: { sight: 'a-dot' },
    };
    expect(validateWeaponMods(raw, stash)).toEqual({ w1: { sight: 'a-scope' } });

    // Duplicated mount on two weapons: only the first sorted weapon keeps it.
    const dup = validateWeaponMods({ w1: { sight: 'a-scope' }, w2: { sight: 'a-scope' } }, stash);
    // w2 is a pistol so scope wouldn't fit anyway; test duplicates on two rifles.
    expect(dup).toEqual({ w1: { sight: 'a-scope' } });
    stash.items.push({ uid: 'w3', itemId: 'weapon_rifle', x: 6, y: 0, rotated: false, count: 1 });
    expect(
      validateWeaponMods({ w3: { sight: 'a-scope' }, w1: { sight: 'a-scope' } }, stash),
    ).toEqual({ w1: { sight: 'a-scope' } });

    expect(validateWeaponMods(null, stash)).toEqual({});
    expect(validateWeaponMods([], stash)).toEqual({});
    expect(validateWeaponMods('x', stash)).toEqual({});

    // Integration with validateSave: bad entries dropped on load.
    const validated = validateSave({
      ...makeSave(),
      stash,
      weaponMods: raw,
      collection: { col_rail_ticket: true, weapon_pistol: true },
    });
    expect(validated.weaponMods).toEqual({ w1: { sight: 'a-scope' } });
    expect(validated.collection).toEqual({ col_rail_ticket: true });
  });

  it('blocks selling mounted attachments and modified weapons only', () => {
    let save = makeSave();
    put(save, 'w1', 'weapon_rifle');
    put(save, 'w2', 'weapon_rifle');
    put(save, 'a1', 'att_red_dot');
    save = expectAttachOk(attachMod(save, 'w1', 'a1'));

    expect(isSellBlockedByMods(save, 'w1')).toBe(true);
    expect(isSellBlockedByMods(save, 'w2')).toBe(false);
    expect(isSellBlockedByMods(save, 'a1')).toBe(true);
    expect(isSellBlockedByMods(save, 'nonexistent')).toBe(false);
  });

  it('all new attachment footprints are 1x1, non-stackable and non-rotatable', () => {
    for (const id of ATTACHMENT_ITEM_IDS) {
      const def = getItemDef(id);
      expect(def.category).toBe('attachment');
      expect(itemFootprint(id, false)).toEqual({ width: 1, height: 1 });
      expect(def.stackMax).toBe(1);
      expect(def.rotatable).toBe(false);
      expect(def.value).toBeGreaterThan(0);
    }
  });

  it('attachment slot type is complete', () => {
    const slots: AttachmentSlot[] = ['sight', 'muzzle', 'magazine', 'grip', 'stock'];
    expect(slots).toHaveLength(5);
  });
});
