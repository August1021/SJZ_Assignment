export type EnemyKind = 'raider' | 'guard' | 'elite' | 'scavenger' | 'sentinel';

export interface EnemyDef {
  readonly kind: EnemyKind;
  readonly name: string;
  readonly maxHp: number;
  readonly armorReduction: number;
  readonly armorDurability: number;
  readonly moveSpeed: number;
  readonly visionRange: number;
  /** Full cone width in degrees; half of this is used on each side of facing. */
  readonly visionConeDeg: number;
  readonly hearingRange: number;
  readonly attackRange: number;
  readonly preferredRange: number;
  readonly fireIntervalMs: number;
  /** Milliseconds from shot trigger to the visible hit resolution (instant in simulation). */
  readonly damage: number;
  readonly bulletSpeed: number;
  readonly spreadDeg: number;
  readonly radius: number;
  readonly corpseTableId: string;
  readonly score: number;
}

/**
 * One enemy archetype per row; all can be tuned without changing simulation code.
 * v1.1 balance pass: legacy raiders/guards/elites have tighter perception, shorter
 * attack ranges, lower HP/armor and lower DPS (docs/design/v1.1/maps-encounters.md §4).
 */
export const ENEMY_DEFS = {
  raider: {
    kind: 'raider',
    name: '游荡者',
    maxHp: 52,
    armorReduction: 0,
    armorDurability: 0,
    moveSpeed: 88,
    visionRange: 235,
    visionConeDeg: 70,
    hearingRange: 320,
    attackRange: 220,
    preferredRange: 140,
    fireIntervalMs: 820,
    damage: 6,
    bulletSpeed: 620,
    spreadDeg: 16,
    radius: 11,
    corpseTableId: 'corpse_raider',
    score: 10,
  },
  guard: {
    kind: 'guard',
    name: '守卫',
    maxHp: 95,
    armorReduction: 0.15,
    armorDurability: 70,
    moveSpeed: 74,
    visionRange: 270,
    visionConeDeg: 75,
    hearingRange: 340,
    attackRange: 255,
    preferredRange: 170,
    fireIntervalMs: 680,
    damage: 9,
    bulletSpeed: 660,
    spreadDeg: 11,
    radius: 11,
    corpseTableId: 'corpse_guard',
    score: 25,
  },
  elite: {
    kind: 'elite',
    name: '精英',
    maxHp: 215,
    armorReduction: 0.25,
    armorDurability: 115,
    moveSpeed: 62,
    visionRange: 300,
    visionConeDeg: 80,
    hearingRange: 400,
    attackRange: 285,
    preferredRange: 200,
    fireIntervalMs: 560,
    damage: 12,
    bulletSpeed: 720,
    spreadDeg: 7,
    radius: 12,
    corpseTableId: 'corpse_elite',
    score: 50,
  },
  scavenger: {
    kind: 'scavenger',
    name: '拾荒者',
    maxHp: 32,
    armorReduction: 0,
    armorDurability: 0,
    moveSpeed: 70,
    visionRange: 190,
    visionConeDeg: 65,
    hearingRange: 260,
    attackRange: 180,
    preferredRange: 120,
    fireIntervalMs: 1050,
    damage: 4,
    bulletSpeed: 540,
    spreadDeg: 18,
    radius: 10,
    corpseTableId: 'corpse_scavenger',
    score: 5,
  },
  sentinel: {
    kind: 'sentinel',
    name: '哨兵',
    maxHp: 80,
    armorReduction: 0.15,
    armorDurability: 45,
    moveSpeed: 46,
    visionRange: 390,
    visionConeDeg: 60,
    hearingRange: 360,
    attackRange: 380,
    preferredRange: 300,
    fireIntervalMs: 1250,
    damage: 11,
    bulletSpeed: 820,
    spreadDeg: 4,
    radius: 11,
    corpseTableId: 'corpse_sentinel',
    score: 30,
  },
} as const satisfies Readonly<Record<EnemyKind, EnemyDef>>;

export const ENEMY_KINDS: readonly EnemyKind[] = [
  'raider',
  'guard',
  'elite',
  'scavenger',
  'sentinel',
];

export function getEnemyDef(kind: EnemyKind): EnemyDef {
  return ENEMY_DEFS[kind];
}

export function isEnemyKind(value: string): value is EnemyKind {
  return Object.prototype.hasOwnProperty.call(ENEMY_DEFS, value);
}
