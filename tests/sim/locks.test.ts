import { describe, expect, it } from 'vitest';

import { PLAYER, RAID } from '../../src/data/balance';
import type { KeycardId, LockSpec, MainMapData } from '../../src/data/map';
import { addItemToGrid, getItemByUid } from '../../src/core/inventory';
import { findPath } from '../../src/core/navigation';
import { createDefaultSave } from '../../src/core/save';
import type { SaveData } from '../../src/core/types';
import { RaidSimulation } from '../../src/sim/RaidSimulation';

const WIDTH = 30;
const HEIGHT = 20;
const DOOR_A_CENTER = { x: 12 * 32 + 16, y: 8 * 32 + 16 }; // (400, 272)
const DOOR_A_LEFT = 12 * 32; // 384
const DOOR_A_RIGHT = 13 * 32; // 416
const DOOR_B_CENTER = { x: 12 * 32 + 16, y: 4 * 32 + 16 }; // (400, 144)

function keycardLock(itemId: KeycardId = 'keycard_amber'): LockSpec {
  return { kind: 'keycard', itemId };
}

function lockpickLock(channelMs = 2400, noiseRadius = 220): LockSpec {
  return { kind: 'lockpick', itemId: 'lockpick', channelMs, noiseRadius };
}

function makeLockMap(options?: {
  extraContainers?: MainMapData['containers'];
  enemyPositions?: { x: number; y: number }[];
  omitDefaultDoorA?: boolean;
}): MainMapData {
  const rows: string[] = [];
  for (let y = 0; y < HEIGHT; y += 1) {
    if (y === 0 || y === HEIGHT - 1) {
      rows.push('#'.repeat(WIDTH));
      continue;
    }
    const chars: string[] = [];
    for (let x = 0; x < WIDTH; x += 1) {
      const isWallCol = x === 12 && y !== 8 && y !== 4;
      chars.push(x === 0 || x === WIDTH - 1 || isWallCol ? '#' : '.');
    }
    rows.push(chars.join(''));
  }

  const doorB: NonNullable<MainMapData['doors']>[number] = {
    id: 'door_b',
    cx: 12,
    cy: 4,
    label: '军需室铁门',
    lock: keycardLock('keycard_amber'),
  };
  const doors: NonNullable<MainMapData['doors']>[number][] = options?.omitDefaultDoorA
    ? [doorB]
    : [
        {
          id: 'door_a',
          cx: 12,
          cy: 8,
          label: '值班室铁门',
          lock: keycardLock('keycard_amber'),
        },
        doorB,
      ];

  const enemyPositions = options?.enemyPositions ?? [];
  return {
    width: WIDTH,
    height: HEIGHT,
    tileSize: 32,
    rows,
    playerSpawn: { x: 8 * 32 + 16, y: 8 * 32 + 16 },
    zones: [
      {
        id: 'test',
        name: '锁区',
        rect: { x: 0, y: 0, width: WIDTH * 32, height: HEIGHT * 32 },
        threat: 'low',
        description: 'lock test',
      },
    ],
    containers: options?.extraContainers ?? [
      {
        id: 'far_crate',
        kind: 'crate',
        x: 3 * 32 + 16,
        y: 14 * 32 + 16,
        lootTableId: 'crate',
        channelMs: 1000,
      },
    ],
    enemySpawns: enemyPositions.map((pos, i) => ({
      id: `enemy_${i}`,
      kind: 'raider' as const,
      x: pos.x,
      y: pos.y,
      patrolPoints: [{ x: pos.x, y: pos.y }],
    })),
    extracts: [
      { id: 'e_nw', name: '西北', x: 2 * 32 + 16, y: 2 * 32 + 16, radius: RAID.extractRadius },
      { id: 'e_ne', name: '东北', x: 27 * 32 + 16, y: 2 * 32 + 16, radius: RAID.extractRadius },
      { id: 'e_sw', name: '西南', x: 2 * 32 + 16, y: 17 * 32 + 16, radius: RAID.extractRadius },
      { id: 'e_se', name: '东南', x: 27 * 32 + 16, y: 17 * 32 + 16, radius: RAID.extractRadius },
    ],
    doors,
    mapId: 'test_locks',
    name: '锁测试',
    difficulty: 2,
  };
}

