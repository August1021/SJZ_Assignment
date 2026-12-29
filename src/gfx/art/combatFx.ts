/**
 * Combat feedback textures: crosshair, muzzle flashes, tracers, bullet holes,
 * shell casings and impact sparks. All FX are transparent-background, crisp on
 * 1px edges and authored as small hand-tuned pixel patterns at 16×16 / 24×24 /
 * 8×8 (the documented FX exceptions to the 32px world grid).
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import type { PaletteName } from '../palette.ts';
import type { TextureDefinition } from '../types.ts';

// ─────────────────────────────────────────────────────────────────────────────
// Pattern helper
// ─────────────────────────────────────────────────────────────────────────────

const GLYPHS: Readonly<Record<string, PaletteName>> = {
  w: 'white',
  h: 'highlight',
  g: 'gold',
  o: 'ochre',
  b: 'bark',
  d: 'danger',
  c: 'cyan',
  m: 'mid',
  a: 'wall',
  k: 'abyss',
  G: 'green',
  p: 'purple',
};

function pattern(rows: readonly string[]): PixelBuffer {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (width === 0 || height === 0) throw new Error('Empty pixel pattern');
  const buf = new PixelBuffer(width, height);
  for (let y = 0; y < height; y += 1) {
    const row = rows[y] ?? '';
    if (row.length !== width) {
      throw new Error(`Pattern row ${y} has length ${row.length}, expected ${width}`);
    }
    for (let x = 0; x < width; x += 1) {
      const ch = row[x] ?? '.';
      if (ch === '.') continue;
      const color = GLYPHS[ch];
      if (color === undefined) throw new Error(`Unknown pattern glyph "${ch}" at ${x},${y}`);
      buf.set(x, y, color);
    }
  }
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Crosshair — 24×24, origin 0.5/0.5
// ─────────────────────────────────────────────────────────────────────────────

export function drawCrosshair(): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  // 4 arms: dark 4px-thick bed + 2px white core, 4px centre gap.
  const armH = (x: number, w: number): void => {
    buf.fillRect(x, 10, w, 4, 'abyss');
    buf.fillRect(x, 11, w, 2, 'white');
    buf.set(x, 11, 'highlight');
  };
  const armV = (y: number, h: number): void => {
    buf.fillRect(10, y, 4, h, 'abyss');
    buf.fillRect(11, y, 2, h, 'white');
    buf.set(11, y, 'highlight');
  };
  armH(1, 9);
  armH(14, 9);
  armV(1, 9);
  armV(14, 9);
  // tiny corner dots to widen the silhouette at a glance
  for (const [x, y] of [
    [6, 6],
    [17, 6],
    [6, 17],
    [17, 17],
  ] as const) {
    buf.set(x, y, 'white');
    buf.set(x + 1, y + 1, 'abyss');
  }
  return buf;
}

export function drawCrosshairHit(): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  // four diagonal red ticks radiating from the 4px central gap
  const dirs: readonly (readonly [dx: number, dy: number])[] = [
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [dx, dy] of dirs) {
    for (let i = 0; i < 4; i += 1) {
      const x = 12 + dx * (4 + i) - (dx < 0 ? 1 : 0);
      const y = 12 + dy * (4 + i) - (dy < 0 ? 1 : 0);
      buf.fillRect(x, y, 2, 2, 'abyss');
    }
    for (let i = 0; i < 3; i += 1) {
      const x = 12 + dx * (4 + i) - (dx < 0 ? 1 : 0);
      const y = 12 + dy * (4 + i) - (dy < 0 ? 1 : 0);
      buf.fillRect(x, y, 2, 2, 'danger');
    }
    const x = 12 + dx * 4 - (dx < 0 ? 1 : 0);
    const y = 12 + dy * 4 - (dy < 0 ? 1 : 0);
    buf.fillRect(x, y, 2, 2, 'white');
  }
  // crisp centre dot
  buf.fillRect(11, 11, 2, 2, 'white');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Muzzle flash — 16×16, 4 frames (origin 0.5/0.5, rotate to aim)
// ─────────────────────────────────────────────────────────────────────────────

export const MUZZLE_FLASH_FRAMES: readonly (readonly string[])[] = [
  [
    '................',
    '................',
    '.......gg.......',
    '.......gg.......',
    '......gwwg......',
    '......gwwg......',
    '...gg.gwwg.gg...',
    '...gggwwwwggg...',
    '...gggwwwwggg...',
    '...gg.gwwg.gg...',
    '......gwwg......',
    '......gwwg......',
    '.......gg.......',
    '.......gg.......',
    '................',
    '................',
  ],
  [
    '................',
    '.......oo.......',
    '......oggo......',
    '......oggo......',
    '..o...owgo...o..',
    '.ogo..owgo..ogo.',
    '..oggoowwooggo..',
    '...oggwwwwggo...',
    '...gwwwwwwwwg...',
    '...oggwwwwggo...',
    '..oggoowwooggo..',
    '.ogo..owgo..ogo.',
    '..o...owgo...o..',
    '......oggo......',
    '......oggo......',
    '.......oo.......',
  ],
  [
    '................',
    '.o............o.',
    'ogo..........ogo',
    '.ogo...gg...ogo.',
    '..ogo..gg..ogo..',
    '...ogg.gg.ggo...',
    '....oggggggo....',
    '..gggwwwwwwggg..',
    '..gwwwwwwwwwwg..',
    '..gggwwwwwwggg..',
    '....oggggggo....',
    '...ogg.gg.ggo...',
    '..ogo..gg..ogo..',
    '.ogo...gg...ogo.',
    'ogo..........ogo',
    '.o............o.',
  ],
  [
    '................',
    '................',
    '....o......o....',
    '...ogo....ogo...',
    '..o..og..go..o..',
    '.....oggggo.....',
    '....ogwwwwgo....',
    '..o.ogw..wgo.o..',
    '..o.ogw..wgo.o..',
    '....ogwwwwgo....',
    '.....oggggo.....',
    '..o..og..go..o..',
    '...ogo....ogo...',
    '....o......o....',
    '................',
    '................',
  ],
];

export function drawMuzzleFlash(frame: 0 | 1 | 2 | 3): PixelBuffer {
  const rows = MUZZLE_FLASH_FRAMES[frame];
  if (rows === undefined) throw new RangeError(`No muzzle flash frame ${frame}`);
  return pattern(rows);
}

// ─────────────────────────────────────────────────────────────────────────────
// Bullets / holes / casing / impact sparks
// ─────────────────────────────────────────────────────────────────────────────

export function drawBulletPlayer(): PixelBuffer {
  return pattern([
    '........',
    '...cc...',
    '..cwwc..',
    '.cwwwwc.',
    '.cwwwwc.',
    '..cwwc..',
    '...cc...',
    '........',
  ]);
}

export function drawBulletEnemy(): PixelBuffer {
  return pattern([
    '........',
    '...dd...',
    '..dggd..',
    '.dgwwgd.',
    '.dgwwgd.',
    '..dggd..',
    '...dd...',
    '........',
  ]);
}

const BULLET_HOLE_PATTERNS: readonly (readonly string[])[] = [
  ['..hh....', '.hkkw...', 'hkkkkw..', 'hkkkkg..', '.wkkgg..', '..wwg...', '...g....', '........'],
  ['........', '..hhh...', '.hkkkw..', '.hkkkkw.', '..wkkwg.', '...wwg..', '....g...', '........'],
  ['...h....', '..hkkw..', '.hkkkkg.', '.hkkkkw.', '..wkkwg.', '...ww...', '..g.....', '........'],
];

export function drawBulletHole(variant: 0 | 1 | 2): PixelBuffer {
  const rows = BULLET_HOLE_PATTERNS[variant];
  if (rows === undefined) throw new RangeError(`No bullet hole variant ${variant}`);
  return pattern(rows);
}

export function drawShellCasing(): PixelBuffer {
  return pattern(['.og.', 'owgo', 'oggo', '.oo.']);
}

const HIT_SPARK_PATTERNS: readonly (readonly string[])[] = [
  [
    '................',
    '.......hh.......',
    '......hwwh......',
    '......hwwh......',
    '...g..hwwh..g...',
    '...gg.hwwh.gg...',
    '....ghwwwwhg....',
    '....hwwwwwwh....',
    '....hwwwwwwh....',
    '....ghwwwwhg....',
    '...gg.hwwh.gg...',
    '...g..hwwh..g...',
    '......hwwh......',
    '......hwwh......',
    '.......hh.......',
    '................',
  ],
  [
    '................',
    '................',
    '.......gg.......',
    '......gwwg......',
    '...g..gwwg..g...',
    '....g.gwwg.g....',
    '.....ggwwgg.....',
    '..gggwwwwwwggg..',
    '..gggwwwwwwggg..',
    '.....ggwwgg.....',
    '....g.gwwg.g....',
    '...g..gwwg..g...',
    '......gwwg......',
    '.......gg.......',
    '................',
    '................',
  ],
  [
    '................',
    '................',
    '....g......g....',
    '.....g....g.....',
    '..g...g..g...g..',
    '...g...gg...g...',
    '....g.gwwg.g....',
    '.....gwwwwg.....',
    '.....gwwwwg.....',
    '....g.gwwg.g....',
    '...g...gg...g...',
    '..g...g..g...g..',
    '.....g....g.....',
    '....g......g....',
    '................',
    '................',
  ],
];

export function drawHitSpark(frame: 0 | 1 | 2): PixelBuffer {
  const rows = HIT_SPARK_PATTERNS[frame];
  if (rows === undefined) throw new RangeError(`No hit spark frame ${frame}`);
  return pattern(rows);
}

/** Soft elliptical blob shadow for dynamic objects without a baked shadow. */
export function drawFxShadow(): PixelBuffer {
  const buf = new PixelBuffer(32, 16);
  buf.fillEllipse(16, 8, 14, 6, 'abyss', 0.42);
  buf.fillEllipse(16, 8, 10, 3.6, 'abyss', 0.3);
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Registry
// ─────────────────────────────────────────────────────────────────────────────

export const COMBAT_FX_TEXTURES = [
  {
    key: 'crosshair',
    width: 24,
    height: 24,
    group: 'fx',
    description: '准星：24×24，白色双臂 + 深色描边 + 4px 中心空隙，原点居中。',
    origin: [0.5, 0.5],
    tags: ['fx', 'ui', 'crosshair'],
    draw: drawCrosshair,
  },
  {
    key: 'crosshair_hit',
    width: 24,
    height: 24,
    group: 'fx',
    description: '命中反馈准星：红色对角 X 刻度 + 白色中心点，短时覆盖在准星上。',
    origin: [0.5, 0.5],
    tags: ['fx', 'ui', 'crosshair', 'hit'],
    draw: drawCrosshairHit,
  },
  {
    key: 'muzzle_flash_1',
    width: 16,
    height: 16,
    group: 'fx',
    description: '枪口火光第 1 帧：紧凑四向星芒（白芯 + 金边）。',
    origin: [0.5, 0.5],
    tags: ['fx', 'muzzle', 'frame_1'],
    draw: () => drawMuzzleFlash(0),
  },
  {
    key: 'muzzle_flash_2',
    width: 16,
    height: 16,
    group: 'fx',
    description: '枪口火光第 2 帧：最大爆闪，八向火星。',
    origin: [0.5, 0.5],
    tags: ['fx', 'muzzle', 'frame_2'],
    draw: () => drawMuzzleFlash(1),
  },
  {
    key: 'muzzle_flash_3',
    width: 16,
    height: 16,
    group: 'fx',
    description: '枪口火光第 3 帧：两侧翼状扩张爆闪。',
    origin: [0.5, 0.5],
    tags: ['fx', 'muzzle', 'frame_3'],
    draw: () => drawMuzzleFlash(2),
  },
  {
    key: 'muzzle_flash_4',
    width: 16,
    height: 16,
    group: 'fx',
    description: '枪口火光第 4 帧：消散余烬。',
    origin: [0.5, 0.5],
    tags: ['fx', 'muzzle', 'frame_4'],
    draw: () => drawMuzzleFlash(3),
  },
  {
    key: 'bullet_player',
    width: 8,
    height: 8,
    group: 'fx',
    description: '玩家子弹曳光：青色光晕 + 白芯菱形，8×8 居中。',
    origin: [0.5, 0.5],
    tags: ['fx', 'bullet', 'player', 'projectile'],
    draw: drawBulletPlayer,
  },
  {
    key: 'bullet_enemy',
    width: 8,
    height: 8,
    group: 'fx',
    description: '敌方子弹曳光：危险红边 + 金色内层 + 白芯，与玩家弹形同色异。',
    origin: [0.5, 0.5],
    tags: ['fx', 'bullet', 'enemy', 'projectile'],
    draw: drawBulletEnemy,
  },
  {
    key: 'bullet_hole_1',
    width: 8,
    height: 8,
    group: 'fx',
    description: '弹孔变体 1：深色孔洞 + 冷灰崩边 + 裂纹。',
    origin: [0.5, 0.5],
    tags: ['fx', 'decal', 'bullet_hole'],
    draw: () => drawBulletHole(0),
  },
  {
    key: 'bullet_hole_2',
    width: 8,
    height: 8,
    group: 'fx',
    description: '弹孔变体 2：另一种崩边形状。',
    origin: [0.5, 0.5],
    tags: ['fx', 'decal', 'bullet_hole'],
    draw: () => drawBulletHole(1),
  },
  {
    key: 'bullet_hole_3',
    width: 8,
    height: 8,
    group: 'fx',
    description: '弹孔变体 3：带较长裂纹的弹孔。',
    origin: [0.5, 0.5],
    tags: ['fx', 'decal', 'bullet_hole'],
    draw: () => drawBulletHole(2),
  },
  {
    key: 'shell_casing',
    width: 4,
    height: 4,
    group: 'fx',
    description: '黄铜弹壳：4×4，金色 + 赭色阴影 + 白高光点。',
    origin: [0.5, 0.5],
    tags: ['fx', 'decal', 'casing'],
    draw: drawShellCasing,
  },
  {
    key: 'hit_spark_1',
    width: 16,
    height: 16,
    group: 'fx',
    description: '命中火花第 1 帧：白芯四向星。',
    origin: [0.5, 0.5],
    tags: ['fx', 'impact', 'frame_1'],
    draw: () => drawHitSpark(0),
  },
  {
    key: 'hit_spark_2',
    width: 16,
    height: 16,
    group: 'fx',
    description: '命中火花第 2 帧：金白扩散。',
    origin: [0.5, 0.5],
    tags: ['fx', 'impact', 'frame_2'],
    draw: () => drawHitSpark(1),
  },
  {
    key: 'hit_spark_3',
    width: 16,
    height: 16,
    group: 'fx',
    description: '命中火花第 3 帧：散落余烬。',
    origin: [0.5, 0.5],
    tags: ['fx', 'impact', 'frame_3'],
    draw: () => drawHitSpark(2),
  },
  {
    key: 'fx_shadow',
    width: 32,
    height: 16,
    group: 'fx',
    description: '通用软阴影（32×16 半透明椭圆，alpha 叠加），给不烘焙阴影的对象用。',
    origin: [0.5, 0.5],
    tags: ['fx', 'shadow'],
    draw: drawFxShadow,
  },
] as const satisfies readonly TextureDefinition[];
