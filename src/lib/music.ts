/**
 * Procedural cinematic soundtrack.
 * No audio files: pads, bass, bells and pulses are synthesized with WebAudio.
 * The engine keeps one loop per mood and crossfades between them.
 */

export type MusicMood = 'menu' | 'reveal' | 'epic';

interface Chord {
  root: number;
  notes: number[];
}

// Slow cinematic progression in D minor: Dm, Bb, F, C (and darker variants).
const PROGRESSIONS: Record<MusicMood, Chord[]> = {
  menu: [
    { root: 73.42, notes: [146.83, 174.61, 220, 293.66] },
    { root: 58.27, notes: [116.54, 146.83, 174.61, 233.08] },
    { root: 87.31, notes: [174.61, 220, 261.63, 349.23] },
    { root: 65.41, notes: [130.81, 164.81, 196, 261.63] },
  ],
  reveal: [
    { root: 73.42, notes: [146.83, 174.61, 220, 293.66] },
    { root: 55, notes: [110, 138.59, 164.81, 220] },
    { root: 58.27, notes: [116.54, 146.83, 174.61, 233.08] },
    { root: 61.74, notes: [123.47, 146.83, 185, 246.94] },
  ],
  epic: [
    { root: 73.42, notes: [146.83, 174.61, 220, 293.66, 349.23] },
    { root: 58.27, notes: [116.54, 146.83, 174.61, 233.08, 293.66] },
    { root: 87.31, notes: [174.61, 220, 261.63, 349.23, 440] },
    { root: 82.41, notes: [164.81, 207.65, 246.94, 329.63] },
  ],
};

// D minor pentatonic: the bell melody never clashes with the pads.
const ARP_NOTES: Record<MusicMood, number[]> = {
  menu: [293.66, 349.23, 440, 523.25, 587.33, 698.46, 880],
  reveal: [293.66, 349.23, 440, 523.25, 587.33, 880, 1046.5],
  epic: [293.66, 440, 523.25, 587.33, 698.46, 880, 1174.66],
};

class MusicEngine {
  enabled = true;
  private volume = 0.5;
  private mood: MusicMood = 'menu';
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padBus: GainNode | null = null;
  private bellBus: GainNode | null = null;
  private timer: number | null = null;
  private nextPad = 0;
  private nextBell = 0;
  private nextPulse = 0;
  private chordIndex = 0;
  private bellIndex = 0;
  private playing = false;
  private visibilityBound = false;

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentMood(): MusicMood {
    return this.mood;
  }