function newSim(
  map: MainMapData,
  save: SaveData = createDefaultSave(),
  seed = 'lock-seed',
): RaidSimulation {
  const sim = new RaidSimulation({ seed, save, map });
  sim.aiEnabled = false;
  return sim;
}

function totalCountOf(sim: RaidSimulation, itemId: string): number {
  return [...sim.backpack.items, ...sim.secure.items]
    .filter((s) => s.itemId === itemId)
    .reduce((sum, s) => sum + s.count, 0);
}

function pressE(sim: RaidSimulation): void {
  sim.update(25, { interactHeld: false });
  sim.update(25, { interactHeld: true });
}

/** Hold E for `ms` in fixed small steps. */
function holdE(sim: RaidSimulation, ms: number, step = 25, extra: { moveX?: number } = {}): void {
  let remaining = ms;
  while (remaining > 0 && sim.status === 'running') {
    const dt = Math.min(step, remaining);
    sim.update(dt, { interactHeld: true, ...extra });
    remaining -= dt;
  }
}

describe('door entities block movement, bullets, sight, grenades and pathing', () => {
  it('blocks player movement and marks nav blocked until the door is opened', () => {
    const sim = newSim(makeLockMap());
    const door = sim.doors.find((d) => d.id === 'door_a');
    expect(door?.opened).toBe(false);
    expect(sim.nav.blocked[8 * WIDTH + 12]).toBe(true);

    // No path from west to east while every gap in wall column 12 is a closed door.
    expect(findPath(sim.nav, { x: 10, y: 8 }, { x: 14, y: 8 })).toBeNull();

    sim.player.x = DOOR_A_CENTER.x - 40;
    sim.player.y = DOOR_A_CENTER.y;
    for (let i = 0; i < 40; i += 1) sim.update(50, { moveX: 1, sprint: true });
    // Player circle (radius 11) stops west of the door square (x = 384).
    expect(sim.player.x).toBeLessThan(DOOR_A_LEFT);
    expect(sim.player.x).toBeGreaterThanOrEqual(DOOR_A_LEFT - PLAYER.radius - 1);

    // Open with keycard and verify pathing + movement unblock.
    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'card-a');
    pressE(sim);
    expect(door?.opened).toBe(true);
    expect(sim.nav.blocked[8 * WIDTH + 12]).toBe(false);
    expect(findPath(sim.nav, { x: 10, y: 8 }, { x: 14, y: 8 })).not.toBeNull();

    for (let i = 0; i < 40; i += 1) sim.update(50, { moveX: 1 });
    expect(sim.player.x).toBeGreaterThan(DOOR_A_RIGHT + 40);
  });

  it('blocks player bullets and sight, and does not damage enemies behind the door', () => {
    const enemyPos = { x: DOOR_A_CENTER.x + 120, y: DOOR_A_CENTER.y }; // > 90px away (outside close vision)
    const sim = newSim(makeLockMap({ enemyPositions: [enemyPos] }));
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    sim.player.x = DOOR_A_CENTER.x - 40;
    sim.player.y = DOOR_A_CENTER.y;

    // Aim straight east through the door.
    sim.player.angle = 0;
    expect(sim.isPositionVisible(enemy.x, enemy.y)).toBe(false);

    const ammoBefore = sim.player.magAmmo + sim.player.reserveAmmo;
    for (let i = 0; i < 20 && sim.player.magAmmo > 0; i += 1) {
      sim.update(250, { aimX: enemy.x, aimY: enemy.y, firing: true });
    }
    expect(sim.player.magAmmo + sim.player.reserveAmmo).toBeLessThan(ammoBefore);
    expect(enemy.hp).toBe(enemy.maxHp);
    // Bullets stop at the closed door and never cross it.
    for (const bullet of sim.bullets) {
      if (bullet.active && bullet.owner === 'player') {
        expect(bullet.x).toBeLessThan(DOOR_A_RIGHT);
      }
    }

    // Open door → line of sight opens up (player still west of door facing east).
    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'card-los');
    sim.player.x = DOOR_A_CENTER.x - 40;
    sim.player.y = DOOR_A_CENTER.y;
    sim.player.angle = 0;
    pressE(sim);
    expect(doorOpened(sim)).toBe(true);
    expect(sim.isPositionVisible(enemy.x, enemy.y)).toBe(true);
  });

  it('keeps grenades from landing past a closed door and blocks blast LOS through it', () => {
    const enemyPos = { x: DOOR_A_CENTER.x + 45, y: DOOR_A_CENTER.y };
    const save = createDefaultSave();
    save.loadout.throwable = { grenade: 2 };
    const sim = newSim(makeLockMap({ enemyPositions: [enemyPos] }), save);
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');

    sim.player.x = DOOR_A_CENTER.x - 40;
    sim.player.y = DOOR_A_CENTER.y;
    expect(sim.throwGrenade(DOOR_A_CENTER.x + 240, DOOR_A_CENTER.y)).toBe(true);
    const grenade = sim.throwables[0];
    expect(grenade).toBeDefined();
    expect(grenade?.x ?? 999).toBeLessThan(DOOR_A_LEFT);
    sim.update(1300);
    // Blast is on the west side of the closed door; enemy on east is unharmed.
    expect(enemy.hp).toBe(enemy.maxHp);
  });

  it('keeps patrolling/searching enemies from walking through a closed door', () => {
    const enemyPos = { x: DOOR_A_CENTER.x + 96, y: DOOR_A_CENTER.y };
    const sim = newSim(makeLockMap({ enemyPositions: [enemyPos] }));
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    sim.aiEnabled = true;
    sim.elapsedMs = 70_000; // past grace so vision is full
    sim.player.x = DOOR_A_CENTER.x - 64;
    sim.player.y = DOOR_A_CENTER.y;
    enemy.state = 'alert';
    enemy.lastKnownX = sim.player.x;
    enemy.lastKnownY = sim.player.y;

    for (let i = 0; i < 40; i += 1) {
      sim.update(50, { interactHeld: false });
      if (enemy.x < DOOR_A_RIGHT) break;
    }
    expect(enemy.x).toBeGreaterThanOrEqual(DOOR_A_RIGHT);
  });

  it('blocks enemy line of sight through a closed door until it is opened', () => {
    const enemyPos = { x: DOOR_A_CENTER.x + 150, y: DOOR_A_CENTER.y };
    const sim = newSim(makeLockMap({ enemyPositions: [enemyPos] }));
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    sim.aiEnabled = true;
    sim.elapsedMs = 70_000; // past grace so vision is full
    sim.player.x = DOOR_A_CENTER.x - 40;
    sim.player.y = DOOR_A_CENTER.y;
    enemy.angle = Math.PI; // face the player through the closed door

    for (let i = 0; i < 10; i += 1) sim.update(50, { interactHeld: false });
    expect(enemy.state).toBe('patrol');
    expect(sim.player.hp).toBe(100);

    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'card-enemy-los');
    pressE(sim);
    expect(doorOpened(sim)).toBe(true);
    for (let i = 0; i < 4; i += 1) sim.update(25, { interactHeld: false });
    expect(enemy.state).toBe('combat');
  });
});

