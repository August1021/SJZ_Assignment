/**
 * Wall tiles — 32×32 "2.5D block" walls seen from above.
 *
 * Each tile shows two planes of a raised cube:
 *   • top face   y = 1..23  (lit, lighter, carries the material pattern)
 *   • front lip  y = 24..30 (in shadow, gives the block its height)
 *   • 1px abyss outline all around; a bright catch-light along the top-left.
 *
 * They tile directly on the 32px grid (no autotile needed): stacking tiles gives
 * rows of block faces, and the front lip makes every row read as a solid wall.
 *
 * Keys: wall_stone, wall_stone_b, wall_metal, wall_metal_b.
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import { createRng, type Rng } from '../random.ts';
import type { TextureDefinition } from '../types.ts';
import { clipCorners } from './shared.ts';

const TOP_BOTTOM = 23; // last row of the top face
const LIP_TOP = 24; // first row of the front face

/** Base transition from the lit top face to the shadowed front lip. */
function wallFrame(buf: PixelBuffer): void {
  // abyss frame around the tile; corner pixels are clipped to round the cube.
  buf.fillRect(0, 0, 32, 32, 'abyss');
  clipCorners(buf, 0, 0, 32, 32);
}

function stoneTop(buf: PixelBuffer, rng: Rng, variant: 0 | 1): void {
  // Top face base.
  buf.fillRect(1, 1, 30, 23, 'wall');
  // Upper-left catch light.
  buf.hline(2, 1, 28, 'mid');
  buf.vline(1, 2, 20, 'mid');
  buf.set(1, 1, 'highlight');
  buf.hline(2, 2, 5, 'highlight');
  buf.set(2, 3, 'highlight');

  // Chunky masonry: staggered courses separated by shadow seams.
  const seam = variant === 0 ? [10, 23] : [14, 27];
  const first = seam[0] ?? 10;
  const second = seam[1] ?? 23;
  // course 1 (y 4..11), course 2 (y 13..22)
  buf.hline(2, 12, 28, 'ground');
  buf.hline(2, 13, 28, 'mid');
  // vertical joints, staggered between the two courses
  for (const [x, y0, y1] of [
    [first, 4, 11],
    [second, 14, 22],
    [variant === 0 ? 27 : 8, 14, 22],
  ] as const) {
    if (x < 2 || x > 29) continue;
    buf.vline(x, y0, y1 - y0 + 1, 'ground');
    buf.vline(x + 1, y0, y1 - y0 + 1, 'mid');
  }
  // Each stone gets a lit top-left corner and a shadowed bottom-right edge.
  for (const [sx, sy, sw] of [
    [2, 3, first - 2],
    [first + 2, 3, second - first - 2],
    [second + 2, 3, 30 - second - 1],
  ] as const) {
    if (sw < 4) continue;
    buf.hline(sx, sy + 1, Math.min(sw - 1, 5), 'mid');
    buf.set(sx, sy + 2, 'highlight');
  }
  for (const [sx, sy, sw] of [
    [2, 14, 8],
    [variant === 0 ? 12 : 10, 14, 14],
  ] as const) {
    if (sw < 4) continue;
    buf.hline(sx, sy, Math.min(sw - 1, 4), 'mid');
  }

  // Surface chips and hairline cracks (kept sparse, same seed per variant).
  const chips = variant === 0 ? 9 : 11;
  for (let i = 0; i < chips; i += 1) {
    const x = rng.int(3, 28);
    const y = rng.int(3, 21);
    if (y === 12 || y === 13) continue;
    const roll = rng.int(0, 3);
    if (roll === 0) {
      buf.set(x, y, 'mid');
      buf.set(x + 1, y, 'mid');
    } else if (roll === 1) {
      buf.set(x, y, 'highlight');
    } else if (roll === 2) {
      buf.set(x, y, 'mid');
      buf.set(x, y + 1, 'ground');
    } else {
      buf.set(x, y, 'ground');
    }
  }
  // One visible crack.
  const cx = variant === 0 ? 19 : 6;
  const cy = variant === 0 ? 15 : 5;
  for (let i = 0; i < 4; i += 1) {
    buf.set(cx + i, cy + (i > 1 ? 1 : 0), 'abyss');
  }
  buf.set(cx + 1, cy + 1, 'ground');
  buf.set(cx + 3, cy + 2, 'ground');

  if (variant === 1) {
    // A strip of moss creeping over the block edge for outdoor ruin variety.
    buf.fillRect(2, 2, 5, 2, 'moss');
    buf.set(3, 1, 'moss');
    buf.set(6, 3, 'moss');
    buf.set(4, 2, 'leaf');
    buf.set(5, 3, 'leaf');
    buf.set(2, 4, 'leaf');
  }

  // Bottom edge of the lit face falls into shadow.
  buf.hline(1, TOP_BOTTOM, 30, 'ground');
  buf.set(1, TOP_BOTTOM, 'mid');
}

