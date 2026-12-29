import Phaser from 'phaser';

import { PALETTE } from '../config';
import {
  BASE_BEACON,
  BASE_CAPTION,
  BASE_HEIGHT,
  BASE_WIDTH,
  paintBaseBackdrop,
} from '../render/baseBackdrop';
import { resolveTextureSource } from '../render/textureSource';

const BASE_TEXTURE_KEY = 'sjz_base_backdrop';
const MONO_FONT = '"SFMono-Regular", Menlo, Consolas, "PingFang SC", monospace';

/**
 * BaseScene（key `'Base'`）— 基地/营地的静态方块背景。
 *
 * DOM 的整备/商店界面会覆盖在 canvas 之上；这一层负责在过渡和半透明
 * 面板后仍然提供一张完整的 SJZ 前进营地画面（金属围墙、石砌广场、补给
 * 箱堆、工具柜与中央撤离信标），唯一动画是中央信标的呼吸光晕。
 *
 * - 无输入、不读存档、不碰模拟状态。
 * - 960×640 背景一次性烘焙到一个 CanvasTexture，场景重启时安全重建。
 * - shutdown 时销毁自己创建的显示对象和私有纹理。
 */
export class BaseScene extends Phaser.Scene {
  private backdrop: Phaser.GameObjects.Image | null = null;
  private beacon: Phaser.GameObjects.Image | null = null;
  private glow: Phaser.GameObjects.Graphics | null = null;
  private labels: Phaser.GameObjects.Text[] = [];
  private ownsTexture = false;

  constructor() {
    super('Base');
  }

  create(): void {
    this.backdrop = null;
    this.beacon = null;
    this.glow = null;
    this.labels = [];
    this.ownsTexture = false;

    // App uses `game.scene.start(...)` (SceneManager), which does not stop the
    // outgoing scene by itself — stop a lingering Raid scene when Base opens so
    // its timers/input/sprites are disposed and it cannot draw over the base.
    if (this.scene.isActive('Raid')) this.scene.stop('Raid');

    this.cameras.main.setBackgroundColor(PALETTE.abyss);
    this.cameras.main.setZoom(1);

    this.ensureBackdropTexture();

    this.backdrop = this.add.image(0, 0, BASE_TEXTURE_KEY).setOrigin(0, 0).setDepth(0);

    // Breathing beacon glow (the only animated element; drawn with one Graphics).
    this.glow = this.add.graphics().setDepth(1);
    this.beacon = this.add.image(BASE_BEACON.x, BASE_BEACON.y, 'extract_beacon').setDepth(2);
    this.beacon.setScale(1.15);

    const caption = this.add
      .text(20, BASE_HEIGHT - 30, BASE_CAPTION, {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: '#8a96a8',
      })
      .setAlpha(0.72)
      .setDepth(10);
    const hint = this.add
      .text(BASE_WIDTH - 20, BASE_HEIGHT - 30, '营地安全区 · 待命中', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: '#8a96a8',
      })
      .setOrigin(1, 0)
      .setAlpha(0.55)
      .setDepth(10);
    this.labels = [caption, hint];

    this.events.once('shutdown', this.handleShutdown, this);
  }

  update(time: number, _delta: number): void {
    if (this.glow === null || this.beacon === null) return;
    const pulse = 0.5 + 0.5 * Math.sin(time / 430);
    const g = this.glow;
    g.clear();
    g.fillStyle(PALETTE.loot, 0.03 + 0.035 * pulse);
    g.fillCircle(BASE_BEACON.x, BASE_BEACON.y, 76 + pulse * 10);
    g.fillStyle(PALETTE.loot, 0.06 + 0.05 * pulse);
    g.fillCircle(BASE_BEACON.x, BASE_BEACON.y, 38);
    g.lineStyle(1, PALETTE.loot, 0.16 + 0.2 * pulse);
    g.strokeCircle(BASE_BEACON.x, BASE_BEACON.y, 58 + pulse * 9);
    this.beacon.setAlpha(0.82 + 0.18 * pulse);
  }

  /** Build the 960×640 baked backdrop once per Base activation. */
  private ensureBackdropTexture(): void {
    if (this.textures.exists(BASE_TEXTURE_KEY)) return;
    const canvasTexture = this.textures.createCanvas(BASE_TEXTURE_KEY, BASE_WIDTH, BASE_HEIGHT);
    if (canvasTexture === null) {
      throw new Error('BaseScene: 无法创建基地背景 CanvasTexture');
    }
    const result = paintBaseBackdrop(canvasTexture.context, (key) =>
      resolveTextureSource(this.textures, key),
    );
    if (result.missing > 0) {
      this.textures.remove(BASE_TEXTURE_KEY);
      throw new Error(`BaseScene: 缺少 ${result.missing} 个 gfx 基地素材（先运行 BootScene）`);
    }
    canvasTexture.refresh();
    canvasTexture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.ownsTexture = true;
  }

  private handleShutdown(): void {
    for (const label of this.labels) label.destroy();
    this.labels = [];
    this.glow?.destroy();
    this.glow = null;
    this.beacon?.destroy();
    this.beacon = null;
    this.backdrop?.destroy();
    this.backdrop = null;
    if (this.ownsTexture && this.textures.exists(BASE_TEXTURE_KEY)) {
      this.textures.remove(BASE_TEXTURE_KEY);
    }
    this.ownsTexture = false;
  }
}
