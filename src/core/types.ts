/**
 * Shared, Phaser-free domain types for SJZ.
 *
 * Keep this file import-only from `src/data/*` and other pure core modules:
 * scenes / rendering / DOM must never be required to type-check the rules.
 */

export type ItemQuality = 'white' | 'green' | 'blue' | 'purple' | 'gold';

export type ItemCategory = 'weapon' | 'ammo' | 'armor' | 'medical' | 'throwable' | 'valuable';

export type WeaponSlot = 'primary' | 'sidearm';

export interface WeaponSpec {
  readonly id: string;
  readonly name: string;
  readonly slot: WeaponSlot;
  /** Flat damage before armour. */
  readonly damage: number;
  /** Minimum milliseconds between shots. */
  readonly fireIntervalMs: number;
  readonly magazineSize: number;
  readonly reloadMs: number;
  readonly bulletSpeed: number;
  /** Full cone width in degrees (random deviation is ±spreadDeg / 2). */
  readonly spreadDeg: number;
  readonly maxRange: number;
  /** Item id of the ammunition used for reloading. */
  readonly ammoId: string;
}

export interface ArmorSpec {
  /** 0..1 damage reduction while durability > 0. */
  readonly reduction: number;
  readonly durability: number;
}

export interface MedicalSpec {
  readonly heal: number;
  readonly channelMs: number;
}

export interface ThrowableSpec {
  readonly fuseMs: number;
  readonly radius: number;
  readonly maxDamage: number;
}

export interface ItemDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: ItemCategory;
  readonly quality: ItemQuality;
  readonly width: number;
  readonly height: number;
  /** Maximum units in one grid slot. 1 = cannot stack. */
  readonly stackMax: number;
  /** Base value per unit. */
  readonly value: number;
  readonly rotatable: boolean;
  /** Phaser texture key from `src/gfx/catalog.ts`. */
  readonly iconKey: string;
  readonly weaponId?: string;
  readonly armor?: ArmorSpec;
  readonly medical?: MedicalSpec;
  readonly throwable?: ThrowableSpec;
}

/** One concrete item stack sitting in a grid container. */
export interface ItemStack {
  readonly uid: string;
  readonly itemId: string;
  /** Top-left cell in its container. */
  x: number;
  y: number;
  /** Swaps visual footprint width/height when the definition is rotatable. */
  rotated: boolean;
  count: number;
}

/** A rectangular grid container (backpack, secure box, loot box, stash). */
export interface GridState {
  readonly width: number;
  readonly height: number;
  items: ItemStack[];
}

/** Serializable saved equipment. Weapon ids reference ITEM_DEFS entries. */
export interface LoadoutState {
  primaryItemUid: string | null;
  sidearmItemUid: string | null;
  armorItemUid: string | null;
  /** Loose rounds carried into the raid (spent/dropped on failure). */
  ammo: Readonly<Record<string, number>>;
  /** Carry quantities for consumables. */
  medical: Readonly<Record<string, number>>;
  throwable: Readonly<Record<string, number>>;
}

export interface LifetimeStats {
  raids: number;
  extracts: number;
  deaths: number;
  timeouts: number;
  kills: number;
  lootValue: number;
}

export interface SettingsState {
  muted: boolean;
  tutorialSeen: boolean;
}

/** Version 1 save payload persisted to localStorage as JSON. */
export interface SaveData {
  version: 1;
  money: number;
  stash: GridState;
  loadout: LoadoutState;
  stats: LifetimeStats;
  settings: SettingsState;
}

export type RaidEndReason = 'extracted' | 'killed' | 'timeout';

/** Input read by the pure raid simulation each tick. */
export interface RaidInput {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  firing: boolean;
  sprint: boolean;
  reload: boolean;
  interactHeld: boolean;
  switchWeapon: boolean;
  useMedical: boolean;
  useThrowable: boolean;
}

/** A compact snapshot used by HUD, tests and debug hooks. */
export interface RaidSummary {
  reason: RaidEndReason;
  elapsedMs: number;
  kills: number;
  lootValue: number;
  extractedItems: ItemStack[];
  lostItems: ItemStack[];
}
