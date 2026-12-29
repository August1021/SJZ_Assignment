import Phaser from 'phaser';

import { PALETTE } from '../config';
import type { RaidInput } from '../core/types';
import { enemyTextureKey, facingFromAngle, playerTextureKey } from '../gfx';
import { containerTextureKey } from '../render/containerTexture';
import { DEFAULT_FOG_SUBCELL, applyFogToImageData, computeFogMask } from '../render/fog';
import { resolveTextureSource } from '../render/textureSource';
import { paintMapToCanvas } from '../render/worldTexture';
import type { RaidSimulation } from '../sim/RaidSimulation';
import type { ContainerEntity, EnemyEntity } from '../sim/types';

/**
 * RaidScene（key `'Raid'`）— 把 `RaidSimulation` 的世界画成可玩的俯视方块场景。
 *
 * 职责边界（M1-04）：
 *  - 只做 Phaser 场景：地图/实体/撤离点/子弹/战争迷雾/相机/键鼠输入；
 *  - **不** drainEvents（App/UI 负责 toast、音效、结算），不碰存档；
 *  - `init(data: { simulation })` 接收 App 创建的模拟实例；
 *  - `update` 只把归一化后的 `Partial<RaidInput>` 交给 `sim.update(dt, input)`。
 *
 * 渲染层级（depth）：map 0 → extract aura 4 → beacon 6 → label 7 → 容器 12 →
 * 敌人 20 → 玩家 22 → 手雷 24 → 子弹 28 → 迷雾 40 → 准星 50。
 */

const CAMERA_ZOOM = 1.15;
const CAMERA_LERP = 0.16;
/** Cap the delta handed to the sim (tab-switch / long frame protection). */
const MAX_FRAME_MS = 50;
const AIM_FALLBACK_DISTANCE = 220;
const FOG_INTERVAL_MS = 90;

const DEPTH = {
  map: 0,
  extractAura: 4,
  extract: 6,
  extractLabel: 7,
  container: 12,
  enemy: 20,
  player: 22,
  throwable: 24,
  bullet: 28,
  fog: 40,
  crosshair: 50,
} as const;

const UI_FONT =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif';
const MONO_FONT = '"SFMono-Regular", Menlo, Consolas, "PingFang SC", monospace';

interface RaidKeys {
  W: Phaser.Input.Keyboard.Key;
  A: Phaser.Input.Keyboard.Key;
  S: Phaser.Input.Keyboard.Key;
  D: Phaser.Input.Keyboard.Key;
  UP: Phaser.Input.Keyboard.Key;
  DOWN: Phaser.Input.Keyboard.Key;
  LEFT: Phaser.Input.Keyboard.Key;
  RIGHT: Phaser.Input.Keyboard.Key;
  SHIFT: Phaser.Input.Keyboard.Key;
  E: Phaser.Input.Keyboard.Key;
  R: Phaser.Input.Keyboard.Key;
  ONE: Phaser.Input.Keyboard.Key;
  TWO: Phaser.Input.Keyboard.Key;
  THREE: Phaser.Input.Keyboard.Key;
  FOUR: Phaser.Input.Keyboard.Key;
}

interface EnemyView {
  readonly sprite: Phaser.GameObjects.Image;
  lastX: number;
  lastY: number;
  flashActive: boolean;
}

interface ContainerView {
  readonly sprite: Phaser.GameObjects.Image;
  textureKey: string;
}

interface ExtractView {
  readonly id: string;
  readonly active: boolean;
  readonly sprite: Phaser.GameObjects.Image;
  readonly label: Phaser.GameObjects.Text | null;
}

/** Data passed by `game.scene.start('Raid', { simulation })`. */
export interface RaidSceneData {
  readonly simulation?: RaidSimulation;
}

let raidSceneSerial = 0;

export class RaidScene extends Phaser.Scene {
  private sim: RaidSimulation | null = null;

