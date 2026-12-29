import type { RaidEndReason } from '../core/types';
import type { SettlementReport, SimRaidSummary } from '../sim/types';

export type Screen = 'loading' | 'base' | 'raid' | 'result';

export type ToastKind = 'info' | 'good' | 'warn' | 'bad';

export type EquipSlot = 'primary' | 'sidearm' | 'armor';

export interface ReadyInfo {
  ready: boolean;
  /** Short reason / state label shown in the base readiness box. */
  message: string;
  /** Optional secondary hint (e.g. zero reserve ammo). */
  hint: string;
  /** True when no usable weapon is equipped but the stash has one ready to equip. */
  canEquipFromStash: boolean;
}

export interface ResultView {
  reason: RaidEndReason;
  summary: SimRaidSummary;
  report: SettlementReport | null;
  moneyBefore: number;
  moneyAfter: number;
  seed: string | number;
  mapName?: string;
  newCollection?: string[];
  ready: ReadyInfo;
}
