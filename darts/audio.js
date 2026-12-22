// Procedural Web Audio API sound effects for tactile dart throws and hits

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
  }

  _ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = this.ctx.sampleRate * 0.4;
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  playThrow(sweetSpot = false) {
    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(sweetSpot ? 1400 : 1050, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.14);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.15);
  }

  playImpact(hit, isObjectiveHit = false) {
    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Low percussive sisal thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = hit.isMiss ? 118 : 168;
    const endFreq = hit.isMiss ? 44 : 56;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.075);

    oscGain.gain.setValueAtTime(hit.isMiss ? 0.24 : 0.34, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);

    // 2. Crisp bristle entry transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(hit.isMiss ? 900 : 2100, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.18, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.05);

    // 3. Subtle warm metallic chime for treble, inner bull, or sniper/objective hit
    if (!hit.isMiss && (hit.mult === 3 || (hit.isBull && hit.mult === 2) || isObjectiveHit)) {
      const freq = hit.isBull && hit.mult === 2 ? 784 : isObjectiveHit ? 659.25 : 587.33;
      this._playTone(ctx, freq, now + 0.015, 0.22, 0.075, 'sine');
    }
  }

  playBust() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._playTone(ctx, 210, now, 0.14, 0.08, 'triangle');
    this._playTone(ctx, 165, now + 0.11, 0.22, 0.08, 'triangle');
  }

  playRoundComplete(isGold = false) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isGold ? [440, 554.37, 659.25] : [392, 493.88];
    notes.forEach((f, idx) => {
      this._playTone(ctx, f, now + idx * 0.075, 0.34, 0.065, 'sine');
    });
  }

  playSeriesComplete() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      this._playTone(ctx, f, now + idx * 0.085, 0.45, 0.075, 'sine');
    });
  }

  playDrink() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Subtle glass clink
    this._playTone(ctx, 1880, now + 0.05, 0.14, 0.045, 'sine');
    this._playTone(ctx, 2820, now + 0.055, 0.1, 0.028, 'sine');

    // Three bubbly low-mid glugs as monkey drinks
    for (let i = 0; i < 3; i++) {
      const t = now + 0.32 + i * 0.24;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160 + i * 16, t);
      osc.frequency.exponentialRampToValueAtTime(340 + i * 20, t + 0.09);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.17);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    }

    // Setting glass back on wood bar
    this._playTone(ctx, 145, now + 1.15, 0.09, 0.09, 'triangle');
  }

  playHiccup() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.065);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  _playTone(ctx, freq, startTime, duration, peakGain, type = 'sine') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}

export const sound = new SoundEngine();