  private sceneSerial = 0;
  private keys: RaidKeys | null = null;
  private mapTextureKey: string | null = null;
  private fogTextureKey: string | null = null;
  private mapImage: Phaser.GameObjects.Image | null = null;
  private fogImage: Phaser.GameObjects.Image | null = null;
  private fogTexture: Phaser.Textures.CanvasTexture | null = null;
  private fogImageData: ImageData | null = null;
  private fogSubcell = DEFAULT_FOG_SUBCELL;
  private fogAccumulatorMs = 0;
  private playerSprite: Phaser.GameObjects.Image | null = null;
  private crosshair: Phaser.GameObjects.Image | null = null;
  private extractAura: Phaser.GameObjects.Graphics | null = null;
  private extractViews: ExtractView[] = [];
  private enemyViews: Map<string, EnemyView> = new Map();
  private containerViews: Map<string, ContainerView> = new Map();
  private doorViews: Map<string, Phaser.GameObjects.Image> = new Map();
  private throwableViews: Map<number, Phaser.GameObjects.Image> = new Map();
  private bulletPool: Phaser.GameObjects.Image[] = [];
  private missingObjects: Phaser.GameObjects.Text[] = [];

  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private lastHp = 0;

  // Input state (kept in the scene; the sim receives a fresh snapshot each frame).
  private firingHeld = false;
  private windowFocused = true;
  private pointerAimed = false;

  // One-shot key latches filled by the keydown listener and consumed by update().
  // (Polling `JustDown` would miss a tap that goes down+up between two frames.)
  private pendingFire = false;
  private pendingInteract = false;
  private pendingReload = false;
  private pendingPrimary = false;
  private pendingSecondary = false;
  private pendingMedical = false;
  private pendingThrowable = false;

  constructor() {
    super('Raid');
  }

  /** Called by Phaser with the data passed to `scene.start('Raid', { simulation })`. */
  init(data?: RaidSceneData): void {
    this.sim = data?.simulation ?? null;
  }

  create(): void {
    this.resetTransientState();

    const sim = this.sim;
    if (sim === null) {
      this.showMissingSimulation();
      return;
    }

    // App switches scenes through `game.scene.start(...)` (SceneManager, which
    // does not stop the previous scene on its own): make sure the base scene
    // does not keep rendering/updating underneath the raid.
    if (this.scene.isActive('Base')) this.scene.stop('Base');

    this.sceneSerial = ++raidSceneSerial;
    const map = sim.map;
    const worldWidth = map.width * map.tileSize;
    const worldHeight = map.height * map.tileSize;

    const cam = this.cameras.main;
    cam.setBackgroundColor(PALETTE.abyss);
    cam.setBounds(0, 0, worldWidth, worldHeight);
    cam.setZoom(CAMERA_ZOOM);
    cam.setRoundPixels(true);

    this.buildMap(sim);
    this.buildExtracts(sim);
    this.syncContainers();
    this.buildPlayer(sim);
    this.buildEnemies(sim);
    this.buildBulletPool(sim);
    this.buildFog(sim);
    this.buildCrosshair();
    this.bindInput();

    const playerSprite = this.playerSprite;
    if (playerSprite !== null) {
      cam.startFollow(playerSprite, true, CAMERA_LERP, CAMERA_LERP);
      cam.centerOn(sim.player.x, sim.player.y);
    }

    // Initial visual state (before any simulation time has elapsed).
    this.syncDoors();
    this.syncPlayer();
    this.syncEnemies();
    this.syncBullets();
    this.syncThrowables();
    this.drawExtractAuras(0);
    this.updateFog(0, true);
    this.lastHp = sim.player.hp;

    this.events.once('shutdown', this.handleShutdown, this);
  }