function doorOpened(sim: RaidSimulation, id = 'door_a'): boolean {
  return sim.doors.find((d) => d.id === id)?.opened === true;
}

describe('keycard doors and keycard-locked containers', () => {
  it('opens a keycard door instantly with a backpack card without consuming it', () => {
    const sim = newSim(makeLockMap());
    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'kc-backpack');
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;

    const near = sim.getSnapshot().nearbyInteractable;
    expect(near).toMatchObject({
      kind: 'door',
      id: 'door_a',
      available: true,
      prompt: '按 E 刷开 值班室铁门（琥珀门卡）',
    });

    pressE(sim);
    expect(doorOpened(sim)).toBe(true);
    expect(sim.lockChannel).toBeNull();
    expect(sim.channel).toBeNull();
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'unlock_start')).toBe(false);
    const done = events.filter((e) => e.type === 'unlock_done');
    expect(done).toHaveLength(1);
    expect(done[0]?.text).toBe('已刷开 值班室铁门');
    expect(totalCountOf(sim, 'keycard_amber')).toBe(1);

    // Open door does not respond to E afterwards.
    sim.drainEvents();
    sim.update(25, { interactHeld: false });
    pressE(sim);
    expect(sim.drainEvents().some((e) => e.type === 'unlock_done')).toBe(false);
  });

  it('accepts a card in the secure box and one card opens two amber doors', () => {
    const sim = newSim(makeLockMap());
    addItemToGrid(sim.secure, 'keycard_amber', 1, () => 'kc-secure');

    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;
    pressE(sim);
    expect(doorOpened(sim, 'door_a')).toBe(true);
    expect(doorOpened(sim, 'door_b')).toBe(false);

    sim.player.x = DOOR_B_CENTER.x - 32;
    sim.player.y = DOOR_B_CENTER.y;
    pressE(sim);
    expect(doorOpened(sim, 'door_b')).toBe(true);
    // Card still present and unconsumed in secure box.
    expect(totalCountOf(sim, 'keycard_amber')).toBe(1);
  });

  it('does not use cards from stash/loadout and toasts when missing a card', () => {
    const save = createDefaultSave();
    addItemToGrid(save.stash, 'keycard_amber', 1, () => 'kc-stash');
    const sim = newSim(makeLockMap(), save);
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;

    expect(sim.getSnapshot().nearbyInteractable).toMatchObject({
      kind: 'door',
      prompt: '需要「琥珀门卡」',
      available: false,
    });

    sim.drainEvents();
    pressE(sim);
    expect(doorOpened(sim)).toBe(false);
    expect(sim.channel).toBeNull();
    const events = sim.drainEvents();
    expect(events.some((e) => e.type === 'toast' && e.text === '需要「琥珀门卡」')).toBe(true);
    expect(events.some((e) => e.type === 'unlock_done')).toBe(false);
    // The stash copy was never removed.
    expect(save.stash.items.some((s) => s.itemId === 'keycard_amber')).toBe(true);
  });

  it('unlocks a keycard-locked container first and then searches while E stays held', () => {
    const map = makeLockMap({
      extraContainers: [
        {
          id: 'locked_crate',
          kind: 'crate',
          x: 6 * 32 + 16,
          y: 10 * 32 + 16,
          lootTableId: 'crate',
          channelMs: 1000,
          lock: keycardLock('keycard_amber'),
        },
      ],
    });
    const sim = newSim(map);
    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'kc-c');
    const crate = sim.containers[0];
    if (crate === undefined) throw new Error('crate missing');
    expect(crate.lock).not.toBeNull();
    expect(crate.unlocked).toBe(false);

    sim.player.x = crate.x;
    sim.player.y = crate.y - 30;
    sim.drainEvents();

    // Tap E once (one update, then release): unlock happens, search does not start on tap alone.
    sim.update(25, { interactHeld: true });
    sim.update(25, { interactHeld: false });
    expect(crate.unlocked).toBe(true);
    expect(crate.opened).toBe(false);
    expect(crate.completed).toBe(false);
    const tapEvents = sim.drainEvents();
    expect(tapEvents.some((e) => e.type === 'unlock_done' && e.text?.includes('已刷开'))).toBe(
      true,
    );
    expect(tapEvents.some((e) => e.type === 'container_opened')).toBe(false);

    // Now hold E to search; it must open only after the 1000ms search channel.
    holdE(sim, 1100);
    expect(crate.completed).toBe(true);
    const itemsAfterOpen = crate.grid.items.map((s) => ({ ...s }));
    holdE(sim, 1000);
    pressE(sim); // instant re-open must not reroll
    expect(crate.grid.items.map((s) => ({ ...s }))).toEqual(itemsAfterOpen);
    expect(totalCountOf(sim, 'keycard_amber')).toBe(1);
  });

  it('requires the matching cobalt card for a cobalt-locked container and never starts searching it', () => {
    const map = makeLockMap({
      extraContainers: [
        {
          id: 'cobalt_safe',
          kind: 'safe',
          x: 6 * 32 + 16,
          y: 8 * 32 + 16,
          lootTableId: 'safe',
          channelMs: 2600,
          lock: keycardLock('keycard_cobalt'),
        },
      ],
    });
    const sim = newSim(map);
    const safe = sim.containers[0];
    if (safe === undefined) throw new Error('safe missing');
    sim.player.x = safe.x + 30;
    sim.player.y = safe.y;

    // No card: the prompt asks for cobalt, E only toasts and never starts a channel.
    expect(sim.getSnapshot().nearbyInteractable).toMatchObject({
      kind: 'container',
      prompt: '需要「钴蓝门卡」',
      available: false,
    });
    sim.drainEvents();
    pressE(sim);
    expect(sim.drainEvents().some((e) => e.type === 'toast' && e.text === '需要「钴蓝门卡」')).toBe(
      true,
    );
    expect(safe.unlocked).toBe(false);
    expect(sim.channel).toBeNull();
    holdE(sim, 1200);
    expect(safe.unlocked).toBe(false);
    expect(safe.opened).toBe(false);
    expect(safe.completed).toBe(false);
    expect(sim.channel).toBeNull();

    // The amber card does not open a cobalt lock.
    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'amber-only');
    sim.drainEvents();
    pressE(sim);
    expect(safe.unlocked).toBe(false);
    expect(sim.drainEvents().some((e) => e.type === 'toast' && e.text === '需要「钴蓝门卡」')).toBe(
      true,
    );

    // The cobalt card opens it instantly without being consumed; hold E then searches.
    addItemToGrid(sim.backpack, 'keycard_cobalt', 1, () => 'cobalt-card');
    sim.drainEvents();
    pressE(sim);
    expect(safe.unlocked).toBe(true);
    expect(safe.opened).toBe(false);
    expect(
      sim.drainEvents().some((e) => e.type === 'unlock_done' && e.text?.startsWith('已刷开')),
    ).toBe(true);
    holdE(sim, 2700);
    expect(safe.completed).toBe(true);
    expect(safe.opened).toBe(true);
    expect(totalCountOf(sim, 'keycard_cobalt')).toBe(1);
    expect(totalCountOf(sim, 'keycard_amber')).toBe(1);
  });
});

