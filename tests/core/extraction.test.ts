import { describe, expect, it } from 'vitest';
import {
  createExtractionState,
  interruptExtraction,
  startExtraction,
  tickExtraction,
} from '../../src/core/extraction';
import { RAID } from '../../src/data/balance';

const inside = { insideZone: true, active: true };
const channelMs = RAID.extractChannelMs;

describe('extraction state machine', () => {
  it('creates idle state and refuses to start outside zone or inactive', () => {
    const s = createExtractionState();
    expect(s).toEqual({ status: 'idle', elapsedMs: 0, progress: 0 });
    expect(startExtraction(s, { insideZone: false, active: true }).status).toBe('idle');
    expect(startExtraction(s, false).status).toBe('idle');
    expect(startExtraction(s, { insideZone: true, active: false }).status).toBe('idle');
    expect(startExtraction(s).status).toBe('channeling');
  });

  it('channels for exactly 8000ms and completes across segmented ticks', () => {
    let s = startExtraction(createExtractionState());
    s = tickExtraction(s, 2000, inside);
    expect(s.status).toBe('channeling');
    expect(s.elapsedMs).toBe(2000);
    expect(s.progress).toBeCloseTo(0.25);

    for (let i = 0; i < 30; i += 1) {
      s = tickExtraction(s, 100, inside);
    }
    expect(s.elapsedMs).toBe(5000);
    expect(s.status).toBe('channeling');

    // 1ms before completion still channeling
    s = tickExtraction(s, channelMs - s.elapsedMs - 1, inside);
    expect(s.status).toBe('channeling');
    expect(s.elapsedMs).toBe(channelMs - 1);

    // crossing boundary clamps elapsed to 8000 and progress to 1
    s = tickExtraction(s, 50, inside);
    expect(s.status).toBe('extracted');
    expect(s.elapsedMs).toBe(channelMs);
    expect(s.progress).toBe(1);

    // terminal: further ticks or start calls do nothing
    expect(tickExtraction(s, 5000, inside)).toEqual(s);
    expect(startExtraction(s)).toEqual(s);
  });

  it('interrupts on leaving zone or becoming inactive, then restarts cleanly', () => {
    let s = startExtraction(createExtractionState());
    s = tickExtraction(s, 3000, inside);

    const left = tickExtraction(s, 100, { insideZone: false, active: true });
    expect(left.status).toBe('interrupted');
    expect(left.elapsedMs).toBe(3000);

    // Ticking while interrupted outside zone does not advance.
    const still = tickExtraction(left, 1000, { insideZone: false, active: true });
    expect(still).toEqual(left);

    // Restarting from interrupted begins a fresh 8s channel.
    const restarted = startExtraction(left);
    expect(restarted.status).toBe('channeling');
    expect(restarted.elapsedMs).toBe(0);

    const inactive = tickExtraction(restarted, 1000, { insideZone: true, active: false });
    expect(inactive.status).toBe('interrupted');
    expect(interruptExtraction(inactive)).toEqual(inactive);
  });

  it('supports idle not auto-advancing without start and expire transition', () => {
    const idle = createExtractionState();
    expect(tickExtraction(idle, 1000, inside).status).toBe('idle');
    const expired = tickExtraction(startExtraction(idle), 100, { ...inside, expired: true });
    expect(expired.status).toBe('expired');
    expect(tickExtraction(expired, 100, inside)).toEqual(expired);
  });
});
