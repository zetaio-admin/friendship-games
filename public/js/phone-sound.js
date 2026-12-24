// Procedural Web Audio sound engine for phones (no audio files).
// Mirrors the TV cues at a phone-speaker scale: stage slams, lock-ins, alerts,
// elimination stings, cure chimes, checkpoint and win fanfares.
// Audio starts only after a user gesture (see unlock listeners in phone.js).

const STORE_KEY = 'fg_sound_muted';

export class PhoneSound {
  constructor() {
    this.ctx = null;
    this.master = null;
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
    this.master.gain.value = this.muted ? 0 : 0.5;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 16;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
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
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    }
  }

  vibrate(pattern) {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {}
  }

  // --- primitives -----------------------------------------------------------

  tone({ freq, type = 'sine', dur = 0.25, gain = 0.16, attack = 0.005, endFreq = null, when = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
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

  noise({ dur = 0.2, gain = 0.14, type = 'bandpass', freq = 1200, endFreq = null, q = 0.8, when = 0, attack = 0.005 }) {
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
    g.connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  bell(freq, when = 0, dur = 1.1, gain = 0.085) {
    if (!this.ready) return;
    const partials = [
      [1, 1],
      [2.01, 0.36],
      [3.02, 0.16],
      [4.2, 0.07],
    ];
    for (const [mult, amp] of partials) {
      this.tone({ freq: freq * mult, type: 'sine', dur: dur * (mult > 2 ? 0.55 : 1), gain: gain * amp, when, attack: 0.007 });
    }
  }

  thump(when = 0, gain = 0.28, freq = 95) {
    if (!this.ready) return;
    this.tone({ freq, type: 'sine', dur: 0.42, gain, endFreq: Math.max(26, freq * 0.42), when, attack: 0.004 });
    this.noise({ dur: 0.1, gain: gain * 0.32, type: 'lowpass', freq: 240, when });
  }

  // --- one-shot cues ----------------------------------------------------------

  playTap() {
    this.tone({ freq: 680, type: 'triangle', dur: 0.06, gain: 0.06 });
  }

  playSelect() {
    this.tone({ freq: 520, type: 'triangle', dur: 0.07, gain: 0.07 });
    this.tone({ freq: 780, type: 'sine', dur: 0.09, gain: 0.06, when: 0.02 });
  }

  playLock() {
    this.thump(0, 0.22, 120);
    this.tone({ freq: 523.25, type: 'triangle', dur: 0.11, gain: 0.11 });
    this.tone({ freq: 783.99, type: 'triangle', dur: 0.14, gain: 0.11, when: 0.08 });
  }

  playDraw() {
    const base = 700 + Math.random() * 240;
    this.noise({ dur: 0.14, gain: 0.13, type: 'highpass', freq: 1500, q: 0.7 });
    this.bell(base, 0.03, 0.6, 0.075);
  }

  playAllDrawn() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.1, 0.85, 0.08));
  }

  playRound() {
    this.thump(0, 0.42, 78);
    this.tone({ freq: 65, type: 'sine', dur: 1.1, gain: 0.22, endFreq: 46 });
    this.tone({ freq: 196, type: 'triangle', dur: 0.5, gain: 0.1 });
    this.tone({ freq: 293.66, type: 'triangle', dur: 0.5, gain: 0.09, when: 0.12 });
    this.bell(392, 0.2, 1.2, 0.075);
  }

  playAlert() {
    for (let i = 0; i < 3; i++) {
      this.tone({ freq: 880, type: 'square', dur: 0.07, gain: 0.07, when: i * 0.13 });
      this.tone({ freq: 1174.66, type: 'square', dur: 0.07, gain: 0.055, when: i * 0.13 + 0.06 });
    }
    this.thump(0.4, 0.2, 90);
  }

  playElimination() {
    // Someone else was eliminated: hard hit, then a dead drop.
    this.thump(0, 0.5, 120);
    this.noise({ dur: 0.28, gain: 0.2, type: 'highpass', freq: 900, q: 0.6 });
    this.tone({ freq: 196, type: 'sawtooth', dur: 0.85, gain: 0.13, endFreq: 52 });
    this.tone({ freq: 207.65, type: 'sawtooth', dur: 0.85, gain: 0.11, endFreq: 55, when: 0.04 });
    this.bell(98, 0.18, 1.6, 0.12);
  }

  playEliminatedSelf() {
    // YOU were eliminated: boom, alarm, then a long fall.
    this.thump(0, 0.55, 105);
    this.tone({ freq: 440, type: 'square', dur: 0.16, gain: 0.11 });
    this.tone({ freq: 349.23, type: 'square', dur: 0.16, gain: 0.11, when: 0.18 });
    this.tone({ freq: 261.63, type: 'square', dur: 0.22, gain: 0.11, when: 0.36 });
    this.tone({ freq: 196, type: 'sine', dur: 1.7, gain: 0.34, endFreq: 34, when: 0.5 });
    this.tone({ freq: 146.83, type: 'sawtooth', dur: 1.3, gain: 0.12, endFreq: 48, when: 0.5 });
    this.noise({ dur: 1.1, gain: 0.12, type: 'bandpass', freq: 640, endFreq: 160, q: 0.8, when: 0.45 });
    this.bell(82.41, 0.6, 2.2, 0.14);
  }

  playCure(progressed, completed) {
    if (completed) {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => this.bell(f, i * 0.085, 1.5, 0.095));
      this.thump(0, 0.25, 90);
      return;
    }
    if (progressed) {
      this.bell(587.33, 0, 1.0, 0.09);
      this.bell(880, 0.12, 1.2, 0.09);
    } else {
      this.tone({ freq: 220, type: 'triangle', dur: 0.5, gain: 0.08, endFreq: 185 });
      this.noise({ dur: 0.24, gain: 0.04, type: 'lowpass', freq: 480 });
    }
  }

  playInfected() {
    this.thump(0, 0.24, 90);
    this.tone({ freq: 174.61, type: 'sawtooth', dur: 0.4, gain: 0.07, endFreq: 130.81 });
    this.tone({ freq: 164.81, type: 'sawtooth', dur: 0.4, gain: 0.06, endFreq: 123.47, when: 0.05 });
  }

  playCheckpoint() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      this.bell(f, i * 0.1, 1.2, 0.085);
      this.tone({ freq: f / 2, type: 'triangle', dur: 0.32, gain: 0.05, when: i * 0.1 });
    });
  }

  playReveal() {
    this.noise({ dur: 0.4, gain: 0.1, type: 'bandpass', freq: 700, endFreq: 3200, q: 0.9 });
    this.bell(440, 0.06, 0.9, 0.08);
    this.bell(659.25, 0.16, 0.9, 0.075);
  }

  playWin() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
      this.bell(f, i * 0.11, 1.6, 0.1);
      this.tone({ freq: f / 2, type: 'triangle', dur: 0.8, gain: 0.05, when: i * 0.11 });
    });
    this.thump(0, 0.3, 80);
  }

  playLose() {
    [392, 349.23, 293.66, 220].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.42, gain: 0.1, when: i * 0.16 }));
    this.tone({ freq: 110, type: 'sine', dur: 1.1, gain: 0.16, endFreq: 62, when: 0.5 });
  }

  playTick() {
    this.tone({ freq: 1180, type: 'square', dur: 0.04, gain: 0.04 });
  }

  playTimeUp() {
    this.tone({ freq: 320, type: 'sawtooth', dur: 0.7, gain: 0.12, endFreq: 70 });
    this.thump(0.04, 0.3, 80);
  }
}

export function vibrate(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}
