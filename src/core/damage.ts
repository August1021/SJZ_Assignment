/**
 * Pure armour / damage rules (GDD §4.2).
 *
 * Reduction applies while armour durability is above 0 BEFORE the hit.
 * Durability is then reduced by the raw damage amount (floored at 0), even on
 * the hit that breaks the armour — that hit still benefits from reduction.
 */

export interface DamageResult {
  /** HP damage after armour mitigation (>= 1 on an armoured positive hit). */
  readonly damage: number;
  /** Remaining armour durability after the hit, clamped to >= 0. */
  readonly armorDurability: number;
  /** True when armour durability is 0 (no functional armour) after this call. */
  readonly armorBroken: boolean;
}

/** Clamp armour damage reduction ratio into [0, 1]. Non-finite -> 0. */
export function clampArmorReduction(reduction: number): number {
  if (!Number.isFinite(reduction) || reduction <= 0) return 0;
  if (reduction >= 1) return 1;
  return reduction;
}

/** Clamp armour durability to a finite value >= 0. Non-finite -> 0. */
export function clampArmorDurability(durability: number): number {
  if (!Number.isFinite(durability) || durability <= 0) return 0;
  return durability;
}

/** Non-negative finite damage input helper. */
export function clampRawDamage(rawDamage: number): number {
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) return 0;
  return rawDamage;
}

export function computeDamage(
  rawDamage: number,
  armorReduction: number,
  armorDurability: number,
): DamageResult {
  const currentDurability = clampArmorDurability(armorDurability);
  const cleanRaw = clampRawDamage(rawDamage);

  // Non-positive hit: no HP damage and armour durability untouched.
  if (cleanRaw <= 0) {
    return {
      damage: 0,
      armorDurability: currentDurability,
      armorBroken: currentDurability <= 0,
    };
  }

  // No armour (or already depleted): full damage goes through.
  if (currentDurability <= 0) {
    return {
      damage: cleanRaw,
      armorDurability: 0,
      armorBroken: true,
    };
  }

  const reduction = clampArmorReduction(armorReduction);
  const damage = Math.max(1, Math.round(cleanRaw * (1 - reduction)));
  const nextDurability = Math.max(0, currentDurability - cleanRaw);

  return {
    damage,
    armorDurability: nextDurability,
    armorBroken: nextDurability <= 0,
  };
}
