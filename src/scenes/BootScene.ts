import Phaser from 'phaser';

import { PALETTE, TILE_SIZE } from '../config';

/**
 * M0 纹理工厂：全部画面用 Phaser Graphics 在运行时程序生成（32px 方块），
 * 不加载任何外部图片 / 字体 / 音频。生成后写入 TextureManager（只生成一次）。
 */

type Painter = (g: Phaser.GameObjects.Graphics) => void;

/** 确定性伪随机（同一 seed 每次构建出同一张纹理，便于截图比对）。 */
function createRng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick(tones: readonly number[], rand: () => number): number {
  return tones[Math.floor(rand() * tones.length)] ?? PALETTE.ground;
}

/** 在 4px 的粗像素格里随机铺色，产生「方块颗粒」质感。 */
function speckle(
  g: Phaser.GameObjects.Graphics,
  rand: () => number,
  tones: readonly number[],
  count: number,
  alpha: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const x = Math.floor(rand() * 8) * 4;
    const y = Math.floor(rand() * 8) * 4;
    g.fillStyle(pick(tones, rand), alpha).fillRect(x, y, 4, 4);
  }
}

/** 左上受光、右下压暗的方块倒角（所有图块共享的光照约定）。 */
function bevel(g: Phaser.GameObjects.Graphics, light: number, dark: number): void {
  g.fillStyle(light, 0.55).fillRect(0, 0, TILE_SIZE, 2).fillRect(0, 0, 2, TILE_SIZE);
  g.fillStyle(dark, 0.4)
    .fillRect(0, TILE_SIZE - 2, TILE_SIZE, 2)
    .fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
}

function paintGrass(g: Phaser.GameObjects.Graphics, seed: number): void {
  const rand = createRng(seed);
  g.fillStyle(0x22362e).fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  speckle(g, rand, [0x1b2d25, 0x294237, 0x2f4c3c, 0x1f342b, 0x253c32], 18, 0.8);
  // 草叶：竖向 2×4 的亮色短笔触
  for (let i = 0; i < 7; i += 1) {
    const x = Math.floor(rand() * 15) * 2;
    const y = Math.floor(rand() * 7) * 4 + 2;
    g.fillStyle(0x40644e, 0.75).fillRect(x, y, 2, 4);
  }
  for (let i = 0; i < 4; i += 1) {
    const x = Math.floor(rand() * 15) * 2;
    const y = Math.floor(rand() * 7) * 4 + 2;
    g.fillStyle(0x15241e, 0.65).fillRect(x, y, 2, 4);
  }
  bevel(g, 0x4f7a62, PALETTE.abyss);
}

function paintDirt(g: Phaser.GameObjects.Graphics, seed: number): void {
  const rand = createRng(seed);
  g.fillStyle(0x403528).fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  speckle(g, rand, [0x352b20, 0x4c3f2f, 0x554635, 0x3a2f23], 22, 0.85);
  for (let i = 0; i < 4; i += 1) {
    const x = Math.floor(rand() * 7) * 4 + 1;
    const y = Math.floor(rand() * 7) * 4 + 1;
    g.fillStyle(0x7a684c, 0.8).fillRect(x, y, 3, 2);
    g.fillStyle(0x1f1811, 0.7).fillRect(x, y + 2, 3, 1);
  }
  bevel(g, 0x6b5b44, PALETTE.abyss);
}

function paintFloor(g: Phaser.GameObjects.Graphics, seed: number, cracked: boolean): void {
  const rand = createRng(seed);
  g.fillStyle(0x28323f).fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  speckle(g, rand, [0x2d3846, 0x252e3a, 0x31404f, 0x232c37], 16, 0.9);
  // 石板缝：右下 2px 深缝 + 左上 1px 受光边
  g.fillStyle(0x151c25)
    .fillRect(0, TILE_SIZE - 2, TILE_SIZE, 2)
    .fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
  g.fillStyle(0x3c4a5c, 0.7)
    .fillRect(0, 0, TILE_SIZE, 1)
    .fillRect(0, 0, 1, TILE_SIZE)
    .fillRect(2, 2, TILE_SIZE - 4, 1);
  // 内部小凹槽 / 磨痕
  g.fillStyle(0x1c2530, 0.7).fillRect(5, 6, 8, 2).fillRect(19, 19, 7, 2);
  g.fillStyle(0x3a4758, 0.55).fillRect(5, 8, 8, 1).fillRect(19, 21, 7, 1);
  if (cracked) {
    g.fillStyle(0x141a22, 0.9)
      .fillRect(20, 6, 2, 5)
      .fillRect(18, 11, 4, 2)
      .fillRect(16, 13, 3, 2)
      .fillRect(14, 15, 3, 4)
      .fillRect(12, 18, 3, 2);
    g.fillStyle(0x526278, 0.5).fillRect(22, 6, 1, 5).fillRect(19, 11, 1, 2);
  }
}

