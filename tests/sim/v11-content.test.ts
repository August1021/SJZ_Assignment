import { describe, expect, it } from 'vitest';

import { attachMod } from '../../src/core/attachments';
import { addItemToGrid, getItemByUid } from '../../src/core/inventory';
import { STARTER_PISTOL_UID, createDefaultSave } from '../../src/core/save';
import type { SaveData, WeaponSpec } from '../../src/core/types';
import { AI } from '../../src/data/balance';
import { ENEMY_DEFS } from '../../src/data/enemies';
import type { EnemyKind } from '../../src/data/enemies';
import { MAIN_MAP } from '../../src/data/map';
import type { MainMapData } from '../../src/data/map';
import { buildRaidMap } from '../../src/data/raidMaps';
import { RaidSimulation } from '../../src/sim/RaidSimulation';
import type { SimEvent } from '../../src/sim/types';
import { makeTestMap } from './testMap';

const PLAYER_X = 6 * 32 + 16; // 208
const PLAYER_Y = 6 * 32 + 16; // 208

function newSim(
  save: SaveData = createDefaultSave(),
  map: MainMapData = makeTestMap(),
  seed = 'v11-content-seed',
): RaidSimulation {
  const sim = new RaidSimulation({ seed, save, map });
  sim.aiEnabled = false;
  return sim;
}

/** `currentSpec` is typed as the public WeaponSpec; attachments add `noiseMul` at runtime. */
function resolvedNoiseMul(sim: RaidSimulation): number | undefined {
  const spec = sim.currentSpec as (WeaponSpec & { noiseMul?: number }) | null;
  return spec?.noiseMul;
}

function attachOne(save: SaveData, weaponUid: string, attachmentUid: string): SaveData {
  const result = attachMod(save, weaponUid, attachmentUid);
  if (!result.ok) throw new Error(`attachMod failed: ${result.error}`);
  return result.save;
}

function mapWithEnemies(
  enemies: readonly { kind: EnemyKind; x: number; y: number }[],
): MainMapData {
  const base = makeTestMap();
  return {
    ...base,
    enemySpawns: enemies.map((enemy, index) => ({
      id: `enemy_${index}`,
      kind: enemy.kind,
      x: enemy.x,
      y: enemy.y,
      patrolPoints: [{ x: enemy.x, y: enemy.y }],
    })),
  };
}

// ---------------------------------------------------------------------------
// Shotgun pellets & attachment-resolved weapon specs
// ---------------------------------------------------------------------------

const ASSAULT_MODS = [
  ['att-scope', 'att_scope'],
  ['att-sup', 'att_suppressor'],
  ['att-ext', 'att_ext_mag'],
  ['att-grip', 'att_light_grip'],
  ['att-stock', 'att_heavy_stock'],
] as const;

/** weapon_assault with the content-economy §4 worked-example 5-slot build. */
function moddedAssaultSave(ammoRounds = 40): SaveData {
  let save = createDefaultSave();
  addItemToGrid(save.stash, 'weapon_assault', 1, () => 'w-assault');
  for (const [uid, itemId] of ASSAULT_MODS) {
    addItemToGrid(save.stash, itemId, 1, () => uid);
    save = attachOne(save, 'w-assault', uid);
  }
  save.loadout.primaryItemUid = 'w-assault';
  save.loadout.ammo = { ammo_556: ammoRounds };
  return save;
}

