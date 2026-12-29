/**
 * Shared top-down "block operative" renderer used by the player and by all
 * humanoid enemies. One skeleton, four facings, optional walk bob. Every facing
 * keeps the same fixed top-left light (bevels are never mirrored).
 *
 * Silhouette anatomy (32×32, facing south):
 *   backpack → boots → torso → shoulder pads → helmet + visor → gloves → gun
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import type { PaletteName } from '../palette.ts';
import { drawBlock, drawShadow } from './shared.ts';

export type Facing4 = 's' | 'n' | 'e' | 'w';
export const FACING4: readonly Facing4[] = ['s', 'n', 'e', 'w'];

export type EmblemKind = 'chevron' | 'cross' | 'diamond' | 'crown' | 'bolt';

export interface OperativeTheme {
  /** Torso/arm armour. */
  readonly armor: PaletteName;
  readonly armorHi: PaletteName;
  readonly armorLo: PaletteName;
  /** Shoulder pads + helmet trim. */
  readonly shoulder: PaletteName;
  readonly shoulderHi: PaletteName;
  readonly shoulderLo: PaletteName;
  readonly helmet: PaletteName;
  readonly helmetHi: PaletteName;
  readonly helmetLo: PaletteName;
  readonly visor: PaletteName;
  readonly visorGlow: PaletteName;
  /** Small badge / stripe accents. */
  readonly trim: PaletteName;
  readonly trimHi: PaletteName;
  /** Backpack. */
  readonly pack: PaletteName;
  readonly packHi: PaletteName;
  readonly packLo: PaletteName;
  readonly packStripe: PaletteName;
  readonly boots: PaletteName;
  readonly bootsHi: PaletteName;
  readonly glove: PaletteName;
  readonly gloveHi: PaletteName;
  readonly gun: PaletteName;
  readonly gunHi: PaletteName;
  readonly emblem: EmblemKind;
  /** Slightly wider silhouette for elites. */
  readonly bulk?: boolean;
  /** Helmet top ornament: a vertical stripe (guard) or short horns (elite). */
  readonly crest?: 'stripe' | 'horns' | null;
  /** A horizontal cloth band across the lower helmet (raider bandana). */
  readonly band?: PaletteName | null;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function drawEmblem(
  buf: PixelBuffer,
  cx: number,
  cy: number,
  kind: EmblemKind,
  color: PaletteName,
): void {
  switch (kind) {
    case 'chevron': {
      buf.set(cx - 2, cy - 1, color);
      buf.set(cx - 1, cy, color);
      buf.set(cx, cy + 1, color);
      buf.set(cx + 1, cy, color);
      buf.set(cx + 2, cy - 1, color);
      break;
    }
    case 'cross': {
      buf.fillRect(cx - 1, cy - 2, 2, 5, color);
      buf.fillRect(cx - 2, cy - 1, 5, 2, color);
      break;
    }
    case 'diamond': {
      buf.set(cx, cy - 2, color);
      buf.fillRect(cx - 1, cy - 1, 3, 3, color);
      buf.set(cx, cy + 2, color);
      break;
    }
    case 'crown': {
      buf.hline(cx - 2, cy + 1, 5, color);
      buf.set(cx - 2, cy, color);
      buf.set(cx, cy, color);
      buf.set(cx + 2, cy, color);
      buf.set(cx - 2, cy - 1, color);
      buf.set(cx + 2, cy - 1, color);
      break;
    }
    case 'bolt': {
      buf.set(cx, cy - 2, color);
      buf.set(cx, cy - 1, color);
      buf.set(cx - 1, cy, color);
      buf.set(cx, cy, color);
      buf.set(cx + 1, cy, color);
      buf.set(cx, cy + 1, color);
      buf.set(cx, cy + 2, color);
      break;
    }
  }
}

function drawBoots(final: PixelBuffer, t: OperativeTheme, facing: Facing4, walking: boolean): void {
  const boot = (x: number, y: number, w: number, h: number): void => {
    drawBlock(final, x, y, w, h, t.boots, { hi: t.bootsHi, lo: 'abyss' });
  };
  if (facing === 's' || facing === 'n') {
    if (walking) {
      boot(8, 24, 6, 5);
      boot(18, 26, 6, 4);
    } else {
      boot(9, 25, 6, 5);
      boot(17, 25, 6, 5);
    }
    return;
  }
  if (facing === 'e') {
    if (walking) {
      boot(8, 26, 6, 4);
      boot(18, 24, 6, 5);
    } else {
      boot(9, 25, 6, 5);
      boot(17, 25, 6, 5);
    }
    return;
  }
  // west
  if (walking) {
    boot(8, 24, 6, 5);
    boot(18, 26, 6, 4);
  } else {
    boot(9, 25, 6, 5);
    boot(17, 25, 6, 5);
  }
}

