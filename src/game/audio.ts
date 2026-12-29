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

/**
 * Happy candy-pop loop: bouncy marimba melody, glockenspiel sparkles, soft bass,
 * and light shakers in C major. Four bars, 8th-note steps at 128 BPM.
 */
const MUSIC_BARS = [
  { bass: 48, chord: [60, 64, 67] },
  { bass: 45, chord: [57, 60, 64] },
  { bass: 41, chord: [53, 57, 60] },
  { bass: 43, chord: [55, 59, 62] },
];
const MELODY: number[][] = [
  [72, 76, 79, 76, 74, 76, 79, 84, 79, 76, 74, 72, 74, 76, 72, 0],
  [76, 72, 69, 72, 76, 79, 76, 72, 69, 72, 74, 76, 74, 0, 72, 0],
  [77, 81, 84, 81, 79, 81, 77, 72, 74, 77, 81, 79, 76, 74, 72, 0],
  [74, 79, 83, 79, 81, 79, 76, 74, 72, 74, 76, 79, 76, 0, 72, 0],
];
const SPARKLE_PATTERN = [0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2];
const STEP_DURATION = 60 / 128 / 2;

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
      ? this.settings.musicVolume * 0.6 * (this.ducked ? 0.3 : 1)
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
    while (this.nextNoteTime < ctx.currentTime + 0.24) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += STEP_DURATION;
      this.step = (this.step + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const bus = this.musicBus;
    const ctx = this.ctx;
    if (!bus || !ctx) return;
    const barIndex = Math.floor(step / 16) % 4;
    const bar = MUSIC_BARS[barIndex];
    const inBar = step % 16;
    const delay = Math.max(0, time - ctx.currentTime);

    // Soft bouncing bass.
    if (inBar === 0 || inBar === 8) {
      this.pluckAt(midiToFreq(bar.bass), 0.3, 0.17, time, bus, 'sine');
    } else if (inBar === 6 || inBar === 14) {
      this.pluckAt(midiToFreq(bar.bass + 7), 0.16, 0.07, time, bus, 'sine');
    }

    // Marimba melody.
    const lead = MELODY[barIndex][inBar];
    if (lead > 0) {
      const accent = inBar % 4 === 2 ? 1 : 0.8;
      this.pluckAt(midiToFreq(lead), 0.24, 0.095 * accent, time, bus, 'triangle');
      if (inBar % 8 === 2) {
        this.bellAt(midiToFreq(lead + 12), 0.32, 0.035, time, bus);
      }
    }

    // Glockenspiel sparkle on the off-beats.
    const chord = bar.chord;
    const sparkleNote = chord[SPARKLE_PATTERN[inBar] % chord.length] + 24;
    if (inBar % 2 === 1 || inBar === 0) {
      this.bellAt(midiToFreq(sparkleNote), 0.22, inBar === 0 ? 0.04 : 0.028, time, bus);
    }

    // Soft bouncy kick and light maracas.
    if (inBar === 0 || inBar === 8) this.kickAt(time, 0.14);
    if (inBar === 4) this.kickAt(time, 0.08);
    if (inBar % 2 === 0) {
      this.noiseAt({ dur: 0.03, vol: 0.022, freq: 5600, type: 'highpass', delay }, bus);
    }
    if (inBar % 4 === 2) {
      this.noiseAt({ dur: 0.045, vol: 0.035, freq: 3800, q: 1.6, type: 'bandpass', delay }, bus);
    }
  }

  private kickAt(time: number, vol: number): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(58, time + 0.11);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  /** Warm marimba/pluck: soft attack, quick candy decay. */
  private pluckAt(
    freq: number,
    dur: number,
    vol: number,
    time: number,
    bus: AudioNode,
    type: OscillatorType = 'triangle',
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0004, vol), time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  /** Tiny glockenspiel bell with one soft overtone. */
  private bellAt(freq: number, dur: number, vol: number, time: number, bus: AudioNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0004, vol), time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    gain.connect(bus);
    for (const [mult, level, type] of [
      [1, 1, 'sine'],
      [2, 0.32, 'triangle'],
    ] as Array<[number, number, OscillatorType]>) {
      const osc = ctx.createOscillator();
      const sub = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * mult, time);
      sub.gain.value = level;
      osc.connect(sub);
      sub.connect(gain);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    }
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
    this.toneAt(opts.freq, opts.dur, opts.type ?? 'sine', opts.vol, t, opts.to, opts.bus ?? this.sfxBus);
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

  private chime(notes: number[], step: number, dur: number, vol: number, type: OscillatorType = 'triangle'): void {
    notes.forEach((freq, i) => {
      this.tone({ freq, dur, type, vol, delay: i * step });
    });
  }

  // -------------------------------------------------------------------- sfx

  play(name: SfxName): void {
    const ctx = this.ctx;
    if (!ctx || !this.settings.sfx) return;
    if (ctx.state === 'suspended') void ctx.resume();

    switch (name) {
      case 'click':
        this.tone({ freq: 560, to: 860, dur: 0.07, type: 'sine', vol: 0.17 });
        this.tone({ freq: 1180, dur: 0.04, type: 'sine', vol: 0.05, delay: 0.025 });
        break;
      case 'shoot':
        // Bubbly toy pop.
        this.tone({ freq: 720, to: 320, dur: 0.075, type: 'sine', vol: 0.2 });
        this.tone({ freq: 1080, to: 620, dur: 0.05, type: 'triangle', vol: 0.08, delay: 0.015 });
        this.noise({ dur: 0.025, vol: 0.04, freq: 1900, type: 'bandpass', q: 1.4 });
        break;
      case 'enemyShoot':
        this.tone({ freq: 340, to: 200, dur: 0.11, type: 'triangle', vol: 0.09 });
        this.tone({ freq: 520, to: 300, dur: 0.06, type: 'sine', vol: 0.05, delay: 0.02 });
        break;
      case 'enemyAim':
        this.tone({ freq: 480, to: 660, dur: 0.16, type: 'sine', vol: 0.06 });
        this.tone({ freq: 660, dur: 0.09, type: 'triangle', vol: 0.045, delay: 0.16 });
        break;
      case 'hitSteel':
        this.tone({ freq: 1400, to: 980, dur: 0.09, type: 'triangle', vol: 0.12 });
        this.tone({ freq: 2100, dur: 0.07, type: 'sine', vol: 0.05 });
        this.noise({ dur: 0.03, vol: 0.05, freq: 3400, type: 'highpass' });
        break;
      case 'hitTank':
        this.tone({ freq: 330, to: 150, dur: 0.08, type: 'sine', vol: 0.17 });
        this.noise({ dur: 0.055, vol: 0.09, freq: 520, type: 'lowpass' });
        break;
      case 'brick':
        // Double candy crunch.
        this.noise({ dur: 0.05, vol: 0.12, freq: 1500, type: 'bandpass', q: 1.1 });
        this.tone({ freq: 660, to: 440, dur: 0.06, type: 'triangle', vol: 0.08 });
        this.noise({ dur: 0.045, vol: 0.09, freq: 1150, type: 'bandpass', q: 1.1, delay: 0.045 });
        this.tone({ freq: 520, dur: 0.05, type: 'triangle', vol: 0.06, delay: 0.045 });
        break;
      case 'explode':
        // Soft poof + friendly pop.
        this.noise({ dur: 0.26, vol: 0.24, freq: 720, type: 'lowpass' });
        this.tone({ freq: 230, to: 70, dur: 0.24, type: 'sine', vol: 0.2 });
        this.tone({ freq: 420, to: 240, dur: 0.1, type: 'triangle', vol: 0.08, delay: 0.03 });
        break;
      case 'bossExplode':
        this.noise({ dur: 0.55, vol: 0.28, freq: 640, type: 'lowpass' });
        this.tone({ freq: 210, to: 55, dur: 0.5, type: 'sine', vol: 0.22 });
        this.chime([880, 740, 660, 550], 0.09, 0.16, 0.07, 'triangle');
        this.tone({ freq: 1320, dur: 0.4, type: 'sine', vol: 0.05, delay: 0.32 });
        break;
      case 'pickup':
        this.chime([784, 988, 1175], 0.055, 0.1, 0.14, 'sine');
        this.tone({ freq: 1568, dur: 0.25, type: 'sine', vol: 0.04, delay: 0.14 });
        break;
      case 'powerup':
        this.chime([659, 784, 988, 1319, 1568], 0.055, 0.11, 0.12, 'triangle');
        this.tone({ freq: 1976, dur: 0.3, type: 'sine', vol: 0.045, delay: 0.3 });
        break;
      case 'hurt':
        // Cartoon boing, never harsh.
        this.tone({ freq: 500, to: 250, dur: 0.15, type: 'triangle', vol: 0.19 });
        this.tone({ freq: 300, to: 190, dur: 0.18, type: 'sine', vol: 0.13, delay: 0.1 });
        this.noise({ dur: 0.07, vol: 0.07, freq: 420, type: 'lowpass' });
        break;
      case 'shieldBlock':
        this.tone({ freq: 1046, dur: 0.14, type: 'sine', vol: 0.14 });
        this.tone({ freq: 1318, dur: 0.14, type: 'sine', vol: 0.08, delay: 0.03 });
        this.tone({ freq: 1568, dur: 0.18, type: 'sine', vol: 0.05, delay: 0.06 });
        break;
      case 'bomb':
        this.noise({ dur: 0.5, vol: 0.26, freq: 780, type: 'lowpass' });
        this.tone({ freq: 260, to: 65, dur: 0.4, type: 'sine', vol: 0.19 });
        this.chime([523, 659, 784, 1047], 0.06, 0.12, 0.08, 'triangle');
        break;
      case 'mineDrop':
        this.tone({ freq: 520, to: 760, dur: 0.09, type: 'sine', vol: 0.09 });
        break;
      case 'mineExplode':
        this.noise({ dur: 0.26, vol: 0.2, freq: 820, type: 'lowpass' });
        this.tone({ freq: 270, to: 115, dur: 0.22, type: 'sine', vol: 0.13 });
        break;
      case 'clash':
        this.tone({ freq: 1250, dur: 0.04, type: 'sine', vol: 0.09 });
        this.noise({ dur: 0.03, vol: 0.04, freq: 3200, type: 'highpass' });
        break;
      case 'combo':
        this.chime([1046, 1318], 0.055, 0.1, 0.11, 'sine');
        this.tone({ freq: 1760, dur: 0.22, type: 'sine', vol: 0.045, delay: 0.1 });
        break;
      case 'countdown':
        this.tone({ freq: 600, dur: 0.09, type: 'sine', vol: 0.12 });
        this.tone({ freq: 900, dur: 0.05, type: 'triangle', vol: 0.04 });
        break;
      case 'go':
        this.chime([784, 1046, 1318], 0.06, 0.13, 0.12, 'triangle');
        this.tone({ freq: 1568, dur: 0.35, type: 'sine', vol: 0.055, delay: 0.18 });
        break;
      case 'alarm':
        // Friendly "boop-boop" warning instead of a siren.
        this.tone({ freq: 520, to: 640, dur: 0.16, type: 'sine', vol: 0.09 });
        this.tone({ freq: 520, to: 640, dur: 0.18, type: 'sine', vol: 0.085, delay: 0.22 });
        break;
      case 'win':
        this.chime([523, 659, 784, 1047, 1318, 1047, 1318, 1568], 0.105, 0.19, 0.12, 'triangle');
        this.chime([523, 659, 784, 1047], 0.02, 0.7, 0.045, 'sine');
        this.tone({ freq: 2093, dur: 0.5, type: 'sine', vol: 0.045, delay: 0.84 });
        break;
      case 'lose':
        this.chime([523, 494, 440, 392], 0.15, 0.22, 0.11, 'triangle');
        this.tone({ freq: 330, to: 294, dur: 0.55, type: 'sine', vol: 0.055, delay: 0.45 });
        this.noise({ dur: 0.2, vol: 0.06, freq: 400, type: 'lowpass', delay: 0.5 });
        break;
      case 'star':
        this.tone({ freq: 1568, dur: 0.2, type: 'sine', vol: 0.12 });
        this.tone({ freq: 2093, dur: 0.22, type: 'sine', vol: 0.06, delay: 0.03 });
        break;
      case 'pause':
        this.tone({ freq: 700, to: 460, dur: 0.11, type: 'sine', vol: 0.11 });
        break;
      case 'resume':
        this.tone({ freq: 460, to: 720, dur: 0.11, type: 'sine', vol: 0.11 });
        break;
      case 'wave':
        this.chime([523, 659, 784], 0.055, 0.14, 0.11, 'triangle');
        this.tone({ freq: 1046, dur: 0.25, type: 'sine', vol: 0.04, delay: 0.17 });
        break;
      case 'waveClear':
        this.chime([659, 784, 988, 1318], 0.065, 0.14, 0.11, 'triangle');
        this.tone({ freq: 1568, dur: 0.3, type: 'sine', vol: 0.05, delay: 0.27 });
        break;
    }
  }
}