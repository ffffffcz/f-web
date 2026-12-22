// Procedural Web Audio API sound effects + progressive ambient pub crowd soundscape

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
    this.longNoiseBuffer = null;

    // Ambient pub crowd loop state
    this.ambienceStarted = false;
    this.crowdLevel = 0.18; // 0..1 scales progressively from Quiet Bar -> Packed Last Call
    this.ambienceMaster = null;
    this.clinkTimer = null;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    if (this.ambienceMaster && this.ctx) {
      const target = this.enabled ? this._crowdGain() : 0.0001;
      this.ambienceMaster.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    }
  }

  _crowdGain() {
    // Gentle, atmospheric volume scaling from quiet pub (0.04) to lively Last Call (0.17)
    return 0.025 + this.crowdLevel * 0.145;
  }

  setCrowdLevel(level) {
    this.crowdLevel = Math.max(0.1, Math.min(1, level));
    if (this.ambienceMaster && this.ctx && this.enabled) {
      this.ambienceMaster.gain.setTargetAtTime(this._crowdGain(), this.ctx.currentTime, 0.45);
    }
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
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (!this.ambienceStarted && this.ctx) {
      this._startPubAmbience();
    }
    return this.ctx;
  }

  /**
   * Warm procedural pub crowd murmur + distant room warmth + occasional glass clinks.
   */
  _startPubAmbience() {
    const ctx = this.ctx;
    if (!ctx || this.ambienceStarted) return;
    this.ambienceStarted = true;

    // 4-second looping pink-ish noise buffer for smooth crowd chatter
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }
    this.longNoiseBuffer = buf;

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.enabled ? this._crowdGain() : 0.0001, ctx.currentTime);
    master.connect(ctx.destination);
    this.ambienceMaster = master;

    // Layer 1: Warm vocal-band crowd murmur (320Hz - 950Hz) with slow organic breathing LFO
    const murmur = ctx.createBufferSource();
    murmur.buffer = buf;
    murmur.loop = true;

    const bp1 = ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.value = 540;
    bp1.Q.value = 1.25;

    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'lowpass';
    bp2.frequency.value = 1150;

    const murmurGain = ctx.createGain();
    murmurGain.gain.value = 0.72;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.24;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 140;
    lfo.connect(lfoDepth);
    lfoDepth.connect(bp1.frequency);

    murmur.connect(bp1);
    bp1.connect(bp2);
    bp2.connect(murmurGain);
    murmurGain.connect(master);
    murmur.start();
    lfo.start();

    // Layer 2: Soft low-end pub room warmth
    const room = ctx.createBufferSource();
    room.buffer = buf;
    room.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 185;
    const roomGain = ctx.createGain();
    roomGain.gain.value = 0.55;
    room.connect(lp);
    lp.connect(roomGain);
    roomGain.connect(master);
    room.start();

    // Layer 3: Periodic background pub glass clinks & warm murmur swells (more frequent when crowded!)
    const scheduleClink = () => {
      const delay = (2.8 - this.crowdLevel * 1.9 + Math.random() * 2.4) * 1000;
      this.clinkTimer = setTimeout(() => {
        if (this.enabled && this.ctx && this.ctx.state === 'running') {
          this._playAmbientPubAccent();
        }
        scheduleClink();
      }, Math.max(700, delay));
    };
    scheduleClink();
  }

  _playAmbientPubAccent() {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = (0.008 + this.crowdLevel * 0.018);

    if (Math.random() < 0.65) {
      // Distant pint glass clink
      const f = 1950 + Math.random() * 750;
      this._playTone(ctx, f, now, 0.11, vol, 'sine');
      this._playTone(ctx, f * 1.48, now + 0.01, 0.08, vol * 0.6, 'sine');
    } else if (this.noiseBuffer) {
      // Soft muffled crowd laugh / chatter swell
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(460 + Math.random() * 280, now);
      bp.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(vol * 2.2, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.38);
    }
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

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hit.isMiss ? 118 : 168, now);
    osc.frequency.exponentialRampToValueAtTime(hit.isMiss ? 44 : 56, now + 0.075);

    oscGain.gain.setValueAtTime(hit.isMiss ? 0.24 : 0.34, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);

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

    this._playTone(ctx, 1880, now + 0.05, 0.14, 0.045, 'sine');
    this._playTone(ctx, 2820, now + 0.055, 0.1, 0.028, 'sine');

    for (let i = 0; i < 3; i++) {
      const t = now + 0.28 + i * 0.24;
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

    this._playTone(ctx, 145, now + 1.08, 0.09, 0.09, 'triangle');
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

  playSquint() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._playTone(ctx, 290, now, 0.075, 0.028, 'sine');
  }

  playShatter() {
    const ctx = this._ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    [1680, 2240, 2980, 3520].forEach((freq, i) => {
      this._playTone(ctx, freq + Math.random() * 160, now + i * 0.022, 0.16, 0.055, 'sine');
    });
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.18);
  }

  playPenaltyFoam() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.24);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700, now);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playPatronHit() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Tray clatter + comical annoyed bark/grunt!
    this._playTone(ctx, 1420, now, 0.12, 0.06, 'triangle');
    this._playTone(ctx, 1980, now + 0.03, 0.1, 0.045, 'sine');

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now + 0.04);
    osc.frequency.linearRampToValueAtTime(320, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(135, now + 0.26);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 820;
    gain.gain.setValueAtTime(0.001, now + 0.04);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.04);
    osc.stop(now + 0.29);
  }

  playWallClink() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._playTone(ctx, 920, now, 0.09, 0.06, 'triangle');
    this._playTone(ctx, 1340, now + 0.015, 0.07, 0.04, 'sine');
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