function paintWall(g: Phaser.GameObjects.Graphics, seed: number): void {
  const rand = createRng(seed);
  // 外轮廓（深色描边）
  g.fillStyle(PALETTE.abyss).fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  // 顶面
  g.fillStyle(0x3a4759).fillRect(2, 2, 28, 22);
  g.fillStyle(0x344153).fillRect(6, 8, 18, 4);
  speckle(g, rand, [0x3f4d61, 0x354254, 0x45546a, 0x303c4d], 14, 0.75);
  // 左上高光 / 右下阴影
  g.fillStyle(0x6d7d95, 0.9).fillRect(2, 2, 28, 2).fillRect(2, 2, 2, 22);
  g.fillStyle(0x54647b, 0.85).fillRect(4, 4, 3, 3);
  g.fillStyle(0x1b2430, 0.8).fillRect(28, 2, 2, 23);
  // 砖缝
  g.fillStyle(0x1a222d).fillRect(4, 12, 26, 2);
  g.fillStyle(0x5a6a82, 0.55).fillRect(4, 14, 24, 1);
  g.fillStyle(0x1a222d).fillRect(14, 4, 2, 8);
  g.fillStyle(0x1a222d).fillRect(8, 15, 2, 8).fillRect(22, 15, 2, 8);
  // 正面（2.5D 立方体下沿）
  g.fillStyle(0x252f3d).fillRect(2, 24, 28, 5);
  g.fillStyle(0x161d27).fillRect(2, 28, 28, 2);
  g.fillStyle(0x0b0e13).fillRect(0, 30, 32, 2);
  // 磨损亮点
  g.fillStyle(0x93a3ba, 0.8).fillRect(5, 5, 2, 2).fillRect(26, 11, 2, 2);
}

function paintCrate(g: Phaser.GameObjects.Graphics): void {
  // 描边 + 木箱体
  g.fillStyle(0x120d08).fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  g.fillStyle(0x4d3520).fillRect(2, 2, 28, 28);
  g.fillStyle(0x68492a).fillRect(3, 3, 26, 25);
  // 顶面高光 / 底部阴影
  g.fillStyle(0xa47b47).fillRect(3, 3, 26, 2).fillRect(3, 3, 2, 25);
  g.fillStyle(0x36241a).fillRect(3, 27, 26, 2).fillRect(27, 3, 2, 25);
  // 木板缝
  g.fillStyle(0x3a2918).fillRect(4, 9, 24, 2).fillRect(4, 19, 24, 2);
  g.fillStyle(0x8a6538, 0.7).fillRect(4, 11, 24, 1).fillRect(4, 21, 24, 1);
  // 对角木条（阶梯像素）
  for (let i = 0; i < 9; i += 1) {
    g.fillStyle(0x7c5a33).fillRect(6 + i * 2, 6 + i * 2, 2, 2);
    g.fillStyle(0xb18b55, 0.65).fillRect(6 + i * 2, 6 + i * 2, 2, 1);
  }
  // 金属护角
  g.fillStyle(0xd2ab63).fillRect(3, 3, 5, 2).fillRect(3, 3, 2, 5);
  g.fillStyle(0xd2ab63).fillRect(24, 3, 5, 2).fillRect(27, 3, 2, 5);
  g.fillStyle(0xc39a50).fillRect(3, 27, 5, 2).fillRect(3, 24, 2, 5);
  g.fillStyle(0x8b6c36).fillRect(24, 27, 5, 2).fillRect(27, 24, 2, 5);
  // 锁扣
  g.fillStyle(0xe8c778).fillRect(14, 14, 4, 4);
  g.fillStyle(0x2a1a0d).fillRect(15, 15, 2, 2);
}

