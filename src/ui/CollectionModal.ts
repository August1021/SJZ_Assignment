/** Collection archive modal for the v1.1 "旧城拾遗" six-piece set. */

import type { ItemDef, SaveData } from '../core/types';
import { ITEM_DEFS } from '../data/items';
import { el, clear, qualityName, qualityPips } from './dom';

export interface CollectionActions {
  getSave(): SaveData;
  iconUrl(iconKey: string): string | null;
  close(): void;
}

const COLLECTIBLES: readonly ItemDef[] = Object.values(ITEM_DEFS)
  .filter((def) => def.category === 'collectible')
  .sort((a, b) => (a.collectible?.order ?? 99) - (b.collectible?.order ?? 99));

function sourceHint(order: number): string {
  switch (order) {
    case 1:
      return '来源：D2+ 工具柜/保险箱';
    case 2:
      return '来源：D2+ 保险箱/高级敌人';
    case 3:
      return '来源：D3+ 保险箱/精英';
    case 4:
      return '来源：D3+ 高风险保险箱';
    case 5:
      return '来源：D4+ 锁区/高级敌人';
    default:
      return '来源：D5 高价值区与精英';
  }
}

export class CollectionModal {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private openState = false;

  constructor(
    parent: HTMLElement,
    private readonly actions: CollectionActions,
  ) {
    this.panel = el('div', {
      class: 'inventory-panel collection-panel',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': '收藏图鉴' },
    });
    this.root = el(
      'div',
      { class: 'modal-backdrop inventory-backdrop collection-backdrop' },
      this.panel,
    );
    this.root.dataset.testid = 'collection-modal';
    this.root.hidden = true;
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.actions.close();
    });
    parent.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.openState;
  }

  show(): void {
    this.openState = true;
    this.root.hidden = false;
    this.render();
  }

  hide(): void {
    this.openState = false;
    this.root.hidden = true;
    clear(this.panel);
  }

  render(): void {
    if (!this.openState) return;
    const save = this.actions.getSave();
    const collection = save.collection ?? {};
    const foundCount = COLLECTIBLES.filter((d) => collection[d.id] === true).length;
    clear(this.panel);

    this.panel.appendChild(
      el(
        'div',
        { class: 'inv-head' },
        el(
          'div',
          { class: 'inv-title' },
          el('span', { class: 'kicker', text: 'ARCHIVE // 仅记录已安全带出的收藏品' }),
          el('h2', { text: '收藏图鉴' }),
        ),
        el(
          'div',
          { class: 'inv-head-right' },
          el(
            'button',
            {
              class: 'btn ghost small',
              testid: 'collection-close',
              attrs: { type: 'button' },
              on: { click: () => this.actions.close() },
            },
            '关闭',
          ),
        ),
      ),
    );

    this.panel.appendChild(
      el(
        'div',
        { class: 'collection-progress-wrap', testid: 'collection-progress' },
        el('strong', { text: `已收藏 ${foundCount} / ${COLLECTIBLES.length}` }),
        el(
          'div',
          { class: 'collection-progress-bar' },
          el('span', {
            style: { width: `${(foundCount / Math.max(1, COLLECTIBLES.length)) * 100}%` },
          }),
        ),
      ),
    );

    this.panel.appendChild(
      el(
        'div',
        { class: 'collection-grid' },
        COLLECTIBLES.map((def) => {
          const found = collection[def.id] === true;
          const url = this.actions.iconUrl(def.iconKey);
          return el(
            'div',
            {
              class: `collection-card${found ? ' found' : ' unknown'}`,
              testid: 'collection-card',
              dataset: { itemId: def.id, found: String(found) },
            },
            el(
              'div',
              { class: 'collection-icon' },
              url !== null
                ? el('img', {
                    class: 'gicon',
                    attrs: { src: url, alt: found ? def.name : '未知收藏', draggable: 'false' },
                  })
                : el('span', { text: found ? '◆' : '◇' }),
            ),
            el(
              'div',
              { class: 'collection-card-body' },
              el('strong', { text: found ? def.name : '???' }),
              el('span', {
                class: `quality-chip q-${def.quality}`,
                text: `${qualityName(def.quality)} ${qualityPips(def.quality)}`,
              }),
              found ? el('span', { class: 'collection-found-flag', text: '✓ 已收藏' }) : null,
              el('small', {
                class: 'dim',
                text: found
                  ? `${def.description}（¥${def.value}）`
                  : sourceHint(def.collectible?.order ?? 0),
              }),
            ),
          );
        }),
      ),
    );
  }
}
