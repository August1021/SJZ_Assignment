/**
 * Pickup / inventory icons — 32×32, transparent background, soft contact shadow.
 * Original blocky object drawings; no external art. Every icon keeps a 4-5px safe
 * margin so it can sit inside a 32px inventory slot without touching the border.
 *
 * Keys: pickup_ammo, pickup_medkit, pickup_bandage, pickup_armor,
 *       pickup_grenade, pickup_valuable, pickup_keycard, pickup_pistol,
 *       pickup_rifle, pickup_ration.
 */

import { PixelBuffer } from '../pixelBuffer.ts';
import type { TextureDefinition } from '../types.ts';
import { drawBlock, drawShadow } from './shared.ts';

// ─────────────────────────────────────────────────────────────────────────────
// Medical
// ─────────────────────────────────────────────────────────────────────────────

export function drawMedkit(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 26, 12, 3.5, 0.45);

  // chunky carry handle with a punched hole
  buf.fillRect(11, 4, 10, 7, 'abyss');
  buf.fillRect(12, 5, 8, 5, 'green');
  buf.clearRect(14, 6, 4, 3);
  buf.hline(12, 5, 8, 'leaf');

  // case body
  drawBlock(buf, 4, 10, 24, 17, 'green', { hi: 'leaf', lo: 'moss' });
  buf.hline(6, 12, 7, 'white');
  buf.set(25, 12, 'highlight');
  buf.set(6, 25, 'highlight');

  // white cross with a 1px cool shade on its lower-right
  buf.fillRect(14, 13, 4, 11, 'white');
  buf.fillRect(10, 16, 12, 4, 'white');
  buf.vline(17, 13, 11, 'highlight');
  buf.hline(10, 19, 12, 'highlight');
  buf.fillRect(14, 12, 4, 1, 'highlight');

  // gold zip latch on the top edge
  buf.fillRect(14, 10, 4, 2, 'gold');
  buf.set(14, 10, 'white');
  buf.set(17, 11, 'ochre');

  // rivets
  for (const [rx, ry] of [
    [6, 14],
    [25, 14],
    [6, 22],
    [25, 22],
  ] as const) {
    buf.set(rx, ry, ry === 14 ? 'white' : 'leaf');
  }
  return buf;
}

export function drawBandage(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 25, 12, 3.4, 0.45);

  // roll
  drawBlock(buf, 5, 9, 16, 16, 'white', { hi: 'white', lo: 'highlight' });
  // green wrap band
  buf.fillRect(10, 10, 4, 14, 'green');
  buf.vline(10, 10, 14, 'leaf');
  buf.vline(13, 10, 14, 'moss');
  buf.hline(10, 10, 4, 'leaf');
  // spiral hint at the centre
  buf.fillRect(11, 15, 2, 4, 'highlight');
  buf.set(11, 15, 'wall');
  buf.set(12, 18, 'wall');
  // shading on the white roll
  buf.hline(6, 22, 14, 'highlight');
  buf.vline(19, 11, 12, 'highlight');

  // unrolled tail to the right
  drawBlock(buf, 18, 17, 11, 6, 'white', { hi: 'white', lo: 'highlight' });
  buf.fillRect(21, 19, 2, 3, 'green');
  buf.set(21, 19, 'leaf');
  buf.set(22, 21, 'moss');
  buf.hline(19, 17, 8, 'highlight');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ammo
// ─────────────────────────────────────────────────────────────────────────────

