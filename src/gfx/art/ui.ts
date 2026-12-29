/**
 * Small UI pictograms that share the block-art palette.
 *
 * Quality badges are the accessibility dual-coding device: each of the five loot
 * tiers is shown as a COLOUR + a countable NUMBER OF PIPS (1–5).
 *   1 common white · 2 uncommon green · 3 rare cyan · 4 epic purple · 5 legendary gold
 * The colour column matches polish.md's quality colours (white/green/cyan/purple/gold).
 *
 * Keys: quality_badge_1 … quality_badge_5 (16×16, origin 0.5/0.5 or top-left).
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import type { PaletteName } from '../palette.ts';
import type { TextureDefinition } from '../types.ts';

export interface QualityTier {
  readonly level: 1 | 2 | 3 | 4 | 5;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly color: PaletteName;
  readonly colorHex: string;
}

export const QUALITY_TIERS: readonly QualityTier[] = [
  { level: 1, nameZh: '普通', nameEn: 'common', color: 'white', colorHex: '#E8EDF4' },
  { level: 2, nameZh: '精良', nameEn: 'uncommon', color: 'green', colorHex: '#3FBF7F' },
  { level: 3, nameZh: '稀有', nameEn: 'rare', color: 'cyan', colorHex: '#2FC4FF' },
  { level: 4, nameZh: '史诗', nameEn: 'epic', color: 'purple', colorHex: '#A46BF5' },
  { level: 5, nameZh: '传说', nameEn: 'legendary', color: 'gold', colorHex: '#F2B233' },
];

export function drawQualityBadge(level: 1 | 2 | 3 | 4 | 5): PixelBuffer {
  const tier = QUALITY_TIERS[level - 1];
  if (tier === undefined) throw new RangeError(`Unknown quality level ${level}`);
  const buf = new PixelBuffer(16, 16);
  // dark chip plate so the badge stays legible on any panel
  buf.fillRect(0, 3, 16, 10, 'abyss');
  buf.hline(0, 3, 16, 'wall');
  buf.hline(0, 12, 16, 'ground');
  buf.set(0, 3, 'mid');
  buf.set(15, 3, 'mid');

  // countable pips: 2px wide, 6px tall, 1px gap
  const pipW = 2;
  const gap = 1;
  const total = level * pipW + (level - 1) * gap;
  const startX = Math.floor((16 - total) / 2);
  for (let i = 0; i < level; i += 1) {
    const px = startX + i * (pipW + gap);
    buf.fillRect(px, 5, pipW, 6, tier.color);
    buf.set(px, 5, 'white');
    buf.set(px, 10, level === 1 ? 'highlight' : tier.color);
    buf.set(px + 1, 5, tier.color);
  }
  return buf;
}

const QUALITY_TEXTURES: TextureDefinition[] = QUALITY_TIERS.map((tier) => ({
  key: `quality_badge_${tier.level}`,
  width: 16,
  height: 16,
  group: 'ui',
  description: `品质徽章 ${tier.level}/5（${tier.nameZh}）：${tier.colorHex} 色 + ${tier.level} 根可数竖条，颜色与数量双编码。`,
  origin: [0.5, 0.5],
  tags: ['ui', 'quality', `level_${tier.level}`, tier.nameEn],
  draw: () => drawQualityBadge(tier.level),
}));

export const UI_TEXTURES: readonly TextureDefinition[] = QUALITY_TEXTURES;
