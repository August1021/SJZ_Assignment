import { describe, expect, it } from 'vitest';

import { addItemToGrid, getItemByUid, gridValue } from '../../src/core/inventory';
import { createDefaultSave } from '../../src/core/save';
import { getItemDef } from '../../src/data/items';
import { RaidSimulation } from '../../src/sim/RaidSimulation';
import { makeTestMap } from './testMap';

const map = makeTestMap();

function simWith(seed = 'gameplay-seed'): RaidSimulation {
  return new RaidSimulation({ seed, save: createDefaultSave(), map });
}

describe('RaidSimulation inventory/equipment integration', () => {
  it('moves a container stack to backpack, then to secure, and rotates it', () => {
    const sim = simWith();
    sim.aiEnabled = false;
    const crate = sim.containers[0];
    if (crate === undefined) throw new Error('missing crate');
    addItemToGrid(crate.grid, 'circuit', 1, (i) => `circuit-${i}`);
    const stack = crate.grid.items.find((s) => s.itemId === 'circuit');
    if (stack === undefined) throw new Error('loot missing');
    const uid = stack.uid;

    expect(sim.moveStack(crate.id, 'backpack', uid)).toBe(true);
    expect(getItemByUid(crate.grid, uid)).toBeNull();
    expect(getItemByUid(sim.backpack, uid)).not.toBeNull();

    const before = getItemByUid(sim.backpack, uid)?.rotated;
    expect(sim.rotateStackInGrid('backpack', uid)).toBe(true);
    expect(getItemByUid(sim.backpack, uid)?.rotated).toBe(!before);

    expect(sim.moveStack('backpack', 'secure', uid)).toBe(true);
    expect(getItemByUid(sim.secure, uid)).not.toBeNull();
    expect(gridValue(sim.secure)).toBe(getItemDef('circuit').value);
  });

  it('converts ammo stacks into reserve rounds and equips a looted rifle without creating ammo', () => {
    const sim = simWith('equip-seed');
    sim.aiEnabled = false;
    addItemToGrid(sim.backpack, 'ammo_pistol', 10, (i) => `test-ammo-${i}`);
    addItemToGrid(sim.backpack, 'ammo_rifle', 40, (i) => `test-rifle-ammo-${i}`);
    addItemToGrid(sim.backpack, 'weapon_rifle', 1, (i) => `test-rifle-${i}`);
    const ammo = sim.backpack.items.find((s) => s.itemId === 'ammo_pistol');
    const rifleAmmo = sim.backpack.items.find((s) => s.itemId === 'ammo_rifle');
    const rifle = sim.backpack.items.find((s) => s.itemId === 'weapon_rifle');
    if (ammo === undefined || rifleAmmo === undefined || rifle === undefined) {
      throw new Error('items missing');
    }
    const reserveBefore = sim.reserveAmmo['ammo_pistol'] ?? 0;

    expect(sim.useStackInGrid('backpack', ammo.uid)).toBe(true);
    expect(sim.reserveAmmo['ammo_pistol']).toBe(reserveBefore + 10);
    expect(getItemByUid(sim.backpack, ammo.uid)).toBeNull();

    expect(sim.useStackInGrid('backpack', rifleAmmo.uid)).toBe(true);
    expect(sim.reserveAmmo['ammo_rifle']).toBe(40);
    expect(sim.useStackInGrid('backpack', rifle.uid)).toBe(true);
    expect(sim.getSnapshot().player.weaponName).toBe('山岩步枪');
    expect(sim.getSnapshot().player.weaponSlot).toBe('primary');
    expect(sim.getSnapshot().player.magAmmo).toBe(30);
    expect(sim.reserveAmmo['ammo_rifle']).toBe(10);
    // Stack remains in the backpack so a successful extraction persists the gun.
    expect(getItemByUid(sim.backpack, rifle.uid)).not.toBeNull();
  });

  it('does not conjure magazines when swapping between looted guns', () => {
    const sim = simWith('swap-conservation-seed');
    sim.aiEnabled = false;
    addItemToGrid(sim.backpack, 'ammo_rifle', 30, () => 'swap-ar');
    addItemToGrid(sim.backpack, 'weapon_rifle', 1, () => 'swap-rifle');
    addItemToGrid(sim.backpack, 'weapon_smg', 1, () => 'swap-smg');
    const rifle = sim.backpack.items.find((s) => s.itemId === 'weapon_rifle');
    const smg = sim.backpack.items.find((s) => s.itemId === 'weapon_smg');
    const rifleAmmo = sim.backpack.items.find((s) => s.itemId === 'ammo_rifle');
    if (rifle === undefined || smg === undefined || rifleAmmo === undefined)
      throw new Error('missing');
    expect(sim.useStackInGrid('backpack', rifleAmmo.uid)).toBe(true);
    expect(sim.useStackInGrid('backpack', rifle.uid)).toBe(true);
    expect(sim.getSnapshot().player.magAmmo).toBe(30);
    expect(sim.reserveAmmo['ammo_rifle']).toBe(0);
    expect(sim.shoot()).toBe(true);
    expect(sim.getSnapshot().player.magAmmo).toBe(29);
    // SMG shares 9mm; only the initial 12-round budget is available for its magazine.
    expect(sim.useStackInGrid('backpack', smg.uid)).toBe(true);
    expect(sim.getSnapshot().player.magAmmo).toBe(12);
    expect(sim.reserveAmmo['ammo_pistol']).toBe(0);
    expect(sim.useStackInGrid('backpack', rifle.uid)).toBe(true);
    expect(sim.getSnapshot().player.magAmmo).toBe(29);
    expect(sim.reserveAmmo['ammo_rifle']).toBe(0);
    // The 12 rounds returned from the SMG magazine must go back to the 9mm reserve.
    expect(sim.reserveAmmo['ammo_pistol']).toBe(12);
    expect(sim.player.weapons.sidearm?.magAmmo).toBe(12);
  });

  it('completes a bandage channel and cancels the same channel when moving', () => {
    const sim = simWith('medical-seed');
    sim.aiEnabled = false;
    sim.player.hp = 40;
    expect(sim.useMedical('bandage')).toBe(true);
    expect(sim.getSnapshot().player.channel?.kind).toBe('medical');
    sim.update(600);
    expect(sim.player.hp).toBe(40);
    sim.update(700);
    expect(sim.player.hp).toBe(65);
    expect(sim.medical.bandage).toBe(1);

    sim.player.hp = 40;
    expect(sim.useMedical('bandage')).toBe(true);
    sim.update(500, { moveX: 1 });
    expect(sim.player.channel).toBeNull();
    expect(sim.player.hp).toBe(40);
    expect(sim.medical.bandage).toBe(1);
  });

  it('loads a looted grenade stack into the quick slot so it can be thrown this raid', () => {
    const sim = simWith('grenade-pickup-seed');
    sim.aiEnabled = false;
    addItemToGrid(sim.backpack, 'grenade', 2, () => 'test-grenade-stack');
    const stack = sim.backpack.items.find((s) => s.itemId === 'grenade');
    if (stack === undefined) throw new Error('grenade item missing');
    expect(sim.getSnapshot().player.grenades).toBe(0);
    expect(sim.useStackInGrid('backpack', stack.uid)).toBe(true);
    expect(sim.getSnapshot().player.grenades).toBe(2);
    expect(getItemByUid(sim.backpack, stack.uid)).toBeNull();
  });

  it('throws a carried grenade which damages a nearby enemy on fuse expiry', () => {
    const save = createDefaultSave();
    save.loadout.throwable = { grenade: 1 };
    const sim = new RaidSimulation({ seed: 'grenade-seed', save, map });
    sim.aiEnabled = false;
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    sim.player.x = enemy.x - 120;
    sim.player.y = enemy.y;
    expect(sim.getSnapshot().player.grenades).toBe(1);
    expect(sim.throwGrenade(enemy.x, enemy.y)).toBe(true);
    expect(sim.getSnapshot().player.grenades).toBe(0);
    sim.update(1300);
    expect(enemy.hp).toBeLessThan(enemy.maxHp);
  });

  it('reloads using reserve ammo and rejects reload while full', () => {
    const sim = simWith('reload-seed');
    sim.aiEnabled = false;
    expect(sim.reload()).toBe(false);
    // Empty half the mag without shooting via a short firing burst, then reload.
    sim.update(1, { aimX: sim.player.x + 100, aimY: sim.player.y, firing: true });
    sim.update(50);
    expect(sim.player.magAmmo).toBe(11);
    expect(sim.reload()).toBe(true);
    sim.update(1100);
    expect(sim.player.magAmmo).toBe(12);
    expect(sim.player.reserveAmmo).toBe(11);
  });
});

describe('RaidSimulation enemy AI and failure', () => {
  it('lets an alerted raider shoot the player and turns death into a lost loadout', () => {
    const sim = simWith('ai-death-seed');
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    // Stand directly in front of the raider's initial east-facing patrol orientation.
    sim.player.x = enemy.x + 100;
    sim.player.y = enemy.y;
    sim.player.angle = Math.PI;
    sim.player.hp = 8;
    sim.player.armorDurability = 0;
    sim.aiEnabled = true;
    for (let i = 0; i < 120 && sim.status === 'running'; i += 1) sim.update(100);
    expect(sim.status).toBe('ended');
    expect(sim.endReason).toBe('killed');
    expect(sim.player.hp).toBe(0);

    const settled = sim.settle(createDefaultSave());
    expect(settled.stash.items.some((x) => x.uid === 'starter-pistol-1')).toBe(false);
    expect(settled.loadout.sidearmItemUid).toBeNull();
    expect(settled.stats.deaths).toBe(1);
  });
});
