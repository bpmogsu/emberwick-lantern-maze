// Tiny synthesized sound for Emberwick: no audio files, no network.
// Every cue is an oscillator envelope, created lazily on first user gesture
// so the page stays silent (and autoplay-safe) until the player acts.

export class LanternAudio {
  constructor() {
    this.context = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return this.context;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    this.context = new AudioCtor();
    return this.context;
  }

  setMuted(muted) {
    this.muted = muted;
  }

  tone({ freq, endFreq = null, type = 'sine', seconds = 0.16, gain = 0.12, delay = 0 }) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const startAt = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), startAt + seconds);
    amp.gain.setValueAtTime(0.0001, startAt);
    amp.gain.exponentialRampToValueAtTime(gain, startAt + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
    osc.connect(amp).connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + seconds + 0.05);
  }

  step() {
    this.tone({ freq: 210, endFreq: 150, type: 'triangle', seconds: 0.07, gain: 0.045 });
  }

  bump() {
    this.tone({ freq: 92, endFreq: 64, type: 'square', seconds: 0.11, gain: 0.06 });
  }

  gem(count) {
    const base = 660 + count * 90;
    this.tone({ freq: base, type: 'sine', seconds: 0.22, gain: 0.14 });
    this.tone({ freq: base * 1.5, type: 'sine', seconds: 0.3, gain: 0.1, delay: 0.07 });
  }

  flask() {
    this.tone({ freq: 392, endFreq: 587, type: 'triangle', seconds: 0.24, gain: 0.12 });
  }

  chalk() {
    this.tone({ freq: 1180, endFreq: 900, type: 'sawtooth', seconds: 0.06, gain: 0.025 });
  }

  flare() {
    this.tone({ freq: 320, endFreq: 1240, type: 'sawtooth', seconds: 0.42, gain: 0.07 });
    this.tone({ freq: 1560, type: 'sine', seconds: 0.5, gain: 0.08, delay: 0.12 });
  }

  unseal() {
    [523, 659, 784, 1046].forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', seconds: 0.34, gain: 0.13, delay: i * 0.11 });
    });
  }

  win() {
    [523, 659, 784, 1046, 1318].forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', seconds: 0.46, gain: 0.14, delay: i * 0.13 });
    });
  }

  lowOil() {
    this.tone({ freq: 440, endFreq: 415, type: 'sine', seconds: 0.18, gain: 0.07 });
    this.tone({ freq: 440, endFreq: 415, type: 'sine', seconds: 0.18, gain: 0.07, delay: 0.24 });
  }
}
