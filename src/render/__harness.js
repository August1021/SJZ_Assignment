/* Temporary scene-only harness (scene2). Serves Boot → Base → Raid without src/app. */
import Phaser from 'phaser';

import { BootScene } from '../scenes/BootScene.ts';
import { BaseScene } from '../scenes/BaseScene.ts';
import { RaidScene } from '../scenes/RaidScene.ts';
import { RaidSimulation } from '../sim/RaidSimulation.ts';
import { createDefaultSave } from '../core/save.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 960,
  height: 640,
  backgroundColor: '#0b0e13',
  pixelArt: true,
  antialias: false,
  roundPixels: true,
  banner: false,
  disableContextMenu: true,
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.NONE },
  scene: [BootScene, BaseScene, RaidScene],
});

const harness = {
  game,
  sim: null,
  startRaid(seed = 'scene-smoke-1') {
    const save = createDefaultSave();
    const sim = new RaidSimulation({ seed, save });
    harness.sim = sim;
    game.scene.start('Raid', { simulation: sim });
    return true;
  },
  toBase() {
    game.scene.start('Base');
    return true;
  },
  activeScenes() {
    return game.scene.getScenes(true).map((s) => s.scene.key);
  },
};

window.__HARNESS__ = harness;
