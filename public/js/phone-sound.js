// Crisp, intimate, tactile Web Audio sound engine for phones (zero external files).
// Acoustically separated from the TV soundstage:
// - High-pass filtered @ 140 Hz so 8–12 living-room phones never rattle or muddy the TV bass
// - Ultra-tight short room air (0.42s ConvolverNode) + clean DynamicsCompressorNode
// - Tactile high-mid Foley transients (card flick, vault latch, ceramic tap, metallic ratchet)
// - Organic ±3% pitch/velocity micro-variation + smart paired vibrate() haptic signatures
// Audio unlocks cleanly on the first user gesture (see phone.js).

const STORE_KEY = 'fg_sound_muted';

const PHONE_AUDIO_SAMPLES = {
  revolverClick: '/audio/revolver-click.wav',
  revolverCock: '/audio/revolver-cock.mp3',
  revolverShot: '/audio/revolver-shot.mp3',
};

export class PhoneSound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;
    this.muted = false;
    this._noise = null;
    this._impulse = null;
    this._buffers = new Map();
    this._loadingBuffers = new Map();
    this._tickStreak = 0;
    this._lastTickAt = 0;
    try {
      this.muted = localStorage.getItem(STORE_KEY) === '1';
    } catch {}
  }

  init() {
    if (this.ctx) {
      this.unlock();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.58;

    // Tight, airy room sheen (0.42s, cached once per AudioContext) for crisp handheld polish.
    try {
      if (!this._impulse) {
        const rate = this.ctx.sampleRate;
        const len = Math.floor(rate * 0.42);
        const buf = this.ctx.createBuffer(2, len, rate);
        for (let ch = 0; ch < 2; ch++) {
          const d = buf.getChannelData(ch);
          for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
        }
        this._impulse = buf;
      }
      const conv = this.ctx.createConvolver();
      conv.buffer = this._impulse;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 320;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4200;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.18;
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 1;
      this.reverbSend.connect(conv);
      conv.connect(hp);
      hp.connect(lp);
      lp.connect(wet);
      wet.connect(this.master);
    } catch {
      this.reverbSend = null;
    }

    // Master acoustic-separation chain: 140 Hz high-pass (clean room separation from TV) → compressor.
    let head = this.master;
    try {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 140;
      hp.Q.value = 0.7;
      head.connect(hp);
      head = hp;
    } catch {}

    try {
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -15;
      comp.knee.value = 14;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;
      head.connect(comp);
      comp.connect(this.ctx.destination);
    } catch {
      head.connect(this.ctx.destination);
    }

    this.unlock();
    this._preloadSamples();
  }

  _preloadSamples() {
    for (const key of Object.keys(PHONE_AUDIO_SAMPLES)) {
      this._loadSample(key);
    }
  }

  _loadSample(key) {
    if (!this.ctx || !PHONE_AUDIO_SAMPLES[key]) return Promise.resolve(null);
    if (this._buffers.has(key)) return Promise.resolve(this._buffers.get(key));
    if (this._loadingBuffers.has(key)) return this._loadingBuffers.get(key);
    const p = fetch(PHONE_AUDIO_SAMPLES[key])
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => {
        this._buffers.set(key, buf);
        this._loadingBuffers.delete(key);
        return buf;
      })
      .catch(() => {
        this._loadingBuffers.delete(key);
        return null;
      });
    this._loadingBuffers.set(key, p);
    return p;
  }

  _playSample(key, { gain = 0.85, offset = 0, wet = 0.1 } = {}) {
    if (!this.ready) return null;
    const buf = this._buffers.get(key);
    if (!buf) {
      this._loadSample(key);
      return null;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = Math.max(0.001, Number(gain) || 0.85);
    src.connect(g);
    this._connectOut(g, wet);
    const safeOffset = Math.max(0, Math.min(Math.max(0, buf.duration - 0.02), Number(offset) || 0));
    src.start(this.ctx.currentTime, safeOffset);
    return src;
  }

  _jitter(amount = 0.03) {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  unlock() {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  get ready() {
    return !!this.ctx && !!this.master && !this.muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMuted(muted) {
    this.muted = !!muted;
    try {
      localStorage.setItem(STORE_KEY, this.muted ? '1' : '0');
    } catch {}
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.58, this.ctx.currentTime, 0.03);
    }
  }

  vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {}
  }

  // --- primitives -----------------------------------------------------------

  _connectOut(node, wet = 0.14) {
    node.connect(this.master);
    if (wet > 0 && this.reverbSend) {
      const send = this.ctx.createGain();
      send.gain.value = wet;
      node.connect(send);
      send.connect(this.reverbSend);
    }
  }

  tone({
    freq,
    type = 'sine',
    dur = 0.25,
    gain = 0.16,
    attack = 0.004,
    endFreq = null,
    when = 0,
    cutoff = null,
    endCutoff = null,
    detune = 0,
    wet = 0.13,
  }) {
    if (!this.ready) return;
    const safeDur = Math.max(0.015, Number(dur) || 0.18);
    const safeAtk = Math.min(safeDur * 0.45, Math.max(0.001, Number(attack) || 0.004));
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, Number(freq) || 300), t0);
    if (detune) osc.detune.setValueAtTime(detune, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, Number(endFreq)), t0 + safeDur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + safeAtk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);
    let last = osc;
    if (cutoff) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(Math.max(80, cutoff), t0);
      if (endCutoff) f.frequency.exponentialRampToValueAtTime(Math.max(80, endCutoff), t0 + safeDur);
      last.connect(f);
      last = f;
    }
    last.connect(g);
    this._connectOut(g, wet);
    osc.start(t0);
    osc.stop(t0 + safeDur + 0.05);
  }

  noiseBuffer() {
    if (this._noise) return this._noise;
    const len = Math.floor(this.ctx.sampleRate * 1.5);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noise = buf;
    return buf;
  }

  noise({ dur = 0.2, gain = 0.14, type = 'bandpass', freq = 1400, endFreq = null, q = 0.9, when = 0, attack = 0.003, wet = 0.09 }) {
    if (!this.ready) return;
    const safeDur = Math.max(0.012, Number(dur) || 0.12);
    const safeAtk = Math.min(safeDur * 0.45, Math.max(0.001, Number(attack) || 0.003));
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(60, freq), t0);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), t0 + safeDur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + safeAtk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);
    src.connect(f);
    f.connect(g);
    this._connectOut(g, wet);
    src.start(t0, Math.random());
    src.stop(t0 + safeDur + 0.05);
  }

  fmBell(freq, when = 0, dur = 0.85, gain = 0.085, { ratio = 2.0, modIndex = 1.9, wet = 0.26 } = {}) {
    if (!this.ready) return;
    const safeDur = Math.max(0.05, Number(dur) || 0.75);
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const baseFreq = Math.max(80, Number(freq) || 523);

    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(baseFreq, t0);

    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(baseFreq * ratio, t0);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(Math.max(1, baseFreq * modIndex), t0);
    modGain.gain.exponentialRampToValueAtTime(0.5, t0 + safeDur * 0.45);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(amp);
    this._connectOut(amp, wet);

    carrier.start(t0);
    mod.start(t0);
    carrier.stop(t0 + safeDur + 0.05);
    mod.stop(t0 + safeDur + 0.05);
  }

  bell(freq, when = 0, dur = 0.95, gain = 0.085, wet = 0.28) {
    if (!this.ready) return;
    this.fmBell(freq, when, dur, gain * 0.85, { ratio: 2.0, modIndex: 1.5, wet });
    this.noise({ dur: 0.018, gain: gain * 0.22, type: 'bandpass', freq: Math.min(5400, freq * 3.4), q: 2.2, when, attack: 0.001, wet: 0.06 });
  }

  marimba(freq, when = 0, dur = 0.28, gain = 0.115, wet = 0.18) {
    if (!this.ready) return;
    this.tone({ freq, type: 'sine', dur, gain, attack: 0.002, when, wet });
    this.tone({ freq: freq * 3.98, type: 'sine', dur: Math.min(0.085, dur * 0.3), gain: gain * 0.32, attack: 0.001, when, wet: wet * 0.6 });
    this.noise({ dur: 0.014, gain: gain * 0.2, type: 'bandpass', freq: Math.min(4400, freq * 2.8), q: 2.0, when, attack: 0.001, wet: 0.04 });
  }

  pluck(freq, when = 0, dur = 0.32, gain = 0.11, wet = 0.18) {
    if (!this.ready) return;
    this.tone({
      freq,
      type: 'triangle',
      dur,
      gain,
      attack: 0.003,
      cutoff: Math.min(4600, freq * 4.6),
      endCutoff: Math.max(360, freq * 1.4),
      when,
      wet,
    });
    this.tone({ freq: freq * 2, type: 'sine', dur: dur * 0.38, gain: gain * 0.24, attack: 0.002, when, wet });
  }

  thump(when = 0, gain = 0.24, freq = 165) {
    // Tuned above 140 Hz phone high-pass so it feels punchy in-hand without speaker rattle!
    if (!this.ready) return;
    this.tone({ freq: Math.max(150, freq), type: 'sine', dur: 0.16, gain, endFreq: 115, when, attack: 0.003, wet: 0.06 });
    this.noise({ dur: 0.04, gain: gain * 0.28, type: 'bandpass', freq: 520, q: 1.0, when, wet: 0.04 });
  }

  clap(when = 0, gain = 0.1) {
    if (!this.ready) return;
    [0, 0.011, 0.023].forEach((dt, i) => {
      const tail = i === 2;
      this.noise({
        dur: tail ? 0.11 : 0.02,
        gain: gain * (tail ? 0.85 : 0.65),
        type: 'bandpass',
        freq: 1750 + i * 250,
        q: tail ? 1.2 : 1.8,
        when: when + dt,
        attack: 0.001,
        wet: tail ? 0.25 : 0.1,
      });
    });
  }

  // --- core one-shot cues (100% backward compatible) ------------------------

  playTap() {
    // Crisp tactile ceramic/keycap click with ±3.5% organic micro-variation.
    const j = this._jitter(0.035);
    this.tone({ freq: 920 * j, endFreq: 560 * j, type: 'triangle', dur: 0.038, gain: 0.068, attack: 0.001, cutoff: 3200, wet: 0.05 });
    this.noise({ dur: 0.014, gain: 0.05, type: 'bandpass', freq: 3400 * j, q: 2.2, attack: 0.001, wet: 0.04 });
  }

  playSelect() {
    // Tactile magnetic detent pop + crisp ascending harmonic tick.
    const j = this._jitter(0.025);
    this.marimba(659.25 * j, 0, 0.12, 0.095, 0.12);
    this.fmBell(987.77 * j, 0.028, 0.18, 0.065, { ratio: 2.0, modIndex: 1.4, wet: 0.15 });
    this.noise({ dur: 0.015, gain: 0.045, type: 'bandpass', freq: 3100 * j, q: 2.0, attack: 0.001, wet: 0.04 });
  }

  playLock() {
    // Satisfying secret mechanical vault-latch seal + warm ascending 5th chime + haptic!
    this.noise({ dur: 0.018, gain: 0.11, type: 'bandpass', freq: 2600, q: 2.4, attack: 0.001, wet: 0.08 });
    this.thump(0, 0.22, 175);
    this.marimba(523.25, 0.01, 0.22, 0.115);
    this.fmBell(783.99, 0.065, 0.45, 0.095, { ratio: 2.0, modIndex: 1.8 });
    this.vibrate([14, 22, 26]);
  }

  playOpen() {
    // Sleek brushed card/sheet open swoosh + warm inviting chime.
    this.noise({ dur: 0.24, gain: 0.08, type: 'bandpass', freq: 900, endFreq: 3400, q: 1.1 });
    this.marimba(493.88, 0.025, 0.3, 0.095);
    this.fmBell(739.99, 0.095, 0.72, 0.085, { ratio: 2.0, modIndex: 1.5 });
  }

  playDraw() {
    // Hyper-tactile thumb card-flick off the deck + sparkle chime.
    const base = 698.46 * this._jitter(0.08);
    this.noise({ dur: 0.09, gain: 0.14, type: 'bandpass', freq: 2200, endFreq: 4400, q: 1.2, attack: 0.001 });
    this.marimba(base, 0.022, 0.28, 0.105);
    this.fmBell(base * 1.5, 0.042, 0.58, 0.068, { ratio: 2.0, modIndex: 1.7 });
  }

  playAllDrawn() {
    // Upbeat 4-note pentatonic ready flourish.
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.marimba(f, i * 0.075, 0.28, 0.095);
      this.fmBell(f, i * 0.075, 0.78, 0.08, { ratio: 2.0, modIndex: 1.6 });
    });
  }

  playRound() {
    // Crisp handheld round-start nudge (high-mid punch so phones never clash with TV bass).
    this.thump(0, 0.24, 170);
    this.marimba(392.0, 0.015, 0.32, 0.11);
    this.marimba(523.25, 0.095, 0.34, 0.11);
    this.fmBell(783.99, 0.17, 0.95, 0.095, { ratio: 2.0, modIndex: 1.7 });
  }

  playAlert() {
    // Crisp 3-note intimate studio chime notification.
    this.marimba(659.25, 0, 0.22, 0.105);
    this.marimba(880.0, 0.08, 0.24, 0.105);
    this.fmBell(1046.5, 0.16, 0.72, 0.09, { ratio: 2.0, modIndex: 1.6 });
  }

  playElimination() {
    // Someone else was eliminated: sharp mid impact + dark descending tritone drop + bell toll.
    this.thump(0, 0.32, 165);
    this.noise({ dur: 0.18, gain: 0.16, type: 'bandpass', freq: 1400, endFreq: 380, q: 0.8 });
    this.tone({ freq: 246.94, endFreq: 146.83, type: 'sawtooth', dur: 0.65, gain: 0.1, cutoff: 1400, endCutoff: 340 });
    this.tone({ freq: 349.23, endFreq: 207.65, type: 'sawtooth', dur: 0.6, gain: 0.075, cutoff: 1300, endCutoff: 300, when: 0.03 });
    this.fmBell(220.0, 0.16, 1.25, 0.095, { ratio: 2.41, modIndex: 2.1 });
  }

  playEliminatedSelf() {
    // YOU were eliminated: unmistakable personal warning pulse → descending minor-2nd drop → somber toll + strong haptic!
    this.thump(0, 0.38, 175);
    this.marimba(493.88, 0, 0.18, 0.12);
    this.marimba(392.0, 0.13, 0.18, 0.12);
    this.marimba(311.13, 0.26, 0.24, 0.12);
    this.tone({ freq: 233.08, endFreq: 110, type: 'sawtooth', dur: 1.15, gain: 0.11, cutoff: 1200, endCutoff: 260, when: 0.38 });
    this.noise({ dur: 0.72, gain: 0.11, type: 'bandpass', freq: 900, endFreq: 260, q: 0.9, when: 0.36 });
    this.fmBell(196.0, 0.44, 1.7, 0.115, { ratio: 2.41, modIndex: 2.4 });
    this.vibrate([90, 50, 140]);
  }

  playCure(progressed, completed) {
    if (completed) {
      this.thump(0, 0.24, 175);
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        this.fmBell(f, i * 0.072, 1.25, 0.095, { ratio: 2.0, modIndex: 1.8 });
      });
      this.clap(0.28, 0.095);
      return;
    }
    if (progressed) {
      this.marimba(587.33, 0, 0.32, 0.105);
      this.fmBell(880.0, 0.095, 1.05, 0.095, { ratio: 2.0, modIndex: 1.8 });
    } else {
      this.tone({ freq: 261.63, endFreq: 196.0, type: 'triangle', dur: 0.38, gain: 0.09, cutoff: 1000 });
      this.noise({ dur: 0.18, gain: 0.04, type: 'bandpass', freq: 620 });
    }
  }

  playInfected() {
    // Covert eerie bio-sonar double-blip + unsettling tritone shimmer in your palm!
    this.fmBell(440.0, 0, 0.35, 0.07, { ratio: 2.75, modIndex: 2.2 });
    this.fmBell(311.13, 0.12, 0.48, 0.075, { ratio: 2.75, modIndex: 2.0 });
    this.tone({ freq: 233.08, endFreq: 174.61, type: 'triangle', dur: 0.42, gain: 0.07, cutoff: 980, when: 0.06 });
  }

  playCheckpoint() {
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.marimba(f, i * 0.072, 0.32, 0.095);
      this.fmBell(f, i * 0.072, 1.05, 0.088, { ratio: 2.0, modIndex: 1.7 });
    });
    this.clap(0.28, 0.085);
  }

  playReveal() {
    this.noise({ dur: 0.26, gain: 0.095, type: 'bandpass', freq: 920, endFreq: 3600, q: 1.0 });
    this.marimba(493.88, 0.04, 0.32, 0.095);
    this.fmBell(739.99, 0.11, 0.85, 0.09, { ratio: 2.0, modIndex: 1.7 });
  }

  playWin() {
    // Genuinely fun personal victory burst: syncopated bouncy major-9th riff + mini clap + confetti sparkle + haptic!
    const riff = [
      [0, 523.25],
      [0.08, 659.25],
      [0.16, 783.99],
      [0.28, 987.77],
      [0.36, 1046.5],
      [0.48, 1318.51],
    ];
    riff.forEach(([t, f], i) => {
      const peak = i >= riff.length - 2;
      this.marimba(f, t, peak ? 0.45 : 0.24, peak ? 0.12 : 0.095);
      this.fmBell(f, t, peak ? 1.35 : 0.65, peak ? 0.105 : 0.075, { ratio: 2.0, modIndex: 1.8 });
    });
    this.clap(0.36, 0.1);
    this.playConfettiPop(0.38);
    this.vibrate([35, 35, 35, 35, 85]);
  }

  playLose() {
    // Sleek, sympathetic descending marimba cadence (playful, never harsh).
    [392.0, 349.23, 293.66, 220.0].forEach((f, i) => {
      this.marimba(f, i * 0.115, 0.34, 0.095);
    });
    this.tone({ freq: 220.0, endFreq: 164.81, type: 'triangle', dur: 0.55, gain: 0.085, cutoff: 1050, when: 0.36 });
  }

  playTick(sec = null) {
    // Escalating crisp watch-tick!
    const now = Date.now();
    let urgency = 0;
    if (Number.isFinite(sec) && sec > 0) {
      urgency = Math.max(0, Math.min(1, (10 - sec) / 9));
    } else {
      if (now - this._lastTickAt < 1450) this._tickStreak = Math.min(10, this._tickStreak + 1);
      else this._tickStreak = 0;
      urgency = this._tickStreak / 10;
    }
    this._lastTickAt = now;
    const mult = Math.pow(2, (urgency * 6) / 12);
    const freq = 1040 * mult;
    this.tone({ freq, endFreq: freq * 0.72, type: 'triangle', dur: 0.035, gain: 0.06 + urgency * 0.03, attack: 0.001, cutoff: 3200, wet: 0.05 });
    this.noise({ dur: 0.015, gain: 0.045, type: 'bandpass', freq: Math.min(5400, 2800 * mult), q: 2.5, attack: 0.001, wet: 0.04 });
  }

  playTimeUp() {
    this.thump(0, 0.28, 175);
    this.tone({ freq: 311.13, endFreq: 185.0, type: 'sawtooth', dur: 0.55, gain: 0.1, cutoff: 1450, endCutoff: 360 });
  }

  /** Stinger (used by Remove One and positive/negative round reveals). */
  playStinger(ok = true) {
    if (ok) {
      this.marimba(587.33, 0, 0.28, 0.11);
      this.fmBell(880.0, 0.07, 0.85, 0.095, { ratio: 2.0, modIndex: 1.8 });
      this.fmBell(1174.66, 0.14, 0.9, 0.075, { ratio: 2.0, modIndex: 1.6 });
    } else {
      this.tone({ freq: 261.63, endFreq: 207.65, type: 'triangle', dur: 0.22, gain: 0.095, cutoff: 1150 });
      this.tone({ freq: 207.65, endFreq: 164.81, type: 'triangle', dur: 0.42, gain: 0.095, cutoff: 950, when: 0.18 });
    }
  }

  // --- specialized handheld Foley cues --------------------------------------

  playCardFlip() {
    const j = this._jitter(0.04);
    this.noise({ dur: 0.06, gain: 0.13, type: 'bandpass', freq: 2600 * j, endFreq: 4800 * j, q: 1.3, attack: 0.001, wet: 0.08 });
    this.marimba(740 * j, 0.012, 0.14, 0.075);
  }

  playCylinderSpin() {
    if (!this.ready) return;
    let t = 0;
    for (let i = 0; i < 8; i++) {
      const p = i / 7;
      const pitch = (2300 + (1 - p) * 900) * this._jitter(0.04);
      this.noise({ dur: 0.014, gain: 0.085, type: 'bandpass', freq: pitch, q: 4.5, when: t, attack: 0.001, wet: 0.08 });
      t += 0.028 + Math.pow(p, 2.0) * 0.07;
    }
    this.noise({ dur: 0.028, gain: 0.12, type: 'bandpass', freq: 1850, q: 3.0, when: t + 0.015, attack: 0.001, wet: 0.12 });
    this.vibrate([12, 24, 12, 30, 14, 42, 22]);
  }

  playRevolverCock() {
    if (!this.ready) return;
    if (!this._playSample('revolverCock', { gain: 0.72, offset: 0.05, wet: 0.08 })) {
      this.noise({ dur: 0.02, gain: 0.13, type: 'bandpass', freq: 2900, q: 3.4, attack: 0.001, wet: 0.08 });
    }
    this.vibrate([12, 55, 16]);
  }

  playDryClick() {
    if (!this.ready) return;
    if (!this._playSample('revolverClick', { gain: 0.95, offset: 0, wet: 0.1 })) {
      this.noise({ dur: 0.015, gain: 0.19, type: 'bandpass', freq: 3700, q: 3.8, attack: 0.001, wet: 0.12 });
      this.tone({ freq: 1520, endFreq: 560, type: 'triangle', dur: 0.028, gain: 0.13, attack: 0.001, cutoff: 4200, wet: 0.1 });
    }
    this.vibrate(24);
  }

  playGunshot() {
    if (!this.ready) return;
    if (!this._playSample('revolverShot', { gain: 0.95, offset: 0.038, wet: 0.14 })) {
      this.noise({ dur: 0.04, gain: 0.34, type: 'highpass', freq: 1200, attack: 0.001, wet: 0.22 });
      this.noise({ dur: 0.26, gain: 0.26, type: 'bandpass', freq: 1650, endFreq: 320, q: 0.7, attack: 0.001, wet: 0.32 });
      this.thump(0, 0.38, 185);
    }
    this.vibrate([85, 40, 110]);
  }

  playDiceRoll(face = null) {
    if (!this.ready) return;
    [0, 0.048, 0.105, 0.18, 0.27].forEach((t, i) => {
      const dec = Math.pow(0.84, i);
      const p = 820 + Math.random() * 520;
      this.tone({ freq: p, endFreq: p * 0.65, type: 'triangle', dur: 0.028, gain: 0.095 * dec, when: t, attack: 0.001, cutoff: 3400, wet: 0.1 });
      this.noise({ dur: 0.016, gain: 0.08 * dec, type: 'bandpass', freq: p * 2.4, q: 2.6, when: t, attack: 0.001, wet: 0.08 });
    });
    const n = Number(face);
    const f = Number.isFinite(n) && n >= 1 ? 493.88 * Math.pow(2, (Math.min(6, n) * 2) / 12) : 659.25;
    this.marimba(f, 0.31, 0.26, 0.095);
    this.vibrate([12, 24, 14, 28, 18]);
  }

  playBidHold() {
    // Tactile magnetic hold-down click + subtle rising tension shimmer!
    if (!this.ready) return;
    this.noise({ dur: 0.016, gain: 0.09, type: 'bandpass', freq: 2900, q: 2.4, attack: 0.001, wet: 0.06 });
    this.tone({ freq: 392.0, endFreq: 523.25, type: 'triangle', dur: 0.18, gain: 0.08, attack: 0.008, cutoff: 2200, wet: 0.16 });
    this.vibrate(14);
  }

  playGavel() {
    if (!this.ready) return;
    [0, 0.145].forEach((t, i) => {
      const amp = i === 1 ? 1.1 : 0.9;
      this.tone({ freq: 260, endFreq: 145, type: 'sine', dur: 0.09, gain: 0.22 * amp, when: t, attack: 0.001, wet: 0.16 });
      this.noise({ dur: 0.022, gain: 0.14 * amp, type: 'bandpass', freq: 2300, q: 2.0, when: t, attack: 0.001, wet: 0.14 });
    });
    this.vibrate([18, 85, 24]);
  }

  playProximityHit(score = 50, threshold = 95) {
    if (!this.ready) return;
    const s = Math.max(0, Math.min(100, Number(score) || 0));
    const thr = Math.max(50, Math.min(100, Number(threshold) || 95));
    if (s >= thr) {
      this.playCheckpoint();
      return;
    }
    const freq = 330 + (s / 100) * 660;
    this.marimba(freq, 0, 0.24, 0.1);
    if (s >= 75) this.fmBell(freq * 1.5, 0.045, 0.65, 0.08, { ratio: 2.0, modIndex: 1.9 });
  }

  playSabotage() {
    if (!this.ready) return;
    this.fmBell(349.23, 0, 0.52, 0.09, { ratio: 2.76, modIndex: 2.8, wet: 0.24 });
    this.noise({ dur: 0.12, gain: 0.11, type: 'bandpass', freq: 2700, endFreq: 900, q: 2.4, attack: 0.002, wet: 0.16 });
    this.vibrate([22, 35, 28]);
  }

  playWhisperPing() {
    // Ultra-subtle secret glass radar ping (keeps your secret move discreet in a crowded room).
    if (!this.ready) return;
    this.fmBell(1318.51, 0, 0.45, 0.055, { ratio: 2.0, modIndex: 1.1, wet: 0.3 });
    this.fmBell(1760.0, 0.075, 0.4, 0.038, { ratio: 2.0, modIndex: 1.0, wet: 0.32 });
    this.vibrate(10);
  }

  playGemChime() {
    if (!this.ready) return;
    [880.0, 1108.73, 1318.51, 1760.0].forEach((f, i) => {
      this.fmBell(f, i * 0.048, 0.65, 0.075, { ratio: 2.5, modIndex: 2.1, wet: 0.3 });
    });
  }

  playConfettiPop(when = 0) {
    if (!this.ready) return;
    const w = Math.max(0, Number(when) || 0);
    this.tone({ freq: 220, endFreq: 760, type: 'sine', dur: 0.048, gain: 0.15, when: w, attack: 0.002, wet: 0.1 });
    this.noise({ dur: 0.16, gain: 0.1, type: 'bandpass', freq: 3600, endFreq: 1600, q: 0.9, when: w + 0.018, attack: 0.002, wet: 0.25 });
    this.fmBell(2093.0, w + 0.035, 0.45, 0.045, { ratio: 2.0, modIndex: 1.4, wet: 0.32 });
  }
}

export function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}
