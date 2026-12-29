/**
 * In-raid DOM HUD: vitals, timer, weapon/ammo, extracts, channel progress,
 * nearby-container prompt and the three-step tutorial. Reads `SimSnapshot`
 * only; all text/width writes are diffed so unchanged DOM is not touched.
 */

import type { SimSnapshot, TutorialState } from '../sim/types';
import { clamp, el, formatClock, formatMetres, formatMoney } from './dom';

export interface HudActions {
  openPause(): void;
  skipTutorial(): void;
}

export interface HudUpdateOptions {
  /** False once the player has finished or skipped the tutorial. */
  tutorialVisible: boolean;
}

interface ExtractRef {
  row: HTMLElement;
  arrow: HTMLElement;
  dist: HTMLElement;
  state: HTMLElement;
  name: HTMLElement;
}

interface TutorialRef {
  el: HTMLElement;
  mark: HTMLElement;
  key: keyof TutorialState;
}

const CHANNEL_HINTS: Record<string, string> = {
  container: '按住 E 保持搜刮，离开或受击会中断',
  extract: '留在撤离区内，离开将中断读条',
  medical: '移动或受击会中断治疗',
  unlock: '松开/离开/受击会中断 · 成功才扣 1 个撬锁片 · 会发出声响',
};

export class Hud {
  readonly root: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly armorText: HTMLElement;
  private readonly armorFill: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private readonly timer: HTMLElement;
  private readonly zone: HTMLElement;
  private readonly kills: HTMLElement;
  private readonly loot: HTMLElement;
  private readonly weapon: HTMLElement;
  private readonly weaponSlot: HTMLElement;
  private readonly ammo: HTMLElement;
  private readonly reload: HTMLElement;
  private readonly reloadFill: HTMLElement;
  private readonly med: HTMLElement;
  private readonly medSub: HTMLElement;
  private readonly grenade: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly channel: HTMLElement;
  private readonly channelLabel: HTMLElement;
  private readonly channelPct: HTMLElement;
  private readonly channelFill: HTMLElement;
  private readonly channelHint: HTMLElement;
  private readonly tutorial: HTMLElement;
  private readonly tutorialSteps: TutorialRef[];
  private readonly extracts: HTMLElement;
  private readonly extractsEmpty: HTMLElement;
  private readonly crosshair: HTMLElement;
  private readonly damageFlash: HTMLElement;
  private extractRefs = new Map<string, ExtractRef>();
  private extractsSig = '';
  private flashTimer = 0;