function stoneLip(buf: PixelBuffer, rng: Rng, variant: 0 | 1): void {
  // Front face in shadow.
  buf.fillRect(1, LIP_TOP, 30, 7, 'ground');
  // The top lip catches a thin bevel light; the rest is in shade.
  buf.hline(1, LIP_TOP, 30, 'mid');
  buf.hline(1, LIP_TOP + 1, 30, 'wall');
  buf.hline(1, LIP_TOP + 2, 30, 'ground');

  // Three chunky lower stones.
  const joint = variant === 0 ? [9, 20] : [7, 22];
  for (const x of joint) {
    buf.vline(x, LIP_TOP + 1, 5, 'abyss');
    buf.vline(x + 1, LIP_TOP + 1, 5, 'wall');
  }
  // Highlight top-left of each lower stone block.
  for (const x of [2, (joint[0] ?? 9) + 2, (joint[1] ?? 20) + 2]) {
    buf.hline(x, LIP_TOP + 1, 4, 'mid');
    buf.set(x, LIP_TOP + 2, 'mid');
  }
  // underside
  buf.hline(1, 30, 30, 'abyss');
  buf.hline(2, 29, 28, 'ground');
  // little chipped specks
  for (let i = 0; i < 5; i += 1) {
    buf.set(rng.int(3, 28), rng.int(LIP_TOP + 3, 28), rng.chance(0.5) ? 'wall' : 'mid');
  }
}

export function drawStoneWall(variant: 0 | 1): PixelBuffer {
  const rng = createRng(variant === 0 ? 'wall_stone' : 'wall_stone_b');
  const buf = new PixelBuffer(32, 32);
  wallFrame(buf);
  stoneTop(buf, rng, variant);
  stoneLip(buf, rng, variant);
  return buf;
}

function metalTop(buf: PixelBuffer, variant: 0 | 1): void {
  buf.fillRect(1, 1, 30, 23, 'wall');
  // Outer catch light
  buf.hline(2, 1, 28, 'highlight');
  buf.vline(1, 2, 19, 'highlight');
  buf.hline(2, 2, 10, 'white');
  buf.set(1, 1, 'white');
  // Riveted plate inset
  buf.fillRect(3, 3, 26, 18, 'mid');
  buf.hline(3, 3, 26, 'highlight');
  buf.vline(3, 3, 18, 'highlight');
  buf.hline(3, 20, 26, 'wall');
  buf.vline(28, 3, 18, 'wall');
  buf.fillRect(4, 4, 24, 16, 'mid');
  // Plate seams
  buf.hline(5, 11, 22, 'wall');
  buf.hline(5, 12, 22, 'mid');

  // Corner bolts
  for (const [bx, by] of [
    [5, 5],
    [26, 5],
    [5, 18],
    [26, 18],
  ] as const) {
    buf.set(bx, by, 'white');
    buf.set(bx + 1, by, 'highlight');
    buf.set(bx, by + 1, 'highlight');
    buf.set(bx + 1, by + 1, 'wall');
  }

  if (variant === 0) {
    // Hazard stripe on the upper band: gold / abyss diagonals.
    for (let x = 8; x < 24; x += 1) {
      const y = 7 + ((x - 8) % 4);
      buf.set(x, y, 'gold');
      buf.set(x, y + 1, 'gold');
      if ((x - 8) % 4 >= 2) {
        buf.set(x, y + 2, 'abyss');
      }
    }
    // Vent slots
    for (let i = 0; i < 2; i += 1) {
      buf.hline(8, 15 + i * 2, 8, 'abyss');
      buf.hline(8, 16 + i * 2, 8, 'mid');
    }
    buf.set(25, 15, 'cyan');
    buf.set(25, 16, 'cyan');
  } else {
    // Double riveted panels + a small gold service hatch.
    buf.vline(16, 4, 16, 'wall');
    buf.vline(17, 4, 16, 'highlight');
    buf.fillRect(20, 13, 6, 5, 'wall');
    buf.strokeRect(20, 13, 6, 5, 'abyss');
    buf.hline(21, 14, 4, 'ochre');
    buf.set(22, 15, 'gold');
    buf.set(23, 15, 'gold');
    for (let i = 0; i < 2; i += 1) {
      buf.hline(6, 14 + i * 2, 7, 'abyss');
      buf.hline(6, 15 + i * 2, 7, 'mid');
    }
  }

  // bottom shadow line of the top face
  buf.hline(1, TOP_BOTTOM, 30, 'ground');
  buf.set(1, TOP_BOTTOM, 'highlight');
}