  private context(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!ctor) return null;
      try {
        this.ctx = new ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && this.playing) void this.ctx.resume().catch(() => undefined);
    return this.ctx;
  }

  private impulse(ctx: AudioContext, seconds: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.4);
      }
    }
    return buffer;
  }

  private build(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = 0;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -22;
    compressor.knee.value = 22;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.32;
    master.connect(compressor).connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(ctx, 3.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    wet.connect(reverb).connect(compressor);

    const padBus = ctx.createGain();
    padBus.gain.value = 1;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1150;
    padFilter.Q.value = 0.5;
    padBus.connect(padFilter).connect(master);
    padFilter.connect(wet);

    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.42;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    delay.connect(damp).connect(feedback).connect(delay);
    delay.connect(wet);

    const bellBus = ctx.createGain();
    bellBus.gain.value = 0.8;
    bellBus.connect(master);
    bellBus.connect(delay);

    this.ctx = ctx;
    this.master = master;
    this.padBus = padBus;
    this.bellBus = bellBus;

    if (!this.visibilityBound) {
      this.visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        const audio = this.ctx;
        if (!audio || !this.playing) return;
        if (document.hidden) void audio.suspend().catch(() => undefined);
        else void audio.resume().catch(() => undefined);
      });
    }
  }

  private applyGain(fade = 2.4): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const level = this.enabled ? Math.max(0.0001, this.volume * 0.34) : 0.0001;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.linearRampToValueAtTime(level, now + fade);
  }

  /** Must be called from a user gesture: browsers block audio before any input. */
  start(): void {
    if (typeof window === 'undefined') return;
    const ctx = this.context();
    if (!ctx) return;
    if (!this.master) this.build(ctx);
    if (!this.enabled) return;
    this.playing = true;
    this.nextPad = 0;
    this.nextBell = 0;
    this.nextPulse = 0;
    if (this.timer === null) this.timer = window.setInterval(() => this.tick(), 220);
    this.applyGain();
    void ctx.resume().catch(() => undefined);
    this.tick();
  }

  stop(): void {
    this.playing = false;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.applyGain(1.1);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
      return;
    }
    // Never create an AudioContext outside a gesture: only resume an existing one.
    if (this.ctx) this.start();
  }

  setMood(mood: MusicMood): void {
    if (this.mood === mood) return;
    this.mood = mood;
    this.chordIndex = 0;
    const now = this.ctx?.currentTime ?? 0;
    this.nextPad = now + 0.5;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.playing) this.applyGain(0.4);
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing || !this.enabled) return;
    // A hidden tab or a suspended context would queue notes that all fire at once
    // when the page comes back. Skip those ticks and resync on the next audible one.
    if (document.hidden || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const horizon = now + 0.7;

    if (this.nextPad < now) this.nextPad = now + 0.12;
    if (this.nextBell < now) this.nextBell = now + 0.25;
    if (this.nextPulse < now) this.nextPulse = now + 0.6;

    const chords = PROGRESSIONS[this.mood];
    const padLength = this.mood === 'epic' ? 6.4 : 8.4;
    while (this.nextPad < horizon) {
      this.playChord(chords[this.chordIndex % chords.length], this.nextPad, padLength);
      this.chordIndex += 1;
      this.nextPad += padLength;
    }

    const bellStep = this.mood === 'epic' ? 0.34 : this.mood === 'reveal' ? 0.44 : 0.62;
    const notes = ARP_NOTES[this.mood];
    while (this.nextBell < horizon) {
      if (Math.random() < 0.84) this.playBell(notes[this.bellIndex % notes.length], this.nextBell);
      this.bellIndex += 1;
      this.nextBell += bellStep;
    }

    if (this.mood !== 'menu') {
      const pulseStep = this.mood === 'epic' ? 1.28 : 1.92;
      while (this.nextPulse < horizon) {
        this.playPulse(this.nextPulse);
        this.nextPulse += pulseStep;
      }
    }
  }

  private playChord(chord: Chord, at: number, length: number): void {
    const ctx = this.ctx;
    const bus = this.padBus;
    if (!ctx || !bus) return;
    const attack = 1.8;
    const release = 2.8;
    chord.notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = index === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = index % 2 === 0 ? -4 : 4;
      const level = 0.042 / Math.sqrt(chord.notes.length);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(level, at + attack + index * 0.14);
      gain.gain.linearRampToValueAtTime(0.0001, at + length + release);
      osc.connect(gain).connect(bus);
      osc.start(at);
      osc.stop(at + length + release + 0.1);
    });
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.value = chord.root;
    bassGain.gain.setValueAtTime(0.0001, at);
    bassGain.gain.linearRampToValueAtTime(0.05, at + 1.4);
    bassGain.gain.linearRampToValueAtTime(0.0001, at + length + 2.2);
    bass.connect(bassGain).connect(bus);
    bass.start(at);
    bass.stop(at + length + 2.4);
  }

  private playBell(freq: number, at: number): void {
    const ctx = this.ctx;
    const bus = this.bellBus;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.017, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.7);
    osc.connect(gain).connect(bus);
    osc.start(at);
    osc.stop(at + 1.8);
  }

  private playPulse(at: number): void {
    const ctx = this.ctx;
    const bus = this.bellBus;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(72, at);
    osc.frequency.exponentialRampToValueAtTime(42, at + 0.3);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.06, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
    osc.connect(gain).connect(bus);
    osc.start(at);
    osc.stop(at + 0.6);
  }
}

export const music = new MusicEngine();
