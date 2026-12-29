import type { WeaponSpec } from '../core/types';

/** All ranged weapons. All timings are in milliseconds, distances in pixels. */
export const WEAPON_SPECS = {
  weapon_rifle: {
    id: 'weapon_rifle',
    name: '山岩步枪',
    slot: 'primary',
    damage: 24,
    fireIntervalMs: 120,
    magazineSize: 30,
    reloadMs: 1900,
    bulletSpeed: 1000,
    spreadDeg: 4,
    maxRange: 900,
    ammoId: 'ammo_rifle',
  },
  weapon_smg: {
    id: 'weapon_smg',
    name: '蜂鸟冲锋枪',
    slot: 'primary',
    damage: 11,
    fireIntervalMs: 70,
    magazineSize: 32,
    reloadMs: 1500,
    bulletSpeed: 850,
    spreadDeg: 8,
    maxRange: 600,
    ammoId: 'ammo_pistol',
  },
  weapon_pistol: {
    id: 'weapon_pistol',
    name: '铆钉手枪',
    slot: 'sidearm',
    damage: 18,
    fireIntervalMs: 240,
    magazineSize: 12,
    reloadMs: 1100,
    bulletSpeed: 800,
    spreadDeg: 5,
    maxRange: 600,
    ammoId: 'ammo_pistol',
  },
} as const satisfies Readonly<Record<string, WeaponSpec>>;

export type WeaponId = keyof typeof WEAPON_SPECS;

export function isWeaponId(value: string): value is WeaponId {
  return Object.prototype.hasOwnProperty.call(WEAPON_SPECS, value);
}
