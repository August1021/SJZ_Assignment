/**
 * 100% procedural Web Audio sound effects — no audio files, no external URLs,
 * and no dependency on Phaser's sound system.
 *
 * Safe to instantiate and call in Node or browsers without AudioContext:
 * every entry point catches errors and degrades to a silent no-op.
 */

export type SoundName =
  | 'shot_pistol'
  | 'shot_rifle'
  | 'shot_enemy'
  | 'hit'
  | 'hurt'
  | 'pickup'
  | 'loot_open'
  | 'reload'
  | 'explosion'
  | 'extract_start'
  | 'extract_success'
  | 'ui'
  | 'step';

export const SOUND_NAMES: readonly SoundName[] = [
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

const SOUND_NAME_SET: ReadonlySet<string> = new Set<string>(SOUND_NAMES);

/** Master output gain ceiling (keeps synthesized peaks well below 0 dBFS). */
export const MASTER_VOLUME = 0.45;

/** Maximum simultaneously active voices; additional play() calls are dropped. */
export const MAX_ACTIVE_VOICES = 24;

/** Per-sound burst throttle (minimum milliseconds between two plays). */
export const SOUND_MIN_INTERVAL_MS: Readonly<Record<SoundName, number>> = {
  shot_pistol: 45,
  shot_rifle: 45,
  shot_enemy: 55,
  hit: 30,
  hurt: 120,
  pickup: 45,
  loot_open: 150,
  reload: 200,
  explosion: 90,
  extract_start: 300,
  extract_success: 500,
  ui: 30,
  step: 90,
};

export interface PlayOptions {
  /** Linear per-sound volume multiplier, clamped to [0, 1] (default 1). */
  volume?: number;
  /** Stereo pan position, clamped to [-1, 1] (default 0 = center). */
  pan?: number;
  /** Pitch offset in cents for oscillators, clamped to [-1200, 1200] (default 0). */
  detune?: number;
}

export interface SoundFXOptions {
  muted?: boolean;
  /** Optional custom AudioContext factory (useful for tests). */
  createContext?: () => AudioContext;
}

type AnySource = OscillatorNode | AudioBufferSourceNode;

interface ActiveVoice {
  stop(): void;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function ignorePromise(promise: Promise<unknown> | undefined): void {
  if (promise && typeof promise.catch === 'function') {
    void promise.catch(() => undefined);
  }
}

function defaultCreateContext(): AudioContext | null {
  const g = globalThis as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (typeof Ctor !== 'function') return null;
  return new Ctor();
}

export class SoundFX {
  private muted: boolean;
  private disposed = false;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly lastPlayedMs = new Map<SoundName, number>();
  private readonly activeVoices = new Set<ActiveVoice>();
  private readonly createContextFn: (() => AudioContext) | undefined;

  constructor(options: SoundFXOptions = {}) {
    this.muted = Boolean(options.muted);
    this.createContextFn = options.createContext;
  }

  /**
   * Create (once) and resume the AudioContext. Call from a user gesture
   * (pointerdown / keydown) so browser autoplay policies allow playback.
   * Never throws; silently no-ops when Web Audio is unavailable.
   */
  unlock(): void {
    if (this.disposed) return;
    try {
      if (!this.ctx) {
        const ctx = this.createContextFn ? this.createContextFn() : defaultCreateContext();
        if (!ctx) return;
        this.ctx = ctx;
        try {
          this.buildMasterChain(ctx);
          this.noiseBuffer = this.createNoiseBuffer(ctx);
        } catch (err) {
          this.masterGain = null;
          this.limiter = null;
          this.noiseBuffer = null;
          this.ctx = null;
          ignorePromise(ctx.close());
          throw err;
        }
      }
      if (this.ctx.state === 'suspended') {
        ignorePromise(this.ctx.resume());
      }
    } catch {
      // Audio initialization must never break gameplay or input handlers.
    }
  }

  setMuted(m: boolean): void {
    this.muted = Boolean(m);
    try {
      if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : MASTER_VOLUME, this.ctx.currentTime);
      }
    } catch {
      // Ignore AudioParam scheduling errors on closed/broken contexts.
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  play(name: SoundName, options: PlayOptions = {}): void {
    try {
      if (this.disposed || this.muted) return;
      if (!SOUND_NAME_SET.has(name)) return;
      const ctx = this.ctx;
      if (!ctx || !this.masterGain || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        // Attempt to resume, but never queue sounds into a suspended context
        // (otherwise they all burst out together once resumed).
        ignorePromise(ctx.resume());
        return;
      }
      if (this.activeVoices.size >= MAX_ACTIVE_VOICES) return;

      const now = ctx.currentTime;
      const last = this.lastPlayedMs.get(name);
      const minMs = SOUND_MIN_INTERVAL_MS[name];
      if (last !== undefined && now >= last && (now - last) * 1000 < minMs) return;

      const volume = clamp(options.volume ?? 1, 0, 1);
      if (volume <= 0) return;
      const pan = clamp(options.pan ?? 0, -1, 1);
      const detune = clamp(options.detune ?? 0, -1200, 1200);

      this.renderSound(ctx, name, now, volume, pan, detune, this.masterGain);
      this.lastPlayedMs.set(name, now);
    } catch {
      // Synthesis failures are non-fatal and must not spam or crash the loop.
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const voice of Array.from(this.activeVoices)) {
      voice.stop();
    }
    this.activeVoices.clear();
    try {
      this.masterGain?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.limiter?.disconnect();
    } catch {
      // ignore
    }
    this.masterGain = null;
    this.limiter = null;
    this.noiseBuffer = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed') {
      try {
        ignorePromise(ctx.close());
      } catch {
        // ignore
      }
    }
  }

  private buildMasterChain(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.setValueAtTime(this.muted ? 0 : MASTER_VOLUME, ctx.currentTime);

    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(8, ctx.currentTime);
      comp.attack.setValueAtTime(0.003, ctx.currentTime);
      comp.release.setValueAtTime(0.15, ctx.currentTime);
      master.connect(comp);
      comp.connect(ctx.destination);
      this.limiter = comp;
    } else {
      master.connect(ctx.destination);
    }
    this.masterGain = master;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private renderSound(
    ctx: AudioContext,
    name: SoundName,
    now: number,
    volume: number,
    pan: number,
    detune: number,
    destination: AudioNode,
  ): void {
    const nodes: AudioNode[] = [];
    const sources: AnySource[] = [];
    let cleanedUp = false;
    let remainingSources = 0;

    const cleanup = (): void => {
      if (cleanedUp) return;
      cleanedUp = true;
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // already disconnected
        }
      }
      this.activeVoices.delete(voice);
    };

    const voice: ActiveVoice = {
      stop: (): void => {
        for (const source of sources) {
          try {
            source.stop();
          } catch {
            // source already stopped / never started
          }
        }
        cleanup();
      },
    };
    this.activeVoices.add(voice);

    const trackNode = <T extends AudioNode>(node: T): T => {
      nodes.push(node);
      return node;
    };

    // Per-voice volume bus so options.volume scales all layers uniformly.
    const bus = trackNode(ctx.createGain());
    bus.gain.setValueAtTime(volume, now);

    let outNode: AudioNode = bus;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      const panner = trackNode(ctx.createStereoPanner());
      panner.pan.setValueAtTime(pan, now);
      bus.connect(panner);
      outNode = panner;
    }
    outNode.connect(destination);

    const startSource = (source: AnySource, startAt: number, stopAt: number): void => {
      remainingSources += 1;
      source.onended = () => {
        remainingSources -= 1;
        if (remainingSources <= 0) cleanup();
      };
      source.start(startAt);
      source.stop(stopAt);
    };

    const tone = (opts: {
      type: OscillatorType;
      freq: number;
      endFreq?: number;
      delay?: number;
      duration: number;
      peak: number;
      attack?: number;
    }): void => {
      const startAt = now + (opts.delay ?? 0);
      const endAt = startAt + opts.duration;
      const attack = Math.min(opts.attack ?? 0.004, opts.duration * 0.4);

      const osc = trackNode(ctx.createOscillator());
      osc.type = opts.type;
      osc.frequency.setValueAtTime(opts.freq, startAt);
      if (opts.endFreq !== undefined && opts.endFreq > 0) {
        osc.frequency.exponentialRampToValueAtTime(opts.endFreq, endAt);
      }
      if (detune !== 0) {
        osc.detune.setValueAtTime(detune, startAt);
      }

      const env = trackNode(ctx.createGain());
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(opts.peak, startAt + Math.max(0.001, attack));
      env.gain.exponentialRampToValueAtTime(0.0001, endAt);

      osc.connect(env);
      env.connect(bus);
      sources.push(osc);
      startSource(osc, startAt, endAt + 0.01);
    };

    const noise = (opts: {
      delay?: number;
      duration: number;
      peak: number;
      attack?: number;
      filterType: BiquadFilterType;
      filterFreq: number;
      endFilterFreq?: number;
      q?: number;
    }): void => {
      if (!this.noiseBuffer) return;
      const startAt = now + (opts.delay ?? 0);
      const endAt = startAt + opts.duration;
      const attack = Math.min(opts.attack ?? 0.002, opts.duration * 0.4);

      const src = trackNode(ctx.createBufferSource());
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = trackNode(ctx.createBiquadFilter());
      filter.type = opts.filterType;
      filter.frequency.setValueAtTime(opts.filterFreq, startAt);
      if (opts.endFilterFreq !== undefined && opts.endFilterFreq > 0) {
        filter.frequency.exponentialRampToValueAtTime(opts.endFilterFreq, endAt);
      }
      filter.Q.setValueAtTime(opts.q ?? 0.8, startAt);

      const env = trackNode(ctx.createGain());
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.linearRampToValueAtTime(opts.peak, startAt + Math.max(0.001, attack));
      env.gain.exponentialRampToValueAtTime(0.0001, endAt);

      src.connect(filter);
      filter.connect(env);
      env.connect(bus);
      sources.push(src);
      startSource(src, startAt, endAt + 0.01);
    };

    switch (name) {
      case 'shot_pistol':
        noise({
          duration: 0.1,
          peak: 0.85,
          filterType: 'bandpass',
          filterFreq: 1400,
          endFilterFreq: 500,
          q: 0.9,
        });
        tone({ type: 'triangle', freq: 240, endFreq: 55, duration: 0.09, peak: 0.65 });
        break;

      case 'shot_rifle':
        noise({ duration: 0.13, peak: 0.95, filterType: 'highpass', filterFreq: 650, q: 0.7 });
        tone({ type: 'sawtooth', freq: 190, endFreq: 42, duration: 0.12, peak: 0.55 });
        tone({ type: 'square', freq: 1500, endFreq: 900, duration: 0.018, peak: 0.18 });
        break;

      case 'shot_enemy':
        noise({
          duration: 0.12,
          peak: 0.65,
          filterType: 'lowpass',
          filterFreq: 900,
          endFilterFreq: 300,
          q: 1.1,
        });
        tone({ type: 'square', freq: 145, endFreq: 62, duration: 0.13, peak: 0.32 });
        break;

      case 'hit':
        // Inharmonic metallic partials give a crisp armor/helmet clink.
        tone({ type: 'square', freq: 1820, duration: 0.055, peak: 0.2 });
        tone({ type: 'triangle', freq: 2740, duration: 0.075, peak: 0.24 });
        noise({ duration: 0.03, peak: 0.35, filterType: 'highpass', filterFreq: 2800 });
        break;

      case 'hurt':
        tone({
          type: 'sawtooth',
          freq: 170,
          endFreq: 68,
          duration: 0.24,
          peak: 0.48,
          attack: 0.008,
        });
        tone({ type: 'square', freq: 113, endFreq: 50, duration: 0.2, peak: 0.22 });
        noise({ duration: 0.14, peak: 0.3, filterType: 'lowpass', filterFreq: 550 });
        break;

      case 'pickup':
        // Bright rising two-note chime.
        tone({ type: 'sine', freq: 587.33, duration: 0.07, peak: 0.32 });
        tone({ type: 'triangle', freq: 880, delay: 0.055, duration: 0.13, peak: 0.3 });
        break;

      case 'loot_open':
        // Soft container creak/swish followed by a warm minor-free triad.
        noise({
          duration: 0.22,
          peak: 0.22,
          filterType: 'lowpass',
          filterFreq: 700,
          endFilterFreq: 1400,
          attack: 0.04,
        });
        tone({ type: 'triangle', freq: 261.63, delay: 0.05, duration: 0.2, peak: 0.2 });
        tone({ type: 'triangle', freq: 329.63, delay: 0.11, duration: 0.2, peak: 0.2 });
        tone({ type: 'sine', freq: 392.0, delay: 0.17, duration: 0.28, peak: 0.22 });
        break;

      case 'reload':
        // Two mechanical mag-out / mag-in clicks.
        noise({ duration: 0.035, peak: 0.45, filterType: 'bandpass', filterFreq: 2100, q: 1.8 });
        tone({ type: 'square', freq: 980, endFreq: 620, duration: 0.03, peak: 0.2 });
        noise({
          delay: 0.15,
          duration: 0.045,
          peak: 0.55,
          filterType: 'bandpass',
          filterFreq: 2700,
          q: 1.8,
        });
        tone({ type: 'square', freq: 1320, endFreq: 780, delay: 0.15, duration: 0.04, peak: 0.24 });
        break;

      case 'explosion':
        noise({
          duration: 0.68,
          peak: 1.0,
          filterType: 'lowpass',
          filterFreq: 950,
          endFilterFreq: 90,
          q: 0.9,
          attack: 0.005,
        });
        tone({ type: 'sine', freq: 95, endFreq: 28, duration: 0.6, peak: 0.85, attack: 0.008 });
        tone({ type: 'triangle', freq: 62, endFreq: 24, duration: 0.45, peak: 0.4 });
        break;

      case 'extract_start':
        // Radio-style ascending double beep when extraction channel starts.
        tone({ type: 'sine', freq: 784, duration: 0.09, peak: 0.26 });
        tone({ type: 'sine', freq: 1046.5, delay: 0.11, duration: 0.14, peak: 0.28 });
        break;

      case 'extract_success': {
        // Triumphant ascending arpeggio resolving into a major chord.
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, index) => {
          tone({
            type: 'triangle',
            freq,
            delay: index * 0.085,
            duration: index === 3 ? 0.72 : 0.18,
            peak: 0.24,
            attack: 0.01,
          });
        });
        for (const freq of [523.25, 659.25, 783.99]) {
          tone({ type: 'sine', freq, delay: 0.26, duration: 0.7, peak: 0.15, attack: 0.04 });
        }
        break;
      }

      case 'ui':
        tone({ type: 'triangle', freq: 700, endFreq: 940, duration: 0.045, peak: 0.2 });
        break;

      case 'step':
        noise({ duration: 0.045, peak: 0.18, filterType: 'lowpass', filterFreq: 420 });
        tone({ type: 'sine', freq: 105, endFreq: 58, duration: 0.05, peak: 0.2 });
        break;

      default:
        break;
    }

    if (sources.length === 0) {
      cleanup();
    }
  }
}

export default SoundFX;
