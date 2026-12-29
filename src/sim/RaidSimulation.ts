/**
 * RaidSimulation — the pure, deterministic in-raid game loop.
 *
 * No Phaser, no DOM, no wall-clock timers. The Phaser scene drives this class
 * with `update(dtMs, input)` and renders from the public state / `getSnapshot()`.
 * All random draws flow through seeded `Rng` streams:
 *   - `${seed}:combat`   — shot spread and AI fire spread
 *   - `${seed}:extracts` — open extract selection (2–3 distinct candidates)
 *   - `${seed}:loot:${containerId}` — per-container loot (order-independent)
 *
 * Time is advanced in <= 25ms substeps inside `update` so large deltas cannot
 * tunnel bullets or bodies through walls, while tests can advance the 10-minute
 * timer with a handful of big `update()` calls.
 */

import {
  AI,
  BACKPACK,
  COMBAT,
  INTERACTION,
  LOOT_GRID,
  PLAYER,
  RAID,
  SECURE,
} from '../data/balance';
import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyDef } from '../data/enemies';
import { getItemDef, isItemId } from '../data/items';
import {
  CONTAINER_META,
  MAIN_MAP,
  cellCenter,
  isBlockedAt,
  isPointWalkable,
  isWalkableTile,
  pickActiveExtractIds,
  pointToCell,
} from '../data/map';
import type { DoorDef, LockSpec, MainMapData } from '../data/map';
import { WEAPON_SPECS, isWeaponId } from '../data/weapons';
import { buildRaidMap } from '../data/raidMaps';
import { nextAIState } from '../core/ai/fsm';
import type { AIEvent, AIState } from '../core/ai/fsm';
import { resolveWeaponSpec } from '../core/attachments';
import { computeDamage } from '../core/damage';
import { cloneSaveData, sellValue } from '../core/economy';
import {
  createExtractionState,
  expireExtraction,
  interruptExtraction,
  startExtraction as startExtractState,
  tickExtraction,
} from '../core/extraction';
import type { ExtractionState } from '../core/extraction';
import {
  addItemToGrid,
  cloneGrid,
  createGrid,
  getItemByUid,
  gridValue,
  moveItem,
  placeItem,
  removeItem,
  rotateItemAt,
  transferItem,
} from '../core/inventory';
import { rollLoot } from '../core/loot';
import { createNavGrid, findPath, hasLineOfSight } from '../core/navigation';
import type { GridNav } from '../core/navigation';
import { createRng } from '../core/rng';
import type { Rng } from '../core/rng';
import type {
  GridState,
  ItemStack,
  RaidEndReason,
  RaidInput,
  SaveData,
  WeaponModsState,
  WeaponSpec,
} from '../core/types';
import {
  EXTRACT_LEAVE_GRACE_PX,
  FOG_VIEW,
  GRENADE_TUNING,
  LOCK_TUNING,
  MAX_EVENT_QUEUE,
  SIM_SUBSTEP_MS,
} from './constants';
import type {
  BulletEntity,
  ChannelSnapshot,
  ContainerEntity,
  DoorEntity,
  EnemyEntity,
  EquippedWeapon,
  ExtractState,
  LockChannelState,
  MedicalCounts,
  MedicalKind,
  MedicalUseKind,
  NearbyInteractableSnapshot,
  PlayerState,
  RaidSimulationOptions,
  RaidStatus,
  ReloadState,
  SettlementReport,
  SimEvent,
  SimRaidSummary,
  SimSnapshot,
  ThrowableEntity,
  TutorialState,
  WeaponSlotId,
} from './types';

interface ContainerChannelState {
  containerId: string;
  elapsedMs: number;
  durationMs: number;
  label: string;
}

interface MedicalChannelState {
  kind: MedicalKind;
  itemId: string;
  label: string;
  heal: number;
  staminaRestore: number;
  healCap: number | undefined;
  durationMs: number;
  elapsedMs: number;
}

interface ResolvedLoadout {
  weapons: Record<WeaponSlotId, EquippedWeapon | null>;
  armorDurability: number;
  armorReduction: number;
  armorMoveSpeedPct: number;
  armorSprintDrainPct: number;
  medical: MedicalCounts;
  grenadeCount: number;
  reserveAmmo: Record<string, number>;
  emergencyFallback: boolean;
}

type InteractTarget =
  | { kind: 'door'; door: DoorEntity; distance: number }
  | { kind: 'container'; container: ContainerEntity; distance: number };

type ResolvedWeaponSpec = WeaponSpec & { noiseMul: number };

const MEDICAL_ITEM_BY_KIND: Readonly<Record<MedicalKind, string>> = {
  bandage: 'med_bandage',
  medkit: 'medkit',
  spray: 'med_spray',
  painkiller: 'med_painkiller',
  stim: 'med_stim',
};

