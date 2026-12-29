import Phaser from 'phaser';

import {
  assertValidM0Map,
  cssColor,
  DIRECTION_VECTORS,
  formatGridPoint,
  formatSteps,
  GAME_TITLE,
  gridToWorld,
  GRID_COLS,
  GRID_ROWS,
  M0_MAP,
  M0_PLAYER_START,
  M0_PROBE_GLOBAL,
  M0_STEP_DURATION_MS,
  PALETTE,
  tileAt,
  TILE_SIZE,
  tryMovePlayer,
} from '../config';
import type { Direction, GridPoint, M0Probe, M0Snapshot, TileCode } from '../config';
import { M0_TEXTURE_KEYS } from './BootScene';

const UI_FONT =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif';
const METRIC_FONT = '"SFMono-Regular", Menlo, Consolas, "PingFang SC", monospace';

/** 物理键位（KeyboardEvent.code）→ 方向。同时支持 WASD 与方向键，与键盘布局无关。 */
const DIRECTION_BY_CODE: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};

/** 根据格子坐标做确定性变体选择（避免同一贴图平铺的机械感）。 */
function variantIndex(col: number, row: number, count: number): number {
  return (((col * 7 + row * 13 + col * row * 3) % count) + count) % count;
}

/**
 * M0 平台启动场景：程序化方块院落 + 青色玩家方块。
 * 键盘 WASD / 方向键可在 32px 网格上逐格移动（撞墙/木箱/灌木无效），R 复位。
 * 通过 window.__SJZ_M0__.snapshot() 暴露只读状态，供 QA 做输入断言。
 */