  update(time: number, delta: number): void {
    const sim = this.sim;
    if (sim === null || this.playerSprite === null) return;

    const dt = Math.min(Math.max(delta, 0), MAX_FRAME_MS);
    const cam = this.cameras.main;
    const pointer = this.input.activePointer;

    let aimX: number;
    let aimY: number;
    if (this.pointerAimed) {
      const worldPoint = cam.getWorldPoint(pointer.x, pointer.y);
      aimX = worldPoint.x;
      aimY = worldPoint.y;
    } else {
      aimX = sim.player.x + Math.cos(sim.player.angle) * AIM_FALLBACK_DISTANCE;
      aimY = sim.player.y + Math.sin(sim.player.angle) * AIM_FALLBACK_DISTANCE;
    }

    // Consume the keydown latches exactly once per frame. They are consumed
    // even while paused so closing the inventory never replays a stale press.
    const oneShot = {
      fire: this.pendingFire,
      interact: this.pendingInteract,
      reload: this.pendingReload,
      primary: this.pendingPrimary,
      secondary: this.pendingSecondary,
      medical: this.pendingMedical,
      throwable: this.pendingThrowable,
    };
    this.pendingFire = false;
    this.pendingInteract = false;
    this.pendingReload = false;
    this.pendingPrimary = false;
    this.pendingSecondary = false;
    this.pendingMedical = false;
    this.pendingThrowable = false;

    if (sim.status === 'running') {
      if (sim.paused) this.firingHeld = false;

      const k = this.keys;

      const left = (k?.A.isDown ?? false) || (k?.LEFT.isDown ?? false);
      const right = (k?.D.isDown ?? false) || (k?.RIGHT.isDown ?? false);
      const up = (k?.W.isDown ?? false) || (k?.UP.isDown ?? false);
      const down = (k?.S.isDown ?? false) || (k?.DOWN.isDown ?? false);
      let moveX = (right ? 1 : 0) - (left ? 1 : 0);
      let moveY = (down ? 1 : 0) - (up ? 1 : 0);
      const magnitude = Math.hypot(moveX, moveY);
      if (magnitude > 1) {
        moveX /= magnitude;
        moveY /= magnitude;
      }

      // `pendingFire` lets a quick click still fire one round if down+up land
      // between two frames; holding the button keeps firing through firingHeld.
      const firing = this.windowFocused && (this.firingHeld || oneShot.fire);
      const sprint = (k?.SHIFT.isDown ?? false) && this.windowFocused;

      if (!sim.paused) {
        if (oneShot.primary) sim.selectWeapon('primary');
        if (oneShot.secondary) sim.selectWeapon('sidearm');
      }

      const input: Partial<RaidInput> = {
        moveX,
        moveY,
        aimX,
        aimY,
        firing,
        sprint,
        reload: oneShot.reload,
        interactHeld: (k?.E.isDown ?? false) || oneShot.interact,
        useMedical: oneShot.medical,
        useThrowable: oneShot.throwable,
      };
      sim.update(dt, input);
    }

    // Render from the state the sim just produced (also keeps the final frame
    // visible once the raid has ended; App overlays the result UI).
    this.syncPlayer();
    this.syncEnemies();
    this.syncContainers();
    this.syncDoors();
    this.syncBullets();
    this.syncThrowables();
    this.drawExtractAuras(time);

    const hp = sim.player.hp;
    if (hp < this.lastHp - 0.001 && sim.status === 'running') {
      cam.shake(70, 0.0025);
    }
    this.lastHp = hp;

    this.updateFog(dt);
    this.updateCrosshair(aimX, aimY);
  }

  // -------------------------------------------------------------------------
  // Setup layers
  // -------------------------------------------------------------------------

  private resetTransientState(): void {
    this.keys = null;
    this.mapTextureKey = null;
    this.fogTextureKey = null;
    this.mapImage = null;
    this.fogImage = null;
    this.fogTexture = null;
    this.fogImageData = null;
    this.fogSubcell = DEFAULT_FOG_SUBCELL;
    this.fogAccumulatorMs = 0;
    this.playerSprite = null;
    this.crosshair = null;
    this.extractAura = null;
    this.extractViews = [];
    this.enemyViews = new Map();
    this.containerViews = new Map();
    this.throwableViews = new Map();
    this.bulletPool = [];
    this.missingObjects = [];
    this.lastPlayerX = 0;
    this.lastPlayerY = 0;
    this.lastHp = 0;
    this.firingHeld = false;
    this.windowFocused = true;
    this.pointerAimed = false;
    this.pendingFire = false;
    this.pendingInteract = false;
    this.pendingReload = false;
    this.pendingPrimary = false;
    this.pendingSecondary = false;
    this.pendingMedical = false;
    this.pendingThrowable = false;
  }

  private showMissingSimulation(): void {
    this.cameras.main.setBackgroundColor(PALETTE.abyss);
    this.cameras.main.setZoom(1);
    const title = this.add
      .text(480, 296, 'RaidScene 需要 RaidSimulation 实例', {
        fontFamily: UI_FONT,
        fontSize: '20px',
        color: '#e8edf4',
      })
      .setOrigin(0.5)
      .setDepth(1);
    const hint = this.add
      .text(480, 334, "请从基地发起行动：game.scene.start('Raid', { simulation })", {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: '#8a96a8',
      })
      .setOrigin(0.5)
      .setDepth(1);
    this.missingObjects = [title, hint];
    this.events.once('shutdown', this.handleShutdown, this);
  }