export function drawAmmo(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 26, 12, 3.5, 0.45);

  // four brass cartridges sticking out of the opened pack
  for (let i = 0; i < 4; i += 1) {
    const bx = 7 + i * 5;
    buf.fillRect(bx, 6, 4, 7, 'abyss');
    buf.fillRect(bx + 1, 7, 2, 6, 'gold');
    buf.set(bx + 1, 7, 'white');
    buf.set(bx + 2, 7, 'ochre');
    buf.set(bx + 2, 11, 'ochre');
    buf.set(bx + 1, 5, 'white');
    buf.set(bx + 2, 5, 'white');
  }

  // steel ammo case
  drawBlock(buf, 4, 13, 24, 14, 'mid', { hi: 'highlight', lo: 'wall' });
  buf.hline(6, 15, 8, 'white');

  // label plate
  buf.fillRect(7, 17, 19, 7, 'wall');
  buf.strokeRect(7, 17, 19, 7, 'ground');
  buf.hline(8, 17, 17, 'highlight');
  // three mini bullet glyphs on the plate
  for (let i = 0; i < 3; i += 1) {
    const bx = 10 + i * 4;
    buf.fillRect(bx, 19, 2, 4, 'gold');
    buf.set(bx, 19, 'white');
    buf.set(bx + 1, 22, 'ochre');
  }
  // white tick marks
  buf.hline(23, 19, 2, 'white');
  buf.hline(22, 21, 3, 'highlight');

  // latch + corner rivets
  buf.fillRect(14, 13, 5, 2, 'gold');
  buf.set(14, 13, 'white');
  buf.set(18, 14, 'ochre');
  for (const [rx, ry] of [
    [6, 25],
    [25, 25],
  ] as const) {
    buf.set(rx, ry, 'highlight');
  }
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Armour / throwable / valuables
// ─────────────────────────────────────────────────────────────────────────────

export function drawArmor(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 26, 12, 3.2, 0.45);

  // blocky vest silhouette (polygon, still 1px hard edges)
  buf.fillPolygon(
    [
      [9, 4],
      [23, 4],
      [27, 8],
      [27, 19],
      [22, 27],
      [10, 27],
      [5, 19],
      [5, 8],
    ],
    'abyss',
  );
  buf.fillPolygon(
    [
      [10, 6],
      [22, 6],
      [25, 9],
      [25, 18],
      [21, 25],
      [11, 25],
      [7, 18],
      [7, 9],
    ],
    'mid',
  );
  // top-left catch light
  buf.fillRect(11, 6, 10, 1, 'highlight');
  buf.fillRect(7, 10, 1, 7, 'highlight');
  buf.fillRect(10, 7, 3, 1, 'white');
  // right/bottom shade
  buf.fillRect(24, 10, 1, 8, 'wall');
  buf.fillRect(12, 24, 9, 1, 'wall');
  buf.fillRect(21, 21, 1, 3, 'wall');

  // raised chest plate
  buf.fillRect(11, 10, 10, 12, 'wall');
  buf.hline(11, 10, 10, 'highlight');
  buf.vline(11, 10, 12, 'highlight');
  buf.hline(11, 21, 10, 'ground');
  buf.vline(20, 11, 10, 'ground');
  // abdominal seam
  buf.hline(13, 18, 6, 'ground');
  buf.set(14, 15, 'highlight');
  buf.set(15, 15, 'highlight');

  // cyan friendly-issue diamond crest
  buf.set(16, 12, 'cyan');
  buf.fillRect(15, 13, 3, 3, 'cyan');
  buf.set(16, 16, 'cyan');
  buf.set(15, 13, 'white');
  buf.set(16, 16, 'wall');
  buf.set(17, 15, 'wall');

  // shoulder tabs
  buf.fillRect(8, 6, 3, 2, 'mid');
  buf.set(8, 6, 'highlight');
  buf.fillRect(21, 6, 3, 2, 'mid');
  buf.set(21, 6, 'highlight');
  return buf;
}