describe('lockpicking: channels, consumption, interruption and noise', () => {
  const lockedContainerMap = () =>
    makeLockMap({
      extraContainers: [
        {
          id: 'lock_cabinet',
          kind: 'cabinet',
          x: 6 * 32 + 16,
          y: 10 * 32 + 16,
          lootTableId: 'cabinet',
          channelMs: 1000,
          lock: lockpickLock(2400, 220),
        },
      ],
      enemyPositions: [
        { x: 6 * 32 + 16 + 150, y: 10 * 32 + 16 }, // within 220px noise radius
        { x: 6 * 32 + 16 + 350, y: 10 * 32 + 16 }, // outside 220px noise radius
      ],
    });

  it('toasts and never starts a channel when there are no lockpicks', () => {
    const sim = newSim(makeLockMap());
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;
    // Override door A lock to lockpick for this check.
    const door = sim.doors[0];
    if (!door) throw new Error('door missing');
    (door as { lock: LockSpec }).lock = lockpickLock();

    sim.drainEvents();
    pressE(sim);
    expect(sim.channel).toBeNull();
    expect(sim.lockChannel).toBeNull();
    expect(door.opened).toBe(false);
    expect(sim.drainEvents().some((e) => e.type === 'toast' && e.text === '需要 撬锁片 ×1')).toBe(
      true,
    );
    expect(sim.getSnapshot().nearbyInteractable).toMatchObject({
      prompt: '需要 撬锁片 ×1',
      available: false,
    });
  });

  it('channels 2.4s for a lockpick door, consumes 1 pick on success and emits ordered events', () => {
    const sim = newSim(makeLockMap());
    const door = sim.doors[0];
    if (!door) throw new Error('door missing');
    (door as { lock: LockSpec }).lock = lockpickLock();
    addItemToGrid(sim.backpack, 'lockpick', 2, () => 'picks-bp');

    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;
    sim.drainEvents();

    pressE(sim);
    expect(sim.channel).toMatchObject({
      kind: 'unlock',
      durationMs: 2400,
      elapsedMs: expect.any(Number),
    });
    expect(sim.channel?.label.startsWith('撬锁')).toBe(true);

    // Advance to 2300ms (pressE advanced 25ms already, so add 2250ms).
    holdE(sim, 2250);
    expect(sim.channel?.kind).toBe('unlock');
    expect(sim.channel?.progress ?? 0).toBeGreaterThan(0.9);
    expect(door.opened).toBe(false);
    expect(totalCountOf(sim, 'lockpick')).toBe(2);

    // Complete the remaining 100ms+ while holding E.
    holdE(sim, 150);
    expect(door.opened).toBe(true);
    expect(sim.lockChannel).toBeNull();
    // Pick count drops from 2 to 1 exactly once.
    expect(totalCountOf(sim, 'lockpick')).toBe(1);

    const types = sim.drainEvents().map((e) => e.type);
    expect(types.indexOf('unlock_start')).toBeGreaterThanOrEqual(0);
    expect(types.indexOf('unlock_done')).toBeGreaterThan(types.indexOf('unlock_start'));
  });

  it('consumes the last lockpick stack cleanly (1 → removed from grid)', () => {
    const sim = newSim(lockedContainerMap());
    const uid = 'single-pick';
    addItemToGrid(sim.backpack, 'lockpick', 1, () => uid);
    const cabinet = sim.containers[0];
    if (cabinet === undefined) throw new Error('cabinet missing');

    sim.player.x = cabinet.x;
    sim.player.y = cabinet.y - 20;
    sim.drainEvents();

    holdE(sim, 2450);
    // Lock unlocked, pick consumed, container not yet searched complete.
    expect(cabinet.unlocked).toBe(true);
    expect(cabinet.opened).toBe(false);
    expect(cabinet.completed).toBe(false);
    expect(getItemByUid(sim.backpack, uid)).toBeNull();
    expect(totalCountOf(sim, 'lockpick')).toBe(0);

    // Next phase started automatically because E is still held.
    expect(sim.channel?.kind).toBe('container');

    // Finishing the search rolls loot once.
    holdE(sim, 1100);
    expect(cabinet.completed).toBe(true);
    expect(sim.tutorial.openedContainer).toBe(true);

    const all = sim.drainEvents().map((e) => e.type);
    const iStart = all.indexOf('unlock_start');
    const iDone = all.indexOf('unlock_done');
    const iContainer = all.indexOf('container_opened');
    expect(iStart).toBeGreaterThanOrEqual(0);
    expect(iDone).toBeGreaterThan(iStart);
    expect(iContainer).toBeGreaterThan(iDone);

    // Alerted nearby patrol enemy (150px < 220px) → alert; far enemy (350px) stays patrol.
    const nearEnemy = sim.enemies[0];
    const farEnemy = sim.enemies[1];
    // Note enemies stayed frozen during aiEnabled=false and may have been alerted by noise only.
    expect(nearEnemy?.state).toBe('alert');
    expect(farEnemy?.state).toBe('patrol');
  });

  it('aborts on releasing E before 2.4s without consuming a pick', () => {
    const sim = newSim(makeLockMap());
    const door = sim.doors[0];
    if (!door) throw new Error('door missing');
    (door as { lock: LockSpec }).lock = lockpickLock();
    addItemToGrid(sim.backpack, 'lockpick', 1, () => 'pick-one');
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;

    sim.update(25, { interactHeld: true });
    holdE(sim, 2250);
    expect(sim.channel?.kind).toBe('unlock');
    sim.update(25, { interactHeld: false });

    expect(sim.lockChannel).toBeNull();
    expect(door.opened).toBe(false);
    expect(totalCountOf(sim, 'lockpick')).toBe(1);
    expect(sim.drainEvents().some((e) => e.type === 'toast' && e.text === '松手，撬锁中断')).toBe(
      true,
    );
  });

  it('aborts when leaving 46px range and does not auto-restart while E is held', () => {
    const sim = newSim(makeLockMap());
    const door = sim.doors[0];
    if (!door) throw new Error('door missing');
    (door as { lock: LockSpec }).lock = lockpickLock();
    addItemToGrid(sim.backpack, 'lockpick', 1, () => 'pick-one');
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;

    holdE(sim, 2300, 25);
    expect(door.opened).toBe(false);
    // Walk out of the 46px radius while E is still held down.
    sim.player.x = DOOR_A_CENTER.x - 120;
    sim.update(25, { interactHeld: true });
    expect(sim.lockChannel).toBeNull();
    expect(
      sim.drainEvents().some((e) => e.type === 'toast' && e.text === '离开范围，撬锁中断'),
    ).toBe(true);

    // Stay out of range holding E for another 3s: never restarts nor completes.
    holdE(sim, 3000);
    expect(door.opened).toBe(false);
    expect(sim.lockChannel).toBeNull();
    expect(totalCountOf(sim, 'lockpick')).toBe(1);
  });

  it('aborts on taking damage, keeps the pick, and sets interact lock against auto-restart', () => {
    const enemyPos = { x: 5 * 32 + 16, y: 8 * 32 + 16 };
    // Put a lockpick-locked cabinet on the west side and an enemy in combat next to it.
    const map = makeLockMap({
      extraContainers: [
        {
          id: 'lp_cab',
          kind: 'cabinet',
          x: 8 * 32 + 16,
          y: 8 * 32 + 16,
          lootTableId: 'cabinet',
          channelMs: 1800,
          lock: lockpickLock(),
        },
      ],
      enemyPositions: [enemyPos],
    });
    const sim = newSim(map);
    const cab = sim.containers[0];
    const enemy = sim.enemies[0];
    if (!cab || !enemy) throw new Error('missing fixture');
    addItemToGrid(sim.backpack, 'lockpick', 1, () => 'pick-one');
    addItemToGrid(sim.backpack, 'lockpick', 1, () => 'pick-two'); // merged into count 2
    sim.player.x = cab.x - 30;
    sim.player.y = cab.y;

    sim.aiEnabled = true;
    enemy.state = 'combat';
    enemy.angle = Math.atan2(sim.player.y - enemy.y, sim.player.x - enemy.x);
    enemy.lastKnownX = sim.player.x;
    enemy.lastKnownY = sim.player.y;
    sim.elapsedMs = 70_000; // full perception

    sim.update(25, { interactHeld: true }); // rising edge starts lock channel
    expect(sim.lockChannel).not.toBeNull();

    let sawPlayerHit = false;
    for (let i = 0; i < 200 && sim.status === 'running'; i += 1) {
      sim.update(25, { interactHeld: true });
      const events = sim.drainEvents();
      if (events.some((e) => e.type === 'player_hit')) sawPlayerHit = true;
      if (sawPlayerHit) break;
    }
    expect(sawPlayerHit).toBe(true);
    expect(sim.lockChannel).toBeNull();
    expect(cab.unlocked).toBe(false);
    expect(totalCountOf(sim, 'lockpick')).toBe(2);

    // Continue holding E without releasing: unlock must not auto-restart.
    holdE(sim, 500);
    expect(sim.lockChannel).toBeNull();
  });

  it('consumes lockpicks in order backpack -> secure -> loadout.tools and settles tools correctly', () => {
    const save = createDefaultSave();
    // `tools` may be optional in LoadoutState depending on content landing order.
    (save.loadout as { tools?: Record<string, number> }).tools = { lockpick: 2 };
    const sim = newSim(lockedContainerMap(), save);
    const cab = sim.containers[0];
    if (!cab) throw new Error('cabinet missing');

    // Put 1 lockpick in secure box only (backpack empty). Consume order: secure before tools.
    addItemToGrid(sim.secure, 'lockpick', 1, () => 'sec-pick');
    sim.player.x = cab.x;
    sim.player.y = cab.y - 20;

    holdE(sim, 2450);
    expect(totalCountOf(sim, 'lockpick')).toBe(0);
    expect(sim.toolLockpicks).toBe(2);

    // Now remove current lock channel if any, finish this locked container without picks? Give 1 tool pick left.
    // Consume the second via another locked door.
    const door = sim.doors[0];
    if (!door) throw new Error('door missing');
    (door as { lock: LockSpec }).lock = lockpickLock();
    sim.update(25, { interactHeld: false });
    sim.player.x = DOOR_A_CENTER.x - 30;
    sim.player.y = DOOR_A_CENTER.y;
    holdE(sim, 2450);
    expect(door.opened).toBe(true);
    expect(sim.toolLockpicks).toBe(1);

    // End via extraction and check tools written back without duplication.
    sim.status = 'ended';
    sim.endReason = 'extracted';
    const settled = sim.settle(save);
    expect((settled.loadout as { tools?: Record<string, number> }).tools).toEqual({ lockpick: 1 });
  });

  it('blocks shooting, reloading and medical use while lockpicking', () => {
    const sim = newSim(makeLockMap());
    const door = sim.doors[0];
    if (!door) throw new Error('door missing');
    (door as { lock: LockSpec }).lock = lockpickLock();
    addItemToGrid(sim.backpack, 'lockpick', 1, () => 'p');
    sim.player.hp = 40;
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;

    holdE(sim, 300);
    expect(sim.channel?.kind).toBe('unlock');
    expect(sim.shoot()).toBe(false);
    expect(sim.reload()).toBe(false);
    expect(sim.useMedical('bandage')).toBe(false);
    // Health / bandage count untouched.
    expect(sim.player.hp).toBe(40);
    expect(sim.medical.bandage).toBe(2);
  });
});

