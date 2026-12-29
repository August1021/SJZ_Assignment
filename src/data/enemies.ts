export type EnemyKind = 'raider' | 'guard' | 'elite';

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

/** One enemy archetype per row; all can be tuned without changing simulation code. */
export const ENEMY_DEFS = {
  raider: {
    kind: 'raider',
    name: '游荡者',
    maxHp: 60,
    armorReduction: 0,
    armorDurability: 0,
    moveSpeed: 92,
    visionRange: 300,
    visionConeDeg: 80,
    hearingRange: 480,
    attackRange: 360,
    preferredRange: 180,
    fireIntervalMs: 720,
    damage: 9,
    bulletSpeed: 680,
    spreadDeg: 14,
    radius: 11,
    corpseTableId: 'corpse_raider',
    score: 10,
  },
  guard: {
    kind: 'guard',
    name: '守卫',
    maxHp: 110,
    armorReduction: 0.2,
    armorDurability: 80,
    moveSpeed: 78,
    visionRange: 340,
    visionConeDeg: 85,
    hearingRange: 520,
    attackRange: 400,
    preferredRange: 220,
    fireIntervalMs: 560,
    damage: 13,
    bulletSpeed: 720,
    spreadDeg: 8,
    radius: 11,
    corpseTableId: 'corpse_guard',
    score: 25,
  },
  elite: {
    kind: 'elite',
    name: '精英',
    maxHp: 260,
    armorReduction: 0.35,
    armorDurability: 140,
    moveSpeed: 68,
    visionRange: 380,
    visionConeDeg: 90,
    hearingRange: 560,
    attackRange: 430,
    preferredRange: 240,
    fireIntervalMs: 400,
    damage: 16,
    bulletSpeed: 780,
    spreadDeg: 5,
    radius: 12,
    corpseTableId: 'corpse_elite',
    score: 50,
  },
} as const satisfies Readonly<Record<EnemyKind, EnemyDef>>;

export const ENEMY_KINDS: readonly EnemyKind[] = ['raider', 'guard', 'elite'];

export function getEnemyDef(kind: EnemyKind): EnemyDef {
  return ENEMY_DEFS[kind];
}

export function isEnemyKind(value: string): value is EnemyKind {
  return Object.prototype.hasOwnProperty.call(ENEMY_DEFS, value);
}
