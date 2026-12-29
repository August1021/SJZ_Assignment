/** Gunsmith modal: button-only weapon attachment installation, removal and preview. */

import type { AttachmentSlot, SaveData, WeaponClass, WeaponSpec } from '../core/types';
import { getItemDef } from '../data/items';
import { clear, el, qualityName, qualityPips, type Child } from './dom';

export interface EffectiveWeaponSpec extends WeaponSpec {
  readonly noiseMul: number;
}

export interface GunsmithActions {
  getSave(): SaveData;
  iconUrl(iconKey: string): string | null;
  /** Base spec without attachments (for preview). */
  resolveBaseSpec(itemId: string): EffectiveWeaponSpec;
  /** Effective spec with all installed mods for this weapon stack. */
  resolveSpec(itemId: string, weaponUid: string): EffectiveWeaponSpec;
  install(weaponUid: string, attachmentUid: string): void;
  detach(weaponUid: string, slot: AttachmentSlot): void;
  close(): void;
}

const CLASS_LABELS: Readonly<Record<WeaponClass, string>> = {
  pistol: '手枪',
  smg: '冲锋枪',
  shotgun: '霰弹枪',
  carbine: '卡宾枪',
  rifle: '步枪',
  assault: '突击步枪',
  dmr: '精确步枪',
  sniper: '狙击步枪',
  lmg: '轻机枪',
};

const MOD_LABELS: Readonly<Record<string, string>> = {
  damagePct: '伤害',
  spreadAdd: '散布',
  fireIntervalPct: '射速间隔',
  magazineAdd: '弹匣',
  reloadPct: '换弹',
  rangePct: '射程',
  noisePct: '噪音',
};

const SLOT_LABELS: Readonly<Record<AttachmentSlot, string>> = {
  sight: '瞄具',
  muzzle: '枪口',
  magazine: '弹匣',
  grip: '握把',
  stock: '枪托',
};
const SLOTS: readonly AttachmentSlot[] = ['sight', 'muzzle', 'magazine', 'grip', 'stock'];

function icon(url: string | null, alt: string): Child {
  return url !== null
    ? el('img', { class: 'gicon', attrs: { src: url, alt, draggable: 'false' } })
    : el('span', { class: 'gicon-fallback', text: alt.slice(0, 1) });
}

function cleanNum(n: number, digits = 2): string {
  return Number.isInteger(n) || digits <= 0
    ? String(Math.round(n))
    : n.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
}