describe('v1.1 shotgun pellets', () => {
  it('spends one shell per trigger pull and fires 8 independently resolved pellets', () => {
    const enemyX = 12 * 32 + 16; // 400
    const enemyY = PLAYER_Y;
    const map = mapWithEnemies([{ kind: 'elite', x: enemyX, y: enemyY }]);
    const save = createDefaultSave();
    addItemToGrid(save.stash, 'weapon_shotgun', 1, () => 'sg-pellets');
    save.loadout.primaryItemUid = 'sg-pellets';
    save.loadout.ammo = { ammo_shell: 10 };

    const sim = newSim(save, map, 'shotgun-pellets');
    expect(sim.player.weaponId).toBe('weapon_shotgun');
    expect(sim.player.magAmmo).toBe(5);
    expect(sim.player.reserveAmmo).toBe(5);
    sim.player.x = enemyX - 60;
    sim.player.y = enemyY;
    sim.drainEvents();

    const events: SimEvent[] = [];
    sim.update(25, { aimX: enemyX, aimY: enemyY, firing: true });
    events.push(...sim.drainEvents());

    // One shell, one shot event, eight live pellets before any of them can land.
    expect(sim.player.magAmmo).toBe(4);
    expect(sim.player.reserveAmmo).toBe(5);
    expect(sim.bullets.filter((bullet) => bullet.active && bullet.owner === 'player')).toHaveLength(
      8,
    );
    expect(events.filter((event) => event.type === 'shot')).toHaveLength(1);

    for (let i = 0; i < 12; i += 1) {
      sim.update(25, { aimX: enemyX, aimY: enemyY });
      events.push(...sim.drainEvents());
    }

    // At 60px every pellet's ±7.5° spread still overlaps the elite: 8 independent
    // hits, each mitigated by its own armour computation (8 raw -> 6 damage).
    const elite = sim.enemies[0];
    if (elite === undefined) throw new Error('elite missing');
    expect(events.filter((event) => event.type === 'hit')).toHaveLength(8);
    expect(elite.hp).toBe(215 - 8 * 6);
    expect(elite.armorDurability).toBe(115 - 8 * 8);
  });

  it('keeps 8 pellets but applies shotgun-compatible choke mods to spread/range', () => {
    let save = createDefaultSave();
    addItemToGrid(save.stash, 'weapon_shotgun', 1, () => 'sg-choke');
    addItemToGrid(save.stash, 'att_choke', 1, () => 'choke-uid');
    save = attachOne(save, 'sg-choke', 'choke-uid');
    save.loadout.primaryItemUid = 'sg-choke';
    save.loadout.ammo = { ammo_shell: 5 };

    const sim = newSim(save, makeTestMap(), 'shotgun-choke');
    const spec = sim.currentSpec;
    expect(spec?.pellets).toBe(8);
    expect(spec?.spreadDeg).toBeCloseTo(11, 6);
    expect(spec?.maxRange).toBe(403); // round(360 * 1.12)
    expect(spec?.damage).toBe(8);
    const snap = sim.getSnapshot();
    expect(snap.player.damage).toBe(8);
    expect(snap.player.maxRange).toBe(403);
    expect(snap.player.magazineSize).toBe(5);
    expect(snap.player.magAmmo).toBe(5);

    sim.update(25, { aimX: sim.player.x - 100, aimY: sim.player.y, firing: true });
    expect(sim.bullets.filter((bullet) => bullet.active && bullet.owner === 'player')).toHaveLength(
      8,
    );
    expect(sim.player.magAmmo).toBe(4);
  });
});

describe('v1.1 attachment-resolved weapons (stack uid + stash)', () => {
  it('resolves the five-slot assault build from stash stack uids', () => {
    const sim = newSim(moddedAssaultSave(40), makeTestMap(), 'assault-mods');
    const snap = sim.getSnapshot();

    expect(snap.player.weaponId).toBe('weapon_assault');
    expect(snap.player.weaponName).toBe('岩羊突击步枪');
    // content-economy §4 worked example: 25 / 2.4 / 104 / 36 / 2310 / 945 / 0.55.
    expect(snap.player.damage).toBe(25);
    expect(snap.player.fireIntervalMs).toBe(104);
    expect(snap.player.maxRange).toBe(945);
    expect(snap.player.magazineSize).toBe(36);
    expect(snap.player.magAmmo).toBe(36);
    expect(snap.player.reserveAmmo).toBe(4);

    const spec = sim.currentSpec;
    expect(spec?.spreadDeg).toBeCloseTo(2.4, 6);
    expect(spec?.reloadMs).toBe(2310);
    expect(resolvedNoiseMul(sim)).toBeCloseTo(0.55, 6);
    expect(spec?.pellets).toBeUndefined();
    expect(spec?.ammoId).toBe('ammo_556');

    // Reload obeys the resolved magazine size + reload time (36 rounds / 2310ms).
    expect(sim.shoot()).toBe(true);
    expect(sim.player.magAmmo).toBe(35);
    expect(sim.reload()).toBe(true);
    sim.update(2_200);
    expect(sim.player.reloading).not.toBeNull();
    expect(sim.player.magAmmo).toBe(35);
    sim.update(125);
    expect(sim.player.reloading).toBeNull();
    expect(sim.player.magAmmo).toBe(36);
    expect(sim.player.reserveAmmo).toBe(3);
  });

  it('never fills a magazine past the resolved size when the ammo budget is smaller', () => {
    const sim = newSim(moddedAssaultSave(20), makeTestMap(), 'assault-small-ammo');
    const snap = sim.getSnapshot();
    expect(snap.player.magazineSize).toBe(36);
    expect(snap.player.magAmmo).toBe(20);
    expect(snap.player.reserveAmmo).toBe(0);
    expect(sim.reload()).toBe(false);
  });

  it('resolves the starter pistol stack uid from stash (quick magazine: 10 rounds / 880ms)', () => {
    let save = createDefaultSave();
    addItemToGrid(save.stash, 'att_quick_mag', 1, () => 'att-qm');
    save = attachOne(save, STARTER_PISTOL_UID, 'att-qm');

    const sim = newSim(save, makeTestMap(), 'pistol-quick-mag');
    const snap = sim.getSnapshot();
    expect(snap.player.weaponId).toBe('weapon_pistol');
    expect(snap.player.magazineSize).toBe(10);
    expect(snap.player.magAmmo).toBe(10);
    expect(snap.player.reserveAmmo).toBe(14); // 24 loose - 10 loaded
    expect(sim.currentSpec?.reloadMs).toBe(880);
  });

  it('shrinks gunshot hearing range by the resolved noiseMul (suppressor 0.55)', () => {
    const enemyPos = { x: PLAYER_X + 224, y: PLAYER_Y }; // raider hearing 320; 224 inside base, outside 176
    const map = mapWithEnemies([{ kind: 'raider', ...enemyPos }]);

    // Plain assault: 320px hearing >= 224px -> gunshot alerts the raider.
    const plainSave = createDefaultSave();
    addItemToGrid(plainSave.stash, 'weapon_assault', 1, () => 'w-plain');
    plainSave.loadout.primaryItemUid = 'w-plain';
    plainSave.loadout.ammo = { ammo_556: 10 };
    const plain = newSim(plainSave, map, 'noise-plain');
    plain.elapsedMs = 70_000; // past the 60s grace window
    plain.drainEvents();
    plain.update(25, { aimX: plain.player.x - 100, aimY: plain.player.y, firing: true });
    expect(plain.enemies[0]?.state).toBe('alert');

    // Suppressed assault: 320 * 0.55 = 176px < 224px -> shot goes unheard.
    let supSave = createDefaultSave();
    addItemToGrid(supSave.stash, 'weapon_assault', 1, () => 'w-sup');
    addItemToGrid(supSave.stash, 'att_suppressor', 1, () => 'att-sup');
    supSave = attachOne(supSave, 'w-sup', 'att-sup');
    supSave.loadout.primaryItemUid = 'w-sup';
    supSave.loadout.ammo = { ammo_556: 10 };
    const sup = newSim(supSave, map, 'noise-suppressed');
    expect(resolvedNoiseMul(sup)).toBeCloseTo(0.55, 6);
    sup.elapsedMs = 70_000;
    sup.drainEvents();
    sup.update(25, { aimX: sup.player.x - 100, aimY: sup.player.y, firing: true });
    expect(sup.enemies[0]?.state).toBe('patrol');
  });
});

