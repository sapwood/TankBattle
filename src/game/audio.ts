import type { Settings } from './save';

export type SfxName =
  | 'click'
  | 'shoot'
  | 'enemyAim'
  | 'enemyShoot'
  | 'hitSteel'
  | 'hitTank'
  | 'brick'
  | 'explode'
  | 'bossExplode'
  | 'pickup'
  | 'powerup'
  | 'hurt'
  | 'shieldBlock'
  | 'bomb'
  | 'mineDrop'
  | 'mineExplode'
  | 'clash'
  | 'combo'
  | 'countdown'
  | 'go'
  | 'alarm'
  | 'win'
  | 'lose'
  | 'star'
  | 'pause'
  | 'resume'
  | 'wave'
  | 'waveClear';

type AudioContextCtor = typeof AudioContext;

const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

interface ToneOptions {
  freq: number;
  to?: number;
  dur: number;
  type?: OscillatorType;
  vol: number;
  delay?: number;
  bus?: AudioNode;
}

interface NoiseOptions {
  dur: number;
  vol: number;
  freq: number;
  q?: number;
  type?: BiquadFilterType;
  delay?: number;
  bus?: AudioNode;
}

const MUSIC_BARS = [
  { bass: 45, chord: [57, 60, 64] },
  { bass: 41, chord: [53, 57, 60] },
  { bass: 48, chord: [60, 64, 67] },
  { bass: 43, chord: [55, 59, 62] },
];
const ARP_PATTERN = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 0, 1, 2];
const STEP_DURATION = 60 / 122 / 2;