  constructor(
    parent: HTMLElement,
    private readonly actions: HudActions,
  ) {
    this.hpText = el('b', { testid: 'hud-hp', text: '100 / 100' });
    this.hpFill = el('i', { class: 'fill fill-hp' });
    this.armorText = el('b', { testid: 'hud-armor', text: '无护甲' });
    this.armorFill = el('i', { class: 'fill fill-armor' });
    this.staminaFill = el('i', { class: 'fill fill-stamina' });
    this.timer = el('strong', { class: 'timer', testid: 'hud-timer', text: '10:00' });
    this.zone = el('span', { testid: 'hud-zone', text: '未知区域' });
    this.kills = el('b', { testid: 'hud-kills', text: '0' });
    this.loot = el('b', { testid: 'hud-loot', text: '¥0' });
    this.weapon = el('div', { class: 'hud-weapon-name', testid: 'hud-weapon', text: '—' });
    this.weaponSlot = el('span', {
      class: 'hud-weapon-slot',
      testid: 'hud-weapon-slot',
      text: '手枪',
    });
    this.ammo = el('strong', { class: 'hud-ammo', testid: 'hud-ammo', text: '0 / 0' });
    this.reloadFill = el('i', { class: 'fill fill-reload' });
    this.reload = el(
      'div',
      { class: 'hud-reload', testid: 'hud-reload' },
      el('span', { text: '换弹中' }),
      el('div', { class: 'bar bar-thin' }, this.reloadFill),
    );
    this.reload.hidden = true;
    this.med = el('b', { testid: 'hud-med', text: '医疗 ×0' });
    this.medSub = el('span', { class: 'hud-consume-sub', text: '绷带 0 · 急救包 0' });
    this.grenade = el('b', { testid: 'hud-grenade', text: '手雷 ×0' });
    this.prompt = el('div', {
      class: 'hud-prompt',
      testid: 'hud-prompt',
      text: '',
      attrs: { 'aria-live': 'polite' },
    });
    this.prompt.hidden = true;
    this.channelLabel = el('span', { testid: 'hud-channel-label', text: '' });
    this.channelPct = el('b', { testid: 'hud-channel-pct', text: '0%' });
    this.channelFill = el('i', { class: 'fill fill-channel' });
    this.channelHint = el('span', { class: 'hud-channel-hint', testid: 'hud-channel-hint' });
    this.channel = el(
      'div',
      { class: 'hud-channel', testid: 'hud-channel' },
      el('div', { class: 'hud-channel-head' }, this.channelLabel, this.channelPct),
      el('div', { class: 'bar bar-channel' }, this.channelFill),
      this.channelHint,
    );
    this.channel.hidden = true;

    const stepSpecs: Array<{ key: keyof TutorialState; num: string; title: string; hint: string }> =
      [
        { key: 'moved', num: '1', title: '移动', hint: 'WASD' },
        { key: 'openedContainer', num: '2', title: '搜刮容器', hint: '按住 E' },
        { key: 'extractedStarted', num: '3', title: '进入撤离区并按 E', hint: '读条 8 秒' },
      ];
    this.tutorialSteps = [];
    const stepNodes: HTMLElement[] = stepSpecs.map((spec) => {
      const mark = el('span', { class: 'tut-mark', text: spec.num });
      const step = el(
        'li',
        { class: 'tut-step', dataset: { done: 'false', step: spec.key } },
        mark,
        el(
          'span',
          { class: 'tut-copy' },
          el('strong', { text: spec.title }),
          el('span', { class: 'tut-hint', text: spec.hint }),
        ),
      );
      this.tutorialSteps.push({ el: step, mark, key: spec.key });
      return step;
    });
    this.tutorial = el(
      'div',
      { class: 'hud-tutorial', testid: 'hud-tutorial' },
      el(
        'div',
        { class: 'tut-head' },
        el('span', { class: 'kicker', text: 'FIELD GUIDE // 新手引导' }),
        el(
          'button',
          {
            class: 'tut-skip',
            testid: 'tutorial-skip',
            attrs: { type: 'button', title: '隐藏新手引导' },
            on: { click: () => this.actions.skipTutorial() },
          },
          '跳过',
        ),
      ),
      el('ol', { class: 'tut-steps' }, stepNodes),
    );
    this.tutorial.hidden = true;

    this.extractsEmpty = el('div', { class: 'extract-empty', text: '暂无开放撤离点' });
    this.extracts = el('div', { class: 'hud-extract-list' }, this.extractsEmpty);
    this.crosshair = el('div', { class: 'hud-crosshair', testid: 'hud-crosshair' });
    this.crosshair.hidden = true;
    this.damageFlash = el('div', { class: 'hud-damage-flash', attrs: { 'aria-hidden': 'true' } });

    this.root = el(
      'div',
      { class: 'hud', testid: 'hud-root', attrs: { 'aria-label': '局内状态' } },
      this.damageFlash,
      el('div', { class: 'hud-vignette', attrs: { 'aria-hidden': 'true' } }),
      el(
        'div',
        { class: 'hud-top' },
        el(
          'div',
          { class: 'hud-vitals' },
          el(
            'div',
            { class: 'vital-head' },
            el('span', { class: 'vital-label', text: '生命' }),
            this.hpText,
          ),
          el('div', { class: 'bar bar-hp' }, this.hpFill),
          el(
            'div',
            { class: 'vital-sub' },
            el('span', { class: 'vital-mini-label', text: '护甲' }),
            this.armorText,
            el('div', { class: 'bar bar-armor' }, this.armorFill),
          ),
          el(
            'div',
            { class: 'vital-sub' },
            el('span', { class: 'vital-mini-label', text: '体力' }),
            el('div', { class: 'bar bar-stamina' }, this.staminaFill),
          ),
        ),
        el(
          'div',
          { class: 'hud-center' },
          el('span', { class: 'kicker', text: '行动剩余' }),
          this.timer,
          el(
            'div',
            { class: 'hud-zone-line' },
            this.zone,
            el('span', { class: 'sep', text: '·' }),
            el('span', { class: 'hud-kv' }, '击杀 ', this.kills),
            el('span', { class: 'sep', text: '·' }),
            el('span', { class: 'hud-kv' }, '背包 ', this.loot),
          ),
        ),
        el(
          'div',
          { class: 'hud-topright' },
          el(
            'button',
            {
              class: 'hud-pause-btn',
              testid: 'hud-pause',
              title: '暂停 / 操作说明（Esc）',
              attrs: { type: 'button' },
              on: { click: () => this.actions.openPause() },
            },
            '暂停',
            el('kbd', { text: 'Esc' }),
          ),
        ),
      ),
      this.tutorial,
      el(
        'div',
        { class: 'hud-extracts', testid: 'hud-extracts' },
        el(
          'div',
          { class: 'hud-extracts-head' },
          el('span', { class: 'kicker', text: 'EXTRACTS // 开放撤离点' }),
        ),
        this.extracts,
      ),
      el(
        'div',
        { class: 'hud-bottom' },
        el(
          'div',
          { class: 'hud-weapon-card' },
          el(
            'div',
            { class: 'hud-weapon-top' },
            el('span', { class: 'kicker', text: '当前武器' }),
            this.weaponSlot,
          ),
          this.weapon,
          el(
            'div',
            { class: 'hud-ammo-row' },
            this.ammo,
            el('span', { class: 'hud-ammo-sub', text: '弹匣 / 备弹' }),
          ),
          this.reload,
        ),
        el(
          'div',
          { class: 'hud-consumables' },
          el('div', { class: 'hud-consume-row' }, this.med, this.medSub),
          el('div', { class: 'hud-consume-row' }, this.grenade),
          el(
            'div',
            { class: 'hud-keyhints' },
            el('kbd', { text: '1' }),
            ' 主武器 ',
            el('kbd', { text: '2' }),
            ' 手枪 ',
            el('kbd', { text: 'R' }),
            ' 换弹 ',
            el('kbd', { text: 'Tab' }),
            ' 背包',
          ),
        ),
      ),
      el('div', { class: 'hud-center-bottom' }, this.prompt, this.channel),
      this.crosshair,
    );

    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  show(): void {
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
    this.hideCrosshair();
  }

  update(snap: SimSnapshot, options: HudUpdateOptions): void {
    const p = snap.player;
    this.setText(this.hpText, `${Math.ceil(p.hp)} / ${p.maxHp}`);
    this.setWidth(this.hpFill, p.maxHp > 0 ? p.hp / p.maxHp : 0);
    this.root.classList.toggle('low-hp', p.maxHp > 0 && p.hp / p.maxHp <= 0.28);

    if (p.armorMaxDurability > 0) {
      this.setText(
        this.armorText,
        `${Math.ceil(p.armorDurability)} / ${p.armorMaxDurability} · 减伤 ${Math.round(p.armorReduction * 100)}%`,
      );
      this.setWidth(this.armorFill, p.armorDurability / p.armorMaxDurability);
    } else {
      this.setText(this.armorText, '无护甲');
      this.setWidth(this.armorFill, 0);
    }
    this.setWidth(this.staminaFill, p.maxStamina > 0 ? p.stamina / p.maxStamina : 0);

    this.setText(this.timer, formatClock(snap.remainingMs, 'ceil'));
    this.timer.classList.toggle('urgent', snap.remainingMs <= 60_000);
    const zoneLabel =
      snap.mapName !== '' && snap.zoneName !== ''
        ? `${snap.mapName} · ${snap.zoneName}`
        : snap.zoneName || snap.mapName || '未知区域';
    this.setText(this.zone, zoneLabel);
    this.zone.title = zoneLabel;
    this.setText(this.kills, String(snap.kills));
    this.setText(this.loot, formatMoney(snap.lootValue));

    this.setText(this.weapon, p.weaponName !== '' ? p.weaponName : '空手');
    this.setText(this.weaponSlot, p.weaponSlot === 'primary' ? '主武器 · 1' : '手枪 · 2');
    this.setText(this.ammo, `${p.magAmmo} / ${p.reserveAmmo}`);
    this.ammo.classList.toggle('empty', p.magAmmo <= 0);
    this.ammo.dataset.mag = String(p.magAmmo);
    this.ammo.dataset.reserve = String(p.reserveAmmo);
    this.reload.hidden = !p.isReloading;
    if (p.isReloading) this.setWidth(this.reloadFill, p.reloadProgress);

    this.setText(this.med, `医疗 ×${p.medicalCount}`);
    const mi = p.medicalItems ?? {};
    const extras = [
      mi.med_spray ? `喷雾 ${mi.med_spray}` : '',
      mi.med_painkiller ? `镇痛 ${mi.med_painkiller}` : '',
      mi.med_stim ? `兴奋 ${mi.med_stim}` : '',
    ].filter(Boolean);
    this.setText(
      this.medSub,
      [`绷带 ${p.bandages} · 急救包 ${p.medkits}`, ...extras].filter(Boolean).join(' · '),
    );
    this.setText(this.grenade, `手雷 ×${p.grenades}`);
    this.med.title = `${this.medSub.textContent ?? ''} · 按 3 使用`;
    this.grenade.title = '按 4 投掷手雷';

    const channel = snap.channel;
    if (channel !== null) {
      this.channel.hidden = false;
      this.prompt.hidden = true;
      this.channel.dataset.kind = channel.kind;
      this.setText(this.channelLabel, channel.label);
      this.setText(this.channelPct, `${Math.round(clamp(channel.progress, 0, 1) * 100)}%`);
      this.setWidth(this.channelFill, channel.progress);
      this.setText(this.channelHint, CHANNEL_HINTS[channel.kind] ?? '');
    } else {
      this.channel.hidden = true;
      const target = snap.nearbyInteractable ?? null;
      if (target !== null) {
        this.prompt.hidden = false;
        this.setText(this.prompt, target.prompt);
        this.prompt.dataset.kind = target.kind;
        this.prompt.dataset.available = String(target.available);
        this.prompt.classList.toggle('unavailable', !target.available);
      } else if (snap.nearbyContainer !== null) {
        this.prompt.hidden = false;
        this.prompt.dataset.kind = 'container';
        this.prompt.dataset.available = 'true';
        this.prompt.classList.remove('unavailable');
        this.setText(this.prompt, `按住 E 搜刮 ${snap.nearbyContainer.label}`);
      } else {
        this.prompt.hidden = true;
        this.prompt.classList.remove('unavailable');
      }
    }

    const tc = snap.tutorial;
    if (options.tutorialVisible) {
      this.tutorial.hidden = false;
      for (const step of this.tutorialSteps) {
        const done = tc[step.key];
        step.el.dataset.done = done ? 'true' : 'false';
        step.el.classList.toggle('done', done);
        step.mark.textContent = done
          ? '✓'
          : step.key === 'moved'
            ? '1'
            : step.key === 'openedContainer'
              ? '2'
              : '3';
      }
    } else {
      this.tutorial.hidden = true;
    }

    this.updateExtracts(snap);
  }

  private updateExtracts(snap: SimSnapshot): void {
    const active = snap.activeExtracts.filter((extract) => extract.active);
    const sig = active.map((extract) => extract.id).join('|');
    if (sig !== this.extractsSig) {
      this.extractsSig = sig;
      this.extractRefs.clear();
      this.extracts.textContent = '';
      if (active.length === 0) {
        this.extracts.appendChild(this.extractsEmpty);
      }
      for (const extract of active) {
        const arrow = el('span', { class: 'extract-arrow', attrs: { 'aria-hidden': 'true' } });
        const name = el('strong', { class: 'extract-name', text: extract.name });
        const dist = el('span', { class: 'extract-dist', text: '' });
        const state = el('span', { class: 'extract-state', text: '' });
        const row = el(
          'div',
          {
            class: 'extract-row',
            testid: `hud-extract-${extract.id}`,
            dataset: { inside: 'false', extractId: extract.id },
          },
          arrow,
          el('span', { class: 'extract-main' }, name, dist),
          state,
        );
        this.extractRefs.set(extract.id, { row, arrow, dist, state, name });
        this.extracts.appendChild(row);
      }
    }

    const p = snap.player;
    for (const extract of active) {
      const ref = this.extractRefs.get(extract.id);
      if (ref === undefined) continue;
      const dx = extract.x - p.x;
      const dy = extract.y - p.y;
      const distance = Math.hypot(dx, dy);
      const inside = distance <= extract.radius;
      const angle = Math.atan2(dy, dx);
      ref.arrow.style.transform = `rotate(${angle}rad)`;
      this.setText(ref.dist, `${formatMetres(distance)} · ${inside ? '区内' : '前往'}`);
      let stateText = '前往';
      if (inside) stateText = snap.channel?.kind === 'extract' ? '撤离中…' : '就在区内';
      this.setText(ref.state, stateText);
      ref.row.dataset.inside = inside ? 'true' : 'false';
      ref.row.classList.toggle('inside', inside);
      ref.row.classList.toggle('channeling', inside && snap.channel?.kind === 'extract');
      ref.name.textContent = extract.name;
    }
  }

  flashDamage(): void {
    this.damageFlash.classList.remove('active');
    this.damageFlash.getBoundingClientRect();
    this.damageFlash.classList.add('active');
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => {
      this.damageFlash.classList.remove('active');
    }, 420);
  }

  showCrosshair(x: number, y: number): void {
    this.crosshair.hidden = false;
    this.crosshair.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  hideCrosshair(): void {
    this.crosshair.hidden = true;
  }

  private setText(node: HTMLElement, text: string): void {
    if (node.textContent !== text) node.textContent = text;
  }

  private setWidth(node: HTMLElement, ratio: number): void {
    const value = `${(clamp(ratio, 0, 1) * 100).toFixed(2)}%`;
    if (node.style.width !== value) node.style.width = value;
  }
}
