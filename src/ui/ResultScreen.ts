/** End-of-raid settlement report screen. */

import type { ResultView } from '../app/types';
import type { RaidEndReason, ItemStack } from '../core/types';
import { getItemDef } from '../data/items';
import { clear, el, formatClock, formatMoney, qualityPips } from './dom';

export interface ResultActions {
  again(): void;
  base(): void;
}

interface ReasonMeta {
  title: string;
  tone: 'success' | 'danger' | 'warn';
  sub: string;
  extractedLabel: string;
  note: string;
}

const REASON_META: Record<RaidEndReason, ReasonMeta> = {
  extracted: {
    title: '撤离成功',
    tone: 'success',
    sub: '你带着战利品穿过了封锁线。',
    extractedLabel: '带出物品',
    note: '背包与安全箱物品已入库；剩余弹药与医疗已结算。',
  },
  killed: {
    title: '行动失败',
    tone: 'danger',
    sub: '你倒在了封锁区。',
    extractedLabel: '安全箱保留',
    note: '阵亡：背包物品与已装备的初始装备已丢失；安全箱内容保留。',
  },
  timeout: {
    title: '行动超时',
    tone: 'warn',
    sub: '倒计时归零，未能在时限内撤离。',
    extractedLabel: '安全箱保留',
    note: '超时：背包物品与已装备的初始装备已丢失；安全箱内容保留。',
  },
};

