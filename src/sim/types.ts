/**
 * Pure, JSON-friendly domain types for the raid simulation.
 *
 * The simulation is deliberately independent from Phaser and the DOM: the scene
 * and HUD consume these types (via `getSnapshot`, `getSummary` and the public
 * entity arrays) and never need to reach into private implementation details.
 */

import type { AIState } from '../core/ai/fsm';
import type {
  GridState,
  ItemStack,
  RaidEndReason,
  RaidSummary,
  SaveData,
  WeaponSlot,
} from '../core/types';
import type { EnemyKind } from '../data/enemies';
import type { DoorDef, LockSpec, MainMapData } from '../data/map';

/** Slots the simulation can hold a ranged weapon in. Mirrors core `WeaponSlot`. */
export type WeaponSlotId = WeaponSlot;

export type RaidStatus = 'running' | 'ended';

export interface Point {
  x: number;
  y: number;
}

/** What the current blocking interaction is (HUD progress bar / tutorial hints). */
export interface ChannelSnapshot {
  kind: 'container' | 'extract' | 'medical' | 'unlock';
  label: string;
  /** 0..1 completion ratio. */
  progress: number;
  elapsedMs: number;
  durationMs: number;
}

/**
 * One-shot / feedback event emitted by the simulation. `drainEvents()` returns
 * and clears the queue; the scene forwards these to HUD, particles and audio.
 *
 * Event types actually produced (canonical list):
 *   shot, enemy_shot, hit, player_hit, enemy_killed, reload, pickup,
 *   container_opened, unlock_start, unlock_done, extract_start, extract_abort,
 *   extract_success, explosion, throw, medical_start, medical_done, death,
 *   timeout, ui, toast.
 *
 * `container_opened` is the single canonical container event (there is no
 * separate `loot_open` event); it is emitted both for the first open and for
 * subsequent re-opens of an already-searched container.
 */
export interface SimEvent {
  type: string;
  text?: string;
  x?: number;
  y?: number;
  value?: number;
  id?: string;
  angle?: number;
  weaponId?: string;
  slot?: WeaponSlotId;
  kind?: string;
}

export interface TutorialState {
  moved: boolean;
  openedContainer: boolean;
  extractedStarted: boolean;
}

/** One ranged weapon currently equipped in a slot (state lives only for the raid). */
export interface EquippedWeapon {
  weaponId: string;
  itemId: string;
  /** uid of the source weapon stack (null only for the emergency fallback). */
  weaponUid?: string | null;
  /** Rounds currently in the magazine. */
  magAmmo: number;
}

/** Mirrors the active reload timer; `player.reloading === null` when not reloading. */
export interface ReloadState {
  active: boolean;
  remainingMs: number;
  totalMs: number;
}

export interface PlayerState {
  x: number;
  y: number;
  radius: number;
  /** Facing / firing angle in radians (world space). */
  angle: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  armorDurability: number;
  armorMaxDurability: number;
  armorReduction: number;
  sprinting: boolean;
  /** Milliseconds until the next shot is allowed. */
  fireCooldownMs: number;
  reloading: ReloadState | null;
  weaponSlot: WeaponSlotId;
  weapons: Record<WeaponSlotId, EquippedWeapon | null>;

  // Read-only conveniences backed by simulation state (always in sync).
  readonly bandages: number;
  readonly medkits: number;
  readonly grenades: number;
  readonly medicalCount: number;
  readonly throwableCount: number;
  readonly weaponId: string | null;
  readonly weaponName: string;
  readonly magAmmo: number;
  readonly magazineSize: number;
  readonly reserveAmmo: number;
  readonly channel: ChannelSnapshot | null;
}

export interface ContainerEntity {
  id: string;
  kind: 'crate' | 'cabinet' | 'safe' | 'corpse';
  x: number;
  y: number;
  lootTableId: string;
  channelMs: number;
  grid: GridState;
  opened: boolean;
  completed: boolean;
  /** v1.1: optional lock which must be cleared before searching. */
  lock: LockSpec | null;
  /** v1.1: true when there is no lock or the lock has been opened. */
  unlocked: boolean;
  /** Human-readable label used by prompts and channels (`木箱`, `精英的尸体`, ...). */
  label: string;
}

export interface DoorEntity extends DoorDef {
  opened: boolean;
}

export interface NearbyInteractableSnapshot {
  kind: 'container' | 'door' | 'extract';
  id: string;
  label: string;
  /** Ready-to-render HUD prompt, e.g. `按住 E 搜撬 木箱`. */
  prompt: string;
  /** False when the player lacks a required card/lockpick (HUD still shows the need). */
  available: boolean;
}

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  name: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  angle: number;
  hp: number;
  maxHp: number;
  armorReduction: number;
  armorDurability: number;
  radius: number;
  state: AIState;
  stateTimeMs: number;
  lastKnownX: number;
  lastKnownY: number;
  patrolIndex: number;
  patrolPoints: Point[];
  fireCooldownMs: number;
  path: Point[];
  pathIndex: number;
  hitFlashMs: number;
  alive: boolean;
  /** Time since the player was last visible to this enemy. */
  lostSightMs: number;
  /** Countdown until the next A* recompute. */
  repathMs: number;
  lastPathGoalX: number;
  lastPathGoalY: number;
}

