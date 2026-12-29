/**
 * World props and objective markers:
 *   extract_beacon / extract_beacon_locked — M2 extraction point signal tower
 *   prop_barrier — concrete cover block with hazard stripe
 *   prop_barrel  — explosive red barrel
 *   prop_bush    — outdoor foliage block (cosmetic)
 * All 32×32, tile-addressable, drawn in the same 2.5D block language.
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import { createRng } from '../random.ts';
import type { TextureDefinition } from '../types.ts';
import { clipCorners, drawBlock, drawShadow } from './shared.ts';

// ─────────────────────────────────────────────────────────────────────────────
// Extraction beacon
// ─────────────────────────────────────────────────────────────────────────────

export function drawExtractBeacon(active: boolean): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 28, 12.5, 3.2, 0.45);

  // base plate
  drawBlock(buf, 8, 24, 16, 6, 'wall', { hi: 'mid', lo: 'abyss' });
  buf.hline(10, 25, 5, 'highlight');
  buf.set(21, 25, active ? 'green' : 'danger');
  buf.set(21, 26, active ? 'green' : 'danger');
  buf.set(20, 25, active ? 'green' : 'danger');

  // mast
  drawBlock(buf, 13, 13, 6, 12, 'mid', { hi: 'highlight', lo: 'wall' });
  buf.hline(15, 17, 2, 'wall');
  buf.hline(15, 20, 2, 'wall');

  // lamp housing
  buf.fillRect(7, 2, 18, 13, 'abyss');
  clipCorners(buf, 7, 2, 18, 13);
  const body: 'gold' | 'wall' = active ? 'gold' : 'wall';
  const bodyHi = active ? 'white' : 'highlight';
  const bodyLo = active ? 'ochre' : 'ground';
  buf.fillRect(8, 3, 16, 11, body);
  buf.hline(9, 3, 14, bodyHi);
  buf.vline(8, 4, 9, bodyHi);
  buf.hline(9, 12, 14, bodyLo);
  buf.vline(23, 4, 9, bodyLo);
  buf.hline(10, 4, 4, 'white');

  // lens cavity
  buf.fillRect(11, 4, 10, 9, 'abyss');
  buf.fillRect(12, 5, 8, 7, active ? 'green' : 'ground');
  if (active) {
    buf.fillRect(15, 6, 2, 5, 'white');
    buf.set(13, 5, 'leaf');
    buf.set(14, 5, 'leaf');
    buf.set(13, 10, 'leaf');
    buf.set(18, 6, 'white');
    buf.set(18, 10, 'moss');
  } else {
    for (let i = 0; i < 3; i += 1) {
      buf.set(13 + i, 6 + i, 'danger');
      buf.set(18 - i, 6 + i, 'danger');
    }
    buf.set(15, 6, 'ochre');
    buf.set(16, 6, 'ochre');
  }

  if (active) {
    // radiating catch lights: 2px spark at each corner + a top flare
    const rays: readonly (readonly [x: number, y: number, c: 'gold' | 'white' | 'ochre'])[] = [
      [6, 2, 'gold'],
      [5, 1, 'white'],
      [4, 0, 'gold'],
      [25, 2, 'gold'],
      [26, 1, 'white'],
      [27, 0, 'gold'],
      [5, 13, 'gold'],
      [4, 14, 'white'],
      [26, 13, 'gold'],
      [27, 14, 'white'],
      [15, 0, 'white'],
      [16, 0, 'white'],
      [14, 1, 'gold'],
      [17, 1, 'gold'],
    ];
    for (const [x, y, c] of rays) buf.set(x, y, c);
    // small antenna
    buf.fillRect(15, 1, 2, 3, 'ochre');
    buf.set(15, 1, 'white');
  } else {
    // dim housing: a couple of bolts only
    buf.set(10, 5, 'highlight');
    buf.set(21, 5, 'highlight');
  }

  // hazard tick on the mast foot
  buf.hline(14, 22, 4, active ? 'gold' : 'wall');
  buf.set(14, 22, active ? 'white' : 'mid');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Concrete barrier
// ─────────────────────────────────────────────────────────────────────────────

export function drawBarrier(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 28, 13, 3, 0.45);
  const rng = createRng('prop_barrier');

  // silhouette: raised block with a tall front face
  buf.fillRect(2, 11, 28, 18, 'abyss');
  clipCorners(buf, 2, 11, 28, 18);
  // top face
  buf.fillRect(3, 12, 26, 8, 'mid');
  buf.hline(4, 12, 24, 'highlight');
  buf.vline(3, 13, 6, 'highlight');
  buf.hline(4, 12, 6, 'white');
  buf.hline(4, 19, 24, 'wall');
  buf.vline(28, 13, 7, 'wall');
  // concrete grit + hairline crack
  for (let i = 0; i < 10; i += 1) {
    const x = rng.int(5, 26);
    const y = rng.int(14, 18);
    buf.set(x, y, rng.chance(0.55) ? 'wall' : 'highlight');
  }
  buf.set(11, 15, 'abyss');
  buf.set(12, 16, 'abyss');
  buf.set(13, 16, 'wall');
  buf.set(14, 17, 'wall');

  // front face
  buf.fillRect(3, 20, 26, 8, 'wall');
  buf.hline(3, 20, 26, 'highlight');
  buf.hline(4, 21, 24, 'mid');
  // hazard chevrons across the middle
  for (let y = 22; y <= 25; y += 1) {
    for (let x = 4; x <= 27; x += 1) {
      const band = (x + (y - 22) * 2) % 10;
      if (band < 5) buf.set(x, y, y === 22 ? 'ochre' : 'gold');
      else buf.set(x, y, 'abyss');
    }
    buf.set(4, y, 'abyss');
    buf.set(27, y, 'abyss');
  }
  buf.hline(3, 26, 26, 'ground');
  buf.hline(4, 27, 24, 'abyss');
  buf.set(3, 27, 'abyss');
  // a corner chip
  buf.set(27, 13, 'ground');
  buf.set(26, 13, 'mid');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Explosive barrel
// ─────────────────────────────────────────────────────────────────────────────

export function drawBarrel(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 28, 11, 3.2, 0.45);

  // body silhouette
  buf.fillRect(7, 7, 18, 22, 'abyss');
  clipCorners(buf, 7, 7, 18, 22);
  buf.fillRect(8, 8, 16, 20, 'danger');
  // lit left edge and shadowed right edge
  buf.vline(8, 10, 16, 'ochre');
  buf.vline(9, 9, 17, 'ochre');
  buf.hline(10, 8, 6, 'white');
  buf.vline(22, 10, 17, 'bark');
  buf.vline(23, 10, 16, 'abyss');

  // top lid (dark steel ellipse)
  buf.fillEllipse(16, 9, 8, 3.2, 'abyss');
  buf.fillEllipse(16, 9, 7, 2.2, 'mid');
  buf.fillEllipse(16, 9, 4, 1.2, 'wall');
  buf.set(13, 8, 'highlight');
  buf.set(14, 8, 'highlight');

  // gold bands
  for (const by of [13, 23]) {
    buf.fillRect(9, by, 14, 2, 'gold');
    buf.hline(9, by, 14, 'white');
    buf.hline(9, by + 1, 14, 'ochre');
    buf.set(22, by, 'ochre');
  }

  // white hazard "!"
  buf.fillRect(15, 16, 2, 5, 'white');
  buf.set(16, 16, 'ochre');
  buf.fillRect(15, 21, 2, 2, 'white');
  buf.set(16, 22, 'ochre');

  // bottom rim shade
  buf.hline(9, 26, 14, 'bark');
  buf.hline(10, 27, 12, 'abyss');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Bush
// ─────────────────────────────────────────────────────────────────────────────

export function drawBush(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 27, 13, 3.2, 0.4);

  // silhouette mass
  buf.fillEllipse(16, 18, 13, 9, 'abyss');
  buf.fillEllipse(9, 17, 6, 6, 'abyss');
  buf.fillEllipse(23, 16, 6, 6, 'abyss');
  buf.fillEllipse(16, 12, 7, 5, 'abyss');

  // foliage lobes, lit from top-left
  buf.fillEllipse(16, 18, 12, 8, 'moss');
  buf.fillEllipse(10, 17, 5, 5, 'moss');
  buf.fillEllipse(22, 16, 5, 5, 'moss');
  buf.fillEllipse(16, 13, 6, 4, 'moss');

  // leaf highlights
  buf.fillEllipse(13, 12, 4.5, 3.2, 'leaf');
  buf.fillEllipse(8, 16, 3, 2.6, 'leaf');
  buf.fillEllipse(22, 13, 3.2, 2.6, 'leaf');
  buf.fillEllipse(16, 19, 4, 2.5, 'leaf');
  // deep shade pockets
  buf.fillEllipse(20, 21, 4, 2.4, 'moss');
  buf.fillEllipse(14, 16, 2.5, 2, 'moss');

  // blocky leaf flecks (keeps the pixel-grid texture visible)
  const dots: readonly (readonly [x: number, y: number, c: 'leaf' | 'white' | 'ochre'])[] = [
    [11, 10, 'white'],
    [15, 9, 'leaf'],
    [19, 11, 'leaf'],
    [7, 14, 'leaf'],
    [13, 14, 'leaf'],
    [18, 15, 'leaf'],
    [24, 15, 'leaf'],
    [11, 21, 'leaf'],
    [16, 23, 'leaf'],
    [22, 22, 'leaf'],
    [5, 18, 'ochre'],
    [27, 19, 'ochre'],
    [20, 8, 'ochre'],
    [9, 22, 'ochre'],
  ];
  for (const [x, y, c] of dots) buf.set(x, y, c);

  // a few twig tips poking out
  buf.set(3, 15, 'ochre');
  buf.set(2, 14, 'timber');
  buf.set(28, 13, 'ochre');
  buf.set(29, 12, 'timber');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Registry
// ─────────────────────────────────────────────────────────────────────────────

export const PROP_TEXTURES = [
  {
    key: 'extract_beacon',
    width: 32,
    height: 32,
    group: 'prop',
    description: '撤离点信标（开启）：金色灯壳 + 绿色透镜 + 放射高光，读条区域中心标记。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['prop', 'extract', 'beacon', 'active'],
    draw: () => drawExtractBeacon(true),
  },
  {
    key: 'extract_beacon_locked',
    width: 32,
    height: 32,
    group: 'prop',
    description: '撤离点信标（关闭/不可用）：暗灰外壳 + 红色叉镜，与开启态形状 + 颜色双区分。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['prop', 'extract', 'beacon', 'locked'],
    draw: () => drawExtractBeacon(false),
  },
  {
    key: 'prop_barrier',
    width: 32,
    height: 32,
    group: 'prop',
    description: '混凝土路障（掩体）：2.5D 顶面 + 金黑警示条前脸，可作实体掩体/阻挡块。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['prop', 'cover', 'solid'],
    draw: drawBarrier,
  },
  {
    key: 'prop_barrel',
    width: 32,
    height: 32,
    group: 'prop',
    description: '爆炸桶：危险红桶身 + 金色箍带 + 白色感叹号 + 钢顶盖。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['prop', 'explosive', 'solid'],
    draw: drawBarrel,
  },
  {
    key: 'prop_bush',
    width: 32,
    height: 32,
    group: 'prop',
    description: '灌木丛装饰块：层叠叶团（苔绿/亮叶）+ 左上高光，纯装饰可穿行。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['prop', 'decor', 'foliage'],
    draw: drawBush,
  },
] as const satisfies readonly TextureDefinition[];