describe('E priority, nearbyInteractable and settle rules for keys/lockpicks', () => {
  it('prioritises active extract zone over a nearby door, and door over container at equal distance', () => {
    // Extract 1 active forced by overriding extract position near the door:
    // Place an extract candidate right on the door so it is guaranteed in range if active.
    const base = makeLockMap();
    const e0 = base.extracts[0];
    if (!e0) throw new Error('extract missing');
    const map: MainMapData = {
      ...base,
      extracts: [
        { ...e0, x: DOOR_A_CENTER.x - 16, y: DOOR_A_CENTER.y, radius: 72 },
        ...base.extracts.slice(1),
      ],
    };
    // Force all candidates active by constructing and then setting active flags deterministically.
    const sim = newSim(map);
    for (const ex of sim.extracts) ex.active = true;
    sim.player.x = DOOR_A_CENTER.x - 32;
    sim.player.y = DOOR_A_CENTER.y;

    expect(sim.getSnapshot().nearbyInteractable?.kind).toBe('extract');
    sim.drainEvents();
    pressE(sim);
    expect(doorOpened(sim)).toBe(false);
    expect(sim.getSnapshot().channel?.kind).toBe('extract');

    // Now test door vs container exact-distance tie (player equidistant from both).
    const tieMap = makeLockMap({
      extraContainers: [
        {
          id: 'tie_crate',
          kind: 'crate',
          x: 360,
          y: 232,
          lootTableId: 'crate',
          channelMs: 1000,
        },
      ],
      omitDefaultDoorA: false,
    });
    const sim2 = newSim(tieMap);
    sim2.player.x = DOOR_A_CENTER.x - 40; // 360
    sim2.player.y = DOOR_A_CENTER.y; // 272
    const tieCrate = sim2.containers[0];
    if (tieCrate === undefined) throw new Error('tie crate missing');
    tieCrate.x = 360;
    tieCrate.y = DOOR_A_CENTER.y - 40; // 232: both door (400,272) and crate (360,232) are 40px away.
    expect(sim2.getSnapshot().nearbyInteractable?.kind).toBe('door');
    sim2.drainEvents();
    pressE(sim2);
    expect(
      sim2.drainEvents().some((e) => e.type === 'toast' && e.text === '需要「琥珀门卡」'),
    ).toBe(true);
  });

  it('settles keycards/lockpicks by existing backpack/secure rules', () => {
    // Success: backpack card + lockpicks move to stash; secure card moves too.
    const save = createDefaultSave();
    const sim = newSim(makeLockMap(), save);
    addItemToGrid(sim.backpack, 'keycard_amber', 1, () => 'bp-card');
    addItemToGrid(sim.backpack, 'lockpick', 3, () => 'bp-picks');
    addItemToGrid(sim.secure, 'keycard_cobalt', 1, () => 'sec-card');
    sim.status = 'ended';
    sim.endReason = 'extracted';
    const settled = sim.settle(save);
    expect(settled.stash.items.some((s) => s.itemId === 'keycard_amber')).toBe(true);
    expect(settled.stash.items.some((s) => s.itemId === 'keycard_cobalt')).toBe(true);
    expect(
      settled.stash.items.filter((s) => s.itemId === 'lockpick').reduce((n, s) => n + s.count, 0),
    ).toBe(3);

    // Failure: backpack card lost; secure cobalt card retained; loadout.tools cleared.
    const sim2 = newSim(makeLockMap(), save);
    addItemToGrid(sim2.backpack, 'keycard_amber', 1, () => 'bp-card2');
    addItemToGrid(sim2.backpack, 'lockpick', 2, () => 'bp-picks2');
    addItemToGrid(sim2.secure, 'keycard_cobalt', 1, () => 'sec-card2');
    sim2.status = 'ended';
    sim2.endReason = 'killed';
    const settled2 = sim2.settle(save);
    expect(settled2.stash.items.some((s) => s.itemId === 'keycard_amber')).toBe(false);
    expect(settled2.stash.items.some((s) => s.itemId === 'keycard_cobalt')).toBe(true);
    const settledLockpicks = settled2.stash.items
      .filter((s) => s.itemId === 'lockpick')
      .reduce((n, s) => n + s.count, 0);
    expect(settledLockpicks).toBe(0);
    expect((settled2.loadout as { tools?: Record<string, number> }).tools).toEqual({});
  });
});
