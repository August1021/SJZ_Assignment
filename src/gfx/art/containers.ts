/**
 * Loot containers — wooden crate, tall tool cabinet, heavy safe, and corpses.
 *
 * All are original block constructions: square silhouettes, 1px abyss outline,
 * top-left catch lights and a lit top face over a shadowed front face. Each has
 * a closed (searchable) and an opened (already looted / revealed) texture.
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import type { TextureDefinition } from '../types.ts';
import { ENEMY_THEMES, type EnemyKind } from './enemies.ts';
import { clipCorners, drawBlock, drawShadow } from './shared.ts';

// ─────────────────────────────────────────────────────────────────────────────
// Wooden crate — 32×32, footprint 1×1
// ─────────────────────────────────────────────────────────────────────────────

function crateBody(buf: PixelBuffer): void {
  buf.fillRect(2, 3, 28, 27, 'abyss');
  clipCorners(buf, 2, 3, 28, 27);
  // top face (lid)
  buf.fillRect(3, 4, 26, 19, 'timber');
  // bevel light: top + left inner edges
  buf.hline(3, 4, 26, 'ochre');
  buf.vline(3, 4, 19, 'ochre');
  buf.hline(4, 4, 8, 'white');
  // frame inner shadow edges (bottom/right of top face)
  buf.hline(3, 22, 26, 'bark');
  buf.vline(28, 5, 18, 'bark');
  // inset panel
  buf.fillRect(6, 7, 20, 13, 'timber');
  buf.strokeRect(6, 7, 20, 13, 'bark');
  buf.hline(7, 8, 18, 'ochre');
  buf.vline(7, 8, 11, 'ochre');
  buf.hline(7, 18, 18, 'bark');
  buf.vline(25, 9, 10, 'bark');
  // plank seams down the inset panel
  buf.vline(12, 9, 9, 'bark');
  buf.vline(13, 9, 9, 'timber');
  buf.vline(19, 9, 9, 'bark');
  buf.vline(20, 9, 9, 'timber');
  // diagonal brace
  for (let i = 0; i < 15; i += 1) {
    const x = 8 + i;
    const y = 17 - i;
    buf.set(x, y, 'ochre');
    buf.set(x, y + 1, 'bark');
  }

  // steel corner plates
  for (const [bx, by] of [
    [3, 4],
    [25, 4],
    [3, 18],
    [24, 18],
  ] as const) {
    buf.fillRect(bx, by, 4, 4, 'abyss');
    buf.fillRect(bx + 1, by + 1, 2, 2, 'mid');
    buf.set(bx + 1, by + 1, 'highlight');
    buf.set(bx + 2, by + 2, 'wall');
  }

  // front face (shadowed lip)
  buf.fillRect(3, 23, 26, 6, 'bark');
  buf.hline(3, 23, 26, 'mid');
  buf.hline(4, 24, 24, 'wall');
  buf.hline(4, 24, 6, 'highlight');
  for (const sx of [9, 15, 21]) {
    buf.vline(sx, 24, 5, 'abyss');
    buf.vline(sx + 1, 24, 5, 'timber');
  }
  for (const nx of [5, 12, 18, 25]) buf.set(nx, 25, 'highlight');
  buf.hline(4, 26, 24, 'ground');
  buf.hline(3, 28, 26, 'abyss');
}

function crateLatch(buf: PixelBuffer): void {
  // gold latch across the lid/front seam
  buf.fillRect(13, 20, 6, 7, 'abyss');
  buf.fillRect(14, 21, 4, 5, 'gold');
  buf.set(14, 21, 'white');
  buf.set(15, 21, 'ochre');
  buf.set(14, 23, 'ochre');
  buf.set(15, 24, 'abyss');
  buf.set(16, 24, 'abyss');
  buf.set(17, 25, 'ochre');
}

export function drawCrateWood(open: boolean): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 17, 26, 13, 4, 0.5);
  // soft side shadow to the bottom-right
  buf.fillRect(29, 23, 2, 6, 'abyss', 0.4);
  crateBody(buf);

  if (!open) {
    crateLatch(buf);
  } else {
    // Open lid: dark cavity with visible inner walls and a few loot glints.
    buf.fillRect(5, 6, 22, 15, 'bark');
    buf.fillRect(6, 7, 20, 13, 'abyss');
    // inner wall edges catching light
    buf.hline(6, 7, 20, 'bark');
    buf.vline(6, 7, 13, 'bark');
    buf.hline(19, 15, 7, 'wall');
    buf.vline(24, 8, 12, 'wall');
    buf.set(7, 8, 'timber');
    buf.set(8, 8, 'timber');
    buf.set(7, 9, 'bark');
    // loose loot glints (gold / cyan / green)
    buf.fillRect(10, 14, 5, 3, 'gold');
    buf.set(10, 14, 'white');
    buf.set(14, 16, 'ochre');
    buf.set(17, 10, 'cyan');
    buf.set(18, 10, 'white');
    buf.set(18, 11, 'cyan');
    buf.set(20, 15, 'green');
    buf.set(21, 15, 'green');
    buf.set(21, 16, 'white');
    buf.set(12, 10, 'highlight');
    // gold latch stays at the front seam
    buf.fillRect(13, 20, 6, 7, 'abyss');
    buf.fillRect(14, 21, 4, 5, 'gold');
    buf.set(14, 21, 'white');
    buf.set(15, 21, 'ochre');
    buf.set(14, 23, 'ochre');
    buf.set(16, 24, 'abyss');
    buf.set(17, 25, 'ochre');
  }
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tool cabinet — 32×64, footprint 1×2
// ─────────────────────────────────────────────────────────────────────────────

function cabinetShadow(buf: PixelBuffer): void {
  drawShadow(buf, 17, 57, 13, 5, 0.5);
  buf.fillRect(29, 22, 2, 36, 'abyss', 0.35);
}

function cabinetKick(buf: PixelBuffer): void {
  buf.fillRect(4, 53, 24, 6, 'ground');
  buf.hline(4, 53, 24, 'mid');
  for (let x = 5; x < 28; x += 1) {
    const band = (x + 2) % 8;
    if (band < 4) buf.set(x, 55, 'gold');
    if (band < 4) buf.set(x, 56, 'ochre');
    else buf.set(x, 55, 'abyss');
  }
  buf.hline(4, 57, 24, 'abyss');
  // rubber feet
  buf.fillRect(5, 59, 4, 2, 'abyss');
  buf.fillRect(23, 59, 4, 2, 'abyss');
}

function cabinetTopAndHeader(buf: PixelBuffer): void {
  // top cap: steel top plate with warning tick
  buf.fillRect(3, 3, 26, 10, 'mid');
  buf.hline(3, 3, 26, 'highlight');
  buf.vline(3, 3, 10, 'highlight');
  buf.hline(4, 4, 5, 'white');
  buf.hline(3, 12, 26, 'wall');
  buf.vline(28, 4, 9, 'wall');
  // two gold hazard ticks on the cap
  buf.fillRect(22, 6, 2, 3, 'gold');
  buf.fillRect(25, 6, 2, 3, 'ochre');
  buf.set(21, 9, 'abyss');
  // corner rivets
  for (const [rx, ry] of [
    [5, 5],
    [18, 5],
    [5, 9],
    [18, 9],
  ] as const) {
    buf.set(rx, ry, 'highlight');
  }

  // header band (timber with a gold tool plate)
  buf.fillRect(3, 13, 26, 8, 'timber');
  buf.hline(3, 13, 26, 'ochre');
  buf.vline(3, 13, 8, 'ochre');
  buf.hline(3, 20, 26, 'abyss');
  buf.vline(28, 14, 6, 'bark');
  // tool plate
  buf.fillRect(12, 14, 9, 6, 'abyss');
  buf.fillRect(13, 15, 7, 4, 'gold');
  buf.set(13, 15, 'white');
  // wrench glyph on the plate
  buf.set(14, 17, 'abyss');
  buf.set(15, 16, 'abyss');
  buf.set(15, 17, 'abyss');
  buf.set(16, 16, 'abyss');
  buf.set(17, 15, 'abyss');
  buf.set(18, 15, 'abyss');
  buf.set(18, 16, 'abyss');
  // label rivets
  buf.set(5, 16, 'highlight');
  buf.set(5, 18, 'highlight');
  buf.set(26, 16, 'highlight');
  buf.set(26, 18, 'highlight');
}

function cabinetDrawer(buf: PixelBuffer, top: number, index: number): void {
  // 24×10 inset steel drawer
  buf.fillRect(4, top, 24, 10, 'mid');
  buf.hline(4, top, 24, 'highlight');
  buf.vline(4, top, 10, 'highlight');
  buf.hline(4, top + 9, 24, 'wall');
  buf.vline(27, top, 10, 'wall');
  buf.hline(5, top + 8, 22, 'wall');
  buf.hline(5, top + 1, 6, 'highlight');

  // handle bar
  buf.fillRect(11, top + 4, 10, 4, 'abyss');
  buf.hline(12, top + 4, 8, 'highlight');
  buf.hline(12, top + 5, 8, 'white');
  buf.hline(12, top + 6, 8, 'highlight');
  buf.set(10, top + 5, 'wall');
  buf.set(10, top + 6, 'wall');
  buf.set(20, top + 5, 'wall');
  buf.set(20, top + 6, 'wall');

  // label holder on the right
  buf.fillRect(22, top + 2, 4, 2, 'bark');
  buf.fillRect(22, top + 2, 3, 1, 'ochre');
  if (index === 0) buf.set(23, top + 2, 'gold');

  // rivets on the left rail
  buf.set(6, top + 3, 'highlight');
  buf.set(6, top + 6, 'highlight');
  buf.set(6, top + 7, 'wall');
}

function cabinetClosed(buf: PixelBuffer): void {
  // silhouette
  buf.fillRect(2, 3, 28, 58, 'abyss');
  clipCorners(buf, 2, 3, 28, 58);
  buf.fillRect(3, 3, 26, 58, 'wall');
  cabinetTopAndHeader(buf);
  // body shading columns
  buf.vline(3, 21, 36, 'mid');
  buf.vline(4, 21, 36, 'wall');
  buf.vline(28, 21, 36, 'ground');
  buf.hline(3, 21, 26, 'abyss');
  // drawers
  cabinetDrawer(buf, 22, 0);
  buf.hline(3, 32, 26, 'abyss');
  cabinetDrawer(buf, 33, 1);
  buf.hline(3, 43, 26, 'abyss');
  cabinetDrawer(buf, 44, 2);
  buf.hline(4, 53, 24, 'abyss');
  cabinetKick(buf);
  // bottom outline
  buf.hline(3, 59, 26, 'abyss');
  buf.hline(4, 60, 24, 'abyss');
  // side shading / seam
  buf.vline(4, 13, 40, 'mid');
}

function cabinetOpen(buf: PixelBuffer): void {
  // silhouette
  buf.fillRect(2, 3, 28, 58, 'abyss');
  clipCorners(buf, 2, 3, 28, 58);
  buf.fillRect(3, 3, 26, 58, 'wall');
  cabinetTopAndHeader(buf);
  buf.hline(3, 21, 26, 'abyss');

  // cavity
  buf.fillRect(5, 22, 22, 30, 'abyss');
  buf.strokeRect(5, 22, 22, 30, 'ground');
  buf.hline(6, 22, 20, 'wall');
  buf.vline(26, 23, 28, 'wall');

  // shelves
  for (const sy of [29, 39, 48]) {
    buf.fillRect(6, sy, 20, 2, 'wall');
    buf.hline(6, sy, 20, 'highlight');
    buf.set(6, sy, 'white');
  }
  // shelf contents: gold bars top, medkit mid, cyan cell bottom
  buf.fillRect(8, 25, 6, 4, 'gold');
  buf.hline(8, 25, 6, 'white');
  buf.hline(8, 28, 6, 'ochre');
  buf.set(14, 27, 'gold');
  buf.fillRect(16, 24, 5, 5, 'green');
  buf.hline(16, 24, 5, 'white');
  buf.set(18, 26, 'white');
  buf.set(19, 26, 'white');
  buf.set(18, 27, 'green');
  buf.fillRect(9, 34, 6, 5, 'green');
  buf.hline(9, 34, 6, 'white');
  buf.fillRect(11, 36, 2, 2, 'white');
  buf.fillRect(17, 35, 7, 4, 'mid');
  buf.hline(17, 35, 7, 'highlight');
  buf.set(23, 35, 'cyan');
  buf.fillRect(8, 43, 7, 5, 'cyan');
  buf.hline(8, 43, 7, 'white');
  buf.set(9, 45, 'wall');
  buf.set(10, 45, 'wall');
  buf.set(17, 44, 'highlight');
  buf.fillRect(19, 44, 4, 4, 'gold');
  buf.set(19, 44, 'white');

  // swung-open door on the left
  buf.fillRect(0, 14, 6, 45, 'abyss');
  buf.fillRect(1, 15, 4, 43, 'mid');
  buf.vline(1, 15, 43, 'highlight');
  buf.hline(1, 15, 4, 'highlight');
  buf.vline(4, 17, 39, 'wall');
  buf.hline(1, 57, 4, 'wall');
  buf.fillRect(2, 28, 2, 8, 'abyss');
  buf.set(2, 29, 'highlight');
  buf.set(3, 29, 'highlight');
  buf.set(2, 34, 'gold');
  buf.set(3, 34, 'gold');
  buf.set(2, 35, 'ochre');
  buf.set(3, 35, 'ochre');
  buf.fillRect(1, 45, 3, 2, 'wall');

  // remaining body trim
  buf.vline(5, 23, 29, 'mid');
  buf.hline(4, 53, 24, 'abyss');
  cabinetKick(buf);
  buf.hline(3, 59, 26, 'abyss');
  buf.hline(4, 60, 24, 'abyss');
}

// ─────────────────────────────────────────────────────────────────────────────
// Heavy safe — 32×32, footprint 1×1
// ─────────────────────────────────────────────────────────────────────────────

function safeBody(buf: PixelBuffer): void {
  buf.fillRect(2, 5, 28, 25, 'abyss');
  clipCorners(buf, 2, 5, 28, 25);
  // top lid face
  buf.fillRect(3, 6, 26, 13, 'mid');
  buf.hline(3, 6, 26, 'highlight');
  buf.vline(3, 6, 13, 'highlight');
  buf.hline(4, 6, 7, 'white');
  buf.hline(3, 18, 26, 'wall');
  buf.vline(28, 7, 12, 'wall');
  // riveted corner plates
  for (const [rx, ry] of [
    [4, 7],
    [27, 7],
    [4, 16],
    [27, 16],
  ] as const) {
    buf.set(rx, ry, 'abyss');
    buf.set(rx - 1, ry, 'highlight');
    buf.set(rx, ry - 1, 'highlight');
  }
  buf.set(5, 7, 'highlight');
  buf.set(26, 7, 'highlight');
  buf.set(5, 16, 'highlight');
  buf.set(26, 16, 'highlight');

  // front lip
  buf.fillRect(3, 19, 26, 10, 'ground');
  buf.hline(3, 19, 26, 'highlight');
  buf.hline(4, 20, 24, 'mid');
  buf.fillRect(4, 21, 24, 4, 'wall');
  buf.hline(4, 21, 24, 'mid');
  // door seam and bolts
  buf.vline(17, 21, 5, 'abyss');
  for (const bx of [6, 12, 21, 26]) buf.set(bx, 23, 'highlight');
  buf.hline(4, 25, 24, 'ground');
  buf.hline(4, 27, 24, 'abyss');
  // little gold hinge studs on the right edge
  buf.set(28, 21, 'gold');
  buf.set(28, 24, 'ochre');
}

function safeClosed(buf: PixelBuffer): void {
  safeBody(buf);
  // combination dial on the lid (gold ring, dark core, white glint)
  buf.fillEllipse(12, 12, 5, 5, 'abyss');
  buf.fillEllipse(12, 12, 4, 4, 'gold');
  buf.fillEllipse(12, 12, 2.2, 2.2, 'abyss');
  buf.set(11, 11, 'white');
  buf.set(12, 11, 'ochre');
  buf.set(15, 9, 'gold');
  buf.set(8, 10, 'gold');
  buf.set(16, 13, 'gold');
  buf.set(8, 15, 'ochre');
  // dial ticks
  buf.set(12, 7, 'white');
  buf.set(12, 17, 'white');
  buf.set(7, 12, 'white');
  buf.set(17, 12, 'white');
  // pull handle
  buf.fillRect(21, 10, 5, 6, 'abyss');
  buf.fillRect(22, 11, 3, 4, 'mid');
  buf.hline(22, 11, 3, 'highlight');
  buf.set(22, 14, 'wall');
  buf.set(24, 14, 'wall');
}

function safeOpen(buf: PixelBuffer): void {
  // body without the dial
  buf.fillRect(2, 5, 28, 25, 'abyss');
  clipCorners(buf, 2, 5, 28, 25);
  buf.fillRect(3, 6, 26, 13, 'wall');
  buf.hline(3, 6, 26, 'highlight');
  buf.vline(3, 6, 13, 'highlight');
  buf.hline(3, 18, 26, 'ground');

  // cavity
  buf.fillRect(5, 8, 22, 9, 'abyss');
  buf.strokeRect(5, 8, 22, 9, 'ground');
  buf.hline(6, 8, 20, 'mid');
  // gold bars stacked inside
  buf.fillRect(7, 13, 8, 3, 'gold');
  buf.hline(7, 13, 8, 'white');
  buf.hline(7, 15, 8, 'ochre');
  buf.fillRect(12, 10, 8, 3, 'gold');
  buf.hline(12, 10, 8, 'white');
  buf.hline(12, 12, 8, 'ochre');
  buf.fillRect(17, 7, 7, 3, 'gold');
  buf.hline(17, 7, 7, 'ochre');
  // green cash bundle
  buf.fillRect(19, 12, 5, 4, 'green');
  buf.hline(19, 12, 5, 'white');
  buf.set(21, 14, 'moss');
  buf.set(22, 14, 'moss');
  // sparkle
  buf.set(8, 10, 'highlight');
  buf.set(23, 9, 'white');

  // front lip
  buf.fillRect(3, 19, 26, 10, 'ground');
  buf.hline(3, 19, 26, 'highlight');
  buf.hline(4, 20, 24, 'mid');
  buf.fillRect(4, 21, 24, 4, 'wall');
  buf.hline(4, 21, 24, 'mid');
  // open door swung to the right: slim plate with hinge and handle notch
  buf.fillRect(23, 21, 4, 5, 'abyss');
  buf.fillRect(24, 22, 2, 3, 'mid');
  buf.set(24, 22, 'highlight');
  buf.set(24, 24, 'gold');
  for (const bx of [6, 12, 17]) buf.set(bx, 23, 'highlight');
  buf.hline(4, 25, 24, 'ground');
  buf.hline(4, 27, 24, 'abyss');

  // small remaining dial stub on the lid's right edge (door was opened by dial)
  buf.fillEllipse(24, 11, 2, 2, 'gold');
  buf.set(24, 11, 'abyss');
  buf.set(23, 10, 'white');
}

// ─────────────────────────────────────────────────────────────────────────────
// Fallen enemies (lootable corpses) — 32×32, footprint 1×1
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A fallen operative lying on their side (head right, boots left) with a soft
 * blood pool and a small loot glint. Colour + helmet silhouette follow the enemy
 * kind, so a raider corpse never gets confused with an elite one.
 */
