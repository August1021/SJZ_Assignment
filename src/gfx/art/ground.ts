/**
 * Ground tiles — 32×32, opaque, designed to sit next to each other on the block grid.
 * They are deliberately low-contrast so characters, loot and FX pop above them.
 *
 * Keys: tile_grass, tile_grass_b, tile_dirt, tile_dirt_b, tile_stone,
 * tile_stone_b, tile_metal, tile_metal_b.
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import { createRng, type Rng } from '../random.ts';
import type { TextureDefinition } from '../types.ts';

function grassBase(): PixelBuffer {
  const buf = new PixelBuffer(32, 32).fill('moss');
  return buf;
}

/** Draw a tiny 3-5px grass tuft centered on (cx, cy). */
function grassTuft(buf: PixelBuffer, cx: number, cy: number, kind: number): void {
  if (kind === 0) {
    buf.set(cx, cy, 'leaf');
    buf.set(cx + 1, cy, 'leaf');
    buf.set(cx, cy - 1, 'leaf');
    buf.set(cx + 2, cy + 1, 'leaf');
    buf.set(cx - 1, cy + 1, 'moss');
  } else if (kind === 1) {
    buf.set(cx, cy, 'leaf');
    buf.set(cx, cy - 1, 'leaf');
    buf.set(cx + 2, cy, 'leaf');
    buf.set(cx + 2, cy - 1, 'leaf');
    buf.set(cx + 1, cy + 1, 'moss');
  } else if (kind === 2) {
    buf.set(cx, cy, 'leaf');
    buf.set(cx - 1, cy + 1, 'leaf');
    buf.set(cx + 1, cy + 1, 'leaf');
    buf.set(cx + 1, cy + 2, 'leaf');
  } else {
    // tiny dry blades: one ochre pixel + one leaf
    buf.set(cx, cy, 'ochre');
    buf.set(cx + 1, cy - 1, 'leaf');
    buf.set(cx, cy + 1, 'leaf');
  }
}

export function drawGrassTile(variant: 0 | 1): PixelBuffer {
  const seed = variant === 0 ? 'tile_grass' : 'tile_grass_b';
  const rng = createRng(seed);
  const buf = grassBase();

  // Low, dark scatter first (tiny pockmarks in the turf).
  for (let i = 0; i < 5; i += 1) {
    buf.set(rng.int(4, 27), rng.int(5, 27), 'ground');
  }
  for (let i = 0; i < 3; i += 1) {
    buf.set(rng.int(3, 28), rng.int(4, 27), 'abyss');
  }

  // Tufts — kept away from the outer edge so tiling doesn't look cut off.
  const tufts = variant === 0 ? 5 : 6;
  let guard = 0;
  for (let i = 0; i < tufts && guard < 40; i += 1) {
    guard += 1;
    const cx = rng.int(4, 26);
    const cy = rng.int(5, 26);
    grassTuft(buf, cx, cy, rng.int(0, 3));
  }

  // A handful of single-pixel leaf flecks for a coarse-grain texture.
  for (let i = 0; i < 10; i += 1) {
    buf.set(rng.int(2, 29), rng.int(2, 28), 'leaf');
  }

  // Block tile rim: broken top-left glint, solid bottom-right shadow seam.
  for (let x = 2; x < 29; x += 5) buf.set(x, 0, 'leaf');
  for (let y = 3; y < 28; y += 6) buf.set(0, y, 'leaf');
  buf.hline(0, 31, 32, 'ground');
  buf.vline(31, 0, 31, 'ground');
  buf.set(31, 31, 'abyss');
  return buf;
}

export function drawDirtTile(variant: 0 | 1): PixelBuffer {
  const rng: Rng = createRng(variant === 0 ? 'tile_dirt' : 'tile_dirt_b');
  const buf = new PixelBuffer(32, 32).fill('bark');

  // Damp dark pocks.
  for (let i = 0; i < 6; i += 1) {
    const x = rng.int(3, 28);
    const y = rng.int(4, 27);
    buf.set(x, y, 'abyss');
    if (rng.chance(0.4)) buf.set(x + 1, y, 'ground');
  }

  // Clumps of lighter earth.
  for (let i = 0; i < 6; i += 1) {
    const x = rng.int(4, 26);
    const y = rng.int(5, 26);
    const kind = rng.int(0, 2);
    if (kind === 0) {
      buf.set(x, y, 'timber');
      buf.set(x + 1, y, 'timber');
      buf.set(x, y - 1, 'timber');
    } else if (kind === 1) {
      buf.fillRect(x, y, 2, 2, 'timber');
      buf.set(x, y, 'ochre');
    } else {
      buf.set(x, y, 'timber');
      buf.set(x + 1, y + 1, 'timber');
    }
  }

  // Grit: one-pixel timber/ochre pebbles and a few cool stone chips.
  for (let i = 0; i < 11; i += 1) {
    buf.set(rng.int(2, 29), rng.int(2, 28), rng.chance(0.78) ? 'timber' : 'ochre');
  }
  for (let i = 0; i < 4; i += 1) {
    const x = rng.int(4, 27);
    const y = rng.int(4, 27);
    buf.set(x, y, 'wall');
    buf.set(x + 1, y, 'mid');
  }

  // Rim: dashed warm top-left, dark bottom-right seam.
  for (let x = 2; x < 29; x += 5) buf.set(x, 0, 'timber');
  for (let y = 3; y < 28; y += 6) buf.set(0, y, 'timber');
  buf.hline(0, 31, 32, 'ground');
  buf.vline(31, 0, 31, 'ground');
  buf.set(31, 31, 'abyss');
  return buf;
}

