/**
 * Base screen: stash, loadout, shop, starter-kit claim and the launch button.
 * All mutations are delegated to App via `BaseActions`; this file only renders.
 */

import type { EquipSlot, ReadyInfo, ToastKind } from '../app/types';
import {
  countInstalledMods,
  isSellBlockedByMods,
  resolveWeaponSpecForSave,
} from '../core/attachments';
import { canBuy, buyPrice, SHOP_STOCK, sellValue } from '../core/economy';
import type { ItemStack, SaveData } from '../core/types';
import { getItemDef, itemFootprint, QUALITY_LABELS } from '../data/items';
import { ENEMY_DEFS } from '../data/enemies';
import { MAP_CATALOG } from '../data/raidMaps';
import { isWeaponId, WEAPON_SPECS } from '../data/weapons';
import { clear, el, formatMoney, qualityPips, type Child } from './dom';
import { buildGrid, type DragPayload } from './gridView';

export interface BaseModel {
  save: SaveData;
  ready: ReadyInfo;
  canClaimStarter: boolean;
  muted: boolean;
  /** Selected v1.1 map id (persisted in settings.selectedMapId). */
  selectedMapId: string;
}

export interface BaseActions {
  getModel(): BaseModel;
  iconUrl(iconKey: string): string | null;
  equip(uid: string): void;
  unequip(slot: EquipSlot): void;
  supply(uid: string): void;
  sell(uid: string): void;
  buy(itemId: string): void;
  claimStarter(): void;
  autoPrep(): void;
  startRaid(): void;
  selectMap(mapId: string): void;
  openGunsmith(weaponUid?: string | null): void;
  openCollection(): void;
  toggleMute(): void;
  openHelp(): void;
  moveStashItem(uid: string, x: number, y: number): void;
  rotateStashItem(uid: string): void;
  toast(text: string, kind?: ToastKind): void;
}

const SLOT_LABELS: Record<EquipSlot, string> = {
  primary: '主武器',
  sidearm: '手枪',
  armor: '护甲',
};

function slotLabel(slot: EquipSlot): string {
  return SLOT_LABELS[slot];
}

function findStack(save: SaveData, uid: string | null): ItemStack | null {
  if (uid === null) return null;
  return save.stash.items.find((stack) => stack.uid === uid) ?? null;
}

function isUsableForSlot(stack: ItemStack | null, slot: EquipSlot): stack is ItemStack {
  if (stack === null) return false;
  try {
    const def = getItemDef(stack.itemId);
    if (slot === 'armor') return def.category === 'armor';
    if (def.category !== 'weapon' || def.weaponId === undefined || !isWeaponId(def.weaponId)) {
      return false;
    }
    return WEAPON_SPECS[def.weaponId].slot === slot;
  } catch {
    return false;
  }
}

/** Return the slot this stash stack is currently equipped in, if any. */
function equippedSlot(save: SaveData, uid: string): EquipSlot | null {
  if (save.loadout.primaryItemUid === uid) return 'primary';
  if (save.loadout.sidearmItemUid === uid) return 'sidearm';
  if (save.loadout.armorItemUid === uid) return 'armor';
  return null;
}

function itemSlot(stack: ItemStack): EquipSlot | null {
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
}

function actionButton(
  label: Child,
  testid: string,
  onClick: () => void,
  className: string,
): HTMLButtonElement {
  return el(
    'button',
    {
      class: className,
      testid,
      attrs: { type: 'button' },
      on: { click: () => onClick() },
    },
    label,
  );
}

