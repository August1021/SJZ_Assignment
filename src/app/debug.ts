/**
 * Test-only debug bridge exposed as `window.__SJZ_DEBUG__` when the URL has
 * `?test=1`. Never installed on the normal page.
 */

import type { SaveData } from '../core/types';
import type { ExtractState, SimSnapshot } from '../sim/types';
import type { ResultView, Screen } from './types';

export interface DebugContainer {
  id: string;
  kind: string;
  label: string;
  x: number;
  y: number;
  opened: boolean;
  completed: boolean;
}

export interface DebugState {
  screen: Screen;
  save: SaveData;
  sim: SimSnapshot | null;
  result: ResultView | null;
  raidSeed: string | number | null;
  inventoryOpen: boolean;
  pauseOpen: boolean;
  helpOpen: boolean;
}

export interface SjzDebugApi {
  getState(): DebugState;
  /** Start a raid from base/result; returns false when not ready or already in a raid. */
  startRaid(seed?: string | number): boolean;
  /** Abandon an active raid as a death (settled), then return to base. */
  returnToBase(): void;
  /** Debug-only player teleport (world pixels). */
  teleport(x: number, y: number): boolean;
  getActiveExtracts(): ExtractState[];
  getContainers(): DebugContainer[];
  /** Call the real `startExtract()`; requires standing inside an active extract. */
  startExtract(): boolean;
  openInventory(): boolean;
  closeInventory(): boolean;
  togglePause(): boolean;
  /** Test-only save edits for shop / stash scenarios. */
  grantMoney(amount: number): number;
  giveItem(itemId: string, count: number): boolean;
}
