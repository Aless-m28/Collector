/** Tiny procedural sound engine — no audio assets, everything synthesized. */

type SoundName = 'click' | 'open' | 'reveal' | 'rare' | 'legendary' | 'divine' | 'coin' | 'error' | 'success';

class SoundEngine {
  private ctx: AudioContext | null = null;
  enabled = true;

  private context(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType, gain: number, delay = 0) {
    const ctx = this.context();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    amp.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
    amp.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + delay + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.05);
  }

  private noise(duration: number, gain: number) {
    const ctx = this.context();
    if (!ctx) return;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 900;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    source.connect(filter).connect(amp).connect(ctx.destination);
    source.start();
  }

  play(name: SoundName): void {
    if (!this.enabled) return;
    try {
      switch (name) {
        case 'click':
          this.tone(660, 0.06, 'sine', 0.035);
          break;
        case 'open':
          this.noise(0.5, 0.09);
          this.tone(180, 0.35, 'sawtooth', 0.04);
          this.tone(240, 0.5, 'sine', 0.03, 0.08);
          break;
        case 'reveal':
          this.tone(520, 0.18, 'triangle', 0.04);
          this.tone(780, 0.22, 'sine', 0.025, 0.05);
          break;
        case 'rare':
          this.tone(440, 0.3, 'triangle', 0.05);
          this.tone(660, 0.35, 'sine', 0.04, 0.06);
          this.tone(880, 0.5, 'sine', 0.03, 0.12);
          break;
        case 'legendary':
          [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.045, i * 0.09));
          this.noise(0.7, 0.03);
          break;
        case 'divine':
          [261, 392, 523, 659, 1046].forEach((f, i) => this.tone(f, 1.1, 'sine', 0.04, i * 0.11));
          this.tone(130, 1.3, 'sawtooth', 0.025);
          this.noise(1, 0.03);
          break;
        case 'coin':
          this.tone(1046, 0.08, 'square', 0.025);
          this.tone(1318, 0.12, 'square', 0.02, 0.04);
          break;
        case 'error':
          this.tone(200, 0.16, 'square', 0.03);
          this.tone(150, 0.2, 'square', 0.025, 0.08);
          break;
        case 'success':
          this.tone(523, 0.12, 'sine', 0.035);
          this.tone(784, 0.2, 'sine', 0.03, 0.08);
          break;
        default:
          break;
      }
    } catch {
      /* audio is decorative; never block the UI */
    }
  }
}

export const sound = new SoundEngine();