/** A single speckled flagstone slab with top-left highlight and bottom-right shade. */
function stoneSlab(buf: PixelBuffer, rng: Rng, x: number, y: number, w: number, h: number): void {
  if (w < 5 || h < 5) return;
  buf.fillRect(x, y, w, h, 'wall');
  // lit top/left edges
  buf.hline(x, y, w - 1, 'mid');
  buf.vline(x, y, h - 1, 'mid');
  // shadowed bottom/right edges
  buf.hline(x + 1, y + h - 1, w - 1, 'ground');
  buf.vline(x + w - 1, y + 1, h - 1, 'ground');
  // An accidental worn highlight on the top-left corner.
  if (rng.chance(0.75)) {
    buf.set(x + 1, y + 1, 'highlight');
    if (rng.chance(0.5)) buf.set(x + 2, y + 1, 'mid');
  }
  // Surface wear.
  const specks = Math.max(2, Math.floor((w * h) / 45));
  for (let i = 0; i < specks; i += 1) {
    const sx = rng.int(x + 2, x + w - 3);
    const sy = rng.int(y + 2, y + h - 3);
    buf.set(sx, sy, rng.chance(0.65) ? 'mid' : 'highlight');
  }
  // Hairline crack.
  if (rng.chance(0.65)) {
    let cx = rng.int(x + 2, x + w - 4);
    let cy = rng.int(y + 2, y + h - 5);
    const length = rng.int(2, 4);
    for (let i = 0; i < length; i += 1) {
      buf.set(cx, cy, 'abyss');
      if (i > 0 && rng.chance(0.5)) buf.set(cx + 1, cy, 'ground');
      cx += rng.chance(0.5) ? 1 : 0;
      cy += 1;
    }
  }
}

export function drawStoneTile(variant: 0 | 1): PixelBuffer {
  const rng = createRng(variant === 0 ? 'tile_stone' : 'tile_stone_b');
  const buf = new PixelBuffer(32, 32).fill('ground');

  if (variant === 0) {
    // 2×2 paving slabs with a 1px mortar gap.
    stoneSlab(buf, rng, 1, 1, 14, 14);
    stoneSlab(buf, rng, 17, 1, 14, 14);
    stoneSlab(buf, rng, 1, 17, 14, 14);
    stoneSlab(buf, rng, 17, 17, 14, 14);
  } else {
    // Staggered flagstones for visual variety.
    stoneSlab(buf, rng, 1, 1, 20, 13);
    stoneSlab(buf, rng, 23, 1, 8, 13);
    stoneSlab(buf, rng, 1, 16, 9, 15);
    stoneSlab(buf, rng, 12, 16, 19, 15);
  }

  // Mortar cross / gap shading: keep the corners quiet and dark.
  buf.set(0, 0, 'abyss');
  buf.set(31, 0, 'wall');
  buf.set(0, 31, 'wall');
  buf.set(31, 31, 'abyss');
  return buf;
}