function paintBush(g: Phaser.GameObjects.Graphics, seed: number): void {
  const rand = createRng(seed);
  // 深色轮廓（阶梯状团块）
  g.fillStyle(0x0b1411).fillRect(5, 3, 22, 26).fillRect(3, 6, 26, 20).fillRect(8, 1, 16, 30);
  // 叶团
  g.fillStyle(0x1c3329).fillRect(6, 4, 20, 24).fillRect(4, 7, 24, 18);
  g.fillStyle(0x27463a).fillRect(8, 6, 14, 12).fillRect(6, 10, 10, 8);
  g.fillStyle(0x32590f & 0xffffff).fillRect(10, 6, 8, 6);
  g.fillStyle(0x35604a).fillRect(8, 7, 6, 4).fillRect(11, 5, 4, 3);
  g.fillStyle(0x4b7d63, 0.9).fillRect(9, 7, 2, 2).fillRect(12, 5, 2, 2).fillRect(6, 11, 2, 2);
  // 阴影叶
  g.fillStyle(0x122219, 0.9).fillRect(18, 20, 8, 6).fillRect(24, 14, 4, 8).fillRect(14, 24, 6, 2);
  g.fillStyle(0x1f3a2d, 0.9).fillRect(16, 16, 6, 4).fillRect(20, 8, 4, 4);
  // 少量红果点缀
  for (let i = 0; i < 3; i += 1) {
    const x = 7 + Math.floor(rand() * 16);
    const y = 8 + Math.floor(rand() * 14);
    g.fillStyle(0xc9544b).fillRect(x, y, 2, 2);
    g.fillStyle(0xf2a99f, 0.8).fillRect(x, y, 1, 1);
  }
}

function paintBeacon(g: Phaser.GameObjects.Graphics): void {
  // 石板底
  g.fillStyle(0x232c37).fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  g.fillStyle(0x161d26).fillRect(0, 30, 32, 2).fillRect(30, 0, 2, 32);
  // 金色框线（内嵌 3px）
  g.fillStyle(0x9b6a17).fillRect(4, 4, 24, 24);
  g.fillStyle(0xf2b233).fillRect(5, 5, 22, 22);
  g.fillStyle(0x232c37).fillRect(7, 7, 18, 18);
  // 中心菱形信标
  g.fillStyle(0xb47a19).fillRect(13, 9, 6, 14).fillRect(9, 13, 14, 6);
  g.fillStyle(0xf2b233).fillRect(13, 11, 6, 10).fillRect(11, 13, 10, 6);
  g.fillStyle(0xffe4a0).fillRect(14, 13, 4, 6).fillRect(13, 14, 6, 4);
  g.fillStyle(0xfffbef).fillRect(15, 15, 2, 2);
  // 四角小铆钉
  g.fillStyle(0xe6e9ef, 0.8).fillRect(2, 2, 2, 2).fillRect(28, 2, 2, 2);
  g.fillStyle(0x7e8ca0, 0.8).fillRect(2, 28, 2, 2).fillRect(28, 28, 2, 2);
}