/** Mirror a box around x=16 for east/west facings. */
function mirror(box: Box, facing: 'e' | 'w'): Box {
  if (facing === 'e') return box;
  return { ...box, x: 32 - box.x - box.w };
}

function drawGunEastOrWest(b: PixelBuffer, t: OperativeTheme, facing: 'e' | 'w'): void {
  const box = (x: number, y: number, w: number, h: number): Box => mirror({ x, y, w, h }, facing);
  const draw = (
    x: number,
    y: number,
    w: number,
    h: number,
    face: PaletteName,
    hi?: PaletteName,
  ): void => {
    const bx = box(x, y, w, h);
    drawBlock(
      b,
      bx.x,
      bx.y,
      bx.w,
      bx.h,
      face,
      hi === undefined ? { lo: 'abyss' } : { hi, lo: 'abyss' },
    );
  };
  // glove + receiver + barrel
  draw(19, 17, 5, 5, t.glove, t.gloveHi);
  draw(21, 13, 8, 7, t.gun, t.gunHi);
  draw(28, 14, 4, 4, t.gun, t.gunHi);
  // receiver top rail highlight and dark ejection port
  const rail = box(23, 15, 5, 1);
  b.hline(rail.x, rail.y, rail.w, t.gunHi);
  const port = box(24, 17, 2, 2);
  b.fillRect(port.x, port.y, port.w, port.h, 'abyss');
  const tip = box(30, 15, 2, 2);
  b.fillRect(tip.x, tip.y, tip.w, tip.h, t.trimHi);
}

function drawUpperSouth(b: PixelBuffer, t: OperativeTheme): void {
  const wide = t.bulk === true;
  const tx = wide ? 6 : 7;
  const tw = wide ? 20 : 18;

  // backpack top peeking over the shoulders
  drawBlock(b, 10 - (wide ? 1 : 0), 4, 12 + (wide ? 2 : 0), 8, t.pack, {
    hi: t.packHi,
    lo: t.packLo,
  });
  b.hline(12, 7, 8, t.packStripe);
  b.hline(13, 8, 6, t.packLo);

  // torso
  drawBlock(b, tx, 13, tw, 13, t.armor, { hi: t.armorHi, lo: t.armorLo });
  // chest plate seam + belt + emblem
  b.hline(tx + 2, 22, tw - 4, t.armorLo);
  b.hline(tx + 3, 23, tw - 6, t.armorLo);
  drawEmblem(b, 16, 18, t.emblem, t.trim);
  if (t.trimHi !== t.trim) b.set(16, 17, t.trimHi);

  // shoulder pads
  const sw = wide ? 7 : 6;
  const lx = wide ? 4 : 5;
  const rx = 32 - lx - sw;
  for (const sx of [lx, rx]) {
    drawBlock(b, sx, 14, sw, 8, t.shoulder, { hi: t.shoulderHi, lo: t.shoulderLo });
    b.hline(sx + 1, 19, sw - 2, t.trim);
    b.set(sx + 1, 15, t.shoulderHi);
  }

  // gloves resting beside the gun
  drawBlock(b, 10, 21, 4, 4, t.glove, { hi: t.gloveHi, lo: 'abyss' });
  drawBlock(b, 18, 21, 4, 4, t.glove, { hi: t.gloveHi, lo: 'abyss' });

  // helmet
  const hx = wide ? 8 : 9;
  const hw = wide ? 16 : 14;
  drawBlock(b, hx, 5, hw, 12, t.helmet, { hi: t.helmetHi, lo: t.helmetLo });
  b.hline(hx + 2, 6, Math.min(6, hw - 4), t.helmetHi);
  b.set(hx + 2, 7, t.helmetHi);
  // visor: two glowing eye clusters inside a dark band
  b.fillRect(hx + 2, 11, hw - 4, 2, t.visor);
  b.set(hx + 3, 11, t.visorGlow);
  b.set(hx + 4, 11, t.visorGlow);
  b.set(hx + hw - 5, 11, t.visorGlow);
  b.set(hx + hw - 4, 11, t.visorGlow);
  b.set(hx + 3, 12, t.visor);
  b.set(hx + hw - 4, 12, t.visor);
  // cheek guards
  b.hline(hx + 3, 14, hw - 6, t.helmetLo);
  if (t.band != null) {
    b.fillRect(hx + 1, 14, hw - 2, 2, t.band);
    b.set(hx + 2, 14, t.trimHi);
  }
  drawCrest(b, t, hx, hw);

  // gun (south): receiver + barrel + bright muzzle
  drawBlock(b, 13, 21, 6, 6, t.gun, { hi: t.gunHi, lo: 'abyss' });
  drawBlock(b, 14, 26, 4, 5, t.gun, { hi: t.gunHi, lo: 'abyss' });
  b.hline(15, 30, 2, t.trimHi);
  b.set(15, 23, t.gunHi);
}

