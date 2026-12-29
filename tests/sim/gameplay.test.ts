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

  it('converts ammo stacks into reserve rounds and equips a looted rifle', () => {
    const sim = simWith('equip-seed');
    sim.aiEnabled = false;
    addItemToGrid(sim.backpack, 'ammo_pistol', 10, (i) => `test-ammo-${i}`);
    addItemToGrid(sim.backpack, 'weapon_rifle', 1, (i) => `test-rifle-${i}`);
    const ammo = sim.backpack.items.find((s) => s.itemId === 'ammo_pistol');
    const rifle = sim.backpack.items.find((s) => s.itemId === 'weapon_rifle');
    if (ammo === undefined || rifle === undefined) throw new Error('items missing');
    const reserveBefore = sim.reserveAmmo['ammo_pistol'] ?? 0;

    expect(sim.useStackInGrid('backpack', ammo.uid)).toBe(true);
    expect(sim.reserveAmmo['ammo_pistol']).toBe(reserveBefore + 10);
    expect(getItemByUid(sim.backpack, ammo.uid)).toBeNull();

    expect(sim.useStackInGrid('backpack', rifle.uid)).toBe(true);
    expect(sim.getSnapshot().player.weaponName).toBe('山岩步枪');
    expect(sim.getSnapshot().player.weaponSlot).toBe('primary');
    expect(sim.getSnapshot().player.magAmmo).toBe(30);
    // Stack remains in the backpack so a successful extraction persists the gun.
    expect(getItemByUid(sim.backpack, rifle.uid)).not.toBeNull();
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
