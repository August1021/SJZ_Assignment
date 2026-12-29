/**
 * SJZ application controller.
 *
 * Owns the save, audio, Phaser game, the current RaidSimulation and the screen
 * state machine (base → raid → result). UI modules are thin views that call
 * back into this class; all persistent mutations are funnelled through
 * `commitSave` / `saveNow` so a refresh of the page never loses progress.
 */

import Phaser from 'phaser';

import { SoundFX } from '../audio';
import {
  attachMod,
  detachMod,
  isSellBlockedByMods,
  resolveWeaponSpec,
  resolveWeaponSpecForSave,
} from '../core/attachments';
import { addItemToGrid, canPlace, moveItem, removeItem, rotateItemAt } from '../core/inventory';
import {
  buyItem,
  buyPrice,
  canBuy,
  canClaimStarterKit,
  cloneSaveData,
  grantStarterKit,
  sellItem,
  sellValue,
  SHOP_STOCK,
} from '../core/economy';
import { loadSave, writeSave } from '../core/save';
import type { ItemStack, RaidEndReason, SaveData } from '../core/types';
import { TILE } from '../data/balance';
import { getItemDef, isItemId } from '../data/items';
import { isWeaponId, WEAPON_SPECS } from '../data/weapons';
import { DEFAULT_MAP_ID, MAP_CATALOG } from '../data/raidMaps';
import { BaseScene } from '../scenes/BaseScene';
import { BootScene } from '../scenes/BootScene';
import { RaidScene } from '../scenes/RaidScene';
import { RaidSimulation } from '../sim/RaidSimulation';
import type { SimEvent } from '../sim/types';
import { BaseScreen } from '../ui/BaseScreen';
import type { BaseActions, BaseModel } from '../ui/BaseScreen';
import { blurActiveElement, el, formatMoney } from '../ui/dom';
import { Hud } from '../ui/Hud';
import { IconStore } from '../ui/icons';
import { InventoryModal } from '../ui/InventoryModal';
import { GunsmithModal } from '../ui/GunsmithModal';
import { CollectionModal } from '../ui/CollectionModal';
import { PauseOverlay } from '../ui/Overlays';
import { ResultScreen } from '../ui/ResultScreen';
import { Toasts } from '../ui/Toasts';
import type { SjzDebugApi } from './debug';
import type { EquipSlot, ReadyInfo, ResultView, Screen, ToastKind } from './types';

const APP_TITLE = 'SJZ · 封锁区行动';
const STAGE_WIDTH = 960;
const STAGE_HEIGHT = 640;
const GAME_VERSION = '1.1.0';

export class App {
  private readonly sound: SoundFX;
  private readonly icons: IconStore;
  private readonly toasts: Toasts;
  private readonly base: BaseScreen;
  private readonly hud: Hud;
  private readonly inventory: InventoryModal;
  private readonly gunsmith: GunsmithModal;
  private readonly collection: CollectionModal;
  private readonly results: ResultScreen;
  private readonly overlay: PauseOverlay;
  private readonly uiRoot: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly game: Phaser.Game;

  private save: SaveData;
  private sim: RaidSimulation | null = null;
  private screen: Screen = 'loading';
  private resultView: ResultView | null = null;
  private raidSeed: string | number | null = null;
  private inventoryOpen = false;
  private pauseOpen = false;
  private helpOpen = false;
  private gunsmithOpen = false;
  private collectionOpen = false;
  private raidMapId: string = DEFAULT_MAP_ID;
  private uidSeq = 0;
  private storageWarned = false;
  private bootTimer = 0;