export class M0BlockScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Image;
  private coordText!: Phaser.GameObjects.Text;

  private gridPos: GridPoint = { ...M0_PLAYER_START };
  private steps = 0;
  private moving = false;
  private lastDirection: Direction | null = null;
  private ready = false;
  /** 当前按住的物理键（用 DOM 键盘事件而非 Phaser Key 轮询，快速点按也能在同帧生效）。 */
  private readonly pressedCodes = new Set<string>();
  /** 移动补间尚未结束时按下的下一方向，补间完成后立即执行（输入缓冲一步）。 */
  private pendingDirection: Direction | null = null;

  constructor() {
    super('M0Block');
  }

  create(): void {
    assertValidM0Map(M0_MAP);
    this.assertTexturesReady();
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.buildBoard();
    this.buildHud();
    this.spawnPlayer();
    this.installProbe();
    this.ready = true;
    document.documentElement.dataset['sjzReady'] = 'true';
    this.events.once('shutdown', () => this.dispose());
  }

  update(): void {
    if (!this.ready) return;
    this.shadow.setPosition(this.player.x, this.player.y + 12);

    if (this.moving) return;
    // 优先消费输入缓冲；否则读取按住的方向键（长按连续走格）。
    const direction = this.pendingDirection ?? this.readHeldDirection();
    this.pendingDirection = null;
    if (direction !== null) this.attemptMove(direction);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.ready) return;
    if (event.code === 'KeyR') {
      event.preventDefault();
      if (!event.repeat) this.resetPlayer();
      return;
    }
    const direction = DIRECTION_BY_CODE[event.code];
    if (direction === undefined) return;
    event.preventDefault();
    this.pressedCodes.add(event.code);
    if (event.repeat) return;
    if (this.moving) {
      this.pendingDirection = direction;
      return;
    }
    this.attemptMove(direction);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedCodes.delete(event.code);
  };

  private assertTexturesReady(): void {
    const missing = M0_TEXTURE_KEYS.filter((key) => !this.textures.exists(key));
    if (missing.length > 0) {
      throw new Error(`M0 纹理缺失：${missing.join(', ')}`);
    }
  }

  private textureFor(tile: TileCode, col: number, row: number): string {
    switch (tile) {
      case '#':
        return variantIndex(col, row, 3) === 0 ? 'm0_wall_b' : 'm0_wall_a';
      case ',':
      case 'P':
        return variantIndex(col, row, 5) === 0 ? 'm0_floor_b' : 'm0_floor_a';
      case '.':
        return `m0_grass_${['a', 'b', 'c'][variantIndex(col, row, 3)] ?? 'a'}`;
      case '~':
        return 'm0_dirt';
      case 'c':
        return 'm0_crate';
      case 'b':
        return 'm0_bush';
      case '*':
        return 'm0_beacon';
    }
  }

  private buildBoard(): void {
    for (let row = 0; row < GRID_ROWS; row += 1) {
      for (let col = 0; col < GRID_COLS; col += 1) {
        const tile = tileAt(col, row);
        if (tile === null) continue;
        const x = col * TILE_SIZE + TILE_SIZE / 2;
        const y = row * TILE_SIZE + TILE_SIZE / 2;
        this.add.image(x, y, this.textureFor(tile, col, row)).setDepth(0);
        if (tile === '*') {
          const glow = this.add.image(x, y, 'm0_glow').setDepth(2).setAlpha(0.4);
          glow.setBlendMode(Phaser.BlendModes.ADD);
          this.tweens.add({
            targets: glow,
            alpha: { from: 0.35, to: 0.85 },
            duration: 1100,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut',
          });
        }
      }
    }
  }

  private buildHud(): void {
    const hud = this.add.graphics().setDepth(20);

    // 左上：品牌 + 场景名
    hud.fillStyle(PALETTE.abyss, 0.84).fillRoundedRect(10, 8, 342, 38, 6);
    hud.lineStyle(1, PALETTE.mid, 0.9).strokeRoundedRect(10, 8, 342, 38, 6);
    hud.fillStyle(PALETTE.player, 0.95).fillRect(10, 14, 3, 26);
    this.add
      .text(22, 15, 'SJZ', {
        fontFamily: METRIC_FONT,
        fontSize: '19px',
        fontStyle: 'bold',
        color: cssColor(PALETTE.player),
        letterSpacing: 2,
      })
      .setDepth(21);
    this.add
      .text(77, 18, 'M0 · 方块启动场景', {
        fontFamily: UI_FONT,
        fontSize: '15px',
        color: cssColor(PALETTE.text),
        letterSpacing: 1,
      })
      .setDepth(21);

    // 右上：实时坐标 / 步数
    hud.fillStyle(PALETTE.abyss, 0.84).fillRoundedRect(618, 8, 332, 38, 6);
    hud.lineStyle(1, PALETTE.mid, 0.9).strokeRoundedRect(618, 8, 332, 38, 6);
    hud.fillStyle(PALETTE.loot, 0.9).fillRect(946, 14, 3, 26);
    this.coordText = this.add
      .text(936, 18, '', {
        fontFamily: METRIC_FONT,
        fontSize: '14px',
        color: cssColor(PALETTE.text),
        letterSpacing: 0.5,
      })
      .setOrigin(1, 0)
      .setDepth(21);

    // 底部：操作提示
    this.add
      .text(
        GRID_COLS * TILE_SIZE * 0.5,
        GRID_ROWS * TILE_SIZE - 8,
        'WASD / 方向键 移动方块   ·   R 复位',
        {
          fontFamily: UI_FONT,
          fontSize: '13px',
          color: cssColor(PALETTE.text),
          backgroundColor: 'rgba(11, 14, 19, 0.82)',
          padding: { x: 12, y: 5 },
          letterSpacing: 1,
        },
      )
      .setOrigin(0.5, 1)
      .setDepth(21);

    this.updateHud();
  }

  private spawnPlayer(): void {
    const start = gridToWorld(this.gridPos);
    this.shadow = this.add.image(start.x, start.y + 12, 'm0_shadow').setDepth(8);
    this.player = this.add.image(start.x, start.y, 'm0_player').setDepth(10);
  }

  private readHeldDirection(): Direction | null {
    if (this.pressedCodes.has('ArrowUp') || this.pressedCodes.has('KeyW')) return 'up';
    if (this.pressedCodes.has('ArrowDown') || this.pressedCodes.has('KeyS')) return 'down';
    if (this.pressedCodes.has('ArrowLeft') || this.pressedCodes.has('KeyA')) return 'left';
    if (this.pressedCodes.has('ArrowRight') || this.pressedCodes.has('KeyD')) return 'right';
    return null;
  }

  private attemptMove(direction: Direction): void {
    const result = tryMovePlayer(this.gridPos, direction);
    this.lastDirection = direction;
    if (!result.moved) return;

    this.moving = true;
    this.gridPos = result.to;
    this.steps += 1;
    const target = gridToWorld(result.to);
    const vector = DIRECTION_VECTORS[direction];
    // 让方块朝移动方向轻微前倾 1px，再回到格子中心，强化「一格一格」的反馈。
    this.tweens.add({
      targets: this.player,
      x: target.x + vector.col,
      y: target.y + vector.row,
      duration: M0_STEP_DURATION_MS,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.player.setPosition(target.x, target.y);
        this.moving = false;
      },
    });
    this.updateHud();
  }

  private resetPlayer(): void {
    this.tweens.killTweensOf(this.player);
    this.moving = false;
    this.pressedCodes.clear();
    this.pendingDirection = null;
    this.gridPos = { ...M0_PLAYER_START };
    this.steps = 0;
    this.lastDirection = null;
    const start = gridToWorld(this.gridPos);
    this.player.setPosition(start.x, start.y).setAlpha(0.55);
    this.tweens.add({ targets: this.player, alpha: 1, duration: 180, ease: 'Quad.easeOut' });
    this.updateHud();
  }

  private updateHud(): void {
    this.coordText.setText(
      `站位 ${formatGridPoint(this.gridPos)}   ·   步数 ${formatSteps(this.steps)}`,
    );
  }

  private snapshot(): M0Snapshot {
    return {
      ready: this.ready,
      scene: 'M0Block',
      tileSize: TILE_SIZE,
      cols: GRID_COLS,
      rows: GRID_ROWS,
      start: { ...M0_PLAYER_START },
      player: {
        col: this.gridPos.col,
        row: this.gridPos.row,
        x: this.player.x,
        y: this.player.y,
        steps: this.steps,
        lastDirection: this.lastDirection,
        moving: this.moving,
      },
    };
  }

  private installProbe(): void {
    const probe: M0Probe = { version: 1, snapshot: () => this.snapshot() };
    window[M0_PROBE_GLOBAL] = probe;
  }

  private dispose(): void {
    this.ready = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.pressedCodes.clear();
    this.pendingDirection = null;
    delete window.__SJZ_M0__;
  }
}

/** 页面标题常量在此引用一次，保证与 index.html 的可见文案约定一致。 */
export const M0_PAGE_TITLE = GAME_TITLE;