function metalLip(buf: PixelBuffer, rng: Rng, variant: 0 | 1): void {
  buf.fillRect(1, LIP_TOP, 30, 7, 'ground');
  buf.hline(1, LIP_TOP, 30, 'highlight');
  buf.hline(1, LIP_TOP + 1, 30, 'mid');
  buf.hline(1, LIP_TOP + 2, 30, 'wall');

  if (variant === 0) {
    // Hazard chevrons on the front lip.
    for (let x = 2; x < 30; x += 1) {
      const band = (x + 1) % 8;
      if (band < 4) {
        buf.hline(x, LIP_TOP + 3, 3, 'gold');
      } else {
        buf.hline(x, LIP_TOP + 3, 3, 'abyss');
      }
    }
    for (let x = 2; x < 30; x += 1) {
      if ((x + 1) % 8 < 4) buf.set(x, LIP_TOP + 4, 'ochre');
      else buf.set(x, LIP_TOP + 4, 'abyss');
    }
  } else {
    // Slotted grille.
    for (let x = 4; x < 29; x += 4) {
      buf.vline(x, LIP_TOP + 3, 3, 'abyss');
      buf.vline(x + 1, LIP_TOP + 3, 3, 'wall');
    }
  }
  // rivet dots along the bottom
  for (let x = 3; x < 30; x += 6) buf.set(x, LIP_TOP + 5, rng.chance(0.5) ? 'mid' : 'highlight');
  buf.hline(1, 30, 30, 'abyss');
}

export function drawMetalWall(variant: 0 | 1): PixelBuffer {
  const rng = createRng(variant === 0 ? 'wall_metal' : 'wall_metal_b');
  const buf = new PixelBuffer(32, 32);
  wallFrame(buf);
  metalTop(buf, variant);
  metalLip(buf, rng, variant);
  return buf;
}

export const WALL_TEXTURES = [
  {
    key: 'wall_stone',
    width: 32,
    height: 32,
    group: 'wall',
    description: '石墙块：顶面石砌砖缝 + 8px 暗侧唇边，32px 网格可平铺。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['wall', 'stone', 'solid'],
    draw: () => drawStoneWall(0),
  },
  {
    key: 'wall_stone_b',
    width: 32,
    height: 32,
    group: 'wall',
    description: '石墙块第二变体：裂隙位置不同，带一点苔藓。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['wall', 'stone', 'solid'],
    draw: () => drawStoneWall(1),
  },
  {
    key: 'wall_metal',
    width: 32,
    height: 32,
    group: 'wall',
    description: '金属墙块：铆钉钢板 + 金/黑警示条侧唇，核心区与工业建筑。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['wall', 'metal', 'solid'],
    draw: () => drawMetalWall(0),
  },
  {
    key: 'wall_metal_b',
    width: 32,
    height: 32,
    group: 'wall',
    description: '金属墙块第二变体：双铆钉板 + 检修口 + 散热格栅。',
    origin: [0, 0],
    footprint: [1, 1],
    tags: ['wall', 'metal', 'solid'],
    draw: () => drawMetalWall(1),
  },
] as const satisfies readonly TextureDefinition[];
