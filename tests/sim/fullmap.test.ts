import { describe, expect, it } from 'vitest';

import { createDefaultSave } from '../../src/core/save';
import { MAIN_MAP } from '../../src/data/map';
import { RaidSimulation } from '../../src/sim/RaidSimulation';

describe('RaidSimulation shipped MAIN_MAP', () => {
  it('initialises the full 72×48 map with all entities and advances 30 seconds without NaNs', () => {
    const started = performance.now();
    const sim = new RaidSimulation({ seed: 'fullmap-smoke', save: createDefaultSave() });
    expect(sim.map).toBe(MAIN_MAP);
    expect(sim.enemies.length).toBeGreaterThanOrEqual(10);
    expect(sim.containers.length).toBeGreaterThanOrEqual(16);
    expect(sim.extracts).toHaveLength(4);
    for (let i = 0; i < 600; i += 1) {
      sim.update(50, i % 2 === 0 ? { moveX: 1 } : { moveX: 0 });
    }
    expect(Number.isFinite(sim.player.x)).toBe(true);
    expect(Number.isFinite(sim.player.y)).toBe(true);
    for (const e of sim.enemies) {
      expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
      expect(Number.isFinite(e.hp)).toBe(true);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
