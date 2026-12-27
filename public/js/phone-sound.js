// Crisp, tactile Web Audio sound engine for phones (no audio files).
// Tuned for phone speakers: warm marimba/celesta cues, soft studio room reverb,
// tactile lock-in clicks, clean chimes (no harsh square-wave buzzers).
// Audio starts only after a user gesture (see unlock listeners in phone.js).

const STORE_KEY = 'fg_sound_muted';

export class PhoneSound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;
    this.muted = false;
    this._noise = null;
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
    this.master.gain.value = this.muted ? 0 : 0.56;

    // Subtle short studio room reverb (0.65s) so phone chimes sound polished.
    try {
      const rate = this.ctx.sampleRate;
      const len = Math.floor(rate * 0.65);
      const buf = this.ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.0);
      }
      const conv = this.ctx.createConvolver();
      conv.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3800;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.2;
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 1;
      this.reverbSend.connect(conv);
      conv.connect(lp);
      lp.connect(wet);
      wet.connect(this.master);
    } catch {
      this.reverbSend = null;
    }

    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 16;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this.unlock();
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
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.56, this.ctx.currentTime, 0.03);
    }
  }

  vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {}
  }

  // --- primitives -----------------------------------------------------------

  _connectOut(node, wet = 0.16) {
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
    attack = 0.005,
    endFreq = null,
    when = 0,
    cutoff = null,
    endCutoff = null,
    detune = 0,
    wet = 0.15,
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
      f.frequency.setValueAtTime(Math.max(40, cutoff), t0);
      if (endCutoff) f.frequency.exponentialRampToValueAtTime(Math.max(40, endCutoff), t0 + dur);
      last.connect(f);
      last = f;
    }
    last.connect(g);
    this._connectOut(g, wet);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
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

  noise({ dur = 0.2, gain = 0.14, type = 'bandpass', freq = 1200, endFreq = null, q = 0.8, when = 0, attack = 0.005, wet = 0.1 }) {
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
    this._connectOut(g, wet);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  bell(freq, when = 0, dur = 1.0, gain = 0.085, wet = 0.3) {
    if (!this.ready) return;
    const partials = [
      [1, 1, 1],
      [2, 0.34, 0.7],
      [3.01, 0.13, 0.45],
    ];
    for (const [mult, amp, durMult] of partials) {
      this.tone({ freq: freq * mult, type: 'sine', dur: dur * durMult, gain: gain * amp, when, attack: 0.006, wet });
    }
  }

  pluck(freq, when = 0, dur = 0.35, gain = 0.11, wet = 0.2) {
    if (!this.ready) return;
    this.tone({
      freq,
      type: 'triangle',
      dur,
      gain,
      attack: 0.004,
      cutoff: Math.min(4400, freq * 4.5),
      endCutoff: Math.max(320, freq * 1.3),
      when,
      wet,
    });
    this.tone({ freq: freq * 2, type: 'sine', dur: dur * 0.4, gain: gain * 0.24, attack: 0.003, when, wet });
  }

  thump(when = 0, gain = 0.28, freq = 105) {
    if (!this.ready) return;
    this.tone({ freq, type: 'sine', dur: 0.36, gain, endFreq: Math.max(36, freq * 0.42), when, attack: 0.004, wet: 0.08 });
    this.noise({ dur: 0.08, gain: gain * 0.25, type: 'lowpass', freq: 280, when, wet: 0.05 });
  }

  // --- one-shot cues --------------------------------------------------------

  playTap() {
    this.tone({ freq: 760, endFreq: 540, type: 'triangle', dur: 0.045, gain: 0.065, cutoff: 2600, wet: 0.05 });
  }

  playSelect() {
    this.pluck(587.33, 0, 0.12, 0.085, 0.12);
    this.pluck(880.0, 0.03, 0.16, 0.075, 0.16);
  }

  playLock() {
    // Satisfying tactile seal: crisp low pop + warm ascending fifth.
    this.thump(0, 0.22, 125);
    this.pluck(523.25, 0, 0.22, 0.11);
    this.bell(783.99, 0.07, 0.42, 0.095);
  }

  playOpen() {
    // Sleek pre-game briefing / sheet opening cue.
    this.noise({ dur: 0.3, gain: 0.07, type: 'bandpass', freq: 650, endFreq: 2600, q: 1.0 });
    this.pluck(440.0, 0.03, 0.35, 0.095);
    this.bell(659.25, 0.11, 0.75, 0.085);
  }

  playDraw() {
    const base = 700 + Math.random() * 220;
    this.noise({ dur: 0.12, gain: 0.12, type: 'bandpass', freq: 1900, endFreq: 3500, q: 1.0 });
    this.pluck(base, 0.03, 0.35, 0.095);
    this.bell(base * 1.5, 0.045, 0.6, 0.06);
  }

  playAllDrawn() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.pluck(f, i * 0.09, 0.35, 0.08);
      this.bell(f, i * 0.09, 0.85, 0.08);
    });
  }

  playRound() {
    this.thump(0, 0.38, 86);
    this.pluck(261.63, 0.02, 0.42, 0.11);
    this.pluck(392.0, 0.11, 0.45, 0.11);
    this.bell(523.25, 0.19, 1.1, 0.09);
  }

  playAlert() {
    // Clean studio chime notification (replaces harsh square beeps).
    this.pluck(659.25, 0, 0.25, 0.11);
    this.pluck(880.0, 0.09, 0.28, 0.11);
    this.bell(1046.5, 0.18, 0.75, 0.09);
  }

  playElimination() {
    // Someone else was eliminated: sharp impact + filtered brass drop + bell toll.
    this.thump(0, 0.45, 115);
    this.noise({ dur: 0.22, gain: 0.18, type: 'bandpass', freq: 1100, endFreq: 320, q: 0.7 });
    this.tone({ freq: 196, endFreq: 68, type: 'sawtooth', dur: 0.8, gain: 0.11, cutoff: 1200, endCutoff: 240 });
    this.tone({ freq: 277.18, endFreq: 98, type: 'sawtooth', dur: 0.75, gain: 0.08, cutoff: 1100, endCutoff: 220, when: 0.03 });
    this.bell(110, 0.18, 1.5, 0.11);
  }

  playEliminatedSelf() {
    // YOU were eliminated: dramatic 3-step descending pulse + deep thriller drop.
    this.thump(0, 0.5, 105);
    this.pluck(440.0, 0, 0.2, 0.12);
    this.pluck(349.23, 0.16, 0.2, 0.12);
    this.pluck(261.63, 0.32, 0.28, 0.12);
    this.tone({ freq: 196, endFreq: 42, type: 'sine', dur: 1.5, gain: 0.3, when: 0.44 });
    this.tone({ freq: 146.83, endFreq: 55, type: 'sawtooth', dur: 1.2, gain: 0.1, cutoff: 1000, endCutoff: 220, when: 0.44 });
    this.noise({ dur: 0.9, gain: 0.1, type: 'bandpass', freq: 640, endFreq: 180, q: 0.8, when: 0.42 });
    this.bell(98, 0.52, 2.0, 0.13);
  }

  playCure(progressed, completed) {
    if (completed) {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => this.bell(f, i * 0.08, 1.4, 0.095));
      this.thump(0, 0.24, 92);
      return;
    }
    if (progressed) {
      this.pluck(587.33, 0, 0.4, 0.1);
      this.bell(880.0, 0.11, 1.2, 0.095);
    } else {
      this.tone({ freq: 220, endFreq: 175, type: 'triangle', dur: 0.45, gain: 0.085, cutoff: 900 });
      this.noise({ dur: 0.2, gain: 0.035, type: 'lowpass', freq: 440 });
    }
  }

  playInfected() {
    this.thump(0, 0.24, 92);
    this.tone({ freq: 174.61, endFreq: 130.81, type: 'sawtooth', dur: 0.42, gain: 0.065, cutoff: 900, endCutoff: 280 });
    this.tone({ freq: 246.94, endFreq: 185.0, type: 'triangle', dur: 0.42, gain: 0.055, when: 0.05 });
  }

  playCheckpoint() {
    [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.pluck(f, i * 0.085, 0.36, 0.085);
      this.bell(f, i * 0.085, 1.2, 0.085);
    });
  }

  playReveal() {
    this.noise({ dur: 0.34, gain: 0.09, type: 'bandpass', freq: 720, endFreq: 3100, q: 0.9 });
    this.pluck(440.0, 0.05, 0.4, 0.09);
    this.bell(659.25, 0.14, 0.9, 0.085);
  }

  playWin() {
    this.thump(0, 0.28, 86);
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
      this.pluck(f, i * 0.095, 0.45, 0.085);
      this.bell(f, i * 0.095, 1.5, 0.1);
    });
  }

  playLose() {
    [392.0, 349.23, 293.66, 220.0].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.38, gain: 0.095, cutoff: 1200, when: i * 0.14 });
    });
    this.tone({ freq: 110, endFreq: 72, type: 'sine', dur: 0.9, gain: 0.15, when: 0.45 });
  }

  playTick() {
    this.tone({ freq: 1080, endFreq: 760, type: 'triangle', dur: 0.035, gain: 0.055, cutoff: 2600, wet: 0.05 });
  }

  playTimeUp() {
    this.thump(0, 0.3, 84);
    this.tone({ freq: 261.63, endFreq: 155.56, type: 'sawtooth', dur: 0.65, gain: 0.11, cutoff: 1300, endCutoff: 320 });
  }
}

export function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}