export function drawCorpse(kind: EnemyKind): PixelBuffer {
  const t = ENEMY_THEMES[kind];
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 15, 23, 14, 5, 0.42);
  // blood pool (semi-transparent danger over the shadow)
  buf.fillEllipse(15, 23.5, 11, 4.2, 'danger', 0.5);
  buf.fillEllipse(24, 25, 5.5, 2.6, 'danger', 0.4);
  buf.fillEllipse(8, 21, 5, 2.2, 'danger', 0.35);

  // arm flung upward (behind torso)
  drawBlock(buf, 14, 5, 5, 9, t.armorLo, { hi: t.armor, lo: 'abyss' });
  drawBlock(buf, 12, 2, 6, 5, t.glove, { hi: t.gloveHi, lo: 'abyss' });
  buf.set(13, 3, t.armorHi);
  // arm flung down past the hip
  drawBlock(buf, 13, 21, 6, 7, t.armorLo, { hi: t.armor, lo: 'abyss' });
  drawBlock(buf, 12, 26, 6, 4, t.glove, { hi: t.gloveHi, lo: 'abyss' });

  // legs (two parallel blocks, splayed slightly)
  drawBlock(buf, 3, 12, 9, 5, t.armorLo, { hi: t.armor, lo: 'abyss' });
  drawBlock(buf, 4, 18, 8, 5, t.armorLo, { hi: t.armor, lo: 'abyss' });
  drawBlock(buf, 1, 13, 4, 4, t.boots, { hi: t.bootsHi, lo: 'abyss' });
  drawBlock(buf, 1, 19, 4, 4, t.boots, { hi: t.bootsHi, lo: 'abyss' });

  // torso
  drawBlock(buf, 11, 11, 11, 12, t.armor, { hi: t.armorHi, lo: t.armorLo });
  // belt
  buf.fillRect(11, 20, 11, 2, t.armorLo);
  buf.set(12, 20, t.armorHi);
  buf.set(14, 20, t.trim);
  buf.set(17, 20, t.trim);
  // chest emblem: a diagonal slash
  buf.set(14, 14, t.trim);
  buf.set(15, 15, t.trim);
  buf.set(16, 16, t.trim);
  buf.set(15, 14, t.armorHi);
  buf.set(13, 12, t.armorHi);

  // head/helmet on the right (facing right)
  drawBlock(buf, 22, 10, 9, 12, t.helmet, { hi: t.helmetHi, lo: t.helmetLo });
  buf.hline(23, 11, 5, t.helmetHi);
  buf.set(23, 11, 'white');
  // dark visor strip with one dead eye glint
  buf.fillRect(27, 13, 2, 6, t.visor);
  buf.set(28, 14, t.visorGlow);
  buf.set(27, 18, t.helmetLo);
  if (t.band != null) {
    buf.fillRect(24, 19, 6, 2, t.band);
    buf.set(24, 19, t.trimHi);
  }
  if (kind === 'elite') {
    // purple pauldron + gold horn stubs identify the elite corpse
    drawBlock(buf, 18, 8, 6, 4, t.shoulder, { hi: t.shoulderHi, lo: t.shoulderLo });
    buf.set(23, 9, 'gold');
    buf.set(20, 10, 'gold');
    buf.set(30, 10, 'gold');
    buf.set(30, 9, 'ochre');
  } else if (kind === 'guard') {
    // gold helmet stripe
    buf.fillRect(24, 11, 2, 5, 'gold');
    buf.set(24, 11, 'white');
    buf.set(25, 15, 'ochre');
  } else if (kind === 'scavenger') {
    // scavenger: moss hood + dangling scrap pouch (no bandana tail)
    buf.fillRect(23, 10, 7, 2, 'moss');
    buf.set(23, 11, 'leaf');
    buf.set(29, 9, 'ochre');
    buf.set(30, 9, 'gold');
  } else if (kind === 'sentinel') {
    // sentinel: white helmet stripe + long-barrel rifle beside the body
    buf.fillRect(24, 11, 2, 5, 'white');
    buf.hline(2, 10, 22, 'abyss');
    buf.hline(3, 9, 20, 'highlight');
    buf.set(6, 10, 'white');
    buf.set(6, 9, 'white');
  } else {
    // raider: ragged bandana tail
    buf.set(30, 20, t.band ?? 'danger');
    buf.set(31, 21, t.band ?? 'danger');
  }

  // loot glint next to the open hand
  buf.set(8, 27, 'gold');
  buf.set(9, 27, 'white');
  buf.set(10, 28, 'gold');
  buf.set(9, 28, 'gold');
  buf.set(10, 26, 'gold');

  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Dynamic raid doors (32×32, 1×1 tile footprint) — closed / open states
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Blocky security door on a floor plate. Closed: full steel slab, hazard stripes and
 * amber card reader. Open: retracted leaves at the top/bottom frame with clear floor
 * between them so players can read passability at a glance.
 */