  constructor() {
    document.title = APP_TITLE;
    this.save = loadSave();
    this.sound = new SoundFX({ muted: this.save.settings.muted });
    this.icons = new IconStore();

    const stage = document.querySelector<HTMLElement>('.stage');
    const layer = document.getElementById('ui-layer');
    if (stage === null || layer === null) {
      throw new Error('页面缺少 .stage 或 #ui-layer，无法挂载界面');
    }
    this.stage = stage;
    this.uiRoot = el('div', { class: 'ui-root' });
    layer.appendChild(this.uiRoot);

    this.toasts = new Toasts(this.uiRoot);
    this.base = new BaseScreen(this.uiRoot, this.createBaseActions());
    this.hud = new Hud(this.uiRoot, {
      openPause: () => {
        this.openPause();
      },
      skipTutorial: () => this.skipTutorial(),
    });
    this.inventory = new InventoryModal(this.uiRoot, {
      getSim: () => this.sim,
      iconUrl: (key) => this.icons.get(key),
      toast: (text, kind) => this.toast(text, kind),
      close: () => {
        this.closeInventory();
      },
    });
    this.gunsmith = new GunsmithModal(this.uiRoot, {
      getSave: () => this.save,
      iconUrl: (key) => this.icons.get(key),
      resolveBaseSpec: (itemId) => resolveWeaponSpec(itemId),
      resolveSpec: (itemId, weaponUid) => resolveWeaponSpecForSave(this.save, itemId, weaponUid),
      install: (weaponUid, attachmentUid) => this.installAttachment(weaponUid, attachmentUid),
      detach: (weaponUid, slot) => this.detachAttachment(weaponUid, slot),
      close: () => this.closeGunsmith(),
    });
    this.collection = new CollectionModal(this.uiRoot, {
      getSave: () => this.save,
      iconUrl: (key) => this.icons.get(key),
      close: () => this.closeCollection(),
    });
    this.results = new ResultScreen(
      this.uiRoot,
      {
        again: () => {
          this.startRaid(undefined, this.raidMapId);
        },
        base: () => {
          this.enterBase('nav');
        },
      },
      (key) => this.icons.get(key),
    );
    this.overlay = new PauseOverlay(this.uiRoot, {
      resume: () => {
        this.closePause();
      },
      closeHelp: () => {
        this.closeHelp();
      },
      toggleMute: () => this.toggleMute(),
      getMuted: () => this.save.settings.muted,
      abandonRaid: () => this.abandonRaid(),
    });

    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      parent: 'game',
      width: STAGE_WIDTH,
      height: STAGE_HEIGHT,
      backgroundColor: '#0b0e13',
      antialias: false,
      pixelArt: true,
      roundPixels: true,
      banner: false,
      disableContextMenu: true,
      audio: { noAudio: true },
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        expandParent: false,
      },
      scene: [BootScene, BaseScene, RaidScene],
    };
    this.game = new Phaser.Game(config);
    this.icons.attach(this.game);

    const version = document.getElementById('game-version');
    if (version !== null) version.textContent = `v${GAME_VERSION}`;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keydown', this.handleFirstGesture, { capture: true });
    window.addEventListener('pointerdown', this.handleFirstGesture, { capture: true });
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.layout()).observe(this.stage);
    }
    this.layout();

    this.screen = 'loading';
    this.syncAttributes();

    this.bootTimer = window.setTimeout(() => {
      if (this.screen !== 'loading') return;
      if (document.documentElement.dataset.sjzError === 'true') return;
      document.documentElement.dataset.sjzTimeout = 'true';
      const status = document.getElementById('boot-status');
      if (status !== null) {
        status.textContent = '启动较慢：请使用支持 WebGL 的桌面 Chrome / Edge / Safari / Firefox。';
      }
    }, 10_000);

    if (new URLSearchParams(window.location.search).get('test') === '1') {
      window.__SJZ_DEBUG__ = this.createDebugApi();
    }

    window.requestAnimationFrame(this.tick);
  }

  // -------------------------------------------------------------------------
  // Main loop & screen state
  // -------------------------------------------------------------------------

  private readonly tick = (): void => {
    window.requestAnimationFrame(this.tick);
    if (this.screen === 'loading') {
      if (document.documentElement.dataset.sjzReady === 'true') this.enterBase('boot');
      return;
    }
    if (this.screen !== 'raid' || this.sim === null) return;

    const sim = this.sim;
    const snap = sim.getSnapshot();
    const tc = snap.tutorial;
    const allDone = tc.moved && tc.openedContainer && tc.extractedStarted;
    if (allDone && !this.save.settings.tutorialSeen) {
      this.save.settings.tutorialSeen = true;
      this.saveNow();
    }
    this.hud.update(snap, { tutorialVisible: !this.save.settings.tutorialSeen });

    const events = sim.drainEvents();
    if (events.length > 0) this.handleSimEvents(events);

    if (sim.status === 'ended' && this.screen === 'raid') this.finishRaid();
  };

  private enterBase(mode: 'boot' | 'nav'): void {
    window.clearTimeout(this.bootTimer);
    this.inventoryOpen = false;
    this.pauseOpen = false;
    this.helpOpen = false;
    this.gunsmithOpen = false;
    this.collectionOpen = false;
    this.inventory.hide();
    this.gunsmith.hide();
    this.collection.hide();
    this.base.root.removeAttribute('inert');
    this.overlay.close();
    this.hud.hide();
    this.results.hide();
    this.toasts.clear();
    this.sim = null;
    this.resultView = null;
    this.raidSeed = null;
    this.screen = 'base';
    this.syncAttributes();
    this.base.show();
    if (mode === 'nav') this.game.scene.start('Base');
    this.layout();
    this.sound.play('ui');
  }

  private enterRaid(seed?: string | number, mapId?: string): boolean {
    if (this.screen === 'loading') return false;
    if (this.screen === 'raid' && this.sim !== null && this.sim.status === 'running') {
      return false;
    }
    const ready = this.computeReady(this.save);
    if (!ready.ready) {
      this.toast(ready.message, 'warn');
      return false;
    }
    const actualSeed = seed ?? this.makeSeed();
    const chosenMapId = this.resolveMapId(mapId ?? this.getSelectedMapId());
    let sim: RaidSimulation;
    try {
      sim = new RaidSimulation({ seed: actualSeed, save: this.save, mapId: chosenMapId });
    } catch (error) {
      const detail = error instanceof Error ? error.message : '未知错误';
      this.toast(`无法开始行动：${detail}`, 'bad');
      return false;
    }

    this.inventoryOpen = false;
    this.pauseOpen = false;
    this.helpOpen = false;
    this.gunsmithOpen = false;
    this.collectionOpen = false;
    this.inventory.hide();
    this.gunsmith.hide();
    this.collection.hide();
    this.base.root.removeAttribute('inert');
    this.overlay.close();
    this.base.hide();
    this.results.hide();
    this.toasts.clear();

    this.sim = sim;
    this.resultView = null;
    this.raidSeed = actualSeed;
    this.raidMapId = chosenMapId;
    this.screen = 'raid';
    this.hud.show();
    this.hud.update(sim.getSnapshot(), { tutorialVisible: !this.save.settings.tutorialSeen });
    this.syncAttributes();
    this.layout();
    blurActiveElement();
    this.game.scene.start('Raid', { simulation: sim });
    this.sound.play('ui');
    return true;
  }

  private finishRaid(): void {
    const sim = this.sim;
    if (sim === null || this.screen !== 'raid' || sim.status !== 'ended') return;
    const reason: RaidEndReason = sim.endReason ?? 'timeout';
    const moneyBefore = this.save.money;
    const previousCollection = new Set(Object.keys(this.save.collection ?? {}));
    let next: SaveData;
    try {
      next = sim.settle(this.save);
    } catch {
      next = this.save;
    }
    const tc = sim.tutorial;
    if (tc.moved && tc.openedContainer && tc.extractedStarted) {
      next.settings.tutorialSeen = true;
    }
    const report = sim.lastSettlement === null ? null : { ...sim.lastSettlement };
    const summary = sim.getSummary();
    this.save = next;
    this.saveNow();

    this.inventoryOpen = false;
    this.pauseOpen = false;
    this.helpOpen = false;
    this.inventory.hide();
    this.overlay.close();
    this.hud.hide();
    this.base.hide();
    this.toasts.clear();

    const newCollectionIds = Object.keys(next.collection ?? {}).filter(
      (id) => !previousCollection.has(id) && next.collection?.[id],
    );
    const newCollectionNames = newCollectionIds.map((id) => {
      try {
        return getItemDef(id).name;
      } catch {
        return id;
      }
    });
    this.resultView = {
      reason,
      summary,
      report,
      moneyBefore,
      moneyAfter: next.money,
      seed: this.raidSeed ?? sim.seed,
      mapName: sim.getSnapshot().mapName || undefined,
      newCollection: newCollectionNames.length > 0 ? newCollectionNames : undefined,
      ready: this.computeReady(next),
    };
    this.screen = 'result';
    this.syncAttributes();
    this.results.show(this.resultView);
    this.layout();
    this.sound.play('ui');
  }

  private syncAttributes(): void {
    const root = document.documentElement;
    root.dataset.sjzScreen = this.screen;
    if (this.inventoryOpen) root.dataset.sjzInventory = 'open';
    else delete root.dataset.sjzInventory;
    root.dataset.sjzPaused = this.inventoryOpen || this.pauseOpen ? 'true' : 'false';
  }

  private layout(): void {
    const width = this.stage.clientWidth;
    const scale = width > 0 ? width / STAGE_WIDTH : 1;
    this.uiRoot.style.transform = `scale(${scale})`;
  }

  // -------------------------------------------------------------------------
  // Pause / inventory / help
  // -------------------------------------------------------------------------

  private toggleInventory(): void {
    if (this.inventoryOpen) this.closeInventory();
    else this.openInventory();
  }

  private openInventory(): boolean {
    if (
      this.screen !== 'raid' ||
      this.sim === null ||
      this.sim.status !== 'running' ||
      this.pauseOpen
    ) {
      return false;
    }
    if (this.inventoryOpen) return true;
    this.inventoryOpen = true;
    this.sim.paused = true;
    this.hud.hideCrosshair();
    this.inventory.show();
    this.syncAttributes();
    this.sound.play('ui');
    return true;
  }

  private closeInventory(): boolean {
    if (!this.inventoryOpen) return false;
    this.inventoryOpen = false;
    this.inventory.hide();
    if (this.sim !== null && this.sim.status === 'running') {
      this.sim.paused = this.pauseOpen;
    }
    blurActiveElement();
    this.syncAttributes();
    this.sound.play('ui');
    return true;
  }

  private openPause(): boolean {
    if (
      this.screen !== 'raid' ||
      this.sim === null ||
      this.sim.status !== 'running' ||
      this.inventoryOpen
    ) {
      return false;
    }
    if (this.pauseOpen) return true;
    this.pauseOpen = true;
    this.sim.paused = true;
    this.hud.hideCrosshair();
    this.overlay.open('pause', this.raidSeed ?? undefined);
    this.syncAttributes();
    this.sound.play('ui');
    return true;
  }

  private closePause(): boolean {
    if (!this.pauseOpen) return false;
    this.pauseOpen = false;
    this.overlay.close();
    if (this.sim !== null && this.sim.status === 'running') {
      this.sim.paused = this.inventoryOpen;
    }
    blurActiveElement();
    this.syncAttributes();
    this.sound.play('ui');
    return true;
  }

  private openHelp(): void {
    if (this.screen !== 'base' || this.helpOpen) return;
    this.helpOpen = true;
    this.overlay.open('help');
    this.sound.play('ui');
  }

  private closeHelp(): void {
    if (!this.helpOpen) return;
    this.helpOpen = false;
    this.overlay.close();
    blurActiveElement();
    this.sound.play('ui');
  }

  /** Explicitly give up from the pause menu: counts as a death and shows the result screen. */
  private abandonRaid(): void {
    const sim = this.sim;
    if (this.screen !== 'raid' || sim === null || sim.status !== 'running') return;
    if (this.inventoryOpen) this.closeInventory();
    this.pauseOpen = false;
    this.overlay.close();
    sim.paused = false;
    sim.player.hp = 0;
    sim.update(16);
    const endedAfterAbandon: string = sim.status;
    if (endedAfterAbandon === 'ended') this.finishRaid();
  }

  private skipTutorial(): void {
    if (this.save.settings.tutorialSeen) return;
    this.save.settings.tutorialSeen = true;
    this.saveNow();
    this.toast('已跳过新手引导（可在暂停菜单查看操作说明）', 'info');
  }

  private toggleMute(): void {
    const muted = !this.save.settings.muted;
    this.save.settings.muted = muted;
    this.sound.setMuted(muted);
    this.saveNow();
    if (this.screen === 'base') this.base.refresh();
    this.overlay.refreshMute();
    if (!muted) this.sound.play('ui');
    this.toast(muted ? '音效已静音' : '音效已开启', 'info');
  }

  // -------------------------------------------------------------------------
  // Input helpers
  // -------------------------------------------------------------------------

  private readonly handleFirstGesture = (): void => {
    this.sound.unlock();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) {
      if (event.key === 'Tab' && this.screen === 'raid') event.preventDefault();
      return;
    }
    if (this.screen === 'base') {
      if (event.key === 'Escape' && (this.gunsmithOpen || this.collectionOpen)) {
        event.preventDefault();
        if (this.gunsmithOpen) this.closeGunsmith();
        else this.closeCollection();
        return;
      }
      if (event.key === 'Escape' && this.helpOpen) {
        event.preventDefault();
        this.closeHelp();
      }
      return;
    }
    if (this.screen !== 'raid') return;
    if (event.key === 'Tab') {
      event.preventDefault();
      if (this.pauseOpen) return;
      this.toggleInventory();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.inventoryOpen) this.closeInventory();
      else if (this.pauseOpen) this.closePause();
      else this.openPause();
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (
      this.screen !== 'raid' ||
      this.sim === null ||
      this.inventoryOpen ||
      this.pauseOpen ||
      !(event.target instanceof HTMLCanvasElement)
    ) {
      this.hud.hideCrosshair();
      return;
    }
    const rect = this.stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * STAGE_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * STAGE_HEIGHT;
    if (x < 0 || y < 0 || x > STAGE_WIDTH || y > STAGE_HEIGHT) {
      this.hud.hideCrosshair();
      return;
    }
    this.hud.showCrosshair(x, y);
  };

  private readonly handleBlur = (): void => {
    this.hud.hideCrosshair();
  };

  private readonly handleVisibility = (): void => {
    if (document.hidden) this.hud.hideCrosshair();
  };

  private readonly handleResize = (): void => {
    this.layout();
  };

  // -------------------------------------------------------------------------
  // Simulation events → sound + toast + hit feedback
  // -------------------------------------------------------------------------

  private handleSimEvents(events: SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'shot':
          this.sound.play(ev.weaponId === 'weapon_pistol' ? 'shot_pistol' : 'shot_rifle');
          break;
        case 'enemy_shot':
          this.sound.play('shot_enemy');
          break;
        case 'hit':
          this.sound.play('hit');
          break;
        case 'player_hit':
          this.sound.play('hurt');
          this.hud.flashDamage();
          if (ev.text !== undefined && ev.text !== '') this.toast(ev.text, 'bad');
          break;
        case 'enemy_killed':
          this.sound.play('hit');
          this.toast('击倒敌人 · 击杀 +1', 'good');
          break;
        case 'unlock_start':
          this.sound.play('ui');
          break;
        case 'unlock_done':
          this.sound.play('loot_open');
          if (ev.text !== undefined && ev.text !== '') this.toast(ev.text, 'good');
          break;
        case 'reload':
          this.sound.play('reload');
          break;
        case 'pickup':
          this.sound.play('pickup');
          if (ev.text !== undefined && ev.text !== '') this.toast(`已获得 ${ev.text}`, 'good');
          break;
        case 'container_opened':
          this.sound.play('loot_open');
          this.toast(
            `已开启 ${ev.text ?? '容器'}${(ev.value ?? 0) > 0 ? ` · ${ev.value} 件物品` : ' · 空'}`,
            'info',
          );
          break;
        case 'extract_start':
          this.sound.play('extract_start');
          this.toast(`开始撤离：${ev.text ?? ''} · 留在区内 8 秒`, 'info');
          break;
        case 'extract_abort':
          this.sound.play('ui');
          this.toast(
            `撤离中断${ev.text !== undefined && ev.text !== '' ? `：${ev.text}` : ''}`,
            'warn',
          );
          break;
        case 'extract_success':
          this.sound.play('extract_success');
          break;
        case 'explosion':
          this.sound.play('explosion');
          break;
        case 'throw':
          this.sound.play('ui');
          break;
        case 'medical_start':
          this.sound.play('ui');
          break;
        case 'medical_done':
          this.sound.play('pickup');
          this.toast(`治疗完成 · 生命 +${ev.value ?? 0}`, 'good');
          break;
        case 'death':
          this.sound.play('hurt');
          break;
        case 'timeout':
          this.sound.play('ui');
          break;
        case 'toast':
          if (ev.text !== undefined && ev.text !== '') {
            this.toast(ev.text, 'warn');
            this.sound.play('ui');
          }
          break;
        case 'ui':
          this.sound.play('ui');
          if (
            ev.text !== undefined &&
            (ev.text.startsWith('装备 ') || ev.text.startsWith('切换武器'))
          ) {
            this.toast(ev.text, 'info');
          }
          break;
        default:
          break;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Base actions
  // -------------------------------------------------------------------------

  private createBaseActions(): BaseActions {
    return {
      getModel: (): BaseModel => ({
        save: this.save,
        ready: this.computeReady(this.save),
        canClaimStarter: canClaimStarterKit(this.save),
        muted: this.save.settings.muted,
        selectedMapId: this.getSelectedMapId(),
      }),
      iconUrl: (iconKey) => this.icons.get(iconKey),
      equip: (uid) => this.equip(uid),
      unequip: (slot) => this.unequip(slot),
      supply: (uid) => this.supply(uid),
      sell: (uid) => this.sell(uid),
      buy: (itemId) => this.buy(itemId),
      claimStarter: () => this.claimStarter(),
      autoPrep: () => this.autoPrep(),
      startRaid: () => {
        this.startRaid();
      },
      selectMap: (mapId) => this.selectMap(mapId),
      openGunsmith: (weaponUid) => this.openGunsmith(weaponUid),
      openCollection: () => this.openCollection(),
      toggleMute: () => this.toggleMute(),
      openHelp: () => this.openHelp(),
      moveStashItem: (uid, x, y) => this.moveStashItem(uid, x, y),
      rotateStashItem: (uid) => this.rotateStashItem(uid),
      toast: (text, kind) => this.toast(text, kind),
    };
  }

  private getSelectedMapId(): string {
    return this.resolveMapId(this.save.settings.selectedMapId);
  }

  private resolveMapId(candidate?: string): string {
    if (candidate !== undefined && MAP_CATALOG.some((m) => m.id === candidate)) return candidate;
    if (MAP_CATALOG.some((m) => m.id === DEFAULT_MAP_ID)) return DEFAULT_MAP_ID;
    return MAP_CATALOG[0]?.id ?? DEFAULT_MAP_ID;
  }

  private selectMap(mapId: string): void {
    if (!MAP_CATALOG.some((m) => m.id === mapId)) return;
    const next = cloneSaveData(this.save);
    next.settings = { ...next.settings, selectedMapId: mapId };
    this.commitSave(next);
    this.sound.play('ui');
  }

  private openGunsmith(initialWeaponUid?: string | null): boolean {
    if (this.screen !== 'base') return false;
    if (this.collectionOpen) this.closeCollection();
    this.gunsmithOpen = true;
    this.base.root.setAttribute('inert', '');
    this.gunsmith.show(initialWeaponUid ?? undefined);
    this.syncAttributes();
    return true;
  }

  private closeGunsmith(): void {
    if (!this.gunsmithOpen) return;
    this.gunsmithOpen = false;
    this.gunsmith.hide();
    if (!this.collectionOpen) this.base.root.removeAttribute('inert');
    this.base.show();
    this.syncAttributes();
    blurActiveElement();
  }

  private openCollection(): boolean {
    if (this.screen !== 'base') return false;
    if (this.gunsmithOpen) this.closeGunsmith();
    this.collectionOpen = true;
    this.base.root.setAttribute('inert', '');
    this.collection.show();
    this.syncAttributes();
    return true;
  }

  private closeCollection(): void {
    if (!this.collectionOpen) return;
    this.collectionOpen = false;
    this.collection.hide();
    if (!this.gunsmithOpen) this.base.root.removeAttribute('inert');
    this.base.show();
    this.syncAttributes();
    blurActiveElement();
  }

  private installAttachment(weaponUid: string, attachmentUid: string): void {
    const stack = this.save.stash.items.find((s) => s.uid === attachmentUid);
    const slot = stack === undefined ? undefined : getItemDef(stack.itemId).attachment?.slot;
    let working = this.save;
    // Replace in one transaction: detach old occupant first, then attach new.
    if (slot !== undefined && working.weaponMods?.[weaponUid]?.[slot] !== undefined) {
      const detached = detachMod(working, weaponUid, slot);
      if (detached.ok) working = detached.save;
    }
    const result = attachMod(working, weaponUid, attachmentUid);
    if (!result.ok) {
      const reason: Record<string, string> = {
        missing: '武器或配件不在仓库中',
        not_weapon: '目标不是武器',
        not_attachment: '目标不是配件',
        incompatible: '该配件不适用于此武器',
        slot_occupied: '该槽位已有配件，请先卸下',
        already_attached: '该配件已安装在其他武器上',
      };
      this.toast(`无法安装：${reason[result.error] ?? result.error}`, 'warn');
      return;
    }
    this.commitSave(result.save);
    if (this.gunsmithOpen) this.gunsmith.render();
    this.sound.play('pickup');
    this.toast('配件已安装', 'good');
  }

  private detachAttachment(weaponUid: string, slot: string): void {
    const result = detachMod(this.save, weaponUid, slot);
    if (!result.ok) {
      this.toast('该槽位没有可卸下的配件', 'warn');
      return;
    }
    this.commitSave(result.save);
    if (this.gunsmithOpen) this.gunsmith.render();
    this.sound.play('ui');
    this.toast('已卸下配件（已放回仓库）', 'info');
  }

  private startRaid(seed?: string | number, mapId?: string): boolean {
    return this.enterRaid(seed, mapId);
  }

  private toast(text: string, kind: ToastKind = 'info', ttlMs = 2400): void {
    this.toasts.show(text, kind, ttlMs);
  }

  /** Persist current save; warns once if storage is unavailable. */
  private saveNow(): void {
    const ok = writeSave(this.save);
    if (!ok && !this.storageWarned) {
      this.storageWarned = true;
      this.toast('浏览器本地存储不可用：进度仅保存在内存中', 'warn', 4200);
    }
  }

  private commitSave(next: SaveData): void {
    this.save = next;
    this.saveNow();
    this.base.refresh();
  }

  private computeReady(save: SaveData): ReadyInfo {
    const hasWeapon = (uid: string | null): boolean => {
      if (uid === null) return false;
      const stack = save.stash.items.find((entry) => entry.uid === uid);
      if (stack === undefined) return false;
      try {
        const def = getItemDef(stack.itemId);
        return def.category === 'weapon' && def.weaponId !== undefined && isWeaponId(def.weaponId);
      } catch {
        return false;
      }
    };
    const ready = hasWeapon(save.loadout.primaryItemUid) || hasWeapon(save.loadout.sidearmItemUid);
    let canEquipFromStash = false;
    if (!ready) {
      canEquipFromStash = save.stash.items.some((stack) => {
        try {
          return getItemDef(stack.itemId).category === 'weapon';
        } catch {
          return false;
        }
      });
    }
    const ammoTotal = (save.loadout.ammo.ammo_pistol ?? 0) + (save.loadout.ammo.ammo_rifle ?? 0);
    const hint =
      ready && ammoTotal <= 0 ? '备弹为 0：仍可行动，但无法射击。可先在仓库选中弹药并“补给”。' : '';
    let message: string;
    if (ready) message = '装备就绪，可进入封锁区。';
    else if (canEquipFromStash) message = '未装备武器：请在仓库选中武器并装备，或点击“一键整备”。';
    else message = '未装备武器：请购买或领取基础装备后再出击。';
    return { ready, message, hint, canEquipFromStash };
  }

  private makeUid(prefix: string): string {
    let uid = '';
    do {
      this.uidSeq += 1;
      uid = `${prefix}_${Date.now().toString(36)}_${this.uidSeq}`;
    } while (this.save.stash.items.some((stack) => stack.uid === uid));
    return uid;
  }

  private makeSeed(): string {
    const time = Date.now().toString(36);
    const random = Math.floor(Math.random() * 0xffffff)
      .toString(16)
      .padStart(4, '0');
    return `raid-${time}-${random}`;
  }

  private isEquippedUid(uid: string): boolean {
    return (
      this.save.loadout.primaryItemUid === uid ||
      this.save.loadout.sidearmItemUid === uid ||
      this.save.loadout.armorItemUid === uid
    );
  }

  private equip(uid: string): void {
    const stack = this.save.stash.items.find((entry) => entry.uid === uid);
    if (stack === undefined) return;
    let def;
    try {
      def = getItemDef(stack.itemId);
    } catch {
      return;
    }
    if (def.category !== 'weapon' && def.category !== 'armor') return;
    const next = cloneSaveData(this.save);
    if (def.category === 'armor') {
      next.loadout.armorItemUid = uid;
    } else {
      if (def.weaponId === undefined || !isWeaponId(def.weaponId)) return;
      const slot = WEAPON_SPECS[def.weaponId].slot;
      if (slot === 'primary') {
        next.loadout.primaryItemUid = uid;
        if (next.loadout.sidearmItemUid === uid) next.loadout.sidearmItemUid = null;
      } else {
        next.loadout.sidearmItemUid = uid;
        if (next.loadout.primaryItemUid === uid) next.loadout.primaryItemUid = null;
      }
    }
    this.commitSave(next);
    this.sound.play('ui');
    this.toast(`已装备 ${def.name}`, 'good');
  }

  private unequip(slot: EquipSlot): void {
    const next = cloneSaveData(this.save);
    if (slot === 'primary') next.loadout.primaryItemUid = null;
    else if (slot === 'sidearm') next.loadout.sidearmItemUid = null;
    else next.loadout.armorItemUid = null;
    this.commitSave(next);
    this.sound.play('ui');
    const label = slot === 'primary' ? '主武器' : slot === 'sidearm' ? '手枪' : '护甲';
    this.toast(`已卸下${label}`, 'info');
  }

  private supply(uid: string): void {
    const stack = this.save.stash.items.find((entry) => entry.uid === uid);
    if (stack === undefined) return;
    let def;
    try {
      def = getItemDef(stack.itemId);
    } catch {
      return;
    }
    const next = cloneSaveData(this.save);
    const count = stack.count;
    if (def.category === 'ammo') {
      next.loadout.ammo = {
        ...next.loadout.ammo,
        [stack.itemId]: (next.loadout.ammo[stack.itemId] ?? 0) + count,
      };
    } else if (def.category === 'medical') {
      next.loadout.medical = {
        ...next.loadout.medical,
        [stack.itemId]: (next.loadout.medical[stack.itemId] ?? 0) + count,
      };
    } else if (def.category === 'throwable') {
      next.loadout.throwable = {
        ...next.loadout.throwable,
        [stack.itemId]: (next.loadout.throwable[stack.itemId] ?? 0) + count,
      };
    } else if (def.category === 'tool' && stack.itemId === 'lockpick') {
      const tools = next.loadout.tools ?? {};
      next.loadout.tools = {
        ...tools,
        [stack.itemId]: (tools[stack.itemId] ?? 0) + count,
      };
    } else {
      this.toast('该物品不能作为补给携带', 'warn');
      return;
    }
    removeItem(next.stash, uid);
    this.commitSave(next);
    this.sound.play('pickup');
    this.toast(`已补给 ${def.name} ×${count}`, 'good');
  }

  private sell(uid: string): void {
    const stack = this.save.stash.items.find((entry) => entry.uid === uid);
    if (stack === undefined) return;
    if (this.isEquippedUid(uid)) {
      this.toast('已装备的物品需先卸下才能出售', 'warn');
      return;
    }
    if (isSellBlockedByMods(this.save, uid)) {
      this.toast('装有配件或已安装在其他武器上：请先在枪匠中卸下再出售', 'warn');
      return;
    }
    let def;
    try {
      def = getItemDef(stack.itemId);
    } catch {
      return;
    }
    const count = stack.count;
    const revenue = sellValue(stack.itemId, count);
    const next = sellItem(this.save, uid);
    if (next === null) {
      this.toast('无法出售该物品', 'warn');
      return;
    }
    this.commitSave(next);
    this.sound.play('pickup');
    this.toast(`已出售 ${def.name} ×${count}，+${formatMoney(revenue)}`, 'good');
  }

  private buy(itemId: string): void {
    if (!isItemId(itemId) || !SHOP_STOCK.includes(itemId)) return;
    if (!canBuy(this.save, itemId, 1)) {
      this.toast('资金不足，无法购买', 'warn');
      return;
    }
    const price = buyPrice(itemId, 1);
    const next = buyItem(this.save, itemId, 1, () => this.makeUid('buy'));
    if (next === null) {
      this.toast('仓库没有足够空间，无法购买', 'warn');
      return;
    }
    this.commitSave(next);
    this.sound.play('pickup');
    this.toast(`已购买 ${getItemDef(itemId).name} ×1，-${formatMoney(price)}`, 'good');
  }

  private claimStarter(): void {
    if (!canClaimStarterKit(this.save)) {
      this.toast('当前无法领取基础装备：已有可用装备或资金充足', 'warn');
      return;
    }
    let next = grantStarterKit(this.save, () => this.makeUid('kit'));
    next = this.autoPrepareSave(next);
    this.commitSave(next);
    this.sound.play('pickup');
    this.toast('已领取基础装备：手枪 + 弹药 + 绷带，并完成整备', 'good');
  }

  private autoPrep(): void {
    const next = this.autoPrepareSave(this.save);
    if (JSON.stringify(next) === JSON.stringify(this.save)) {
      this.toast('整备没有变化：没有可装备或可携带的物品', 'info');
      return;
    }
    this.commitSave(next);
    this.sound.play('ui');
    const ready = this.computeReady(next);
    this.toast(
      ready.ready
        ? '已自动整备：装备最佳武器/护甲，并携带仓库中的补给'
        : '整备完成，但仍未找到可用武器',
      ready.ready ? 'good' : 'warn',
    );
  }

  /**
   * Pure helper: fill empty/invalid loadout slots with the best gear available
   * in the stash, then move all ammo / medical / throwable stacks into carry.
   */
  private autoPrepareSave(input: SaveData): SaveData {
    const next = cloneSaveData(input);
    const lo = next.loadout;

    const stackById = (uid: string | null): ItemStack | null =>
      uid === null ? null : (next.stash.items.find((stack) => stack.uid === uid) ?? null);
    const slotOf = (stack: ItemStack): EquipSlot | null => {
      try {
        const def = getItemDef(stack.itemId);
        if (def.category === 'armor') return 'armor';
        if (def.category === 'weapon' && def.weaponId !== undefined && isWeaponId(def.weaponId)) {
          return WEAPON_SPECS[def.weaponId].slot;
        }
      } catch {
        return null;
      }
      return null;
    };
    const validRef = (uid: string | null, slot: EquipSlot): boolean => {
      const stack = stackById(uid);
      return stack !== null && slotOf(stack) === slot;
    };

    const usedWeapons = new Set<string>();
    let primary: string | null = validRef(lo.primaryItemUid, 'primary') ? lo.primaryItemUid : null;
    if (primary !== null) usedWeapons.add(primary);
    let sidearm: string | null = validRef(lo.sidearmItemUid, 'sidearm') ? lo.sidearmItemUid : null;
    if (sidearm !== null && usedWeapons.has(sidearm)) sidearm = null;
    if (sidearm !== null) usedWeapons.add(sidearm);

    const pickBest = (slot: 'primary' | 'sidearm'): string | null => {
      let best: { uid: string; score: number } | null = null;
      for (const stack of next.stash.items) {
        if (usedWeapons.has(stack.uid) || slotOf(stack) !== slot) continue;
        const def = getItemDef(stack.itemId);
        const weaponScore =
          def.weaponId !== undefined && isWeaponId(def.weaponId)
            ? WEAPON_SPECS[def.weaponId].damage
            : 0;
        const score = def.value + weaponScore;
        if (best === null || score > best.score) best = { uid: stack.uid, score };
      }
      return best?.uid ?? null;
    };
    if (primary === null) {
      primary = pickBest('primary');
      if (primary !== null) usedWeapons.add(primary);
    }
    if (sidearm === null) {
      sidearm = pickBest('sidearm');
      if (sidearm !== null) usedWeapons.add(sidearm);
    }

    let armor: string | null = validRef(lo.armorItemUid, 'armor') ? lo.armorItemUid : null;
    if (armor === null) {
      let best: { uid: string; score: number } | null = null;
      for (const stack of next.stash.items) {
        if (slotOf(stack) !== 'armor') continue;
        const def = getItemDef(stack.itemId);
        const score = def.armor?.durability ?? def.value;
        if (best === null || score > best.score) best = { uid: stack.uid, score };
      }
      armor = best?.uid ?? null;
    }

    lo.primaryItemUid = primary;
    lo.sidearmItemUid = sidearm;
    lo.armorItemUid = armor;

    const ammo: Record<string, number> = { ...lo.ammo };
    const medical: Record<string, number> = { ...lo.medical };
    const throwable: Record<string, number> = { ...lo.throwable };
    const tools: Record<string, number> = { ...lo.tools };
    for (const stack of next.stash.items.slice()) {
      let def;
      try {
        def = getItemDef(stack.itemId);
      } catch {
        continue;
      }
      if (def.category === 'ammo') {
        ammo[stack.itemId] = (ammo[stack.itemId] ?? 0) + stack.count;
        removeItem(next.stash, stack.uid);
      } else if (def.category === 'medical') {
        medical[stack.itemId] = (medical[stack.itemId] ?? 0) + stack.count;
        removeItem(next.stash, stack.uid);
      } else if (def.category === 'throwable') {
        throwable[stack.itemId] = (throwable[stack.itemId] ?? 0) + stack.count;
        removeItem(next.stash, stack.uid);
      } else if (def.category === 'tool' && stack.itemId === 'lockpick') {
        tools[stack.itemId] = (tools[stack.itemId] ?? 0) + stack.count;
        removeItem(next.stash, stack.uid);
      }
    }
    lo.ammo = ammo;
    lo.medical = medical;
    lo.throwable = throwable;
    lo.tools = tools;
    return next;
  }

  private moveStashItem(uid: string, x: number, y: number): void {
    const stack = this.save.stash.items.find((entry) => entry.uid === uid);
    if (stack === undefined) return;
    if (stack.x === x && stack.y === y) return;
    if (!Number.isInteger(x) || !Number.isInteger(y)) return;
    const next = cloneSaveData(this.save);
    const nextStack = next.stash.items.find((entry) => entry.uid === uid);
    if (nextStack === undefined) return;
    if (!canPlace(next.stash, nextStack, x, y, nextStack.rotated, uid)) {
      this.toast('这里放不下：位置被占用或超出仓库边界', 'warn');
      return;
    }
    if (!moveItem(next.stash, uid, x, y, nextStack.rotated)) {
      this.toast('这里放不下：位置被占用或超出仓库边界', 'warn');
      return;
    }
    this.commitSave(next);
    this.sound.play('ui');
  }

  private rotateStashItem(uid: string): void {
    const stack = this.save.stash.items.find((entry) => entry.uid === uid);
    if (stack === undefined) return;
    let def;
    try {
      def = getItemDef(stack.itemId);
    } catch {
      return;
    }
    if (!def.rotatable) {
      this.toast(`${def.name} 不可旋转`, 'info');
      return;
    }
    const next = cloneSaveData(this.save);
    if (!rotateItemAt(next.stash, uid)) {
      this.toast('旋转后放不下：请先腾出空间', 'warn');
      return;
    }
    this.commitSave(next);
    this.sound.play('ui');
  }

  // -------------------------------------------------------------------------
  // Test-only debug API (?test=1)
  // -------------------------------------------------------------------------

  private createDebugApi(): SjzDebugApi {
    return {
      getState: () => ({
        screen: this.screen,
        save: this.save,
        sim: this.sim === null ? null : this.sim.getSnapshot(),
        result: this.resultView,
        raidSeed: this.raidSeed,
        inventoryOpen: this.inventoryOpen,
        pauseOpen: this.pauseOpen,
        helpOpen: this.helpOpen,
        gunsmithOpen: this.gunsmithOpen,
        collectionOpen: this.collectionOpen,
        selectedMapId: this.getSelectedMapId(),
      }),
      startRaid: (seed, mapId) => this.startRaid(seed, mapId),
      selectMap: (mapId) => {
        if (!MAP_CATALOG.some((m) => m.id === mapId)) return false;
        this.selectMap(mapId);
        return true;
      },
      getMaps: () => MAP_CATALOG.map((m) => ({ id: m.id, name: m.name, difficulty: m.difficulty })),
      getDoors: () =>
        this.sim === null
          ? []
          : this.sim.doors.map((d) => ({
              id: d.id,
              cx: d.cx,
              cy: d.cy,
              label: d.label,
              opened: d.opened,
              lockKind: d.lock.kind,
              requiredItemId: d.lock.itemId,
            })),
      returnToBase: () => this.debugReturnToBase(),
      teleport: (x, y) => this.debugTeleport(x, y),
      getActiveExtracts: () =>
        this.sim === null
          ? []
          : this.sim.extracts
              .filter((extract) => extract.active)
              .map((extract) => ({ ...extract })),
      getContainers: () =>
        this.sim === null
          ? []
          : this.sim.containers.map((container) => ({
              id: container.id,
              kind: container.kind,
              label: container.label,
              x: container.x,
              y: container.y,
              opened: container.opened,
              completed: container.completed,
              unlocked: container.unlocked,
              lockKind: container.lock?.kind ?? null,
            })),
      startExtract: () => this.debugStartExtract(),
      openInventory: () => this.openInventory(),
      closeInventory: () => this.closeInventory(),
      togglePause: () => (this.pauseOpen ? this.closePause() : this.openPause()),
      grantMoney: (amount) => this.debugGrantMoney(amount),
      giveItem: (itemId, count) => this.debugGiveItem(itemId, count),
      giveBackpackItem: (itemId, count) => this.debugGiveBackpackItem(itemId, count),
      setAiEnabled: (enabled) => {
        if (this.sim === null) return false;
        this.sim.aiEnabled = enabled;
        return true;
      },
    };
  }

  private debugReturnToBase(): void {
    if (this.screen === 'loading') return;
    if (this.screen === 'raid' && this.sim !== null) {
      const sim = this.sim;
      if (sim.status === 'running') {
        this.inventoryOpen = false;
        this.pauseOpen = false;
        this.inventory.hide();
        this.overlay.close();
        sim.paused = false;
        sim.player.hp = 0;
        sim.update(16);
      }
      if (sim.status === 'ended') this.finishRaid();
    }
    if (this.screen === 'result') this.enterBase('nav');
  }

  private debugTeleport(x: number, y: number): boolean {
    if (this.screen !== 'raid' || this.sim === null) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const maxX = this.sim.map.width * TILE;
    const maxY = this.sim.map.height * TILE;
    this.sim.player.x = Math.min(Math.max(0, x), maxX);
    this.sim.player.y = Math.min(Math.max(0, y), maxY);
    return true;
  }

  private debugStartExtract(): boolean {
    if (this.sim === null || this.sim.status !== 'running') return false;
    if (this.inventoryOpen) this.closeInventory();
    if (this.pauseOpen) this.closePause();
    return this.sim.startExtract();
  }

  private debugGrantMoney(amount: number): number {
    if (!Number.isFinite(amount) || amount <= 0) return this.save.money;
    const next = cloneSaveData(this.save);
    next.money += Math.floor(amount);
    this.commitSave(next);
    return next.money;
  }

  private debugGiveBackpackItem(itemId: string, count: number): boolean {
    if (this.sim === null || !isItemId(itemId) || !Number.isInteger(count) || count <= 0)
      return false;
    const leftover = addItemToGrid(this.sim.backpack, itemId, count, () =>
      this.makeUid('dbg-pack'),
    );
    return leftover === 0;
  }

  private debugGiveItem(itemId: string, count: number): boolean {
    if (!isItemId(itemId) || !Number.isInteger(count) || count <= 0) return false;
    const next = cloneSaveData(this.save);
    const leftover = addItemToGrid(next.stash, itemId, count, () => this.makeUid('dbg'));
    this.commitSave(next);
    return leftover === 0;
  }
}