export function drawGrenade(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 15, 27, 10, 3, 0.45);

  // body silhouette
  buf.fillPolygon(
    [
      [10, 10],
      [22, 10],
      [25, 14],
      [25, 21],
      [22, 26],
      [10, 26],
      [7, 21],
      [7, 14],
    ],
    'abyss',
  );
  buf.fillPolygon(
    [
      [11, 11],
      [21, 11],
      [23, 15],
      [23, 20],
      [21, 24],
      [11, 24],
      [9, 20],
      [9, 15],
    ],
    'mid',
  );
  // lit top-left
  buf.fillRect(11, 11, 8, 1, 'highlight');
  buf.fillRect(9, 15, 1, 5, 'highlight');
  buf.fillRect(12, 12, 3, 1, 'white');
  // shaded right/bottom
  buf.fillRect(23, 16, 1, 5, 'wall');
  buf.fillRect(12, 24, 8, 1, 'wall');

  // fragmentation grid
  for (const gy of [14, 17, 20, 23]) {
    buf.hline(10, gy, 12, 'wall');
  }
  for (const gx of [12, 16, 20]) {
    buf.vline(gx, 12, 11, 'wall');
  }
  // a couple of highlight cells
  for (const [px, py] of [
    [13, 15],
    [17, 15],
    [13, 18],
  ] as const) {
    buf.set(px, py, 'highlight');
  }

  // neck + gold fuse cap
  buf.fillRect(13, 7, 6, 5, 'abyss');
  buf.fillRect(14, 8, 4, 4, 'gold');
  buf.set(14, 8, 'white');
  buf.set(15, 8, 'ochre');
  buf.set(17, 11, 'ochre');

  // safety lever reaching right
  buf.fillRect(17, 7, 3, 2, 'gold');
  buf.set(17, 7, 'white');
  buf.fillRect(20, 7, 3, 4, 'gold');
  buf.set(20, 7, 'highlight');
  buf.set(22, 8, 'ochre');

  // pull ring (donut, upper right)
  buf.fillRect(23, 3, 6, 6, 'abyss');
  buf.fillRect(24, 4, 4, 4, 'gold');
  buf.clearRect(25, 5, 2, 2);
  buf.set(24, 4, 'white');
  buf.set(27, 7, 'ochre');
  return buf;
}

export function drawValuable(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 26, 13, 3.5, 0.45);

  // stacked gold bars
  drawBlock(buf, 4, 18, 24, 8, 'gold', { hi: 'white', lo: 'ochre' });
  drawBlock(buf, 7, 13, 18, 7, 'gold', { hi: 'white', lo: 'ochre' });
  drawBlock(buf, 10, 8, 12, 7, 'gold', { hi: 'white', lo: 'ochre' });

  // shine streaks
  buf.hline(11, 9, 5, 'white');
  buf.set(12, 10, 'white');
  buf.hline(8, 14, 6, 'white');
  buf.set(9, 15, 'white');
  buf.hline(6, 19, 6, 'white');
  buf.set(7, 20, 'white');
  buf.hline(21, 20, 5, 'ochre');
  buf.hline(21, 22, 5, 'ochre');
  buf.hline(19, 15, 5, 'ochre');
  buf.hline(18, 9, 3, 'gold');

  // small four-point sparkle
  buf.set(25, 9, 'white');
  buf.fillRect(24, 10, 3, 1, 'white');
  buf.set(25, 11, 'white');
  buf.set(25, 10, 'gold');
  buf.set(25, 8, 'gold');
  buf.set(23, 10, 'gold');
  buf.set(27, 10, 'gold');
  return buf;
}

export function drawKeycard(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 25, 11, 3, 0.42);

  // card body
  drawBlock(buf, 4, 8, 24, 17, 'white', { hi: 'white', lo: 'highlight' });
  // purple magnetic stripe header
  buf.fillRect(5, 9, 22, 5, 'purple');
  buf.hline(5, 9, 22, 'white');
  buf.set(25, 13, 'wall');
  buf.set(26, 12, 'purple');
  // text-ish rows
  buf.hline(17, 17, 8, 'highlight');
  buf.hline(17, 19, 8, 'wall');
  buf.hline(17, 21, 5, 'highlight');
  // gold chip
  buf.fillRect(7, 16, 8, 7, 'abyss');
  buf.fillRect(8, 17, 6, 5, 'gold');
  buf.set(8, 17, 'white');
  buf.set(9, 18, 'white');
  buf.hline(9, 20, 4, 'ochre');
  buf.set(13, 21, 'ochre');
  // lanyard slot
  buf.fillRect(22, 10, 3, 2, 'abyss');
  buf.set(22, 10, 'highlight');
  // small cyan access arrow
  buf.set(22, 21, 'cyan');
  buf.fillRect(23, 20, 3, 3, 'cyan');
  buf.set(24, 19, 'cyan');
  buf.set(25, 21, 'cyan');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Weapons
// ─────────────────────────────────────────────────────────────────────────────

