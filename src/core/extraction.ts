import { RAID } from '../data/balance';

/**
 * Pure extraction channel timer (no setInterval, no wall clock).
 *
 * Flow:
 *   idle --startExtraction(inside & active)--> channeling
 *   channeling --tick(inside & active, elapsed >= 8000ms)--> extracted (terminal)
 *   channeling --tick(!inside || !active)--> interrupted (frozen, elapsed kept)
 *   interrupted/idle --startExtraction(inside & active)--> channeling (fresh 0ms)
 *
 * `extracted` and `expired` are terminal; start/tick never move out of them.
 */

export type ExtractionStatus = 'idle' | 'channeling' | 'extracted' | 'interrupted' | 'expired';

export interface ExtractionState {
  status: ExtractionStatus;
  elapsedMs: number;
  /** 0..1 completion ratio. */
  progress: number;
}

export interface ExtractionTickOptions {
  insideZone: boolean;
  active: boolean;
  /** Overrides RAID.extractChannelMs (useful for tests or tuning). */
  channelMs?: number;
  /** Forces transition to `expired` (e.g. raid timer ran out). */
  expired?: boolean;
}

export interface ExtractionStartOptions {
  insideZone?: boolean;
  active?: boolean;
  channelMs?: number;
}

export function getExtractChannelMs(override?: number): number {
  if (override !== undefined && Number.isFinite(override) && override > 0) return override;
  return RAID.extractChannelMs;
}

function makeState(
  status: ExtractionStatus,
  elapsedMs: number,
  channelMs: number,
): ExtractionState {
  const safeElapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const clamped = Math.min(channelMs, safeElapsed);
  return {
    status,
    elapsedMs: clamped,
    progress: channelMs > 0 ? Math.min(1, Math.max(0, clamped / channelMs)) : 1,
  };
}

export function createExtractionState(): ExtractionState {
  return { status: 'idle', elapsedMs: 0, progress: 0 };
}

/**
 * Begin (or restart from interrupted) an extraction channel.
 * Defaults to insideZone=true, active=true so `startExtraction(state)` works
 * once the caller has already verified zone membership. Pass `false` or
 * `{ insideZone: false }` to refuse starting outside the zone.
 */
export function startExtraction(
  state: ExtractionState,
  optionsOrInside?: ExtractionStartOptions | boolean,
): ExtractionState {
  if (state.status === 'extracted' || state.status === 'expired') return state;
  if (state.status === 'channeling') return state;

  let insideZone = true;
  let active = true;
  let channelMs: number | undefined;
  if (typeof optionsOrInside === 'boolean') {
    insideZone = optionsOrInside;
  } else if (optionsOrInside !== undefined) {
    insideZone = optionsOrInside.insideZone ?? true;
    active = optionsOrInside.active ?? true;
    channelMs = optionsOrInside.channelMs;
  }

  if (!insideZone || !active) return createExtractionState();
  return makeState('channeling', 0, getExtractChannelMs(channelMs));
}

export function interruptExtraction(state: ExtractionState): ExtractionState {
  if (state.status !== 'channeling') return state;
  return { ...state, status: 'interrupted' };
}

export function expireExtraction(state: ExtractionState): ExtractionState {
  if (state.status === 'extracted' || state.status === 'expired') return state;
  return { ...state, status: 'expired' };
}

export function tickExtraction(
  state: ExtractionState,
  dtMs: number,
  options: ExtractionTickOptions,
): ExtractionState {
  if (options.expired) return expireExtraction(state);
  if (state.status === 'extracted' || state.status === 'expired') return state;

  const channelMs = getExtractChannelMs(options.channelMs);

  if (!options.insideZone || !options.active) {
    return interruptExtraction(state);
  }

  // Only an actively channeling state advances time; idle/interrupted need startExtraction (press E).
  if (state.status !== 'channeling') return state;

  const stepMs = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const nextElapsed = state.elapsedMs + stepMs;

  if (nextElapsed >= channelMs) {
    return { status: 'extracted', elapsedMs: channelMs, progress: 1 };
  }

  return makeState('channeling', nextElapsed, channelMs);
}