const MEDICAL_KINDS: readonly MedicalKind[] = ['bandage', 'medkit', 'spray', 'painkiller', 'stim'];

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function angleDelta(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function finiteCount(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

function countFrom(
  record: Readonly<Record<string, number>> | null | undefined,
  ...keys: string[]
): number {
  if (record === null || record === undefined) return 0;
  for (const key of keys) {
    const count = finiteCount(record[key]);
    if (count > 0) return count;
  }
  return 0;
}

function cloneStacks(stacks: readonly ItemStack[]): ItemStack[] {
  return stacks.map((stack) => ({ ...stack }));
}

function stackValueOf(stacks: readonly ItemStack[]): number {
  return stacks.reduce((sum, stack) => sum + getItemDef(stack.itemId).value * stack.count, 0);
}

function readLoadoutTools(loadout: unknown): Readonly<Record<string, number>> {
  if (typeof loadout !== 'object' || loadout === null) return {};
  const tools = (loadout as { tools?: unknown }).tools;
  if (typeof tools !== 'object' || tools === null) return {};
  return tools as Readonly<Record<string, number>>;
}

function writeLoadoutTools(loadout: unknown, tools: Record<string, number>): void {
  if (typeof loadout !== 'object' || loadout === null) return;
  (loadout as { tools?: Record<string, number> }).tools = tools;
}

function totalMedicalCount(medical: MedicalCounts): number {
  return medical.bandage + medical.medkit + medical.spray + medical.painkiller + medical.stim;
}

function medicalKindFromItemId(itemId: string): MedicalKind | null {
  switch (itemId) {
    case 'med_bandage':
      return 'bandage';
    case 'medkit':
    case 'med_kit':
      return 'medkit';
    case 'med_spray':
      return 'spray';
    case 'med_painkiller':
      return 'painkiller';
    case 'med_stim':
      return 'stim';
    default:
      return null;
  }
}

export class RaidSimulation {
  readonly seed: string | number;
  readonly map: MainMapData;
  readonly rng: Rng;
  readonly nav: GridNav;

  readonly player: PlayerState;
  readonly backpack: GridState;
  readonly secure: GridState;
  readonly containers: ContainerEntity[] = [];
  readonly doors: DoorEntity[] = [];
  readonly enemies: EnemyEntity[] = [];
  /** Fixed-capacity bullet pool (size `RAID.bulletPoolSize`); iterate and check `.active`. */
  readonly bullets: BulletEntity[];
  readonly throwables: ThrowableEntity[] = [];
  /** All 4 candidate extracts, each with its rolled `active` flag. */
  readonly extracts: ExtractState[];
  /** Ids selected by the seeded roll (2–3 distinct ids). */
  readonly activeExtractIds: string[];
  readonly tutorial: TutorialState = {
    moved: false,
    openedContainer: false,
    extractedStarted: false,
  };
  /** Initial loadout references copied from the source save (used on failure). */
  readonly initialLoadoutUids: {
    primary: string | null;
    sidearm: string | null;
    armor: string | null;
  };

  status: RaidStatus = 'running';
  endReason: RaidEndReason | null = null;
  paused = false;
  elapsedMs = 0;
  timeRemainingMs: number = RAID.durationMs;
  kills = 0;

  /** When false, existing enemies freeze and do not perceive/fire (test / debug hook). */
  aiEnabled = true;

  /** Quick-use medical counts (`med_bandage` / `medkit`), not the inventory grid. */
  readonly medical: MedicalCounts;
  /** Remaining reserve rounds keyed by ammo item id (`ammo_pistol`, `ammo_rifle`). */
  readonly reserveAmmo: Record<string, number>;
  grenadeCount: number;
  /** Lockpicks carried via `loadout.tools.lockpick` (in addition to backpack/secure stacks). */
  toolLockpicks: number;

  /** Container whose grid the UI should currently show (after a completed open). */
  activeContainerId: string | null = null;
  /** Extraction channel state from `core/extraction`. */
  extractionState: ExtractionState = createExtractionState();
  extractId: string | null = null;
  /** Filled the first time `settle()` runs; `null` until then. */
  lastSettlement: SettlementReport | null = null;

  /** Effective map identity shown by the HUD (legacy MAIN_MAP reports `main`). */
  readonly mapId: string;
  readonly mapName: string;
  readonly difficulty: number;

  private readonly weaponMods: WeaponModsState;
  private readonly stashItems: readonly ItemStack[];
  private armorMoveSpeedPct = 0;
  private armorSprintDrainPct = 0;
  private containerChannel: ContainerChannelState | null = null;
  private medicalChannel: MedicalChannelState | null = null;
  private lockChannelState: LockChannelState | null = null;
  private readonly extractRng: Rng;

  private bulletCursor = 0;
  private bulletSeq = 0;
  private throwableSeq = 0;
  private uidSeq = 0;
  private settleSeq = 0;
  private grenadeCooldownMs = 0;
  private staminaRegenDelayMs = 0;

  private prevInteractHeld = false;
  private prevSwitchWeapon = false;
  private prevReload = false;
  private prevUseMedical = false;
  private prevUseThrowable = false;
  /** Set when damage interrupts a container channel: don't auto-restart while E stays held. */
  private interactLocked = false;

  private readonly events: SimEvent[] = [];
  private settledResult: SaveData | null = null;

  constructor(options: RaidSimulationOptions) {
    const { seed, save } = options;
    this.seed = seed;
    const mapIdOption =
      typeof options.mapId === 'string' && options.mapId.trim() !== '' ? options.mapId : undefined;
    this.map =
      options.map ?? (mapIdOption !== undefined ? buildRaidMap(mapIdOption, seed) : MAIN_MAP);
    this.mapId = this.map.mapId ?? mapIdOption ?? 'main';
    this.mapName = this.map.name ?? (this.mapId === 'main' ? '封锁区' : this.mapId);
    this.difficulty = this.map.difficulty ?? (this.mapId === 'main' ? 3 : 1);
    this.weaponMods = save.weaponMods ? { ...save.weaponMods } : {};
    this.stashItems = save.stash?.items ?? [];
    this.rng = createRng(`${String(seed)}:combat`);
    this.extractRng = createRng(`${String(seed)}:extracts`);

    for (const door of this.map.doors ?? []) {
      this.doors.push({ ...door, opened: false });
    }

    this.nav = createNavGrid(this.map.width, this.map.height, (x, y) => {
      const row = this.map.rows[y];
      const ch = row === undefined ? '#' : row.charAt(x) || '#';
      return !isWalkableTile(ch) || this.isDoorClosedCell(x, y);
    });

    this.backpack = createGrid(BACKPACK.width, BACKPACK.height);
    this.secure = createGrid(SECURE.width, SECURE.height);

    // Seeded extract roll: 2–3 distinct candidates, at least one far from spawn.
    this.activeExtractIds = pickActiveExtractIds(this.map, () => this.extractRng.next());
    const activeSet = new Set(this.activeExtractIds);
    this.extracts = this.map.extracts.map((def) => ({
      id: def.id,
      name: def.name,
      x: def.x,
      y: def.y,
      radius: def.radius,
      active: activeSet.has(def.id),
    }));

    // Containers start empty; loot is rolled once, on first completed open.
    for (const def of this.map.containers) {
      const lock = def.lock ?? null;
      this.containers.push({
        id: def.id,
        kind: def.kind,
        x: def.x,
        y: def.y,
        lootTableId: def.lootTableId,
        channelMs: def.channelMs > 0 ? def.channelMs : INTERACTION.containerHold[def.kind],
        grid: createGrid(LOOT_GRID.width, LOOT_GRID.height),
        opened: false,
        completed: false,
        lock,
        unlocked: lock === null,
        label: def.label ?? CONTAINER_META[def.kind]?.label ?? def.kind,
      });
    }

    // Enemies.
    for (const spawn of this.map.enemySpawns) {
      const def = ENEMY_DEFS[spawn.kind];
      const patrolPoints = spawn.patrolPoints.map((p) => ({ x: p.x, y: p.y }));
      let angle = 0;
      const lookAt = patrolPoints[1] ?? patrolPoints[0];
      if (lookAt !== undefined && distance(lookAt.x, lookAt.y, spawn.x, spawn.y) > 1) {
        angle = Math.atan2(lookAt.y - spawn.y, lookAt.x - spawn.x);
      }
      let patrolIndex = 0;
      if (
        patrolPoints.length > 1 &&
        patrolPoints[0] !== undefined &&
        distance(patrolPoints[0].x, patrolPoints[0].y, spawn.x, spawn.y) < 4
      ) {
        patrolIndex = 1;
      }
      this.enemies.push({
        id: spawn.id,
        kind: spawn.kind,
        name: def.name,
        x: spawn.x,
        y: spawn.y,
        homeX: spawn.x,
        homeY: spawn.y,
        angle,
        hp: def.maxHp,
        maxHp: def.maxHp,
        armorReduction: def.armorReduction,
        armorDurability: def.armorDurability,
        radius: def.radius,
        state: 'patrol',
        stateTimeMs: 0,
        lastKnownX: spawn.x,
        lastKnownY: spawn.y,
        patrolIndex,
        patrolPoints,
        fireCooldownMs: 0,
        path: [],
        pathIndex: 0,
        hitFlashMs: 0,
        alive: true,
        lostSightMs: 0,
        repathMs: 0,
        lastPathGoalX: -1,
        lastPathGoalY: -1,
      });
    }

    // Bullet pool.
    this.bullets = Array.from({ length: RAID.bulletPoolSize }, () => ({
      id: 0,
      owner: 'player' as const,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      damage: 0,
      radius: 0,
      remainingRange: 0,
      active: false,
    }));

    // Loadout (never mutates the source save).
    const resolved = this.resolveLoadout(save);
    this.medical = resolved.medical;
    this.grenadeCount = resolved.grenadeCount;
    this.reserveAmmo = resolved.reserveAmmo;
    this.toolLockpicks = finiteCount(readLoadoutTools(save.loadout)[LOCK_TUNING.lockpickItemId]);
    this.armorMoveSpeedPct = resolved.armorMoveSpeedPct;
    this.armorSprintDrainPct = resolved.armorSprintDrainPct;
    this.initialLoadoutUids = {
      primary: save.loadout.primaryItemUid,
      sidearm: save.loadout.sidearmItemUid,
      armor: save.loadout.armorItemUid,
    };

    const spawn = this.map.playerSpawn;
    const readMedical = (): MedicalCounts => this.medical;
    const readGrenades = (): number => this.grenadeCount;
    const readCurrentWeapon = (): EquippedWeapon | null => this.currentWeapon;
    const readCurrentSpec = (): WeaponSpec | null => this.currentSpec;
    const readReserveAmmo = (ammoId: string): number => this.reserveAmmo[ammoId] ?? 0;
    const readChannel = (): ChannelSnapshot | null => this.getChannelSnapshot();
    this.player = {
      x: spawn.x,
      y: spawn.y,
      radius: PLAYER.radius,
      angle: 0,
      hp: PLAYER.maxHp,
      maxHp: PLAYER.maxHp,
      stamina: PLAYER.staminaMax,
      maxStamina: PLAYER.staminaMax,
      armorDurability: resolved.armorDurability,
      armorMaxDurability: resolved.armorDurability,
      armorReduction: resolved.armorReduction,
      sprinting: false,
      fireCooldownMs: 0,
      reloading: null,
      weaponSlot: resolved.weapons.primary !== null ? 'primary' : 'sidearm',
      weapons: resolved.weapons,
      get bandages(): number {
        return readMedical().bandage;
      },
      get medkits(): number {
        return readMedical().medkit;
      },
      get grenades(): number {
        return readGrenades();
      },
      get medicalCount(): number {
        return totalMedicalCount(readMedical());
      },
      get throwableCount(): number {
        return readGrenades();
      },
      get weaponId(): string | null {
        return readCurrentWeapon()?.weaponId ?? null;
      },
      get weaponName(): string {
        return readCurrentSpec()?.name ?? '';
      },
      get magAmmo(): number {
        return readCurrentWeapon()?.magAmmo ?? 0;
      },
      get magazineSize(): number {
        return readCurrentSpec()?.magazineSize ?? 0;
      },
      get reserveAmmo(): number {
        const spec = readCurrentSpec();
        return spec === null ? 0 : readReserveAmmo(spec.ammoId);
      },
      get channel(): ChannelSnapshot | null {
        return readChannel();
      },
    };
  }

  // -------------------------------------------------------------------------
  // Getters / read-only helpers
  // -------------------------------------------------------------------------

  /** Current weapon occupant of the active slot (null when unarmed — should not happen). */
  get currentWeapon(): EquippedWeapon | null {
    return this.player.weapons[this.player.weaponSlot];
  }

  get currentSpec(): WeaponSpec | null {
    const weapon = this.currentWeapon;
    if (weapon === null) return null;
    return this.specForWeapon(weapon);
  }

  /** Effective weapon spec (with attachments + `noiseMul`) for any equipped slot. */
  private specForWeapon(
    weapon: Pick<EquippedWeapon, 'weaponId' | 'itemId' | 'weaponUid'>,
  ): ResolvedWeaponSpec | null {
    if (!isWeaponId(weapon.weaponId)) return null;
    try {
      const resolved = resolveWeaponSpec(
        weapon.itemId || weapon.weaponId,
        weapon.weaponUid ?? undefined,
        this.weaponMods,
        this.stashItems,
      );
      if (
        resolved !== null &&
        typeof resolved.damage === 'number' &&
        Number.isFinite(resolved.magazineSize)
      ) {
        return resolved;
      }
    } catch {
      // Fall back to the base weapon definition below.
    }
    return { ...WEAPON_SPECS[weapon.weaponId], noiseMul: 1 };
  }

  private currentNoiseMul(): number {
    const spec = this.currentSpec as ResolvedWeaponSpec | null;
    const mul = spec?.noiseMul;
    return typeof mul === 'number' && Number.isFinite(mul) ? mul : 1;
  }

  /** Read-only handle on the active lockpick channel state, if any. */
  get lockChannel(): LockChannelState | null {
    return this.lockChannelState;
  }

  /** Alias for `timeRemainingMs` (kept in sync by `update`). */
  get remainingMs(): number {
    return this.timeRemainingMs;
  }

  /** Total base value of backpack + secure contents. */
  get lootValue(): number {
    return gridValue(this.backpack) + gridValue(this.secure);
  }

  get zoneName(): string {
    const { x, y } = this.player;
    for (const zone of this.map.zones) {
      const r = zone.rect;
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
        return zone.name;
      }
    }
    return this.map.zones[0]?.name ?? '封锁区';
  }

  /** Snapshot of whatever is currently channelling (medical > container > extract). */
  get channel(): ChannelSnapshot | null {
    return this.getChannelSnapshot();
  }

  // -------------------------------------------------------------------------
  // Loadout resolution (pure read from SaveData)
  // -------------------------------------------------------------------------

  private resolveLoadout(save: SaveData): ResolvedLoadout {
    const weapons: Record<WeaponSlotId, EquippedWeapon | null> = { primary: null, sidearm: null };
    const equippedStackUids = new Set<string>();

    const specOfStack = (
      stack: ItemStack,
    ): { weaponId: string; itemId: string; slot: WeaponSlotId } | null => {
      if (!isItemId(stack.itemId)) return null;
      const def = getItemDef(stack.itemId);
      if (def.category !== 'weapon' || def.weaponId === undefined || !isWeaponId(def.weaponId)) {
        return null;
      }
      const spec = WEAPON_SPECS[def.weaponId];
      return {
        weaponId: def.weaponId,
        itemId: def.id,
        slot: spec.slot === 'primary' ? 'primary' : 'sidearm',
      };
    };

    const findByUid = (uid: string | null): ItemStack | null =>
      uid === null ? null : (save.stash.items.find((stack) => stack.uid === uid) ?? null);

    const tryEquip = (stack: ItemStack | null): void => {
      if (stack === null || equippedStackUids.has(stack.uid)) return;
      const info = specOfStack(stack);
      if (info === null || weapons[info.slot] !== null) return;
      weapons[info.slot] = {
        weaponId: info.weaponId,
        itemId: info.itemId,
        weaponUid: stack.uid,
        magAmmo: 0,
      };
      equippedStackUids.add(stack.uid);
    };

    tryEquip(findByUid(save.loadout.primaryItemUid));
    tryEquip(findByUid(save.loadout.sidearmItemUid));

    // If the sidearm reference is missing, fall back to any sidearm lying in the stash.
    if (weapons.sidearm === null) {
      const candidate = save.stash.items.find((stack) => {
        if (equippedStackUids.has(stack.uid)) return false;
        return specOfStack(stack)?.slot === 'sidearm';
      });
      if (candidate !== undefined) tryEquip(candidate);
    }

    let emergencyFallback = false;
    // Guarantee at least one usable weapon even for a broken / empty save.
    if (weapons.primary === null && weapons.sidearm === null) {
      weapons.sidearm = {
        weaponId: 'weapon_pistol',
        itemId: 'weapon_pistol',
        weaponUid: null,
        magAmmo: 0,
      };
      emergencyFallback = true;
    }

    // Ammo budget = loadout loose rounds. Mags are filled from this budget (never created).
    const ammoBudget: Record<string, number> = {};
    for (const [key, raw] of Object.entries(save.loadout.ammo)) {
      if (!isItemId(key)) continue;
      const def = getItemDef(key);
      if (def.category !== 'ammo') continue;
      const count = finiteCount(raw);
      if (count > 0) ammoBudget[key] = count;
    }
    if (emergencyFallback) {
      ammoBudget['ammo_pistol'] = Math.max(24, ammoBudget['ammo_pistol'] ?? 0);
    }
    for (const slot of ['primary', 'sidearm'] as const) {
      const weapon = weapons[slot];
      if (weapon === null || !isWeaponId(weapon.weaponId)) continue;
      const spec = this.specForWeapon(weapon) ?? WEAPON_SPECS[weapon.weaponId];
      const available = ammoBudget[spec.ammoId] ?? 0;
      const fill = Math.min(spec.magazineSize, available);
      weapon.magAmmo = fill;
      ammoBudget[spec.ammoId] = available - fill;
    }

    // Armour.
    let armorDurability = 0;
    let armorReduction = 0;
    let armorMoveSpeedPct = 0;
    let armorSprintDrainPct = 0;
    const armorStack = findByUid(save.loadout.armorItemUid);
    if (armorStack !== null && isItemId(armorStack.itemId)) {
      const armor = getItemDef(armorStack.itemId).armor;
      if (armor !== undefined) {
        armorDurability = armor.durability;
        armorReduction = armor.reduction;
        armorMoveSpeedPct = armor.moveSpeedPct ?? 0;
        armorSprintDrainPct = armor.sprintDrainPct ?? 0;
      }
    }

    // Medical + throwable quick counts (both id and short key spellings).
    const medical: MedicalCounts = {
      bandage: countFrom(save.loadout.medical, 'med_bandage', 'bandage'),
      medkit: countFrom(save.loadout.medical, 'medkit', 'med_kit'),
      spray: countFrom(save.loadout.medical, 'med_spray', 'spray'),
      painkiller: countFrom(save.loadout.medical, 'med_painkiller', 'painkiller'),
      stim: countFrom(save.loadout.medical, 'med_stim', 'stim'),
    };
    const grenadeCount = countFrom(save.loadout.throwable, 'grenade', 'grenades');

    return {
      weapons,
      armorDurability,
      armorReduction,
      armorMoveSpeedPct,
      armorSprintDrainPct,
      medical,
      grenadeCount,
      reserveAmmo: ammoBudget,
      emergencyFallback,
    };
  }

  // -------------------------------------------------------------------------
  // Main tick
  // -------------------------------------------------------------------------

  /**
   * Advance the simulation. Negative / non-finite dt is ignored. The delta is
   * subdivided into <= 25ms steps; button edges (reload, switch, medical,
   * throwable, interact press) are sampled once per `update` call, while
   * continuous inputs (move, fire, sprint, hold-E) apply on every substep.
   */
  update(dtMs: number, input: Partial<RaidInput> = {}): void {
    if (this.status === 'ended' || this.paused) return;
    if (typeof dtMs !== 'number' || !Number.isFinite(dtMs) || dtMs <= 0) return;

    // Never try to simulate absurd deltas (defensive; 10min raid plus slack is plenty).
    let remaining = Math.min(dtMs, RAID.durationMs + 10_000);

    // Aim first so edge-triggered throw / direct fire use the current pointer.
    if (typeof input.aimX === 'number' && typeof input.aimY === 'number') {
      this.updateAim(input.aimX, input.aimY);
    }

    // Edge-triggered actions (one per update call).
    if (input.switchWeapon && !this.prevSwitchWeapon) this.toggleWeapon();
    if (input.reload && !this.prevReload) this.reload();
    if (input.useMedical && !this.prevUseMedical) this.useMedical();
    if (input.useThrowable && !this.prevUseThrowable) {
      this.throwGrenade(input.aimX, input.aimY);
    }
    const interactHeld = Boolean(input.interactHeld);
    if (!interactHeld) this.interactLocked = false;
    if (interactHeld && !this.prevInteractHeld) this.handleInteractPressed();

    this.prevSwitchWeapon = Boolean(input.switchWeapon);
    this.prevReload = Boolean(input.reload);
    this.prevUseMedical = Boolean(input.useMedical);
    this.prevUseThrowable = Boolean(input.useThrowable);
    this.prevInteractHeld = interactHeld;

    while (remaining > 0 && this.status === 'running') {
      const stepMs = Math.min(SIM_SUBSTEP_MS, remaining);
      this.step(stepMs, input, interactHeld);
      remaining -= stepMs;
    }
  }

  private step(dtMs: number, input: Partial<RaidInput>, interactHeld: boolean): void {
    if (this.status !== 'running') return;

    this.elapsedMs += dtMs;
    this.timeRemainingMs = Math.max(0, RAID.durationMs - this.elapsedMs);
    if (this.timeRemainingMs <= 0) {
      this.timeRemainingMs = 0;
      this.finishRaid('timeout');
      return;
    }

    this.player.fireCooldownMs = Math.max(0, this.player.fireCooldownMs - dtMs);
    this.grenadeCooldownMs = Math.max(0, this.grenadeCooldownMs - dtMs);

    this.updatePlayerMovement(dtMs, input);
    this.updateAimFromInput(input);
    this.updateReloadTimer(dtMs);

    this.updateChannels(dtMs, interactHeld);
    if (this.status !== 'running') return;

    if (input.firing === true) this.shoot();

    this.updateThrowables(dtMs);
    if (this.status !== 'running') return;

    this.updateBullets(dtMs);
    if (this.status !== 'running') return;

    if (this.aiEnabled) {
      this.updateEnemies(dtMs);
      if (this.status !== 'running') return;
      this.separateEnemies();
    }

    if (this.player.hp <= 0) this.finishRaid('killed');
  }

  private updateAimFromInput(input: Partial<RaidInput>): void {
    if (typeof input.aimX === 'number' && typeof input.aimY === 'number') {
      this.updateAim(input.aimX, input.aimY);
    }
  }

  private updateAim(aimX: number, aimY: number): void {
    if (!Number.isFinite(aimX) || !Number.isFinite(aimY)) return;
    const dx = aimX - this.player.x;
    const dy = aimY - this.player.y;
    if (Math.hypot(dx, dy) < 0.001) return;
    this.player.angle = Math.atan2(dy, dx);
  }

  private updatePlayerMovement(dtMs: number, input: Partial<RaidInput>): void {
    const p = this.player;
    const rawX = typeof input.moveX === 'number' && Number.isFinite(input.moveX) ? input.moveX : 0;
    const rawY = typeof input.moveY === 'number' && Number.isFinite(input.moveY) ? input.moveY : 0;
    const magnitude = Math.hypot(rawX, rawY);
    const movingIntent = magnitude > 0.01;
    let mx = 0;
    let my = 0;
    if (movingIntent) {
      if (magnitude > 1) {
        mx = rawX / magnitude;
        my = rawY / magnitude;
      } else {
        mx = rawX;
        my = rawY;
      }
      if (this.medicalChannel !== null) this.cancelMedical('移动中断治疗');
    }

    const wantsSprint = input.sprint === true && movingIntent;
    if (wantsSprint && p.stamina > 0 && (p.sprinting || p.stamina >= PLAYER.sprintMinStamina)) {
      p.sprinting = true;
    } else if (!wantsSprint || p.stamina <= 0) {
      p.sprinting = false;
    }

    const armorActive = p.armorDurability > 0;
    const speedMul = armorActive ? 1 + this.armorMoveSpeedPct : 1;
    let speed: number = PLAYER.moveSpeed * speedMul;
    if (p.sprinting) {
      speed = PLAYER.sprintSpeed * speedMul;
      const drainMul = armorActive ? Math.max(0, 1 + this.armorSprintDrainPct) : 1;
      p.stamina = Math.max(0, p.stamina - (PLAYER.sprintDrainPerSec * drainMul * dtMs) / 1000);
      this.staminaRegenDelayMs = PLAYER.staminaRegenDelayMs;
      if (p.stamina <= 0) p.sprinting = false;
    } else if (this.staminaRegenDelayMs > 0) {
      this.staminaRegenDelayMs = Math.max(0, this.staminaRegenDelayMs - dtMs);
    } else if (p.stamina < p.maxStamina) {
      p.stamina = Math.min(p.maxStamina, p.stamina + (PLAYER.staminaRegenPerSec * dtMs) / 1000);
    }

    if (mx === 0 && my === 0) return;
    const startX = p.x;
    const startY = p.y;
    const dx = (mx * speed * dtMs) / 1000;
    const dy = (my * speed * dtMs) / 1000;
    // Axis-separated collision gives sliding along walls (X then Y).
    if (dx !== 0) {
      const nextX = p.x + dx;
      if (this.isWorldWalkable(nextX, p.y, p.radius)) p.x = nextX;
    }
    if (dy !== 0) {
      const nextY = p.y + dy;
      if (this.isWorldWalkable(p.x, nextY, p.radius)) p.y = nextY;
    }
    if (Math.hypot(p.x - startX, p.y - startY) > 0.001) this.tutorial.moved = true;
  }

  private updateReloadTimer(dtMs: number): void {
    const reload = this.player.reloading;
    if (reload === null) return;
    reload.remainingMs = Math.max(0, reload.remainingMs - dtMs);
    if (reload.remainingMs <= 0) this.finishReload();
  }

  private finishReload(): void {
    const reload = this.player.reloading;
    const weapon = this.currentWeapon;
    const spec = this.currentSpec;
    this.player.reloading = null;
    if (reload === null || weapon === null || spec === null) return;
    const need = Math.max(0, spec.magazineSize - weapon.magAmmo);
    const available = this.reserveAmmo[spec.ammoId] ?? 0;
    const take = Math.min(need, available);
    weapon.magAmmo += take;
    this.reserveAmmo[spec.ammoId] = Math.max(0, available - take);
  }

  private updateChannels(dtMs: number, interactHeld: boolean): void {
    // --- Lockpick channel (hold E, stay within 46px of the door/lock). ------
    if (this.lockChannelState !== null) {
      const lock = this.lockChannelState;
      if (!interactHeld) {
        this.cancelLockChannel('松手，撬锁中断');
      } else {
        const point = this.lockTargetPoint(lock);
        if (point === null || this.lockTargetAlreadyOpen(lock)) {
          this.lockChannelState = null;
        } else if (
          distance(this.player.x, this.player.y, point.x, point.y) > PLAYER.interactRange
        ) {
          this.cancelLockChannel('离开范围，撬锁中断');
        } else {
          lock.elapsedMs += dtMs;
          if (lock.elapsedMs >= lock.durationMs) this.completeLockChannel();
        }
      }
    }

    // --- Container channel (hold E, stay in range). -------------------------
    if (this.containerChannel !== null) {
      const channel = this.containerChannel;
      if (!interactHeld) {
        this.cancelContainerChannel('松手，搜刮中断');
      } else {
        const container = this.containers.find((c) => c.id === channel.containerId);
        if (container === undefined) {
          this.cancelContainerChannel('容器不存在，搜刮中断');
        } else if (!container.unlocked) {
          this.cancelContainerChannel('容器未解锁，搜刮中断');
        } else if (
          distance(this.player.x, this.player.y, container.x, container.y) > PLAYER.interactRange
        ) {
          this.cancelContainerChannel('离开范围，搜刮中断');
        } else {
          channel.elapsedMs += dtMs;
          if (channel.elapsedMs >= channel.durationMs) this.completeContainerChannel(container);
        }
      }
    }

    if (
      this.containerChannel === null &&
      this.lockChannelState === null &&
      interactHeld &&
      !this.interactLocked &&
      this.medicalChannel === null &&
      this.extractionState.status !== 'channeling'
    ) {
      const target = this.findInteractTarget();
      if (target !== null && target.kind === 'container') {
        const near = target.container;
        if (!near.opened && (near.lock === null || near.unlocked)) {
          this.startContainerChannel(near);
        }
      }
    }

    // --- Medical channel (cannot overlap container/extract channels). ------
    if (this.medicalChannel !== null) {
      const med = this.medicalChannel;
      med.elapsedMs += dtMs;
      if (med.elapsedMs >= med.durationMs) this.finishMedical();
    }

    // --- Extraction channel (E starts once; leaving radius + 12 aborts). ----
    if (this.extractionState.status === 'channeling' && this.extractId !== null) {
      const extract = this.extracts.find((e) => e.id === this.extractId);
      const inside =
        extract !== undefined &&
        extract.active &&
        distance(this.player.x, this.player.y, extract.x, extract.y) <=
          extract.radius + EXTRACT_LEAVE_GRACE_PX;

      if (!inside) {
        this.abortExtraction('离开撤离区，撤离中断');
      } else {
        this.extractionState = tickExtraction(this.extractionState, dtMs, {
          insideZone: true,
          active: true,
          channelMs: RAID.extractChannelMs,
        });
        if (this.extractionState.status === 'extracted') {
          this.extractionState = {
            status: 'extracted',
            elapsedMs: RAID.extractChannelMs,
            progress: 1,
          };
          this.finishRaid('extracted');
        }
      }
    }
  }

  private startContainerChannel(container: ContainerEntity): void {
    if (
      this.containerChannel !== null ||
      this.medicalChannel !== null ||
      this.lockChannelState !== null
    ) {
      return;
    }
    if (container.lock !== null && !container.unlocked) return;
    const durationMs =
      container.channelMs > 0 ? container.channelMs : INTERACTION.containerHold[container.kind];
    this.containerChannel = {
      containerId: container.id,
      elapsedMs: 0,
      durationMs,
      label: container.label,
    };
  }

  private cancelContainerChannel(reason: string): void {
    if (this.containerChannel === null) return;
    this.containerChannel = null;
    this.emitToast(reason);
  }

  private completeContainerChannel(container: ContainerEntity): void {
    this.containerChannel = null;
    const firstOpen = !container.completed;
    container.opened = true;
    container.completed = true;
    container.completed = true;
    this.activeContainerId = container.id;
    this.tutorial.openedContainer = true;

    if (firstOpen) {
      // Per-container seeded stream -> the same container has the same loot
      // regardless of the order in which containers are opened.
      const lootRng = createRng(`${String(this.seed)}:loot:${container.id}`);
      let drops: { itemId: string; count: number }[] = [];
      try {
        drops = rollLoot(container.lootTableId, lootRng);
      } catch {
        drops = [];
      }
      for (const drop of drops) {
        const leftover = addItemToGrid(container.grid, drop.itemId, drop.count, (i) =>
          this.nextUid('loot', i),
        );
        if (leftover > 0) {
          this.emitToast(`容器空间不足，${leftover} 件物品未能放入`);
        }
      }
    }

    this.emit({
      type: 'container_opened',
      id: container.id,
      x: container.x,
      y: container.y,
      text: container.label,
      value: container.grid.items.length,
    });
  }

  // -------------------------------------------------------------------------
  // Weapon actions
  // -------------------------------------------------------------------------

  /** Fire the active weapon once (respects cooldown, reload, channels, ammo). */
  shoot(): boolean {
    if (this.status !== 'running' || this.paused) return false;
    if (this.player.reloading !== null) return false;
    if (
      this.medicalChannel !== null ||
      this.containerChannel !== null ||
      this.lockChannelState !== null
    ) {
      return false;
    }
    if (this.player.fireCooldownMs > 0) return false;

    const weapon = this.currentWeapon;
    const spec = this.currentSpec;
    if (weapon === null || spec === null) {
      this.emitToast('没有可用武器');
      return false;
    }
    if (weapon.magAmmo <= 0) {
      if ((this.reserveAmmo[spec.ammoId] ?? 0) > 0) {
        this.reload();
      } else {
        this.emitToast('弹药耗尽');
      }
      return false;
    }

    // Shotguns spend 1 round and fire `pellets` independently scattered projectiles.
    const pellets = clamp(Math.floor(spec.pellets ?? 1), 1, 32);
    const shots: BulletEntity[] = [];
    for (let i = 0; i < pellets; i += 1) {
      const bullet = this.allocateBullet();
      if (bullet === null) break;
      shots.push(bullet);
    }
    const firstBullet = shots[0];
    if (firstBullet === undefined) {
      this.emitToast('弹道已达上限');
      return false;
    }

    const spreadRad = (spec.spreadDeg * Math.PI) / 180;
    const muzzleOffset = this.player.radius + 6;
    for (const bullet of shots) {
      const deviation = (this.rng.next() - 0.5) * spreadRad;
      const angle = this.player.angle + deviation;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let bx = this.player.x + cos * muzzleOffset;
      let by = this.player.y + sin * muzzleOffset;
      if (!this.isWorldWalkable(bx, by, COMBAT.playerBulletRadius)) {
        bx = this.player.x;
        by = this.player.y;
      }

      bullet.id = ++this.bulletSeq;
      bullet.owner = 'player';
      bullet.x = bx;
      bullet.y = by;
      bullet.vx = cos * spec.bulletSpeed;
      bullet.vy = sin * spec.bulletSpeed;
      bullet.damage = spec.damage;
      bullet.radius = COMBAT.playerBulletRadius;
      bullet.remainingRange = spec.maxRange;
      bullet.active = true;
    }

    weapon.magAmmo -= 1;
    this.player.fireCooldownMs = spec.fireIntervalMs;

    this.emit({
      type: 'shot',
      x: this.player.x,
      y: this.player.y,
      angle: this.player.angle,
      weaponId: spec.id,
      slot: this.player.weaponSlot,
      id: String(firstBullet.id),
      value: spec.damage,
    });

    this.alertEnemiesByNoise();

    if (weapon.magAmmo <= 0 && (this.reserveAmmo[spec.ammoId] ?? 0) > 0) this.reload();
    return true;
  }

  /** Start a reload for the active weapon (ammo is moved from reserve on completion). */
  reload(): boolean {
    if (this.status !== 'running' || this.paused) return false;
    if (this.player.reloading !== null) return false;
    if (
      this.medicalChannel !== null ||
      this.containerChannel !== null ||
      this.lockChannelState !== null
    ) {
      return false;
    }

    const weapon = this.currentWeapon;
    const spec = this.currentSpec;
    if (weapon === null || spec === null) return false;
    if (weapon.magAmmo >= spec.magazineSize) return false;
    const available = this.reserveAmmo[spec.ammoId] ?? 0;
    if (available <= 0) {
      this.emitToast('没有备弹');
      return false;
    }

    const state: ReloadState = { active: true, remainingMs: spec.reloadMs, totalMs: spec.reloadMs };
    this.player.reloading = state;
    this.emit({
      type: 'reload',
      id: spec.id,
      weaponId: spec.id,
      slot: this.player.weaponSlot,
      value: spec.reloadMs,
    });
    return true;
  }

  /** Switch the active slot directly (e.g. scene calls `selectWeapon('primary')` on key 1). */
  selectWeapon(slot: WeaponSlotId): boolean {
    if (this.status !== 'running' || this.paused) return false;
    const target = this.player.weapons[slot];
    if (target === null || target === undefined) {
      this.emitToast(slot === 'primary' ? '没有主武器' : '没有副武器');
      return false;
    }
    if (this.player.weaponSlot === slot) return true;

    this.player.weaponSlot = slot;
    this.player.reloading = null;
    if (this.medicalChannel !== null) this.cancelMedical('切换武器中断');
    const spec = isWeaponId(target.weaponId) ? WEAPON_SPECS[target.weaponId] : null;
    this.emit({
      type: 'ui',
      text: `切换武器：${spec?.name ?? target.weaponId}`,
      weaponId: target.weaponId,
      slot,
    });
    return true;
  }

  private toggleWeapon(): void {
    const other: WeaponSlotId = this.player.weaponSlot === 'primary' ? 'sidearm' : 'primary';
    if (this.player.weapons[other] !== null) {
      this.selectWeapon(other);
    } else {
      this.emitToast('没有可切换的武器');
    }
  }

  // -------------------------------------------------------------------------
  // Grenades
  // -------------------------------------------------------------------------

  /** Throw a grenade toward a world-space target (defaults to 200px along aim). */
  throwGrenade(targetX?: number, targetY?: number): boolean {
    if (this.status !== 'running' || this.paused) return false;
    if (this.grenadeCount <= 0) {
      this.emitToast('没有投掷物');
      return false;
    }
    if (this.grenadeCooldownMs > 0) return false;

    const def = getItemDef('grenade');
    const spec = def.throwable;
    if (spec === undefined) return false;

    let tx: number;
    let ty: number;
    if (
      typeof targetX === 'number' &&
      typeof targetY === 'number' &&
      Number.isFinite(targetX) &&
      Number.isFinite(targetY)
    ) {
      tx = targetX;
      ty = targetY;
    } else {
      tx = this.player.x + Math.cos(this.player.angle) * GRENADE_TUNING.defaultThrowRange;
      ty = this.player.y + Math.sin(this.player.angle) * GRENADE_TUNING.defaultThrowRange;
    }

    // Limit the throw distance to the maximum range.
    let dx = tx - this.player.x;
    let dy = ty - this.player.y;
    let d = Math.hypot(dx, dy);
    if (d > GRENADE_TUNING.maxThrowRange) {
      const scale = GRENADE_TUNING.maxThrowRange / d;
      dx *= scale;
      dy *= scale;
      d = GRENADE_TUNING.maxThrowRange;
      tx = this.player.x + dx;
      ty = this.player.y + dy;
    }

    // Pull the landing point back to the last walkable sample so it does not sit inside a wall.
    if (d > 0.001) {
      const ux = dx / d;
      const uy = dy / d;
      let lastGood = 0;
      const stepPx = 8;
      for (let travelled = stepPx; travelled <= d; travelled += stepPx) {
        const px = this.player.x + ux * travelled;
        const py = this.player.y + uy * travelled;
        if (isBlockedAt(this.map, px, py) || this.isDoorClosedAt(px, py)) break;
        lastGood = travelled;
      }
      if (lastGood < d) {
        tx = this.player.x + ux * lastGood;
        ty = this.player.y + uy * lastGood;
      }
    }

    if (this.medicalChannel !== null) this.cancelMedical('投掷中断治疗');

    this.throwables.push({
      id: ++this.throwableSeq,
      x: tx,
      y: ty,
      remainingMs: spec.fuseMs,
      radius: spec.radius,
      maxDamage: spec.maxDamage,
    });
    this.grenadeCount -= 1;
    this.grenadeCooldownMs = GRENADE_TUNING.cooldownMs;

    this.emit({
      type: 'throw',
      x: tx,
      y: ty,
      value: spec.maxDamage,
      id: String(this.throwableSeq),
    });
    return true;
  }

  private updateThrowables(dtMs: number): void {
    for (let i = this.throwables.length - 1; i >= 0; i -= 1) {
      const grenade = this.throwables[i];
      if (grenade === undefined) continue;
      grenade.remainingMs -= dtMs;
      if (grenade.remainingMs > 0) continue;
      this.throwables.splice(i, 1);
      this.explode(grenade);
      if (this.status !== 'running') return;
    }
  }

  private explode(grenade: ThrowableEntity): void {
    this.emit({ type: 'explosion', x: grenade.x, y: grenade.y, value: grenade.radius });

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const d = distance(grenade.x, grenade.y, enemy.x, enemy.y);
      if (d > grenade.radius) continue;
      if (!this.hasPixelLineOfSight(grenade.x, grenade.y, enemy.x, enemy.y)) continue;
      const falloff = 1 - d / Math.max(1, grenade.radius);
      const raw = Math.max(1, Math.round(grenade.maxDamage * falloff));
      this.applyEnemyDamage(enemy, raw);
    }

    const selfDistance = distance(grenade.x, grenade.y, this.player.x, this.player.y);
    if (
      this.status === 'running' &&
      selfDistance <= grenade.radius &&
      this.hasPixelLineOfSight(grenade.x, grenade.y, this.player.x, this.player.y)
    ) {
      const falloff = 1 - selfDistance / Math.max(1, grenade.radius);
      const raw = Math.max(1, Math.round(grenade.maxDamage * falloff));
      this.damagePlayer(raw, grenade.x, grenade.y);
    }
  }

  // -------------------------------------------------------------------------
  // Medical
  // -------------------------------------------------------------------------

  /**
   * Start a medical channel. Accepts a short kind (`bandage`) or an item id
   * (`med_bandage`, `med_spray`, ...). Without an argument, preference order is:
   * painkiller (when hp is below its threshold) → bandage → medkit → spray → stim.
   * The inventory count is only consumed when the channel completes; movement,
   * taking damage, switching weapons or starting extraction cancels it.
   */
  useMedical(kind?: MedicalUseKind): boolean {
    if (this.status !== 'running' || this.paused) return false;
    if (this.medicalChannel !== null) return false;
    if (
      this.containerChannel !== null ||
      this.lockChannelState !== null ||
      this.extractionState.status === 'channeling'
    ) {
      this.emitToast('当前无法治疗');
      return false;
    }

    if (kind !== undefined) {
      const mapped = this.resolveMedicalUseKind(kind);
      if (mapped === null || this.medical[mapped] <= 0) {
        this.emitToast('没有医疗品');
        return false;
      }
      return this.beginMedical(mapped);
    }

    // Auto selection honours each item's restrictions (cap / gate / full-hp).
    const order: readonly MedicalKind[] = ['painkiller', 'bandage', 'medkit', 'spray', 'stim'];
    let firstReason: string | undefined;
    for (const candidate of order) {
      if (this.medical[candidate] <= 0) continue;
      const check = this.medicalUsability(candidate);
      if (check.ok) {
        return this.beginMedical(candidate);
      }
      if (firstReason === undefined && check.reason !== undefined) {
        firstReason = check.reason;
      }
    }
    if (firstReason === undefined) {
      this.emitToast('没有医疗品');
    } else {
      this.emitToast(firstReason);
    }
    return false;
  }

  private resolveMedicalUseKind(kind: MedicalUseKind | string): MedicalKind | null {
    const direct = medicalKindFromItemId(kind);
    if (direct !== null) return direct;
    switch (kind) {
      case 'bandage':
        return 'bandage';
      case 'medkit':
        return 'medkit';
      case 'spray':
        return 'spray';
      case 'painkiller':
        return 'painkiller';
      case 'stim':
        return 'stim';
      default:
        return null;
    }
  }

  /** Whether `kind` can be started right now (pure check, no side effects). */
  private medicalUsability(kind: MedicalKind): { ok: boolean; reason?: string } {
    const itemId = MEDICAL_ITEM_BY_KIND[kind];
    const def = getItemDef(itemId);
    const medSpec = def.medical;
    if (medSpec === undefined) return { ok: false, reason: '没有医疗品' };

    const { hp, maxHp, stamina, maxStamina } = this.player;
    if (medSpec.requiresHpBelow !== undefined && !(hp < medSpec.requiresHpBelow)) {
      return { ok: false, reason: `${def.name}需生命低于 ${medSpec.requiresHpBelow} 才能使用` };
    }
    if (medSpec.healCap !== undefined && hp >= medSpec.healCap) {
      return { ok: false, reason: `生命已达 ${medSpec.healCap}，无需使用${def.name}` };
    }

    const cap = Math.min(maxHp, medSpec.healCap ?? maxHp);
    const nextHp = Math.max(hp, Math.min(hp + medSpec.heal, cap));
    const hpGain = nextHp - hp;
    const staminaRestore = medSpec.staminaRestore ?? 0;
    const staminaGain = Math.min(maxStamina, stamina + staminaRestore) - stamina;

    if (medSpec.requiresHpBelow === undefined && hpGain <= 0 && !medSpec.usableAtFullHp) {
      return { ok: false, reason: '生命已满' };
    }
    if (hpGain <= 0 && staminaGain <= 0) {
      return {
        ok: false,
        reason: medSpec.usableAtFullHp && staminaGain <= 0 ? '生命与体力已满' : '无需使用医疗品',
      };
    }
    return { ok: true };
  }

  private beginMedical(kind: MedicalKind): boolean {
    const usable = this.medicalUsability(kind);
    if (!usable.ok) {
      if (usable.reason !== undefined) this.emitToast(usable.reason);
      return false;
    }
    const itemId = MEDICAL_ITEM_BY_KIND[kind];
    const def = getItemDef(itemId);
    const medSpec = def.medical;
    if (medSpec === undefined) return false;

    this.medicalChannel = {
      kind,
      itemId,
      label: `使用${def.name}`,
      heal: medSpec.heal,
      staminaRestore: medSpec.staminaRestore ?? 0,
      healCap: medSpec.healCap,
      durationMs: medSpec.channelMs,
      elapsedMs: 0,
    };
    this.emit({
      type: 'medical_start',
      kind,
      text: this.medicalChannel.label,
      value: medSpec.channelMs,
    });
    return true;
  }

  private finishMedical(): void {
    const med = this.medicalChannel;
    this.medicalChannel = null;
    if (med === null) return;

    this.medical[med.kind] = Math.max(0, this.medical[med.kind] - 1);
    const cap = Math.min(this.player.maxHp, med.healCap ?? this.player.maxHp);
    const targetHp = Math.min(this.player.hp + med.heal, this.player.maxHp, cap);
    const heal = Math.max(0, targetHp - this.player.hp);
    this.player.hp = Math.max(0, targetHp);
    if (med.staminaRestore > 0) {
      this.player.stamina = Math.min(
        this.player.maxStamina,
        this.player.stamina + med.staminaRestore,
      );
    }
    this.emit({
      type: 'medical_done',
      kind: med.kind,
      text: `${med.label}完成`,
      value: heal,
    });
  }

  private cancelMedical(reason: string): void {
    if (this.medicalChannel === null) return;
    this.medicalChannel = null;
    this.emitToast(reason);
  }

  // -------------------------------------------------------------------------
  // Extraction
  // -------------------------------------------------------------------------

  /** Begin the 8s extraction channel when standing inside an active extract. */
  startExtract(): boolean {
    if (this.status !== 'running' || this.paused) return false;
    const extract = this.getExtractAtPlayer();
    if (extract === null) {
      this.emitToast('附近没有撤离点');
      return false;
    }
    if (!extract.active) {
      this.emitToast('该撤离点本局未开放');
      return false;
    }
    if (this.extractionState.status === 'channeling' && this.extractId === extract.id) {
      return true;
    }

    if (this.medicalChannel !== null) this.cancelMedical('开始撤离，治疗中断');
    this.containerChannel = null;
    this.lockChannelState = null;

    this.extractionState = startExtractState(createExtractionState(), {
      insideZone: true,
      active: true,
      channelMs: RAID.extractChannelMs,
    });
    this.extractId = extract.id;
    this.tutorial.extractedStarted = true;
    this.emit({
      type: 'extract_start',
      id: extract.id,
      x: extract.x,
      y: extract.y,
      text: extract.name,
      value: RAID.extractChannelMs,
    });
    return true;
  }

  private getExtractAtPlayer(): ExtractState | null {
    for (const extract of this.extracts) {
      if (distance(this.player.x, this.player.y, extract.x, extract.y) <= extract.radius) {
        return extract;
      }
    }
    return null;
  }

  private abortExtraction(reason: string): void {
    if (this.extractionState.status !== 'channeling') return;
    const id = this.extractId;
    const extract = this.extracts.find((e) => e.id === id);
    this.extractionState = interruptExtraction(this.extractionState);
    this.extractId = null;
    this.emit({
      type: 'extract_abort',
      id: id ?? undefined,
      x: extract?.x,
      y: extract?.y,
      text: reason,
    });
  }

  // -------------------------------------------------------------------------
  // E press / container interaction
  // -------------------------------------------------------------------------

  private handleInteractPressed(): void {
    if (this.status !== 'running' || this.paused) return;
    // An active extract channel is never switched by pressing E again.
    if (this.extractionState.status === 'channeling') return;

    const extract = this.getActiveExtractAtPlayer();
    if (extract !== null) {
      this.startExtract();
      return;
    }

    if (this.medicalChannel !== null || this.containerChannel !== null) return;
    if (this.lockChannelState !== null) return;

    const target = this.findInteractTarget();
    if (target === null) {
      // Preserve legacy feedback when standing on an inactive extract with nothing else nearby.
      if (this.getExtractAtPlayer() !== null) this.startExtract();
      return;
    }

    if (target.kind === 'door') {
      this.tryUnlockDoor(target.door);
      return;
    }

    const container = target.container;
    if (!container.unlocked && container.lock !== null) {
      this.tryUnlockContainer(container);
      return;
    }

    if (container.opened) {
      // Already-searched containers re-open immediately (no channel, no reroll).
      this.activeContainerId = container.id;
      this.tutorial.openedContainer = true;
      this.emit({
        type: 'container_opened',
        id: container.id,
        x: container.x,
        y: container.y,
        text: container.label,
        value: container.grid.items.length,
      });
    } else {
      this.startContainerChannel(container);
    }
  }

  /** Nearest interactable container within `PLAYER.interactRange` (46px), or null. */
  getNearestContainer(): ContainerEntity | null {
    let best: ContainerEntity | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const container of this.containers) {
      const d = distance(this.player.x, this.player.y, container.x, container.y);
      if (d <= PLAYER.interactRange && d < bestDistance) {
        best = container;
        bestDistance = d;
      }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // Doors / locks / lockpicking (v1.1)
  // -------------------------------------------------------------------------

  private doorWorldPos(door: DoorDef): { x: number; y: number } {
    const ts = this.map.tileSize || 32;
    return { x: door.cx * ts + ts / 2, y: door.cy * ts + ts / 2 };
  }

  private getActiveExtractAtPlayer(): ExtractState | null {
    for (const extract of this.extracts) {
      if (
        extract.active &&
        distance(this.player.x, this.player.y, extract.x, extract.y) <= extract.radius
      ) {
        return extract;
      }
    }
    return null;
  }

  /**
   * The candidate E acts on when pressed: nearest unopened door or any container
   * within 46px, door winning exact ties. Active extracts win separately in
   * `handleInteractPressed` (priority 2) and are not part of this distance race.
   */
  findInteractTarget(): InteractTarget | null {
    let bestDoor: DoorEntity | null = null;
    let bestDoorDist = Number.POSITIVE_INFINITY;
    for (const door of this.doors) {
      if (door.opened) continue;
      const pos = this.doorWorldPos(door);
      const d = distance(this.player.x, this.player.y, pos.x, pos.y);
      if (d <= PLAYER.interactRange && d < bestDoorDist) {
        bestDoor = door;
        bestDoorDist = d;
      }
    }

    let bestContainer: ContainerEntity | null = null;
    let bestContainerDist = Number.POSITIVE_INFINITY;
    for (const container of this.containers) {
      const d = distance(this.player.x, this.player.y, container.x, container.y);
      if (d <= PLAYER.interactRange && d < bestContainerDist) {
        bestContainer = container;
        bestContainerDist = d;
      }
    }

    if (bestDoor !== null && (bestContainer === null || bestDoorDist <= bestContainerDist)) {
      return { kind: 'door', door: bestDoor, distance: bestDoorDist };
    }
    if (bestContainer !== null) {
      return { kind: 'container', container: bestContainer, distance: bestContainerDist };
    }
    return null;
  }

  /** HUD prompt source of truth (`nearbyInteractable` in the snapshot). */
  getNearbyInteractable(): NearbyInteractableSnapshot | null {
    if (this.status !== 'running') return null;
    const activeExtract = this.getActiveExtractAtPlayer();
    if (activeExtract !== null) {
      return {
        kind: 'extract',
        id: activeExtract.id,
        label: activeExtract.name,
        prompt: `按 E 开始撤离 · ${activeExtract.name}`,
        available: true,
      };
    }
    const target = this.findInteractTarget();
    if (target === null) return null;
    if (target.kind === 'door') {
      return this.describeLockOrContainer(
        target.door.lock,
        target.door.id,
        target.door.label,
        'door',
      );
    }
    const c = target.container;
    if (!c.unlocked && c.lock !== null) {
      return this.describeLockOrContainer(c.lock, c.id, c.label, 'container');
    }
    if (c.opened) {
      return {
        kind: 'container',
        id: c.id,
        label: c.label,
        prompt: `按 E 查看 ${c.label}`,
        available: true,
      };
    }
    return {
      kind: 'container',
      id: c.id,
      label: c.label,
      prompt: `按住 E 搜刮 ${c.label}`,
      available: true,
    };
  }

  private describeLockOrContainer(
    lock: LockSpec | null,
    id: string,
    label: string,
    kind: 'door' | 'container',
  ): NearbyInteractableSnapshot {
    if (lock === null) {
      return {
        kind,
        id,
        label,
        prompt: kind === 'door' ? label : `按住 E 搜刮 ${label}`,
        available: true,
      };
    }
    if (lock.kind === 'keycard') {
      const cardName = this.itemDisplayName(
        lock.itemId,
        lock.itemId === 'keycard_cobalt' ? '钴蓝门卡' : '琥珀门卡',
      );
      const has = this.countCarriedItem(lock.itemId) > 0;
      return {
        kind,
        id,
        label,
        prompt: has ? `按 E 刷开 ${label}（${cardName}）` : `需要「${cardName}」`,
        available: has,
      };
    }
    const hasPick = this.totalLockpicks() > 0;
    return {
      kind,
      id,
      label,
      prompt: hasPick ? `按住 E 撬锁 ${label}（撬锁片×1）` : '需要 撬锁片 ×1',
      available: hasPick,
    };
  }

  private itemDisplayName(itemId: string, fallback: string): string {
    if (!isItemId(itemId)) return fallback;
    try {
      return getItemDef(itemId).name;
    } catch {
      return fallback;
    }
  }

  private countCarriedItem(itemId: string): number {
    let total = 0;
    for (const stack of this.backpack.items) {
      if (stack.itemId === itemId) total += Math.max(0, stack.count);
    }
    for (const stack of this.secure.items) {
      if (stack.itemId === itemId) total += Math.max(0, stack.count);
    }
    return total;
  }

  /** Total usable lockpicks across backpack, secure box and loadout tool count. */
  private totalLockpicks(): number {
    return this.countCarriedItem(LOCK_TUNING.lockpickItemId) + Math.max(0, this.toolLockpicks);
  }

  /** Consume one unit: backpack stacks first, then secure box, then `loadout.tools`. */
  private consumeCarriedItem(itemId: string): boolean {
    for (const grid of [this.backpack, this.secure]) {
      const stack = grid.items.find((s) => s.itemId === itemId && s.count > 0);
      if (stack === undefined) continue;
      if (stack.count > 1) {
        stack.count -= 1;
      } else {
        removeItem(grid, stack.uid);
      }
      return true;
    }
    if (itemId === LOCK_TUNING.lockpickItemId && this.toolLockpicks > 0) {
      this.toolLockpicks -= 1;
      return true;
    }
    return false;
  }

  private tryUnlockDoor(door: DoorEntity): boolean {
    if (door.opened) return false;
    if (door.lock.kind === 'keycard') {
      if (this.countCarriedItem(door.lock.itemId) <= 0) {
        this.emitToast(
          `需要「${this.itemDisplayName(door.lock.itemId, door.lock.itemId === 'keycard_cobalt' ? '钴蓝门卡' : '琥珀门卡')}」`,
        );
        return false;
      }
      const pos = this.doorWorldPos(door);
      this.openDoor(door);
      this.emit({
        type: 'unlock_done',
        id: door.id,
        text: `已刷开 ${door.label}`,
        x: pos.x,
        y: pos.y,
      });
      return true;
    }

    if (this.totalLockpicks() <= 0) {
      this.emitToast('需要 撬锁片 ×1');
      return false;
    }
    return this.startLockChannel('door', door.id, door.label, door.lock);
  }

  private tryUnlockContainer(container: ContainerEntity): boolean {
    if (container.unlocked || container.lock === null) return false;
    const lock = container.lock;
    if (lock.kind === 'keycard') {
      if (this.countCarriedItem(lock.itemId) <= 0) {
        this.emitToast(
          `需要「${this.itemDisplayName(lock.itemId, lock.itemId === 'keycard_cobalt' ? '钴蓝门卡' : '琥珀门卡')}」`,
        );
        return false;
      }
      container.unlocked = true;
      this.emit({
        type: 'unlock_done',
        id: container.id,
        text: `已刷开 ${container.label}`,
        x: container.x,
        y: container.y,
      });
      return true;
    }

    if (this.totalLockpicks() <= 0) {
      this.emitToast('需要 撬锁片 ×1');
      return false;
    }
    return this.startLockChannel('container', container.id, container.label, lock);
  }

  private openDoor(door: DoorEntity): void {
    if (door.opened) return;
    door.opened = true;
    const idx = door.cy * this.map.width + door.cx;
    if (
      door.cx >= 0 &&
      door.cy >= 0 &&
      door.cx < this.map.width &&
      door.cy < this.map.height &&
      idx >= 0 &&
      idx < this.nav.blocked.length
    ) {
      this.nav.blocked[idx] = false;
    }
    // Repath promptly so enemies path through the newly opened doorway.
    for (const enemy of this.enemies) {
      if (enemy.alive) enemy.repathMs = 0;
    }
  }

  private startLockChannel(
    targetKind: 'door' | 'container',
    targetId: string,
    label: string,
    lock: Extract<LockSpec, { kind: 'lockpick' }>,
  ): boolean {
    if (this.lockChannelState !== null) return false;
    if (
      this.medicalChannel !== null ||
      this.containerChannel !== null ||
      this.extractionState.status === 'channeling'
    ) {
      return false;
    }
    if (this.interactLocked) return false;
    const durationMs = lock.channelMs > 0 ? lock.channelMs : LOCK_TUNING.defaultChannelMs;
    this.lockChannelState = {
      targetKind,
      targetId,
      label,
      durationMs,
      elapsedMs: 0,
      channelMs: durationMs,
      noiseRadius:
        Number.isFinite(lock.noiseRadius) && lock.noiseRadius > 0
          ? lock.noiseRadius
          : LOCK_TUNING.defaultNoiseRadius,
    };
    const point = this.lockTargetPoint(this.lockChannelState);
    this.emit({
      type: 'unlock_start',
      id: targetId,
      text: `撬锁 ${label}`,
      x: point?.x,
      y: point?.y,
      value: durationMs,
    });
    return true;
  }

  private cancelLockChannel(reason: string): void {
    if (this.lockChannelState === null) return;
    this.lockChannelState = null;
    this.emitToast(reason);
  }

  private lockTargetPoint(state: LockChannelState): { x: number; y: number } | null {
    if (state.targetKind === 'door') {
      const door = this.doors.find((d) => d.id === state.targetId);
      return door === undefined ? null : this.doorWorldPos(door);
    }
    const container = this.containers.find((c) => c.id === state.targetId);
    return container === undefined ? null : { x: container.x, y: container.y };
  }

  private lockTargetAlreadyOpen(state: LockChannelState): boolean {
    if (state.targetKind === 'door') {
      return this.doors.find((d) => d.id === state.targetId)?.opened === true;
    }
    return this.containers.find((c) => c.id === state.targetId)?.unlocked === true;
  }

  private completeLockChannel(): void {
    const state = this.lockChannelState;
    this.lockChannelState = null;
    if (state === null) return;
    const point = this.lockTargetPoint(state);
    if (point === null) return;

    // The lockpick is consumed only on success (stack of 1 removed cleanly).
    if (!this.consumeCarriedItem(LOCK_TUNING.lockpickItemId)) {
      this.emitToast('缺少撬锁片，撬锁中断');
      return;
    }

    if (state.targetKind === 'door') {
      const door = this.doors.find((d) => d.id === state.targetId);
      if (door !== undefined) this.openDoor(door);
    } else {
      const container = this.containers.find((c) => c.id === state.targetId);
      if (container !== undefined) container.unlocked = true;
    }

    this.emit({
      type: 'unlock_done',
      id: state.targetId,
      text: `已撬开 ${state.label}`,
      x: point.x,
      y: point.y,
    });

    // Sound alert ignores LOS and only pulls non-combat enemies within noiseRadius.
    const alerted = this.alertEnemiesNear(point.x, point.y, state.noiseRadius);
    if (alerted > 0) this.emitToast('撬锁声惊动了附近敌人');
  }

  // -------------------------------------------------------------------------
  // Visibility / fog of war
  // -------------------------------------------------------------------------

  /**
   * Fog-of-war visibility from the player's position/facing.
   * - Within `FOG_VIEW.closeRadius` (90px): visible in every direction.
   * - Otherwise: distance <= 470px AND within the 95° full cone.
   * - Walls block sight in all cases.
   */
  isPositionVisible(x: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const dx = x - this.player.x;
    const dy = y - this.player.y;
    const d = Math.hypot(dx, dy);
    if (d > FOG_VIEW.range) return false;
    if (d > FOG_VIEW.closeRadius) {
      const bearing = Math.atan2(dy, dx);
      const halfCone = (FOG_VIEW.coneDeg * Math.PI) / 360;
      if (Math.abs(angleDelta(this.player.angle, bearing)) > halfCone) return false;
    }
    if (d < 0.001) return true;
    return this.hasPixelLineOfSight(this.player.x, this.player.y, x, y);
  }

  /** Alive AND visible under the same fog rules as `isPositionVisible`. */
  isEnemyVisible(enemy: EnemyEntity): boolean {
    return enemy.alive && this.isPositionVisible(enemy.x, enemy.y);
  }

  /** True when a closed door occupies grid cell (cx, cy). */
  isDoorClosedCell(cx: number, cy: number): boolean {
    for (const door of this.doors) {
      if (!door.opened && door.cx === cx && door.cy === cy) return true;
    }
    return false;
  }

  /**
   * Point (or circle of `radius`) overlaps the 32×32 square of a closed door.
   * Open doors never block.
   */
  isDoorClosedAt(px: number, py: number, radius = 0): boolean {
    if (this.doors.length === 0) return false;
    if (!Number.isFinite(px) || !Number.isFinite(py)) return true;
    const ts = this.map.tileSize || 32;
    for (const door of this.doors) {
      if (door.opened) continue;
      const left = door.cx * ts;
      const top = door.cy * ts;
      if (radius <= 0) {
        if (px >= left && px < left + ts && py >= top && py < top + ts) return true;
      } else {
        const nx = clamp(px, left, left + ts);
        const ny = clamp(py, top, top + ts);
        const dx = px - nx;
        const dy = py - ny;
        if (dx * dx + dy * dy < radius * radius) return true;
      }
    }
    return false;
  }

  /** Walkability including closed doors (walls, bounds and door AABBs). */
  isWorldWalkable(px: number, py: number, radius = 0): boolean {
    return isPointWalkable(this.map, px, py, radius) && !this.isDoorClosedAt(px, py, radius);
  }

  /** Wall/door test for sight / blast rays. The target cell itself must not be blocked. */
  private hasPixelLineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const d = Math.hypot(dx, dy);
    if (!Number.isFinite(d)) return false;
    if (d < 0.001) return !this.isDoorClosedAt(x1, y1);
    const steps = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      if (isBlockedAt(this.map, px, py) || this.isDoorClosedAt(px, py)) return false;
    }
    return !isBlockedAt(this.map, x1, y1) && !this.isDoorClosedAt(x1, y1);
  }

  // -------------------------------------------------------------------------
  // Bullets
  // -------------------------------------------------------------------------

  private allocateBullet(): BulletEntity | null {
    const total = this.bullets.length;
    for (let i = 0; i < total; i += 1) {
      const index = (this.bulletCursor + i) % total;
      const bullet = this.bullets[index];
      if (bullet !== undefined && !bullet.active) {
        this.bulletCursor = (index + 1) % total;
        return bullet;
      }
    }
    return null;
  }

  private updateBullets(dtMs: number): void {
    for (const bullet of this.bullets) {
      if (!bullet.active) continue;
      const speed = Math.hypot(bullet.vx, bullet.vy);
      if (!Number.isFinite(speed) || speed <= 0) {
        bullet.active = false;
        continue;
      }
      const dirX = bullet.vx / speed;
      const dirY = bullet.vy / speed;
      let remainingDist = (speed * dtMs) / 1000;

      while (remainingDist > 0 && bullet.active) {
        // At most 6px per micro-step: bullets cannot tunnel through 32px walls
        // or past a 22–24px-wide enemy hit circle.
        const step = Math.min(6, remainingDist);
        remainingDist -= step;
        bullet.x += dirX * step;
        bullet.y += dirY * step;
        bullet.remainingRange -= step;

        if (!this.isWorldWalkable(bullet.x, bullet.y, bullet.radius)) {
          bullet.active = false;
          break;
        }

        if (bullet.owner === 'player') {
          let hit = false;
          for (const enemy of this.enemies) {
            if (!enemy.alive) continue;
            if (distance(bullet.x, bullet.y, enemy.x, enemy.y) <= enemy.radius + bullet.radius) {
              this.applyEnemyDamage(enemy, bullet.damage);
              bullet.active = false;
              hit = true;
              break;
            }
          }
          if (hit) break;
        } else {
          if (
            this.status === 'running' &&
            distance(bullet.x, bullet.y, this.player.x, this.player.y) <=
              this.player.radius + bullet.radius
          ) {
            bullet.active = false;
            this.damagePlayer(bullet.damage, bullet.x, bullet.y);
            break;
          }
        }

        if (bullet.remainingRange <= 0) bullet.active = false;
      }
    }
  }

  private applyEnemyDamage(enemy: EnemyEntity, rawDamage: number): void {
    if (!enemy.alive) return;
    const result = computeDamage(rawDamage, enemy.armorReduction, enemy.armorDurability);
    enemy.armorDurability = result.armorDurability;
    enemy.hp = Math.max(0, enemy.hp - result.damage);
    enemy.hitFlashMs = 140;
    enemy.lastKnownX = this.player.x;
    enemy.lastKnownY = this.player.y;
    this.emit({
      type: 'hit',
      x: enemy.x,
      y: enemy.y,
      value: result.damage,
      id: enemy.id,
    });

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
      return;
    }

    // Being hit always alerts: patrol/alert/search/return -> combat.
    const next: AIState = nextAIState(enemy.state, 'damaged');
    if (next !== enemy.state) {
      enemy.state = next;
      enemy.stateTimeMs = 0;
      enemy.path = [];
      enemy.pathIndex = 0;
      enemy.repathMs = 0;
      enemy.lastPathGoalX = -1;
      enemy.lastPathGoalY = -1;
    }
    enemy.lostSightMs = 0;
  }

  private killEnemy(enemy: EnemyEntity): void {
    if (!enemy.alive) return;
    enemy.hp = 0;
    enemy.alive = false;
    enemy.path = [];
    enemy.pathIndex = 0;
    this.kills += 1;

    const def = ENEMY_DEFS[enemy.kind];
    let corpseId = `corpse_${enemy.id}`;
    let suffix = 2;
    while (this.containers.some((c) => c.id === corpseId)) {
      corpseId = `corpse_${enemy.id}_${suffix}`;
      suffix += 1;
    }
    this.containers.push({
      id: corpseId,
      kind: 'corpse',
      x: enemy.x,
      y: enemy.y,
      lootTableId: def.corpseTableId,
      channelMs: INTERACTION.containerHold.corpse,
      grid: createGrid(LOOT_GRID.width, LOOT_GRID.height),
      opened: false,
      completed: false,
      lock: null,
      unlocked: true,
      label: `${def.name}的尸体`,
    });

    this.emit({
      type: 'enemy_killed',
      id: enemy.id,
      x: enemy.x,
      y: enemy.y,
      value: def.score,
      text: corpseId,
    });
  }

  private damagePlayer(rawDamage: number, sourceX: number, sourceY: number): void {
    if (this.status !== 'running') return;
    const armorWasActive = this.player.armorDurability > 0;
    const result = computeDamage(
      rawDamage,
      this.player.armorReduction,
      this.player.armorDurability,
    );
    this.player.armorDurability = result.armorDurability;
    this.player.hp = Math.max(0, this.player.hp - result.damage);

    this.emit({
      type: 'player_hit',
      x: sourceX,
      y: sourceY,
      value: result.damage,
      text: armorWasActive && result.armorBroken ? '护甲破损' : undefined,
    });

    // Taking damage interrupts medical and container channels (extraction is NOT interrupted).
    if (this.medicalChannel !== null) this.cancelMedical('受击中断治疗');
    if (this.containerChannel !== null) {
      this.cancelContainerChannel('受击中断搜刮');
      this.interactLocked = true;
    }
    if (this.lockChannelState !== null) {
      this.cancelLockChannel('受击，撬锁中断');
      this.interactLocked = true;
    }

    if (this.player.hp <= 0) this.finishRaid('killed');
  }

  // -------------------------------------------------------------------------
  // Enemy AI
  // -------------------------------------------------------------------------

  private alertEnemiesByNoise(): void {
    const noiseMul = this.currentNoiseMul();
    const inGrace = this.elapsedMs < AI.graceMs;
    const graceScale = inGrace ? AI.graceHearingScale : 1;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const def = ENEMY_DEFS[enemy.kind];
      const hearingRange = def.hearingRange * graceScale * noiseMul;
      if (distance(enemy.x, enemy.y, this.player.x, this.player.y) > hearingRange) continue;
      this.alertEnemyToNoise(enemy, this.player.x, this.player.y);
    }
  }

  /** Alert non-combat enemies within `radius` of (x, y), ignoring LOS. Returns how many. */
  private alertEnemiesNear(x: number, y: number, radius: number): number {
    let alerted = 0;
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.state === 'combat') continue;
      if (distance(enemy.x, enemy.y, x, y) > radius) continue;
      if (this.alertEnemyToNoise(enemy, x, y)) alerted += 1;
    }
    return alerted;
  }

  private alertEnemyToNoise(enemy: EnemyEntity, targetX: number, targetY: number): boolean {
    if (enemy.state === 'combat') return false;
    enemy.lastKnownX = targetX;
    enemy.lastKnownY = targetY;
    const next = nextAIState(enemy.state, 'heardNoise');
    if (next !== enemy.state) {
      enemy.state = next;
      enemy.stateTimeMs = 0;
      enemy.path = [];
      enemy.pathIndex = 0;
      enemy.repathMs = 0;
      enemy.lastPathGoalX = -1;
      enemy.lastPathGoalY = -1;
      return true;
    }
    enemy.stateTimeMs = 0;
    return enemy.state === 'alert';
  }

  private updateEnemies(dtMs: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      this.updateEnemy(enemy, dtMs);
      if (this.status !== 'running') return;
    }
  }

  private updateEnemy(enemy: EnemyEntity, dtMs: number): void {
    const def = ENEMY_DEFS[enemy.kind];
    const player = this.player;
    enemy.stateTimeMs += dtMs;
    enemy.hitFlashMs = Math.max(0, enemy.hitFlashMs - dtMs);
    enemy.fireCooldownMs = Math.max(0, enemy.fireCooldownMs - dtMs);
    enemy.repathMs = Math.max(0, enemy.repathMs - dtMs);

    const visionRange = def.visionRange * (this.elapsedMs < AI.graceMs ? AI.graceVisionScale : 1);
    const dToPlayer = distance(enemy.x, enemy.y, player.x, player.y);
    const angleToPlayer = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    const halfCone = (def.visionConeDeg * Math.PI) / 360;
    const inCone =
      dToPlayer < AI.visionCloseRadius ||
      Math.abs(angleDelta(enemy.angle, angleToPlayer)) <= halfCone;
    const los =
      dToPlayer <= visionRange &&
      hasLineOfSight(this.nav, pointToCell(enemy.x, enemy.y), pointToCell(player.x, player.y));
    const sees = dToPlayer <= visionRange && inCone && los;

    if (sees) {
      enemy.lostSightMs = 0;
      enemy.lastKnownX = player.x;
      enemy.lastKnownY = player.y;
      if (enemy.state !== 'combat') this.transitionEnemy(enemy, 'spotted');
    } else {
      enemy.lostSightMs += dtMs;
      if (enemy.state === 'combat' && enemy.lostSightMs >= AI.loseSightGraceMs) {
        this.transitionEnemy(enemy, 'lostSight');
      }
    }

    switch (enemy.state) {
      case 'patrol': {
        const points = enemy.patrolPoints;
        if (points.length > 0) {
          let target = points[enemy.patrolIndex % points.length];
          if (target === undefined) break;
          if (distance(enemy.x, enemy.y, target.x, target.y) < 16) {
            enemy.patrolIndex = (enemy.patrolIndex + 1) % points.length;
            target = points[enemy.patrolIndex % points.length];
          }
          if (target !== undefined) {
            this.moveEnemyToward(enemy, target.x, target.y, def.moveSpeed, dtMs);
          }
        }
        break;
      }
      case 'alert': {
        const arrived = distance(enemy.x, enemy.y, enemy.lastKnownX, enemy.lastKnownY) <= 28;
        if (arrived || enemy.stateTimeMs >= AI.alertDurationMs) {
          this.transitionEnemy(enemy, 'reachedLastKnown');
        } else {
          this.moveEnemyToward(enemy, enemy.lastKnownX, enemy.lastKnownY, def.moveSpeed, dtMs);
        }
        break;
      }
      case 'combat': {
        if (sees) {
          enemy.angle = angleToPlayer;
          if (dToPlayer > def.attackRange) {
            // Close the distance (lastKnown == player while visible).
            this.moveEnemyToward(enemy, enemy.lastKnownX, enemy.lastKnownY, def.moveSpeed, dtMs);
            if (distance(enemy.x, enemy.y, enemy.lastKnownX, enemy.lastKnownY) <= 28) {
              this.transitionEnemy(enemy, 'reachedLastKnown');
            }
          } else {
            if (dToPlayer > def.preferredRange + 30) {
              this.moveEnemyToward(enemy, enemy.lastKnownX, enemy.lastKnownY, def.moveSpeed, dtMs);
            } else if (dToPlayer < def.preferredRange - 60) {
              // Back off a little to keep preferred distance.
              const step = (def.moveSpeed * dtMs) / 1000;
              this.moveEnemyBy(
                enemy,
                -Math.cos(angleToPlayer) * step,
                -Math.sin(angleToPlayer) * step,
              );
            }
            if (enemy.fireCooldownMs <= 0) this.enemyShoot(enemy, def, angleToPlayer);
          }
        } else if (distance(enemy.x, enemy.y, enemy.lastKnownX, enemy.lastKnownY) <= 28) {
          this.transitionEnemy(enemy, 'reachedLastKnown');
        } else {
          this.moveEnemyToward(enemy, enemy.lastKnownX, enemy.lastKnownY, def.moveSpeed, dtMs);
        }
        break;
      }
      case 'search': {
        if (distance(enemy.x, enemy.y, enemy.lastKnownX, enemy.lastKnownY) > 28) {
          this.moveEnemyToward(enemy, enemy.lastKnownX, enemy.lastKnownY, def.moveSpeed, dtMs);
        }
        if (enemy.stateTimeMs >= AI.searchDurationMs) {
          this.transitionEnemy(enemy, 'searchTimeout');
        }
        break;
      }
      case 'return': {
        const homeDist = distance(enemy.x, enemy.y, enemy.homeX, enemy.homeY);
        if (homeDist <= 22 || enemy.stateTimeMs >= 20_000) {
          this.transitionEnemy(enemy, homeDist <= 22 ? 'reachedHome' : 'searchTimeout');
        } else {
          this.moveEnemyToward(enemy, enemy.homeX, enemy.homeY, def.moveSpeed, dtMs);
        }
        break;
      }
    }
  }

  private transitionEnemy(enemy: EnemyEntity, event: AIEvent): void {
    const next = nextAIState(enemy.state, event);
    if (next === enemy.state) return;
    enemy.state = next;
    enemy.stateTimeMs = 0;
    enemy.path = [];
    enemy.pathIndex = 0;
    enemy.repathMs = 0;
    enemy.lastPathGoalX = -1;
    enemy.lastPathGoalY = -1;
    if (next === 'combat') enemy.lostSightMs = 0;
    if (next === 'patrol') {
      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      enemy.patrolPoints.forEach((point, index) => {
        const d = distance(enemy.x, enemy.y, point.x, point.y);
        if (d < bestDistance) {
          bestDistance = d;
          bestIndex = index;
        }
      });
      enemy.patrolIndex = bestIndex;
    }
  }

  private moveEnemyToward(
    enemy: EnemyEntity,
    targetX: number,
    targetY: number,
    speed: number,
    dtMs: number,
  ): void {
    const d = distance(enemy.x, enemy.y, targetX, targetY);
    if (d < 0.5) return;

    let dirX: number;
    let dirY: number;

    if (this.enemyDirectPathClear(enemy, targetX, targetY)) {
      dirX = (targetX - enemy.x) / d;
      dirY = (targetY - enemy.y) / d;
      enemy.path = [];
      enemy.pathIndex = 0;
    } else {
      const goalChanged =
        Math.abs(enemy.lastPathGoalX - targetX) > 20 ||
        Math.abs(enemy.lastPathGoalY - targetY) > 20;
      if (enemy.repathMs <= 0 || enemy.path.length === 0 || goalChanged) {
        this.recomputeEnemyPath(enemy, targetX, targetY);
      }
      // Skip waypoints already reached.
      while (enemy.pathIndex < enemy.path.length - 1) {
        const waypoint = enemy.path[enemy.pathIndex];
        if (waypoint === undefined) break;
        if (distance(enemy.x, enemy.y, waypoint.x, waypoint.y) > 12) break;
        enemy.pathIndex += 1;
      }
      const waypoint = enemy.path[enemy.pathIndex];
      if (waypoint === undefined) {
        dirX = (targetX - enemy.x) / d;
        dirY = (targetY - enemy.y) / d;
      } else {
        const wd = distance(enemy.x, enemy.y, waypoint.x, waypoint.y);
        if (wd < 0.5) {
          enemy.pathIndex += 1;
          return;
        }
        dirX = (waypoint.x - enemy.x) / wd;
        dirY = (waypoint.y - enemy.y) / wd;
      }
    }

    enemy.angle = Math.atan2(dirY, dirX);
    const step = (speed * dtMs) / 1000;
    this.moveEnemyBy(enemy, dirX * step, dirY * step);
  }

  private moveEnemyBy(enemy: EnemyEntity, dx: number, dy: number): void {
    if (dx !== 0) {
      const nextX = enemy.x + dx;
      if (this.isWorldWalkable(nextX, enemy.y, enemy.radius)) enemy.x = nextX;
    }
    if (dy !== 0) {
      const nextY = enemy.y + dy;
      if (this.isWorldWalkable(enemy.x, nextY, enemy.radius)) enemy.y = nextY;
    }
  }

  private enemyDirectPathClear(enemy: EnemyEntity, tx: number, ty: number): boolean {
    const total = distance(enemy.x, enemy.y, tx, ty);
    if (total < 1) return true;
    const steps = Math.max(1, Math.ceil(total / 8));
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const px = enemy.x + (tx - enemy.x) * t;
      const py = enemy.y + (ty - enemy.y) * t;
      if (!this.isWorldWalkable(px, py, enemy.radius)) return false;
    }
    return true;
  }

  private recomputeEnemyPath(enemy: EnemyEntity, targetX: number, targetY: number): void {
    enemy.repathMs = AI.pathRecomputeMs;
    enemy.lastPathGoalX = targetX;
    enemy.lastPathGoalY = targetY;

    const start = pointToCell(enemy.x, enemy.y);
    let goal = pointToCell(targetX, targetY);
    if (this.isBlockedCell(goal.x, goal.y)) {
      const alternative = this.nearestWalkableCell(goal.x, goal.y);
      if (alternative === null) {
        enemy.path = [];
        enemy.pathIndex = 0;
        return;
      }
      goal = alternative;
    }
    const path = findPath(this.nav, start, goal, AI.maxPathNodes);
    if (path === null || path.length === 0) {
      enemy.path = [];
      enemy.pathIndex = 0;
      return;
    }
    enemy.path = path.map((point) => cellCenter(point.x, point.y));
    enemy.pathIndex = 0;
    while (enemy.pathIndex < enemy.path.length - 1) {
      const point = enemy.path[enemy.pathIndex];
      if (point === undefined) break;
      if (distance(enemy.x, enemy.y, point.x, point.y) > 12) break;
      enemy.pathIndex += 1;
    }
  }

  private isBlockedCell(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= this.map.width || cy >= this.map.height) return true;
    if (this.isDoorClosedCell(cx, cy)) return true;
    const row = this.map.rows[cy];
    const ch = row === undefined ? '#' : row.charAt(cx);
    return !isWalkableTile(ch);
  }

  private nearestWalkableCell(cx: number, cy: number): { x: number; y: number } | null {
    for (let radius = 1; radius <= 3; radius += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          if (!this.isBlockedCell(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
        }
      }
    }
    return null;
  }

  private enemyShoot(enemy: EnemyEntity, def: EnemyDef, baseAngle: number): void {
    const bullet = this.allocateBullet();
    if (bullet === null) return;

    const spreadRad = (def.spreadDeg * Math.PI) / 180;
    const deviation = (this.rng.next() - 0.5) * spreadRad;
    const angle = baseAngle + deviation;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let bx = enemy.x + cos * (enemy.radius + 2);
    let by = enemy.y + sin * (enemy.radius + 2);
    if (!this.isWorldWalkable(bx, by, COMBAT.enemyBulletRadius)) {
      bx = enemy.x;
      by = enemy.y;
    }

    bullet.id = ++this.bulletSeq;
    bullet.owner = 'enemy';
    bullet.x = bx;
    bullet.y = by;
    bullet.vx = cos * def.bulletSpeed;
    bullet.vy = sin * def.bulletSpeed;
    bullet.damage = def.damage;
    bullet.radius = COMBAT.enemyBulletRadius;
    bullet.remainingRange = Math.max(300, def.attackRange * 1.5);
    bullet.active = true;
    enemy.fireCooldownMs = def.fireIntervalMs;

    this.emit({
      type: 'enemy_shot',
      id: enemy.id,
      x: enemy.x,
      y: enemy.y,
      angle: baseAngle,
      kind: enemy.kind,
      value: def.damage,
    });
  }

  /** Gentle separation so patrolling enemies do not stack on the same pixel. */
  private separateEnemies(): void {
    for (let i = 0; i < this.enemies.length; i += 1) {
      const a = this.enemies[i];
      if (a === undefined || !a.alive) continue;
      for (let j = i + 1; j < this.enemies.length; j += 1) {
        const b = this.enemies[j];
        if (b === undefined || !b.alive) continue;
        const minDist = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 0.001) {
          // Deterministic nudge when exactly stacked.
          this.moveEnemyBy(a, -1, 0);
          this.moveEnemyBy(b, 1, 0);
          continue;
        }
        const push = Math.min(2, (minDist - d) / 2);
        const nx = dx / d;
        const ny = dy / d;
        this.moveEnemyBy(a, -nx * push, -ny * push);
        this.moveEnemyBy(b, nx * push, ny * push);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Inventory / equipment APIs for UI
  // -------------------------------------------------------------------------

  /** Resolve `'backpack'`, `'secure'`, or a container id (including corpses). */
  resolveGrid(gridId: string): GridState | null {
    if (gridId === 'backpack') return this.backpack;
    if (gridId === 'secure') return this.secure;
    return this.containers.find((container) => container.id === gridId)?.grid ?? null;
  }

  /**
   * Move one stack between grids (or within a grid with explicit x/y).
   * - Without x/y: auto-merge into same-item stacks, then find any free spot.
   * - With x/y: exact placement is validated; cross-grid merges into matching
   *   stacks with any remainder left in the source grid at its original cell.
   * - Returns false (and mutates nothing) for invalid grids/uids/placements.
   */
  moveStack(
    sourceGridId: string,
    targetGridId: string,
    uid: string,
    x?: number,
    y?: number,
    rotated?: boolean,
  ): boolean {
    const source = this.resolveGrid(sourceGridId);
    const target = this.resolveGrid(targetGridId);
    if (source === null || target === null) return false;
    const original = getItemByUid(source, uid);
    if (original === null) return false;

    const hasX = typeof x === 'number';
    const hasY = typeof y === 'number';
    if (hasX !== hasY) return false;
    const hasCoords = hasX && hasY;
    if (hasCoords && (!Number.isInteger(x) || !Number.isInteger(y))) return false;

    if (source === target) {
      if (!hasCoords) return false;
      const moved = moveItem(source, uid, x as number, y as number, rotated);
      if (moved) {
        this.emit({
          type: 'ui',
          text: `${getItemDef(original.itemId).name} 已移动`,
          id: original.itemId,
          value: original.count,
        });
      }
      return moved;
    }

    const srcWork = cloneGrid(source);
    const dstWork = cloneGrid(target);
    const stack = getItemByUid(srcWork, uid);
    if (stack === null) return false;
    const def = getItemDef(stack.itemId);
    let movedCount = 0;
    let success = false;

    if (hasCoords) {
      const targetRot = def.rotatable ? (rotated ?? stack.rotated) : false;
      const exact = placeItem(dstWork, {
        ...stack,
        x: x as number,
        y: y as number,
        rotated: targetRot,
      });
      if (exact) {
        removeItem(srcWork, uid);
        movedCount = stack.count;
        success = true;
      } else {
        // Stack-on-stack merge fallback: fill matching stacks, keep remainder in place.
        let remaining = stack.count;
        for (const other of dstWork.items) {
          if (remaining <= 0) break;
          if (other.itemId !== stack.itemId) continue;
          const space = def.stackMax - other.count;
          if (space <= 0) continue;
          const take = Math.min(space, remaining);
          other.count += take;
          remaining -= take;
        }
        if (remaining < stack.count) {
          movedCount = stack.count - remaining;
          stack.count = remaining;
          if (remaining === 0) removeItem(srcWork, uid);
          success = true;
        }
      }
    } else if (transferItem(srcWork, dstWork, uid)) {
      movedCount = original.count;
      success = true;
    }

    if (!success) return false;

    source.items = srcWork.items;
    target.items = dstWork.items;

    const toPlayer = targetGridId === 'backpack' || targetGridId === 'secure';
    this.emit({
      type: toPlayer ? 'pickup' : 'ui',
      text: `${def.name} ×${movedCount}`,
      id: def.id,
      value: movedCount,
    });
    return true;
  }

  /**
   * Auto-place a stack into a target grid. `targetGridId` defaults to `'backpack'`
   * (container → backpack). Moving from backpack to secure/container must pass
   * the destination explicitly.
   */
  autoMoveStack(sourceGridId: string, uid: string, targetGridId: string = 'backpack'): boolean {
    return this.moveStack(sourceGridId, targetGridId, uid);
  }

  /** Toggle rotation in place; fails (no mutation) if the rotated footprint cannot fit. */
  rotateStackInGrid(gridId: string, uid: string): boolean {
    const grid = this.resolveGrid(gridId);
    if (grid === null) return false;
    const stack = getItemByUid(grid, uid);
    if (stack === null) return false;
    const rotated = rotateItemAt(grid, uid);
    if (rotated) {
      this.emit({
        type: 'ui',
        text: `${getItemDef(stack.itemId).name} ${stack.rotated ? '已旋转' : '已复位'}`,
        id: stack.itemId,
      });
    }
    return rotated;
  }

  /**
   * Use a stack inside any grid:
   * - medical: moves the whole stack into the quick medical count, then starts
   *   the medical channel (the item is consumed only when the channel completes).
   * - ammo: removes the stack and adds its count to reserve ammo for that ammo id.
   * - weapon: equips the weapon in its spec slot and selects it, leaving the stack
   *   in its grid so a successfully extracted gun enters the stash with the loot.
   */
  useStackInGrid(gridId: string, uid: string): boolean {
    if (this.status !== 'running' || this.paused) return false;
    const grid = this.resolveGrid(gridId);
    if (grid === null) return false;
    const stack = getItemByUid(grid, uid);
    if (stack === null) return false;
    const def = getItemDef(stack.itemId);

    if (def.category === 'medical' && def.medical !== undefined) {
      if (
        this.medicalChannel !== null ||
        this.containerChannel !== null ||
        this.lockChannelState !== null
      ) {
        this.emitToast('当前无法治疗');
        return false;
      }
      if (this.extractionState.status === 'channeling') {
        this.emitToast('撤离读条中无法治疗');
        return false;
      }
      const kind =
        medicalKindFromItemId(stack.itemId) ??
        this.resolveMedicalUseKind(stack.itemId) ??
        (stack.itemId === 'medkit' ? 'medkit' : 'bandage');
      // Validate before moving the stack so failures never touch the grid.
      const usable = this.medicalUsability(kind);
      if (!usable.ok) {
        if (usable.reason !== undefined) this.emitToast(usable.reason);
        return false;
      }
      const origin = { ...stack };
      const removed = removeItem(grid, uid);
      if (removed === null) return false;
      this.medical[kind] += origin.count;
      if (this.useMedical(kind)) return true;
      // Defensive refund: put the stack back exactly as it was.
      this.medical[kind] = Math.max(0, this.medical[kind] - origin.count);
      placeItem(grid, origin);
      return false;
    }

    if (def.category === 'ammo') {
      this.reserveAmmo[def.id] = (this.reserveAmmo[def.id] ?? 0) + stack.count;
      removeItem(grid, uid);
      this.emit({
        type: 'pickup',
        text: `${def.name} +${stack.count}`,
        id: def.id,
        value: stack.count,
      });
      return true;
    }

    if (def.category === 'throwable') {
      if (def.id !== 'grenade') {
        this.emitToast('该投掷物尚不能直接使用');
        return false;
      }
      const removed = removeItem(grid, uid);
      if (removed === null) return false;
      this.grenadeCount += removed.count;
      this.emit({
        type: 'pickup',
        text: `${def.name} +${removed.count}`,
        id: def.id,
        value: removed.count,
      });
      return true;
    }

    if (def.category === 'weapon') {
      const weaponId = def.weaponId;
      if (weaponId === undefined || !isWeaponId(weaponId)) return false;
      // Resolve with the source stack uid (an initial loadout weapon also keeps its mods).
      const candidateWeapon = { weaponId, itemId: def.id, weaponUid: stack.uid };
      const spec = this.specForWeapon(candidateWeapon) ?? WEAPON_SPECS[weaponId];
      const slot: WeaponSlotId = spec.slot === 'primary' ? 'primary' : 'sidearm';
      const existing = this.player.weapons[slot];
      let magAmmo = existing !== null && existing.weaponId === weaponId ? existing.magAmmo : 0;
      if (existing === null || existing.weaponId !== weaponId) {
        // Equipping a different gun never conjures rounds. Any rounds still in
        // the replaced gun's magazine go back into the shared loose reserve; the
        // new gun can only load what that reserve can actually supply.
        if (existing !== null && isWeaponId(existing.weaponId)) {
          const oldSpec = this.specForWeapon(existing) ?? WEAPON_SPECS[existing.weaponId];
          this.reserveAmmo[oldSpec.ammoId] =
            (this.reserveAmmo[oldSpec.ammoId] ?? 0) + Math.max(0, existing.magAmmo);
        }
        const available = Math.max(0, this.reserveAmmo[spec.ammoId] ?? 0);
        magAmmo = Math.min(spec.magazineSize, available);
        this.reserveAmmo[spec.ammoId] = available - magAmmo;
      }
      this.player.weapons[slot] = {
        weaponId,
        itemId: def.id,
        weaponUid: stack.uid,
        magAmmo,
      };
      this.player.weaponSlot = slot;
      this.player.reloading = null;
      if (this.medicalChannel !== null) this.cancelMedical('切换武器中断');
      this.emit({
        type: 'ui',
        text: `装备 ${def.name}`,
        id: def.id,
        weaponId,
        slot,
      });
      return true;
    }

    this.emitToast('该物品无法直接使用');
    return false;
  }

  // -------------------------------------------------------------------------
  // Summary / snapshot / events
  // -------------------------------------------------------------------------

  private getNearbyContainerInfo(): { id: string; label: string; distance: number } | null {
    const container = this.getNearestContainer();
    if (container === null) return null;
    return {
      id: container.id,
      label: container.label,
      distance: distance(this.player.x, this.player.y, container.x, container.y),
    };
  }

  getSummary(): SimRaidSummary {
    const backpackClones = cloneStacks(this.backpack.items);
    const secureClones = cloneStacks(this.secure.items);
    const failed = this.endReason === 'killed' || this.endReason === 'timeout';
    const extractedItems = failed
      ? cloneStacks(secureClones)
      : [...backpackClones, ...secureClones];
    const lostItems = failed ? cloneStacks(backpackClones) : [];

    const backpackValue = stackValueOf(backpackClones);
    const securedValue = stackValueOf(secureClones);
    const extractedValue = stackValueOf(extractedItems);
    const lostValue = stackValueOf(lostItems);

    return {
      reason: this.endReason ?? 'timeout',
      elapsedMs: this.elapsedMs,
      kills: this.kills,
      lootValue: backpackValue + securedValue,
      extractedItems,
      lostItems,
      securedItems: secureClones,
      securedValue,
      backpackValue,
      extractedValue,
      lostValue,
      autoSoldValue: this.lastSettlement?.autoSoldValue ?? 0,
      autoSoldUnits: this.lastSettlement?.autoSoldUnits ?? 0,
    };
  }

  /**
   * Commit the raid into a NEW SaveData (the source save is never mutated).
   * - Success: backpack + secure go to stash (overflow auto-sold at 70% value);
   *   loadout ammo/medical/throwable reflect what is left; initial gear stays.
   * - Failure: initial loadout gear uids are removed from stash; backpack lost;
   *   secure goes to stash (overflow auto-sold); carried ammo/medical/throwables cleared.
   * Idempotent: repeated calls return the same cached SaveData and never re-add items.
   */
  settle(sourceSave: SaveData): SaveData {
    if (this.status !== 'ended' || this.endReason === null) {
      throw new Error('RaidSimulation.settle: raid must be ended before settling');
    }
    if (this.settledResult !== null) return this.settledResult;

    this.settleSeq += 1;
    const sequence = this.settleSeq;
    const settled = cloneSaveData(sourceSave);
    const reason: RaidEndReason = this.endReason;
    const summary = this.getSummary();

    let autoSoldValue = 0;
    let autoSoldUnits = 0;
    let addedUnits = 0;
    let uidCounter = 0;

    const addStacksToStash = (stacks: readonly ItemStack[]): void => {
      for (const stack of stacks) {
        const leftover = addItemToGrid(settled.stash, stack.itemId, stack.count, () => {
          uidCounter += 1;
          return `raid_${sequence}_${uidCounter}`;
        });
        addedUnits += stack.count - leftover;
        if (leftover > 0) {
          const value = sellValue(stack.itemId, leftover);
          autoSoldValue += value;
          autoSoldUnits += leftover;
          settled.money += value;
        }
      }
    };

    const removedUids: string[] = [];

    if (reason === 'extracted') {
      addStacksToStash(this.backpack.items);
      addStacksToStash(this.secure.items);

      // Remaining ammo = loose reserve + rounds left in every equipped magazine.
      const ammoOut: Record<string, number> = {};
      for (const [ammoId, count] of Object.entries(this.reserveAmmo)) {
        const clean = finiteCount(count);
        if (clean > 0) ammoOut[ammoId] = clean;
      }
      for (const weapon of [this.player.weapons.primary, this.player.weapons.sidearm]) {
        if (weapon === null || !isWeaponId(weapon.weaponId)) continue;
        const spec = this.specForWeapon(weapon) ?? WEAPON_SPECS[weapon.weaponId];
        const rounds = Math.max(0, Math.floor(weapon.magAmmo));
        if (rounds > 0) ammoOut[spec.ammoId] = (ammoOut[spec.ammoId] ?? 0) + rounds;
      }
      settled.loadout.ammo = ammoOut;

      const medicalOut: Record<string, number> = {};
      for (const kind of MEDICAL_KINDS) {
        const count = this.medical[kind];
        if (count > 0) medicalOut[MEDICAL_ITEM_BY_KIND[kind]] = count;
      }
      settled.loadout.medical = medicalOut;
      settled.loadout.throwable = this.grenadeCount > 0 ? { grenade: this.grenadeCount } : {};
      // Loose `loadout.tools.lockpick` remainder only; grid lockpicks are added to stash above.
      writeLoadoutTools(
        settled.loadout,
        this.toolLockpicks > 0 ? { [LOCK_TUNING.lockpickItemId]: this.toolLockpicks } : {},
      );

      settled.stats = {
        ...settled.stats,
        raids: settled.stats.raids + 1,
        extracts: settled.stats.extracts + 1,
        kills: settled.stats.kills + this.kills,
        lootValue: settled.stats.lootValue + summary.extractedValue,
      };
      // Initial gear stays in the stash; loadout uid references remain from sourceSave.
    } else {
      const lostLoadoutUids = new Set(
        [
          this.initialLoadoutUids.primary,
          this.initialLoadoutUids.sidearm,
          this.initialLoadoutUids.armor,
        ].filter((uid): uid is string => typeof uid === 'string' && uid.length > 0),
      );
      for (const uid of lostLoadoutUids) {
        if (removeItem(settled.stash, uid) !== null) removedUids.push(uid);
      }
      // Initial weapons lost on death/timeout also lose their installed attachments
      // and their weaponMods pointer entries. Other weapons' mods are untouched.
      if (settled.weaponMods === undefined || settled.weaponMods === null) {
        settled.weaponMods = {};
      }
      const initialWeaponUids = [this.initialLoadoutUids.primary, this.initialLoadoutUids.sidearm];
      for (const uid of new Set(initialWeaponUids)) {
        if (uid === null || typeof uid !== 'string') continue;
        const mods = settled.weaponMods[uid];
        if (mods !== undefined && mods !== null && typeof mods === 'object') {
          for (const attUid of Object.values(mods)) {
            if (typeof attUid !== 'string' || attUid.length === 0) continue;
            if (removeItem(settled.stash, attUid) !== null && !removedUids.includes(attUid)) {
              removedUids.push(attUid);
            }
          }
        }
        delete settled.weaponMods[uid];
      }
      settled.loadout.primaryItemUid = null;
      settled.loadout.sidearmItemUid = null;
      settled.loadout.armorItemUid = null;
      settled.loadout.ammo = {};
      settled.loadout.medical = {};
      settled.loadout.throwable = {};
      writeLoadoutTools(settled.loadout, {});

      addStacksToStash(this.secure.items);

      settled.stats = {
        ...settled.stats,
        raids: settled.stats.raids + 1,
        deaths: settled.stats.deaths + (reason === 'killed' ? 1 : 0),
        timeouts: settled.stats.timeouts + (reason === 'timeout' ? 1 : 0),
        kills: settled.stats.kills + this.kills,
      };
    }

    // Collection archive: only collectibles actually brought out / kept are recorded.
    if (settled.collection === undefined || settled.collection === null) {
      settled.collection = {};
    }
    const keptStacks =
      reason === 'extracted' ? [...this.backpack.items, ...this.secure.items] : this.secure.items;
    for (const stack of keptStacks) {
      if (stack.count <= 0 || !isItemId(stack.itemId)) continue;
      const def = getItemDef(stack.itemId);
      if (def.category === 'collectible') {
        settled.collection[stack.itemId] = true;
      }
    }

    this.lastSettlement = {
      reason,
      autoSoldValue,
      autoSoldUnits,
      addedUnits,
      removedUids,
      money: settled.money,
    };
    this.settledResult = settled;
    return settled;
  }

  /** Plain JSON-friendly snapshot for HUD, debug hooks and tests. */
  getSnapshot(): SimSnapshot {
    const p = this.player;
    const weapon = this.currentWeapon;
    const spec = this.currentSpec;
    const reload = p.reloading;
    const channel = this.getChannelSnapshot();

    return {
      status: this.status,
      reason: this.endReason,
      paused: this.paused,
      elapsedMs: this.elapsedMs,
      remainingMs: this.timeRemainingMs,
      kills: this.kills,
      lootValue: this.lootValue,
      player: {
        x: p.x,
        y: p.y,
        angle: p.angle,
        hp: p.hp,
        maxHp: p.maxHp,
        stamina: p.stamina,
        maxStamina: p.maxStamina,
        armorDurability: p.armorDurability,
        armorMaxDurability: p.armorMaxDurability,
        armorReduction: p.armorReduction,
        sprinting: p.sprinting,
        weaponSlot: p.weaponSlot,
        weaponId: weapon?.weaponId ?? null,
        weaponName: spec?.name ?? '',
        magAmmo: weapon?.magAmmo ?? 0,
        magazineSize: spec?.magazineSize ?? 0,
        reserveAmmo: spec === null ? 0 : (this.reserveAmmo[spec.ammoId] ?? 0),
        damage: spec?.damage ?? 0,
        maxRange: spec?.maxRange ?? 0,
        fireIntervalMs: spec?.fireIntervalMs ?? 0,
        isReloading: reload !== null,
        reloading: reload === null ? null : { ...reload },
        reloadRemainingMs: reload?.remainingMs ?? 0,
        reloadProgress:
          reload !== null && reload.totalMs > 0
            ? clamp(1 - reload.remainingMs / reload.totalMs, 0, 1)
            : 0,
        bandages: this.medical.bandage,
        medkits: this.medical.medkit,
        medicalItems: {
          med_bandage: this.medical.bandage,
          medkit: this.medical.medkit,
          med_spray: this.medical.spray,
          med_painkiller: this.medical.painkiller,
          med_stim: this.medical.stim,
        },
        medicalCount: totalMedicalCount(this.medical),
        grenades: this.grenadeCount,
        throwableCount: this.grenadeCount,
        channel,
      },
      zoneName: this.zoneName,
      activeExtracts: this.extracts.map((extract) => ({ ...extract })),
      mapId: this.mapId,
      mapName: this.mapName,
      difficulty: this.difficulty,
      nearbyContainer: this.getNearbyContainerInfo(),
      nearbyInteractable: this.getNearbyInteractable(),
      tutorial: { ...this.tutorial },
      channel,
    };
  }

  /** Return and clear queued events (the queue is capped at `MAX_EVENT_QUEUE`). */
  drainEvents(): SimEvent[] {
    const drained = this.events.splice(0, this.events.length);
    return drained;
  }

  private getChannelSnapshot(): ChannelSnapshot | null {
    if (this.medicalChannel !== null) {
      const med = this.medicalChannel;
      return {
        kind: 'medical',
        label: med.label,
        progress: clamp(med.elapsedMs / Math.max(1, med.durationMs), 0, 1),
        elapsedMs: med.elapsedMs,
        durationMs: med.durationMs,
      };
    }
    if (this.containerChannel !== null) {
      const channel = this.containerChannel;
      return {
        kind: 'container',
        label: `搜刮 ${channel.label}`,
        progress: clamp(channel.elapsedMs / Math.max(1, channel.durationMs), 0, 1),
        elapsedMs: channel.elapsedMs,
        durationMs: channel.durationMs,
      };
    }
    if (this.lockChannelState !== null) {
      const lock = this.lockChannelState;
      return {
        kind: 'unlock',
        label: `撬锁 ${lock.label}`,
        progress: clamp(lock.elapsedMs / Math.max(1, lock.durationMs), 0, 1),
        elapsedMs: lock.elapsedMs,
        durationMs: lock.durationMs,
      };
    }
    if (this.extractionState.status === 'channeling' && this.extractId !== null) {
      const extract = this.extracts.find((e) => e.id === this.extractId);
      return {
        kind: 'extract',
        label: extract === undefined ? '撤离' : `撤离 ${extract.name}`,
        progress: clamp(this.extractionState.progress, 0, 1),
        elapsedMs: this.extractionState.elapsedMs,
        durationMs: RAID.extractChannelMs,
      };
    }
    return null;
  }

  private finishRaid(reason: RaidEndReason): void {
    if (this.status === 'ended') return;
    this.status = 'ended';
    this.endReason = reason;
    this.player.sprinting = false;
    this.medicalChannel = null;
    this.containerChannel = null;
    this.lockChannelState = null;
    this.player.reloading = null;
    this.interactLocked = false;

    if (reason === 'extracted') {
      this.extractionState = {
        status: 'extracted',
        elapsedMs: RAID.extractChannelMs,
        progress: 1,
      };
      const extract = this.extracts.find((e) => e.id === this.extractId);
      this.emit({
        type: 'extract_success',
        id: this.extractId ?? undefined,
        x: extract?.x,
        y: extract?.y,
        text: extract?.name ?? '撤离成功',
      });
    } else if (reason === 'killed') {
      this.extractionState = expireExtraction(this.extractionState);
      this.extractId = null;
      this.emit({
        type: 'death',
        x: this.player.x,
        y: this.player.y,
      });
    } else {
      this.extractionState = expireExtraction(this.extractionState);
      this.extractId = null;
      this.emit({ type: 'timeout', text: '行动超时' });
    }
  }

  private emit(event: SimEvent): void {
    this.events.push(event);
    if (this.events.length > MAX_EVENT_QUEUE) {
      this.events.splice(0, this.events.length - MAX_EVENT_QUEUE);
    }
  }

  private emitToast(text: string): void {
    this.emit({ type: 'toast', text });
  }

  private nextUid(prefix: string, index: number): string {
    this.uidSeq += 1;
    return `${prefix}_${this.uidSeq}_${index}`;
  }
}