  private buildMap(sim: RaidSimulation): void {
    const map = sim.map;
    const worldWidth = map.width * map.tileSize;
    const worldHeight = map.height * map.tileSize;
    const key = `sjz_raid_map_${this.sceneSerial}`;
    const canvasTexture = this.textures.createCanvas(key, worldWidth, worldHeight);
    if (canvasTexture === null) {
      throw new Error('RaidScene: 无法创建地图 CanvasTexture');
    }
    const result = paintMapToCanvas(canvasTexture.context, map, (textureKey) =>
      resolveTextureSource(this.textures, textureKey),
    );
    if (result.missing > 0) {
      this.textures.remove(key);
      throw new Error(`RaidScene: 地图烘焙缺少 ${result.missing} 个纹理（BootScene 是否已执行？）`);
    }
    canvasTexture.refresh();
    canvasTexture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.mapTextureKey = key;
    this.mapImage = this.add.image(0, 0, key).setOrigin(0, 0).setDepth(DEPTH.map);
  }

  private buildExtracts(sim: RaidSimulation): void {
    this.extractAura = this.add.graphics().setDepth(DEPTH.extractAura);
    for (const extract of sim.extracts) {
      const sprite = this.add
        .image(extract.x, extract.y, extract.active ? 'extract_beacon' : 'extract_beacon_locked')
        .setDepth(DEPTH.extract);
      let label: Phaser.GameObjects.Text | null = null;
      if (extract.active) {
        label = this.add
          .text(extract.x, extract.y - 26, extract.name, {
            fontFamily: UI_FONT,
            fontSize: '11px',
            color: '#ffe4a0',
            backgroundColor: 'rgba(11, 14, 19, 0.78)',
            padding: { x: 5, y: 2 },
          })
          .setOrigin(0.5, 1)
          .setDepth(DEPTH.extractLabel)
          .setResolution(2);
      }
      this.extractViews.push({
        id: extract.id,
        active: extract.active,
        sprite,
        label,
      });
    }
  }

  /** Create/update sprites for all sim containers (including newly created corpses). */
  private syncContainers(): void {
    const sim = this.sim;
    if (sim === null) return;
    const seen = new Set<string>();
    for (const container of sim.containers) {
      seen.add(container.id);
      this.ensureContainerView(container);
    }
    for (const [id, view] of this.containerViews) {
      if (seen.has(id)) continue;
      view.sprite.destroy();
      this.containerViews.delete(id);
    }
  }

