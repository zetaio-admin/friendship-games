// Studio-grade procedural Web Audio sound engine for the TV screen (zero external files).
// Built on game-audio psychoacoustics for high-tension live broadcast party games:
// - Master warmth EQ + DynamicsCompressorNode + cached stereo studio room ConvolverNode
// - Tactile multi-band transients, FM bells, marimba bars, lip-scooped brass, studio handclaps
// - Organic micro-variation (±2–4%) and pitch-escalating combo streaks (joins, flips, countdowns)
// - Living ambient scenes ('lobby', 'deal', 'game', 'tension', 'result', and an infectious
//   124 BPM funk-pop Victory Podium groove for 'victory')
// - Game-specific Foley cues (revolver cylinder spin, dry click, gunshot, dice clatter,
//   auction gavel, hot/cold semantic proximity radar, sabotage clang, whisper ping, gem chime)

const JOIN_PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
const FLIP_PENTATONIC = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

const AUDIO_SAMPLES = {
  revolverClick: '/audio/revolver-click.wav',
  revolverCock: '/audio/revolver-cock.mp3',
  revolverShot: '/audio/revolver-shot.mp3',
  highStakesLoop: '/audio/high-stakes-loop.mp3',
};

export class TvSound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.fx = null;
    this.reverbSend = null;
    this.muted = false;
    this.amb = null;
    this.sceneName = 'none';
    this.pendingScene = 'none';
    this._noise = null;
    this._impulse = null;
    this._buffers = new Map();
    this._loadingBuffers = new Map();
    // Psychoacoustic combo & escalation streak memory
    this._joinStreak = 0;
    this._lastJoinAt = 0;
    this._flipStreak = 0;
    this._lastFlipAt = 0;
    this._tickStreak = 0;
    this._lastTickAt = 0;
  }

  init() {
    if (this.ctx) {
      this.unlock();
      if (this.pendingScene !== 'none' && (!this.amb || this.amb.name !== this.pendingScene)) {
        const next = this.pendingScene;
        this.pendingScene = 'none';
        this.scene(next);
      }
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
    this.master.gain.value = this.muted ? 0 : 0.92;

    // Announcement / one-shot bus — punches cleanly over a lively party room.
    this.fx = this.ctx.createGain();
    this.fx.gain.value = 1.32;
    this.fx.connect(this.master);

    // Cached stereo algorithmic studio room impulse response (generated once per AudioContext).
    try {
      if (!this._impulse) this._impulse = this._makeImpulse(1.7, 2.8);
      const conv = this.ctx.createConvolver();
      conv.buffer = this._impulse;
      const revHp = this.ctx.createBiquadFilter();
      revHp.type = 'highpass';
      revHp.frequency.value = 180;
      const revLp = this.ctx.createBiquadFilter();
      revLp.type = 'lowpass';
      revLp.frequency.value = 4400;
      const revWet = this.ctx.createGain();
      revWet.gain.value = 0.27;
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 1;
      this.reverbSend.connect(conv);
      conv.connect(revHp);
      revHp.connect(revLp);
      revLp.connect(revWet);
      revWet.connect(this.master);
    } catch {
      this.reverbSend = null;
    }

    // Master broadcast warmth chain: DC high-pass → studio body low-shelf → presence clarity → compressor.
    let head = this.master;
    try {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 32;
      hp.Q.value = 0.7;

      const body = this.ctx.createBiquadFilter();
      body.type = 'lowshelf';
      body.frequency.value = 140;
      body.gain.value = 2.0;

      const presence = this.ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2800;
      presence.Q.value = 0.9;
      presence.gain.value = 1.4;

      head.connect(hp);
      hp.connect(body);
      body.connect(presence);
      head = presence;
    } catch {}

    try {
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 14;
      comp.ratio.value = 3.8;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;
      head.connect(comp);
      comp.connect(this.ctx.destination);
    } catch {
      head.connect(this.ctx.destination);
    }

    this.unlock();
    this._preloadSamples();

    const pending = this.pendingScene;
    this.pendingScene = 'none';
    if (pending !== 'none') this.scene(pending);
  }

  _preloadSamples() {
    for (const key of Object.keys(AUDIO_SAMPLES)) {
      this._loadSample(key);
    }
  }

  _loadSample(key) {
    if (!this.ctx || !AUDIO_SAMPLES[key]) return Promise.resolve(null);
    if (this._buffers.has(key)) return Promise.resolve(this._buffers.get(key));
    if (this._loadingBuffers.has(key)) return this._loadingBuffers.get(key);
    const p = fetch(AUDIO_SAMPLES[key])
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

  _playSample(key, { gain = 0.9, rate = 1, offset = 0, when = 0, target = null, wet = 0.16, loop = false } = {}) {
    if (!this.ctx || !this.master) return null;
    if (!loop && !this.ready) return null;
    const buf = this._buffers.get(key);
    if (!buf) {
      this._loadSample(key);
      return null;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!loop;
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, Number(rate) || 1));
    const g = this.ctx.createGain();
    g.gain.value = Math.max(0.001, Number(gain) || 0.9);
    src.connect(g);
    const out = target || this.fx || this.master;
    g.connect(out);
    if (wet > 0 && this.reverbSend && !loop) {
      const send = this.ctx.createGain();
      send.gain.value = wet;
      g.connect(send);
      send.connect(this.reverbSend);
    }
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const safeOffset = Math.max(0, Math.min(Math.max(0, buf.duration - 0.02), Number(offset) || 0));
    src.start(t0, safeOffset);
    return src;
  }

  _makeImpulse(seconds = 1.7, decay = 2.8) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    // Distinct early reflection tap times for natural studio width.
    const taps = [
      [0.011, 0.55],
      [0.019, 0.42],
      [0.029, 0.34],
      [0.043, 0.25],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        const early = i < rate * 0.045 ? 1.2 : 1;
        data[i] = (Math.random() * 2 - 1) * env * early;
      }
      for (const [sec, amp] of taps) {
        const idx = Math.floor(rate * (sec + ch * 0.0037));
        if (idx < len) data[idx] += (ch === 0 ? 1 : -1) * amp * 0.45;
      }
    }
    return buf;
  }

  _jitter(amount = 0.03) {
    return 1 + (Math.random() * 2 - 1) * amount;
  }

  unlock() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  get ready() {
    return !!this.ctx && !!this.master && !this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  // --- studio synthesis primitives ------------------------------------------

  _connectOut(node, target, wet = 0.22) {
    const dest = target || this.fx || this.master;
    node.connect(dest);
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
    dur = 0.3,
    gain = 0.2,
    attack = 0.008,
    endFreq = null,
    when = 0,
    target = null,
    cutoff = null,
    endCutoff = null,
    q = 0.9,
    detune = 0,
    wet = 0.18,
  }) {
    if (!this.ready) return;
    const safeDur = Math.max(0.015, Number(dur) || 0.2);
    const safeAtk = Math.min(safeDur * 0.45, Math.max(0.002, Number(attack) || 0.006));
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, Number(freq) || 220), t0);
    if (detune) osc.detune.setValueAtTime(detune, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, Number(endFreq)), t0 + safeDur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + safeAtk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);

    let last = osc;
    if (cutoff) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = q;
      f.frequency.setValueAtTime(Math.max(40, cutoff), t0);
      if (endCutoff) f.frequency.exponentialRampToValueAtTime(Math.max(40, endCutoff), t0 + safeDur);
      last.connect(f);
      last = f;
    }
    last.connect(g);
    this._connectOut(g, target, wet);
    osc.start(t0);
    osc.stop(t0 + safeDur + 0.08);
  }

  noiseBuffer() {
    if (this._noise) return this._noise;
    const len = Math.floor(this.ctx.sampleRate * 2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noise = buf;
    return buf;
  }

  noise({
    dur = 0.3,
    gain = 0.2,
    type = 'bandpass',
    freq = 1000,
    endFreq = null,
    q = 0.8,
    when = 0,
    attack = 0.006,
    target = null,
    wet = 0.14,
  }) {
    if (!this.ready) return;
    const safeDur = Math.max(0.012, Number(dur) || 0.15);
    const safeAtk = Math.min(safeDur * 0.45, Math.max(0.001, Number(attack) || 0.004));
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(25, freq), t0);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t0 + safeDur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + safeAtk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);
    src.connect(f);
    f.connect(g);
    this._connectOut(g, target, wet);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + safeDur + 0.08);
  }

  /** Crystalline 2-operator FM bell / vibraphone / coin sparkle. */
  fmBell(
    freq,
    when = 0,
    dur = 1.2,
    gain = 0.1,
    { ratio = 2.0, modIndex = 2.4, target = null, wet = 0.4 } = {},
  ) {
    if (!this.ready) return;
    const safeDur = Math.max(0.05, Number(dur) || 1.0);
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    const baseFreq = Math.max(40, Number(freq) || 440);

    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(baseFreq, t0);

    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(baseFreq * ratio, t0);

    const modGain = this.ctx.createGain();
    const peakMod = baseFreq * modIndex;
    modGain.gain.setValueAtTime(Math.max(1, peakMod), t0);
    // Modulation decays faster than carrier for realistic metallic/mallet strike bloom
    modGain.gain.exponentialRampToValueAtTime(0.5, t0 + safeDur * 0.48);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.005);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + safeDur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(amp);
    this._connectOut(amp, target, wet);

    carrier.start(t0);
    mod.start(t0);
    carrier.stop(t0 + safeDur + 0.08);
    mod.stop(t0 + safeDur + 0.08);
  }

  /** Warm crystalline celesta / vibraphone chime with mallet transient + FM shimmer. */
  bell(freq, when = 0, dur = 1.45, gain = 0.11, target = null, wet = 0.42) {
    if (!this.ready) return;
    this.fmBell(freq, when, dur, gain * 0.78, { ratio: 2.0, modIndex: 1.5, target, wet });
    this.tone({
      freq: freq * 3.01,
      type: 'sine',
      dur: dur * 0.42,
      gain: gain * 0.16,
      when,
      attack: 0.004,
      target,
      wet,
    });
    // Crisp mallet knock transient
    this.noise({
      dur: 0.024,
      gain: gain * 0.25,
      type: 'bandpass',
      freq: Math.min(5400, freq * 3.6),
      q: 2.4,
      when,
      attack: 0.001,
      target,
      wet: 0.1,
    });
  }

  /** Tactile wooden marimba bar hit — bouncy, joyful, organic (Mario Party / Jackbox feel). */
  marimba(freq, when = 0, dur = 0.36, gain = 0.14, target = null, wet = 0.24) {
    if (!this.ready) return;
    this.tone({
      freq,
      type: 'sine',
      dur,
      gain,
      attack: 0.003,
      when,
      target,
      wet,
    });
    // Characteristic rosewood 4th harmonic overtone (short decay)
    this.tone({
      freq: freq * 3.98,
      type: 'sine',
      dur: Math.min(0.11, dur * 0.32),
      gain: gain * 0.34,
      attack: 0.002,
      when,
      target,
      wet: wet * 0.7,
    });
    // Woody mallet tap
    this.noise({
      dur: 0.018,
      gain: gain * 0.22,
      type: 'bandpass',
      freq: Math.min(4200, freq * 2.8),
      q: 2.0,
      when,
      attack: 0.001,
      target,
      wet: 0.06,
    });
  }

  /** Warm Rhodes / electric-piano pluck — clean, expressive, rich. */
  pluck(freq, when = 0, dur = 0.55, gain = 0.13, target = null, wet = 0.28) {
    if (!this.ready) return;
    this.tone({
      freq,
      type: 'triangle',
      dur,
      gain,
      attack: 0.005,
      cutoff: Math.min(4800, freq * 5.2),
      endCutoff: Math.max(300, freq * 1.4),
      when,
      target,
      wet,
    });
    this.fmBell(freq, when, dur * 0.55, gain * 0.28, { ratio: 3.0, modIndex: 1.1, target, wet: wet * 0.85 });
  }

  /** Punchy orchestral/funk brass stab or swell with subtle horn lip-attack scoop. */
  brass(
    freq,
    when = 0,
    dur = 0.85,
    gain = 0.1,
    target = null,
    { brightness = 2500, attack = 0.04, endFreq = null, wet = 0.34, scoop = false } = {},
  ) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + Math.max(0, Number(when) || 0);
    for (const detune of [-7, 7]) {
      if (scoop && !endFreq) {
        // Real horn lip-scoop into target pitch
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.detune.setValueAtTime(detune, t0);
        osc.frequency.setValueAtTime(Math.max(20, freq * 0.96), t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq), t0 + 0.036);
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 1.1;
        f.frequency.setValueAtTime(Math.max(400, brightness * 0.55), t0);
        f.frequency.exponentialRampToValueAtTime(Math.max(500, brightness), t0 + Math.max(0.025, attack));
        f.frequency.exponentialRampToValueAtTime(Math.max(300, brightness * 0.38), t0 + Math.max(0.06, dur));
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * 0.56), t0 + Math.max(0.008, attack));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.05, dur));
        osc.connect(f);
        f.connect(g);
        this._connectOut(g, target, wet);
        osc.start(t0);
        osc.stop(t0 + Math.max(0.05, dur) + 0.08);
      } else {
        this.tone({
          freq,
          endFreq,
          type: 'sawtooth',
          dur,
          gain: gain * 0.55,
          attack,
          detune,
          cutoff: Math.max(400, brightness),
          endCutoff: Math.max(280, brightness * 0.35),
          when,
          target,
          wet,
        });
      }
    }
    // Sub-octave warm body
    this.tone({
      freq: freq * 0.5,
      endFreq: endFreq ? endFreq * 0.5 : null,
      type: 'triangle',
      dur: dur * 1.04,
      gain: gain * 0.46,
      attack,
      cutoff: 920,
      when,
      target,
      wet: wet * 0.45,
    });
  }

  /** Warm lush stereo-detuned synth string/pad chord. */
  padChord(freqs, when = 0, dur = 2.6, gain = 0.055, target = null, { cutoff = 1450, attack = 0.35 } = {}) {
    if (!this.ready) return;
    const per = gain / Math.max(1, Math.sqrt(freqs.length));
    for (const f of freqs) {
      this.tone({ freq: f, type: 'triangle', dur, gain: per, attack, detune: -5, cutoff, when, target, wet: 0.44 });
      this.tone({ freq: f, type: 'sine', dur, gain: per * 0.85, attack: attack * 1.15, detune: 5, when, target, wet: 0.44 });
    }
  }

  /** Punchy resonant synth-funk bass (saw + sub sine with filter pluck) for celebration grooves. */
  funkBass(freq, when = 0, dur = 0.32, gain = 0.24, target = null) {
    if (!this.ready) return;
    this.tone({
      freq,
      type: 'sawtooth',
      dur,
      gain: gain * 0.62,
      attack: 0.006,
      cutoff: 1250,
      endCutoff: 240,
      q: 2.2,
      when,
      target,
      wet: 0.06,
    });
    this.tone({
      freq,
      type: 'sine',
      dur: dur * 1.05,
      gain: gain * 0.72,
      attack: 0.006,
      when,
      target,
      wet: 0.03,
    });
  }

  /** Punchy broadcast timpani / kick / cinema impact. */
  thump(when = 0, gain = 0.38, freq = 86, target = null) {
    if (!this.ready) return;
    this.tone({ freq, type: 'sine', dur: 0.48, gain, endFreq: Math.max(28, freq * 0.4), when, target, attack: 0.003, wet: 0.14 });
    this.tone({ freq: freq * 1.55, type: 'triangle', dur: 0.14, gain: gain * 0.34, endFreq: Math.max(30, freq * 0.68), when, target, attack: 0.002, wet: 0.08 });
    this.noise({ dur: 0.06, gain: gain * 0.26, type: 'lowpass', freq: 320, when, target, wet: 0.06 });
  }

  /** Authentic layered studio handclap (4 micro-staggered bursts + bright air tail). */
  clap(when = 0, gain = 0.14, target = null) {
    if (!this.ready) return;
    const offsets = [0, 0.01, 0.021, 0.033];
    offsets.forEach((dt, i) => {
      const isTail = i === offsets.length - 1;
      this.noise({
        dur: isTail ? 0.16 : 0.026,
        gain: gain * (isTail ? 0.85 : 0.68),
        type: 'bandpass',
        freq: isTail ? 1650 : 1400 + i * 240,
        endFreq: isTail ? 1100 : null,
        q: isTail ? 1.1 : 1.7,
        when: when + dt,
        attack: 0.001,
        target,
        wet: isTail ? 0.38 : 0.16,
      });
    });
  }

  /** Crisp wooden rim-click / woodblock accent. */
  rimClick(when = 0, gain = 0.075, freq = 960, target = null) {
    if (!this.ready) return;
    this.tone({ freq, endFreq: freq * 0.72, type: 'triangle', dur: 0.038, gain, attack: 0.001, cutoff: 3200, when, target, wet: 0.1 });
    this.noise({ dur: 0.02, gain: gain * 0.65, type: 'bandpass', freq: Math.min(5000, freq * 2.5), q: 2.6, when, attack: 0.001, target, wet: 0.08 });
  }

  /** Crisp light percussion shaker for upbeat music beds. */
  shaker(when = 0, gain = 0.032, target = null) {
    if (!this.ready) return;
    this.noise({ dur: 0.048, gain, type: 'highpass', freq: 6400, q: 0.9, when, attack: 0.002, target, wet: 0.1 });
  }

  /** Warm studio audience cheer / celebratory shimmer swell. */
  crowdSwell(when = 0, dur = 1.6, gain = 0.07, target = null) {
    if (!this.ready) return;
    this.noise({ dur, gain, type: 'bandpass', freq: 880, endFreq: 2100, q: 0.85, when, attack: dur * 0.28, target, wet: 0.45 });
    this.noise({ dur: dur * 0.9, gain: gain * 0.65, type: 'bandpass', freq: 2400, endFreq: 3800, q: 1.1, when: when + 0.08, attack: dur * 0.25, target, wet: 0.5 });
  }

  // --- music / ambience scenes ----------------------------------------------

  scene(name) {
    this.pendingScene = name;
    if (!this.ctx) return;
    if (this.amb && this.amb.name === name) return;
    this.stopAmbience();
    this.sceneName = name;
    if (name === 'none') return;
    this.startAmbience(name);
  }

  stopAmbience() {
    if (!this.amb) return;
    this.amb.alive = false;
    const { bus, nodes, intervals } = this.amb;
    this.amb = null;
    intervals.forEach((id) => {
      clearInterval(id);
      clearTimeout(id);
    });
    try {
      if (this.ctx) {
        bus.gain.cancelScheduledValues(this.ctx.currentTime);
        bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.14);
      }
    } catch {}
    setTimeout(() => {
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      try {
        bus.disconnect();
      } catch {}
    }, 800);
  }

  startAmbience(name) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(this.master);
    // Victory podium groove fills the room; high-stakes game/tension beds drive excitement without drowning voices.
    const level =
      name === 'victory'
        ? 0.36
        : name === 'tension'
          ? 0.3
          : name === 'game'
            ? 0.24
            : name === 'result'
              ? 0.22
              : name === 'lobby'
                ? 0.18
                : 0.16;
    bus.gain.linearRampToValueAtTime(level, ctx.currentTime + (name === 'victory' ? 0.55 : 0.85));
    const nodes = [];
    const intervals = [];

    const addDrone = (freq, type, gain, lfo, depth, cutoff) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      const lfoOsc = ctx.createOscillator();
      lfoOsc.frequency.value = lfo;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = depth;
      lfoOsc.connect(lfoGain);
      lfoGain.connect(g.gain);
      osc.connect(g);
      let out = g;
      if (cutoff) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = cutoff;
        g.connect(f);
        out = f;
      }
      out.connect(bus);
      osc.start();
      lfoOsc.start();
      nodes.push(osc, lfoOsc);
    };

    if (name === 'lobby') {
      // Stylish Late-Night Game-Show Lounge (96 BPM, 4-bar groove):
      // Warm Am9 → Fmaj9 → Dm9 → E7sus4 electric piano chops, walking plucked bass,
      // soft brushed shakers, and playful pentatonic marimba/FM-bell fills.
      const beat = 60 / 96; // 0.625s
      const barMs = Math.round(beat * 4 * 1000); // 2500ms
      const bars = [
        { bass: [110.0, 130.81, 164.81], chord: [220.0, 261.63, 329.63, 392.0, 493.88], fill: [523.25, 659.25, 783.99] }, // Am9
        { bass: [87.31, 110.0, 130.81], chord: [174.61, 220.0, 261.63, 329.63, 392.0], fill: [440.0, 523.25, 659.25] }, // Fmaj9
        { bass: [146.83, 130.81, 110.0], chord: [146.83, 220.0, 261.63, 329.63], fill: [587.33, 523.25, 440.0] }, // Dm9
        { bass: [164.81, 146.83, 123.47], chord: [164.81, 246.94, 293.66, 392.0], fill: [493.88, 587.33, 659.25] }, // Em7
      ];
      let bar = 0;
      const playBar = () => {
        if (!this.ready) return;
        const b = bars[bar % bars.length];
        // Warm Rhodes chord swell on beat 1 + gentle syncopated chop on beat 2.5
        this.padChord(b.chord, 0, beat * 3.8, 0.16, bus, { cutoff: 1250, attack: 0.25 });
        this.pluck(b.chord[1], beat * 2.5, beat * 0.85, 0.06, bus, 0.35);
        this.pluck(b.chord[3], beat * 2.5, beat * 0.85, 0.055, bus, 0.35);
        // Smooth upright-bass walking groove
        this.tone({ freq: b.bass[0], type: 'triangle', dur: beat * 1.4, gain: 0.2, attack: 0.015, cutoff: 380, when: 0, target: bus, wet: 0.06 });
        this.tone({ freq: b.bass[1], type: 'triangle', dur: beat * 0.9, gain: 0.15, attack: 0.012, cutoff: 380, when: beat * 2, target: bus, wet: 0.06 });
        this.tone({ freq: b.bass[2], type: 'triangle', dur: beat * 0.75, gain: 0.14, attack: 0.012, cutoff: 380, when: beat * 3.25, target: bus, wet: 0.06 });
        // Light brushed pulse (kick on 1, ghost rim on 2 & 4, soft shaker)
        this.thump(0, 0.12, 64, bus);
        this.rimClick(beat * 1.0, 0.025, 880, bus);
        this.rimClick(beat * 3.0, 0.028, 920, bus);
        for (let i = 0; i < 4; i++) {
          this.shaker(beat * (i + 0.5), i % 2 === 0 ? 0.022 : 0.03, bus);
        }
        // Playful crystalline marimba/FM bell sparkle
        this.marimba(b.fill[0], beat * 0.5, 0.42, 0.065, bus, 0.32);
        this.bell(b.fill[1], beat * 1.75, 1.35, 0.048, bus, 0.45);
        if (bar % 2 === 1) this.bell(b.fill[2], beat * 3.5, 1.2, 0.042, bus, 0.48);
        bar++;
      };
      playBar();
      intervals.push(setInterval(playBar, barMs));
    } else if (name === 'deal') {
      // Shuffling-Table Anticipation Groove (116 BPM): taut D Dorian marimba ostinato + rim ticks.
      addDrone(73.42, 'sine', 0.14, 0.11, 0.04, 260);
      const stepMs = Math.round((60 / 116 / 2) * 1000); // 8th notes ~259ms
      const arp = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 440.0];
      let step = 0;
      const tick = () => {
        if (!this.ready) return;
        const f = arp[step % arp.length];
        this.marimba(f, 0, 0.32, step % 4 === 0 ? 0.095 : 0.068, bus, 0.28);
        if (step % 4 === 0) this.thump(0, 0.14, 62, bus);
        if (step % 4 === 2) this.rimClick(0, 0.04, 1180, bus);
        if (step % 2 === 1) this.shaker(0, 0.025, bus);
        step++;
      };
      tick();
      intervals.push(setInterval(tick, stepMs));
    } else if (name === 'game' || name === 'tension') {
      // High-Stakes Broadcast Thriller Loop (CC0 Suspense_Thriller_Full.wav, exact 32s loop).
      // 'game' plays sleek & brooding with vocal warmth; 'tension' opens up brighter & slightly faster for firing/climax.
      const isTension = name === 'tension';
      const ambRef = { name, bus, nodes, intervals, alive: true };
      const fallbackNodes = [];
      const fallbackIntervals = [];

      const stopFallback = () => {
        fallbackIntervals.forEach((id) => {
          clearInterval(id);
          clearTimeout(id);
        });
        fallbackIntervals.length = 0;
        fallbackNodes.forEach((n) => {
          try {
            n.stop();
          } catch {}
        });
        fallbackNodes.length = 0;
      };

      const startHighStakesBuffer = (buf) => {
        if (!ambRef.alive || this.amb !== ambRef || !this.ctx || !buf) return false;
        stopFallback();
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.playbackRate.value = isTension ? 1.055 : 1.0;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = isTension ? 14000 : 5600;
        filter.Q.value = 0.65;

        const loopGain = ctx.createGain();
        loopGain.gain.setValueAtTime(0.001, ctx.currentTime);
        loopGain.gain.linearRampToValueAtTime(isTension ? 1.0 : 0.86, ctx.currentTime + 0.65);

        src.connect(filter);
        filter.connect(loopGain);
        loopGain.connect(bus);
        src.start(ctx.currentTime);
        nodes.push(src);
        return true;
      };

      const startFallbackPulse = () => {
        // Driving high-stakes ostinato fallback while the MP3 decodes (or if offline).
        const bpm = isTension ? 124 : 114;
        const beat = 60 / bpm;
        const stepMs = Math.round((beat / 2) * 1000);
        const ostinato = [110.0, 110.0, 130.81, 110.0, 146.83, 110.0, 164.81, 146.83];
        let step = 0;
        const tick = () => {
          if (!ambRef.alive || !this.ready) return;
          const f = ostinato[step % ostinato.length];
          this.tone({ freq: f, type: 'sawtooth', dur: beat * 0.44, gain: isTension ? 0.14 : 0.1, attack: 0.006, cutoff: isTension ? 1250 : 880, when: 0, target: bus, wet: 0.16 });
          if (step % 4 === 0) this.thump(0, isTension ? 0.24 : 0.17, 62, bus);
          if (step % 2 === 1) this.rimClick(0, isTension ? 0.042 : 0.028, step % 8 === 7 ? 1560 : 1220, bus);
          step++;
        };
        tick();
        const id = setInterval(tick, stepMs);
        fallbackIntervals.push(id);
        intervals.push(id);
      };

      const existing = this._buffers.get('highStakesLoop');
      if (existing) {
        this.amb = ambRef;
        startHighStakesBuffer(existing);
        return;
      }
      startFallbackPulse();
      this.amb = ambRef;
      this._loadSample('highStakesLoop').then((buf) => {
        if (buf) startHighStakesBuffer(buf);
      });
      return;
    } else if (name === 'result') {
      // Single-game celebratory scoreboard glow (108 BPM): bright Cmaj9 → Fmaj9 → G13 → Cadd9.
      const beat = 60 / 108;
      const barMs = Math.round(beat * 4 * 1000);
      const chords = [
        [130.81, 261.63, 329.63, 392.0, 493.88],
        [174.61, 261.63, 329.63, 440.0, 523.25],
        [196.0, 293.66, 392.0, 493.88, 587.33],
        [130.81, 261.63, 329.63, 392.0, 587.33],
      ];
      let bar = 0;
      const playBar = () => {
        if (!this.ready) return;
        const c = chords[bar % chords.length];
        this.padChord(c, 0, beat * 4.2, 0.17, bus, { cutoff: 1650, attack: 0.25 });
        this.thump(0, 0.14, 68, bus);
        this.shaker(beat * 1.5, 0.025, bus);
        this.shaker(beat * 3.5, 0.028, bus);
        this.marimba(c[2] * 2, beat * 0.5, 0.45, 0.065, bus, 0.35);
        this.bell(c[4] * 2, beat * 1.5, 1.5, 0.052, bus, 0.48);
        this.marimba(c[3] * 2, beat * 3.0, 0.45, 0.055, bus, 0.35);
        bar++;
      };
      playBar();
      intervals.push(setInterval(playBar, barMs));
    } else if (name === 'victory') {
      // INFECTIOUS GAME-SHOW VICTORY PODIUM GROOVE (124 BPM, 8-bar Funk-Pop Party!).
      // Syncopated funk bass, punchy kick + studio handclaps on 2 & 4, swung shakers,
      // bouncy offbeat marimba chops, hooky syncopated FM-bell melody, horn stabs on
      // turnarounds, and playful sparkling glockenspiel + confetti pops every 4 bars!
      const beat = 60 / 124; // ~0.4839s per beat; 4 beats = ~1.935s
      const barMs = Math.round(beat * 4 * 1000);
      const progression = [
        {
          // Bar 1: Cmaj9 — joyful lift-off
          bass: [[0, 130.81], [1.5, 261.63], [2.0, 130.81], [3.0, 196.0], [3.5, 220.0]],
          chop: [261.63, 329.63, 392.0, 493.88, 587.33],
          mel: [[0, 523.25], [0.75, 659.25], [1.5, 783.99], [2.5, 1046.5], [3.25, 880.0]],
          stab: [523.25, 659.25],
        },
        {
          // Bar 2: G/B — bouncy syncopated answer
          bass: [[0, 123.47], [1.5, 246.94], [2.0, 123.47], [3.0, 146.83], [3.5, 196.0]],
          chop: [246.94, 293.66, 392.0, 493.88],
          mel: [[0, 987.77], [0.75, 783.99], [1.75, 880.0], [2.5, 783.99], [3.5, 659.25]],
        },
        {
          // Bar 3: Am9 — smooth funk bounce
          bass: [[0, 110.0], [1.5, 220.0], [2.0, 110.0], [3.0, 164.81], [3.5, 196.0]],
          chop: [220.0, 261.63, 329.63, 392.0, 493.88],
          mel: [[0, 659.25], [0.75, 783.99], [1.5, 880.0], [2.5, 1046.5], [3.25, 880.0]],
        },
        {
          // Bar 4: Fmaj9 → G turnaround — horn stab + sparkle!
          bass: [[0, 87.31], [1.5, 174.61], [2.0, 98.0], [3.0, 146.83], [3.5, 196.0]],
          chop: [174.61, 220.0, 261.63, 329.63, 392.0],
          mel: [[0, 783.99], [0.75, 659.25], [1.5, 587.33], [2.5, 659.25], [3.25, 783.99]],
          stab: [349.23, 440.0, 523.25],
          sparkle: true,
        },
        {
          // Bar 5: Dm9 — playful dance climb
          bass: [[0, 146.83], [1.5, 293.66], [2.0, 146.83], [3.0, 220.0], [3.5, 196.0]],
          chop: [293.66, 349.23, 440.0, 523.25, 659.25],
          mel: [[0, 659.25], [0.75, 698.46], [1.5, 880.0], [2.5, 1046.5], [3.5, 880.0]],
          stab: [587.33, 698.46],
        },
        {
          // Bar 6: G13 — high-energy game-show lift
          bass: [[0, 98.0], [1.5, 196.0], [2.0, 98.0], [3.0, 146.83], [3.5, 164.81]],
          chop: [246.94, 293.66, 392.0, 440.0, 587.33],
          mel: [[0, 783.99], [0.75, 880.0], [1.5, 987.77], [2.5, 1174.66], [3.25, 1046.5]],
        },
        {
          // Bar 7: Em7 — soaring celebration peak
          bass: [[0, 164.81], [1.5, 246.94], [2.0, 164.81], [3.0, 196.0], [3.5, 146.83]],
          chop: [246.94, 329.63, 392.0, 493.88],
          mel: [[0, 1318.51], [0.75, 1174.66], [1.5, 1046.5], [2.5, 987.77], [3.25, 880.0]],
        },
        {
          // Bar 8: F/G → C pickup — ecstatic party turnaround!
          bass: [[0, 98.0], [1.0, 146.83], [2.0, 196.0], [3.0, 220.0], [3.5, 246.94]],
          chop: [261.63, 349.23, 440.0, 523.25],
          mel: [[0, 880.0], [0.75, 987.77], [1.5, 1046.5], [2.25, 1174.66], [3.0, 1318.51]],
          stab: [392.0, 493.88, 587.33],
          sparkle: true,
        },
      ];

      let bar = 0;
      const playVictoryBar = () => {
        if (!this.ready) return;
        const p = progression[bar % progression.length];

        // 1. Warm bright pad cushion
        this.padChord(p.chop.slice(0, 4), 0, beat * 4.2, 0.14, bus, { cutoff: 2000, attack: 0.14 });

        // 2. Bouncy syncopated marimba / Rhodes chops (beats 0.5, 1.5, 2.75, 3.5)
        for (const off of [0.5, 1.5, 2.75]) {
          const t = off * beat;
          this.marimba(p.chop[1], t, 0.24, 0.068, bus, 0.22);
          this.marimba(p.chop[2], t, 0.24, 0.062, bus, 0.22);
          if (p.chop[3]) this.pluck(p.chop[3], t, 0.22, 0.045, bus, 0.25);
        }

        // 3. Punchy brass horn stabs on key bars (funky lip-scooped stabs!)
        if (p.stab) {
          for (const sf of p.stab) {
            this.brass(sf, 0, beat * 0.65, 0.072, bus, { brightness: 2600, attack: 0.025, wet: 0.34, scoop: true });
            this.brass(sf, beat * 2.5, beat * 0.5, 0.058, bus, { brightness: 2500, attack: 0.02, wet: 0.34, scoop: true });
          }
        }

        // 4. Funky octave-jumping synth bassline
        for (const [off, f] of p.bass) {
          this.funkBass(f, off * beat, beat * 0.72, 0.24, bus);
        }

        // 5. Infectious party rhythm section: punchy kick + studio handclaps on 2 & 4 + swung shakers
        this.thump(0, 0.24, 78, bus);
        this.thump(beat * 1.75, 0.14, 72, bus);
        this.thump(beat * 2.0, 0.21, 76, bus);
        this.thump(beat * 3.5, 0.12, 70, bus);
        this.clap(beat * 1.0, 0.115, bus);
        this.clap(beat * 3.0, 0.125, bus);
        // Playful woodblock pop on beat 2.5
        this.rimClick(beat * 2.5, 0.055, bar % 2 === 0 ? 1120 : 1280, bus);
        // Swung 8th/16th shaker groove
        for (let b = 0; b < 4; b++) {
          this.shaker(beat * (b + 0.5), 0.044, bus);
          this.shaker(beat * (b + 0.78), 0.022, bus);
        }

        // 6. Catchy syncopated FM-bell + marimba lead melody
        for (const [off, freq] of p.mel) {
          const when = off * beat;
          this.fmBell(freq, when, beat * 1.15, 0.078, { ratio: 2.0, modIndex: 1.7, target: bus, wet: 0.4 });
          this.marimba(freq, when, beat * 0.42, 0.055, bus, 0.2);
        }

        // 7. Every 4th bar: celebratory glockenspiel sparkle trill + crisp confetti pop!
        if (p.sparkle) {
          const trill = [1046.5, 1318.51, 1567.98, 2093.0];
          trill.forEach((tf, idx) => {
            this.fmBell(tf, beat * 3.0 + idx * 0.065, 0.75, 0.045, { ratio: 3.0, modIndex: 1.4, target: bus, wet: 0.5 });
          });
          // Soft celebratory pop on the turnaround
          this.noise({ dur: 0.1, gain: 0.065, type: 'bandpass', freq: 2800, endFreq: 1100, q: 0.9, when: beat * 3.5, target: bus, wet: 0.35 });
        }

        bar++;
      };

      // Brief delay so playCelebrate()'s opening brass/confetti blast shines cleanly into beat 1
      const startTimer = setTimeout(() => {
        if (!this.amb || this.amb.name !== 'victory') return;
        playVictoryBar();
        intervals.push(setInterval(playVictoryBar, barMs));
      }, 920);
      intervals.push(startTimer);
    }

    this.amb = { name, bus, nodes, intervals };
  }

  // --- core one-shot effects (100% backward compatible) ---------------------

  playClick() {
    // Tactile multi-band UI switch (low body + ceramic mid snap + air transient) with organic jitter.
    const j = this._jitter(0.035);
    this.tone({ freq: 185 * j, endFreq: 95, type: 'sine', dur: 0.038, gain: 0.09, attack: 0.002, wet: 0.04 });
    this.tone({ freq: 880 * j, endFreq: 560 * j, type: 'triangle', dur: 0.045, gain: 0.075, attack: 0.002, cutoff: 3000, wet: 0.08 });
    this.noise({ dur: 0.018, gain: 0.055, type: 'bandpass', freq: 3100 * j, q: 2.0, attack: 0.001, wet: 0.06 });
  }

  playJoin() {
    // Balatro / Kahoot-style pitch-escalating pentatonic cascade as players join the room!
    const now = Date.now();
    if (now - this._lastJoinAt < 3800) {
      this._joinStreak = Math.min(JOIN_PENTATONIC.length - 1, this._joinStreak + 1);
    } else {
      this._joinStreak = 0;
    }
    this._lastJoinAt = now;
    const base = JOIN_PENTATONIC[this._joinStreak] * this._jitter(0.018);
    // Crisp tactile pop + bright ascending fifth sparkle
    this.marimba(base, 0, 0.34, 0.14);
    this.fmBell(base * 1.5, 0.065, 0.85, 0.1, { ratio: 2.0, modIndex: 1.8 });
    this.noise({ dur: 0.025, gain: 0.04, type: 'highpass', freq: 4200, attack: 0.001, wet: 0.15 });
  }

  playOpen() {
    // Sleek TV broadcast opener (pre-game briefing / panel reveal).
    this.thump(0, 0.34, 88);
    this.noise({ dur: 0.48, gain: 0.095, type: 'bandpass', freq: 480, endFreq: 3400, q: 1.1, wet: 0.36 });
    this.padChord([261.63, 329.63, 392.0, 493.88, 587.33], 0.03, 1.45, 0.12, null, { cutoff: 2400, attack: 0.09 });
    this.marimba(523.25, 0.05, 0.4, 0.1);
    this.fmBell(783.99, 0.12, 1.35, 0.095, { ratio: 2.0, modIndex: 1.6 });
    this.fmBell(1046.5, 0.2, 1.4, 0.075, { ratio: 2.0, modIndex: 1.4 });
  }

  playDraw() {
    // Tactile card-snap & slide off the deck + escalating crystalline chime.
    const now = Date.now();
    if (now - this._lastFlipAt < 2400) {
      this._flipStreak = Math.min(FLIP_PENTATONIC.length - 1, this._flipStreak + 1);
    } else {
      this._flipStreak = 0;
    }
    this._lastFlipAt = now;
    const base = FLIP_PENTATONIC[this._flipStreak] * this._jitter(0.025);
    // Crisp paper-slide swoosh + card snap transient
    this.noise({ dur: 0.11, gain: 0.15, type: 'bandpass', freq: 2000, endFreq: 4200, q: 1.15, attack: 0.002, wet: 0.12 });
    this.rimClick(0.015, 0.065, 1180 * this._jitter(0.04));
    this.marimba(base, 0.03, 0.38, 0.115);
    this.fmBell(base * 1.5, 0.055, 0.72, 0.07, { ratio: 2.0, modIndex: 1.7 });
  }

  playAllDrawn() {
    // Snappy uplifting Lydian/major ready fanfare + studio clap accent!
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((f, i) => {
      const t = i * 0.072;
      this.marimba(f, t, 0.4, 0.11);
      this.fmBell(f, t, 1.1, 0.085, { ratio: 2.0, modIndex: 1.6 });
    });
    this.thump(0.28, 0.32, 82);
    this.clap(0.29, 0.11);
    this.padChord([261.63, 329.63, 392.0, 523.25], 0.28, 1.25, 0.11, null, { cutoff: 2400, attack: 0.06 });
  }

  playRoundStart() {
    // Authoritative broadcast game-show opener: timpani + lip-scooped brass fifth + resonant studio gong.
    this.thump(0, 0.6, 70);
    this.rimClick(0, 0.09, 1300);
    this.brass(130.81, 0.02, 1.45, 0.135, null, { brightness: 2100, attack: 0.035, scoop: true });
    this.brass(196.0, 0.1, 1.4, 0.13, null, { brightness: 2400, attack: 0.035, scoop: true });
    this.fmBell(261.63, 0.04, 2.5, 0.11, { ratio: 2.41, modIndex: 2.2, wet: 0.48 });
    this.fmBell(523.25, 0.14, 2.0, 0.085, { ratio: 2.0, modIndex: 1.6, wet: 0.46 });
    this.noise({ dur: 1.5, gain: 0.06, type: 'bandpass', freq: 2800, endFreq: 850, q: 0.75, wet: 0.42 });
  }

  playCure(progressed, completed) {
    if (completed) {
      // Radiant bio-lab breakthrough + victory burst!
      this.thump(0, 0.44, 80);
      this.padChord([261.63, 329.63, 392.0, 493.88, 587.33], 0, 2.1, 0.15, null, { cutoff: 2800, attack: 0.08 });
      [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
        this.fmBell(f, i * 0.072, 1.75, 0.105, { ratio: 2.0, modIndex: 2.0 });
      });
      this.clap(0.38, 0.12);
      this.playConfettiPop(0.42);
      return;
    }
    if (progressed) {
      // Clean sparkling DNA/glass discovery triad
      this.marimba(587.33, 0, 0.45, 0.12);
      this.fmBell(587.33, 0, 1.2, 0.095, { ratio: 2.0, modIndex: 1.9 });
      this.fmBell(880.0, 0.11, 1.35, 0.11, { ratio: 2.0, modIndex: 2.0 });
      this.fmBell(1174.66, 0.22, 1.3, 0.085, { ratio: 3.0, modIndex: 1.4 });
    } else {
      // Hollow descending muted sigh + static air
      this.brass(196.0, 0, 0.62, 0.095, null, { brightness: 920, endFreq: 155.56, attack: 0.025 });
      this.noise({ dur: 0.28, gain: 0.048, type: 'lowpass', freq: 520 });
    }
  }

  playDeath(kind = 'generic') {
    if (kind === 'shot') {
      this.playGunshot();
      return;
    }
    this.playElimination(kind);
  }

  playInfected(count) {
    // Uneasy bio-sonar pulse + tritone low brass + rapid Geiger/sonar pings per carrier.
    this.thump(0, 0.3, 74);
    this.brass(146.83, 0.02, 0.95, 0.085, null, { brightness: 980, endFreq: 138.59, attack: 0.04 });
    this.tone({ freq: 207.65, endFreq: 196.0, type: 'triangle', dur: 0.75, gain: 0.06, when: 0.05, cutoff: 820, wet: 0.35 });
    const n = Math.max(0, Math.min(count || 0, 8));
    for (let i = 0; i < n; i++) {
      this.fmBell(370 + i * 32, 0.18 + i * 0.075, 0.38, 0.05, { ratio: 2.75, modIndex: 1.8, wet: 0.35 });
    }
  }

  playTick(sec = null) {
    // Psychoacoustic escalating countdown tick (Kahoot / game-show arousal curve!):
    // Climbs in pitch as countdown approaches 0, adding urgent double-tick + heartbeat on 3..1!
    const now = Date.now();
    let urgency = 0; // 0..1
    if (Number.isFinite(sec) && sec > 0) {
      urgency = Math.max(0, Math.min(1, (10 - sec) / 9));
    } else {
      if (now - this._lastTickAt < 1450) {
        this._tickStreak = Math.min(10, this._tickStreak + 1);
      } else {
        this._tickStreak = 0;
      }
      urgency = this._tickStreak / 10;
    }
    this._lastTickAt = now;

    // Semitone climb over the last 10 seconds (+7 semitones total for clear biological urgency)
    const pitchMult = Math.pow(2, (urgency * 7) / 12);
    const freq = 980 * pitchMult;
    const gain = 0.07 + urgency * 0.045;

    // Crisp mechanical watch / woodblock transient
    this.tone({ freq, endFreq: freq * 0.72, type: 'triangle', dur: 0.042, gain, attack: 0.001, cutoff: 3400, wet: 0.08 });
    this.noise({ dur: 0.018, gain: gain * 0.78, type: 'bandpass', freq: Math.min(5400, 2600 * pitchMult), q: 2.5, attack: 0.001, wet: 0.06 });

    // Final 3 seconds (urgency >= 0.72): urgent offbeat sub-tick + subtle heartbeat thump!
    if (urgency >= 0.72) {
      this.thump(0, 0.14 + urgency * 0.08, 66);
      this.rimClick(0.24, gain * 0.65, freq * 1.18);
    }
  }

  playTimeUp() {
    // Unmistakable TV game-show double-blast horn + heavy timpani stop.
    this.thump(0, 0.54, 72);
    this.brass(233.08, 0, 0.24, 0.15, null, { brightness: 1850, attack: 0.015 });
    this.brass(174.61, 0, 0.24, 0.13, null, { brightness: 1600, attack: 0.015 });
    this.thump(0.24, 0.48, 64);
    this.brass(207.65, 0.24, 0.72, 0.16, null, { brightness: 1750, endFreq: 146.83, attack: 0.018 });
    this.brass(155.56, 0.26, 0.7, 0.14, null, { brightness: 1500, endFreq: 110.0, attack: 0.018 });
    this.rimClick(0.24, 0.09, 980);
  }

  playWin(winner) {
    if (winner === 'terrorists') {
      // Wickedly fun villain-victory jazz-noir brass swagger + deep gong!
      this.thump(0, 0.62, 58);
      this.brass(110.0, 0, 0.28, 0.14, null, { brightness: 1500, attack: 0.02, scoop: true });
      this.brass(130.81, 0.16, 0.28, 0.13, null, { brightness: 1650, attack: 0.02, scoop: true });
      this.brass(155.56, 0.32, 0.35, 0.14, null, { brightness: 1800, attack: 0.02, scoop: true });
      this.thump(0.48, 0.56, 52);
      // Iconic spy/villain minor-major-7th chord (A - C - E - G#)
      [110.0, 130.81, 164.81, 207.65].forEach((f, i) => {
        this.brass(f, 0.48 + i * 0.03, 1.9, 0.115, null, { brightness: 1950, attack: 0.03 });
      });
      this.fmBell(82.41, 0.48, 2.8, 0.15, { ratio: 2.41, modIndex: 2.5, wet: 0.5 });
      return;
    }

    // GENUINELY FUN, JOYFUL GAME-SHOW VICTORY FANFARE!
    // Snappy pickup fill → syncopated Mario-Party / Jackbox major-9th brass & marimba riff
    // + studio handclap + sparkling FM-bell cascade + celebratory confetti pop!
    this.rimClick(0, 0.08, 920);
    this.rimClick(0.085, 0.09, 1140);
    this.thump(0.16, 0.5, 78);

    // Syncopated joyful brass + marimba hook: C5 -> D5 -> E5 -> G5! -> (bounce) A5 -> C6!!
    const hook = [
      [0.16, 523.25, 0.22],
      [0.3, 587.33, 0.18],
      [0.42, 659.25, 0.28],
      [0.58, 783.99, 0.28],
      [0.78, 880.0, 0.24],
      [0.94, 1046.5, 1.35],
    ];
    hook.forEach(([t, f, d], idx) => {
      const isPeak = idx === hook.length - 1;
      this.marimba(f, t, Math.min(0.55, d + 0.15), isPeak ? 0.16 : 0.13);
      this.brass(f * 0.5, t, isPeak ? 1.45 : d + 0.08, isPeak ? 0.145 : 0.115, null, {
        brightness: isPeak ? 3100 : 2500,
        attack: 0.02,
        scoop: true,
      });
      this.fmBell(f, t, isPeak ? 1.7 : 0.7, isPeak ? 0.12 : 0.08, { ratio: 2.0, modIndex: 1.9 });
    });

    // Funky bass punch + festive handclaps on the big chord landing
    this.funkBass(130.81, 0.16, 0.42, 0.28);
    this.funkBass(196.0, 0.58, 0.34, 0.25);
    this.funkBass(130.81, 0.94, 1.1, 0.3);
    this.thump(0.94, 0.52, 74);
    this.clap(0.58, 0.12);
    this.clap(0.94, 0.16);
    this.clap(1.22, 0.11);

    // Radiant Cmaj9 celebration chord + shimmering high glockenspiel arpeggio
    this.padChord([261.63, 329.63, 392.0, 493.88, 587.33], 0.92, 2.2, 0.16, null, { cutoff: 2900, attack: 0.08 });
    [1046.5, 1174.66, 1318.51, 1567.98, 2093.0].forEach((f, i) => {
      this.fmBell(f, 0.98 + i * 0.075, 1.5, 0.085, { ratio: 2.0, modIndex: 1.8 });
    });
    this.playConfettiPop(0.94);
  }

  // --- broadcast show cues (stage slams, alerts, elimination, celebration) ---

  playStageSlam() {
    // Cinematic show impact: deep sub boom + metallic crisp snap + rising power-fifth brass.
    this.thump(0, 0.64, 72);
    this.rimClick(0, 0.11, 1450);
    this.noise({ dur: 0.26, gain: 0.15, type: 'lowpass', freq: 1800, endFreq: 260 });
    this.brass(130.81, 0, 0.62, 0.125, null, { brightness: 1950, attack: 0.02, scoop: true });
    this.brass(196.0, 0.09, 0.64, 0.125, null, { brightness: 2250, attack: 0.02, scoop: true });
    this.brass(261.63, 0.18, 0.85, 0.115, null, { brightness: 2550, attack: 0.025, scoop: true });
    this.fmBell(523.25, 0.18, 1.35, 0.095, { ratio: 2.0, modIndex: 1.8 });
  }

  playAlert() {
    // Crisp, unmistakable 3-note game-show chime with tactile mallet snap.
    this.marimba(659.25, 0, 0.3, 0.125);
    this.fmBell(659.25, 0, 0.65, 0.08, { ratio: 2.0, modIndex: 1.7 });
    this.marimba(880.0, 0.095, 0.3, 0.125);
    this.fmBell(880.0, 0.095, 0.78, 0.09, { ratio: 2.0, modIndex: 1.7 });
    this.fmBell(1046.5, 0.19, 1.15, 0.105, { ratio: 2.0, modIndex: 1.9 });
    this.thump(0.19, 0.24, 84);
  }

  playElimination(kind = 'generic') {
    // Dramatic thriller elimination sting with distinct Foley storytelling per cause!
    if (kind === 'shot') {
      this.playGunshot();
    } else if (kind === 'virus') {
      // Medical monitor flatline droop + viral shimmer
      this.tone({ freq: 880, endFreq: 780, type: 'sine', dur: 0.48, gain: 0.08, attack: 0.004, wet: 0.35 });
      this.tone({ freq: 880, endFreq: 310, type: 'sine', dur: 1.25, gain: 0.095, when: 0.48, attack: 0.01, wet: 0.4 });
      this.thump(0, 0.68, 82);
    } else {
      this.thump(0, 0.72, 86);
      this.noise({ dur: 1.0, gain: 0.13, type: 'bandpass', freq: 340, endFreq: 2000, q: 0.85, when: 0.05, wet: 0.36 });
    }
    this.thump(0.24, 0.54, 58);
    const base = kind === 'shot' ? 233.08 : 155.56;
    // Tritone brass drop (psychoacoustic dread / finality)
    this.brass(base, 0.02, 1.45, 0.14, null, { brightness: 1600, endFreq: base * 0.52, attack: 0.02 });
    this.brass(base * 1.414, 0.06, 1.32, 0.105, null, { brightness: 1350, endFreq: base * 0.71, attack: 0.03 });
    this.tone({ freq: 73.42, type: 'sine', dur: 2.3, gain: 0.34, endFreq: 28, when: 0.1, wet: 0.18 });
    this.fmBell(98.0, 0.38, 2.6, 0.15, { ratio: 2.41, modIndex: 2.4, wet: 0.5 });
    this.fmBell(123.47, 0.82, 2.1, 0.09, { ratio: 2.41, modIndex: 2.0, wet: 0.48 });
  }

  playCheckpoint() {
    // Heroic Mario-Party immunity / safe fanfare!
    this.thump(0, 0.4, 82);
    this.brass(261.63, 0, 0.38, 0.115, null, { brightness: 2300, attack: 0.025, scoop: true });
    this.brass(392.0, 0.12, 0.72, 0.125, null, { brightness: 2700, attack: 0.025, scoop: true });
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.marimba(f, i * 0.075, 0.38, 0.1);
      this.fmBell(f, i * 0.075, 1.4, 0.105, { ratio: 2.0, modIndex: 1.8 });
    });
    this.clap(0.3, 0.11);
  }

  playCardFlip() {
    // Hyper-tactile Balatro-style crisp card flick with combo pitch escalation!
    const now = Date.now();
    if (now - this._lastFlipAt < 1800) {
      this._flipStreak = Math.min(FLIP_PENTATONIC.length - 1, this._flipStreak + 1);
    } else {
      this._flipStreak = 0;
    }
    this._lastFlipAt = now;
    const f = FLIP_PENTATONIC[this._flipStreak] * this._jitter(0.025);
    // Sharp paper snap transient + quick airy sweep + pitched woody flick
    this.noise({ dur: 0.075, gain: 0.16, type: 'bandpass', freq: 2400, endFreq: 4800, q: 1.25, attack: 0.001, wet: 0.1 });
    this.tone({ freq: f * 0.65, endFreq: f * 1.15, type: 'triangle', dur: 0.075, gain: 0.095, attack: 0.002, cutoff: 3400, wet: 0.12 });
    this.marimba(f, 0.014, 0.18, 0.085);
  }

  playStinger(ok = true) {
    if (ok) {
      // Bright snappy dopamine reward stinger (major 9th sparkle + tiny clap)
      this.marimba(587.33, 0, 0.35, 0.13);
      this.fmBell(880.0, 0.075, 0.95, 0.11, { ratio: 2.0, modIndex: 1.8 });
      this.fmBell(1174.66, 0.15, 1.15, 0.095, { ratio: 2.0, modIndex: 1.6 });
      this.clap(0.15, 0.085);
    } else {
      // Mischievous, crisp "uh-oh / void" descending chromatic brass bend
      this.brass(233.08, 0, 0.24, 0.11, null, { brightness: 1200, endFreq: 207.65, attack: 0.02 });
      this.brass(207.65, 0.2, 0.52, 0.11, null, { brightness: 980, endFreq: 155.56, attack: 0.02 });
      this.noise({ dur: 0.22, gain: 0.045, type: 'lowpass', freq: 460, when: 0.2 });
    }
  }

  playCelebrate() {
    // GRAND FINALE CHAMPION EXPLOSION!
    // Snappy drum roll pickup → joyful syncopated brass/marimba fanfare →
    // studio handclaps + audience cheer swell → 3 staggered confetti cannon pops
    // leading straight into the 124 BPM 'victory' party groove!
    this.playWin('citizens');
    this.crowdSwell(0.28, 1.85, 0.075);
    // Cascading high celebration glockenspiel arpeggio
    [1046.5, 1318.51, 1567.98, 1975.53, 2093.0, 2637.02].forEach((f, i) => {
      this.fmBell(f, 0.45 + i * 0.07, 1.35, 0.078, { ratio: 2.0, modIndex: 1.6 });
    });
    // Celebratory claps + 2 extra staggered confetti cannon pops
    this.clap(0.45, 0.14);
    this.clap(0.72, 0.13);
    this.playConfettiPop(0.44);
    this.playConfettiPop(0.86);
  }

  // --- specialized game-action Foley cues -----------------------------------

  /** Russian Roulette: decelerating metallic steel revolver cylinder ratchet + lock latch. */
  playCylinderSpin() {
    if (!this.ready) return;
    let t = 0;
    const clicks = 11;
    for (let i = 0; i < clicks; i++) {
      const progress = i / (clicks - 1);
      // Exponential deceleration from fast whir (28ms) to dramatic slow clacks (105ms)
      const gap = 0.028 + Math.pow(progress, 2.2) * 0.088;
      const pitch = (2100 + (1 - progress) * 900) * this._jitter(0.04);
      const gain = 0.085 + progress * 0.035;
      this.noise({ dur: 0.016, gain, type: 'bandpass', freq: pitch, q: 4.5, when: t, attack: 0.001, wet: 0.12 });
      this.tone({ freq: pitch * 0.45, endFreq: pitch * 0.3, type: 'triangle', dur: 0.022, gain: gain * 0.5, when: t, attack: 0.001, wet: 0.08 });
      t += gap;
    }
    // Authoritative final steel chamber lock clack
    this.thump(t + 0.02, 0.24, 135);
    this.noise({ dur: 0.035, gain: 0.14, type: 'bandpass', freq: 1750, q: 3.2, when: t + 0.02, attack: 0.001, wet: 0.18 });
  }

  /** Russian Roulette: real mechanical revolver hammer cock before pulling the trigger. */
  playRevolverCock() {
    if (!this.ready) return;
    if (this._playSample('revolverCock', { gain: 0.92, offset: 0.05, wet: 0.14 })) return;
    // Procedural fallback if sample hasn't decoded yet
    this.noise({ dur: 0.02, gain: 0.16, type: 'bandpass', freq: 2900, q: 3.4, when: 0, attack: 0.001, wet: 0.14 });
    this.noise({ dur: 0.025, gain: 0.2, type: 'bandpass', freq: 2100, q: 3.0, when: 0.16, attack: 0.001, wet: 0.16 });
  }

  /** Russian Roulette: authentic revolver dry-fire hammer click → relieved safe bloom! */
  playDryClick() {
    if (!this.ready) return;
    const played = this._playSample('revolverClick', { gain: 1.12, offset: 0, wet: 0.16 });
    if (!played) {
      // Procedural fallback if sample hasn't decoded yet
      this.noise({ dur: 0.016, gain: 0.22, type: 'bandpass', freq: 3600, q: 3.8, attack: 0.001, wet: 0.18 });
      this.tone({ freq: 1480, endFreq: 520, type: 'triangle', dur: 0.032, gain: 0.15, attack: 0.001, cutoff: 4200, wet: 0.14 });
      this.tone({ freq: 240, endFreq: 110, type: 'sine', dur: 0.04, gain: 0.14, attack: 0.001, wet: 0.08 });
    }
    // 260ms breathless pause after the metallic click → warm relieved safe chime!
    this.marimba(587.33, 0.26, 0.38, 0.1);
    this.fmBell(880.0, 0.32, 0.95, 0.085, { ratio: 2.0, modIndex: 1.5 });
    this.fmBell(1174.66, 0.39, 1.0, 0.06, { ratio: 2.0, modIndex: 1.3 });
  }

  /** Russian Roulette: authentic .357 Magnum revolver gunshot crack + room tail + sub impact. */
  playGunshot() {
    if (!this.ready) return;
    const played = this._playSample('revolverShot', { gain: 1.18, offset: 0.038, wet: 0.22 });
    if (played) {
      // Add subtle studio sub-bass weight beneath the real revolver recording
      this.thump(0, 0.42, 112);
      return;
    }
    // Procedural fallback if sample hasn't decoded yet
    this.noise({ dur: 0.045, gain: 0.44, type: 'highpass', freq: 950, q: 0.7, attack: 0.001, wet: 0.32 });
    this.noise({ dur: 0.36, gain: 0.36, type: 'bandpass', freq: 1500, endFreq: 210, q: 0.65, attack: 0.001, wet: 0.48 });
    this.thump(0, 0.76, 145);
    this.tone({ freq: 120, endFreq: 28, type: 'sine', dur: 0.62, gain: 0.45, attack: 0.002, wet: 0.25 });
    this.fmBell(3850, 0.42, 0.22, 0.025, { ratio: 2.76, modIndex: 2.4, wet: 0.25 });
    this.fmBell(4120, 0.52, 0.16, 0.018, { ratio: 2.76, modIndex: 2.2, wet: 0.2 });
  }

  /** Russian Roulette: heavy weighted steel slide across the table + tense brass breath. */
  playGunPass() {
    if (!this.ready) return;
    this.noise({ dur: 0.28, gain: 0.12, type: 'bandpass', freq: 650, endFreq: 1450, q: 1.4, attack: 0.015, wet: 0.16 });
    this.thump(0.24, 0.28, 92);
    this.rimClick(0.24, 0.08, 920);
    this.brass(146.83, 0.12, 0.58, 0.075, null, { brightness: 1100, attack: 0.05 });
  }

  /** Rules Race: tactile wooden/acrylic multi-bounce dice clatter settling into a pitched result chime. */
  playDiceRoll(face = null) {
    if (!this.ready) return;
    const bounces = [0, 0.052, 0.115, 0.195, 0.295, 0.415];
    bounces.forEach((t, i) => {
      const decay = Math.pow(0.84, i);
      const pitch = (720 + Math.random() * 480) * (1 + i * 0.04);
      this.tone({ freq: pitch, endFreq: pitch * 0.65, type: 'triangle', dur: 0.032, gain: 0.11 * decay, when: t, attack: 0.001, cutoff: 3200, wet: 0.14 });
      this.noise({ dur: 0.02, gain: 0.095 * decay, type: 'bandpass', freq: pitch * 2.4, q: 2.8, when: t, attack: 0.001, wet: 0.1 });
    });
    // Settle ding — higher & sparklier for big rolls (5–6)!
    const n = Number(face);
    const settleFreq = Number.isFinite(n) && n >= 1 ? 440 * Math.pow(2, (Math.min(6, n) * 2) / 12) : 659.25;
    this.marimba(settleFreq, 0.44, 0.36, 0.115);
    if (Number.isFinite(n) && n >= 5) {
      this.fmBell(settleFreq * 1.5, 0.48, 0.85, 0.085, { ratio: 2.0, modIndex: 1.8 });
    }
  }

  /** Time Auction / Rules Race / Gem Black Market: authoritative double hardwood gavel strike + seal! */
  playGavel() {
    if (!this.ready) return;
    const strikes = [0, 0.165];
    strikes.forEach((t, i) => {
      const amp = i === 1 ? 1.12 : 0.92;
      // Resonant hardwood knock body + sharp mallet crack
      this.tone({ freq: 245, endFreq: 105, type: 'sine', dur: 0.12, gain: 0.36 * amp, when: t, attack: 0.001, wet: 0.24 });
      this.tone({ freq: 760, endFreq: 420, type: 'triangle', dur: 0.055, gain: 0.17 * amp, when: t, attack: 0.001, cutoff: 2600, wet: 0.22 });
      this.noise({ dur: 0.028, gain: 0.18 * amp, type: 'bandpass', freq: 2200, q: 1.9, when: t, attack: 0.001, wet: 0.22 });
    });
    // Crisp brass-bell authority seal on the second strike
    this.fmBell(523.25, 0.17, 1.0, 0.085, { ratio: 2.0, modIndex: 1.6 });
  }

  /** Time Auction: taut stopwatch trigger click + rising tension shimmer. */
  playBidHold() {
    if (!this.ready) return;
    this.rimClick(0, 0.09, 1360);
    this.tone({ freq: 330, endFreq: 440, type: 'triangle', dur: 0.22, gain: 0.085, attack: 0.01, cutoff: 1900, wet: 0.22 });
  }

  /** Hidden Word: psychoacoustic hot/cold semantic proximity sonification (0–100%). */
  playProximityHit(score = 50, threshold = 95) {
    if (!this.ready) return;
    const s = Math.max(0, Math.min(100, Number(score) || 0));
    const thr = Math.max(50, Math.min(100, Number(threshold) || 95));

    if (s >= thr) {
      // JACKPOT THRESHOLD HIT — radiant dopamine breakthrough!
      this.thump(0, 0.36, 86);
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        this.marimba(f, i * 0.055, 0.38, 0.115);
        this.fmBell(f, i * 0.055, 1.25, 0.1, { ratio: 2.0, modIndex: 2.0 });
      });
      this.clap(0.24, 0.12);
      return;
    }

    if (s >= 75) {
      // SCORCHING HOT (75–94%) — electric rising radar ping + shimmering harmonic overtone!
      const ratio = (s - 75) / Math.max(1, thr - 75);
      const freq = 698.46 * Math.pow(2, (ratio * 5) / 12); // F5 → A#5
      this.marimba(freq, 0, 0.35, 0.13);
      this.fmBell(freq * 1.5, 0.055, 0.95, 0.105, { ratio: 2.0, modIndex: 2.1 });
      this.noise({ dur: 0.14, gain: 0.055, type: 'highpass', freq: 3800, attack: 0.01, wet: 0.3 });
      return;
    }

    if (s >= 40) {
      // WARM (40–74%) — bright clean glass/marimba climbing ping
      const ratio = (s - 40) / 35;
      const freq = 440.0 * Math.pow(2, (ratio * 7) / 12); // A4 → E5
      this.marimba(freq, 0, 0.32, 0.12);
      this.fmBell(freq, 0.03, 0.65, 0.075, { ratio: 2.0, modIndex: 1.4 });
      return;
    }

    // COLD (<40%) — hollow low muted wooden thud (instant subconscious "far away" feel)
    const freq = 220 + (s / 40) * 110;
    this.tone({ freq, endFreq: freq * 0.78, type: 'triangle', dur: 0.22, gain: 0.115, attack: 0.004, cutoff: 900, wet: 0.18 });
    this.noise({ dur: 0.05, gain: 0.045, type: 'lowpass', freq: 620, wet: 0.08 });
  }

  /** Rules Race (Prison) / Gem Black Market (Bomb): metallic trap clang / mischievous sabotage glint! */
  playSabotage() {
    if (!this.ready) return;
    // Heavy metallic iron clang + sneaky descending minor-2nd stab
    this.thump(0, 0.42, 92);
    this.fmBell(311.13, 0, 0.72, 0.11, { ratio: 2.76, modIndex: 3.1, wet: 0.36 });
    this.noise({ dur: 0.16, gain: 0.14, type: 'bandpass', freq: 2600, endFreq: 750, q: 2.4, attack: 0.002, wet: 0.25 });
    this.brass(185.0, 0.08, 0.55, 0.095, null, { brightness: 1300, endFreq: 138.59, attack: 0.02 });
  }

  /** Covert secret action cue (Russian Roulette Peek / Black Market Pass): glassy sonar whisper ping. */
  playWhisperPing() {
    if (!this.ready) return;
    this.noise({ dur: 0.22, gain: 0.055, type: 'bandpass', freq: 1800, endFreq: 4200, q: 2.0, attack: 0.02, wet: 0.35 });
    this.fmBell(1174.66, 0.02, 0.75, 0.07, { ratio: 2.0, modIndex: 1.2, wet: 0.48 });
    this.fmBell(1567.98, 0.11, 0.65, 0.045, { ratio: 2.0, modIndex: 1.0, wet: 0.5 });
  }

  /** Gem Black Market: sparkling jewel/coin cascade (major-9th crystalline FM clinks). */
  playGemChime() {
    if (!this.ready) return;
    const notes = [880.0, 1108.73, 1318.51, 1760.0];
    notes.forEach((f, i) => {
      const t = i * 0.052;
      this.fmBell(f * this._jitter(0.012), t, 0.85, 0.085, { ratio: 2.5, modIndex: 2.2, wet: 0.44 });
    });
    this.noise({ dur: 0.04, gain: 0.05, type: 'highpass', freq: 5200, when: 0.02, wet: 0.2 });
  }

  /** Celebratory party-popper cork thump + fizzy confetti shower burst + sparkle. */
  playConfettiPop(when = 0) {
    if (!this.ready) return;
    const w = Math.max(0, Number(when) || 0);
    // Cork pop (fast upward pitch blip)
    this.tone({ freq: 170, endFreq: 680, type: 'sine', dur: 0.055, gain: 0.22, when: w, attack: 0.002, wet: 0.14 });
    // Fizzy paper confetti burst
    this.noise({ dur: 0.22, gain: 0.14, type: 'bandpass', freq: 3400, endFreq: 1400, q: 0.8, when: w + 0.02, attack: 0.003, wet: 0.4 });
    this.noise({ dur: 0.34, gain: 0.07, type: 'highpass', freq: 5600, when: w + 0.05, attack: 0.015, wet: 0.45 });
    // Sparkling high twinkle
    this.fmBell(2093.0 * this._jitter(0.03), w + 0.04, 0.6, 0.048, { ratio: 2.0, modIndex: 1.5, wet: 0.48 });
    this.fmBell(2637.02 * this._jitter(0.03), w + 0.11, 0.55, 0.04, { ratio: 2.0, modIndex: 1.4, wet: 0.48 });
  }
}