export class BaseScreen {
  readonly root: HTMLElement;
  private selectedUid: string | null = null;
  private drag: DragPayload | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: BaseActions,
  ) {
    this.root = el('section', {
      class: 'screen base-screen',
      testid: 'base-screen',
      attrs: { 'aria-label': '行动基地' },
    });
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  show(): void {
    this.root.hidden = false;
    this.refresh();
  }

  hide(): void {
    this.root.hidden = true;
    this.drag = null;
  }

  refresh(): void {
    const model = this.actions.getModel();
    if (
      this.selectedUid !== null &&
      !model.save.stash.items.some((stack) => stack.uid === this.selectedUid)
    ) {
      this.selectedUid = null;
    }
    clear(this.root);
    this.root.appendChild(this.renderHead(model));
    this.root.appendChild(this.renderMissions(model));
    this.root.appendChild(this.renderBody(model));
    this.root.appendChild(
      el(
        'div',
        { class: 'base-foot' },
        '拖拽仓库物品整理位置 · 右键旋转 · 点击物品查看详情与操作 · 装备引用仓库物品，阵亡/超时会遗失',
      ),
    );
  }

  private renderHead(model: BaseModel): HTMLElement {
    const { save, muted } = model;
    const stat = (label: string, value: number, testid: string): HTMLElement =>
      el(
        'div',
        { class: 'stat' },
        el('dt', { text: label }),
        el('dd', { testid, text: String(value) }),
      );
    return el(
      'header',
      { class: 'base-head' },
      el(
        'div',
        { class: 'base-brand' },
        el('span', { class: 'brand-block', attrs: { 'aria-hidden': 'true' } }),
        el(
          'div',
          {},
          el('h1', { text: '行动基地' }),
          el('p', { text: 'STAGING // 整备 · 补给 · 出击' }),
        ),
      ),
      el(
        'div',
        { class: 'base-resources' },
        el(
          'div',
          { class: 'money-pill' },
          el('span', { class: 'k', text: '资金' }),
          el('strong', { testid: 'base-money', text: formatMoney(save.money) }),
        ),
        el(
          'dl',
          { class: 'stats-line' },
          stat('行动', save.stats.raids, 'stat-raids'),
          stat('撤离', save.stats.extracts, 'stat-extracts'),
          stat('阵亡', save.stats.deaths, 'stat-deaths'),
          stat('超时', save.stats.timeouts, 'stat-timeouts'),
          stat('击杀', save.stats.kills, 'stat-kills'),
        ),
        el(
          'button',
          {
            class: 'btn ghost small',
            testid: 'base-mute',
            title: muted ? '点击开启音效' : '点击静音',
            attrs: { type: 'button', 'aria-pressed': muted ? 'true' : 'false' },
            on: { click: () => this.actions.toggleMute() },
          },
          `音效 · ${muted ? '静音' : '开启'}`,
        ),
        el(
          'button',
          {
            class: 'btn ghost small',
            testid: 'collection-open',
            attrs: { type: 'button', 'aria-label': '打开收藏图鉴' },
            on: { click: () => this.actions.openCollection() },
          },
          `图鉴 ${this.foundCollectibles(model.save)}`,
        ),
        el(
          'button',
          {
            class: 'btn ghost small',
            testid: 'base-help',
            attrs: { type: 'button' },
            on: { click: () => this.actions.openHelp() },
          },
          '操作说明',
        ),
      ),
    );
  }

  private foundCollectibles(save: SaveData): string {
    const found = save.collection ?? {};
    const collectibleIds = Object.keys(save.collection ?? {});
    const count = Object.keys(found).filter((id) => found[id] === true).length;
    return `${count}/${Math.max(6, collectibleIds.length)}`;
  }

  private renderMissions(model: BaseModel): HTMLElement {
    const current = MAP_CATALOG.find((m) => m.id === model.selectedMapId) ?? MAP_CATALOG[0];
    if (current === undefined) return el('div');
    const riskLabel = (r: string): string => (r === 'low' ? '低' : r === 'medium' ? '中' : '高');
    return el(
      'section',
      { class: 'mission-strip panel', testid: 'mission-strip' },
      el(
        'div',
        { class: 'mission-label' },
        el('strong', { text: '行动地图' }),
        el('small', { class: 'dim', text: '每局随机' }),
      ),
      el(
        'div',
        { class: 'mission-cards' },
        MAP_CATALOG.map((entry) => {
          const selected = entry.id === current.id;
          const stars = `${'★'.repeat(entry.difficulty)}${'☆'.repeat(Math.max(0, 5 - entry.difficulty))}`;
          const enemyNames = entry.enemyKinds
            .map((k) => ENEMY_DEFS[k]?.name ?? k)
            .slice(0, 3)
            .join('·');
          return el(
            'button',
            {
              class: `map-card${selected ? ' selected' : ''}`,
              testid: `map-card-${entry.id}`,
              dataset: { mapId: entry.id, selected: String(selected) },
              attrs: {
                type: 'button',
                'aria-pressed': selected ? 'true' : 'false',
                'aria-label': `${entry.name}，难度 ${entry.difficulty}/5`,
              },
              on: { click: () => this.actions.selectMap(entry.id) },
            },
            el(
              'span',
              { class: 'map-card-top' },
              el('strong', { text: entry.name }),
              el('b', { class: 'map-stars', text: stars }),
            ),
            el(
              'span',
              { class: 'map-card-sub' },
              `${enemyNames || '安全区'} · 风险${riskLabel(entry.risk)}`,
            ),
          );
        }),
      ),
      el(
        'div',
        {
          class: 'map-detail',
          testid: 'map-detail',
          title: `${current.recommendText} ｜ ${current.lootHint}`,
        },
        el('span', { testid: 'map-detail-recommended', text: `推荐：${current.recommendText}` }),
        el('span', { class: 'dim', testid: 'map-detail-loot', text: `掉落：${current.lootHint}` }),
        current.difficulty >= 3
          ? el('span', {
              class: 'map-warning',
              testid: 'map-warning',
              text: '建议携带主武器与护甲（仍可进入）',
            })
          : null,
      ),
    );
  }

  private renderBody(model: BaseModel): HTMLElement {
    return el(
      'div',
      { class: 'base-body' },
      this.renderStash(model),
      this.renderLoadout(model),
      this.renderShop(model),
    );
  }

  private renderStash(model: BaseModel): HTMLElement {
    const { save } = model;
    let usedCells = 0;
    for (const stack of save.stash.items) {
      const fp = itemFootprint(stack.itemId, stack.rotated);
      usedCells += fp.width * fp.height;
    }
    const totalCells = save.stash.width * save.stash.height;

    const grid = buildGrid(
      {
        gridId: 'stash',
        grid: save.stash,
        cell: 32,
        testid: 'stash-grid',
        itemTestid: 'stash-item',
        selectedUid: this.selectedUid,
      },
      {
        iconUrl: (key) => this.actions.iconUrl(key),
        getDrag: () => this.drag,
        setDrag: (payload) => {
          this.drag = payload;
        },
        onSelect: (_gridId, uid) => {
          this.selectedUid = this.selectedUid === uid ? null : uid;
          this.refresh();
        },
        onDrop: (payload, _gridId, x, y) => {
          this.drag = null;
          this.actions.moveStashItem(payload.uid, x, y);
        },
        onContext: (_gridId, uid) => {
          this.selectedUid = uid;
          this.actions.rotateStashItem(uid);
          this.refresh();
        },
      },
    );

    const selected =
      this.selectedUid === null
        ? null
        : (save.stash.items.find((stack) => stack.uid === this.selectedUid) ?? null);

    return el(
      'section',
      { class: 'panel stash-panel' },
      el(
        'div',
        { class: 'panel-head' },
        el('h2', { text: '仓库' }),
        el('span', {
          class: 'dim',
          text: `${save.stash.width} × ${save.stash.height} · 已用 ${usedCells} / ${totalCells} 格`,
        }),
      ),
      grid,
      this.renderDetail(save, selected),
    );
  }

  private renderDetail(save: SaveData, stack: ItemStack | null): HTMLElement {
    if (stack === null) {
      return el(
        'div',
        { class: 'item-detail empty', testid: 'detail-panel', dataset: { selected: 'none' } },
        el('div', { class: 'detail-empty-title', text: '未选择物品' }),
        el('p', {
          class: 'detail-empty-hint',
          text: '点击仓库中的物品查看详情；拖拽可整理位置，右键可旋转。',
        }),
      );
    }
    let def;
    try {
      def = getItemDef(stack.itemId);
    } catch {
      return el('div', { class: 'item-detail empty', testid: 'detail-panel' }, '未知物品');
    }
    const fp = itemFootprint(stack.itemId, stack.rotated);
    const equipped = equippedSlot(save, stack.uid);
    const url = this.actions.iconUrl(def.iconKey);

    const actionChildren: HTMLElement[] = [];
    if (def.category === 'weapon') {
      actionChildren.push(
        actionButton(
          '改装配件',
          'action-gunsmith',
          () => this.actions.openGunsmith(stack.uid),
          'btn primary small',
        ),
      );
    }
    if (def.category === 'weapon' || def.category === 'armor') {
      const slot = itemSlot(stack);
      if (equipped !== null) {
        actionChildren.push(
          actionButton(
            `卸下${slotLabel(equipped)}`,
            'action-unequip',
            () => this.actions.unequip(equipped),
            'btn ghost small',
          ),
        );
      } else if (slot !== null) {
        actionChildren.push(
          actionButton(
            slot === 'primary' ? '装备为主武器' : slot === 'sidearm' ? '装备为手枪' : '装备护甲',
            'action-equip',
            () => this.actions.equip(stack.uid),
            'btn primary small',
          ),
        );
      }
    }
    if (
      def.category === 'ammo' ||
      def.category === 'medical' ||
      def.category === 'throwable' ||
      (def.category === 'tool' && stack.itemId === 'lockpick')
    ) {
      actionChildren.push(
        actionButton(
          `补给（×${stack.count}）`,
          'action-supply',
          () => this.actions.supply(stack.uid),
          'btn primary small',
        ),
      );
    }
    const sellButton = actionButton(
      `出售 +${formatMoney(sellValue(def.id, stack.count))}`,
      'action-sell',
      () => this.actions.sell(stack.uid),
      'btn gold small',
    );
    if (equipped !== null) {
      sellButton.disabled = true;
      sellButton.title = '已装备的物品需先卸下才能出售';
    } else if (isSellBlockedByMods(save, stack.uid)) {
      sellButton.disabled = true;
      sellButton.title = '装有配件或已安装在其他武器上：请先在枪匠中卸下再出售';
    }
    actionChildren.push(sellButton);

    return el(
      'div',
      {
        class: 'item-detail',
        testid: 'detail-panel',
        dataset: { selected: 'item', uid: stack.uid, itemId: stack.itemId },
      },
      el(
        'div',
        { class: 'detail-main' },
        el(
          'div',
          { class: `detail-icon q-${def.quality}` },
          url !== null
            ? el('img', { class: 'gicon', attrs: { src: url, alt: '', draggable: 'false' } })
            : el('span', { class: 'gicon-fallback', text: def.name.slice(0, 1) }),
        ),
        el(
          'div',
          { class: 'detail-info' },
          el(
            'div',
            { class: 'detail-name-row' },
            el('strong', { class: 'detail-name', text: def.name }),
            el('span', {
              class: `quality-chip q-${def.quality}`,
              text: `${QUALITY_LABELS[def.quality]} ${qualityPips(def.quality)}`,
            }),
            def.category === 'collectible' ||
              def.category === 'valuable' ||
              def.category === 'attachment'
              ? el('span', {
                  class: 'item-kind-tag',
                  testid: 'item-kind-tag',
                  text:
                    def.category === 'collectible'
                      ? '收藏品 ◆'
                      : def.category === 'valuable'
                        ? '可出售物资'
                        : '配件',
                })
              : null,
            equipped !== null
              ? el('span', { class: 'equipped-flag', text: `已装备 · ${slotLabel(equipped)}` })
              : null,
          ),
          el('p', { class: 'detail-desc', text: def.description }),
          el(
            'div',
            { class: 'detail-meta' },
            el('span', { text: `占用 ${fp.width}×${fp.height}` }),
            el('span', { text: `数量 ×${stack.count}` }),
            el('span', { text: `单价 ${formatMoney(def.value)}` }),
            el('span', { text: `合计 ${formatMoney(def.value * stack.count)}` }),
          ),
        ),
      ),
      el('div', { class: 'detail-actions' }, actionChildren),
    );
  }

  private renderLoadout(model: BaseModel): HTMLElement {
    const { save, ready, canClaimStarter } = model;
    const slotRow = (slot: EquipSlot, keyLabel: string): HTMLElement => {
      const uid =
        slot === 'primary'
          ? save.loadout.primaryItemUid
          : slot === 'sidearm'
            ? save.loadout.sidearmItemUid
            : save.loadout.armorItemUid;
      const raw = findStack(save, uid);
      const stack = isUsableForSlot(raw, slot) ? raw : null;
      const def = stack !== null ? getItemDef(stack.itemId) : null;
      const url = def !== null ? this.actions.iconUrl(def.iconKey) : null;
      let sub = '';
      if (def !== null) {
        if (slot === 'armor' && def.armor !== undefined) {
          sub = `减伤 ${Math.round(def.armor.reduction * 100)}% · 耐久 ${def.armor.durability}`;
        } else if (stack !== null && def.weaponId !== undefined && isWeaponId(def.weaponId)) {
          const spec = resolveWeaponSpecForSave(save, stack.itemId, stack.uid);
          sub = `伤害 ${spec.damage} · 弹匣 ${spec.magazineSize}${countInstalledMods(save, stack.uid) > 0 ? ` · 配件 ${countInstalledMods(save, stack.uid)}` : ''}`;
        }
      }
      return el(
        'div',
        {
          class: `slot-row${stack !== null ? ' filled' : ''}`,
          testid: `loadout-${slot}`,
          dataset: { filled: stack !== null ? 'true' : 'false' },
        },
        el('span', { class: 'slot-key', text: keyLabel, attrs: { 'aria-hidden': 'true' } }),
        el(
          'span',
          { class: `slot-icon${def !== null ? ` q-${def.quality}` : ''}` },
          url !== null && stack !== null
            ? el('img', { class: 'gicon', attrs: { src: url, alt: '', draggable: 'false' } })
            : el('span', { class: 'slot-empty-glyph', text: '—' }),
        ),
        el(
          'span',
          { class: 'slot-info' },
          el('span', {
            class: 'slot-label',
            text: `${slotLabel(slot)}${slot !== 'armor' ? ` · ${keyLabel}` : ''}`,
          }),
          el('strong', { class: 'slot-name', text: def?.name ?? '未装备' }),
          sub !== '' ? el('span', { class: 'slot-sub', text: sub }) : null,
        ),
        stack !== null
          ? el(
              'button',
              {
                class: 'slot-clear',
                testid: `slot-unequip-${slot}`,
                title: `卸下${slotLabel(slot)}`,
                attrs: { type: 'button', 'aria-label': `卸下${slotLabel(slot)}` },
                on: { click: () => this.actions.unequip(slot) },
              },
              '✕',
            )
          : null,
      );
    };

    const ammo = save.loadout.ammo;
    const medical = save.loadout.medical;
    const throwable = save.loadout.throwable;
    const selectedMap = MAP_CATALOG.find((m) => m.id === model.selectedMapId) ?? MAP_CATALOG[0];
    const carryRow = (
      kind: string,
      testid: string,
      entries: Array<[string, number]>,
    ): HTMLElement =>
      el(
        'div',
        { class: 'carry-row', testid },
        el('span', { class: 'carry-k', text: kind }),
        el(
          'span',
          { class: 'carry-v' },
          ...entries.map(([name, count]) =>
            el('span', { class: 'carry-pill' }, name, el('b', { text: `×${count}` })),
          ),
        ),
      );

    return el(
      'section',
      { class: 'panel loadout-panel' },
      el(
        'div',
        { class: 'panel-head' },
        el('h2', { text: '整备' }),
        el('span', { class: 'dim', text: '出击配置' }),
      ),
      el(
        'div',
        { class: 'slots' },
        slotRow('primary', '1'),
        slotRow('sidearm', '2'),
        slotRow('armor', 'A'),
      ),
      el(
        'div',
        { class: 'panel-subhead' },
        el('h3', { text: '随身补给' }),
        el('span', { class: 'dim', text: '失败会遗失' }),
      ),
      el(
        'div',
        { class: 'carry-grid' },
        carryRow('弹药', 'carry-ammo', [
          ['9mm', ammo.ammo_pistol ?? 0],
          ['7.62', ammo.ammo_rifle ?? 0],
          ['5.56', ammo.ammo_556 ?? 0],
          ['霰弹', ammo.ammo_shell ?? 0],
          ['重弹', ammo.ammo_heavy ?? 0],
        ]),
        carryRow('医疗', 'carry-medical', [
          ['绷带', medical.med_bandage ?? 0],
          ['急救包', medical.medkit ?? 0],
          ['喷雾', medical.med_spray ?? 0],
          ['镇痛', medical.med_painkiller ?? 0],
          ['兴奋', medical.med_stim ?? 0],
        ]),
        carryRow('投掷', 'carry-throwable', [['破片罐', throwable.grenade ?? 0]]),
        carryRow('工具', 'carry-tools', [['撬锁片', (save.loadout.tools ?? {}).lockpick ?? 0]]),
      ),
      el(
        'div',
        { class: 'prep-actions' },
        canClaimStarter
          ? actionButton(
              '领取基础装备',
              'claim-starter',
              () => this.actions.claimStarter(),
              'btn gold small claim-btn',
            )
          : null,
        actionButton('一键整备', 'auto-prep', () => this.actions.autoPrep(), 'btn ghost small'),
        actionButton(
          '枪匠 · 配件',
          'gunsmith-open',
          () => this.actions.openGunsmith(),
          'btn ghost small',
        ),
      ),
      canClaimStarter
        ? el('p', {
            class: 'claim-hint',
            text: '仓库里没有可用装备：可免费领取基础装备（手枪 + 24 发 + 2 绷带）。',
          })
        : null,
      el(
        'div',
        {
          class: `ready-box ${ready.ready ? 'ok' : 'bad'}`,
          testid: 'ready-state',
          dataset: { ready: ready.ready ? 'true' : 'false' },
        },
        el('span', { class: 'ready-dot', attrs: { 'aria-hidden': 'true' } }),
        el(
          'div',
          { class: 'ready-text' },
          el('strong', { text: ready.ready ? '装备就绪' : '尚未就绪' }),
          el('span', { class: 'ready-msg', text: ready.message }),
        ),
      ),
      ready.hint !== ''
        ? el('p', { class: 'ready-note', testid: 'ready-hint', text: ready.hint })
        : null,
      el(
        'button',
        {
          class: 'btn primary xl start-btn',
          testid: 'start-raid',
          attrs: {
            type: 'button',
            disabled: !ready.ready,
            title: ready.ready ? `进入 ${selectedMap?.name ?? '封锁区'}，开始行动` : ready.message,
            'data-map-id': selectedMap?.id ?? '',
          },
          on: { click: () => this.actions.startRaid() },
        },
        el('span', { text: `开始行动 · ${selectedMap?.name ?? '封锁区'}` }),
        el('span', { class: 'start-arrow', text: '→', attrs: { 'aria-hidden': 'true' } }),
      ),
    );
  }

  private renderShop(model: BaseModel): HTMLElement {
    const { save } = model;
    const rows: HTMLElement[] = SHOP_STOCK.map((itemId) => {
      const def = getItemDef(itemId);
      const url = this.actions.iconUrl(def.iconKey);
      const price = buyPrice(itemId, 1);
      const affordable = canBuy(save, itemId, 1);
      return el(
        'div',
        {
          class: 'shop-row',
          testid: `shop-item-${itemId}`,
          dataset: { itemId, affordable: affordable ? 'true' : 'false' },
        },
        el(
          'span',
          { class: `shop-icon q-${def.quality}` },
          url !== null
            ? el('img', { class: 'gicon', attrs: { src: url, alt: '', draggable: 'false' } })
            : el('span', { class: 'gicon-fallback', text: def.name.slice(0, 1) }),
        ),
        el(
          'span',
          { class: 'shop-info' },
          el('strong', { text: def.name }),
          el('span', {
            class: 'shop-sub',
            text: `${QUALITY_LABELS[def.quality]} ${qualityPips(def.quality)} · 基础值 ${formatMoney(def.value)}`,
          }),
        ),
        el(
          'button',
          {
            class: 'btn ghost small buy-btn',
            testid: `shop-buy-${itemId}`,
            title: affordable ? `购买 ${def.name}` : '资金不足',
            attrs: { type: 'button', disabled: !affordable },
            on: { click: () => this.actions.buy(itemId) },
          },
          formatMoney(price),
        ),
      );
    });
    return el(
      'section',
      { class: 'panel shop-panel' },
      el(
        'div',
        { class: 'panel-head' },
        el('h2', { text: '商人' }),
        el('span', { class: 'dim', text: '回收 70%' }),
      ),
      el('div', { class: 'shop-list' }, rows),
      el(
        'p',
        { class: 'shop-tip' },
        '购买后直接送入仓库；出售在左侧选中物品后进行。买入价不低于基础价值，回收价为 70%，差价防刷。',
      ),
    );
  }
}