export function drawMetalTile(variant: 0 | 1): PixelBuffer {
  const rng = createRng(variant === 0 ? 'tile_metal' : 'tile_metal_b');
  const buf = new PixelBuffer(32, 32).fill('ground');

  if (variant === 0) {
    // Riveted deck plate.
    buf.fillRect(1, 1, 30, 30, 'wall');
    buf.hline(1, 1, 30, 'mid');
    buf.vline(1, 1, 30, 'mid');
    buf.hline(1, 30, 30, 'ground');
    buf.vline(30, 1, 30, 'ground');
    // Inset panel
    buf.fillRect(5, 5, 22, 22, 'wall');
    buf.strokeRect(5, 5, 22, 22, 'ground');
    buf.hline(6, 6, 20, 'mid');
    buf.vline(6, 6, 20, 'mid');
    buf.hline(6, 26, 20, 'ground');
    buf.vline(26, 6, 20, 'ground');
    // Corner rivets
    for (const [rx, ry] of [
      [3, 3],
      [27, 3],
      [3, 27],
      [27, 27],
    ] as const) {
      buf.set(rx, ry, 'highlight');
      buf.set(rx + 1, ry, 'highlight');
      buf.set(rx, ry + 1, 'mid');
      buf.set(rx + 1, ry + 1, 'abyss');
    }
    // Diagonal service seam
    buf.set(15, 5, 'ground');
    for (let i = 0; i < 5; i += 1) {
      buf.set(15 - i, 7 + i, 'ground');
      buf.set(16 + i, 7 + i, 'mid');
    }
    // Vent slots
    for (let i = 0; i < 3; i += 1) {
      buf.hline(18, 17 + i * 2, 6, 'abyss');
      buf.hline(18, 18 + i * 2, 6, 'mid');
    }
  } else {
    // Diamond-tread walkway plate.
    buf.fillRect(1, 1, 30, 30, 'wall');
    buf.hline(1, 1, 30, 'mid');
    buf.vline(1, 1, 30, 'mid');
    buf.hline(1, 30, 30, 'ground');
    buf.vline(30, 1, 30, 'ground');
    for (let gy = 0; gy < 4; gy += 1) {
      for (let gx = 0; gx < 4; gx += 1) {
        const cx = 5 + gx * 7 + (gy % 2 === 1 ? 3 : 0);
        const cy = 5 + gy * 6;
        if (cx > 27 || cy > 27) continue;
        if (rng.chance(0.18)) continue;
        if (rng.chance(0.5)) {
          buf.set(cx, cy, 'mid');
          buf.set(cx + 1, cy + 1, 'highlight');
          buf.set(cx, cy + 1, 'abyss');
        } else {
          buf.set(cx, cy, 'mid');
          buf.set(cx + 1, cy + 1, 'mid');
          buf.set(cx + 1, cy, 'ground');
        }
      }
    }
    // Seam bolt row
    for (let x = 4; x < 29; x += 8) {
      buf.set(x, 1, 'highlight');
      buf.set(x, 30, 'abyss');
    }
  }

  // Outer 1px rim for the block grid.
  buf.hline(0, 0, 32, 'abyss');
  buf.vline(0, 0, 32, 'abyss');
  buf.hline(0, 31, 32, 'abyss');
  buf.vline(31, 0, 32, 'abyss');
  return buf;
}

/** Registry entries for the eight ground tiles (two variants per material). */
export const GROUND_TEXTURES = [
  {
    key: 'tile_grass',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '草地块主变体：冷苔绿底 + 稀疏亮叶簇，低对比可平铺。',
    origin: [0, 0],
    tags: ['ground', 'outdoor', 'grass'],
    draw: () => drawGrassTile(0),
  },
  {
    key: 'tile_grass_b',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '草地块第二变体：更多草簇与干草点，用于打散重复。',
    origin: [0, 0],
    tags: ['ground', 'outdoor', 'grass'],
    draw: () => drawGrassTile(1),
  },
  {
    key: 'tile_dirt',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '泥土地块主变体：树皮棕底 + 土块/碎石颗粒，适合野区道路。',
    origin: [0, 0],
    tags: ['ground', 'outdoor', 'dirt'],
    draw: () => drawDirtTile(0),
  },
  {
    key: 'tile_dirt_b',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '泥土地块第二变体：另一种土块分布。',
    origin: [0, 0],
    tags: ['ground', 'outdoor', 'dirt'],
    draw: () => drawDirtTile(1),
  },
  {
    key: 'tile_stone',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '石板地块主变体：2×2 冷灰铺地石板，建筑区/室内地面。',
    origin: [0, 0],
    tags: ['ground', 'indoor', 'stone'],
    draw: () => drawStoneTile(0),
  },
  {
    key: 'tile_stone_b',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '石板地块第二变体：错缝长条石板。',
    origin: [0, 0],
    tags: ['ground', 'indoor', 'stone'],
    draw: () => drawStoneTile(1),
  },
  {
    key: 'tile_metal',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '金属地块主变体：铆钉检修板 + 散热槽，核心区/工业室内。',
    origin: [0, 0],
    tags: ['ground', 'indoor', 'metal'],
    draw: () => drawMetalTile(0),
  },
  {
    key: 'tile_metal_b',
    width: 32,
    height: 32,
    group: 'terrain',
    description: '金属地块第二变体：菱形防滑花纹钢板。',
    origin: [0, 0],
    tags: ['ground', 'indoor', 'metal'],
    draw: () => drawMetalTile(1),
  },
] as const satisfies readonly TextureDefinition[];
