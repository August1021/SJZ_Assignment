/** Pause / control-manual overlay (Esc in raid, "操作说明" in base). */

import { clear, el, type Child } from './dom';

export type OverlayMode = 'pause' | 'help';

export interface OverlayActions {
  resume(): void;
  closeHelp(): void;
  toggleMute(): void;
  getMuted(): boolean;
  abandonRaid(): void;
}

const CONTROLS: Array<[string, string]> = [
  ['W A S D / 方向键', '八方向移动'],
  ['鼠标移动', '瞄准；角色面向指针'],
  ['鼠标左键（可按住）', '射击'],
  ['R', '换弹（保留弹匣内余弹）'],
  ['Shift（按住）', '冲刺；消耗体力，停下后恢复'],
  ['E', '交互：搜刮 / 刷门卡 / 撬锁 / 撤离区内开始撤离'],
  ['Tab', '背包与容器（打开时暂停）'],
  ['1 / 2', '切换主武器 / 手枪'],
  ['3 / 4', '使用医疗品 / 投掷手雷'],
  ['Esc', '暂停 / 关闭当前面板'],
  ['撤离', '留在绿色撤离区读条 8 秒；离开或阵亡会中断'],
  ['战利品', '撤离成功全部入库；阵亡/超时只保留安全箱'],
  ['门禁', '门卡持有不消耗；撬锁/搜刮按住 E；缺卡/缺工具只提示'],
];

export class PauseOverlay {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private mode: OverlayMode | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: OverlayActions,
  ) {
    this.panel = el('div', {
      class: 'overlay-panel',
      attrs: { role: 'dialog', 'aria-modal': 'true' },
    });
    this.root = el('div', { class: 'modal-backdrop overlay-backdrop' }, this.panel);
    this.root.hidden = true;
    this.root.addEventListener('click', (event) => {
      if (event.target !== this.root) return;
      if (this.mode === 'pause') this.actions.resume();
      else if (this.mode === 'help') this.actions.closeHelp();
    });
    parent.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.mode !== null;
  }

  open(mode: OverlayMode, seed?: string | number): void {
    this.mode = mode;
    this.root.hidden = false;
    this.root.dataset.mode = mode;
    this.root.setAttribute('data-testid', mode === 'pause' ? 'pause-overlay' : 'help-overlay');
    this.render(seed);
  }

  close(): void {
    this.mode = null;
    this.root.hidden = true;
    delete this.root.dataset.mode;
    clear(this.panel);
  }

  refreshMute(): void {
    const muted = this.actions.getMuted();
    for (const button of this.panel.querySelectorAll<HTMLElement>('[data-mute-label]')) {
      button.textContent = muted ? '音效：静音' : '音效：开启';
      button.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  }

  private render(seed?: string | number): void {
    if (this.mode === null) return;
    const isPause = this.mode === 'pause';
    const muted = this.actions.getMuted();
    clear(this.panel);

    const controls: HTMLElement[] = CONTROLS.map(([keys, desc]) =>
      el(
        'div',
        { class: 'ctrl-row' },
        el('span', { class: 'ctrl-keys' }, el('kbd', { text: keys })),
        el('span', { class: 'ctrl-desc', text: desc }),
      ),
    );

    const headChildren: Child[] = [
      el('span', {
        class: 'kicker',
        text: isPause ? 'PAUSED // 行动暂停' : 'FIELD MANUAL // 操作说明',
      }),
      el('h2', { text: isPause ? '行动暂停' : '操作说明' }),
      el('p', {
        text: isPause
          ? '倒计时与敌人已暂停。关闭本面板后继续行动。'
          : '在封锁区内生存、搜刮并撤离。关闭本面板返回基地。',
      }),
    ];

    this.panel.appendChild(
      el(
        'div',
        { class: 'overlay-head' },
        headChildren,
        isPause ? el('div', { class: 'overlay-stamp', text: 'PAUSED' }) : null,
      ),
    );
    this.panel.appendChild(el('div', { class: 'controls-grid' }, controls));
    this.panel.appendChild(
      el(
        'div',
        { class: 'overlay-actions' },
        isPause
          ? el(
              'button',
              {
                class: 'btn ghost danger',
                testid: 'pause-abandon',
                attrs: {
                  type: 'button',
                  title: '放弃本次行动：按阵亡结算并按当前装备损失处理',
                },
                on: {
                  click: () => this.actions.abandonRaid(),
                },
              },
              '放弃行动（按阵亡结算）',
            )
          : null,
        el(
          'button',
          {
            class: 'btn ghost',
            testid: isPause ? 'pause-mute' : 'help-mute',
            attrs: {
              type: 'button',
              'data-mute-label': 'true',
              'aria-pressed': muted ? 'true' : 'false',
            },
            on: {
              click: () => {
                this.actions.toggleMute();
                this.refreshMute();
              },
            },
          },
          muted ? '音效：静音' : '音效：开启',
        ),
        el(
          'button',
          {
            class: 'btn primary',
            testid: isPause ? 'pause-resume' : 'help-close',
            attrs: { type: 'button' },
            on: {
              click: () => {
                if (isPause) this.actions.resume();
                else this.actions.closeHelp();
              },
            },
          },
          isPause ? '继续行动' : '关闭',
          isPause ? el('kbd', { text: 'Esc' }) : null,
        ),
      ),
    );
    this.panel.appendChild(
      el(
        'p',
        { class: 'overlay-tip' },
        isPause && seed !== undefined
          ? `行动种子 ${String(seed)} · 暂停中不会消耗倒计时`
          : '提示：搜索容器、搜集物资后，前往 HUD 右侧列出的已开放撤离点，按 E 并停留 8 秒。',
      ),
    );
  }
}