function drawUpperNorth(b: PixelBuffer, t: OperativeTheme): void {
  const wide = t.bulk === true;
  const tx = wide ? 6 : 7;
  const tw = wide ? 20 : 18;

  // torso
  drawBlock(b, tx, 13, tw, 13, t.armor, { hi: t.armorHi, lo: t.armorLo });
  // large backpack on the back
  const px = wide ? 9 : 10;
  const pw = wide ? 14 : 12;
  drawBlock(b, px, 11, pw, 12, t.pack, { hi: t.packHi, lo: t.packLo });
  b.hline(px + 2, 15, pw - 4, t.packStripe);
  b.hline(px + 2, 16, pw - 4, t.packStripe);
  b.vline(px + Math.floor(pw / 2), 12, 10, t.packLo);
  b.fillRect(px + Math.floor(pw / 2) - 1, 13, 3, 2, t.packHi);
  b.hline(px + 2, 21, pw - 4, t.packLo);

  // shoulder pads
  const sw = wide ? 7 : 6;
  const lx = wide ? 4 : 5;
  const rx = 32 - lx - sw;
  for (const sx of [lx, rx]) {
    drawBlock(b, sx, 14, sw, 8, t.shoulder, { hi: t.shoulderHi, lo: t.shoulderLo });
    b.hline(sx + 1, 19, sw - 2, t.trim);
    b.set(sx + 1, 15, t.shoulderHi);
  }

  // helmet (back of the head, no visor)
  const hx = wide ? 8 : 9;
  const hw = wide ? 16 : 14;
  drawBlock(b, hx, 5, hw, 12, t.helmet, { hi: t.helmetHi, lo: t.helmetLo });
  b.hline(hx + 2, 6, Math.min(6, hw - 4), t.helmetHi);
  b.hline(hx + 4, 9, hw - 8, t.helmetLo);
  b.hline(hx + 4, 11, hw - 8, t.helmetLo);
  b.hline(hx + 5, 13, hw - 10, t.helmetLo);
  if (t.band != null) {
    b.fillRect(hx + 1, 14, hw - 2, 2, t.band);
    b.set(hx + hw - 3, 14, t.trimHi);
  }
  drawCrest(b, t, hx, hw);

  // gloves and gun pointing north (drawn last so the barrel sits in front)
  drawBlock(b, 10, 19, 4, 4, t.glove, { hi: t.gloveHi, lo: 'abyss' });
  drawBlock(b, 18, 19, 4, 4, t.glove, { hi: t.gloveHi, lo: 'abyss' });
  drawBlock(b, 13, 5, 6, 8, t.gun, { hi: t.gunHi, lo: 'abyss' });
  drawBlock(b, 14, 1, 4, 6, t.gun, { hi: t.gunHi, lo: 'abyss' });
  b.hline(15, 1, 2, t.trimHi);
  b.set(15, 7, t.gunHi);
}

function drawCrest(b: PixelBuffer, t: OperativeTheme, hx: number, hw: number): void {
  if (t.crest === 'stripe') {
    b.fillRect(15, 6, 2, 4, t.trim);
    b.set(15, 6, t.trimHi);
  } else if (t.crest === 'horns') {
    // short blocky horns on the helmet's upper corners
    b.fillRect(hx - 1, 4, 3, 3, 'abyss');
    b.fillRect(hx, 4, 2, 2, t.trim);
    b.set(hx, 4, t.trimHi);
    b.fillRect(hx + hw - 2, 4, 3, 3, 'abyss');
    b.fillRect(hx + hw - 2, 4, 2, 2, t.trim);
    b.set(hx + hw - 2, 4, t.trimHi);
  }
}

