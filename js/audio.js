// Fully synthesised audio (no asset files): crowd bed, kicks, whistle, cheers, UI.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, crowd: 0.7, sfx: 0.9 };
    this.crowdLevel = 0.35;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    this.crowdBus = ctx.createGain();
    this.crowdBus.connect(this.master);

    // noise buffer
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02; // brown-ish
        d[i] = last * 3.5 + w * 0.15;
      }
    }
    this.noise = buf;
    const white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const wd = white.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = white;

    // crowd bed: two band-passed noise layers with slow modulation
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    this.crowdGain.connect(this.crowdBus);
    for (const [f, q] of [[420, 0.6], [950, 0.9], [1900, 1.2]]) {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      src.playbackRate.value = 0.9 + Math.random() * 0.2;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const g = ctx.createGain(); g.gain.value = f > 1500 ? 0.25 : 0.6;
      src.connect(bp); bp.connect(g); g.connect(this.crowdGain);
      src.start(0, Math.random() * 2);
    }
    this.applyVolumes();
  }

  setVolumes(master, crowd, sfx) {
    this.vol = { master, crowd, sfx };
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.crowdBus.gain.setTargetAtTime(this.vol.crowd, t, 0.05);
  }

  setCrowd(level, time = 0.8) {
    this.crowdLevel = level;
    if (!this.ctx) return;
    this.crowdGain.gain.setTargetAtTime(level, this.ctx.currentTime, time);
  }

  kick(power = 0.5) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160 + power * 60, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5 + power * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g); g.connect(this.sfx);
    o.start(t); o.stop(t + 0.2);
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.25 + power * 0.3, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f); f.connect(ng); ng.connect(this.sfx);
    n.start(t); n.stop(t + 0.08);
  }

  whistle(count = 1, long = false) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    for (let i = 0; i < count; i++) {
      const t = ctx.currentTime + i * 0.45;
      const dur = long && i === count - 1 ? 0.9 : 0.32;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.setValueAtTime(0.22, t + dur - 0.05);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 38;
      const lg = ctx.createGain(); lg.gain.value = 90;
      lfo.connect(lg);
      for (const f of [2750, 2900]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        lg.connect(o.frequency);
        o.connect(g);
        o.start(t); o.stop(t + dur);
      }
      lfo.start(t); lfo.stop(t + dur);
      g.connect(this.sfx);
    }
  }

  cheer(intensity = 1) {
    if (!this.ctx) return;
    this.setCrowd(Math.min(1.6, 0.6 + intensity), 0.15);
    clearTimeout(this._cheerTO);
    this._cheerTO = setTimeout(() => this.setCrowd(0.4, 2.5), 3200);
    // airhorn-ish chord
    const ctx = this.ctx, t = ctx.currentTime;
    for (const f of [233, 294, 349]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t + 0.3); g.gain.linearRampToValueAtTime(0.035 * intensity, t + 0.35); g.gain.setValueAtTime(0.035 * intensity, t + 1.3); g.gain.linearRampToValueAtTime(0, t + 1.6);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500;
      o.connect(lp); lp.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 1.7);
    }
  }

  ooh() {
    if (!this.ctx) return;
    this.setCrowd(1.0, 0.1);
    clearTimeout(this._oohTO);
    this._oohTO = setTimeout(() => this.setCrowd(0.4, 1.2), 900);
  }

  click() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(1400, t + 0.05);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.1);
  }

  coins() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    [988, 1319, 1568, 1976].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.08;
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.3);
    });
  }

  error() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(220, t); o.frequency.setValueAtTime(160, t + 0.1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.3);
  }

  post() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const f of [520, 780, 1170]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.7);
    }
  }
}