// ---------------------------------------------------------------------------
// Five medical types and their restrictions
// ---------------------------------------------------------------------------

function medicalSave(medical: Record<string, number>): SaveData {
  const save = createDefaultSave();
  save.loadout.medical = medical;
  return save;
}

function newMedicalSim(medical: Record<string, number>, seed = 'v11-medical-seed'): RaidSimulation {
  return newSim(medicalSave(medical), makeTestMap(), seed);
}

describe('v1.1 five medical types and their restrictions', () => {
  it('reports all five special medical counts in the snapshot', () => {
    const sim = newMedicalSim({
      med_bandage: 1,
      medkit: 1,
      med_spray: 1,
      med_painkiller: 1,
      med_stim: 1,
    });
    const player = sim.getSnapshot().player;
    expect(player.medicalItems).toEqual({
      med_bandage: 1,
      medkit: 1,
      med_spray: 1,
      med_painkiller: 1,
      med_stim: 1,
    });
    expect(player.medicalCount).toBe(5);
    expect(player.bandages).toBe(1);
    expect(player.medkits).toBe(1);
  });

  it('spray: refuses at >=60 HP and never heals past 60', () => {
    const sim = newMedicalSim({ med_spray: 2 });
    sim.player.hp = 70;
    expect(sim.useMedical('spray')).toBe(false);
    expect(sim.channel).toBeNull();
    expect(sim.medical.spray).toBe(2);

    sim.player.hp = 60;
    expect(sim.useMedical('spray')).toBe(false);
    expect(sim.medical.spray).toBe(2);

    sim.player.hp = 50;
    expect(sim.useMedical('med_spray')).toBe(true);
    expect(sim.channel).toMatchObject({ kind: 'medical', durationMs: 500 });
    sim.update(450);
    expect(sim.player.hp).toBe(50); // only applied when the channel completes
    sim.update(50);
    expect(sim.player.hp).toBe(60);
    expect(sim.medical.spray).toBe(1);

    // At 59 HP the spray still starts but only tops the player up to the 60 cap.
    sim.player.hp = 59;
    expect(sim.useMedical('spray')).toBe(true);
    sim.update(500);
    expect(sim.player.hp).toBe(60);
    expect(sim.medical.spray).toBe(0);
  });

  it('painkiller: requires HP strictly below 40', () => {
    const sim = newMedicalSim({ med_painkiller: 1 });
    sim.player.hp = 40;
    expect(sim.useMedical('painkiller')).toBe(false);
    expect(sim.channel).toBeNull();
    expect(sim.medical.painkiller).toBe(1);

    sim.player.hp = 39;
    expect(sim.useMedical('painkiller')).toBe(true);
    expect(sim.channel).toMatchObject({ kind: 'medical', durationMs: 1_800 });
    sim.update(1_800);
    expect(sim.player.hp).toBe(89);
    expect(sim.medical.painkiller).toBe(0);
  });

  it('stim: refuses when HP and stamina are both full, otherwise restores +55 stamina / +8 HP once', () => {
    const full = newMedicalSim({ med_stim: 2 }, 'stim-full');
    expect(full.useMedical('stim')).toBe(false);
    expect(full.channel).toBeNull();
    expect(full.medical.stim).toBe(2);

    // Full HP but missing stamina: usable; stamina gain is exactly 55 (on top of
    // the natural regen both sims share), HP is unchanged.
    const stim = newMedicalSim({ med_stim: 2 }, 'stim-stamina');
    const control = newMedicalSim({ med_stim: 2 }, 'stim-control');
    stim.player.stamina = 30;
    control.player.stamina = 30;
    expect(stim.useMedical('stim')).toBe(true);
    expect(stim.channel).toMatchObject({ kind: 'medical', durationMs: 600 });
    stim.update(600);
    control.update(600);
    expect(stim.player.hp).toBe(100);
    expect(stim.player.stamina - control.player.stamina).toBeCloseTo(55, 5);
    expect(stim.medical.stim).toBe(1);

    // Full stamina but damaged: heals 8 HP and does not touch stamina.
    stim.player.hp = 90;
    stim.player.stamina = 100;
    expect(stim.useMedical('stim')).toBe(true);
    stim.update(600);
    expect(stim.player.hp).toBe(98);
    expect(stim.player.stamina).toBe(100);
    expect(stim.medical.stim).toBe(0);
  });

  it('keeps the legacy bandage/medkit channels and allows only one medical channel at a time', () => {
    const sim = newMedicalSim({ med_bandage: 2, medkit: 1, med_spray: 1 });
    sim.player.hp = 30;
    expect(sim.useMedical('bandage')).toBe(true);
    expect(sim.channel).toMatchObject({ kind: 'medical', durationMs: 1_200 });
    expect(sim.useMedical('medkit')).toBe(false);
    expect(sim.useMedical('spray')).toBe(false);
    expect(sim.medical.medkit).toBe(1);
    expect(sim.medical.spray).toBe(1);
    sim.update(1_200);
    expect(sim.player.hp).toBe(55);
    expect(sim.medical.bandage).toBe(1);
    expect(sim.player.medicalCount).toBe(3);
    expect(sim.getSnapshot().player.medicalCount).toBe(3);

    // Full HP: the legacy heals cannot be started and nothing is consumed.
    const fullSim = newMedicalSim({ med_bandage: 2, medkit: 1 }, 'medical-full-hp');
    expect(fullSim.useMedical('bandage')).toBe(false);
    expect(fullSim.useMedical('medkit')).toBe(false);
    expect(fullSim.useMedical()).toBe(false);
    expect(fullSim.channel).toBeNull();
    expect(fullSim.medical.bandage).toBe(2);
    expect(fullSim.medical.medkit).toBe(1);
  });

  it('auto-selects painkiller below 40 HP and otherwise falls back to bandage', () => {
    const low = newMedicalSim({ med_painkiller: 1, med_bandage: 2 }, 'medical-auto-low');
    low.player.hp = 39;
    expect(low.useMedical()).toBe(true);
    expect(low.channel?.label).toBe('使用镇痛剂');
    low.update(1_800);
    expect(low.player.hp).toBe(89);
    expect(low.medical.painkiller).toBe(0);
    expect(low.medical.bandage).toBe(2);

    // At exactly 40 HP the painkiller gate rejects it, so the auto choice is the bandage.
    const gated = newMedicalSim({ med_painkiller: 1, med_bandage: 2 }, 'medical-auto-gated');
    gated.player.hp = 40;
    expect(gated.useMedical()).toBe(true);
    expect(gated.channel?.label).toBe('使用绷带');
    gated.update(1_200);
    expect(gated.player.hp).toBe(65);
    expect(gated.medical.bandage).toBe(1);
    expect(gated.medical.painkiller).toBe(1);
  });

  it('cancels on movement, weapon switch and damage without consuming the item', () => {
    // Movement cancels.
    const moveSim = newMedicalSim({ med_bandage: 2 }, 'medical-move');
    moveSim.player.hp = 40;
    expect(moveSim.useMedical('bandage')).toBe(true);
    moveSim.update(600);
    moveSim.update(25, { moveX: 1 });
    expect(moveSim.channel).toBeNull();
    expect(moveSim.medical.bandage).toBe(2);
    expect(moveSim.player.hp).toBe(40);
    moveSim.update(1_200);
    expect(moveSim.player.hp).toBe(40);
    expect(moveSim.medical.bandage).toBe(2);
    expect(moveSim.drainEvents().some((event) => event.type === 'medical_done')).toBe(false);

    // Weapon switch (input edge) cancels.
    const switchSave = createDefaultSave();
    switchSave.loadout.medical = { medkit: 1 };
    addItemToGrid(switchSave.stash, 'weapon_shotgun', 1, () => 'sg-switch');
    switchSave.loadout.primaryItemUid = 'sg-switch';
    switchSave.loadout.ammo = { ammo_shell: 5, ammo_pistol: 12 };
    const switchSim = newSim(switchSave, makeTestMap(), 'medical-switch');
    switchSim.player.hp = 20;
    expect(switchSim.useMedical('medkit')).toBe(true);
    switchSim.update(1_000);
    expect(switchSim.channel?.kind).toBe('medical');
    switchSim.update(25, { switchWeapon: true });
    expect(switchSim.channel).toBeNull();
    expect(switchSim.medical.medkit).toBe(1);
    expect(switchSim.player.hp).toBe(20);
    expect(switchSim.player.weaponSlot).toBe('sidearm');

    // Taking damage cancels; the enemy is close enough that the hit is certain.
    const damageSave = createDefaultSave();
    damageSave.loadout.medical = { medkit: 1 };
    const damageMap = mapWithEnemies([{ kind: 'raider', x: PLAYER_X + 60, y: PLAYER_Y }]);
    const damageSim = new RaidSimulation({
      seed: 'medical-damage',
      save: damageSave,
      map: damageMap,
    });
    damageSim.elapsedMs = 70_000;
    const enemy = damageSim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    enemy.state = 'combat';
    enemy.angle = Math.PI;
    enemy.lastKnownX = damageSim.player.x;
    enemy.lastKnownY = damageSim.player.y;
    damageSim.player.hp = 40;
    damageSim.drainEvents();
    expect(damageSim.useMedical('medkit')).toBe(true);
    let sawHit = false;
    for (let i = 0; i < 120 && damageSim.status === 'running'; i += 1) {
      damageSim.update(25, {});
      if (damageSim.drainEvents().some((event) => event.type === 'player_hit')) sawHit = true;
      if (sawHit) break;
    }
    expect(sawHit).toBe(true);
    expect(damageSim.channel).toBeNull();
    expect(damageSim.medical.medkit).toBe(1);
    expect(damageSim.player.hp).toBe(40 - ENEMY_DEFS.raider.damage);
  });

  it('useStackInGrid applies the same new-medical gate and consumes only on completion', () => {
    const sim = newMedicalSim({}, 'medical-grid');
    addItemToGrid(sim.backpack, 'med_painkiller', 1, () => 'pk-stack');
    sim.player.hp = 40;
    expect(sim.useStackInGrid('backpack', 'pk-stack')).toBe(false);
    expect(getItemByUid(sim.backpack, 'pk-stack')).not.toBeNull();
    expect(sim.medical.painkiller).toBe(0);
    expect(sim.channel).toBeNull();

    sim.player.hp = 39;
    expect(sim.useStackInGrid('backpack', 'pk-stack')).toBe(true);
    expect(getItemByUid(sim.backpack, 'pk-stack')).toBeNull();
    expect(sim.medical.painkiller).toBe(1);
    expect(sim.channel).toMatchObject({ kind: 'medical', durationMs: 1_800 });
    sim.update(1_800);
    expect(sim.player.hp).toBe(89);
    expect(sim.medical.painkiller).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Armour movement / sprint modifiers
// ---------------------------------------------------------------------------

function armorSave(armorItemId: string | null): SaveData {
  const save = createDefaultSave();
  if (armorItemId !== null) {
    addItemToGrid(save.stash, armorItemId, 1, () => `armor-${armorItemId}`);
    save.loadout.armorItemUid = `armor-${armorItemId}`;
  }
  return save;
}

function measureWalk(armorItemId: string | null, durability?: number): number {
  const sim = newSim(armorSave(armorItemId), makeTestMap(), 'armor-walk');
  sim.player.x = 3 * 32 + 16; // 112
  sim.player.y = PLAYER_Y;
  if (durability !== undefined) sim.player.armorDurability = durability;
  const startX = sim.player.x;
  sim.update(500, { moveX: 1 });
  return sim.player.x - startX;
}

function measureSprint(
  armorItemId: string | null,
  durability?: number,
): { distance: number; stamina: number } {
  const sim = newSim(armorSave(armorItemId), makeTestMap(), 'armor-sprint');
  sim.player.x = 3 * 32 + 16; // 112
  sim.player.y = PLAYER_Y;
  sim.player.stamina = 100;
  if (durability !== undefined) sim.player.armorDurability = durability;
  const startX = sim.player.x;
  sim.update(500, { moveX: 1, sprint: true });
  return { distance: sim.player.x - startX, stamina: sim.player.stamina };
}

describe('v1.1 armour movement and sprint modifiers', () => {
  it('applies moveSpeedPct only while the armour still has durability', () => {
    // 170 px/s * 0.5s = 85px baseline.
    expect(measureWalk(null)).toBeCloseTo(85, 4);
    expect(measureWalk('armor_scout')).toBeCloseTo(170 * 1.06 * 0.5, 4); // 90.1
    expect(measureWalk('armor_exo')).toBeCloseTo(170 * 1.08 * 0.5, 4); // 91.8
    expect(measureWalk('armor_fortress')).toBeCloseTo(170 * 0.93 * 0.5, 4); // 79.05
    // A broken/empty armour gives no bonus at all.
    expect(measureWalk('armor_scout', 0)).toBeCloseTo(85, 4);
    expect(measureWalk('armor_exo', 0)).toBeCloseTo(85, 4);
  });

  it('applies sprintDrainPct (exo -20%) only while the armour is active', () => {
    // Baseline: 240 px/s * 0.5s = 120px, 22/s * 0.5s = 11 stamina.
    const bare = measureSprint(null);
    expect(bare.distance).toBeCloseTo(120, 4);
    expect(bare.stamina).toBeCloseTo(89, 4);

    // Exo: +8% sprint speed, -20% sprint drain -> 129.6px and 8.8 stamina.
    const exo = measureSprint('armor_exo');
    expect(exo.distance).toBeCloseTo(240 * 1.08 * 0.5, 4);
    expect(exo.stamina).toBeCloseTo(100 - 22 * 0.8 * 0.5, 4);

    // Scout: +6% movement, no sprint-drain modifier.
    const scout = measureSprint('armor_scout');
    expect(scout.distance).toBeCloseTo(240 * 1.06 * 0.5, 4);
    expect(scout.stamina).toBeCloseTo(89, 4);

    // Durability 0: the exo bonuses disappear.
    const broken = measureSprint('armor_exo', 0);
    expect(broken.distance).toBeCloseTo(120, 4);
    expect(broken.stamina).toBeCloseTo(89, 4);
  });
});

// ---------------------------------------------------------------------------
// 60-second AI grace window
// ---------------------------------------------------------------------------

describe('v1.1 60s AI grace window', () => {
  it('scales enemy vision by 0.8 before 60s and restores it afterwards', () => {
    // guard vision 270: in grace 216 < 240 -> cannot see; after grace 270 >= 240.
    const map = mapWithEnemies([{ kind: 'guard', x: PLAYER_X + 240, y: PLAYER_Y }]);
    const sim = new RaidSimulation({ seed: 'grace-vision', save: createDefaultSave(), map });
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    enemy.angle = Math.PI; // facing west, straight at the player

    sim.elapsedMs = AI.graceMs - 100; // 59_900
    sim.update(75); // 59_975: still inside the grace window
    expect(sim.elapsedMs).toBeLessThan(AI.graceMs);
    expect(enemy.state).toBe('patrol');

    sim.update(25); // 60_000: grace is over, full vision range applies
    expect(sim.elapsedMs).toBe(AI.graceMs);
    expect(enemy.state).toBe('combat');
  });

  it('scales gunshot hearing by 0.55 before 60s and restores it afterwards', () => {
    // raider hearing 320: in grace 176 < 200 -> shot unheard; after grace 320 >= 200.
    const map = mapWithEnemies([{ kind: 'raider', x: PLAYER_X + 200, y: PLAYER_Y }]);
    const sim = new RaidSimulation({ seed: 'grace-hearing', save: createDefaultSave(), map });
    sim.aiEnabled = false; // isolate hearing from vision / movement
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    enemy.angle = -Math.PI / 2; // facing north; the player is west, outside the cone
    const aimWest = { aimX: sim.player.x - 100, aimY: sim.player.y };

    sim.elapsedMs = AI.graceMs - 125; // 59_875
    sim.drainEvents();
    sim.update(25, { ...aimWest, firing: true }); // 59_900, shot #1 inside grace
    expect(sim.player.magAmmo).toBe(11);
    expect(enemy.state).toBe('patrol'); // 320 * 0.55 = 176 < 200

    // Walk past the grace boundary; the pistol cooldown (240ms) also expires.
    sim.update(175, aimWest); // 60_075
    expect(enemy.state).toBe('patrol');
    sim.update(100, aimWest); // 60_175, cooldown reaches 0 but no new shot yet
    expect(enemy.state).toBe('patrol');
    expect(sim.player.magAmmo).toBe(11);

    sim.update(25, { ...aimWest, firing: true }); // 60_200, shot #2 at full hearing
    expect(sim.player.magAmmo).toBe(10);
    expect(enemy.state).toBe('alert'); // 320 >= 200
  });

  it('does not scale enemy bullet damage during the grace window', () => {
    const map = mapWithEnemies([{ kind: 'raider', x: PLAYER_X + 60, y: PLAYER_Y }]);
    const sim = new RaidSimulation({ seed: 'grace-damage', save: createDefaultSave(), map });
    const enemy = sim.enemies[0];
    if (enemy === undefined) throw new Error('enemy missing');
    sim.elapsedMs = 1_000; // deep inside grace
    enemy.state = 'combat';
    enemy.angle = Math.PI;
    enemy.lastKnownX = sim.player.x;
    enemy.lastKnownY = sim.player.y;
    sim.drainEvents();

    let hitValue: number | null = null;
    for (let i = 0; i < 80 && hitValue === null; i += 1) {
      sim.update(25, {});
      for (const event of sim.drainEvents()) {
        if (event.type === 'player_hit') hitValue = event.value ?? null;
      }
    }
    expect(hitValue).toBe(ENEMY_DEFS.raider.damage);
    expect(sim.player.hp).toBe(100 - ENEMY_DEFS.raider.damage);
    expect(sim.elapsedMs).toBeLessThan(AI.graceMs);
  });
});

// ---------------------------------------------------------------------------
// Collection archive + failure settlement with attachments
// ---------------------------------------------------------------------------

describe('v1.1 settle: collection archive, attached weapons and tools', () => {
  it('records only actually kept collectibles: secure on failure, backpack+secure on success', () => {
    const save = createDefaultSave();
    const failSim = newSim(save, makeTestMap(), 'collection-fail');
    addItemToGrid(failSim.backpack, 'col_rail_ticket', 1, () => 'bp-ticket');
    addItemToGrid(failSim.secure, 'col_glass_plate', 1, () => 'sec-plate');
    failSim.status = 'ended';
    failSim.endReason = 'killed';
    const failed = failSim.settle(save);
    expect(failed.collection).toEqual({ col_glass_plate: true });
    expect(failed.stash.items.some((stack) => stack.itemId === 'col_rail_ticket')).toBe(false);
    expect(failed.stash.items.some((stack) => stack.itemId === 'col_glass_plate')).toBe(true);
    expect(save.collection).toEqual({}); // the source save is never mutated

    // Idempotent second settle: no duplicate stash stack and no extra stats.
    const again = failSim.settle(save);
    expect(again).toBe(failed);
    expect(again.collection).toEqual({ col_glass_plate: true });
    expect(again.stash.items.filter((stack) => stack.itemId === 'col_glass_plate')).toHaveLength(1);

    const okSave = createDefaultSave();
    const okSim = newSim(okSave, makeTestMap(), 'collection-success');
    addItemToGrid(okSim.backpack, 'col_field_notes', 1, () => 'bp-notes');
    addItemToGrid(okSim.secure, 'col_brass_compass', 1, () => 'sec-compass');
    okSim.status = 'ended';
    okSim.endReason = 'extracted';
    const succeeded = okSim.settle(okSave);
    expect(succeeded.collection).toEqual({ col_field_notes: true, col_brass_compass: true });
    expect(succeeded.stash.items.some((stack) => stack.itemId === 'col_field_notes')).toBe(true);
    expect(succeeded.stash.items.some((stack) => stack.itemId === 'col_brass_compass')).toBe(true);
    expect(okSim.settle(okSave)).toBe(succeeded);
  });

  it('failure removes the lost initial weapon, its attachments and its weaponMods pointer; other guns keep theirs', () => {
    let save = createDefaultSave();
    addItemToGrid(save.stash, 'weapon_shotgun', 1, () => 'sg-lost');
    addItemToGrid(save.stash, 'att_choke', 1, () => 'choke-lost');
    addItemToGrid(save.stash, 'weapon_carbine', 1, () => 'carbine-kept');
    addItemToGrid(save.stash, 'att_light_stock', 1, () => 'stock-kept');
    addItemToGrid(save.stash, 'armor_exo', 1, () => 'armor-lost');
    save = attachOne(save, 'sg-lost', 'choke-lost');
    save = attachOne(save, 'carbine-kept', 'stock-kept');
    save.loadout.primaryItemUid = 'sg-lost';
    save.loadout.armorItemUid = 'armor-lost';

    const sim = newSim(save, makeTestMap(), 'settle-failure-attachments');
    expect(sim.getSnapshot().player.weaponId).toBe('weapon_shotgun');
    expect(sim.currentSpec?.maxRange).toBe(403); // choke applied from stash uid
    expect(sim.getSnapshot().player.armorDurability).toBe(120);
    sim.status = 'ended';
    sim.endReason = 'timeout';

    const settled = sim.settle(save);
    expect(settled.stash.items.some((stack) => stack.uid === 'sg-lost')).toBe(false);
    expect(settled.stash.items.some((stack) => stack.uid === 'choke-lost')).toBe(false);
    expect(settled.stash.items.some((stack) => stack.uid === 'armor-lost')).toBe(false);
    expect(settled.weaponMods['sg-lost']).toBeUndefined();
    // Unrelated weapon + attachment remain installed and sellable as a pair.
    expect(settled.stash.items.some((stack) => stack.uid === 'carbine-kept')).toBe(true);
    expect(settled.stash.items.some((stack) => stack.uid === 'stock-kept')).toBe(true);
    expect(settled.weaponMods['carbine-kept']).toEqual({ stock: 'stock-kept' });
    expect(settled.loadout.primaryItemUid).toBeNull();
    expect(settled.loadout.sidearmItemUid).toBeNull();
    expect(settled.loadout.armorItemUid).toBeNull();
    expect(sim.lastSettlement?.removedUids).toEqual(
      expect.arrayContaining(['sg-lost', 'choke-lost', 'armor-lost', STARTER_PISTOL_UID]),
    );
    expect(sim.lastSettlement?.removedUids).not.toContain('carbine-kept');
    expect(sim.lastSettlement?.removedUids).not.toContain('stock-kept');

    // The source save is untouched; a repeated settle is cached and removes nothing more.
    expect(save.weaponMods['sg-lost']).toEqual({ muzzle: 'choke-lost' });
    expect(save.stash.items.some((stack) => stack.uid === 'sg-lost')).toBe(true);
    const again = sim.settle(save);
    expect(again).toBe(settled);
    expect(again.stash.items.some((stack) => stack.uid === 'carbine-kept')).toBe(true);
    expect(again.weaponMods['carbine-kept']).toEqual({ stock: 'stock-kept' });
  });

  it('success keeps the weapon, its attachments, its weaponMods pointer and records collectibles', () => {
    let save = createDefaultSave();
    addItemToGrid(save.stash, 'weapon_shotgun', 1, () => 'sg-keep');
    addItemToGrid(save.stash, 'att_choke', 1, () => 'choke-keep');
    save = attachOne(save, 'sg-keep', 'choke-keep');
    save.loadout.primaryItemUid = 'sg-keep';

    const sim = newSim(save, makeTestMap(), 'settle-success-attachments');
    addItemToGrid(sim.backpack, 'col_film_reel', 1, () => 'bp-reel');
    sim.status = 'ended';
    sim.endReason = 'extracted';

    const settled = sim.settle(save);
    expect(settled.stash.items.some((stack) => stack.uid === 'sg-keep')).toBe(true);
    expect(settled.stash.items.some((stack) => stack.uid === 'choke-keep')).toBe(true);
    expect(settled.weaponMods['sg-keep']).toEqual({ muzzle: 'choke-keep' });
    expect(settled.loadout.primaryItemUid).toBe('sg-keep');
    expect(settled.collection).toEqual({ col_film_reel: true });
    expect(settled.stash.items.some((stack) => stack.itemId === 'col_film_reel')).toBe(true);

    const again = sim.settle(save);
    expect(again).toBe(settled);
    expect(again.stash.items.filter((stack) => stack.itemId === 'col_film_reel')).toHaveLength(1);
    expect(again.weaponMods['sg-keep']).toEqual({ muzzle: 'choke-keep' });
  });

  it('writes loadout.tools.lockpick back after partial use and clears it on failure', () => {
    // Two tool lockpicks start in the loadout; one is spent on a locked door.
    const map = makeLockMapForTools();
    const save = createDefaultSave();
    save.loadout.tools = { lockpick: 2 };
    const sim = newSim(save, map, 'tools-writeback');
    expect(sim.toolLockpicks).toBe(2);
    const door = sim.doors[0];
    if (door === undefined) throw new Error('door missing');
    sim.player.x = door.cx * 32 + 16 - 30;
    sim.player.y = door.cy * 32 + 16;
    sim.drainEvents();
    sim.update(25, { interactHeld: false });
    sim.update(25, { interactHeld: true });
    for (let i = 0; i < 100 && !door.opened && sim.status === 'running'; i += 1) {
      sim.update(25, { interactHeld: true });
    }
    expect(door.opened).toBe(true);
    expect(sim.toolLockpicks).toBe(1);
    sim.status = 'ended';
    sim.endReason = 'extracted';
    const settled = sim.settle(save);
    expect(settled.loadout.tools).toEqual({ lockpick: 1 });

    // Failure clears any remaining loadout tools (and the source save is untouched).
    const failSave = createDefaultSave();
    failSave.loadout.tools = { lockpick: 2 };
    const failSim = newSim(failSave, map, 'tools-failure');
    failSim.status = 'ended';
    failSim.endReason = 'killed';
    const failed = failSim.settle(failSave);
    expect(failed.loadout.tools).toEqual({});
    expect(failSave.loadout.tools).toEqual({ lockpick: 2 });
  });
});

/** Small map with a single lockpick-locked door (no keycard required). */
function makeLockMapForTools(): MainMapData {
  const base = makeTestMap();
  return {
    ...base,
    doors: [
      {
        id: 'door_tool',
        cx: 9,
        cy: 6,
        label: '工具间铁门',
        lock: { kind: 'lockpick', itemId: 'lockpick', channelMs: 2_400, noiseRadius: 220 },
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// mapId wiring and snapshot identity
// ---------------------------------------------------------------------------

describe('v1.1 mapId wiring and snapshot identity', () => {
  it('builds a raid map from (mapId, seed) and exposes its identity in the snapshot', () => {
    const seed = 'v11-map-seed';
    const expected = buildRaidMap('camp_mist', seed);
    const sim = new RaidSimulation({ seed, save: createDefaultSave(), mapId: 'camp_mist' });
    expect(sim.map).toEqual(expected);
    expect(sim.map).not.toBe(MAIN_MAP);

    const snap = sim.getSnapshot();
    expect(snap.mapId).toBe('camp_mist');
    expect(snap.mapName).toBe(expected.name);
    expect(snap.mapName.length).toBeGreaterThan(0);
    expect(snap.difficulty).toBe(1);
    expect(snap.difficulty).toBe(expected.difficulty);
  });

  it('legacy runs without map/mapId keep MAIN_MAP and report the legacy identity', () => {
    const sim = new RaidSimulation({ seed: 'legacy-seed', save: createDefaultSave() });
    expect(sim.map).toBe(MAIN_MAP);
    const snap = sim.getSnapshot();
    expect(snap.mapId).toBe('main');
    expect(snap.mapName).toBe('封锁区');
    expect(snap.difficulty).toBe(3);
  });

  it('an explicit map fixture wins over mapId and reports the fixture identity', () => {
    const map: MainMapData = {
      ...makeTestMap(),
      mapId: 'test_fixture',
      name: '测试地图',
      difficulty: 4,
    };
    const sim = new RaidSimulation({
      seed: 'fixture-seed',
      save: createDefaultSave(),
      map,
      mapId: 'camp_mist',
    });
    expect(sim.map).toBe(map);
    expect(sim.getSnapshot()).toMatchObject({
      mapId: 'test_fixture',
      mapName: '测试地图',
      difficulty: 4,
    });
  });
});