export class ResultScreen {
  readonly root: HTMLElement;
  private current: ResultView | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: ResultActions,
    private readonly iconUrl: (iconKey: string) => string | null,
  ) {
    this.root = el('section', {
      class: 'screen result-screen',
      testid: 'result-screen',
      attrs: { 'aria-label': '行动结算' },
    });
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  show(view: ResultView): void {
    this.current = view;
    this.root.hidden = false;
    this.render();
  }

  hide(): void {
    this.root.hidden = true;
    this.current = null;
  }

  private render(): void {
    const view = this.current;
    if (view === null) return;
    const { summary, report, reason } = view;
    const meta = REASON_META[reason];
    clear(this.root);
    this.root.dataset.reason = reason;
    this.root.dataset.tone = meta.tone;

    const items = (stacks: ItemStack[], testid: string): HTMLElement => {
      if (stacks.length === 0) {
        return el('div', { class: 'result-items result-items-empty', testid, text: '— 无 —' });
      }
      return el(
        'div',
        { class: 'result-items', testid },
        stacks.map((stack) => {
          let def;
          try {
            def = getItemDef(stack.itemId);
          } catch {
            return el('div', { class: 'result-item' }, stack.itemId);
          }
          const url = this.iconUrl(def.iconKey);
          return el(
            'div',
            {
              class: `result-item q-${def.quality}`,
              testid: 'result-item',
              dataset: { itemId: def.id, count: String(stack.count) },
            },
            el(
              'span',
              { class: 'result-item-icon' },
              url !== null
                ? el('img', { class: 'gicon', attrs: { src: url, alt: '', draggable: 'false' } })
                : el('span', { class: 'gicon-fallback', text: def.name.slice(0, 1) }),
            ),
            el(
              'span',
              { class: 'result-item-main' },
              el(
                'span',
                { class: 'result-item-name' },
                def.name,
                el('span', {
                  class: 'result-item-q',
                  text: qualityPips(def.quality),
                  title: def.quality,
                }),
              ),
              el('span', {
                class: 'result-item-sub',
                text: `×${stack.count} · ${formatMoney(def.value * stack.count)}`,
              }),
            ),
          );
        }),
      );
    };

    const autoSold = report?.autoSoldValue ?? summary.autoSoldValue;
    const removedCount = report?.removedUids.length ?? 0;
    const delta = view.moneyAfter - view.moneyBefore;

    this.root.appendChild(
      el(
        'div',
        { class: `result-wrap tone-${meta.tone}` },
        el(
          'header',
          { class: 'result-head' },
          el(
            'div',
            {},
            el('span', { class: 'kicker', text: 'AFTER ACTION REPORT // 行动结算' }),
            el('h1', { class: 'result-title', testid: 'result-title', text: meta.title }),
            el('p', { class: 'result-sub', testid: 'result-sub', text: meta.sub }),
          ),
          el(
            'div',
            { class: 'result-stamp', attrs: { 'aria-hidden': 'true' } },
            meta.tone === 'success' ? 'EXTRACTED' : meta.tone === 'danger' ? 'K.I.A.' : 'TIMEOUT',
          ),
        ),
        el(
          'div',
          { class: 'result-stats' },
          el(
            'div',
            { class: 'result-stat' },
            el('span', { text: '行动用时' }),
            el('strong', { testid: 'result-time', text: formatClock(summary.elapsedMs, 'floor') }),
          ),
          el(
            'div',
            { class: 'result-stat' },
            el('span', { text: '击杀' }),
            el('strong', { testid: 'result-kills', text: String(summary.kills) }),
          ),
          el(
            'div',
            { class: 'result-stat' },
            el('span', { text: '带出价值' }),
            el('strong', {
              testid: 'result-loot-value',
              text: formatMoney(summary.extractedValue),
            }),
          ),
          el(
            'div',
            { class: 'result-stat' },
            el('span', { text: '安全箱保留' }),
            el('strong', {
              testid: 'result-secured-value',
              text: formatMoney(summary.securedValue),
            }),
          ),
          el(
            'div',
            { class: 'result-stat' },
            el('span', { text: '资金余额' }),
            el('strong', { testid: 'result-money', text: formatMoney(view.moneyAfter) }),
          ),
        ),
        el(
          'div',
          { class: 'result-lists' },
          el(
            'section',
            { class: 'result-list result-list-extracted' },
            el(
              'div',
              { class: 'result-list-head' },
              el('h3', { text: meta.extractedLabel }),
              el('span', { class: 'dim', text: `${summary.extractedItems.length} 件` }),
            ),
            items(summary.extractedItems, 'result-extracted'),
            el('div', {
              class: 'result-list-total',
              text: `合计 ${formatMoney(summary.extractedValue)}`,
            }),
          ),
          el(
            'section',
            { class: 'result-list result-list-lost' },
            el(
              'div',
              { class: 'result-list-head' },
              el('h3', { text: '丢失物品' }),
              el('span', { class: 'dim', text: `${summary.lostItems.length} 件` }),
            ),
            items(summary.lostItems, 'result-lost'),
            el('div', {
              class: 'result-list-total',
              text: `合计 ${formatMoney(summary.lostValue)}`,
            }),
          ),
        ),
        el(
          'div',
          { class: 'result-money-row' },
          el(
            'div',
            { class: 'result-money-main' },
            el('span', { class: 'kicker', text: '资金结算' }),
            el(
              'span',
              { class: 'result-money-flow' },
              el('span', { text: formatMoney(view.moneyBefore) }),
              el('span', { class: 'arrow', text: '→' }),
              el('b', { testid: 'result-money-after', text: formatMoney(view.moneyAfter) }),
              delta !== 0
                ? el('span', {
                    class: `result-money-delta ${delta > 0 ? 'up' : 'down'}`,
                    text: `${delta > 0 ? '+' : ''}${formatMoney(Math.abs(delta))}`,
                  })
                : null,
            ),
          ),
          el(
            'div',
            { class: 'result-money-notes' },
            el('span', { text: meta.note }),
            autoSold > 0
              ? el('span', {
                  class: 'result-autosold',
                  testid: 'result-auto-sold',
                  text: `仓库空间不足：${report?.autoSoldUnits ?? summary.autoSoldUnits} 件自动折算 +${formatMoney(autoSold)}`,
                })
              : null,
            removedCount > 0
              ? el('span', {
                  class: 'result-removed',
                  testid: 'result-removed',
                  text: `已损失出击装备 ${removedCount} 件（已从仓库移除）`,
                })
              : null,
            view.newCollection !== undefined && view.newCollection.length > 0
              ? el('span', {
                  class: 'result-autosold',
                  testid: 'result-new-collection',
                  text: `新收藏：${view.newCollection.join('、')}（已录入图鉴）`,
                })
              : null,
          ),
        ),
        el(
          'div',
          { class: 'result-actions' },
          el(
            'button',
            {
              class: 'btn ghost big',
              testid: 'result-again',
              attrs: {
                type: 'button',
                disabled: !view.ready.ready,
                title: view.ready.ready ? '使用当前整备再次进入封锁区' : view.ready.message,
              },
              on: { click: () => this.actions.again() },
            },
            '再次行动',
          ),
          el(
            'button',
            {
              class: 'btn primary big',
              testid: 'result-base',
              attrs: { type: 'button' },
              on: { click: () => this.actions.base() },
            },
            '返回基地',
            el('span', { class: 'start-arrow', text: '→', attrs: { 'aria-hidden': 'true' } }),
          ),
        ),
        el(
          'p',
          { class: 'result-hint', testid: 'result-hint' },
          view.ready.ready
            ? `${view.mapName ? `${view.mapName} · ` : ''}行动种子 ${String(view.seed)} · 再次行动将按当前整备生成新一局`
            : `${view.ready.message} — 回基地整备或领取基础装备后再出击`,
        ),
      ),
    );
  }
}
