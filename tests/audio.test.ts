import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASTER_VOLUME,
  MAX_ACTIVE_VOICES,
  SOUND_MIN_INTERVAL_MS,
  SOUND_NAMES,
  SoundFX,
} from '../src/audio/index';
import type { SoundName } from '../src/audio/index';

class FakeAudioParam {
  value: number;
  readonly events: Array<{ method: string; value: number; time: number }> = [];

  constructor(initial: number) {
    this.value = initial;
  }

  setValueAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ method: 'set', value, time });
  }

  linearRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ method: 'linear', value, time });
  }

  exponentialRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.events.push({ method: 'exponential', value, time });
  }
}

class FakeAudioNode {
  connections: FakeAudioNode[] = [];
  disconnectCount = 0;

  connect(target: FakeAudioNode): void {
    this.connections.push(target);
  }

  disconnect(): void {
    this.disconnectCount += 1;
    this.connections = [];
  }
}

class FakeGainNode extends FakeAudioNode {
  readonly gain = new FakeAudioParam(1);
}

class FakeOscillatorNode extends FakeAudioNode {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeAudioParam(440);
  readonly detune = new FakeAudioParam(0);
  onended: (() => void) | null = null;
  readonly starts: number[] = [];
  readonly stops: number[] = [];

  start(time?: number): void {
    this.starts.push(time ?? 0);
  }

  stop(time?: number): void {
    this.stops.push(time ?? 0);
  }

  finish(): void {
    this.onended?.();
  }
}

class FakeBufferSourceNode extends FakeAudioNode {
  buffer: FakeAudioBuffer | null = null;
  loop = false;
  onended: (() => void) | null = null;
  readonly starts: number[] = [];
  readonly stops: number[] = [];

  start(time?: number): void {
    this.starts.push(time ?? 0);
  }

  stop(time?: number): void {
    this.stops.push(time ?? 0);
  }

  finish(): void {
    this.onended?.();
  }
}

class FakeBiquadFilterNode extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new FakeAudioParam(350);
  readonly Q = new FakeAudioParam(1);
}

class FakeStereoPannerNode extends FakeAudioNode {
  readonly pan = new FakeAudioParam(0);
}

class FakeCompressorNode extends FakeAudioNode {
  readonly threshold = new FakeAudioParam(-24);
  readonly knee = new FakeAudioParam(30);
  readonly ratio = new FakeAudioParam(12);
  readonly attack = new FakeAudioParam(0.003);
  readonly release = new FakeAudioParam(0.25);
}

class FakeAudioBuffer {
  constructor(private readonly length: number) {}

  getChannelData(): Float32Array {
    return new Float32Array(this.length);
  }
}

class FakeAudioContext {
  currentTime = 0;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  readonly sampleRate = 44100;
  readonly destination = new FakeAudioNode();
  resumeCalls = 0;
  closeCalls = 0;
  rejectResume = false;