export function drawPistol(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 17, 27, 12, 3, 0.42);

  // slide / upper
  buf.fillRect(8, 8, 22, 7, 'abyss');
  buf.fillRect(9, 9, 20, 5, 'mid');
  buf.hline(10, 9, 15, 'highlight');
  buf.hline(11, 9, 5, 'white');
  buf.hline(9, 13, 20, 'wall');
  // muzzle
  buf.fillRect(28, 10, 2, 3, 'abyss');
  buf.set(29, 11, 'highlight');
  // rear sight + serrations
  buf.fillRect(10, 7, 2, 2, 'abyss');
  buf.set(10, 7, 'highlight');
  for (const sx of [12, 14, 16]) buf.vline(sx, 11, 3, 'wall');

  // frame under the slide
  buf.fillRect(9, 15, 14, 3, 'abyss');
  buf.fillRect(10, 15, 11, 2, 'wall');
  buf.hline(10, 15, 11, 'mid');

  // slanted grip
  buf.fillPolygon(
    [
      [9, 15],
      [19, 15],
      [17, 28],
      [7, 28],
    ],
    'abyss',
  );
  buf.fillPolygon(
    [
      [10, 16],
      [18, 16],
      [15, 26],
      [9, 26],
    ],
    'wall',
  );
  buf.fillPolygon(
    [
      [11, 16],
      [14, 16],
      [11, 26],
      [9, 26],
    ],
    'mid',
  );
  // cyan grip stripe
  buf.fillRect(11, 20, 6, 2, 'cyan');
  buf.set(16, 22, 'wall');
  buf.set(15, 22, 'wall');
  // grip texture notches
  buf.set(11, 24, 'ground');
  buf.set(13, 24, 'ground');

  // trigger guard
  buf.strokeRect(18, 17, 7, 5, 'abyss');
  buf.fillRect(20, 18, 2, 3, 'wall');
  return buf;
}

export function drawRifle(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 27, 14, 3, 0.42);

  // stock
  drawBlock(buf, 2, 16, 9, 8, 'timber', { hi: 'ochre', lo: 'bark' });
  buf.hline(4, 18, 4, 'ochre');
  buf.set(4, 21, 'bark');

  // receiver
  drawBlock(buf, 10, 12, 14, 8, 'mid', { hi: 'highlight', lo: 'wall' });
  buf.hline(12, 13, 6, 'white');
  // cyan service stripe
  buf.fillRect(12, 16, 4, 2, 'cyan');
  buf.set(12, 16, 'white');

  // barrel + muzzle brake
  drawBlock(buf, 23, 13, 7, 4, 'mid', { hi: 'highlight', lo: 'wall' });
  buf.fillRect(30, 12, 2, 6, 'abyss');
  buf.set(30, 13, 'highlight');
  buf.set(30, 15, 'highlight');

  // handguard / rail
  buf.fillRect(18, 17, 8, 2, 'wall');
  buf.hline(18, 17, 8, 'highlight');
  // top rail + front sight
  buf.fillRect(14, 11, 8, 2, 'abyss');
  buf.fillRect(15, 11, 6, 1, 'highlight');
  buf.fillRect(22, 9, 2, 4, 'abyss');
  buf.set(22, 9, 'highlight');
  buf.fillRect(24, 11, 3, 2, 'wall');

  // magazine
  buf.fillPolygon(
    [
      [14, 19],
      [19, 19],
      [18, 27],
      [12, 27],
    ],
    'abyss',
  );
  buf.fillPolygon(
    [
      [15, 20],
      [18, 20],
      [17, 26],
      [13, 26],
    ],
    'wall',
  );
  buf.hline(14, 24, 3, 'mid');
  buf.set(15, 21, 'highlight');

  // pistol grip
  buf.fillPolygon(
    [
      [9, 19],
      [13, 19],
      [11, 26],
      [7, 26],
    ],
    'abyss',
  );
  buf.fillPolygon(
    [
      [10, 20],
      [12, 20],
      [10, 25],
      [8, 25],
    ],
    'wall',
  );
  buf.set(9, 21, 'highlight');

  // trigger guard
  buf.strokeRect(13, 20, 5, 4, 'abyss');
  return buf;
}