function drawUpperEastOrWest(b: PixelBuffer, t: OperativeTheme, facing: 'e' | 'w'): void {
  const wide = t.bulk === true;
  const box = (x: number, y: number, w: number, h: number): Box => mirror({ x, y, w, h }, facing);
  const block = (
    x: number,
    y: number,
    w: number,
    h: number,
    face: PaletteName,
    hi: PaletteName,
    lo: PaletteName,
  ): void => {
    const bx = box(x, y, w, h);
    drawBlock(b, bx.x, bx.y, bx.w, bx.h, face, { hi, lo });
  };

  // torso
  block(7, 13, 17, 13, t.armor, t.armorHi, t.armorLo);
  // backpack on the trailing side
  block(4, 11, 7, 11, t.pack, t.packHi, t.packLo);
  {
    const s = box(4, 15, 1, 3);
    b.fillRect(s.x, s.y, s.w, s.h, t.packStripe);
    const s2 = box(5, 14, 1, 5);
    b.fillRect(s2.x, s2.y, s2.w, s2.h, t.packStripe);
  }

  // shoulder pads
  block(5, 14, 6, 8, t.shoulder, t.shoulderHi, t.shoulderLo);
  block(20, 14, 6, 8, t.shoulder, t.shoulderHi, t.shoulderLo);
  {
    const l = box(5, 19, 6, 1);
    b.hline(l.x, l.y, l.w, t.trim);
    const r = box(20, 19, 6, 1);
    b.hline(r.x, r.y, r.w, t.trim);
  }

  // helmet shifted toward the facing side
  const hw = wide ? 15 : 13;
  const hx = facing === 'e' ? 11 : 32 - 11 - hw;
  drawBlock(b, hx, 5, hw, 12, t.helmet, { hi: t.helmetHi, lo: t.helmetLo });
  b.hline(hx + 2, 6, Math.min(6, hw - 4), t.helmetHi);
  // vertical visor strip on the leading edge
  if (facing === 'e') {
    b.fillRect(hx + hw - 4, 10, 3, 4, t.visor);
    b.set(hx + hw - 3, 10, t.visorGlow);
    b.set(hx + hw - 2, 10, t.visorGlow);
    b.set(hx + hw - 3, 11, t.visorGlow);
    b.set(hx + hw - 3, 12, t.visor);
  } else {
    b.fillRect(hx + 1, 10, 3, 4, t.visor);
    b.set(hx + 1, 10, t.visorGlow);
    b.set(hx + 2, 10, t.visorGlow);
    b.set(hx + 2, 11, t.visorGlow);
    b.set(hx + 2, 12, t.visor);
  }
  b.hline(hx + 3, 14, hw - 6, t.helmetLo);
  if (t.band != null) {
    const bnd = box(hx + 1, 14, hw - 2, 2);
    b.fillRect(bnd.x, bnd.y, bnd.w, bnd.h, t.band);
  }
  if (t.crest === 'stripe') {
    const c = box(15, 6, 2, 4);
    b.fillRect(c.x, c.y, c.w, c.h, t.trim);
    b.set(c.x, c.y, t.trimHi);
  } else if (t.crest === 'horns') {
    const h1 = box(hx - 1, 4, 3, 3);
    b.fillRect(h1.x, h1.y, h1.w, h1.h, 'abyss');
    const h2 = box(hx + hw - 2, 4, 3, 3);
    b.fillRect(h2.x, h2.y, h2.w, h2.h, 'abyss');
    const g1 = box(hx, 4, 2, 2);
    b.fillRect(g1.x, g1.y, g1.w, g1.h, t.trim);
    const g2 = box(hx + hw - 2, 4, 2, 2);
    b.fillRect(g2.x, g2.y, g2.w, g2.h, t.trim);
  }

  // chest emblem (only visible on the body centre)
  drawEmblem(b, facing === 'e' ? 15 : 16, 18, t.emblem, t.trim);

  // glove hugging the grip, receiver, barrel
  block(19, 17, 5, 5, t.glove, t.gloveHi, 'abyss');
  drawGunEastOrWest(b, t, facing);
}

function drawUpper(t: OperativeTheme, facing: Facing4): PixelBuffer {
  const b = new PixelBuffer(32, 32);
  if (facing === 's') drawUpperSouth(b, t);
  else if (facing === 'n') drawUpperNorth(b, t);
  else drawUpperEastOrWest(b, t, facing);
  return b;
}

/** Draw one full operative texture: soft shadow + boots + upper body (with walk bob). */
export function drawOperative(
  theme: OperativeTheme,
  facing: Facing4,
  walking: boolean,
): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 26, theme.bulk === true ? 12 : 11, 4.2, 0.5);
  drawBoots(buf, theme, facing, walking);
  buf.blit(drawUpper(theme, facing), 0, walking ? -1 : 0);
  return buf;
}
