/**
 * Tiny facing helpers for the 4-direction block-operative sprites.
 *
 * Phaser convention: 0 rad points east (right), +π/2 points south (down) because
 * screen Y grows downwards. `Math.atan2(dy, dx)` and `Phaser.Math.Angle.Between`
 * use the same convention, so a scene can do:
 *
 *   const dir = facingFromAngle(Phaser.Math.Angle.Between(x, y, aimX, aimY));
 *   sprite.setTexture(playerTextureKey(dir, moving));
 */

import type { Facing4 } from './art/operative.ts';

const QUARTER = Math.PI / 4;

/**
 * Snap an arbitrary angle (radians, 0 = east) to the nearest cardinal facing.
 * Sector boundaries sit at ±45° around each cardinal, so diagonals resolve to the
 * neighbouring east/south/west/north sprite rather than a missing 8-way frame.
 */
export function facingFromAngle(angleRadians: number): Facing4 {
  const twoPi = Math.PI * 2;
  let a = angleRadians % twoPi;
  if (a < 0) a += twoPi;
  if (a < QUARTER || a >= twoPi - QUARTER) return 'e';
  if (a < 3 * QUARTER) return 's';
  if (a < 5 * QUARTER) return 'w';
  return 'n';
}

/** Snap a direction vector (screen space: +x right, +y down) to a facing. */
export function facingFromVector(dx: number, dy: number): Facing4 {
  if (dx === 0 && dy === 0) return 's';
  return facingFromAngle(Math.atan2(dy, dx));
}
