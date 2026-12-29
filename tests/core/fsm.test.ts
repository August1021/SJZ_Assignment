import { describe, expect, it } from 'vitest';
import {
  AI_EVENTS,
  AI_STATES,
  isAIEvent,
  isAIState,
  nextAIState,
  transitionTable,
  type AIState,
} from '../../src/core/ai/fsm';

describe('AI FSM', () => {
  it('identifies states and events', () => {
    for (const s of AI_STATES) expect(isAIState(s)).toBe(true);
    expect(isAIState('zombie')).toBe(false);
    expect(isAIState(42)).toBe(false);
    for (const e of AI_EVENTS) expect(isAIEvent(e)).toBe(true);
    expect(isAIEvent('fly')).toBe(false);
  });

  it('matches transitionTable for every state and known/unknown event', () => {
    for (const state of AI_STATES) {
      for (const event of AI_EVENTS) {
        const expected = transitionTable[state][event] ?? state;
        expect(nextAIState(state, event)).toBe(expected);
      }
      // Illegal/unknown events never throw and keep state unchanged.
      expect(nextAIState(state, 'unknown_event')).toBe(state);
      expect(nextAIState(state, '')).toBe(state);
    }
  });

  it('follows key patrol -> alert -> search -> return -> patrol and combat paths', () => {
    // patrol hears noise -> alert; investigates to last known -> search; timeout -> return; home -> patrol
    const heard: AIState = nextAIState('patrol', 'heardNoise');
    expect(heard).toBe('alert');
    const searching = nextAIState(heard, 'reachedLastKnown');
    expect(searching).toBe('search');
    const returning = nextAIState(searching, 'searchTimeout');
    expect(returning).toBe('return');
    expect(nextAIState(returning, 'reachedHome')).toBe('patrol');

    // Spotting player escalates to combat from all non-combat states
    for (const s of ['patrol', 'alert', 'search', 'return'] as const) {
      expect(nextAIState(s, 'spotted')).toBe('combat');
      expect(nextAIState(s, 'damaged')).toBe('combat');
    }

    // Combat losing sight -> search -> combat on spot
    expect(nextAIState('combat', 'lostSight')).toBe('search');
    expect(nextAIState(nextAIState('combat', 'lostSight'), 'spotted')).toBe('combat');
  });
});