export interface BulletEntity {
  id: number;
  owner: 'player' | 'enemy';
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  remainingRange: number;
  active: boolean;
}

export interface ThrowableEntity {
  id: number;
  x: number;
  y: number;
  remainingMs: number;
  radius: number;
  maxDamage: number;
}

/** An extract candidate and whether this raid rolled it open. */
export interface ExtractState {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  active: boolean;
}

/** HUD/test friendly snapshot built by `RaidSimulation.getSnapshot()`. */
export interface SimPlayerSnapshot {
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  armorDurability: number;
  armorMaxDurability: number;
  armorReduction: number;
  sprinting: boolean;
  weaponSlot: WeaponSlotId;
  weaponId: string | null;
  weaponName: string;
  magAmmo: number;
  magazineSize: number;
  reserveAmmo: number;
  /** Effective (attachment-resolved) weapon stats. */
  damage: number;
  maxRange: number;
  fireIntervalMs: number;
  isReloading: boolean;
  reloading: ReloadState | null;
  reloadRemainingMs: number;
  /** 0..1 while reloading, otherwise 0. */
  reloadProgress: number;
  bandages: number;
  medkits: number;
  /** v1.1: all carried medical counts keyed by item id. */
  medicalItems: Record<string, number>;
  medicalCount: number;
  grenades: number;
  throwableCount: number;
  channel: ChannelSnapshot | null;
}

export interface NearbyContainerSnapshot {
  id: string;
  label: string;
  distance: number;
}

export interface SimSnapshot {
  status: RaidStatus;
  reason: RaidEndReason | null;
  paused: boolean;
  elapsedMs: number;
  remainingMs: number;
  kills: number;
  /** Total base value of backpack + secure contents. */
  lootValue: number;
  player: SimPlayerSnapshot;
  zoneName: string;
  /** All candidate extracts with their `active` flag (2–3 are open per raid). */
  activeExtracts: ExtractState[];
  /** v1.1 map identity; legacy MAIN_MAP runs report the legacy defaults. */
  mapId: string;
  mapName: string;
  difficulty: number;
  nearbyContainer: NearbyContainerSnapshot | null;
  /** v1.1: single source of truth for door/container/extract prompt text. */
  nearbyInteractable: NearbyInteractableSnapshot | null;
  tutorial: TutorialState;
  /** Convenience copy of `player.channel`. */
  channel: ChannelSnapshot | null;
}

/** `RaidSummary` plus settlement-oriented detail (extra fields are additive). */
export interface SimRaidSummary extends RaidSummary {
  /** Backpack + secure stacks as they stood when the raid ended. */
  extractedItems: ItemStack[];
  lostItems: ItemStack[];
  /** Always the secure-box contents (retained on every ending). */
  securedItems: ItemStack[];
  securedValue: number;
  backpackValue: number;
  extractedValue: number;
  lostValue: number;
  /** Value converted to money because the stash had no room (after settle()). */
  autoSoldValue: number;
  autoSoldUnits: number;
}

export interface SettlementReport {
  reason: RaidEndReason;
  /** Sale value of items auto-converted because the stash could not hold them. */
  autoSoldValue: number;
  autoSoldUnits: number;
  /** Number of item units added to the stash (backpack/secure, coalesced). */
  addedUnits: number;
  /** Stash uids removed on a failed raid (initial loadout gear). */
  removedUids: string[];
  /** Resulting money after the raid. */
  money: number;
}

export interface RaidSimulationOptions {
  seed: string | number;
  save: SaveData;
  /** Defaults to `MAIN_MAP` from `src/data/map`. Tests pass a small fixture. */
  map?: MainMapData;
  /** v1.1: when map is absent, build a randomized scenario for this map id. */
  mapId?: string;
}

export interface MedicalCounts {
  bandage: number;
  medkit: number;
  spray: number;
  painkiller: number;
  stim: number;
}

export type MedicalKind = 'bandage' | 'medkit' | 'spray' | 'painkiller' | 'stim';

/** `useMedical` / `useStackInGrid` accepts the canonical short kind or the item id. */
export type MedicalUseKind =
  MedicalKind | 'med_bandage' | 'med_spray' | 'med_painkiller' | 'med_stim' | 'med_kit';

/** v1.1 door-lock channel state (`channel.kind === 'unlock'` while non-null). */
export interface LockChannelState {
  targetKind: 'door' | 'container';
  targetId: string;
  label: string;
  durationMs: number;
  elapsedMs: number;
  channelMs: number;
  noiseRadius: number;
}