function paintPlayer(g: Phaser.GameObjects.Graphics): void {
  // 深色描边 + 方块身体（原创方块操作员：青色头盔 / 护目镜）
  g.fillStyle(0x051d27).fillRect(1, 1, 30, 30);
  g.fillStyle(PALETTE.player).fillRect(3, 3, 26, 26);
  // 左上高光
  g.fillStyle(0x9ce9ff).fillRect(3, 3, 26, 3).fillRect(3, 3, 3, 26);
  g.fillStyle(0xd6f8ff).fillRect(4, 4, 6, 2).fillRect(4, 4, 2, 6);
  // 右下暗面
  g.fillStyle(0x1689ba).fillRect(3, 26, 26, 3).fillRect(26, 3, 3, 26);
  g.fillStyle(0x0d6c95).fillRect(26, 26, 3, 3);
  // 顶部面甲
  g.fillStyle(0x1b9fd0).fillRect(7, 8, 18, 15);
  g.fillStyle(0x0a2b38).fillRect(8, 10, 16, 7);
  // 护目镜光标
  g.fillStyle(0xe8fdff).fillRect(10, 11, 5, 4).fillRect(18, 11, 5, 4);
  g.fillStyle(0x7fe0ff).fillRect(10, 14, 5, 1).fillRect(18, 14, 5, 1);
  // 呼吸口 / 指示灯
  g.fillStyle(0x0c5a78).fillRect(11, 19, 10, 2);
  g.fillStyle(PALETTE.loot).fillRect(11, 19, 2, 2);
  g.fillStyle(0xf2b233).fillRect(14, 19, 2, 2);
  g.fillStyle(PALETTE.heal).fillRect(17, 19, 2, 2);
  // 底部小高光
  g.fillStyle(0x6fdcff, 0.85).fillRect(6, 22, 2, 2).fillRect(24, 6, 2, 2);
}

function paintShadow(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0x000000, 0.42).fillEllipse(15, 7, 26, 9);
  g.fillStyle(0x000000, 0.25).fillEllipse(15, 7, 30, 12);
}

function paintGlow(g: Phaser.GameObjects.Graphics): void {
  for (let radius = 46; radius > 6; radius -= 5) {
    g.fillStyle(0xf2b233, 0.05).fillCircle(48, 48, radius);
  }
  g.fillStyle(0xffe9b0, 0.08).fillCircle(48, 48, 14);
}

/** 所有 M0 纹理 key（QA 可用于检查纹理是否注册；不依赖 Phaser）。 */
export const M0_TEXTURE_KEYS = [
  'm0_grass_a',
  'm0_grass_b',
  'm0_grass_c',
  'm0_dirt',
  'm0_floor_a',
  'm0_floor_b',
  'm0_wall_a',
  'm0_wall_b',
  'm0_crate',
  'm0_bush',
  'm0_beacon',
  'm0_player',
  'm0_shadow',
  'm0_glow',
] as const;

export type M0TextureKey = (typeof M0_TEXTURE_KEYS)[number];

/**
 * BootScene：为 M0 生成全部程序化纹理，随后切换到主场景。
 * 不发起任何 loader 请求，因此 file:// 单文件下也不会产生网络访问。
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    this.bakeTextures();
    this.scene.start('M0Block');
  }

  private bakeTextures(): void {
    const bake = (key: string, width: number, height: number, painter: Painter): void => {
      if (this.textures.exists(key)) return;
      const graphics = this.make.graphics({ x: 0, y: 0 }, false);
      painter(graphics);
      graphics.generateTexture(key, width, height);
      graphics.destroy();
    };

    bake('m0_grass_a', TILE_SIZE, TILE_SIZE, (g) => paintGrass(g, 11));
    bake('m0_grass_b', TILE_SIZE, TILE_SIZE, (g) => paintGrass(g, 29));
    bake('m0_grass_c', TILE_SIZE, TILE_SIZE, (g) => paintGrass(g, 47));
    bake('m0_dirt', TILE_SIZE, TILE_SIZE, (g) => paintDirt(g, 23));
    bake('m0_floor_a', TILE_SIZE, TILE_SIZE, (g) => paintFloor(g, 5, false));
    bake('m0_floor_b', TILE_SIZE, TILE_SIZE, (g) => paintFloor(g, 17, true));
    bake('m0_wall_a', TILE_SIZE, TILE_SIZE, (g) => paintWall(g, 3));
    bake('m0_wall_b', TILE_SIZE, TILE_SIZE, (g) => paintWall(g, 41));
    bake('m0_crate', TILE_SIZE, TILE_SIZE, paintCrate);
    bake('m0_bush', TILE_SIZE, TILE_SIZE, (g) => paintBush(g, 13));
    bake('m0_beacon', TILE_SIZE, TILE_SIZE, paintBeacon);
    bake('m0_player', TILE_SIZE, TILE_SIZE, paintPlayer);
    bake('m0_shadow', 30, 14, paintShadow);
    bake('m0_glow', 96, 96, paintGlow);
  }
}
