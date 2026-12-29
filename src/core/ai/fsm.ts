/**
 * Pure enemy AI finite-state machine (GDD §4.6).
 * No timers inside this module — callers feed time-derived events such as
 * `searchTimeout` (AI.searchDurationMs) and `lostSight` (AI.loseSightGraceMs).
 */

export type AIState = 'patrol' | 'alert' | 'combat' | 'search' | 'return';

export type AIEvent =
  | 'spotted'
  | 'lostSight'
  | 'heardNoise'
  | 'reachedLastKnown'
  | 'searchTimeout'
  | 'reachedHome'
  | 'damaged'
  | 'calm';

export const AI_STATES: readonly AIState[] = ['patrol', 'alert', 'combat', 'search', 'return'];

export const AI_EVENTS: readonly AIEvent[] = [
  'spotted',
  'lostSight',
  'heardNoise',
  'reachedLastKnown',
  'searchTimeout',
  'reachedHome',
  'damaged',
  'calm',
];

const AI_STATE_SET: ReadonlySet<string> = new Set(AI_STATES);

export function isAIState(value: unknown): value is AIState {
  return typeof value === 'string' && AI_STATE_SET.has(value);
}

export function isAIEvent(value: unknown): value is AIEvent {
  return typeof value === 'string' && (AI_EVENTS as readonly string[]).includes(value);
}

export type AITransitionTable = Readonly<
  Record<AIState, Readonly<Partial<Record<AIEvent, AIState>>>>
>;

/**
 * Explicit allowed transitions. Any (state, event) pair not listed here is
 * illegal for that transition and `nextAIState` returns `state` unchanged.
 */
export const transitionTable: AITransitionTable = {
  patrol: {
    spotted: 'combat',
    damaged: 'combat',
    heardNoise: 'alert',
  },
  alert: {
    spotted: 'combat',
    damaged: 'combat',
    lostSight: 'search',
    reachedLastKnown: 'search',
    searchTimeout: 'return',
    reachedHome: 'patrol',
    calm: 'patrol',
  },
  combat: {
    lostSight: 'search',
    reachedLastKnown: 'search',
    searchTimeout: 'return',
    calm: 'return',
    reachedHome: 'patrol',
  },
  search: {
    spotted: 'combat',
    damaged: 'combat',
    heardNoise: 'alert',
    searchTimeout: 'return',
    reachedHome: 'patrol',
    calm: 'patrol',
  },
  return: {
    spotted: 'combat',
    damaged: 'combat',
    heardNoise: 'alert',
    reachedHome: 'patrol',
    searchTimeout: 'patrol',
    calm: 'patrol',
  },
};

/**
 * Pure transition: returns the next AIState. Illegal/unknown events (or an
 * invalid state at runtime) never throw and leave the state unchanged.
 */
export function nextAIState(state: AIState, event: string): AIState {
  if (!isAIState(state)) return state;
  const next = (transitionTable[state] as Readonly<Record<string, AIState | undefined>>)[event];
  return next ?? state;
}