  readonly gains: FakeGainNode[] = [];
  readonly oscillators: FakeOscillatorNode[] = [];
  readonly bufferSources: FakeBufferSourceNode[] = [];
  readonly filters: FakeBiquadFilterNode[] = [];
  readonly panners: FakeStereoPannerNode[] = [];

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.rejectResume) {
      return Promise.reject(new Error('autoplay policy'));
    }
    this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
    return Promise.resolve();
  }

  createGain(): FakeGainNode {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }

  createOscillator(): FakeOscillatorNode {
    const node = new FakeOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  createBufferSource(): FakeBufferSourceNode {
    const node = new FakeBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  createBuffer(_channels: number, length: number, _rate: number): FakeAudioBuffer {
    return new FakeAudioBuffer(length);
  }

  createBiquadFilter(): FakeBiquadFilterNode {
    const node = new FakeBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  createStereoPanner(): FakeStereoPannerNode {
    const node = new FakeStereoPannerNode();
    this.panners.push(node);
    return node;
  }

  createDynamicsCompressor(): FakeCompressorNode {
    return new FakeCompressorNode();
  }

  finishAllSources(): void {
    for (const osc of this.oscillators) osc.finish();
    for (const src of this.bufferSources) src.finish();
  }
}

const REQUIRED_SOUNDS: SoundName[] = [
  'shot_pistol',
  'shot_rifle',
  'shot_enemy',
  'hit',
  'hurt',
  'pickup',
  'loot_open',
  'reload',
  'explosion',
  'extract_start',
  'extract_success',
  'ui',
  'step',
];

const originalAudioContext = globalThis.AudioContext;

afterEach(() => {
  if (originalAudioContext) {
    globalThis.AudioContext = originalAudioContext;
  } else {
    Reflect.deleteProperty(globalThis, 'AudioContext');
  }
});

function makeFX(initialState: 'suspended' | 'running' = 'suspended') {
  const ctx = new FakeAudioContext();
  ctx.state = initialState;
  const fx = new SoundFX({ createContext: () => ctx as unknown as AudioContext });
  return { fx, ctx };
}

describe('SoundFX API & silent fallback', () => {
  it('exports all required SoundName values', () => {
    for (const name of REQUIRED_SOUNDS) {
      expect(SOUND_NAMES).toContain(name);
    }
    expect(SOUND_NAMES.length).toBeGreaterThanOrEqual(REQUIRED_SOUNDS.length);
  });

  it('never throws in Node without AudioContext', () => {
    Reflect.deleteProperty(globalThis, 'AudioContext');
    const fx = new SoundFX();
    expect(() => {
      fx.unlock();
      for (const name of REQUIRED_SOUNDS) {
        fx.play(name, { volume: 0.8, pan: -0.5, detune: 50 });
      }
      fx.setMuted(true);
      fx.setMuted(false);
      fx.toggleMuted();
      fx.dispose();
      fx.unlock();
      fx.play('shot_pistol');
      fx.dispose();
    }).not.toThrow();
    expect(fx.isMuted()).toBe(true);
  });

  it('survives a throwing AudioContext constructor and broken resume()', async () => {
    const throwingFx = new SoundFX({
      createContext: () => {
        throw new Error('AudioContext blocked');
      },
    });
    expect(() => {
      throwingFx.unlock();
      throwingFx.play('shot_pistol');
    }).not.toThrow();

    const { fx, ctx } = makeFX('suspended');
    ctx.rejectResume = true;
    expect(() => fx.unlock()).not.toThrow();
    await Promise.resolve();
    expect(ctx.resumeCalls).toBe(1);
    // Still suspended: play() skips scheduling so audio cannot burst later.
    fx.play('shot_pistol');
    expect(ctx.oscillators).toHaveLength(0);
    expect(() => fx.dispose()).not.toThrow();
  });

  it('lazily creates AudioContext only on unlock() and resumes once', () => {
    let created = 0;
    const ctx = new FakeAudioContext();
    const fx = new SoundFX({
      createContext: () => {
        created += 1;
        return ctx as unknown as AudioContext;
      },
    });
    expect(created).toBe(0);
    fx.play('shot_pistol');
    expect(created).toBe(0);

    fx.unlock();
    fx.unlock();
    expect(created).toBe(1);
    expect(ctx.state).toBe('running');
    expect(ctx.resumeCalls).toBe(1);

    fx.play('ui');
    expect(ctx.oscillators.length).toBeGreaterThan(0);
  });
});

describe('SoundFX mute & volume protection', () => {
  it('respects constructor muted state, toggleMuted and setMuted', () => {
    const ctx = new FakeAudioContext();
    ctx.state = 'running';
    const fx = new SoundFX({ muted: true, createContext: () => ctx as unknown as AudioContext });
    fx.unlock();

    // Master gain is first created gain node; kept at 0 while muted.
    const master = ctx.gains[0];
    expect(fx.isMuted()).toBe(true);
    expect(master?.gain.value).toBe(0);

    fx.play('shot_rifle');
    expect(ctx.oscillators).toHaveLength(0);
    expect(ctx.bufferSources).toHaveLength(0);

    expect(fx.toggleMuted()).toBe(false);
    expect(master?.gain.value).toBe(MASTER_VOLUME);
    fx.play('shot_rifle');
    expect(ctx.oscillators.length).toBeGreaterThan(0);

    fx.setMuted(true);
    const count = ctx.oscillators.length;
    fx.play('shot_rifle');
    expect(ctx.oscillators.length).toBe(count);
  });

  it('clamps volume, pan and detune to safe ranges', () => {
    const { fx, ctx } = makeFX('running');
    fx.unlock();

    fx.play('ui', { volume: 10, pan: 5, detune: 99999 });
    const bus = ctx.gains[1];
    const panner = ctx.panners[0];
    const osc = ctx.oscillators[0];
    expect(bus?.gain.value).toBe(1);
    expect(panner?.pan.value).toBe(1);
    expect(osc?.detune.value).toBe(1200);

    fx.play('ui', { volume: 0 });
    fx.play('ui', { volume: -2 });
    expect(ctx.gains.filter((g) => g.gain.value < 0)).toHaveLength(0);
  });
});

describe('SoundFX synthesis, rate limiting & lifecycle', () => {
  it('produces distinct synthesis recipes for every SoundName', () => {
    const signatures = new Set<string>();
    for (const name of SOUND_NAMES) {
      const { fx, ctx } = makeFX('running');
      fx.unlock();
      fx.play(name);
      const sig = [
        ...ctx.oscillators.map((o) => `osc:${o.type}:${o.frequency.events[0]?.value}`),
        ...ctx.filters.map((f) => `flt:${f.type}:${f.frequency.events[0]?.value}`),
      ].join('|');
      expect(ctx.oscillators.length + ctx.bufferSources.length).toBeGreaterThan(0);
      expect(signatures.has(sig)).toBe(false);
      signatures.add(sig);
      fx.dispose();
    }
    expect(signatures.size).toBe(SOUND_NAMES.length);
  });

  it('uses noise + decay for gunshots and ascending/chord shapes for rewards', () => {
    const gun = makeFX('running');
    gun.fx.unlock();
    gun.fx.play('shot_pistol');
    expect(gun.ctx.bufferSources.length).toBeGreaterThanOrEqual(1);
    const sweep = gun.ctx.oscillators[0]?.frequency.events.map((e) => e.value) ?? [];
    expect(sweep.at(-1)!).toBeLessThan(sweep[0]!);

    const pickup = makeFX('running');
    pickup.fx.unlock();
    pickup.fx.play('pickup');
    const pickupFreqs = pickup.ctx.oscillators.map((o) => o.frequency.value);
    expect(pickupFreqs[1]!).toBeGreaterThan(pickupFreqs[0]!);

    const extract = makeFX('running');
    extract.fx.unlock();
    extract.fx.play('extract_success');
    expect(extract.ctx.oscillators.length).toBeGreaterThanOrEqual(5);
  });

  it('throttles repeated plays per sound while allowing other sounds', () => {
    const { fx, ctx } = makeFX('running');
    fx.unlock();

    fx.play('step');
    const afterFirst = ctx.oscillators.length;
    expect(afterFirst).toBeGreaterThan(0);

    // Immediate repeat of the same sound is dropped.
    fx.play('step');
    expect(ctx.oscillators.length).toBe(afterFirst);

    // A different sound is not blocked by step's cooldown.
    fx.play('hit');
    expect(ctx.oscillators.length).toBeGreaterThan(afterFirst);

    // Advancing fake context clock past step's min interval allows another step.
    ctx.currentTime += SOUND_MIN_INTERVAL_MS.step / 1000 + 0.01;
    fx.play('step');
    expect(ctx.oscillators.length).toBeGreaterThan(afterFirst * 2);
  });

  it('caps active voices and auto-disconnects nodes when sources end', () => {
    const { fx, ctx } = makeFX('running');
    fx.unlock();

    // Cycle sounds with large clock jumps so only the voice cap can stop growth.
    for (let i = 0; i < MAX_ACTIVE_VOICES * 3; i += 1) {
      const name = SOUND_NAMES[i % SOUND_NAMES.length]!;
      ctx.currentTime += 10;
      fx.play(name);
    }
    const nodesCreatedAtCap = ctx.gains.length;
    ctx.currentTime += 10;
    fx.play('shot_pistol');
    expect(ctx.gains.length).toBe(nodesCreatedAtCap);

    ctx.finishAllSources();
    // After all sources finish, every node disconnects so GC can reclaim them.
    for (const gain of ctx.gains) {
      if (gain !== ctx.gains[0]) {
        expect(gain.disconnectCount).toBeGreaterThan(0);
      }
    }
    for (const osc of ctx.oscillators) {
      expect(osc.disconnectCount).toBeGreaterThan(0);
    }
  });

  it('dispose stops voices, closes context and permanently silences instance', () => {
    const { fx, ctx } = makeFX('running');
    fx.unlock();
    fx.play('explosion');
    expect(ctx.oscillators.length).toBeGreaterThan(0);

    fx.dispose();
    expect(ctx.closeCalls).toBe(1);
    for (const osc of ctx.oscillators) {
      expect(osc.stops.length).toBeGreaterThanOrEqual(2); // scheduled stop + dispose stop
    }

    const oscCount = ctx.oscillators.length;
    fx.play('shot_pistol');
    fx.unlock();
    expect(ctx.oscillators.length).toBe(oscCount);
    expect(() => fx.dispose()).not.toThrow();
  });

  it('ignores unknown sound names passed at runtime', () => {
    const { fx, ctx } = makeFX('running');
    fx.unlock();
    expect(() => fx.play('not_a_sound' as SoundName)).not.toThrow();
    expect(ctx.oscillators).toHaveLength(0);
  });

  it('contains no external URLs, audio files, Phaser audio or setInterval', () => {
    const source = readFileSync(new URL('../src/audio/SoundFX.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/https?:\/\//);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/\.(mp3|ogg|wav)\b/i);
    expect(source).not.toMatch(/from\s+['"]phaser/);
    expect(source).not.toMatch(/setInterval/);
  });
});