export function drawDoor(open: boolean): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  // floor plate + frame rails
  buf.fillRect(0, 0, 32, 32, 'ground');
  drawBlock(buf, 0, 0, 4, 32, 'mid', { hi: 'highlight', lo: 'abyss' });
  drawBlock(buf, 28, 0, 4, 32, 'mid', { hi: 'highlight', lo: 'abyss' });
  buf.hline(4, 2, 24, 'wall');
  buf.hline(4, 29, 24, 'wall');

  if (!open) {
    // solid leaf with bevel and cross ribs
    buf.fillRect(4, 4, 24, 24, 'abyss');
    buf.fillRect(5, 5, 22, 22, 'mid');
    buf.hline(5, 5, 22, 'highlight');
    buf.vline(5, 5, 22, 'highlight');
    buf.hline(5, 26, 22, 'wall');
    buf.vline(26, 5, 22, 'wall');
    for (const ry of [9, 16, 22]) {
      buf.hline(6, ry, 20, 'wall');
      buf.hline(6, ry - 1, 20, 'highlight');
    }
    // hazard stripe across middle
    for (let x = 5; x < 27; x += 4) {
      buf.set(x, 15, 'gold');
      buf.set(x + 1, 15, 'gold');
      buf.set(x, 16, 'gold');
      buf.set(x + 1, 16, 'gold');
    }
    // card reader on the right rail with red status lamp
    buf.fillRect(22, 11, 4, 7, 'abyss');
    buf.fillRect(23, 12, 2, 3, 'gold');
    buf.set(24, 16, 'danger');
    buf.set(6, 6, 'white');
  } else {
    // retracted leaves at top and bottom, open passage in the middle
    buf.fillRect(4, 4, 24, 5, 'mid');
    buf.hline(4, 4, 24, 'highlight');
    buf.hline(4, 8, 24, 'abyss');
    buf.fillRect(4, 23, 24, 5, 'mid');
    buf.hline(4, 23, 24, 'highlight');
    buf.hline(4, 28, 24, 'abyss');
    // threshold guide lights (green = passable)
    for (const ty of [13, 18]) {
      buf.set(4, ty, 'green');
      buf.set(27, ty, 'green');
    }
    buf.hline(9, 15, 14, 'wall');
  }
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Registry
// ─────────────────────────────────────────────────────────────────────────────