  /** Draw dynamic 1x1 doors; never bake them into the static map texture. */
  private syncDoors(): void {
    const sim = this.sim;
    if (sim === null) return;
    const seen = new Set<string>();
    const doors = sim.doors ?? [];
    for (const door of doors) {
      seen.add(door.id);
      const key = door.opened ? 'door_open' : 'door_closed';
      const textureKey = this.textures.exists(key) ? key : 'crate_wood';
      let sprite = this.doorViews.get(door.id);
      if (sprite === undefined) {
        const x = (door.cx + 0.5) * sim.map.tileSize;
        const y = (door.cy + 0.5) * sim.map.tileSize;
        sprite = this.add
          .image(x, y, textureKey)
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH.container + 1);
        this.doorViews.set(door.id, sprite);
      }
      if (sprite.texture.key !== textureKey) sprite.setTexture(textureKey);
    }
    for (const [id, sprite] of this.doorViews) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.doorViews.delete(id);
    }
  }

  private ensureContainerView(container: ContainerEntity): ContainerView {
    const textureKey = containerTextureKey(container);
    let view = this.containerViews.get(container.id);
    if (view === undefined) {
      const sprite = this.add
        .image(container.x, container.y, textureKey)
        .setOrigin(0.5, 0.5)
        .setDepth(DEPTH.container);
      view = { sprite, textureKey };
      this.containerViews.set(container.id, view);
      return view;
    }
    if (view.textureKey !== textureKey) {
      view.sprite.setTexture(textureKey);
      view.textureKey = textureKey;
    }
    return view;
  }

  private buildPlayer(sim: RaidSimulation): void {
    const facing = facingFromAngle(sim.player.angle);
    this.playerSprite = this.add
      .image(sim.player.x, sim.player.y, playerTextureKey(facing, false))
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH.player);
    this.lastPlayerX = sim.player.x;
    this.lastPlayerY = sim.player.y;
  }

  private buildEnemies(sim: RaidSimulation): void {
    for (const enemy of sim.enemies) this.ensureEnemyView(enemy);
  }

  private ensureEnemyView(enemy: EnemyEntity): EnemyView {
    let view = this.enemyViews.get(enemy.id);
    if (view !== undefined) return view;
    const sprite = this.add
      .image(enemy.x, enemy.y, enemyTextureKey(enemy.kind, facingFromAngle(enemy.angle), false))
      .setOrigin(0.5, 0.5)
      .setDepth(DEPTH.enemy);
    view = { sprite, lastX: enemy.x, lastY: enemy.y, flashActive: false };
    this.enemyViews.set(enemy.id, view);
    return view;
  }

  private buildBulletPool(sim: RaidSimulation): void {
    this.bulletPool = [];
    for (let i = 0; i < sim.bullets.length; i += 1) {
      this.bulletPool.push(
        this.add
          .image(0, 0, 'bullet_player')
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH.bullet)
          .setVisible(false),
      );
    }
  }

  private buildFog(sim: RaidSimulation): void {
    const map = sim.map;
    const subcell = DEFAULT_FOG_SUBCELL;
    if (map.tileSize % subcell !== 0) {
      throw new Error(`RaidScene: tileSize ${map.tileSize} 不能被子格 ${subcell} 整除`);
    }
    this.fogSubcell = subcell;
    const cols = (map.width * map.tileSize) / subcell;
    const rows = (map.height * map.tileSize) / subcell;
    const key = `sjz_raid_fog_${this.sceneSerial}`;
    const canvasTexture = this.textures.createCanvas(key, cols, rows);
    if (canvasTexture === null) {
      throw new Error('RaidScene: 无法创建迷雾 CanvasTexture');
    }
    this.fogTextureKey = key;
    this.fogTexture = canvasTexture;
    this.fogImageData = canvasTexture.context.createImageData(cols, rows);
    canvasTexture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.fogImage = this.add.image(0, 0, key).setOrigin(0, 0).setScale(subcell).setDepth(DEPTH.fog);
  }

  private buildCrosshair(): void {
    this.crosshair = this.add
      .image(0, 0, 'crosshair')
      .setOrigin(0.5, 0.5)
      .setScale(1 / CAMERA_ZOOM)
      .setDepth(DEPTH.crosshair)
      .setVisible(false);
  }

  // -------------------------------------------------------------------------
  // Per-frame render sync
  // -------------------------------------------------------------------------

  private syncPlayer(): void {
    const sim = this.sim;
    const sprite = this.playerSprite;
    if (sim === null || sprite === null) return;
    const p = sim.player;
    const dx = p.x - this.lastPlayerX;
    const dy = p.y - this.lastPlayerY;
    const moving = dx * dx + dy * dy > 0.04;
    this.lastPlayerX = p.x;
    this.lastPlayerY = p.y;

    const textureKey = playerTextureKey(facingFromAngle(p.angle), moving);
    if (sprite.texture.key !== textureKey) sprite.setTexture(textureKey);
    sprite.setPosition(p.x, p.y);
  }

  private syncEnemies(): void {
    const sim = this.sim;
    if (sim === null) return;
    for (const enemy of sim.enemies) {
      const view = this.ensureEnemyView(enemy);
      const dx = enemy.x - view.lastX;
      const dy = enemy.y - view.lastY;
      const moving = dx * dx + dy * dy > 0.04;
      view.lastX = enemy.x;
      view.lastY = enemy.y;

      const visible = sim.isEnemyVisible(enemy);
      if (!visible) {
        if (view.flashActive) {
          view.sprite.clearTint();
          view.flashActive = false;
        }
        if (view.sprite.visible) view.sprite.setVisible(false);
        continue;
      }

      const textureKey = enemyTextureKey(enemy.kind, facingFromAngle(enemy.angle), moving);
      if (view.sprite.texture.key !== textureKey) view.sprite.setTexture(textureKey);
      view.sprite.setPosition(enemy.x, enemy.y);
      if (!view.sprite.visible) view.sprite.setVisible(true);

      const flashing = enemy.hitFlashMs > 0;
      if (flashing !== view.flashActive) {
        view.flashActive = flashing;
        if (flashing) {
          view.sprite.setTint(0xfff1c2).setTintMode(Phaser.TintModes.FILL);
        } else {
          view.sprite.clearTint();
        }
      }
    }
  }

  private syncBullets(): void {
    const sim = this.sim;
    if (sim === null) return;
    const count = Math.min(sim.bullets.length, this.bulletPool.length);
    for (let i = 0; i < count; i += 1) {
      const bullet = sim.bullets[i];
      const sprite = this.bulletPool[i];
      if (bullet === undefined || sprite === undefined) continue;
      if (!bullet.active) {
        if (sprite.visible) sprite.setVisible(false);
        continue;
      }
      const textureKey = bullet.owner === 'player' ? 'bullet_player' : 'bullet_enemy';
      if (sprite.texture.key !== textureKey) sprite.setTexture(textureKey);
      sprite.setPosition(bullet.x, bullet.y);
      if (!sprite.visible) sprite.setVisible(true);
    }
    for (let i = count; i < this.bulletPool.length; i += 1) {
      const sprite = this.bulletPool[i];
      if (sprite !== undefined && sprite.visible) sprite.setVisible(false);
    }
  }

  private syncThrowables(): void {
    const sim = this.sim;
    if (sim === null) return;
    const seen = new Set<number>();
    for (const grenade of sim.throwables) {
      seen.add(grenade.id);
      let sprite = this.throwableViews.get(grenade.id);
      if (sprite === undefined) {
        sprite = this.add
          .image(grenade.x, grenade.y, 'pickup_grenade')
          .setOrigin(0.5, 0.5)
          .setScale(0.85)
          .setDepth(DEPTH.throwable);
        this.throwableViews.set(grenade.id, sprite);
      }
      sprite.setPosition(grenade.x, grenade.y);
    }
    for (const [id, sprite] of this.throwableViews) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.throwableViews.delete(id);
    }
  }

  private drawExtractAuras(time: number): void {
    const sim = this.sim;
    const g = this.extractAura;
    if (sim === null || g === null) return;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(time / 380);
    for (const extract of sim.extracts) {
      if (!extract.active) continue;
      g.fillStyle(PALETTE.loot, 0.03 + 0.025 * pulse);
      g.fillCircle(extract.x, extract.y, extract.radius);
      g.lineStyle(2, PALETTE.loot, 0.26 + 0.22 * pulse);
      g.strokeCircle(extract.x, extract.y, extract.radius);
      g.lineStyle(1, PALETTE.loot, 0.14 + 0.08 * pulse);
      g.strokeCircle(extract.x, extract.y, extract.radius - 6);
    }
    for (let i = 0; i < this.extractViews.length; i += 1) {
      const view = this.extractViews[i];
      if (view === undefined || !view.active) continue;
      view.sprite.setScale(1 + 0.06 * Math.sin(time / 290 + i * 1.3));
    }
  }

  /** Rebuild the blocky fog mask at most every `FOG_INTERVAL_MS` (plus on create). */
  private updateFog(dtMs: number, force = false): void {
    const sim = this.sim;
    const fogTexture = this.fogTexture;
    const fogImageData = this.fogImageData;
    if (sim === null || fogTexture === null || fogImageData === null) return;
    this.fogAccumulatorMs += dtMs;
    if (!force && this.fogAccumulatorMs < FOG_INTERVAL_MS) return;
    this.fogAccumulatorMs = 0;

    const mask = computeFogMask(sim, sim.map, sim.player.x, sim.player.y, {
      subcell: this.fogSubcell,
    });
    if (mask.cols !== fogImageData.width || mask.rows !== fogImageData.height) return;
    applyFogToImageData(mask, fogImageData.data);
    fogTexture.context.putImageData(fogImageData, 0, 0);
    fogTexture.refresh();
  }

  private updateCrosshair(aimX: number, aimY: number): void {
    const crosshair = this.crosshair;
    const sim = this.sim;
    if (crosshair === null || sim === null) return;
    const show = this.pointerAimed && sim.status === 'running' && !sim.paused;
    crosshair.setVisible(show);
    if (show) crosshair.setPosition(aimX, aimY);
  }

  // -------------------------------------------------------------------------
  // Input listeners
  // -------------------------------------------------------------------------

  private bindInput(): void {
    const keyboard = this.input.keyboard;
    this.keys =
      keyboard !== null
        ? (keyboard.addKeys(
            'W,A,S,D,UP,DOWN,LEFT,RIGHT,SHIFT,E,R,ONE,TWO,THREE,FOUR',
          ) as unknown as RaidKeys)
        : null;

    keyboard?.on('keydown', this.handleKeyboardDown);

    this.input.on('pointerdown', this.handlePointerDown);
    this.input.on('pointerup', this.handlePointerUp);
    this.input.on('pointermove', this.handlePointerMove);
    this.input.on('gameout', this.handleGameOut);

    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('focus', this.handleWindowFocus);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
  }

  private readonly handlePointerDown = (pointer: Phaser.Input.Pointer): void => {
    this.pointerAimed = true;
    if (pointer.button === 0) {
      this.firingHeld = true;
      this.pendingFire = true;
    }
  };

  /** Latch one-shot actions on the native key event (never miss a quick tap). */
  private readonly handleKeyboardDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    switch (event.code) {
      case 'KeyR':
        this.pendingReload = true;
        event.preventDefault();
        break;
      case 'Digit1':
        this.pendingPrimary = true;
        break;
      case 'Digit2':
        this.pendingSecondary = true;
        break;
      case 'Digit3':
        this.pendingMedical = true;
        break;
      case 'Digit4':
        this.pendingThrowable = true;
        break;
      case 'KeyE':
        this.pendingInteract = true;
        break;
      default:
        break;
    }
  };

  private readonly handlePointerUp = (): void => {
    this.firingHeld = false;
  };

  private readonly handlePointerMove = (): void => {
    this.pointerAimed = true;
  };

  /** Pointer left the canvas: never leave firing latched, stop aiming from stale coords. */
  private readonly handleGameOut = (): void => {
    this.firingHeld = false;
    this.pointerAimed = false;
  };

  private readonly handleWindowBlur = (): void => {
    this.windowFocused = false;
    this.firingHeld = false;
  };

  private readonly handleWindowFocus = (): void => {
    this.windowFocused = true;
  };

  private readonly handleWindowPointerUp = (): void => {
    this.firingHeld = false;
  };

  // -------------------------------------------------------------------------
  // Shutdown / cleanup (supports Base → Raid → Base → Raid restarts)
  // -------------------------------------------------------------------------

  private handleShutdown(): void {
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('focus', this.handleWindowFocus);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    this.input.keyboard?.off('keydown', this.handleKeyboardDown);

    for (const text of this.missingObjects) text.destroy();
    this.missingObjects = [];
    for (const view of this.extractViews) {
      view.label?.destroy();
      view.sprite.destroy();
    }
    this.extractViews = [];
    for (const view of this.enemyViews.values()) view.sprite.destroy();
    this.enemyViews.clear();
    for (const view of this.containerViews.values()) view.sprite.destroy();
    this.containerViews.clear();
    for (const sprite of this.doorViews.values()) sprite.destroy();
    this.doorViews.clear();
    for (const sprite of this.throwableViews.values()) sprite.destroy();
    this.throwableViews.clear();
    for (const sprite of this.bulletPool) sprite.destroy();
    this.bulletPool = [];
    this.extractAura?.destroy();
    this.extractAura = null;
    this.playerSprite?.destroy();
    this.playerSprite = null;
    this.crosshair?.destroy();
    this.crosshair = null;
    this.mapImage?.destroy();
    this.mapImage = null;
    this.fogImage?.destroy();
    this.fogImage = null;
    this.fogTexture = null;
    this.fogImageData = null;

    if (this.mapTextureKey !== null && this.textures.exists(this.mapTextureKey)) {
      this.textures.remove(this.mapTextureKey);
    }
    if (this.fogTextureKey !== null && this.textures.exists(this.fogTextureKey)) {
      this.textures.remove(this.fogTextureKey);
    }
    this.mapTextureKey = null;
    this.fogTextureKey = null;

    this.keys = null;
    this.firingHeld = false;
    this.pointerAimed = false;
    this.pendingFire = false;
    this.pendingInteract = false;
    this.pendingReload = false;
    this.pendingPrimary = false;
    this.pendingSecondary = false;
    this.pendingMedical = false;
    this.pendingThrowable = false;
    this.lastHp = 0;
    this.sim = null;
  }
}
