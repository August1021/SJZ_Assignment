import Phaser from 'phaser';

import { GAME_HEIGHT, GAME_TITLE, GAME_VERSION, GAME_WIDTH, PALETTE } from './config';
import { BootScene } from './scenes/BootScene';
import { M0BlockScene } from './scenes/M0BlockScene';

/**
 * Phaser 4 启动入口。
 * - 960×640 逻辑分辨率（30×20 个 32px 方块），Scale.FIT 自适应窗口。
 * - pixelArt / antialias:false / roundPixels:true：保证粗像素方块边缘不糊。
 * - TypeScript 严格类型 + 无外部资源；所有纹理由 BootScene 在运行时生成。
 */
const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: PALETTE.abyss,
  antialias: false,
  pixelArt: true,
  roundPixels: true,
  banner: false,
  disableContextMenu: true,
  // M0 尚无音效；关闭 WebAudio，避免没有用户手势时 AudioContext 的告警。
  audio: { noAudio: true },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    expandParent: false,
  },
  scene: [BootScene, M0BlockScene],
};

const root = document.documentElement;
const status = document.getElementById('boot-status');
const version = document.getElementById('game-version');

if (version !== null) version.textContent = `v${GAME_VERSION}`;
document.title = GAME_TITLE;

function reportBootError(message: string): void {
  root.dataset.sjzError = 'true';
  if (status !== null) status.textContent = message;
}

window.addEventListener('error', (event) => {
  if (root.dataset.sjzReady === 'true') return;
  reportBootError(`启动失败：${event.message || '未知错误'}`);
});
window.addEventListener('unhandledrejection', () => {
  if (root.dataset.sjzReady === 'true') return;
  reportBootError('启动失败：初始化过程出现未处理异常。');
});

// 8 秒仍未就绪 → 提示 WebGL / 浏览器兼容性，而不是一直空等。
window.setTimeout(() => {
  if (root.dataset.sjzReady !== 'true' && root.dataset.sjzError !== 'true') {
    root.dataset.sjzTimeout = 'true';
    if (status !== null) {
      status.textContent =
        '启动时间较长：请使用支持 WebGL 的桌面 Chrome / Edge / Safari / Firefox 打开。';
    }
  }
}, 8000);

new Phaser.Game(gameConfig);
