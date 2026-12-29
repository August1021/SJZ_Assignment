/**
 * In-raid inventory modal (Tab): backpack 6×4, secure box 2×1 and the nearby /
 * most recently opened 4×4 container. The simulation is paused while it is open;
 * every mutation goes through RaidSimulation's public grid APIs.
 */

import type { ToastKind } from '../app/types';
import { getItemByUid, gridValue } from '../core/inventory';
import type { GridState, ItemStack } from '../core/types';
import { getItemDef, itemFootprint, QUALITY_LABELS } from '../data/items';
import type { RaidSimulation } from '../sim/RaidSimulation';
import type { ContainerEntity } from '../sim/types';
import { clear, el, formatMoney, qualityPips, type Child } from './dom';
import { buildGrid, type DragPayload } from './gridView';

export interface InventoryHost {
  getSim(): RaidSimulation | null;
  iconUrl(iconKey: string): string | null;
  toast(text: string, kind?: ToastKind): void;
  /** Close the modal through App (unpauses the simulation). */
  close(): void;
}

interface Selection {
  gridId: string;
  uid: string;
}

interface SelectedInfo {
  selection: Selection;
  grid: GridState;
  stack: ItemStack;
}

function summarizeStack(stack: ItemStack): string {
  const def = getItemDef(stack.itemId);
  return `${def.name} ×${stack.count}`;
}

export class InventoryModal {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private selected: Selection | null = null;
  private drag: DragPayload | null = null;