/**
 * Fully procedural audio: every sound effect and the background loop are synthesized
 * with WebAudio, so the build ships with no third-party audio assets.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private step = 0;
  private nextNoteTime = 0;
  private musicWanted = false;
  private ducked = false;
  private settings: Settings;

  constructor(settings: Settings) {
    this.settings = { ...settings };
  }

  unlock(): void {
    if (!this.ctx) this.createContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.applyGains();
    if (this.musicWanted) this.startScheduler();
  }

  setSettings(settings: Settings): void {
    this.settings = { ...settings };
    this.applyGains();
    if (!this.ctx) return;
    if (this.musicWanted && settings.music) this.startScheduler();
    else this.stopScheduler();
  }

  startMusic(): void {
    this.musicWanted = true;
    if (this.ctx && this.settings.music) this.startScheduler();
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.stopScheduler();
  }

  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    this.applyGains();
  }

  destroy(): void {
    this.stopScheduler();
    this.musicWanted = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  // ------------------------------------------------------------- graph setup

  private createContext(): void {
    const w = window as typeof window & { webkitAudioContext?: AudioContextCtor };
    const Ctor = window.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);

      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);

      const length = Math.floor(ctx.sampleRate * 1);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    } catch {
      this.ctx = null;
    }
  }

  private applyGains(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.musicBus) return;
    const now = ctx.currentTime;
    const sfxLevel = this.settings.sfx ? this.settings.sfxVolume * 0.9 : 0;
    const musicLevel = this.settings.music
      ? this.settings.musicVolume * 0.55 * (this.ducked ? 0.3 : 1)
      : 0;
    this.sfxBus.gain.setTargetAtTime(sfxLevel, now, 0.03);
    this.musicBus.gain.setTargetAtTime(musicLevel, now, 0.05);
  }

  // ------------------------------------------------------------- music loop

  private startScheduler(): void {
    const ctx = this.ctx;
    if (!ctx || this.musicTimer !== null || !this.settings.music) return;
    this.nextNoteTime = ctx.currentTime + 0.08;
    this.musicTimer = window.setInterval(() => this.schedule(), 55);
  }

  private stopScheduler(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    if (ctx.state !== 'running') return;
    while (this.nextNoteTime < ctx.currentTime + 0.2) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += STEP_DURATION;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const bus = this.musicBus;
    if (!bus) return;
    const bar = MUSIC_BARS[Math.floor(step / 16) % 4];
    const inBar = step % 16;
    const delay = Math.max(0, time - (this.ctx?.currentTime ?? time));

    // Bass pulse: root on beats 1 and 3, a light octave pop on beat 2.5.
    if (inBar === 0 || inBar === 8) {
      this.toneAt(midiToFreq(bar.bass), 0.3, 'triangle', 0.2, time, undefined, bus);
    } else if (inBar === 4) {
      this.toneAt(midiToFreq(bar.bass), 0.22, 'triangle', 0.14, time, undefined, bus);
    } else if (inBar === 12) {
      this.toneAt(midiToFreq(bar.bass + 12), 0.18, 'triangle', 0.1, time, undefined, bus);
    }

    // Bouncy arpeggio.
    const chord = bar.chord;
    const note = chord[ARP_PATTERN[inBar] % chord.length] + 12;
    const accent = inBar % 4 === 0 ? 1 : 0.72;
    this.toneAt(midiToFreq(note), 0.16, 'triangle', 0.055 * accent, time, undefined, bus);
    if (inBar % 8 === 4) {
      this.toneAt(midiToFreq(note + 12), 0.1, 'sine', 0.025, time, undefined, bus);
    }

    // Soft kick on every beat.
    if (inBar % 4 === 0) {
      this.kickAt(time, 0.16);
    }
    // Tiny off-beat hats for motion.
    if (inBar % 2 === 1) {
      this.noiseAt({ dur: 0.035, vol: 0.025, freq: 6500, type: 'highpass', delay }, bus);
    }
  }

  private kickAt(time: number, vol: number): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.12);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + 0.16);
  }

  // ------------------------------------------------------------ synth helpers

  private toneAt(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    time: number,
    to?: number,
    bus: AudioNode | null = this.sfxBus,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), time + dur);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private tone(opts: ToneOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    this.toneAt(opts.freq, opts.dur, opts.type ?? 'square', opts.vol, t, opts.to, opts.bus ?? this.sfxBus);
  }

  private noiseAt(opts: NoiseOptions, bus: AudioNode | null): void {
    const ctx = this.ctx;
    if (!ctx || !bus || !this.noiseBuffer) return;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? 'bandpass';
    filter.frequency.setValueAtTime(opts.freq, t);
    filter.Q.value = opts.q ?? 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start(t);
    src.stop(t + opts.dur + 0.03);
  }

  private noise(opts: NoiseOptions): void {
    this.noiseAt(opts, this.sfxBus);
  }

  // -------------------------------------------------------------------- sfx

  play(name: SfxName): void {
    const ctx = this.ctx;
    if (!ctx || !this.settings.sfx) return;
    if (ctx.state === 'suspended') void ctx.resume();

    switch (name) {
      case 'click':
        this.tone({ freq: 660, to: 880, dur: 0.06, type: 'triangle', vol: 0.2 });
        break;
      case 'shoot':
        this.tone({ freq: 720, to: 250, dur: 0.09, type: 'square', vol: 0.18 });
        this.noise({ dur: 0.03, vol: 0.07, freq: 1800, type: 'highpass' });
        break;
      case 'enemyShoot':
        this.tone({ freq: 310, to: 120, dur: 0.14, type: 'sawtooth', vol: 0.075 });
        break;
      case 'enemyAim':
        this.tone({ freq: 280, to: 440, dur: 0.26, type: 'sine', vol: 0.065 });
        break;
      case 'hitSteel':
        this.noise({ dur: 0.05, vol: 0.14, freq: 2200, type: 'bandpass', q: 1.2 });
        this.tone({ freq: 1200, to: 700, dur: 0.05, type: 'triangle', vol: 0.05 });
        break;
      case 'hitTank':
        this.tone({ freq: 200, to: 80, dur: 0.08, type: 'triangle', vol: 0.12 });
        this.noise({ dur: 0.07, vol: 0.14, freq: 900, type: 'bandpass' });
        break;
      case 'brick':
        this.noise({ dur: 0.1, vol: 0.14, freq: 700, type: 'lowpass' });
        this.tone({ freq: 180, to: 90, dur: 0.09, type: 'square', vol: 0.055 });
        break;
      case 'explode':
        this.noise({ dur: 0.34, vol: 0.28, freq: 900, type: 'lowpass' });
        this.tone({ freq: 170, to: 40, dur: 0.34, type: 'sawtooth', vol: 0.18 });
        break;
      case 'bossExplode':
        this.noise({ dur: 0.7, vol: 0.34, freq: 650, type: 'lowpass' });
        this.tone({ freq: 220, to: 30, dur: 0.7, type: 'sawtooth', vol: 0.24 });
        this.noise({ dur: 0.35, vol: 0.16, freq: 2200, type: 'highpass', delay: 0.06 });
        break;
      case 'pickup':
        [660, 880, 1320].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.08, type: 'triangle', vol: 0.14, delay: i * 0.07 }),
        );
        break;
      case 'powerup':
        [523, 659, 784, 1047].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.1, type: 'triangle', vol: 0.15, delay: i * 0.07 }),
        );
        break;
      case 'hurt':
        this.tone({ freq: 240, to: 70, dur: 0.32, type: 'sawtooth', vol: 0.22 });
        this.noise({ dur: 0.15, vol: 0.16, freq: 500, type: 'lowpass' });
        break;
      case 'shieldBlock':
        this.tone({ freq: 760, to: 1100, dur: 0.1, type: 'sine', vol: 0.18 });
        this.tone({ freq: 520, dur: 0.12, type: 'triangle', vol: 0.08 });
        break;
      case 'bomb':
        this.noise({ dur: 0.7, vol: 0.32, freq: 500, type: 'lowpass' });
        this.tone({ freq: 110, to: 30, dur: 0.6, type: 'sawtooth', vol: 0.2 });
        break;
      case 'mineDrop':
        this.tone({ freq: 520, to: 300, dur: 0.08, type: 'sine', vol: 0.06 });
        break;
      case 'mineExplode':
        this.noise({ dur: 0.45, vol: 0.26, freq: 700, type: 'lowpass' });
        this.tone({ freq: 150, to: 45, dur: 0.4, type: 'sawtooth', vol: 0.15 });
        break;
      case 'clash':
        this.noise({ dur: 0.04, vol: 0.1, freq: 2600, type: 'highpass' });
        this.tone({ freq: 900, to: 400, dur: 0.04, type: 'triangle', vol: 0.05 });
        break;
      case 'combo':
        this.tone({ freq: 880, to: 1320, dur: 0.09, type: 'triangle', vol: 0.11 });
        break;
      case 'countdown':
        this.tone({ freq: 520, dur: 0.09, type: 'square', vol: 0.12 });
        break;
      case 'go':
        this.tone({ freq: 880, dur: 0.2, type: 'square', vol: 0.14 });
        this.tone({ freq: 1320, dur: 0.22, type: 'square', vol: 0.1, delay: 0.08 });
        break;
      case 'alarm':
        this.tone({ freq: 340, to: 510, dur: 0.25, type: 'sawtooth', vol: 0.1 });
        this.tone({ freq: 340, to: 510, dur: 0.25, type: 'sawtooth', vol: 0.1, delay: 0.32 });
        break;
      case 'win':
        [523, 659, 784, 1047, 1319, 1568].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.22, type: 'triangle', vol: 0.16, delay: i * 0.11 }),
        );
        [523, 659, 784].forEach((f) =>
          this.tone({ freq: f, dur: 0.7, type: 'sine', vol: 0.07, delay: 0.7 }),
        );
        break;
      case 'lose':
        [440, 392, 330, 262].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.26, type: 'triangle', vol: 0.16, delay: i * 0.16 }),
        );
        break;
      case 'star':
        this.tone({ freq: 1568, dur: 0.18, type: 'sine', vol: 0.12 });
        this.tone({ freq: 2093, dur: 0.22, type: 'triangle', vol: 0.06, delay: 0.03 });
        break;
      case 'pause':
        this.tone({ freq: 440, dur: 0.08, type: 'triangle', vol: 0.1 });
        break;
      case 'resume':
        this.tone({ freq: 660, dur: 0.1, type: 'triangle', vol: 0.1 });
        break;
      case 'wave':
        [392, 523, 659].forEach((f, i) =>
          this.tone({ freq: f, to: f * 1.05, dur: 0.16, type: 'triangle', vol: 0.13, delay: i * 0.07 }),
        );
        break;
      case 'waveClear':
        [659, 784, 1047].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.14, type: 'triangle', vol: 0.14, delay: i * 0.08 }),
        );
        this.tone({ freq: 1319, dur: 0.24, type: 'sine', vol: 0.08, delay: 0.24 });
        break;
    }
  }
}