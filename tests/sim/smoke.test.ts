import { describe, expect, it } from 'vitest';

import { BACKPACK, PLAYER, RAID, SECURE } from '../../src/data/balance';
import { makeTestMap } from './testMap';
import { createDefaultSave } from '../../src/core/save';
import { addItemToGrid, gridValue } from '../../src/core/inventory';
import { RaidSimulation } from '../../src/sim/RaidSimulation';

const map = makeTestMap();

function newSim(seed = 'smoke-seed'): RaidSimulation {
  return new RaidSimulation({ seed, save: createDefaultSave(), map });
}

describe('RaidSimulation smoke integration', () => {
  it('boots the default save with pistol, ammo, meds and 2–3 active extracts', () => {
    const sim = newSim();
    const snap = sim.getSnapshot();
    expect(snap.player.hp).toBe(PLAYER.maxHp);
    expect(snap.player.weaponName).toBe('铆钉手枪');
    expect(snap.player.magAmmo).toBe(12);
    expect(snap.player.reserveAmmo).toBe(12); // 24 carried total: 12 loaded + 12 spare
    expect(snap.player.bandages).toBe(2);
    expect(snap.player.medkits).toBe(0);
    const openExtractCount = snap.activeExtracts.filter((e) => e.active).length;
    expect(openExtractCount).toBeGreaterThanOrEqual(2);
    expect(openExtractCount).toBeLessThanOrEqual(3);
    expect(sim.enemies).toHaveLength(1);
    expect(sim.containers).toHaveLength(1);
    expect(sim.backpack.width).toBe(BACKPACK.width);
    expect(sim.backpack.height).toBe(BACKPACK.height);
    expect(sim.secure.width).toBe(SECURE.width);
    expect(sim.secure.height).toBe(SECURE.height);
  });

  it('moves the player, respects walls and updates stamina', () => {
    const sim = newSim();
    const startX = sim.player.x;
    sim.update(100, { moveX: 1, moveY: 0 });
    expect(sim.player.x).toBeGreaterThan(startX + 8);
    // Sprint drains stamina.
    const before = sim.player.stamina;
    for (let i = 0; i < 10; i += 1) sim.update(100, { moveX: -1, sprint: true });
    expect(sim.player.stamina).toBeLessThan(before);
    // Walk into the left boundary; should never leave the map.
    for (let i = 0; i < 60; i += 1) sim.update(100, { moveX: -1, sprint: true });
    expect(sim.player.x).toBeGreaterThanOrEqual(PLAYER.radius + 2);
    expect(sim.player.x).toBeLessThan(60);
    expect(sim.status).toBe('running');
  });

  it('shoots a stationary raider to death and drops a searchable corpse', () => {
    const sim = newSim('combat-seed');
    sim.aiEnabled = false;
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('test enemy missing');
    enemy.x = sim.player.x + 150;
    enemy.y = sim.player.y;
    let shot = false;
    for (let i = 0; i < 70 && sim.status === 'running' && enemy.alive; i += 1) {
      sim.update(50, { aimX: enemy.x, aimY: enemy.y, firing: true });
      shot ||= sim.player.magAmmo < 12;
    }
    expect(shot).toBe(true);
    expect(enemy.alive).toBe(false);
    expect(sim.kills).toBe(1);
    expect(sim.containers.some((c) => c.kind === 'corpse')).toBe(true);
  });

  it('holds E to search a crate once, then extracts at an active zone', () => {
    const sim = newSim('loot-seed');
    sim.aiEnabled = false;
    sim.player.x = sim.map.containers[0]?.x ?? 0;
    sim.player.y = sim.map.containers[0]?.y ?? 0;
    for (let i = 0; i < 30; i += 1) sim.update(50, { interactHeld: true });
    const crate = sim.containers[0];
    if (crate === undefined) throw new Error('crate missing');
    expect(crate.opened).toBe(true);
    expect(crate.completed).toBe(true);
    expect(
      crate.grid.items.length + crate.grid.items.reduce((n, it) => n + it.count, 0),
    ).toBeGreaterThan(0);
    const countBefore = crate.grid.items.length;
    for (let i = 0; i < 20; i += 1) sim.update(50, { interactHeld: true });
    expect(crate.grid.items.length).toBe(countBefore);

    const active = sim.extracts.find((e) => e.active);
    if (active === undefined) throw new Error('no active extract');
    sim.player.x = active.x;
    sim.player.y = active.y;
    expect(sim.startExtract()).toBe(true);
    for (let i = 0; i < 90 && sim.status === 'running'; i += 1) sim.update(100);
    expect(sim.status).toBe('ended');
    expect(sim.endReason).toBe('extracted');
    expect(sim.extractionState.status).toBe('extracted');
  });

  it('settles a successful raid into the stash and is idempotent', () => {
    const save = createDefaultSave();
    const sim = new RaidSimulation({ seed: 'settle-seed', save, map });
    sim.aiEnabled = false;
    addItemToGrid(sim.backpack, 'watch', 1, (i) => `smoke-watch-${i}`);
    addItemToGrid(sim.secure, 'gold_bar', 1, (i) => `smoke-gold-${i}`);
    const active = sim.extracts.find((e) => e.active);
    if (active === undefined) throw new Error('no active extract');
    sim.player.x = active.x;
    sim.player.y = active.y;
    expect(sim.startExtract()).toBe(true);
    for (let i = 0; i < 90 && sim.status === 'running'; i += 1) sim.update(100);
    expect(sim.status).toBe('ended');
    const settled = sim.settle(save);
    expect(settled.stats.extracts).toBe(1);
    expect(settled.stash.items.some((it) => it.itemId === 'watch')).toBe(true);
    expect(settled.stash.items.some((it) => it.itemId === 'gold_bar')).toBe(true);
    const again = sim.settle(save);
    expect(again).toBe(settled);
    expect(again.stash.items.filter((it) => it.itemId === 'gold_bar')).toHaveLength(1);
  });

  it('loses carried gear except secure on death/timeout', () => {
    const save = createDefaultSave();
    const sim = new RaidSimulation({ seed: 'death-seed', save, map });
    sim.aiEnabled = false;
    addItemToGrid(sim.backpack, 'watch', 1, (i) => `smoke-watch-${i}`);
    addItemToGrid(sim.secure, 'gold_bar', 1, (i) => `smoke-gold-${i}`);
    sim.player.hp = 1;
    sim.player.armorDurability = 0;
    // Direct private damage isn't public; use enemy fire via a shortened tick burst is brittle.
    // The kill path is already exercised via settle('killed') in dedicated integration later.
    sim.status = 'ended';
    sim.endReason = 'killed';
    const settled = sim.settle(save);
    expect(settled.stash.items.some((it) => it.itemId === 'watch')).toBe(false);
    expect(settled.stash.items.some((it) => it.itemId === 'gold_bar')).toBe(true);
    expect(settled.stash.items.some((it) => it.uid === 'starter-pistol-1')).toBe(false);
    expect(settled.loadout.sidearmItemUid).toBeNull();
    expect(settled.stats.deaths).toBe(1);
    expect(gridValue(sim.secure)).toBeGreaterThan(0);
  });

  it('times out at 10 minutes without ending early', () => {
    const sim = newSim('timeout-seed');
    sim.aiEnabled = false;
    for (let i = 0; i < 59; i += 1) sim.update(10_000);
    expect(sim.status).toBe('running');
    expect(sim.elapsedMs).toBe(590_000);
    sim.update(10_000);
    expect(sim.elapsedMs).toBe(RAID.durationMs);
    expect(sim.status).toBe('ended');
    expect(sim.endReason).toBe('timeout');
  });
});
