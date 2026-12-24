// Procedural Web Audio sound engine for the TV screen (no audio files needed).
// All sounds are synthesized: lobby ambience, card draws, round gongs, death stings, fanfares.

export class TvSound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.amb = null;
    this.sceneName = 'none';
    this.pendingScene = 'none';
    this._noise = null;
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
    this.master.gain.value = this.muted ? 0 : 0.62;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this.unlock();
    const pending = this.pendingScene;
    this.pendingScene = 'none';
    if (pending !== 'none') this.scene(pending);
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
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.62, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  // --- primitives -----------------------------------------------------------

  tone({ freq, type = 'sine', dur = 0.3, gain = 0.2, attack = 0.006, endFreq = null, when = 0, target = null }) {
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
    g.connect(target || this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.06);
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

  noise({ dur = 0.3, gain = 0.2, type = 'bandpass', freq = 1000, endFreq = null, q = 0.8, when = 0, attack = 0.006, target = null }) {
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
    g.connect(target || this.master);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.06);
  }

  bell(freq, when = 0, dur = 1.4, gain = 0.1, target = null) {
    if (!this.ready) return;
    const partials = [
      [1, 1],
      [2.01, 0.38],
      [3.02, 0.18],
      [4.2, 0.08],
    ];
    for (const [mult, amp] of partials) {
      this.tone({ freq: freq * mult, type: 'sine', dur: dur * (mult > 2 ? 0.55 : 1), gain: gain * amp, when, attack: 0.008, target });
    }
  }

  thump(when = 0, gain = 0.35, freq = 90, target = null) {
    if (!this.ready) return;
    this.tone({ freq, type: 'sine', dur: 0.5, gain, endFreq: Math.max(24, freq * 0.4), when, target, attack: 0.004 });
    this.noise({ dur: 0.12, gain: gain * 0.35, type: 'lowpass', freq: 220, when, target });
  }

  // --- music / ambience -----------------------------------------------------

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
    intervals.forEach((id) => clearInterval(id));
    try {
      bus.gain.cancelScheduledValues(this.ctx.currentTime);
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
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
    }, 700);
  }

  startAmbience(name) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(this.master);
    bus.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 1.4);
    const nodes = [];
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
    let noteFn = null;
    let period = 1500;
    if (name === 'lobby') {
      addDrone(65.41, 'sine', 0.2, 0.06, 0.07, 380);
      addDrone(98.0, 'triangle', 0.08, 0.09, 0.04, 520);
      addDrone(130.81, 'sine', 0.05, 0.05, 0.03);
      const scale = [261.63, 311.13, 349.23, 392.0, 466.16, 523.25];
      let step = 0;
      period = 1500;
      noteFn = () => {
        const f = scale[(step * 2 + (step % 3)) % scale.length];
        step++;
        this.bell(f, 0, 1.9, 0.04, bus);
        if (step % 3 === 0) this.bell(f * 1.5, 0.4, 1.4, 0.022, bus);
      };
    } else if (name === 'deal') {
      addDrone(49.0, 'triangle', 0.2, 0.1, 0.07, 300);
      addDrone(73.42, 'sine', 0.1, 0.14, 0.06);
      const scale = [293.66, 349.23, 440.0, 523.25, 587.33];
      let step = 0;
      period = 850;
      noteFn = () => {
        this.bell(scale[step % scale.length], 0, 1.0, 0.035, bus);
        if (step % 2 === 0) this.thump(0, 0.08, 55, bus);
        step++;
      };
    } else if (name === 'game') {
      addDrone(55.0, 'sine', 0.2, 0.07, 0.06, 320);
      addDrone(82.41, 'triangle', 0.08, 0.11, 0.05, 380);
      addDrone(110.0, 'sine', 0.04, 0.04, 0.03);
      let step = 0;
      period = 1400;
      noteFn = () => {
        step++;
        this.thump(0, 0.07, 58, bus);
        if (step % 3 === 0) this.bell(220, 0.1, 2.6, 0.03, bus);
        if (step % 5 === 0) this.bell(329.63, 0.35, 2.0, 0.022, bus);
      };
    } else if (name === 'result') {
      addDrone(65.41, 'sine', 0.14, 0.04, 0.04, 500);
      addDrone(98.0, 'sine', 0.09, 0.05, 0.03, 600);
      addDrone(130.81, 'sine', 0.05, 0.06, 0.02);
      period = 2600;
      noteFn = () => this.bell(392, 0, 2.6, 0.032, bus);
    }
    const intervals = [];
    if (noteFn) {
      noteFn();
      intervals.push(setInterval(noteFn, period));
    }
    this.amb = { name, bus, nodes, intervals };
  }

  // --- one-shot effects -------------------------------------------------------

  playClick() {
    this.tone({ freq: 620, type: 'triangle', dur: 0.07, gain: 0.07 });
  }

  playJoin() {
    this.bell(659.25, 0, 0.8, 0.11);
    this.bell(987.77, 0.09, 0.9, 0.1);
  }

  playOpen() {
    this.thump(0, 0.28, 95);
    this.noise({ dur: 0.5, gain: 0.09, type: 'bandpass', freq: 600, endFreq: 2600, q: 0.9 });
    this.bell(392, 0.08, 1.4, 0.08);
  }

  playDraw() {
    const base = 760 + Math.random() * 260;
    this.noise({ dur: 0.16, gain: 0.15, type: 'highpass', freq: 1400, q: 0.7 });
    this.bell(base, 0.04, 0.75, 0.085);
  }

  playAllDrawn() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.11, 0.95, 0.095));
  }

  playRoundStart() {
    this.thump(0, 0.55, 72);
    this.tone({ freq: 55, type: 'sine', dur: 2.8, gain: 0.3, endFreq: 40 });
    this.tone({ freq: 110, type: 'triangle', dur: 2.2, gain: 0.1 });
    this.bell(196, 0.04, 2.8, 0.1);
    this.noise({ dur: 1.9, gain: 0.05, type: 'bandpass', freq: 3200, q: 0.6 });
  }

  playCure(progressed, completed) {
    if (completed) {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => this.bell(f, i * 0.085, 1.8, 0.11));
      return;
    }
    if (progressed) {
      this.bell(587.33, 0, 1.2, 0.1);
      this.bell(880, 0.13, 1.4, 0.1);
    } else {
      this.tone({ freq: 220, type: 'triangle', dur: 0.55, gain: 0.09, endFreq: 185 });
      this.noise({ dur: 0.28, gain: 0.04, type: 'lowpass', freq: 480 });
    }
  }

  playDeath(kind = 'generic') {
    this.tone({ freq: kind === 'virus' ? 140 : 190, type: 'sine', dur: 1.15, gain: 0.5, endFreq: 30 });
    this.tone({ freq: 233.08, type: 'sawtooth', dur: 0.95, gain: 0.08, endFreq: 110 });
    this.tone({ freq: 246.94, type: 'sawtooth', dur: 0.95, gain: 0.07, endFreq: 104 });
    if (kind === 'shot') {
      this.noise({ dur: 0.2, gain: 0.3, type: 'highpass', freq: 900 });
      this.thump(0, 0.5, 140);
    } else {
      this.noise({ dur: 0.95, gain: 0.13, type: 'bandpass', freq: 700, q: 0.7 });
    }
    this.bell(98, 0.1, 2.1, 0.13);
  }

  playInfected(count) {
    this.thump(0, 0.25, 82);
    this.tone({ freq: 196, type: 'sine', dur: 0.95, gain: 0.09, endFreq: 184 });
    const n = Math.max(0, Math.min(count || 0, 8));
    for (let i = 0; i < n; i++) this.bell(329.63 + i * 22, 0.22 + i * 0.085, 0.4, 0.035);
  }

  playTick() {
    this.tone({ freq: 1180, type: 'square', dur: 0.045, gain: 0.045 });
    this.noise({ dur: 0.03, gain: 0.04, type: 'highpass', freq: 3000 });
  }

  playTimeUp() {
    this.tone({ freq: 320, type: 'sawtooth', dur: 0.9, gain: 0.15, endFreq: 60 });
    this.noise({ dur: 0.6, gain: 0.1, type: 'bandpass', freq: 800, endFreq: 200 });
    this.thump(0.05, 0.4, 70);
  }

  playWin(winner) {
    if (winner === 'citizens') {
      [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => {
        this.bell(f, i * 0.12, 1.9, 0.12);
        this.tone({ freq: f / 2, type: 'triangle', dur: 0.9, gain: 0.055, when: i * 0.12 });
      });
    } else {
      [110, 130.81, 155.56, 196].forEach((f, i) => {
        this.tone({ freq: f, type: 'sawtooth', dur: 1.5, gain: 0.085, when: i * 0.18, endFreq: f * 0.99 });
        this.tone({ freq: f / 2, type: 'sine', dur: 1.8, gain: 0.14, when: i * 0.18 });
      });
      this.bell(82.41, 0, 2.8, 0.16);
      this.thump(0, 0.45, 60);
    }
  }
}