export class GunsmithModal {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private openState = false;
  private selectedWeaponUid: string | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: GunsmithActions,
  ) {
    this.panel = el('div', {
      class: 'inventory-panel gunsmith-panel',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': '枪匠配件整备' },
    });
    this.root = el(
      'div',
      { class: 'modal-backdrop inventory-backdrop gunsmith-backdrop' },
      this.panel,
    );
    this.root.dataset.testid = 'gunsmith-modal';
    this.root.hidden = true;
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.actions.close();
    });
    parent.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.openState;
  }

  show(initialWeaponUid?: string | null): void {
    this.openState = true;
    this.root.hidden = false;
    this.selectedWeaponUid = this.pickWeaponUid(initialWeaponUid ?? this.selectedWeaponUid);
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
    const weapons = save.stash.items.filter((stack) => {
      try {
        return getItemDef(stack.itemId).category === 'weapon';
      } catch {
        return false;
      }
    });
    if (this.selectedWeaponUid === null || !weapons.some((s) => s.uid === this.selectedWeaponUid)) {
      this.selectedWeaponUid = weapons[0]?.uid ?? null;
    }
    const selected = weapons.find((s) => s.uid === this.selectedWeaponUid) ?? null;
    clear(this.panel);

    this.panel.appendChild(
      el(
        'div',
        { class: 'inv-head gunsmith-head' },
        el(
          'div',
          { class: 'inv-title' },
          el('span', { class: 'kicker', text: 'WORKBENCH // 改配件，不改基础武器' }),
          el('h2', { text: '枪匠 · 配件整备' }),
        ),
        el(
          'div',
          { class: 'inv-head-right' },
          el(
            'button',
            {
              class: 'btn ghost small',
              testid: 'gunsmith-close',
              attrs: { type: 'button' },
              on: { click: () => this.actions.close() },
            },
            '关闭',
          ),
        ),
      ),
    );

    if (selected === null) {
      this.panel.appendChild(
        el(
          'div',
          { class: 'gunsmith-empty', testid: 'gunsmith-empty' },
          el('p', { text: '仓库没有可改装武器：去商人购买，或先领取基础装备。' }),
        ),
      );
      return;
    }

    this.panel.appendChild(
      el(
        'div',
        { class: 'gunsmith-body' },
        this.renderWeapons(weapons, selected.uid),
        this.renderSlots(selected.itemId, selected.uid),
        this.renderLibrary(save, selected.itemId, selected.uid),
      ),
    );
    this.panel.appendChild(
      el('p', {
        class: 'gunsmith-note',
        testid: 'gunsmith-note',
        text: '显示为全部已装配件的累计结果；卸下即回退。配件仍占仓库格，卖出前先卸下。',
      }),
    );
  }

  private renderWeapons(
    weapons: readonly { uid: string; itemId: string }[],
    currentUid: string,
  ): HTMLElement {
    const save = this.actions.getSave();
    return el(
      'div',
      { class: 'gunsmith-col gunsmith-weapons' },
      el('div', { class: 'gunsmith-subhead', text: `选择武器 · ${weapons.length}` }),
      weapons.map((w) => {
        const def = getItemDef(w.itemId);
        const active = w.uid === currentUid;
        const count = Object.values(save.weaponMods?.[w.uid] ?? {}).filter(Boolean).length;
        return el(
          'button',
          {
            class: `gunsmith-weapon${active ? ' selected' : ''}`,
            testid: 'gunsmith-weapon',
            dataset: { uid: w.uid, itemId: w.itemId, selected: String(active) },
            attrs: { type: 'button', 'aria-pressed': active ? 'true' : 'false' },
            on: {
              click: () => {
                this.selectedWeaponUid = w.uid;
                this.render();
              },
            },
          },
          icon(this.actions.iconUrl(def.iconKey), def.name),
          el(
            'span',
            { class: 'gunsmith-weapon-text' },
            el('strong', { text: def.name }),
            el('small', { text: `配件 ${count}/5` }),
          ),
        );
      }),
    );
  }

  private renderSlots(weaponItemId: string, weaponUid: string): HTMLElement {
    const save = this.actions.getSave();
    const base = this.actions.resolveBaseSpec(weaponItemId);
    const effective = this.actions.resolveSpec(weaponItemId, weaponUid);
    const installed = save.weaponMods?.[weaponUid] ?? {};

    const previewRows: Array<[string, string, number, number, number]> = [
      ['damage', '伤害', base.damage, effective.damage, 0],
      ['magazine', '弹匣', base.magazineSize, effective.magazineSize, 0],
      ['spread', '散布', base.spreadDeg, effective.spreadDeg, 2],
      ['fireInterval', '射速间隔', base.fireIntervalMs, effective.fireIntervalMs, 0],
      ['reload', '换弹', base.reloadMs, effective.reloadMs, 0],
      ['range', '射程', base.maxRange, effective.maxRange, 0],
      ['noise', '噪音', 1, effective.noiseMul, 2],
    ];
    const stats = el(
      'div',
      { class: 'gunsmith-preview', testid: 'gunsmith-preview' },
      el('div', { class: 'gunsmith-subhead', text: '数值预览（基准 → 改装）' }),
      previewRows.map(([key, label, before, after, digits]) => {
        const changed = Math.abs(before - after) > 1e-6;
        return el(
          'div',
          {
            class: `gunsmith-stat${changed ? ' changed' : ''}`,
            testid: `gunsmith-stat-${key}`,
            dataset: {
              before: cleanNum(before, digits),
              after: cleanNum(after, digits),
              changed: String(changed),
            },
          },
          el('span', { class: 'gunsmith-stat-label', text: label }),
          el(
            'span',
            { class: 'gunsmith-stat-value' },
            `${cleanNum(before, digits)} → `,
            el('strong', { text: changed ? cleanNum(after, digits) : '—' }),
          ),
        );
      }),
    );

    return el(
      'div',
      { class: 'gunsmith-col gunsmith-slots' },
      el('div', {
        class: 'gunsmith-subhead',
        text: `槽位 ${SLOTS.filter((s) => Boolean(installed[s])).length}/5`,
      }),
      SLOTS.map((slot) => {
        const attUid = installed[slot];
        const attStack = attUid ? save.stash.items.find((s) => s.uid === attUid) : undefined;
        const attDef = attStack ? getItemDef(attStack.itemId) : null;
        return el(
          'div',
          {
            class: 'gunsmith-slot-row',
            testid: `gunsmith-slot-${slot}`,
            dataset: { occupied: String(attDef !== null) },
          },
          el('div', { class: 'gunsmith-slot-name' }, el('strong', { text: SLOT_LABELS[slot] })),
          attDef === null
            ? el('span', { class: 'dim', text: '未安装' })
            : el(
                'div',
                { class: 'gunsmith-installed' },
                el('span', { text: attDef.name }),
                el(
                  'button',
                  {
                    class: 'btn ghost small',
                    testid: `gunsmith-detach-${slot}`,
                    attrs: {
                      type: 'button',
                      'aria-label': `卸下${SLOT_LABELS[slot]} ${attDef.name}`,
                    },
                    on: { click: () => this.actions.detach(weaponUid, slot) },
                  },
                  '卸下',
                ),
              ),
        );
      }),
      stats,
    );
  }

  private renderLibrary(save: SaveData, weaponItemId: string, weaponUid: string): HTMLElement {
    const specClass: WeaponClass | null =
      this.actions.resolveSpec(weaponItemId, weaponUid).class ?? null;
    const installed = save.weaponMods?.[weaponUid] ?? {};
    const allMods = save.weaponMods ?? {};
    const otherOwners = new Set<string>();
    for (const [wUid, mods] of Object.entries(allMods)) {
      if (wUid === weaponUid) continue;
      for (const v of Object.values(mods)) if (v) otherOwners.add(v);
    }
    const candidates = save.stash.items.filter((stack) => {
      try {
        const def = getItemDef(stack.itemId);
        if (def.category !== 'attachment' || !def.attachment) return false;
        const fits = def.attachment.fits;
        return specClass === null ? true : fits === 'all' || fits.includes(specClass);
      } catch {
        return false;
      }
    });

    return el(
      'div',
      { class: 'gunsmith-col gunsmith-library' },
      el('div', {
        class: 'gunsmith-subhead',
        text: `配件库（适配 ${specClass === null ? '未识别武器' : CLASS_LABELS[specClass]}）`,
      }),
      candidates.length === 0
        ? el('p', { class: 'dim' }, '没有适配的配件；可在商店购买或从工具柜/保险箱搜刮。')
        : candidates.map((stack) => {
            const def = getItemDef(stack.itemId);
            const spec = def.attachment;
            if (!spec) return null;
            const ownedByOther = otherOwners.has(stack.uid);
            const alreadyHere = Object.values(installed).includes(stack.uid);
            const occupied = Boolean(installed[spec.slot]) && !alreadyHere;
            const text = Object.entries(spec.mods)
              .filter(([, v]) => typeof v === 'number' && v !== 0)
              .map(([k, v]) => {
                const numeric = v as number;
                const suffix = k.endsWith('Pct') ? '%' : k === 'spreadAdd' ? '°' : '';
                return `${MOD_LABELS[k] ?? k} ${numeric > 0 ? '+' : ''}${numeric}${suffix}`;
              })
              .join(' · ');
            return el(
              'div',
              { class: 'gunsmith-candidate' },
              icon(this.actions.iconUrl(def.iconKey), def.name),
              el(
                'div',
                { class: 'gunsmith-candidate-text' },
                el('strong', { text: `${SLOT_LABELS[spec.slot]} · ${def.name}` }),
                el('small', {
                  class: 'dim',
                  text: `${qualityName(def.quality)} ${qualityPips(def.quality)}`,
                }),
                el('small', { text }),
              ),
              el(
                'button',
                {
                  class: 'btn primary small',
                  testid: `gunsmith-install-${def.id}`,
                  dataset: { uid: stack.uid, slot: spec.slot },
                  attrs: { type: 'button', disabled: alreadyHere || ownedByOther },
                  title: ownedByOther ? '该配件已安装在其他武器上' : undefined,
                  on: { click: () => this.actions.install(weaponUid, stack.uid) },
                },
                alreadyHere ? '已安装' : occupied ? '替换' : ownedByOther ? '他枪已装' : '安装',
              ),
            );
          }),
    );
  }

  private pickWeaponUid(preferred: string | null): string | null {
    const save = this.actions.getSave();
    const weapons = save.stash.items.filter((s) => getItemDef(s.itemId).category === 'weapon');
    if (preferred !== null && weapons.some((w) => w.uid === preferred)) return preferred;
    return weapons[0]?.uid ?? null;
  }
}