export function drawRation(): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  drawShadow(buf, 16, 26, 11, 3.2, 0.45);

  // tin can body
  drawBlock(buf, 8, 10, 16, 17, 'mid', { hi: 'highlight', lo: 'wall' });
  // top rim
  buf.fillEllipse(16, 10, 8, 3, 'abyss');
  buf.fillEllipse(16, 10, 7, 2.2, 'highlight');
  buf.fillEllipse(16, 10, 5, 1.2, 'mid');
  buf.set(12, 9, 'white');
  // ochre label band with green ration mark
  buf.fillRect(9, 15, 14, 8, 'ochre');
  buf.hline(9, 15, 14, 'white');
  buf.hline(9, 22, 14, 'timber');
  buf.fillRect(13, 17, 5, 4, 'green');
  buf.set(13, 17, 'leaf');
  buf.set(14, 18, 'white');
  buf.set(15, 19, 'white');
  // highlights / shade on the tin
  buf.vline(9, 12, 4, 'highlight');
  buf.vline(22, 14, 10, 'wall');
  buf.set(21, 24, 'wall');
  buf.hline(11, 25, 10, 'wall');
  return buf;
}

// ─────────────────────────────────────────────────────────────────────────────
// Registry
// ─────────────────────────────────────────────────────────────────────────────

export const ITEM_TEXTURES = [
  {
    key: 'pickup_medkit',
    width: 32,
    height: 32,
    group: 'item',
    description: '医疗包图标：绿色方块急救箱 + 白色十字 + 金色拉链。世界拾取与背包共用。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'medical', 'heal', 'pickup'],
    draw: drawMedkit,
  },
  {
    key: 'pickup_bandage',
    width: 32,
    height: 32,
    group: 'item',
    description: '绷带图标：白卷 + 绿色包扎带 + 拖尾。小回血量医疗品。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'medical', 'heal', 'pickup'],
    draw: drawBandage,
  },
  {
    key: 'pickup_ammo',
    width: 32,
    height: 32,
    group: 'item',
    description: '弹药图标：钢制弹药盒 + 4 发金弹 + 金色标牌。可与具体口径复用。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'ammo', 'pickup'],
    draw: drawAmmo,
  },
  {
    key: 'pickup_armor',
    width: 32,
    height: 32,
    group: 'item',
    description: '护甲图标：钢灰方块背心 + 青色菱形徽记，友好/可装备视觉。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'armor', 'equipment', 'pickup'],
    draw: drawArmor,
  },
  {
    key: 'pickup_grenade',
    width: 32,
    height: 32,
    group: 'item',
    description: '破片手雷图标：钢灰网格弹体 + 金色引信/拉环。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'throwable', 'pickup'],
    draw: drawGrenade,
  },
  {
    key: 'pickup_valuable',
    width: 32,
    height: 32,
    group: 'item',
    description: '高价值物图标：三层金条 + 白色星芒，用于战利品/价值展示。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'valuable', 'loot', 'gold'],
    draw: drawValuable,
  },
  {
    key: 'pickup_keycard',
    width: 32,
    height: 32,
    group: 'item',
    description: '门禁卡图标：白卡 + 紫色磁条 + 金芯片 + 青色箭头。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'key', 'keycard', 'special'],
    draw: drawKeycard,
  },
  {
    key: 'pickup_pistol',
    width: 32,
    height: 32,
    group: 'item',
    description: '手枪图标：侧视方块手枪（钢滑套 + 青色握把条），朝右。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'weapon', 'pistol', 'pickup'],
    draw: drawPistol,
  },
  {
    key: 'pickup_rifle',
    width: 32,
    height: 32,
    group: 'item',
    description: '步枪图标：侧视方块步枪（木托 + 钢机匣 + 长枪管），朝右。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'weapon', 'rifle', 'pickup'],
    draw: drawRifle,
  },
  {
    key: 'pickup_ration',
    width: 32,
    height: 32,
    group: 'item',
    description: '罐头口粮图标：钢罐 + 赭色标签 + 绿色配给标；可作低价值消耗品占位。',
    origin: [0.5, 0.5],
    footprint: [1, 1],
    tags: ['item', 'consumable', 'food', 'pickup'],
    draw: drawRation,
  },
] as const satisfies readonly TextureDefinition[];
