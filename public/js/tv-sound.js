// Studio-grade procedural Web Audio sound engine for the TV screen (no audio files needed).
// Features stereo procedural studio reverb, warm filtered brass/pad/marimba/celesta
// synthesis, distinct ambient beds (lobby, deal, game, result), and a continuous
// celebratory 8-bar victory soundtrack for the end-of-session final ranking screen.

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

    // Announcement / one-shot bus — cuts cleanly through a loud party room.
    this.fx = this.ctx.createGain();
    this.fx.gain.value = 1.35;
    this.fx.connect(this.master);

    // Lightweight stereo algorithmic studio reverb (generated once in ~4ms).
    try {
      const conv = this.ctx.createConvolver();
      conv.buffer = this._makeImpulse(1.85, 2.7);
      const revFilter = this.ctx.createBiquadFilter();
      revFilter.type = 'lowpass';
      revFilter.frequency.value = 4200;
      const revWet = this.ctx.createGain();
      revWet.gain.value = 0.28;
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 1;
      this.reverbSend.connect(conv);
      conv.connect(revFilter);
      revFilter.connect(revWet);
      revWet.connect(this.master);
    } catch {
      this.reverbSend = null;
    }

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -11;
    comp.knee.value = 14;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.005;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this.unlock();

    const pending = this.pendingScene;
    this.pendingScene = 'none';
    if (pending !== 'none') this.scene(pending);
  }

  _makeImpulse(seconds = 1.8, decay = 2.6) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        // Subtle early-reflection lift in the first 35ms for studio width.
        const early = i < rate * 0.035 ? 1.25 : 1;
        data[i] = (Math.random() * 2 - 1) * env * early;
      }
    }
    return buf;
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

  _connectOut(node, target, wet = 0.25) {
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
    detune = 0,
    wet = 0.18,
  }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (detune) osc.detune.setValueAtTime(detune, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    let last = osc;
    if (cutoff) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.9;
      f.frequency.setValueAtTime(Math.max(40, cutoff), t0);
      if (endCutoff) f.frequency.exponentialRampToValueAtTime(Math.max(40, endCutoff), t0 + dur);
      last.connect(f);
      last = f;
    }
    last.connect(g);
    this._connectOut(g, target, wet);
    osc.start(t0);
    osc.stop(t0 + dur + 0.08);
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
    const t0 = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    this._connectOut(g, target, wet);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.08);
  }

  /** Warm crystalline celesta / vibraphone chime with mallet attack. */
  bell(freq, when = 0, dur = 1.5, gain = 0.11, target = null, wet = 0.42) {
    if (!this.ready) return;
    const partials = [
      [1, 1, 1],
      [2, 0.34, 0.72],
      [3.01, 0.14, 0.48],
      [4.02, 0.06, 0.32],
    ];
    for (const [mult, amp, durMult] of partials) {
      this.tone({
        freq: freq * mult,
        type: 'sine',
        dur: dur * durMult,
        gain: gain * amp,
        when,
        attack: 0.006,
        target,
        wet,
      });
    }
    // Tiny woody mallet transient for realistic attack.
    this.noise({
      dur: 0.028,
      gain: gain * 0.22,
      type: 'bandpass',
      freq: Math.min(5000, freq * 3.5),
      q: 2.2,
      when,
      attack: 0.002,
      target,
      wet: 0.1,
    });
  }

  /** Warm marimba / Rhodes pluck — rich, clean, never harsh. */
  pluck(freq, when = 0, dur = 0.55, gain = 0.13, target = null, wet = 0.28) {
    if (!this.ready) return;
    this.tone({
      freq,
      type: 'triangle',
      dur,
      gain,
      attack: 0.005,
      cutoff: Math.min(4800, freq * 5),
      endCutoff: Math.max(300, freq * 1.4),
      when,
      target,
      wet,
    });
    this.tone({
      freq: freq * 2,
      type: 'sine',
      dur: dur * 0.42,
      gain: gain * 0.28,
      attack: 0.004,
      when,
      target,
      wet: wet * 0.8,
    });
  }

  /** Cinematic orchestral brass swell (dual detuned sawtooth through dynamic filter). */
  brass(freq, when = 0, dur = 0.9, gain = 0.1, target = null, { brightness = 2400, attack = 0.045, endFreq = null, wet = 0.35 } = {}) {
    if (!this.ready) return;
    for (const detune of [-7, 7]) {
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
    // Sub octave warmth
    this.tone({
      freq: freq * 0.5,
      endFreq: endFreq ? endFreq * 0.5 : null,
      type: 'triangle',
      dur: dur * 1.05,
      gain: gain * 0.48,
      attack,
      cutoff: 900,
      when,
      target,
      wet: wet * 0.5,
    });
  }

  /** Warm lush stereo-detuned synth string/pad chord. */
  padChord(freqs, when = 0, dur = 2.6, gain = 0.055, target = null, { cutoff = 1400, attack = 0.38 } = {}) {
    if (!this.ready) return;
    const per = gain / Math.max(1, Math.sqrt(freqs.length));
    for (const f of freqs) {
      this.tone({ freq: f, type: 'triangle', dur, gain: per, attack, detune: -5, cutoff, when, target, wet: 0.45 });
      this.tone({ freq: f, type: 'sine', dur, gain: per * 0.85, attack: attack * 1.15, detune: 5, when, target, wet: 0.45 });
    }
  }

  /** Punchy broadcast timpani / cinema impact. */
  thump(when = 0, gain = 0.38, freq = 86, target = null) {
    if (!this.ready) return;
    this.tone({ freq, type: 'sine', dur: 0.52, gain, endFreq: Math.max(26, freq * 0.42), when, target, attack: 0.004, wet: 0.16 });
    this.tone({ freq: freq * 1.5, type: 'triangle', dur: 0.16, gain: gain * 0.32, endFreq: freq * 0.7, when, target, attack: 0.003, wet: 0.1 });
    this.noise({ dur: 0.09, gain: gain * 0.28, type: 'lowpass', freq: 260, when, target, wet: 0.08 });
  }

  /** Crisp light percussion tick / shaker for upbeat music beds. */
  shaker(when = 0, gain = 0.032, target = null) {
    if (!this.ready) return;
    this.noise({ dur: 0.055, gain, type: 'highpass', freq: 6200, q: 0.9, when, attack: 0.003, target, wet: 0.12 });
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
    const { bus, nodes, intervals } = this.amb;
    this.amb = null;
    intervals.forEach((id) => {
      clearInterval(id);
      clearTimeout(id);
    });
    try {
      bus.gain.cancelScheduledValues(this.ctx.currentTime);
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.14);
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
    // Victory music rides louder so it fills the room during awards & photos;
    // active-game beds stay subtle so players can scheme face-to-face.
    const level = name === 'victory' ? 0.34 : name === 'result' ? 0.2 : name === 'lobby' ? 0.16 : 0.13;
    bus.gain.linearRampToValueAtTime(level, ctx.currentTime + (name === 'victory' ? 0.8 : 1.3));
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
      // Midnight Studio lounge: warm Am9 → Fmaj7 → Dm9 → Em7 chords + soft celesta.
      addDrone(55.0, 'sine', 0.16, 0.05, 0.04, 240);
      const chords = [
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [146.83, 220.0, 261.63, 329.63], // Dm9
        [164.81, 246.94, 293.66, 392.0], // Em7
      ];
      const plucks = [
        [523.25, 659.25, 493.88],
        [440.0, 523.25, 659.25],
        [587.33, 523.25, 440.0],
        [493.88, 587.33, 659.25],
      ];
      let bar = 0;
      const playBar = () => {
        if (!this.ready) return;
        const idx = bar % chords.length;
        this.padChord(chords[idx], 0, 3.8, 0.18, bus, { cutoff: 1100, attack: 0.55 });
        const melody = plucks[idx];
        this.bell(melody[0], 0.25, 1.8, 0.055, bus, 0.45);
        this.bell(melody[1], 1.5, 1.6, 0.045, bus, 0.45);
        if (bar % 2 === 1) this.bell(melody[2], 2.7, 1.5, 0.04, bus, 0.45);
        bar++;
      };
      playBar();
      intervals.push(setInterval(playBar, 3800));
    } else if (name === 'deal') {
      // Anticipation pulse: taut D minor ostinato + metallic shimmer ticks.
      addDrone(73.42, 'sine', 0.18, 0.09, 0.05, 280);
      const arp = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 440.0];
      let step = 0;
      const tick = () => {
        if (!this.ready) return;
        const f = arp[step % arp.length];
        this.pluck(f, 0, 0.48, 0.085, bus, 0.3);
        if (step % 2 === 0) this.thump(0, 0.14, 62, bus);
        if (step % 4 === 2) this.shaker(0, 0.03, bus);
        step++;
      };
      tick();
      intervals.push(setInterval(tick, 460));
    } else if (name === 'game') {
      // Sleek Devil's Plan strategic tension bed: subtle low pulse + sparse kalimba.
      addDrone(55.0, 'sine', 0.18, 0.06, 0.05, 260);
      addDrone(82.41, 'triangle', 0.07, 0.08, 0.03, 340);
      const notes = [220.0, 261.63, 329.63, 293.66, 246.94, 329.63];
      let step = 0;
      const tick = () => {
        if (!this.ready) return;
        if (step % 2 === 0) this.thump(0, 0.09, 56, bus);
        if (step % 3 === 0) this.pluck(notes[(step / 3) % notes.length | 0], 0.08, 1.3, 0.045, bus, 0.4);
        if (step % 6 === 4) this.bell(440.0, 0.2, 2.2, 0.028, bus, 0.5);
        step++;
      };
      tick();
      intervals.push(setInterval(tick, 1200));
    } else if (name === 'result') {
      // Single-game resolution: warm celebratory Cmaj9 → Fmaj9 → G6 bed.
      const chords = [
        [130.81, 261.63, 329.63, 392.0, 493.88], // Cmaj7
        [174.61, 261.63, 329.63, 440.0], // Fmaj7
        [196.0, 293.66, 392.0, 493.88], // Gadd9
        [130.81, 261.63, 329.63, 392.0, 587.33], // Cadd9
      ];
      let bar = 0;
      const playBar = () => {
        if (!this.ready) return;
        const c = chords[bar % chords.length];
        this.padChord(c, 0, 3.4, 0.18, bus, { cutoff: 1450, attack: 0.4 });
        this.bell(c[c.length - 1] * 2, 0.2, 2.0, 0.05, bus, 0.5);
        this.bell(c[2] * 2, 1.7, 1.8, 0.04, bus, 0.5);
        bar++;
      };
      playBar();
      intervals.push(setInterval(playBar, 3200));
    } else if (name === 'victory') {
      // Continuous End-of-Session Victory Anthem (112 BPM, 8-bar progression).
      // Lush broadcast-finale chords, warm bass groove, light kick/shaker pulse,
      // and a soaring celesta/brass victory melody that loops seamlessly.
      const beat = 60 / 112; // ~0.536s per beat; 4 beats per bar = ~2.143s
      const barMs = Math.round(beat * 4 * 1000);
      const progression = [
        { bass: 130.81, pad: [261.63, 329.63, 392.0, 493.88], mel: [[0, 523.25], [1, 659.25], [2, 783.99], [3, 1046.5]] }, // Cmaj7
        { bass: 98.0, pad: [246.94, 293.66, 392.0, 493.88], mel: [[0, 987.77], [1.5, 783.99], [2.5, 880.0], [3.5, 783.99]] }, // G
        { bass: 110.0, pad: [220.0, 261.63, 329.63, 493.88], mel: [[0, 659.25], [1, 783.99], [2, 880.0], [3, 783.99]] }, // Am9
        { bass: 87.31, pad: [174.61, 220.0, 261.63, 329.63], mel: [[0, 698.46], [1, 659.25], [2, 523.25], [3, 587.33]] }, // Fmaj7
        { bass: 146.83, pad: [293.66, 349.23, 440.0, 523.25], mel: [[0, 659.25], [1, 698.46], [2, 880.0], [3, 783.99]] }, // Dm7
        { bass: 98.0, pad: [246.94, 293.66, 392.0, 587.33], mel: [[0, 783.99], [1, 880.0], [2, 987.77], [3, 1046.5]] }, // G
        { bass: 164.81, pad: [246.94, 329.63, 392.0, 493.88], mel: [[0, 1174.66], [1, 1046.5], [2, 987.77], [3, 783.99]] }, // Em7
        { bass: 98.0, pad: [261.63, 349.23, 440.0, 523.25], mel: [[0, 880.0], [1, 987.77], [2, 1046.5], [3, 1318.51]] }, // F/G lift
      ];
      let bar = 0;
      const playVictoryBar = () => {
        if (!this.ready) return;
        const p = progression[bar % progression.length];
        // Warm lush synth-pad bed across the full bar
        this.padChord(p.pad, 0, beat * 4.4, 0.22, bus, { cutoff: 1850, attack: 0.22 });
        // Triumphant soft brass swell on bars 1 & 5
        if (bar % 4 === 0) {
          this.brass(p.pad[0], 0, beat * 2.6, 0.085, bus, { brightness: 1800, attack: 0.09, wet: 0.42 });
          this.brass(p.pad[2], 0, beat * 2.6, 0.075, bus, { brightness: 2000, attack: 0.09, wet: 0.42 });
        }
        // Upbeat broadcast bass pulse (beats 1, 2.5, 3)
        this.tone({ freq: p.bass, type: 'triangle', dur: beat * 1.4, gain: 0.24, attack: 0.012, cutoff: 420, when: 0, target: bus, wet: 0.08 });
        this.tone({ freq: p.bass * 1.5, type: 'triangle', dur: beat * 0.7, gain: 0.14, attack: 0.01, cutoff: 460, when: beat * 1.5, target: bus, wet: 0.08 });
        this.tone({ freq: p.bass, type: 'triangle', dur: beat * 1.1, gain: 0.2, attack: 0.012, cutoff: 420, when: beat * 2, target: bus, wet: 0.08 });
        this.tone({ freq: p.bass * 2, type: 'sine', dur: beat * 0.8, gain: 0.11, attack: 0.01, when: beat * 3, target: bus, wet: 0.1 });
        // Gentle celebratory kick & shaker groove
        this.thump(0, 0.22, 72, bus);
        this.thump(beat * 2, 0.17, 68, bus);
        for (let b = 0; b < 4; b++) {
          this.shaker(beat * (b + 0.5), 0.042, bus);
        }
        // Soaring celesta/bell melody + occasional high sparkle harmony
        for (const [offsetBeats, freq] of p.mel) {
          const when = offsetBeats * beat;
          this.bell(freq, when, beat * 1.65, 0.082, bus, 0.48);
          if (bar % 2 === 1 && offsetBeats === 2) {
            this.bell(freq * 1.5, when + beat * 0.5, beat * 1.2, 0.042, bus, 0.52);
          }
        }
        bar++;
      };
      // Slight delay on the very first bar so playCelebrate()'s opening hit shines cleanly
      const startTimer = setTimeout(() => {
        if (!this.amb || this.amb.name !== 'victory') return;
        playVictoryBar();
        intervals.push(setInterval(playVictoryBar, barMs));
      }, 650);
      intervals.push(startTimer);
    }

    this.amb = { name, bus, nodes, intervals };
  }

  // --- one-shot effects -----------------------------------------------------

  playClick() {
    this.tone({ freq: 720, endFreq: 520, type: 'triangle', dur: 0.055, gain: 0.075, cutoff: 2600, wet: 0.08 });
    this.noise({ dur: 0.022, gain: 0.04, type: 'bandpass', freq: 2400, q: 1.8, wet: 0.05 });
  }

  playJoin() {
    // Bright, friendly 2-note marimba chime with subtle pitch variety.
    const lift = 1 + (Math.random() - 0.5) * 0.04;
    this.pluck(523.25 * lift, 0, 0.42, 0.14);
    this.bell(783.99 * lift, 0.085, 0.95, 0.11);
  }

  playOpen() {
    // Sleek studio broadcast opener (pre-game briefing / panel reveal).
    this.thump(0, 0.34, 88);
    this.noise({ dur: 0.55, gain: 0.09, type: 'bandpass', freq: 480, endFreq: 2800, q: 1.1, wet: 0.35 });
    this.padChord([261.63, 329.63, 392.0, 523.25], 0.04, 1.5, 0.12, null, { cutoff: 2200, attack: 0.12 });
    this.bell(523.25, 0.08, 1.4, 0.095);
    this.bell(783.99, 0.18, 1.5, 0.08);
  }

  playDraw() {
    // Tactile card-slide friction + crystalline reveal chime.
    const base = 698.46 + Math.random() * 220;
    this.noise({ dur: 0.14, gain: 0.13, type: 'bandpass', freq: 1800, endFreq: 3400, q: 1.0, wet: 0.12 });
    this.pluck(base, 0.035, 0.45, 0.11);
    this.bell(base * 1.5, 0.05, 0.75, 0.065);
  }

  playAllDrawn() {
    // Uplifting 4-note ready fanfare.
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.pluck(f, i * 0.095, 0.5, 0.1);
      this.bell(f, i * 0.095, 1.1, 0.09);
    });
    this.padChord([261.63, 392.0, 523.25], 0.25, 1.3, 0.1, null, { cutoff: 2000, attack: 0.08 });
  }

  playRoundStart() {
    // Deep broadcast timpani + noble brass fifth + resonant studio gong.
    this.thump(0, 0.58, 70);
    this.brass(130.81, 0.02, 1.6, 0.13, null, { brightness: 1900, attack: 0.04 });
    this.brass(196.0, 0.12, 1.5, 0.12, null, { brightness: 2200, attack: 0.04 });
    this.bell(261.63, 0.05, 2.8, 0.12);
    this.bell(392.0, 0.14, 2.5, 0.085);
    this.noise({ dur: 1.8, gain: 0.055, type: 'bandpass', freq: 2600, endFreq: 900, q: 0.7, wet: 0.4 });
  }

  playCure(progressed, completed) {
    if (completed) {
      this.thump(0, 0.4, 82);
      this.padChord([261.63, 329.63, 392.0, 523.25], 0, 2.2, 0.15, null, { cutoff: 2600, attack: 0.12 });
      [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => this.bell(f, i * 0.08, 1.9, 0.11));
      return;
    }
    if (progressed) {
      this.pluck(587.33, 0, 0.55, 0.12);
      this.bell(587.33, 0, 1.3, 0.1);
      this.bell(880.0, 0.13, 1.5, 0.11);
      this.bell(1174.66, 0.24, 1.4, 0.075);
    } else {
      this.brass(196.0, 0, 0.65, 0.09, null, { brightness: 900, endFreq: 164.81, attack: 0.03 });
      this.noise({ dur: 0.28, gain: 0.04, type: 'lowpass', freq: 440 });
    }
  }

  playDeath(kind = 'generic') {
    this.playElimination(kind);
  }

  playInfected(count) {
    // Subtle bio-sonar pulse + gentle ascending pings per infected count.
    this.thump(0, 0.28, 78);
    this.brass(146.83, 0.02, 1.0, 0.08, null, { brightness: 950, endFreq: 138.59, attack: 0.05 });
    const n = Math.max(0, Math.min(count || 0, 8));
    for (let i = 0; i < n; i++) {
      this.bell(349.23 + i * 26, 0.2 + i * 0.08, 0.45, 0.045);
    }
  }

  playTick() {
    // Warm studio woodblock / metronome tick (never harsh square wave).
    this.tone({ freq: 1080, endFreq: 760, type: 'triangle', dur: 0.04, gain: 0.065, cutoff: 2600, wet: 0.06 });
    this.noise({ dur: 0.02, gain: 0.045, type: 'bandpass', freq: 2600, q: 2.2, wet: 0.05 });
  }

  playTimeUp() {
    // Crisp TV game-show horn + timpani stop.
    this.thump(0, 0.48, 72);
    this.brass(233.08, 0, 0.9, 0.15, null, { brightness: 1600, endFreq: 155.56, attack: 0.02 });
    this.brass(174.61, 0.04, 0.9, 0.13, null, { brightness: 1400, endFreq: 116.54, attack: 0.02 });
  }

  playWin(winner) {
    if (winner === 'terrorists') {
      // Dark villain-victory brass chord + deep resonant gong.
      this.thump(0, 0.6, 58);
      this.brass(110.0, 0, 2.2, 0.14, null, { brightness: 1300, attack: 0.06 });
      this.brass(130.81, 0.14, 2.0, 0.12, null, { brightness: 1400, attack: 0.06 });
      this.brass(164.81, 0.28, 2.0, 0.11, null, { brightness: 1500, attack: 0.06 });
      this.brass(207.65, 0.42, 1.9, 0.1, null, { brightness: 1600, attack: 0.06 });
      this.bell(82.41, 0.04, 3.0, 0.16);
      return;
    }
    // Triumphant studio orchestral fanfare (brass + celesta sparkle).
    this.thump(0, 0.48, 76);
    this.padChord([261.63, 329.63, 392.0, 523.25], 0, 2.5, 0.16, null, { cutoff: 2600, attack: 0.1 });
    this.brass(261.63, 0, 0.45, 0.13, null, { brightness: 2400, attack: 0.03 });
    this.brass(329.63, 0.14, 0.45, 0.13, null, { brightness: 2500, attack: 0.03 });
    this.brass(392.0, 0.28, 0.55, 0.14, null, { brightness: 2700, attack: 0.03 });
    this.brass(523.25, 0.42, 1.6, 0.16, null, { brightness: 3000, attack: 0.04 });
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
      this.bell(f, i * 0.1, 1.9, 0.11);
    });
  }

  // --- broadcast show cues (stage slams, alerts, elimination, celebration) ---

  playStageSlam() {
    // New stage / round slam: deep timpani + brass rise + shimmer chime.
    this.thump(0, 0.62, 74);
    this.noise({ dur: 0.28, gain: 0.13, type: 'lowpass', freq: 1400, endFreq: 260 });
    this.brass(130.81, 0, 0.65, 0.12, null, { brightness: 1800, attack: 0.025 });
    this.brass(196.0, 0.1, 0.65, 0.12, null, { brightness: 2100, attack: 0.025 });
    this.brass(261.63, 0.2, 0.85, 0.11, null, { brightness: 2400, attack: 0.03 });
    this.bell(523.25, 0.2, 1.4, 0.09);
  }

  playAlert() {
    // Sleek TV studio 3-note chime notification (replaces harsh square beeps).
    this.pluck(659.25, 0, 0.35, 0.13);
    this.bell(659.25, 0, 0.7, 0.08);
    this.pluck(880.0, 0.11, 0.35, 0.13);
    this.bell(880.0, 0.11, 0.8, 0.09);
    this.bell(1046.5, 0.22, 1.1, 0.1);
    this.thump(0.22, 0.24, 84);
  }

  playElimination(kind = 'generic') {
    // Cinematic thriller elimination sting: double timpani impact, dark filtered
    // brass tritone drop, whoosh, sub-bass fall, and a deep tolling bell.
    this.thump(0, 0.72, 86);
    this.thump(0.24, 0.52, 60);
    const base = kind === 'shot' ? 233.08 : 155.56;
    this.brass(base, 0, 1.5, 0.14, null, { brightness: 1500, endFreq: base * 0.52, attack: 0.02 });
    this.brass(base * 1.414, 0.04, 1.35, 0.1, null, { brightness: 1300, endFreq: base * 0.71, attack: 0.03 });
    if (kind === 'shot') {
      this.noise({ dur: 0.2, gain: 0.32, type: 'bandpass', freq: 1400, endFreq: 320, q: 0.7 });
      this.thump(0.02, 0.58, 145);
    } else {
      this.noise({ dur: 1.1, gain: 0.13, type: 'bandpass', freq: 340, endFreq: 1900, q: 0.8, when: 0.06, wet: 0.35 });
    }
    this.tone({ freq: 73.42, type: 'sine', dur: 2.5, gain: 0.34, endFreq: 28, when: 0.1, wet: 0.2 });
    this.bell(98.0, 0.4, 2.7, 0.16);
    this.bell(123.47, 0.85, 2.3, 0.095);
  }

  playCheckpoint() {
    // Heroic immunity / checkpoint fanfare.
    this.thump(0, 0.38, 84);
    this.brass(261.63, 0, 0.45, 0.11, null, { brightness: 2200, attack: 0.03 });
    this.brass(392.0, 0.14, 0.75, 0.12, null, { brightness: 2600, attack: 0.03 });
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.bell(f, i * 0.09, 1.5, 0.11);
    });
  }

  playCardFlip() {
    this.noise({ dur: 0.095, gain: 0.14, type: 'bandpass', freq: 2100, endFreq: 3800, q: 1.1, wet: 0.1 });
    this.pluck(740, 0.015, 0.18, 0.075);
  }

  playStinger(ok = true) {
    if (ok) {
      this.pluck(587.33, 0, 0.45, 0.12);
      this.bell(880.0, 0.09, 1.1, 0.11);
      this.bell(1174.66, 0.18, 1.2, 0.08);
    } else {
      this.brass(220.0, 0, 0.65, 0.1, null, { brightness: 950, endFreq: 164.81, attack: 0.025 });
      this.noise({ dur: 0.25, gain: 0.045, type: 'lowpass', freq: 420 });
    }
  }

  playCelebrate() {
    // Grand finale awards fanfare + cascading crystalline sparkles that lead
    // straight into the continuous `victory` soundtrack.
    this.playWin('citizens');
    [1046.5, 1318.51, 1567.98, 2093.0, 2637.02].forEach((f, i) => {
      this.bell(f, 0.65 + i * 0.08, 1.4, 0.075);
    });
    // Subtle confetti pop bursts
    this.noise({ dur: 0.16, gain: 0.12, type: 'bandpass', freq: 2400, endFreq: 800, q: 0.7, when: 0.42, wet: 0.35 });
    this.noise({ dur: 0.18, gain: 0.1, type: 'bandpass', freq: 3000, endFreq: 1000, q: 0.7, when: 0.88, wet: 0.35 });
  }
}
