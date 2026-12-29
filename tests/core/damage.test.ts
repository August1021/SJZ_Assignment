import { describe, expect, it } from 'vitest';
import {
  clampArmorDurability,
  clampArmorReduction,
  clampRawDamage,
  computeDamage,
} from '../../src/core/damage';

describe('computeDamage', () => {
  it('returns 0 damage and leaves durability untouched for non-positive raw damage', () => {
    expect(computeDamage(0, 0.25, 80)).toEqual({
      damage: 0,
      armorDurability: 80,
      armorBroken: false,
    });
    expect(computeDamage(-15, 0.45, 50)).toEqual({
      damage: 0,
      armorDurability: 50,
      armorBroken: false,
    });
    expect(computeDamage(Number.NaN, 0.45, 50).damage).toBe(0);
  });

  it('deals raw damage without armour or when durability is 0', () => {
    expect(computeDamage(24, 0.25, 0)).toEqual({
      damage: 24,
      armorDurability: 0,
      armorBroken: true,
    });
    expect(computeDamage(24, 0.45, -5)).toEqual({
      damage: 24,
      armorDurability: 0,
      armorBroken: true,
    });
  });

  it('applies rounded reduction while durability > 0 and subtracts raw durability cost', () => {
    // light armour 25%: round(24 * 0.75) = 18
    expect(computeDamage(24, 0.25, 80)).toEqual({
      damage: 18,
      armorDurability: 56,
      armorBroken: false,
    });
    // heavy armour 45%: round(13 * 0.55) = round(7.15) = 7
    expect(computeDamage(13, 0.45, 140)).toEqual({
      damage: 7,
      armorDurability: 127,
      armorBroken: false,
    });
  });

  it('enforces minimum 1 damage on armoured positive hits', () => {
    expect(computeDamage(1, 0.95, 100).damage).toBe(1);
    expect(computeDamage(1, 1, 100).damage).toBe(1);
  });

  it('still applies current reduction on the breaking hit, clamping durability to 0', () => {
    const res = computeDamage(20, 0.25, 10);
    expect(res.damage).toBe(15);
    expect(res.armorDurability).toBe(0);
    expect(res.armorBroken).toBe(true);
    // Next hit has no armour left.
    expect(computeDamage(20, 0.25, res.armorDurability).damage).toBe(20);
  });

  it('clamps helper inputs defensively', () => {
    expect(clampArmorReduction(-0.5)).toBe(0);
    expect(clampArmorReduction(1.4)).toBe(1);
    expect(clampArmorReduction(Number.NaN)).toBe(0);
    expect(clampArmorDurability(-10)).toBe(0);
    expect(clampRawDamage(-3)).toBe(0);
    expect(clampRawDamage(12)).toBe(12);
  });
});
