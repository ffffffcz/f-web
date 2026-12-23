// Procedural Web Audio API sound effects + warm, zero-noise pub ambience
// (muffled pub jukebox chords, formant-synthesized bar chatter, and pub glass/wood foley)

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;

    // Ambient pub soundscape state
    this.ambienceStarted = false;
    this.jukeboxPlayedOnce = false;
    this.crowdLevel = 0.18; // 0..1 scales from Quiet Bar -> Packed Last Call
    this.drunkLevel = 0.0; // 0..1 makes the pub room acoustics warmer & slightly woozier
    this.ambienceMaster = null;
    this.pubRoomBus = null;
    this.roomToneFilter = null;
    this.chatterTimer = null;
    this.foleyTimer = null;
    this.jukeboxTimer = null;
    this.chordStep = 0;

    this._bindUnlockListeners();
  }

  _bindUnlockListeners() {
    if (typeof window === 'undefined') return;
    const onGesture = () => {
      if (this.enabled) this.unlock();
    };
    // iOS Safari reliably unlocks Web Audio on touchend/click/pointerup; bind all common gestures
    for (const evt of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'click', 'keydown']) {
      window.addEventListener(evt, onGesture, { capture: true, passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && this.enabled && this.ctx && this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => {});
        }
      });
    }
  }

  /**
   * Synchronously unlock Web Audio inside any user gesture (handles iOS Safari 'suspended' and 'interrupted' states).
   */
  unlock() {
    if (!this.enabled) return null;
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession API
    }

    const ctx = this._ensureContext(true);
    if (!ctx) return null;

    if (ctx.state !== 'running') {
      // Play a 1-sample silent buffer synchronously to wake iOS Safari's Web Audio hardware session
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore if context cannot start yet
      }
      ctx
        .resume()
        .then(() => this._onContextRunning())
        .catch(() => {});
    } else {
      this._onContextRunning();
    }
    return ctx;
  }

  _onContextRunning() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.ambienceStarted) {
      this._startPubAmbience();
    }
    if (this.ambienceMaster) {
      const target = this.enabled ? this._crowdGain() : 0.0001;
      this.ambienceMaster.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    }
    // Kick off first subtle jukebox chord right away on unlock instead of waiting 2.4s
    if (this.enabled && !this.jukeboxPlayedOnce && this.pubRoomBus) {
      this.jukeboxPlayedOnce = true;
      this._playJukeboxBar();
    }
  }

  setEnabled(val, fromGesture = false) {
    this.enabled = Boolean(val);
    if (this.enabled && (fromGesture || this.ctx)) {
      this.unlock();
    }
    if (this.ambienceMaster && this.ctx) {
      const target = this.enabled ? this._crowdGain() : 0.0001;
      this.ambienceMaster.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
    }
  }

  _crowdGain() {
    // Cozy warm level at Pint 1 (0.55) scaling up smoothly to lively Last Call (1.0)
    return 0.5 + this.crowdLevel * 0.5;
  }

  setCrowdLevel(level) {
    this.crowdLevel = Math.max(0.1, Math.min(1, level));
    if (this.ambienceMaster && this.ctx && this.enabled) {
      this.ambienceMaster.gain.setTargetAtTime(this._crowdGain(), this.ctx.currentTime, 0.45);
    }
  }

  setDrunkLevel(level) {
    this.drunkLevel = Math.max(0, Math.min(1, level));
    if (this.roomToneFilter && this.ctx) {
      // Slightly warmer, swimmy low-pass acoustic muffle as the monkey gets plastered
      const cutoff = 1120 - this.drunkLevel * 440;
      this.roomToneFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.5);
    }
  }

  _ensureContext(fromGesture = false) {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => {
        if (this.ctx && this.ctx.state === 'running') {
          this._onContextRunning();
        }
      };
    }
    if (this.ctx.state !== 'running') {
      this.ctx
        .resume()
        .then(() => {
          if (this.ctx && this.ctx.state === 'running') this._onContextRunning();
        })
        .catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      // Short transient noise buffer used ONLY for percussive SFX (dart whoosh, sisal thud, glass shatter)
      const length = Math.floor(this.ctx.sampleRate * 0.35);
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (!this.ambienceStarted && this.ctx && (fromGesture || this.ctx.state === 'running')) {
      this._startPubAmbience();
    }
    return this.ctx;
  }

  /**
   * Warm, zero-white-noise pub soundscape:
   * 1. Shared warm wooden-room bus with subtle slapback acoustics (lowpassed, zero hiss)
   * 2. Soft muffled back-corner pub jukebox chords (warm electric piano + upright bass)
   * 3. Syllabic formant-synthesized animal/patron voices (pitched glottal murmurs, NOT static noise)
   * 4. Realistic pub foley accents (cheers glass clinks, pint thuds, muffled laughs)
   */
  _startPubAmbience() {
    const ctx = this.ctx;
    if (!ctx || this.ambienceStarted) return;
    this.ambienceStarted = true;

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.enabled ? this._crowdGain() : 0.0001, ctx.currentTime);
    master.connect(ctx.destination);
    this.ambienceMaster = master;

    // Warm pub room bus (gentle low-pass + subtle wood-room reflection delay)
    const roomIn = ctx.createGain();
    roomIn.gain.value = 1.0;

    const roomTone = ctx.createBiquadFilter();
    roomTone.type = 'lowpass';
    roomTone.frequency.value = 1120 - this.drunkLevel * 440;
    roomTone.Q.value = 0.65;
    this.roomToneFilter = roomTone;

    const delayL = ctx.createDelay(0.2);
    delayL.delayTime.value = 0.043;
    const delayR = ctx.createDelay(0.2);
    delayR.delayTime.value = 0.071;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.26;
    const fbGain = ctx.createGain();
    fbGain.gain.value = 0.22;

    roomIn.connect(roomTone);
    roomTone.connect(master);

    // Subtle wooden-pub room reflections
    roomTone.connect(delayL);
    delayL.connect(delayR);
    delayR.connect(fbGain);
    fbGain.connect(delayL);
    delayL.connect(wetGain);
    delayR.connect(wetGain);
    wetGain.connect(master);

    this.pubRoomBus = roomIn;

    // 1. Cozy back-corner pub jukebox (soft muffled lounge/pub chords every ~2.4s)
    const scheduleJukebox = () => {
      if (this.enabled && this.ctx && this.ctx.state === 'running') {
        this.jukeboxPlayedOnce = true;
        this._playJukeboxBar();
      }
      this.jukeboxTimer = setTimeout(scheduleJukebox, 2400);
    };
    this.jukeboxTimer = setTimeout(scheduleJukebox, 2400);
    if (this.enabled && ctx.state === 'running') {
      this.jukeboxPlayedOnce = true;
      this._playJukeboxBar();
    }

    // 2. Conversational formant chatter phrases (scales density with crowdLevel)
    const scheduleChatter = () => {
      if (this.enabled && this.ctx && this.ctx.state === 'running') {
        // Spawn 1 phrase in a quiet pub, up to 2-3 overlapping phrases in a packed pub
        const voices = this.crowdLevel > 0.72 ? 2 : 1;
        for (let i = 0; i < voices; i++) {
          this._playPatronMurmur(i * (0.12 + Math.random() * 0.24));
        }
      }
      // Quieter bar: sparse phrases (~1.7–2.9s); packed bar: lively continuous hubbub (~0.32–0.72s)
      const baseMs = 2150 - this.crowdLevel * 1720;
      const jitterMs = (1.1 - this.crowdLevel * 0.65) * 950;
      this.chatterTimer = setTimeout(scheduleChatter, Math.max(260, baseMs + Math.random() * jitterMs));
    };
    this.chatterTimer = setTimeout(scheduleChatter, 450);

    // 3. Pub foley: glass cheers clinks, wooden pint thuds, warm distant chuckles
    const scheduleFoley = () => {
      const delay = (3.4 - this.crowdLevel * 2.1 + Math.random() * 2.5) * 1000;
      this.foleyTimer = setTimeout(() => {
        if (this.enabled && this.ctx && this.ctx.state === 'running') {
          this._playPubFoley();
        }
        scheduleFoley();
      }, Math.max(850, delay));
    };
    scheduleFoley();
  }

  /**
   * Soft warm muffled pub jukebox: electric piano chord + soft upright bass note.
   * Filtered gently through the pub room bus so it sits warmly in the back of the room.
   */
  _playJukeboxBar() {
    const ctx = this.ctx;
    if (!ctx || !this.pubRoomBus) return;
    const now = ctx.currentTime;

    // Warm pub jazz-folk progression: Fmaj7 -> Dm7 -> Gm7 -> C9
    const chords = [
      { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63] },
      { bass: 73.42, notes: [146.83, 220.0, 261.63, 349.23] },
      { bass: 98.0, notes: [196.0, 233.08, 293.66, 349.23] },
      { bass: 65.41, notes: [196.0, 233.08, 293.66, 329.63] },
    ];
    const chord = chords[this.chordStep % chords.length];
    this.chordStep += 1;

    // Jukebox is slightly quieter as crowd swells, staying warm & unobtrusive
    const jukeVol = 0.017 + (1 - this.crowdLevel) * 0.006;

    // Soft plucked upright bass on beats 1 and 3
    [0, 1.2].forEach((offset, bIdx) => {
      const freq = bIdx === 0 ? chord.bass : chord.bass * 1.5;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      g.gain.setValueAtTime(0.0005, now + offset);
      g.gain.linearRampToValueAtTime(jukeVol * 1.65, now + offset + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.95);
      osc.connect(g);
      g.connect(this.pubRoomBus);
      osc.start(now + offset);
      osc.stop(now + offset + 1.0);
    });

    // Warm Rhodes-style chord swell (gently rolled)
    chord.notes.forEach((f, idx) => {
      const start = now + idx * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.0005, start);
      g.gain.linearRampToValueAtTime(jukeVol * 0.65, start + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0005, start + 2.25);
      osc.connect(g);
      g.connect(this.pubRoomBus);
      osc.start(start);
      osc.stop(start + 2.3);
    });
  }

  /**
   * Formant-synthesized muffled patron speech phrase (4-7 natural syllables).
   * Uses a pitched vocal oscillator through F1/F2 vowel resonators — zero static hiss!
   */
  _playPatronMurmur(startOffset = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.pubRoomBus) return;
    const baseTime = ctx.currentTime + startOffset;

    // Pick a random pub patron voice register (deep bear, mid fox/hound, higher owl/raccoon)
    const registers = [112, 138, 168, 215];
    const basePitch = registers[Math.floor(Math.random() * registers.length)] * (0.92 + Math.random() * 0.16);
    const syllables = 3 + Math.floor(Math.random() * 5);
    const sylDur = 0.13 + Math.random() * 0.07;
    const totalDur = syllables * sylDur + 0.08;

    // Glottal source (warm sawtooth softened by formants)
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(basePitch, baseTime);

    // Two vowel formant filters (F1 + F2) shifted per syllable
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.value = 4.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.Q.value = 5.5;

    const f2Gain = ctx.createGain();
    f2Gain.gain.value = 0.45;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0002, baseTime);

    const peakVol = 0.012 + this.crowdLevel * 0.022;
    const vowels = [
      [420, 1050], // "oh"
      [560, 1280], // "uh"
      [680, 1180], // "ah"
      [390, 1480], // "eh"
    ];

    for (let i = 0; i < syllables; i++) {
      const t = baseTime + i * sylDur;
      const [v1, v2] = vowels[Math.floor(Math.random() * vowels.length)];
      // Natural conversational pitch inflection (slight rise mid-phrase, fall at end)
      const inflection = i === syllables - 1 ? 0.87 : 0.94 + Math.random() * 0.16;
      osc.frequency.linearRampToValueAtTime(basePitch * inflection, t + sylDur * 0.45);
      f1.frequency.setTargetAtTime(v1, t, 0.025);
      f2.frequency.setTargetAtTime(v2, t, 0.025);

      const amp = peakVol * (0.65 + Math.random() * 0.45);
      env.gain.linearRampToValueAtTime(amp, t + sylDur * 0.28);
      env.gain.linearRampToValueAtTime(0.0006, t + sylDur * 0.92);
    }
    env.gain.linearRampToValueAtTime(0.0001, baseTime + totalDur);

    osc.connect(f1);
    osc.connect(f2);
    f1.connect(env);
    f2.connect(f2Gain);
    f2Gain.connect(env);
    env.connect(this.pubRoomBus);

    osc.start(baseTime);
    osc.stop(baseTime + totalDur + 0.04);
  }

  /**
   * Realistic distant bar foley: cheers glass clinks, wooden pint thuds, and warm chuckles.
   */
  _playPubFoley() {
    const ctx = this.ctx;
    if (!ctx || !this.pubRoomBus) return;
    const now = ctx.currentTime;
    const roll = Math.random();
    const vol = 0.009 + this.crowdLevel * 0.016;

    if (roll < 0.48) {
      // Pint glass cheers clink (clean inharmonic glass ring — sometimes a double clink!)
      const strikes = Math.random() < 0.45 ? [0, 0.12] : [0];
      const baseF = 2050 + Math.random() * 650;
      for (const off of strikes) {
        this._playTone(ctx, baseF, now + off, 0.14, vol * 0.85, 'sine');
        this._playTone(ctx, baseF * 1.54, now + off + 0.004, 0.09, vol * 0.48, 'sine');
        this._playTone(ctx, baseF * 2.21, now + off + 0.006, 0.05, vol * 0.22, 'sine');
      }
    } else if (roll < 0.74) {
      // Wooden mug set down on the bar counter
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140 + Math.random() * 35, now);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.075);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(vol * 2.4, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
      osc.connect(g);
      g.connect(this.pubRoomBus);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      // Distant warm muffled bar chuckle ("ha-ha-ha" pitched formant cadence)
      const basePitch = 155 + Math.random() * 85;
      const bursts = 3 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < bursts; i++) {
        const t = now + i * 0.125;
        const osc = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(basePitch * (1.12 - i * 0.06), t);
        osc.frequency.exponentialRampToValueAtTime(basePitch * (0.92 - i * 0.05), t + 0.095);
        bp.type = 'bandpass';
        bp.frequency.value = 620 + Math.random() * 140;
        bp.Q.value = 3.8;
        g.gain.setValueAtTime(0.0005, t);
        g.gain.linearRampToValueAtTime(vol * 1.75, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
        osc.connect(bp);
        bp.connect(g);
        g.connect(this.pubRoomBus);
        osc.start(t);
        osc.stop(t + 0.11);
      }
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

  /**
   * Round III SHOTS!! sound: sharp shot glass clink -> fast single throw-back gulp ->
   * heavy wooden bar slam + pub crowd cheer!
   */
  playShotSlam() {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sharp shot-glass cheers clink
    this._playTone(ctx, 2680, now + 0.02, 0.12, 0.055, 'sine');
    this._playTone(ctx, 4020, now + 0.025, 0.08, 0.032, 'sine');

    // 2. Fast head-back shot gulp
    const gOsc = ctx.createOscillator();
    const gGain = ctx.createGain();
    gOsc.type = 'sine';
    gOsc.frequency.setValueAtTime(195, now + 0.14);
    gOsc.frequency.exponentialRampToValueAtTime(420, now + 0.24);
    gOsc.frequency.exponentialRampToValueAtTime(155, now + 0.34);
    gGain.gain.setValueAtTime(0.001, now + 0.14);
    gGain.gain.linearRampToValueAtTime(0.13, now + 0.19);
    gGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    gOsc.connect(gGain);
    gGain.connect(ctx.destination);
    gOsc.start(now + 0.14);
    gOsc.stop(now + 0.37);

    // 3. Heavy wooden shot-glass SLAM on the bar counter!
    const slamT = now + 0.44;
    const sOsc = ctx.createOscillator();
    const sGain = ctx.createGain();
    sOsc.type = 'triangle';
    sOsc.frequency.setValueAtTime(165, slamT);
    sOsc.frequency.exponentialRampToValueAtTime(44, slamT + 0.12);
    sGain.gain.setValueAtTime(0.32, slamT);
    sGain.gain.exponentialRampToValueAtTime(0.001, slamT + 0.14);
    sOsc.connect(sGain);
    sGain.connect(ctx.destination);
    sOsc.start(slamT);
    sOsc.stop(slamT + 0.15);
    // Crisp glass-rim rattle on slam
    this._playTone(ctx, 2150, slamT, 0.06, 0.045, 'sine');

    // 4. Satisfied monkey "AAH!" exhale + warm pub crowd cheer swell
    const exhaleT = slamT + 0.08;
    if (this.noiseBuffer) {
      const exSrc = ctx.createBufferSource();
      exSrc.buffer = this.noiseBuffer;
      const exBp = ctx.createBiquadFilter();
      exBp.type = 'bandpass';
      exBp.frequency.setValueAtTime(1150, exhaleT);
      exBp.frequency.exponentialRampToValueAtTime(760, exhaleT + 0.24);
      exBp.Q.value = 2.4;
      const exGain = ctx.createGain();
      exGain.gain.setValueAtTime(0.001, exhaleT);
      exGain.gain.linearRampToValueAtTime(0.075, exhaleT + 0.045);
      exGain.gain.exponentialRampToValueAtTime(0.001, exhaleT + 0.28);
      exSrc.connect(exBp);
      exBp.connect(exGain);
      exGain.connect(ctx.destination);
      exSrc.start(exhaleT);
      exSrc.stop(exhaleT + 0.3);
    }

    [196, 261.63, 329.63].forEach((f, idx) => {
      const t = slamT + 0.07 + idx * 0.025;
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 0.92, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.14, t + 0.2);
      bp.type = 'bandpass';
      bp.frequency.value = 680 + idx * 120;
      bp.Q.value = 2.2;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.036, t + 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  /**
   * Celebratory organic monkey pant-hoot for hitting a Bullseye!
   * Built from warm breathy vowel-shaped vocal syllables ("oo" closed hollow hoots +
   * open warm "ah!" barks through dual formant filters + subtle breath noise & room warmth)
   * — zero harsh FM siren buzz.
   * - Outer Bull (25): bouncy double call ("ooh-AAH!")
   * - Inner Double Bull (50): full jubilant monkey cheer ("ooh-ooh-AAH-AAH-WHOO!")
   */
  playMonkeyHowl(isDoubleBull = true) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Shared warm vocal bus (rolls off harsh digital highs + adds tiny cozy pub room slapback)
    const bus = ctx.createBiquadFilter();
    bus.type = 'lowpass';
    bus.frequency.value = 2150;
    bus.Q.value = 0.7;

    const dry = ctx.createGain();
    dry.gain.value = 0.95;
    bus.connect(dry);
    dry.connect(ctx.destination);

    const slap = ctx.createDelay(0.12);
    slap.delayTime.value = 0.048;
    const slapGain = ctx.createGain();
    slapGain.gain.value = 0.16;
    bus.connect(slap);
    slap.connect(slapGain);
    slapGain.connect(ctx.destination);

    const emitSyllable = ({
      start,
      dur,
      fStart,
      fPeak,
      fEnd,
      vowel = 'oo', // 'oo' (hollow lip-rounded hoot) or 'ah' (open excited bark)
      vol = 0.13,
      breath = 0.035,
    }) => {
      const peakT = start + dur * 0.42;

      // 1. Warm vocal-cord core: pure fundamental sine + softer harmonic triangle
      const fund = ctx.createOscillator();
      fund.type = 'sine';
      fund.frequency.setValueAtTime(fStart, start);
      fund.frequency.exponentialRampToValueAtTime(fPeak, peakT);
      fund.frequency.exponentialRampToValueAtTime(fEnd, start + dur);

      const harm = ctx.createOscillator();
      harm.type = vowel === 'ah' ? 'sawtooth' : 'triangle';
      harm.frequency.setValueAtTime(fStart, start);
      harm.frequency.exponentialRampToValueAtTime(fPeak, peakT);
      harm.frequency.exponentialRampToValueAtTime(fEnd, start + dur);

      // Gentle organic pitch quiver (7 Hz natural voice vibrato — subtle, never sci-fi FM!)
      const vib = ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.value = vowel === 'ah' ? 8.5 : 6.2;
      const vibG = ctx.createGain();
      vibG.gain.value = vowel === 'ah' ? 9 : 5;
      vib.connect(vibG);
      vibG.connect(fund.frequency);
      vibG.connect(harm.frequency);

      // Mix fundamental cleanly with filtered vowel formants
      const fundG = ctx.createGain();
      fundG.gain.value = vowel === 'oo' ? 0.68 : 0.34;

      const harmG = ctx.createGain();
      harmG.gain.value = vowel === 'oo' ? 0.32 : 0.66;

      // Vowel tract formants: "oo" = rounded 360/820Hz, "ah" = open 740/1380Hz
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(vowel === 'oo' ? 350 : 640, start);
      f1.frequency.exponentialRampToValueAtTime(vowel === 'oo' ? 460 : 860, peakT);
      f1.frequency.exponentialRampToValueAtTime(vowel === 'oo' ? 380 : 690, start + dur);
      f1.Q.value = vowel === 'oo' ? 2.6 : 3.2;

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(vowel === 'oo' ? 820 : 1280, start);
      f2.frequency.exponentialRampToValueAtTime(vowel === 'oo' ? 960 : 1540, peakT);
      f2.Q.value = 3.8;
      const f2G = ctx.createGain();
      f2G.gain.value = vowel === 'oo' ? 0.28 : 0.55;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0008, start);
      env.gain.linearRampToValueAtTime(vol, start + Math.min(0.026, dur * 0.22));
      env.gain.setValueAtTime(vol * 0.88, start + dur * 0.62);
      env.gain.exponentialRampToValueAtTime(0.0008, start + dur);

      fund.connect(fundG);
      fundG.connect(env);

      harm.connect(harmG);
      harmG.connect(f1);
      harmG.connect(f2);
      f1.connect(env);
      f2.connect(f2G);
      f2G.connect(env);

      // 2. Soft breathy vocal aspiration layer (gives unmistakable organic mouth feel!)
      if (this.noiseBuffer && breath > 0) {
        const air = ctx.createBufferSource();
        air.buffer = this.noiseBuffer;
        const airBp = ctx.createBiquadFilter();
        airBp.type = 'bandpass';
        airBp.frequency.value = vowel === 'oo' ? 900 : 1480;
        airBp.Q.value = 2.4;
        const airEnv = ctx.createGain();
        airEnv.gain.setValueAtTime(0.0005, start);
        airEnv.gain.linearRampToValueAtTime(breath, start + Math.min(0.02, dur * 0.2));
        airEnv.gain.exponentialRampToValueAtTime(0.0005, start + dur * 0.88);
        air.connect(airBp);
        airBp.connect(airEnv);
        airEnv.connect(bus);
        air.start(start);
        air.stop(start + dur + 0.02);
      }

      env.connect(bus);
      fund.start(start);
      harm.start(start);
      vib.start(start);
      fund.stop(start + dur + 0.025);
      harm.stop(start + dur + 0.025);
      vib.stop(start + dur + 0.025);
    };

    if (isDoubleBull) {
      // Bouncy organic chimp victory cheer: "ooh - ooh - AAH - AAH - WHOO!"
      emitSyllable({ start: now + 0.02, dur: 0.095, fStart: 295, fPeak: 425, fEnd: 345, vowel: 'oo', vol: 0.12, breath: 0.028 });
      emitSyllable({ start: now + 0.135, dur: 0.095, fStart: 335, fPeak: 475, fEnd: 380, vowel: 'oo', vol: 0.135, breath: 0.03 });
      emitSyllable({ start: now + 0.255, dur: 0.125, fStart: 430, fPeak: 650, fEnd: 480, vowel: 'ah', vol: 0.15, breath: 0.048 });
      emitSyllable({ start: now + 0.40, dur: 0.135, fStart: 475, fPeak: 720, fEnd: 520, vowel: 'ah', vol: 0.16, breath: 0.052 });
      emitSyllable({ start: now + 0.56, dur: 0.26, fStart: 510, fPeak: 820, fEnd: 560, vowel: 'oo', vol: 0.15, breath: 0.042 });
    } else {
      // Quick charming outer-bull "ooh-AAH!" double hoot
      emitSyllable({ start: now + 0.02, dur: 0.095, fStart: 310, fPeak: 445, fEnd: 360, vowel: 'oo', vol: 0.12, breath: 0.026 });
      emitSyllable({ start: now + 0.135, dur: 0.145, fStart: 425, fPeak: 660, fEnd: 470, vowel: 'ah', vol: 0.145, breath: 0.045 });
    }
  }

  /**
   * Cute organic drunken glottal "hick!" (tiny intake breath + snappy vocal pop).
   */
  playHiccup() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Tiny sharp intake breath puff
    if (this.noiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, now);
      bp.frequency.exponentialRampToValueAtTime(1650, now + 0.04);
      bp.Q.value = 3.2;
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(0.001, now);
      ag.gain.linearRampToValueAtTime(0.045, now + 0.015);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
      air.connect(bp);
      bp.connect(ag);
      ag.connect(ctx.destination);
      air.start(now);
      air.stop(now + 0.055);
    }

    // 2. Quick voiced glottal "hick!" pitch jump with tight stop
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(250, now + 0.012);
    osc.frequency.exponentialRampToValueAtTime(510, now + 0.052);
    bp.type = 'bandpass';
    bp.frequency.value = 720;
    bp.Q.value = 1.6;
    gain.gain.setValueAtTime(0.001, now + 0.012);
    gain.gain.linearRampToValueAtTime(0.068, now + 0.026);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.012);
    osc.stop(now + 0.07);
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
    // Tray clatter + comical annoyed bark/grunt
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