  constructor(
    parent: HTMLElement,
    private readonly host: InventoryHost,
  ) {
    this.panel = el('section', {
      class: 'inventory-panel',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': '背包与容器' },
    });
    this.root = el(
      'div',
      { class: 'modal-backdrop inventory-backdrop', testid: 'inventory-modal' },
      this.panel,
    );
    this.root.hidden = true;
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.host.close();
    });
    parent.appendChild(this.root);
  }

  show(): void {
    this.root.hidden = false;
    this.selected = null;
    this.drag = null;
    this.refresh();
  }

  hide(): void {
    this.root.hidden = true;
    this.selected = null;
    this.drag = null;
  }

  refresh(): void {
    const sim = this.host.getSim();
    if (sim === null) {
      this.hide();
      return;
    }
    if (this.selected !== null) {
      const grid = sim.resolveGrid(this.selected.gridId);
      if (grid === null || getItemByUid(grid, this.selected.uid) === null) this.selected = null;
    }

    const nearest = sim.getNearestContainer();
    const containerId = nearest?.id ?? sim.activeContainerId;
    const container =
      containerId === null || containerId === undefined
        ? null
        : (sim.containers.find((entry) => entry.id === containerId) ?? null);

    const backpackValue = gridValue(sim.backpack);
    const secureValue = gridValue(sim.secure);

    clear(this.panel);
    this.panel.appendChild(
      el(
        'header',
        { class: 'inv-head' },
        el(
          'div',
          { class: 'inv-title' },
          el('span', { class: 'kicker', text: 'FIELD INVENTORY // 局内暂停' }),
          el('h2', { text: '背包与容器' }),
        ),
        el(
          'div',
          { class: 'inv-head-right' },
          el(
            'span',
            { class: 'inv-value', testid: 'inv-total-value' },
            '背包 ',
            el('b', { text: formatMoney(backpackValue) }),
            ' · 安全箱 ',
            el('b', { text: formatMoney(secureValue) }),
          ),
          el(
            'button',
            {
              class: 'btn ghost small',
              testid: 'inventory-close',
              attrs: { type: 'button' },
              on: { click: () => this.host.close() },
            },
            '关闭 ',
            el('kbd', { text: 'Tab' }),
          ),
        ),
      ),
    );

    this.panel.appendChild(
      el(
        'div',
        { class: 'inv-body' },
        this.buildLeftColumn(sim),
        this.buildContainerColumn(container),
        this.buildDetailColumn(sim, container),
      ),
    );

    const footerParts: Child[] = [
      el('span', { text: '拖拽物品到目标网格可移动' }),
      el('span', { class: 'sep', text: '·' }),
      el('span', { text: '点击物品选中后用右侧按钮操作' }),
      el('span', { class: 'sep', text: '·' }),
      el('span', { text: '右键旋转' }),
      el('span', { class: 'sep', text: '·' }),
      el('span', { text: 'Esc / Tab 关闭并恢复行动' }),
    ];
    this.panel.appendChild(el('footer', { class: 'inv-foot' }, footerParts));
  }

  private buildLeftColumn(sim: RaidSimulation): HTMLElement {
    const selected = this.selected;
    const backpackGrid = buildGrid(
      {
        gridId: 'backpack',
        grid: sim.backpack,
        cell: 50,
        testid: 'inv-backpack-grid',
        itemTestid: 'inv-item',
        selectedUid: selected?.gridId === 'backpack' ? selected.uid : null,
      },
      this.gridHandlers(),
    );
    const secureGrid = buildGrid(
      {
        gridId: 'secure',
        grid: sim.secure,
        cell: 50,
        testid: 'inv-secure-grid',
        itemTestid: 'inv-item',
        selectedUid: selected?.gridId === 'secure' ? selected.uid : null,
      },
      this.gridHandlers(),
    );
    const backpackFull = sim.backpack.items.length >= sim.backpack.width * sim.backpack.height;
    return el(
      'div',
      { class: 'inv-col inv-col-left' },
      el(
        'div',
        { class: 'inv-sec-head' },
        el('h3', { text: '背包' }),
        el('span', { class: 'dim', text: `${sim.backpack.width} × ${sim.backpack.height}` }),
      ),
      backpackGrid,
      el(
        'div',
        { class: 'inv-sec-head inv-sec-head-2' },
        el('h3', { text: '安全箱' }),
        el('span', {
          class: 'dim',
          text: `${sim.secure.width} × ${sim.secure.height} · 阵亡/超时保留`,
        }),
      ),
      secureGrid,
      el(
        'p',
        { class: 'inv-note' },
        backpackFull
          ? '背包格位已满：可存入安全箱，或把物品放回容器后继续搜刮。'
          : '撤离成功：背包 + 安全箱全部入库；阵亡/超时：只保留安全箱。',
      ),
    );
  }

  private buildContainerColumn(container: ContainerEntity | null): HTMLElement {
    if (container === null) {
      return el(
        'div',
        { class: 'inv-col inv-col-mid' },
        el(
          'div',
          { class: 'inv-sec-head' },
          el('h3', { text: '容器' }),
          el('span', { class: 'dim', text: '未靠近' }),
        ),
        el(
          'div',
          { class: 'inv-placeholder', testid: 'inv-container-empty' },
          el('strong', { text: '附近没有可查看的容器' }),
          el('p', {
            text: '关闭面板后，靠近木箱 / 工具柜 / 保险箱并按住 E 搜刮；打开后重新按 Tab 即可看到容器 4×4 网格。',
          }),
        ),
      );
    }
    const isOpen = container.opened;
    const unlocked = container.unlocked !== false;
    const selected = this.selected;
    const grid = buildGrid(
      {
        gridId: container.id,
        grid: container.grid,
        cell: 50,
        testid: 'inv-container-grid',
        itemTestid: 'inv-item',
        selectedUid: selected?.gridId === container.id ? selected.uid : null,
        interactive: isOpen,
        dim: !isOpen,
      },
      this.gridHandlers(),
    );
    return el(
      'div',
      { class: 'inv-col inv-col-mid' },
      el(
        'div',
        { class: 'inv-sec-head' },
        el('h3', { text: `容器 · ${container.label}` }),
        el('span', {
          class: `dim ${isOpen ? 'good' : ''}`,
          text: isOpen ? '已开启' : unlocked ? '尚未开启' : '未解锁',
        }),
      ),
      grid,
      !isOpen
        ? el('p', {
            class: 'inv-note',
            testid: 'inv-container-locked',
            text: !unlocked
              ? container.lock?.kind === 'keycard'
                ? `上锁：需要${getItemDef(container.lock.itemId).name}（按 E 刷开）`
                : '上锁：需要撬锁片，关闭面板后按住 E 2.4 秒撬锁'
              : '尚未开启：关闭面板后按住 E 读条搜刮，开启后才能拿取物品。',
          })
        : container.grid.items.length === 0
          ? el('p', {
              class: 'inv-note',
              testid: 'inv-container-empty-note',
              text: '已搜空：这个容器没有剩余物品。',
            })
          : el('p', {
              class: 'inv-note',
              text: '点击容器物品后选择“拿取”，或直接拖到背包 / 安全箱。',
            }),
    );
  }

  private buildDetailColumn(sim: RaidSimulation, container: ContainerEntity | null): HTMLElement {
    const info = this.resolveSelected(sim);
    if (info === null) {
      return el(
        'div',
        { class: 'inv-col inv-col-right' },
        el(
          'div',
          {
            class: 'inv-detail inv-detail-empty',
            testid: 'inv-detail',
            dataset: { selected: 'none' },
          },
          el('div', { class: 'kicker', text: 'ITEM DETAIL' }),
          el('h3', { text: '选择一个物品' }),
          el(
            'ul',
            { class: 'inv-help-list' },
            el('li', {}, el('b', { text: '拿取：' }), '点击容器物品 → “拿取”自动放入背包。'),
            el('li', {}, el('b', { text: '转移：' }), '拖拽物品到背包 / 安全箱 / 容器网格。'),
            el(
              'li',
              {},
              el('b', { text: '使用：' }),
              '弹药 → 备弹；医疗 → 开始治疗；武器 → 装备并保留在网格中。',
            ),
            el('li', {}, el('b', { text: '旋转：' }), '右键物品，或选中后点“旋转”。'),
          ),
          el('p', { class: 'inv-note', text: '面板打开期间倒计时与敌人均暂停；关闭后恢复。' }),
        ),
      );
    }

    const { selection, stack } = info;
    const def = getItemDef(stack.itemId);
    const fp = itemFootprint(stack.itemId, stack.rotated);
    const isContainer = container !== null && selection.gridId === container.id;
    const url = this.host.iconUrl(def.iconKey);
    const buttons: HTMLButtonElement[] = [];
    const addButton = (
      label: string,
      testid: string,
      className: string,
      onClick: () => void,
    ): void => {
      buttons.push(
        el(
          'button',
          {
            class: className,
            testid,
            attrs: { type: 'button' },
            on: { click: () => onClick() },
          },
          label,
        ),
      );
    };

    if (isContainer && container !== null) {
      if (container.opened) {
        addButton('拿取', 'inv-take', 'btn primary small', () =>
          this.autoMove(selection.gridId, selection.uid, 'backpack'),
        );
        addButton('转入安全箱', 'inv-secure', 'btn ghost small', () =>
          this.autoMove(selection.gridId, selection.uid, 'secure'),
        );
      }
    } else if (selection.gridId === 'backpack') {
      addButton('存入安全箱', 'inv-secure', 'btn primary small', () =>
        this.autoMove('backpack', selection.uid, 'secure'),
      );
      if (container !== null && container.opened) {
        addButton('放入容器', 'inv-to-container', 'btn ghost small', () =>
          this.autoMove('backpack', selection.uid, container.id),
        );
      }
    } else if (selection.gridId === 'secure') {
      addButton('拿回背包', 'inv-to-backpack', 'btn primary small', () =>
        this.autoMove('secure', selection.uid, 'backpack'),
      );
    }

    if (
      def.category === 'weapon' ||
      def.category === 'ammo' ||
      def.category === 'medical' ||
      def.category === 'throwable'
    ) {
      const label =
        def.category === 'weapon'
          ? '装备'
          : def.category === 'ammo'
            ? '装入备弹'
            : def.category === 'throwable'
              ? '装入手雷栏'
              : '使用';
      addButton(label, 'inv-use', 'btn primary small', () => this.useSelected(selection));
    }
    if (def.rotatable) {
      addButton('旋转', 'inv-rotate', 'btn ghost small', () => this.rotateSelected(selection));
    }

    return el(
      'div',
      { class: 'inv-col inv-col-right' },
      el(
        'div',
        {
          class: 'inv-detail',
          testid: 'inv-detail',
          dataset: { selected: 'item', uid: stack.uid, itemId: stack.itemId },
        },
        el(
          'div',
          { class: 'inv-detail-head' },
          el(
            'span',
            { class: `inv-detail-icon q-${def.quality}` },
            url !== null
              ? el('img', { class: 'gicon', attrs: { src: url, alt: '', draggable: 'false' } })
              : el('span', { class: 'gicon-fallback', text: def.name.slice(0, 1) }),
          ),
          el(
            'div',
            {},
            el('div', { class: 'kicker', text: 'ITEM DETAIL' }),
            el('h3', { class: 'inv-detail-name', text: def.name }),
            el('span', {
              class: `quality-chip q-${def.quality}`,
              text: `${QUALITY_LABELS[def.quality]} ${qualityPips(def.quality)}`,
            }),
            el('span', {
              class: `item-kind-tag kind-${def.category}`,
              testid: 'item-kind-tag',
              text:
                def.category === 'collectible'
                  ? '收藏品 ◆'
                  : def.category === 'valuable'
                    ? '可出售物资'
                    : def.category === 'attachment'
                      ? '配件'
                      : def.category === 'tool'
                        ? '工具/门禁'
                        : '',
            }),
          ),
        ),
        el('p', { class: 'inv-detail-desc', text: def.description }),
        el(
          'div',
          { class: 'inv-meta' },
          el('span', { text: `数量 ×${stack.count}` }),
          el('span', { text: `占用 ${fp.width}×${fp.height}` }),
          el('span', { text: `价值 ${formatMoney(def.value * stack.count)}` }),
        ),
        el('div', { class: 'inv-actions', testid: 'inv-actions' }, buttons),
        el('p', {
          class: 'inv-note',
          text: this.selectionHint(selection, isContainer, def.rotatable),
        }),
      ),
    );
  }

  private selectionHint(selection: Selection, isContainer: boolean, rotatable: boolean): string {
    if (isContainer) return '容器物品不会自动入包；记得拿取。撤离时背包 + 安全箱全部入库。';
    if (selection.gridId === 'secure') return '安全箱物品在阵亡或超时后仍会保留。';
    if (rotatable) return '旋转会改变占用格；右键可快速旋转。';
    return '背包物品在阵亡或超时会丢失；贵重物品可存入安全箱。';
  }

  private gridHandlers(): {
    iconUrl: (key: string) => string | null;
    getDrag: () => DragPayload | null;
    setDrag: (payload: DragPayload | null) => void;
    onSelect: (grid: string, uid: string) => void;
    onContext: (grid: string, uid: string) => void;
    onDrop: (payload: DragPayload, target: string, x: number, y: number) => void;
  } {
    return {
      iconUrl: (key) => this.host.iconUrl(key),
      getDrag: () => this.drag,
      setDrag: (payload) => {
        this.drag = payload;
      },
      onSelect: (grid, uid) => {
        this.selected =
          this.selected !== null && this.selected.gridId === grid && this.selected.uid === uid
            ? null
            : { gridId: grid, uid };
        this.refresh();
      },
      onContext: (grid, uid) => {
        this.selected = { gridId: grid, uid };
        const sim = this.host.getSim();
        if (sim === null) return;
        const stackGrid = sim.resolveGrid(grid);
        const stack = stackGrid !== null ? getItemByUid(stackGrid, uid) : null;
        const def = stack !== null ? getItemDef(stack.itemId) : null;
        if (this.selected !== null && def?.rotatable === true) {
          this.rotateSelected({ gridId: grid, uid });
        } else {
          this.refresh();
        }
      },
      onDrop: (payload, target, x, y) => this.handleDrop(payload, target, x, y),
    };
  }

  private resolveSelected(sim: RaidSimulation): SelectedInfo | null {
    if (this.selected === null) return null;
    const grid = sim.resolveGrid(this.selected.gridId);
    if (grid === null) return null;
    const stack = getItemByUid(grid, this.selected.uid);
    if (stack === null) return null;
    return { selection: this.selected, grid, stack };
  }

  private findContainer(sim: RaidSimulation, gridId: string): ContainerEntity | null {
    return sim.containers.find((entry) => entry.id === gridId) ?? null;
  }

  private handleDrop(payload: DragPayload, target: string, x: number, y: number): void {
    const sim = this.host.getSim();
    this.drag = null;
    if (sim === null) return;
    const targetContainer = this.findContainer(sim, target);
    if (targetContainer !== null && !targetContainer.opened) {
      this.host.toast('容器尚未开启，无法放入', 'warn');
      this.refresh();
      return;
    }
    const ok = sim.moveStack(payload.gridId, target, payload.uid, x, y);
    if (!ok) {
      this.host.toast('无法放置：位置被占用或空间不足', 'warn');
    } else {
      this.selected = { gridId: target, uid: payload.uid };
      if (payload.gridId !== target) {
        this.host.toast(`已移动 ${this.stackLabel(sim, target, payload.uid)}`, 'info');
      }
    }
    this.refresh();
  }

  private stackLabel(sim: RaidSimulation, gridId: string, uid: string): string {
    const grid = sim.resolveGrid(gridId);
    const stack = grid !== null ? getItemByUid(grid, uid) : null;
    if (stack === null) return '物品';
    try {
      return summarizeStack(stack);
    } catch {
      return '物品';
    }
  }

  private autoMove(source: string, uid: string, target: string): void {
    const sim = this.host.getSim();
    if (sim === null) return;
    const targetContainer = this.findContainer(sim, target);
    if (targetContainer !== null && !targetContainer.opened) {
      this.host.toast('容器尚未开启，无法放入', 'warn');
      return;
    }
    const sourceGrid = sim.resolveGrid(source);
    const stack = sourceGrid !== null ? getItemByUid(sourceGrid, uid) : null;
    const before = stack !== null ? summarizeStack(stack) : '物品';
    const ok = sim.autoMoveStack(source, uid, target);
    if (!ok) {
      this.host.toast('无法转移：目标空间不足或物品不可放置', 'warn');
      this.refresh();
      return;
    }
    this.selected = { gridId: target, uid };
    this.host.toast(`已移动 ${before}`, 'info');
    this.refresh();
  }

  private rotateSelected(selection: Selection): void {
    const sim = this.host.getSim();
    if (sim === null) return;
    const ok = sim.rotateStackInGrid(selection.gridId, selection.uid);
    if (!ok) this.host.toast('旋转后放不下，请先腾出空间', 'warn');
    this.refresh();
  }

  /**
   * `useStackInGrid` refuses to run while `sim.paused` (it is a gameplay action),
   * so briefly flip the flag inside this synchronous click handler. No simulation
   * tick can interleave in the same call stack. For medical use we close the modal
   * so the channel can play out; otherwise paused is restored right after.
   */
  private useSelected(selection: Selection): void {
    const sim = this.host.getSim();
    if (sim === null || sim.status !== 'running') return;
    const grid = sim.resolveGrid(selection.gridId);
    const stack = grid !== null ? getItemByUid(grid, selection.uid) : null;
    const def = stack !== null ? getItemDef(stack.itemId) : null;
    if (def === null) return;
    sim.paused = false;
    let ok = false;
    try {
      ok = sim.useStackInGrid(selection.gridId, selection.uid);
    } finally {
      if (ok && def.category === 'medical') {
        // Leave paused=false: host.close() also unpauses, and the channel should run.
      } else {
        sim.paused = true;
      }
    }
    if (ok && def.category === 'medical') {
      this.host.toast('开始治疗：移动或受击会中断', 'info');
      this.host.close();
      return;
    }
    this.refresh();
  }
}