export const CONTAINER_TEXTURES = [
  {
    key: 'crate_wood',
    width: 32,
    height: 32,
    group: 'container',
    description: '木箱（未开）：木条 + 斜撑 + 钢包角 + 金色搭扣，可搜刮容器。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'wood', 'closed'],
    draw: () => drawCrateWood(false),
  },
  {
    key: 'crate_wood_open',
    width: 32,
    height: 32,
    group: 'container',
    description: '木箱（已开）：暗色内腔与少量战利品微光；打开后替换贴图即可。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'wood', 'open'],
    draw: () => drawCrateWood(true),
  },
  {
    key: 'cabinet_tool',
    width: 32,
    height: 64,
    group: 'container',
    description: '工具柜（未开）：32×64、占 1×2 格，三层钢抽屉 + 金工具牌 + 警示底条。',
    origin: [0, 0],
    footprint: [1, 2],
    tags: ['container', 'searchable', 'metal', 'tall', 'closed'],
    draw: () => {
      const buf = new PixelBuffer(32, 64);
      cabinetShadow(buf);
      cabinetClosed(buf);
      return buf;
    },
  },
  {
    key: 'cabinet_tool_open',
    width: 32,
    height: 64,
    group: 'container',
    description: '工具柜（已开）：柜门左开、露出层板与物资；同 32×64 / 1×2 格。',
    origin: [0, 0],
    footprint: [1, 2],
    tags: ['container', 'searchable', 'metal', 'tall', 'open'],
    draw: () => {
      const buf = new PixelBuffer(32, 64);
      cabinetShadow(buf);
      cabinetOpen(buf);
      return buf;
    },
  },
  {
    key: 'safe',
    width: 32,
    height: 32,
    group: 'container',
    description: '保险箱（未开）：重型钢箱 + 金色密码转盘 + 拉手，高价值容器。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'metal', 'high-value', 'closed'],
    draw: () => {
      const buf = new PixelBuffer(32, 32);
      drawShadow(buf, 17, 27, 13, 4, 0.5);
      buf.fillRect(29, 20, 2, 8, 'abyss', 0.35);
      safeClosed(buf);
      return buf;
    },
  },
  {
    key: 'safe_open',
    width: 32,
    height: 32,
    group: 'container',
    description: '保险箱（已开）：内腔金条与绿色钞票。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'metal', 'high-value', 'open'],
    draw: () => {
      const buf = new PixelBuffer(32, 32);
      drawShadow(buf, 17, 27, 13, 4, 0.5);
      buf.fillRect(29, 20, 2, 8, 'abyss', 0.35);
      safeOpen(buf);
      return buf;
    },
  },
  {
    key: 'corpse_raider',
    width: 32,
    height: 32,
    group: 'container',
    description: '游荡者尸体（可搜刮）：棕皮甲 + 红头巾 + 倒地姿态与血泊。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'corpse', 'raider'],
    draw: () => drawCorpse('raider'),
  },
  {
    key: 'corpse_guard',
    width: 32,
    height: 32,
    group: 'container',
    description: '守卫尸体（可搜刮）：钢甲 + 金盔条，倒地姿态。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'corpse', 'guard'],
    draw: () => drawCorpse('guard'),
  },
  {
    key: 'corpse_elite',
    width: 32,
    height: 32,
    group: 'container',
    description: '精英尸体（可搜刮）：暗甲 + 紫色肩甲与金角，倒地姿态。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'corpse', 'elite'],
    draw: () => drawCorpse('elite'),
  },
  {
    key: 'corpse_scavenger',
    width: 32,
    height: 32,
    group: 'container',
    description: '拾荒者尸体（可搜刮）：苔藓迷彩与兜帽、挂袋，倒地姿态与血泊。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'corpse', 'scavenger'],
    draw: () => drawCorpse('scavenger'),
  },
  {
    key: 'corpse_sentinel',
    width: 32,
    height: 32,
    group: 'container',
    description: '哨兵尸体（可搜刮）：白盔条钢甲与长枪管，倒地姿态。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['container', 'searchable', 'corpse', 'sentinel'],
    draw: () => drawCorpse('sentinel'),
  },
  {
    key: 'door_closed',
    width: 32,
    height: 32,
    group: 'prop',
    description: '安全门（关闭）：钢门扇 + 警示斜条 + 琥珀刷卡灯，未解锁时阻挡通行与视线。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['door', 'closed', 'locked', '1x1'],
    draw: () => drawDoor(false),
  },
  {
    key: 'door_open',
    width: 32,
    height: 32,
    group: 'prop',
    description: '安全门（已开启）：门扇收起、通道畅通，绿色指示灯标示可通行。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['door', 'open', 'unlocked', '1x1'],
    draw: () => drawDoor(true),
  },
] as const satisfies readonly TextureDefinition[];
